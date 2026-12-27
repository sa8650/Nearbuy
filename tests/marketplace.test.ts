import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { adBody, createAd, createDeal, expectCode, signUp, World } from "./harness";

let w: World;
beforeAll(async () => { w = await World.create(); });
afterAll(() => w.close());

describe("advertisements, locations and privacy", () => {
  it("publishes an owned advertisement with a unique public URL", async () => {
    const seller = await signUp(w, "seller@nearbuy.test", "Seller Person");
    await seller.ok("PATCH", "/account/profile", { fullName: "Seller Person", phone: "01712345678", district: "Dhaka", area: "Dhanmondi", description: "Electronics seller", dateOfBirth: "1990-01-01" });
    const ad = await createAd(seller);
    expect(ad.status).toBe("active");
    const detail = await w.visitor().get(`/ads/${ad.slug}`);
    expect(detail.status).toBe(200);
    expect(detail.body).toMatchObject({ id: ad.id, title: "ThinkPad X1 Carbon laptop", seller: { fullName: "Seller Person", phone: null, email: null, dateOfBirth: null } });
    expect(JSON.stringify(detail.body)).not.toContain("01712345678");
    expect(JSON.stringify(detail.body)).not.toContain("seller@nearbuy.test");
    expect(JSON.stringify(detail.body)).not.toContain("1990-01-01");
    const cards = await w.visitor().get("/ads?district=Dhaka");
    const card = cards.body.items.find((item: any) => item.id === ad.id);
    expect(card).toMatchObject({ sellerId: (await seller.refresh()).user.id, sellerName: "Seller Person", categorySlug: "laptop", price: 12500000, negotiable: true });
    expect(card).not.toHaveProperty("seller_name");
    expect(card).not.toHaveProperty("price_minor");
  });

  it("filters by district, category and price without exposing drafts", async () => {
    const seller = await signUp(w, "filters@nearbuy.test");
    const image = await seller.upload("advertisement");
    const draft = await seller.ok("POST", "/account/advertisements", adBody(image.id, { title: "Draft secret laptop", publish: false }));
    expect((await w.visitor().get(`/ads/${draft.slug}`)).status).toBe(404);
    const ad = await createAd(seller, { title: "Dhaka gaming laptop", district: "Dhaka", priceMinor: 10000000 });
    const result = await w.visitor().get("/ads?district=Dhaka&category=laptop&minPrice=50000&maxPrice=200000&sort=price_asc");
    expect(result.status).toBe(200); expect(result.body.items.some((x: any) => x.id === ad.id)).toBe(true);
    expect(result.body.items.some((x: any) => x.id === draft.id)).toBe(false);
  });

  it("keeps owner drafts private while allowing the owner to edit them", async () => {
    const seller = await signUp(w, "owner@nearbuy.test"); const other = await signUp(w, "other@nearbuy.test");
    const image = await seller.upload("advertisement");
    const draft = await seller.ok("POST", "/account/advertisements", adBody(image.id, { title: "Private draft", publish: false }));
    expect((await seller.get(`/account/advertisements/${draft.id}`)).status).toBe(200);
    expect((await other.get(`/account/advertisements/${draft.id}`)).status).toBe(404);
    expect((await other.get(`/ads/${draft.slug}`)).status).toBe(404);
  });

  it("never reveals private contact details through seller profiles", async () => {
    const seller = await signUp(w, "profile@nearbuy.test", "Profile Person");
    await seller.ok("PATCH", "/account/profile", { fullName: "Profile Person", phone: "01812345678", district: "Chattogram", area: "GEC", description: "Public bio", dateOfBirth: "1985-05-05" });
    const session = await seller.refresh(); const id = session.user.id;
    const profile = await w.visitor().get(`/sellers/${id}`);
    expect(profile.status).toBe(200); expect(profile.body.seller).toMatchObject({ fullName: "Profile Person", district: "Chattogram", phone: null, email: null, dateOfBirth: null });
    expect(JSON.stringify(profile.body)).not.toContain("01812345678"); expect(JSON.stringify(profile.body)).not.toContain("profile@nearbuy.test");
  });
  it("notifies saved followers about meaningful price changes", async () => {
    const seller = await signUp(w, "follower-seller@nearbuy.test");
    const follower = await signUp(w, "follower-buyer@nearbuy.test");
    const ad = await createAd(seller);
    await follower.ok("PUT", `/account/favorites/${ad.id}`);
    const image = await seller.upload("advertisement");
    await seller.ok("PUT", `/account/advertisements/${ad.id}`, adBody(image.id, { priceMinor: 13000000 }));
    const notifications = await follower.get("/account/notifications");
    expect(notifications.body.items[0]).toMatchObject({ kind: "favorite" });
    expect(notifications.body.items[0].body).toContain("price");
    expect(w.mails.some((mail) => mail.to === "follower-buyer@nearbuy.test" && mail.subject.includes("Saved advertisement update"))).toBe(true);
  });

  it("deduplicates repeated views for the same visitor and day", async () => {
    const seller = await signUp(w, "analytics@nearbuy.test");
    const ad = await createAd(seller);
    const first = w.visitor(); const second = w.visitor();
    expect((await first.post(`/ads/${ad.id}/view`)).body.recorded).toBe(true);
    expect((await first.post(`/ads/${ad.id}/view`)).body.recorded).toBe(false);
    expect((await second.post(`/ads/${ad.id}/view`)).body.recorded).toBe(true);
    const analytics = await seller.get(`/account/advertisements/${ad.id}/analytics`);
    expect(analytics.body.totals).toMatchObject({ views: 2, unique_reach: 2 });
  });

  it("serves distinct static information pages and live category counts", async () => {
    const terms = await w.visitor().get("/pages/terms");
    const privacy = await w.visitor().get("/pages/privacy");
    const help = await w.visitor().get("/pages/help");
    expect(terms.body.title).toBe("Terms of use");
    expect(privacy.body.title).toBe("Privacy policy");
    expect(help.body.title).toBe("Help centre");
    expect(terms.body.content).not.toBe(privacy.body.content);
    const home = await w.visitor().get("/home");
    const laptop = home.body.categories.find((category: any) => category.slug === "laptop");
    expect(laptop.count).toBeGreaterThan(0);
  });
});

