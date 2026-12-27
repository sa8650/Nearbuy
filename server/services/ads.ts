import { dayKey, hasPermission, money } from "../../shared/domain";
import type { Ctx } from "../env";
import { likeTerm, paged, readPage, type Db, type Page } from "../lib/db";
import { mediaUrl } from "../lib/media";
import { newId } from "../lib/crypto";

export const PUBLIC_AD_WHERE = "a.status = 'active' AND a.moderation_status = 'approved' AND a.expires_at > ? AND a.seller_id IN (SELECT id FROM users WHERE status = 'active')";
const CARD_SELECT = `SELECT a.id, a.slug, a.title, a.description, a.price_minor price, a.negotiable, a.condition, a.status, a.district, a.area, a.division, a.created_at, a.published_at,
  u.id seller_id, u.full_name seller_name, c.name category, c.slug category_slug,
  (SELECT m.object_key FROM advertisement_images i JOIN media_assets m ON m.id = i.asset_id WHERE i.advertisement_id = a.id ORDER BY i.position LIMIT 1) image_key,
  (SELECT COUNT(*) FROM favorites f WHERE f.advertisement_id = a.id) favorite_count,
  (SELECT COUNT(*) FROM advertisement_views v WHERE v.advertisement_id = a.id) views
  FROM advertisements a JOIN users u ON u.id = a.seller_id JOIN categories c ON c.id = a.category_id`;
export interface AdCardRow extends Record<string, unknown> { id: string; slug: string; title: string; description: string; price: number; negotiable: number; condition: string; status: string; district: string; area: string; division: string; created_at: number; published_at: number | null; seller_id: string; seller_name: string; category: string; category_slug: string; image_key: string | null; favorite_count: number; views: number }
export function toCard(row: AdCardRow) {
  return {
    id: row.id, slug: row.slug, title: row.title, description: row.description,
    price: row.price, negotiable: Boolean(row.negotiable), condition: row.condition,
    status: row.status, district: row.district, area: row.area, division: row.division,
    image: mediaUrl(row.image_key), category: row.category, categorySlug: row.category_slug,
    sellerId: row.seller_id, sellerName: row.seller_name, createdAt: row.created_at,
    publishedAt: row.published_at, favoriteCount: row.favorite_count, views: row.views,
  };
}

export async function listAds(c: Ctx, query: Record<string, string>, page: Page = readPage(query)) {
  const where = [PUBLIC_AD_WHERE]; const params: (string | number)[] = [Date.now()];
  const q = query.q?.trim(); if (q) { where.push("(a.title LIKE ? ESCAPE '\\' OR a.description LIKE ? ESCAPE '\\' OR a.brand LIKE ? ESCAPE '\\' OR a.model LIKE ? ESCAPE '\\' OR c.name LIKE ? ESCAPE '\\')"); const term = likeTerm(q); params.push(term, term, term, term, term); }
  if (query.category) { where.push("(c.id = ? OR c.slug = ? OR c.parent_id = (SELECT id FROM categories WHERE slug = ?))"); params.push(query.category, query.category, query.category); }
  if (query.subcategory) { where.push("(a.subcategory_id = ? OR (SELECT slug FROM categories WHERE id = a.subcategory_id) = ?)"); params.push(query.subcategory, query.subcategory); }
  if (query.seller) { where.push("a.seller_id = ?"); params.push(query.seller); }
  if (query.condition) { where.push("a.condition = ?"); params.push(query.condition); }
  if (query.minPrice) { where.push("a.price_minor >= ?"); params.push(Math.max(0, Math.round(Number(query.minPrice) * 100))); }
  if (query.maxPrice) { where.push("a.price_minor <= ?"); params.push(Math.max(0, Math.round(Number(query.maxPrice) * 100))); }
  const locationColumn = (column: "division" | "district" | "area", value: string, upazila = false) => { where.push(`(a.${column} = ? OR EXISTS (SELECT 1 FROM advertisement_targets t WHERE t.advertisement_id = a.id AND (t.${column} = ?${upazila ? " OR t.upazila = ?" : ""})))`); params.push(value, value, ...(upazila ? [value] : [])); };
  if (query.division) locationColumn("division", query.division);
  if (query.district) locationColumn("district", query.district);
  if (query.area) locationColumn("area", query.area, true);
  const sort = query.sort === "price_asc" ? "a.price_minor ASC" : query.sort === "price_desc" ? "a.price_minor DESC" : query.sort === "featured" ? "a.is_featured DESC, a.published_at DESC" : "a.published_at DESC";
  const whereSql = where.join(" AND ");
  const [rows, count] = await c.var.db.many<[AdCardRow, { n: number }]>(
    c.var.db.stmt(`${CARD_SELECT} WHERE ${whereSql} ORDER BY ${sort}, a.id LIMIT ? OFFSET ?`, ...params, page.pageSize, page.offset),
    c.var.db.stmt(`SELECT COUNT(*) n FROM advertisements a JOIN categories c ON c.id = a.category_id WHERE ${whereSql}`, ...params),
  );
  return paged(rows.map(toCard), count[0]?.n ?? 0, page);
}

