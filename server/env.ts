import type { Context } from "hono";
import type { Db } from "./lib/db";

export interface Bindings {
  DB: D1Database;
  STORAGE: R2Bucket;
  ASSETS: Fetcher;
  SESSION_SECRET?: string;
  BREVO_API_KEY?: string;
  ADMIN_SETUP_TOKEN?: string;
  APP_ENVIRONMENT?: string;
  PASSWORD_HASH_PROFILE?: string;
}
export interface SessionUser {
  sessionId: string; id: string; email: string; fullName: string; phone: string | null;
  district: string; area: string; division: string; permissions: string[] | null; roleName: string | null; isAdmin: boolean;
}
export type AppEnv = { Bindings: Bindings; Variables: { db: Db; user: SessionUser | null; ipHash: string } };
export type Ctx = Context<AppEnv>;
export const isProduction = (env: Bindings): boolean => (env.APP_ENVIRONMENT?.trim() ?? "") !== "development";
export const siteOrigin = (c: Ctx): string => new URL(c.req.url).origin;

export interface ConfigCheck { key: string; kind: "binding" | "secret" | "variable"; required: boolean; state: "ready" | "missing" | "invalid"; message: string }
export function inspectConfig(env: Bindings, hasAdmin: boolean): ConfigCheck[] {
  const secret = env.SESSION_SECRET?.trim() ?? ""; const token = env.ADMIN_SETUP_TOKEN?.trim() ?? "";
  const check = (key: string, kind: ConfigCheck["kind"], required: boolean, present: boolean, valid: boolean, ready: string, missing: string, invalid = missing): ConfigCheck => ({ key, kind, required, state: !present ? "missing" : valid ? "ready" : "invalid", message: !present ? missing : valid ? ready : invalid });
  return [
    check("DB", "binding", true, Boolean(env.DB), true, "D1 is connected.", "Add a D1 database binding named DB in Cloudflare Pages Settings."),
    check("STORAGE", "binding", true, Boolean(env.STORAGE), true, "R2 is connected.", "Add an R2 bucket binding named STORAGE in Cloudflare Pages Settings."),
    check("SESSION_SECRET", "secret", true, Boolean(secret), secret.length >= 32, "Session and OTP protection is configured.", "Add a random SESSION_SECRET of at least 32 characters.", "SESSION_SECRET must be at least 32 characters."),
    check("BREVO_API_KEY", "secret", true, Boolean(env.BREVO_API_KEY?.trim()), true, "Brevo API key is configured.", "Add BREVO_API_KEY as an encrypted Pages secret."),
    ...(hasAdmin ? [] : [check("ADMIN_SETUP_TOKEN", "secret", true, Boolean(token), token.length >= 16, "First-admin setup token is configured. Remove it after setup.", "Add ADMIN_SETUP_TOKEN for the one-time first administrator setup.", "ADMIN_SETUP_TOKEN must be at least 16 characters.")]),
    check("APP_ENVIRONMENT", "variable", false, true, true, isProduction(env) ? "Production mode." : "Development mode.", ""),
  ];
}
