import { Hono } from "hono";
import { inspectConfig, type AppEnv, type Ctx } from "./env";
import { keyedHash } from "./lib/crypto";
import { Db } from "./lib/db";
import { AppError } from "./lib/errors";
import { background } from "./lib/email";
import { servePublicMedia } from "./lib/media";
import { pendingMigrations } from "./lib/migrations";
import { csrfGuard, loadUser, csrfToken } from "./lib/session";
import { getSettings } from "./lib/settings";
import { hasPermission } from "../shared/domain";
import { auth } from "./routes/auth";
import { account } from "./routes/account";
import { advertisements } from "./routes/advertisements";
import { admin } from "./routes/admin";
import { deals } from "./routes/deals";
import { marketplace } from "./routes/marketplace";
import { messaging } from "./routes/messaging";
import { renderPage, robots, sitemap } from "./seo";

const hasSecret = (c: Ctx): boolean => (c.env.SESSION_SECRET?.trim().length ?? 0) >= 32;
async function prepare(c: Ctx): Promise<void> { if (!c.env.DB) throw new AppError(503, "NOT_CONFIGURED", "The database is not connected yet."); c.set("db", new Db(c.env.DB)); c.set("ipHash", hasSecret(c) ? (await keyedHash(c.env, "ip", c.req.header("cf-connecting-ip") ?? "local")).slice(0, 32) : "unconfigured"); c.set("user", hasSecret(c) ? await loadUser(c) : null); }
function fail(c: Ctx, err: unknown): Response { if (err instanceof AppError) { if (err.status === 429 && err.details?.retryAfterSeconds) c.header("retry-after", String(err.details.retryAfterSeconds)); return c.json({ error: { code: err.code, message: err.message, ...(err.details ? { details: err.details } : {}) } }, err.status as any); } const message = err instanceof Error ? err.message : "unknown"; if (/no such table|no such column/i.test(message)) return c.json({ error: { code: "NOT_MIGRATED", message: "The database is not ready. Apply the migrations and try again." } }, 503); console.error("request failed", c.req.method, c.req.routePath, message); return c.json({ error: { code: "INTERNAL", message: "Something went wrong on our side. Try again in a moment." } }, 500); }
const api = new Hono<AppEnv>().basePath("/api");
api.use("*", async (c, next) => { c.header("cache-control", "private, no-store"); c.header("x-content-type-options", "nosniff"); const upload = c.req.path === "/api/uploads"; if (Number(c.req.header("content-length") ?? 0) > (upload ? 9 : 0.5) * 1_048_576) throw new AppError(413, "TOO_LARGE", "The request is too large."); if (c.req.path !== "/api/setup-status") await prepare(c); await next(); });
api.use("*", csrfGuard);
api.get("/setup-status", async (c) => { const db = c.env.DB && new Db(c.env.DB); const admin = await db?.one("SELECT 1 FROM admin_members WHERE role_id = 'role_super_admin' LIMIT 1").catch(() => null); if (admin) return c.json({ complete: true, pendingMigrations: [], config: [] }); return c.json({ complete: false, pendingMigrations: db ? await pendingMigrations(db) : [], config: inspectConfig(c.env, false) }); });
api.get("/session", async (c) => { const user = c.var.user; const settings = await getSettings(c.var.db); const counts = user ? await c.var.db.one<{ notifications: number; messages: number; favorites: number }>(`SELECT (SELECT COUNT(*) FROM notifications WHERE user_id = ?1 AND read_at IS NULL) notifications, (SELECT COALESCE(SUM(buyer_unread), 0) FROM conversations WHERE buyer_id = ?1) + (SELECT COALESCE(SUM(seller_unread), 0) FROM conversations WHERE seller_id = ?1) messages, (SELECT COUNT(*) FROM favorites WHERE user_id = ?1) favorites`, user.id) : null; return c.json({ user: user && { id: user.id, email: user.email, fullName: user.fullName, phone: user.phone, district: user.district, area: user.area, division: user.division, roleName: user.roleName, permissions: user.permissions, isAdmin: user.isAdmin }, csrfToken: user ? await csrfToken(c, user.sessionId) : "guest", counts: counts ?? { notifications: 0, messages: 0, favorites: 0 }, site: { siteName: settings.site.siteName, tagline: settings.site.tagline, supportEmail: settings.site.supportEmail, supportPhone: settings.site.supportPhone, logoUrl: settings.site.logoUrl || null, homeTitle: settings.site.homeTitle, homeDescription: settings.site.homeDescription, notice: settings.site.notice } }); });
api.route("/auth", auth);
api.route("/account/advertisements", advertisements);
api.route("/account", account);
api.use("/admin/*", async (c, next) => { const user = c.var.user; if (!user || !user.permissions?.length) throw new AppError(403, "ADMIN_FORBIDDEN", "You do not have access to the admin area."); await next(); });
api.route("/admin", admin);
api.route("/conversations", messaging);
api.route("/deals", deals);
api.route("/", marketplace);
api.all("*", () => { throw new AppError(404, "NOT_FOUND", "This address does not exist."); });
api.onError((err, c) => fail(c, err));

export const app = new Hono<AppEnv>();
app.route("/", api);
app.get("/media/*", (c) => servePublicMedia(c.env, c.req.raw, c.req.path.slice("/media/".length)));
app.get("/robots.txt", async (c) => { await prepare(c); return robots(c); });
app.get("/sitemap.xml", async (c) => { await prepare(c); return sitemap(c, null); });
app.get("/sitemaps/:part", async (c) => { await prepare(c); return sitemap(c, c.req.param("part")); });
app.get("*", async (c) => { try { await prepare(c); background(c, () => c.var.db.run("UPDATE advertisements SET status = 'expired', updated_at = ? WHERE status = 'active' AND expires_at <= ?", Date.now(), Date.now())); } catch (err) { if (!(err instanceof AppError)) console.error("page context failed", err instanceof Error ? err.message : "unknown"); } return renderPage(c); });
app.onError((err, c) => fail(c, err));
