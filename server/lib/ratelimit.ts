import type { Ctx } from "../env";
import { AppError } from "./errors";
const MINUTE = 60_000;
const LIMITS: Record<string, { ip: [number, number]; subject: [number, number] }> = {
  register: { ip: [8, 60 * MINUTE], subject: [4, 60 * MINUTE] }, login: { ip: [30, 15 * MINUTE], subject: [8, 15 * MINUTE] },
  otp_cooldown: { ip: [30, 60 * MINUTE], subject: [1, MINUTE] }, otp_send: { ip: [15, 60 * MINUTE], subject: [5, 60 * MINUTE] }, otp_verify: { ip: [40, 15 * MINUTE], subject: [10, 15 * MINUTE] },
  upload: { ip: [200, 60 * MINUTE], subject: [120, 60 * MINUTE] }, message: { ip: [120, 10 * MINUTE], subject: [40, 10 * MINUTE] },
  post: { ip: [60, 60 * MINUTE], subject: [20, 60 * MINUTE] }, search: { ip: [240, 5 * MINUTE], subject: [240, 5 * MINUTE] },
  report: { ip: [12, 60 * MINUTE], subject: [5, 60 * MINUTE] }, deal: { ip: [60, 10 * MINUTE], subject: [20, 10 * MINUTE] },
};
/** Atomic fixed-window counters in D1, scoped by client and optionally by account/subject. */
export async function limit(c: Ctx, scope: string, subject?: string): Promise<void> {
  const rules = LIMITS[scope] ?? { ip: [60, MINUTE], subject: [30, MINUTE] }; const now = Date.now();
  const buckets: [string, number, number][] = [[`${scope}:ip:${c.var.ipHash}`, ...rules.ip]];
  if (subject) buckets.push([`${scope}:id:${subject.toLowerCase().slice(0, 120)}`, ...rules.subject]);
  const results = await c.var.db.batch(buckets.map(([bucket, , window]) => c.var.db.stmt(
    `INSERT INTO rate_limits (bucket, hits, window_ends_at) VALUES (?1, 1, ?2) ON CONFLICT (bucket) DO UPDATE SET hits = CASE WHEN window_ends_at <= ?3 THEN 1 ELSE hits + 1 END, window_ends_at = CASE WHEN window_ends_at <= ?3 THEN ?2 ELSE window_ends_at END RETURNING hits, window_ends_at`, bucket, now + window, now,
  )));
  results.forEach((r, i) => { const row = r.results[0] as { hits: number; window_ends_at: number }; if (row.hits > buckets[i]![1]) { const seconds = Math.max(1, Math.ceil((row.window_ends_at - now) / 1000)); throw new AppError(429, "RATE_LIMITED", `Too many attempts. Try again in ${seconds > 90 ? `${Math.ceil(seconds / 60)} minutes` : `${seconds} seconds`}.`, { retryAfterSeconds: seconds }); } });
}
export const clearLimit = (c: Ctx, scope: string, subject: string) => c.var.db.run("DELETE FROM rate_limits WHERE bucket = ?", `${scope}:id:${subject.toLowerCase().slice(0, 120)}`);