describe("private messaging and deals", () => {
  it("allows only conversation participants to read messages", async () => {
    const seller = await signUp(w, "msg-seller@nearbuy.test"); const buyer = await signUp(w, "msg-buyer@nearbuy.test"); const outsider = await signUp(w, "msg-outsider@nearbuy.test");
    const ad = await createAd(seller); const { conversationId } = await createDeal(buyer, ad);
    expect((await buyer.get(`/conversations/${conversationId}`)).status).toBe(200);
    expect((await seller.get(`/conversations/${conversationId}`)).status).toBe(200);
    expect((await outsider.get(`/conversations/${conversationId}`)).status).toBe(404);
    const attachment = await buyer.upload("message");
    await buyer.ok("POST", `/conversations/${conversationId}/messages`, { body: "Private details", assetId: attachment.id });
    expect((await outsider.get(`/api/private/${attachment.id}`)).status).toBe(404);
    expect((await buyer.get(`/private/${attachment.id}`)).status).toBe(200);
    expect((await seller.get(`/private/${attachment.id}`)).status).toBe(200);
    const asset = await w.one("SELECT object_key FROM media_assets WHERE id = ?", attachment.id);
    expect((await w.visitor().raw("GET", `/media/${asset.object_key}`)).status).toBe(404);
  });

  it("runs a purchase request through agreement, delivery, completion and buyer review", async () => {
    const seller = await signUp(w, "deal-seller@nearbuy.test"); const buyer = await signUp(w, "deal-buyer@nearbuy.test"); const outsider = await signUp(w, "deal-outsider@nearbuy.test");
    const ad = await createAd(seller, { paymentArrangement: "partial_advance", advanceMinor: 2000000, remainingMinor: 10500000, paymentMethods: ["bkash"] });
    const { conversationId, id } = await createDeal(buyer, ad);
    expect((await outsider.get(`/deals/${id}`)).status).toBe(404);
    expectCode(await buyer.post(`/deals/${id}/accept`, {}), 403, "FORBIDDEN");
    await seller.ok("POST", `/deals/${id}/accept`, {});
    const terms = { agreedPriceMinor: 12500000, advanceMinor: 2000000, remainingMinor: 10500000, deliveryChargeMinor: 6000, paymentArrangement: "partial_advance", paymentMethod: "bkash", paymentInstructions: "Use the seller's bKash number", deliveryMethod: "courier" };
    await buyer.ok("PATCH", `/deals/${id}/agreement`, terms);
    expectCode(await seller.post(`/deals/${id}/confirm`, {}), 409, "TERMS_ACCEPTANCE_REQUIRED");
    await buyer.ok("POST", `/deals/${id}/terms-accept`, {});
    await seller.ok("POST", `/deals/${id}/terms-accept`, {});
    await seller.ok("POST", `/deals/${id}/confirm`, {});
    const proof = await seller.upload("delivery_proof");
    await seller.ok("POST", `/deals/${id}/delivery`, { ...terms, deliveryDestination: "Dhaka, Bangladesh", deliveryInstructions: "Private address", deliveryProofAssetId: proof.id });
    expect((await outsider.get(`/private/${proof.id}`)).status).toBe(404);
    expect((await buyer.get(`/private/${proof.id}`)).status).toBe(200);
    expectCode(await buyer.post(`/deals/${id}/complete`, {}), 409, "DELIVERY_INCOMPLETE");
    expectCode(await seller.post(`/deals/${id}/delivery-status`, { status: "delivered" }), 409, "INVALID_DELIVERY_TRANSITION");
    await seller.ok("POST", `/deals/${id}/delivery-status`, { status: "in_transit" });
    expectCode(await buyer.post(`/deals/${id}/complete`, {}), 409, "DELIVERY_INCOMPLETE");
    await seller.ok("POST", `/deals/${id}/delivery-status`, { status: "delivered" });
    expect((await buyer.post(`/deals/${id}/complete`, {})).body.completed).toBe(false);
    expect((await seller.post(`/deals/${id}/complete`, {})).body.completed).toBe(true);
    expectCode(await seller.post(`/deals/${id}/review`, { rating: 5, body: "Seller review" }), 403, "FORBIDDEN");
    await buyer.ok("POST", `/deals/${id}/review`, { rating: 5, body: "Verified completed purchase" });
    expect((await w.visitor().get(`/sellers/${(await seller.refresh()).user.id}`)).body.reviews.items[0]).toMatchObject({ rating: 5, body: "Verified completed purchase" });
  });

  it("revokes terms acceptance after edits and enforces pickup handover", async () => {
    const seller = await signUp(w, "pickup-seller@nearbuy.test"); const buyer = await signUp(w, "pickup-buyer@nearbuy.test");
    const ad = await createAd(seller, { paymentArrangement: "cod", advanceMinor: 0, remainingMinor: 12500000, paymentMethods: ["cash"], deliveryMethods: ["pickup"] });
    const { id } = await createDeal(buyer, ad);
    await seller.ok("POST", `/deals/${id}/accept`, {});
    const terms = { agreedPriceMinor: 12500000, advanceMinor: 0, remainingMinor: 12500000, deliveryChargeMinor: 0, paymentArrangement: "cod", paymentMethod: "cash", paymentInstructions: "Pay at pickup", deliveryMethod: "pickup" };
    await buyer.ok("PATCH", `/deals/${id}/agreement`, terms);
    await buyer.ok("POST", `/deals/${id}/terms-accept`, {});
    await seller.ok("PATCH", `/deals/${id}/agreement`, { ...terms, agreedPriceMinor: 12400000, remainingMinor: 12400000 });
    expectCode(await seller.post(`/deals/${id}/confirm`, {}), 409, "TERMS_ACCEPTANCE_REQUIRED");
    await buyer.ok("POST", `/deals/${id}/terms-accept`, {}); await seller.ok("POST", `/deals/${id}/terms-accept`, {});
    await seller.ok("POST", `/deals/${id}/confirm`, {});
    await seller.ok("POST", `/deals/${id}/delivery`, { deliveryMethod: "pickup", deliveryDestination: "", deliveryInstructions: "Meet at the market", deliveryChargeMinor: 0 });
    expectCode(await buyer.post(`/deals/${id}/delivery-status`, { status: "delivered" }), 403, "FORBIDDEN");
    expectCode(await seller.post(`/deals/${id}/delivery-status`, { status: "in_transit" }), 409, "INVALID_DELIVERY_TRANSITION");
    await seller.ok("POST", `/deals/${id}/delivery-status`, { status: "delivered" });
    expect((await buyer.get(`/deals/${id}`)).body.deal.delivery_status).toBe("delivered");
  });
});
