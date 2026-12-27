import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { adBody, createAd, createDeal, expectCode, signUp, superAdmin, World } from "./harness";

let w: World;
beforeAll(async () => { w = await World.create(); });
afterAll(() => w.close());

describe("private resource authorization", () => {
  it("does not let a limited administrator inherit participant or moderation access", async () => {
    const seller = await signUp(w, "rbac-seller@nearbuy.test");
    const buyer = await signUp(w, "rbac-buyer@nearbuy.test");
    const ad = await createAd(seller);
    const draftImage = await seller.upload("advertisement");
    const draft = await seller.ok("POST", "/account/advertisements", adBody(draftImage.id, { title: "Observer private draft", publish: false }));
    const { id, conversationId } = await createDeal(buyer, ad);
    const proof = await buyer.upload("payment_proof");
    const attachment = await buyer.upload("message");
    await buyer.ok("POST", `/conversations/${conversationId}/messages`, { body: "Private report evidence", assetId: attachment.id });
    const report = await buyer.ok("POST", "/reports", { advertisementId: ad.id, reason: "scam", comments: "Please review this conversation" });
    const root = await superAdmin(w, "rbac-root@nearbuy.test");
    const observer = await signUp(w, "rbac-observer@nearbuy.test");
    const observerId = (await observer.refresh()).user.id;
    await w.run("INSERT INTO admin_roles (id, name, description, permissions, is_system, created_at, updated_at) VALUES (?,?,?,?,0,0,0)", "role_observer", "Observer", "Read only dashboard access", JSON.stringify(["overview.view"]));
    await root.ok("POST", `/admin/roles/${observerId}`, { roleId: "role_observer" });
    const session = await observer.refresh();
    expect(session.user.isAdmin).toBe(true);
    expect(session.user.permissions).toEqual(["overview.view"]);
    expect((await observer.get(`/deals/${id}`)).status).toBe(404);
    expect((await observer.get(`/private/${proof.id}`)).status).toBe(404);
    expect((await observer.get(`/ads/${draft.slug}`)).status).toBe(404);
    expectCode(await observer.get("/admin/ads"), 403, "ADMIN_FORBIDDEN");
    expect((await observer.get("/admin/dashboard")).status).toBe(200);
    expect((await root.get(`/conversations/${conversationId}`)).status).toBe(404);
    expect((await root.get(`/private/${attachment.id}`)).status).toBe(404);
    const moderated = await root.post(`/admin/reports/${report.reportId}/conversations/${conversationId}`);
    expect(moderated.status).toBe(200);
    expect(moderated.body.messages.at(-1).attachment).toContain(`/api/admin/reports/${report.reportId}/assets/`);
    const moderatedFile = await root.get(`/admin/reports/${report.reportId}/assets/${attachment.id}`);
    expect(moderatedFile.status).toBe(200);
    expect(await w.one("SELECT 1 n FROM admin_audit_logs WHERE action = 'conversation.viewed' AND target_id = ?", conversationId)).toMatchObject({ n: 1 });
    await root.patch("/admin/settings/site", { homeTitle: "Nearbuy · Updated nearby electronics" });
    expect((await root.get("/session")).body.site.homeTitle).toBe("Nearbuy · Updated nearby electronics");
    const home = await w.visitor().raw("GET", "/");
    expect(await home.text()).toContain("Nearbuy · Updated nearby electronics");
  });
});
