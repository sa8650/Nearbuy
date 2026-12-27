import type { Db } from "./db";
const created = (name: string) => `SELECT 1 FROM sqlite_master WHERE name = '${name}'`;
const APPLIED: Record<string, string> = {
  "0001_core_schema.sql": created("admin_audit_logs"),
  "0002_deals_and_reviews.sql": created("reviews"),
  "0003_locations.sql": "SELECT 1 FROM locations WHERE level = 'division' LIMIT 1",
  "0004_categories.sql": "SELECT 1 FROM categories WHERE id = 'cat_other'",
  "0005_reference_data.sql": "SELECT 1 FROM admin_roles WHERE id = 'role_super_admin'",
};
export async function pendingMigrations(db: Db): Promise<string[]> { const pending: string[] = []; for (const [file, sql] of Object.entries(APPLIED)) if (!(await db.one(sql).catch(() => null))) pending.push(file); return pending; }
