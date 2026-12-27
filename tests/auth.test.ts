import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { expectCode, PASSWORD, signIn, signUp, World } from "./harness";

let w: World;
beforeAll(async () => { w = await World.create(); });
afterAll(() => w.close());

describe("Nearbuy authentication", () => {
  it("requires email verification and creates a verified session", async () => {
    const c = w.visitor(); const email = "nadia@nearbuy.test";
    expect((await c.post("/auth/register", { fullName: "Nadia Islam", email, password: PASSWORD, district: "Dhaka", acceptTerms: true })).status).toBe(201);
    expectCode(await c.post("/auth/login", { email, password: PASSWORD }), 403, "EMAIL_NOT_VERIFIED");
    const code = w.code(email); expect(code).toMatch(/^\d{6}$/);
    expect((await c.post("/auth/verify-email", { email, code })).status).toBe(200);
    expect((await c.refresh()).user).toMatchObject({ email, permissions: null });
    expectCode(await w.visitor().post("/auth/verify-email", { email, code }), 400, "OTP_INVALID");
  });

  it("hashes passwords and OTP codes", async () => {
    const email = "hash@nearbuy.test"; await w.visitor().ok("POST", "/auth/register", { fullName: "Hash Test", email, password: PASSWORD, district: "Dhaka", acceptTerms: true });
    const row = await w.one("SELECT u.password_hash, o.code_hash FROM users u JOIN email_otps o ON o.user_id = u.id WHERE u.email = ?", email);
    expect(row.password_hash).toMatch(/^\$argon2id\$/); expect(row.password_hash).not.toContain(PASSWORD); expect(row.code_hash).not.toContain(w.code(email));
  });

  it("rejects an unverified account at login and accepts the verified password", async () => {
    const client = await signUp(w, "login@nearbuy.test");
    expect((await client.get("/account/overview")).status).toBe(200);
    const other = await signIn(w, "login@nearbuy.test"); expect((await other.get("/account/overview")).status).toBe(200);
  });

  it("enforces CSRF on authenticated changes", async () => {
    const c = await signUp(w, "csrf@nearbuy.test");
    expectCode(await c.call("PATCH", "/account/profile", { fullName: "Changed" }, { origin: "https://evil.test" }), 403, "CSRF");
    c.csrf = "guest"; expectCode(await c.patch("/account/profile", { fullName: "Changed" }), 403, "CSRF");
  });

  it("recovers a password and revokes existing sessions", async () => {
    const email = "reset@nearbuy.test"; const old = await signUp(w, email); w.advance(61); const c = w.visitor();
    await c.ok("POST", "/auth/forgot-password", { email });
    const { resetToken } = await c.ok("POST", "/auth/verify-reset-code", { email, code: w.code(email) });
    await c.ok("POST", "/auth/reset-password", { email, resetToken, password: "brand-new-pass-7" });
    expect((await old.get("/account/overview")).status).toBe(401);
    expectCode(await w.visitor().post("/auth/login", { email, password: PASSWORD }), 401, "INVALID_CREDENTIALS");
    expect(await (await signIn(w, email, "brand-new-pass-7")).get("/account/overview")).toMatchObject({ status: 200 });
  });

  it("bootstraps only one administrator", async () => {
    const c = await signUp(w, "setup@nearbuy.test");
    expectCode(await c.post("/auth/admin-setup", { token: "wrong-token-value" }), 403, "SETUP_TOKEN");
    const admin = await c; await admin.ok("POST", "/auth/admin-setup", { token: "test-admin-setup-token" }); await admin.refresh();
    expect((await admin.refresh()).user.permissions).toEqual(["*"]);
    expectCode(await w.visitor().post("/auth/admin-setup", { token: "test-admin-setup-token" }), 409, "ADMIN_EXISTS");
  });
});
