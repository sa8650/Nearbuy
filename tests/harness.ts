import { readdirSync, readFileSync } from "node:fs";
import { expect, vi } from "vitest";
import { getPlatformProxy } from "wrangler";
import { app } from "../server/app";
import type { Bindings } from "../server/env";
import { Db } from "../server/lib/db";
import { getSettings } from "../server/lib/settings";

/** Runs the real Hono application against local D1 and R2. Only Brevo is stubbed. */
export interface Mail { from: { name: string; email: string }; to: string; subject: string; text: string }
export interface Reply<T = any> { status: number; body: T; headers: Headers }
const ORIGIN = "https://nearbuy.test";
const SHELL = "<!doctype html><html><head><!--head--><title>x</title><!--/head--></head><body><div id=\"root\"></div></body></html>";
let nextIp = 1;

export class World {
  mails: Mail[] = [];
  brevo: Record<string, { status: number; body: unknown }> = {
    "/senders": { status: 200, body: { senders: [{ email: "nearbuy@nearbuy.test", active: true }] } },
    "/senders/domains": { status: 200, body: { domains: [] } },
  };
  errors: string[] = [];
  private pending: Promise<unknown>[] = [];
  private constructor(readonly env: Bindings, private readonly stop: () => Promise<void>) {}

  static async create(options: { sender?: string } = { sender: "nearbuy@nearbuy.test" }): Promise<World> {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-20T06:00:00Z") });
    const proxy = await getPlatformProxy<Bindings>({ configPath: "wrangler.toml", persist: false, envFiles: [] });
    const env: Bindings = {
      DB: proxy.env.DB, STORAGE: proxy.env.STORAGE,
      ASSETS: { fetch: async () => new Response(SHELL, { headers: { "content-type": "text/html" } }) } as unknown as Fetcher,
      SESSION_SECRET: "test-session-secret-0123456789abcdef", ADMIN_SETUP_TOKEN: "test-admin-setup-token",
      BREVO_API_KEY: "test-brevo-key", APP_ENVIRONMENT: "development",
    };
    const dir = new URL("../migrations/", import.meta.url);
    for (const file of readdirSync(dir).sort()) {
      const statements = readFileSync(new URL(file, dir), "utf8").split(/;\s*\n/).map((s) => s.trim()).filter(Boolean);
      for (let i = 0; i < statements.length; i += 40) await env.DB.batch(statements.slice(i, i + 40).map((s) => env.DB.prepare(s)));
    }
    if (options.sender) await env.DB.prepare("INSERT INTO platform_settings (key, value, updated_at) VALUES ('email', ?, 0)").bind(JSON.stringify({ senderEmail: options.sender })).run();
    await getSettings(new Db(env.DB), true);
    const world = new World(env, () => proxy.dispose());
    vi.spyOn(console, "error").mockImplementation((...args) => void world.errors.push(args.join(" ")));
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      if (!String(input).startsWith("https://api.brevo.com/")) throw new Error(`Unexpected request to ${String(input)}`);
      const path = String(input).slice("https://api.brevo.com/v3".length);
      const reply = world.brevo[path];
      if (reply) return Response.json(reply.body, { status: reply.status });
      if (path !== "/smtp/email") throw new Error(`Unexpected Brevo request to ${path}`);
      const body = JSON.parse(init!.body as string) as { sender: Mail["from"]; to: { email: string }[]; subject: string; textContent: string };
      world.mails.push({ from: body.sender, to: body.to[0]!.email, subject: body.subject, text: body.textContent });
      return new Response("{}", { status: 201 });
    });
    return world;
  }

  async close(): Promise<void> {
    vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); await this.stop();
    expect(this.errors, "server errors during the test").toEqual([]);
  }
  advance(seconds: number): void { vi.setSystemTime(Date.now() + seconds * 1000); }
  async settle(): Promise<void> { while (this.pending.length) await Promise.allSettled(this.pending.splice(0)); }
  async fetch(request: Request): Promise<Response> {
    const res = await app.fetch(request, this.env, { waitUntil: (p: Promise<unknown>) => void this.pending.push(p), passThroughOnException() {}, props: {} } as ExecutionContext);
    await this.settle(); return res;
  }
  one<T = any>(sql: string, ...params: unknown[]): Promise<T> { return this.env.DB.prepare(sql).bind(...params).first() as Promise<T>; }
  async all<T = any>(sql: string, ...params: unknown[]): Promise<T[]> { return (await this.env.DB.prepare(sql).bind(...params).all()).results as T[]; }
  run(sql: string, ...params: unknown[]) { return this.env.DB.prepare(sql).bind(...params).run(); }
  code(to: string): string {
    const mail = [...this.mails].reverse().find((m) => m.to === to && /^\d{6} is your/.test(m.subject));
    if (!mail) throw new Error(`No code was emailed to ${to}`);
    return mail.subject.slice(0, 6);
  }
  visitor(): Client { return new Client(this); }
}

