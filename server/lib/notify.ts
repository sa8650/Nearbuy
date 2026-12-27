import type { Ctx } from "../env";
import { newId } from "./crypto";
import type { Db } from "./db";
export const notifyStmt = (db: Db, userId: string, kind: string, title: string, body: string, link: string): D1PreparedStatement => db.stmt("INSERT INTO notifications (id, user_id, kind, title, body, link, created_at) VALUES (?,?,?,?,?,?,?)", newId("ntf"), userId, kind, title.slice(0, 160), body.slice(0, 1000), link.slice(0, 300), Date.now());
export const auditStmt = (c: Ctx, action: string, targetType: string, targetId: string, summary: string, metadata: Record<string, unknown> = {}): D1PreparedStatement => c.var.db.stmt("INSERT INTO admin_audit_logs (id, actor_id, action, target_type, target_id, summary, metadata, ip_hash, created_at) VALUES (?,?,?,?,?,?,?,?,?)", newId("aud"), c.var.user?.id ?? null, action, targetType, targetId, summary.slice(0, 300), JSON.stringify(metadata), c.var.ipHash, Date.now());

/** Notify only roles explicitly granted the requested administration permission. */
export async function notifyAdmins(c: Ctx, permission: string, kind: string, title: string, body: string, link: string): Promise<void> {
  const rows = await c.var.db.all<{ user_id: string }>(`SELECT m.user_id FROM admin_members m JOIN admin_roles r ON r.id = m.role_id WHERE EXISTS (SELECT 1 FROM json_each(r.permissions) p WHERE p.value = '*' OR p.value = ?)`, permission);
  if (rows.length) await c.var.db.batch(rows.map((row) => notifyStmt(c.var.db, row.user_id, kind, title, body, link)));
}