export async function cardsByIds(c: Ctx, ids: string[]): Promise<ReturnType<typeof toCard>[]> { const wanted = [...new Set(ids.filter(Boolean))].slice(0, 100); if (!wanted.length) return []; const rows = await c.var.db.all<AdCardRow>(`${CARD_SELECT} WHERE a.id IN (SELECT value FROM json_each(?))`, JSON.stringify(wanted)); const byId = new Map(rows.map((r) => [r.id, r])); return wanted.map((id) => byId.get(id)).filter((r): r is AdCardRow => Boolean(r)).map(toCard); }

export interface AdDetailRow extends Record<string, unknown> { id: string; seller_id: string; category_id: string; subcategory_id: string | null; title: string; slug: string; description: string; brand: string; model: string; condition: string; price_minor: number; negotiable: number; specifications_json: string; warranty: string; district: string; area: string; division: string; status: string; moderation_status: string; moderation_note: string; is_featured: number; published_at: number | null; expires_at: number; delivery_available: number; delivery_methods_json: string; delivery_charge_minor: number; payment_config_json: string; payment_methods_json: string; payment_instructions: string; created_at: number; updated_at: number; seller_name: string; seller_district: string; seller_area: string; seller_status: string; category: string; category_slug: string; subcategory: string | null }
export async function findAd(c: Ctx, slug: string, includeOwner = false): Promise<AdDetailRow | null> { const row = await c.var.db.one<AdDetailRow>(`SELECT a.*, u.full_name seller_name, u.district seller_district, u.area seller_area, c.name category, c.slug category_slug, sc.name subcategory, u.status seller_status FROM advertisements a JOIN users u ON u.id = a.seller_id JOIN categories c ON c.id = a.category_id LEFT JOIN categories sc ON sc.id = a.subcategory_id WHERE a.slug = ?`, slug); if (!row) return null; const visible = (row.seller_status === "active" && row.status === "active" && row.moderation_status === "approved" && row.expires_at > Date.now()) || (includeOwner && (row.seller_id === c.var.user?.id || hasPermission(c.var.user?.permissions, "ads.manage"))); return visible ? row : null; }
export async function adImages(c: Ctx, adId: string): Promise<{ id: string; url: string; thumb: string; alt: string }[]> { const rows = await c.var.db.all<{ asset_id: string; object_key: string; thumb_key: string | null; alt: string }>("SELECT i.asset_id, m.object_key, m.thumb_key, i.alt FROM advertisement_images i JOIN media_assets m ON m.id = i.asset_id WHERE i.advertisement_id = ? ORDER BY i.position", adId); return rows.map((r) => ({ id: r.asset_id, url: mediaUrl(r.object_key)!, thumb: mediaUrl(r.thumb_key ?? r.object_key)!, alt: r.alt })); }
export async function adTargets(c: Ctx, adId: string): Promise<{ division: string; district: string; upazila: string; area: string }[]> { return c.var.db.all("SELECT division, district, upazila, area FROM advertisement_targets WHERE advertisement_id = ? ORDER BY division, district, upazila, area", adId); }
export function parseJson<T>(value: string, fallback: T): T { try { return JSON.parse(value) as T; } catch { return fallback; } }
export interface PublicSeller { id: string; fullName: string; district: string; area: string; division: string; description: string; photo: string | null; memberSince: number; activeCount: number; soldCount: number; ratingAvg: number; ratingCount: number; phone: string | null; email: string | null; dateOfBirth: string | null; showSold: boolean }
export async function publicSeller(c: Ctx, sellerId: string): Promise<PublicSeller | null> { const row = await c.var.db.one<Record<string, unknown> & { id: string; full_name: string; district: string; area: string; division: string; profile_description: string; profile_photo_asset_id: string | null; created_at: number; show_phone: number; show_email: number; show_dob: number; show_sold: number; phone: string | null; email: string | null; date_of_birth: string | null }>(`SELECT u.id, u.full_name, u.district, u.area, u.division, u.profile_description, u.profile_photo_asset_id, u.created_at, u.show_phone, u.show_email, u.show_dob, u.show_sold,
  CASE WHEN u.show_phone = 1 THEN u.phone ELSE NULL END phone, CASE WHEN u.show_email = 1 THEN u.email ELSE NULL END email, CASE WHEN u.show_dob = 1 THEN u.date_of_birth ELSE NULL END date_of_birth,
  (SELECT COUNT(*) FROM advertisements a WHERE a.seller_id = u.id AND a.status = 'active' AND a.moderation_status = 'approved' AND a.expires_at > ?) active_count,
  (SELECT COUNT(*) FROM advertisements a WHERE a.seller_id = u.id AND a.status = 'sold') sold_count,
  (SELECT COALESCE(AVG(r.rating), 0) FROM reviews r WHERE r.seller_id = u.id AND r.status = 'visible') rating_avg,
  (SELECT COUNT(*) FROM reviews r WHERE r.seller_id = u.id AND r.status = 'visible') rating_count,
  (SELECT m.object_key FROM media_assets m WHERE m.id = u.profile_photo_asset_id) photo_key
  FROM users u WHERE u.id = ? AND u.status = 'active'`, Date.now(), sellerId); if (!row) return null; return { id: row.id, fullName: row.full_name, district: row.district, area: row.area, division: row.division, description: row.profile_description, photo: mediaUrl(row.photo_key as string | null), memberSince: row.created_at, activeCount: Number(row.active_count), soldCount: row.show_sold ? Number(row.sold_count) : 0, ratingAvg: Number(row.rating_avg), ratingCount: Number(row.rating_count), phone: row.show_phone ? row.phone : null, email: row.show_email ? row.email : null, dateOfBirth: row.show_dob ? row.date_of_birth : null, showSold: Boolean(row.show_sold) }; }