/** One browser: its own cookies, address and CSRF token. */
export class Client {
  cookies = new Map<string, string>();
  csrf = "guest";
  readonly ip = `10.0.${nextIp >> 8}.${nextIp++ & 255}`;
  constructor(readonly world: World) {}
  async raw(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Response> {
    const init: RequestInit = { method, headers: { "cf-connecting-ip": this.ip, cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; "), ...(method === "GET" ? {} : { "x-csrf-token": this.csrf, origin: ORIGIN }), ...headers } };
    if (body instanceof FormData) init.body = body;
    else if (body !== undefined) { init.body = JSON.stringify(body); (init.headers as Record<string, string>)["content-type"] = "application/json"; }
    const res = await this.world.fetch(new Request(ORIGIN + path, init));
    for (const line of res.headers.getSetCookie()) {
      const [pair] = line.split(";"); const [name, ...value] = pair!.split("=");
      if (value.join("=")) this.cookies.set(name!, value.join("=")); else this.cookies.delete(name!);
    }
    return res;
  }
  async call(method: string, path: string, body?: unknown, headers?: Record<string, string>): Promise<Reply> {
    const res = await this.raw(method, `/api${path}`, body, headers); const text = await res.text();
    return { status: res.status, headers: res.headers, body: /json/.test(res.headers.get("content-type") ?? "") ? JSON.parse(text) : text };
  }
  get = (path: string, headers?: Record<string, string>) => this.call("GET", path, undefined, headers);
  post = (path: string, body: unknown = {}, headers?: Record<string, string>) => this.call("POST", path, body, headers);
  put = (path: string, body: unknown = {}) => this.call("PUT", path, body);
  patch = (path: string, body: unknown = {}) => this.call("PATCH", path, body);
  delete = (path: string) => this.call("DELETE", path);
  async ok<T = any>(method: string, path: string, body?: unknown, headers?: Record<string, string>): Promise<T> {
    const r = await this.call(method, path, body, headers);
    if (r.status >= 300) throw new Error(`${method} ${path} → ${r.status} ${JSON.stringify(r.body)}`);
    return r.body as T;
  }
  async refresh(): Promise<any> { const s = await this.ok("GET", "/session"); this.csrf = s.csrfToken; return s; }
  async upload(purpose: string, file: Blob = png()): Promise<{ id: string; url: string | null; privateUrl?: string | null }> {
    const form = new FormData(); form.set("purpose", purpose); form.set("file", new File([file], "picture.png"));
    return this.ok("POST", "/uploads", form);
  }
}

export const png = (width = 64, height = 64): Blob => {
  const bytes = new Uint8Array(64); bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(bytes.buffer).setUint32(16, width); new DataView(bytes.buffer).setUint32(20, height); return new Blob([bytes], { type: "image/png" });
};
export const PASSWORD = "correct-horse-9";
export async function signUp(world: World, email: string, fullName = "Test Person"): Promise<Client> {
  const client = world.visitor();
  await client.ok("POST", "/auth/register", { fullName, email, password: PASSWORD, district: "Dhaka", area: "Dhanmondi", acceptTerms: true });
  await client.ok("POST", "/auth/verify-email", { email, code: world.code(email) }); await client.refresh(); return client;
}
export async function signIn(world: World, email: string, password = PASSWORD): Promise<Client> {
  const client = world.visitor(); await client.ok("POST", "/auth/login", { email, password }); await client.refresh(); return client;
}
export async function superAdmin(world: World, email = "admin@nearbuy.test"): Promise<Client> {
  const admin = await signUp(world, email, "Site Admin"); await admin.ok("POST", "/auth/admin-setup", { token: "test-admin-setup-token" }); await admin.refresh(); return admin;
}
export function expectCode(reply: Reply, status: number, code: string): void {
  expect({ status: reply.status, code: reply.body?.error?.code }, JSON.stringify(reply.body)).toEqual({ status, code });
}

export const adBody = (imageId: string, overrides: Record<string, unknown> = {}) => ({
  title: "ThinkPad X1 Carbon laptop", description: "A carefully used business laptop with a comfortable keyboard and charger.",
  categoryId: "cat_laptop", subcategoryId: "cat_child_33f15df0a7d2c345", brand: "Lenovo", model: "X1 Carbon",
  condition: "used", priceMinor: 12500000, negotiable: true, specifications: { RAM: "16 GB", Storage: "512 GB SSD" }, warranty: "7 days",
  district: "Dhaka", area: "Dhanmondi", targets: [], deliveryAvailable: true, deliveryMethods: ["courier", "pickup"], deliveryChargeMinor: 6000,
  paymentArrangement: "cod", advanceMinor: 0, customMilestones: [], paymentMethods: ["cash"], paymentInstructions: "Pay after inspecting the laptop.",
  images: [{ id: imageId, alt: "Laptop" }], publish: true, expiresInDays: 30, ...overrides,
});
export async function createAd(client: Client, overrides: Record<string, unknown> = {}): Promise<{ id: string; slug: string; status: string }> {
  const image = await client.upload("advertisement"); return client.ok("POST", "/account/advertisements", adBody(image.id, overrides));
}
export async function createDeal(buyer: Client, sellerAd: { id: string }): Promise<{ conversationId: string; id: string }> {
  const conversation = await buyer.ok("POST", "/conversations", { advertisementId: sellerAd.id, body: "Is this laptop available?" });
  const deal = await buyer.ok("POST", "/deals", { conversationId: conversation.conversationId }); return { ...conversation, ...deal };
}