export async function sellerReviews(c: Ctx, sellerId: string, page: Page): Promise<ReturnType<typeof paged<Record<string, unknown>>>> { const [rows, count] = await c.var.db.many<[Record<string, unknown>, { n: number }]>(c.var.db.stmt("SELECT r.id, r.rating, r.body, r.created_at createdAt, r.seller_response sellerResponse, u.full_name reviewerName, d.advertisement_id adId, a.title adTitle FROM reviews r JOIN users u ON u.id = r.reviewer_id JOIN deals d ON d.id = r.deal_id JOIN advertisements a ON a.id = d.advertisement_id WHERE r.seller_id = ? AND r.status = 'visible' ORDER BY r.created_at DESC LIMIT ? OFFSET ?", sellerId, page.pageSize, page.offset), c.var.db.stmt("SELECT COUNT(*) n FROM reviews WHERE seller_id = ? AND status = 'visible'", sellerId)); return paged(rows, count[0]?.n ?? 0, page); }
export async function bumpStat(c: Ctx, adId: string, field: "views" | "unique_reach" | "contact_clicks" | "message_inquiries" | "favorites", amount = 1): Promise<void> { const day = dayKey(); await c.var.db.run(`INSERT INTO advertisement_daily_stats (advertisement_id, day, ${field}) VALUES (?,?,?) ON CONFLICT (advertisement_id, day) DO UPDATE SET ${field} = ${field} + excluded.${field}`, adId, day, amount); }
export async function recordView(c: Ctx, adId: string): Promise<boolean> { const day = dayKey(); const viewer = c.var.ipHash; const first = await c.var.db.run("INSERT INTO advertisement_views (id, advertisement_id, viewer_hash, day, viewed_at) VALUES (?,?,?,?,?) ON CONFLICT (advertisement_id, viewer_hash, day) DO NOTHING", newId("view"), adId, viewer, day, Date.now()); if (!first) return false; await bumpStat(c, adId, "views"); await bumpStat(c, adId, "unique_reach"); return true; }
export const priceLabel = (minor: number): string => money(minor);
