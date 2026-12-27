import { Hono } from "hono";
import { DEAL_TRANSITIONS, DELIVERY_METHODS, PAYMENT_ARRANGEMENTS, PAYMENT_METHODS, PAYMENT_STATUSES } from "../../shared/domain";
import type { AppEnv, Ctx } from "../env";
import { newId } from "../lib/crypto";
import { paged, readPage } from "../lib/db";
import { badRequest, conflict, forbidden, notFound } from "../lib/errors";
import { assertOwnAssets, storeAsset } from "../lib/media";
import { limit } from "../lib/ratelimit";
import { requireUser } from "../lib/session";
import { minor, optionalText, readBody, z } from "../lib/validate";
import { parseJson } from "../services/ads";
import { notifyEmail } from "./marketplace";

export const deals = new Hono<AppEnv>();
deals.use("*", async (c, next) => { requireUser(c); await next(); });

interface DealRow {
  id: string;
  advertisement_id: string;
  conversation_id: string;
  buyer_id: string;
  seller_id: string;
  status: string;
  agreed_price_minor: number;
  advance_minor: number;
  remaining_minor: number;
  delivery_charge_minor: number;
  payment_arrangement: string;
  payment_method: string;
  payment_status: string;
  payment_instructions: string;
  payment_reference: string;
  payment_proof_asset_id: string | null;
  delivery_proof_asset_id: string | null;
  delivery_method: string;
  delivery_destination: string;
  delivery_instructions: string;
  delivery_status: string;
  buyer_terms_accepted_at: number | null;
  seller_terms_accepted_at: number | null;
  buyer_confirmed_at: number | null;
  seller_confirmed_at: number | null;
  completed_at: number | null;
  created_at: number;
  updated_at: number;
}

/** A deal is private to its buyer and seller. Administrator roles never inherit this access. */
async function getDeal(c: Ctx, id: string): Promise<DealRow> {
  const row = await c.var.db.one<DealRow>("SELECT * FROM deals WHERE id = ?", id);
  if (!row) throw notFound("Deal");
  const user = requireUser(c);
  if (row.buyer_id !== user.id && row.seller_id !== user.id) throw notFound("Deal");
  return row;
}
const isBuyer = (c: Ctx, d: DealRow): boolean => d.buyer_id === requireUser(c).id;
const isSeller = (c: Ctx, d: DealRow): boolean => d.seller_id === requireUser(c).id;

async function event(c: Ctx, dealId: string, actor: string, name: string, from: string, to: string, note = ""): Promise<void> {
  await c.var.db.run("INSERT INTO deal_events (id, deal_id, actor_id, event, from_status, to_status, note, created_at) VALUES (?,?,?,?,?,?,?,?)", newId("dte"), dealId, actor, name, from, to, note, Date.now());
}
async function notify(c: Ctx, userId: string, title: string, body: string, link: string, kind = "deal"): Promise<void> {
  await c.var.db.run("INSERT INTO notifications (id, user_id, kind, title, body, link, created_at) VALUES (?,?,?,?,?,?,?)", newId("ntf"), userId, kind, title, body, link, Date.now());
}
async function changed(c: Ctx, d: DealRow, status: string, actor: string, note = ""): Promise<void> {
  if (!DEAL_TRANSITIONS[d.status]?.includes(status as never)) throw conflict(`A deal cannot move from ${d.status} to ${status}.`, "INVALID_TRANSITION");
  await c.var.db.run("UPDATE deals SET status = ?, updated_at = ? WHERE id = ?", status, Date.now(), d.id);
  await event(c, d.id, actor, "status_changed", d.status, status, note);
  const other = d.buyer_id === actor ? d.seller_id : d.buyer_id;
  await notify(c, other, `Deal ${status.replaceAll("_", " ")}`, `The deal for this advertisement is now ${status.replaceAll("_", " ")}.`, `/console/${d.buyer_id === actor ? "sales" : "purchases"}/${d.id}`);
  await notifyEmail(c, other, "deals", "dealUpdate", "", "Nearbuy deal", `/console/deals/${d.id}`, status);
}
function requireParticipantAction(c: Ctx, d: DealRow, role: "buyer" | "seller"): void {
  if (role === "buyer" && !isBuyer(c, d)) throw forbidden("Only the buyer can perform this action.");
  if (role === "seller" && !isSeller(c, d)) throw forbidden("Only the seller can perform this action.");
}
function requireOpenDeal(d: DealRow): void {
  if (!["confirmed", "delivery_scheduled"].includes(d.status)) throw conflict("This deal is not open for payment or delivery updates.", "DEAL_NOT_OPEN");
}

deals.get("/", async (c) => {
  const user = requireUser(c);
  const p = readPage(c.req.query(), 20, 50);
  const role = c.req.query("role") === "selling" ? "seller" : c.req.query("role") === "buying" ? "buyer" : "";
  const where = role ? `${role === "seller" ? "seller_id" : "buyer_id"} = ?` : "(buyer_id = ? OR seller_id = ?)";
  const params = role ? [user.id] : [user.id, user.id];
  const [rows, count] = await c.var.db.many<[Record<string, unknown>, { n: number }]>(
    c.var.db.stmt(`SELECT d.*, a.title adTitle, a.slug adSlug, u.full_name otherName FROM deals d JOIN advertisements a ON a.id = d.advertisement_id JOIN users u ON u.id = CASE WHEN d.buyer_id = ? THEN d.seller_id ELSE d.buyer_id END WHERE ${where} ORDER BY d.updated_at DESC LIMIT ? OFFSET ?`, user.id, ...params, p.pageSize, p.offset),
    c.var.db.stmt(`SELECT COUNT(*) n FROM deals d WHERE ${where}`, ...params),
  );
  return c.json(paged(rows, count[0]?.n ?? 0, p));
});

deals.post("/", async (c) => {
  const user = requireUser(c);
  await limit(c, "deal", user.id);
  const body = await readBody(c, z.object({ conversationId: z.string().min(3).max(80) }));
  const v = await c.var.db.one<{ id: string; advertisement_id: string; buyer_id: string; seller_id: string }>("SELECT * FROM conversations WHERE id = ?", body.conversationId);
  if (!v || v.buyer_id !== user.id) throw notFound("Conversation");
  const ad = await c.var.db.one<Record<string, unknown> & { id: string; seller_id: string; price_minor: number; payment_config_json: string; payment_methods_json: string; payment_instructions: string; delivery_methods_json: string; delivery_charge_minor: number }>("SELECT * FROM advertisements WHERE id = ?", v.advertisement_id);
  if (!ad || ad.seller_id !== v.seller_id) throw notFound("Advertisement");
  const existing = await c.var.db.one<{ id: string }>("SELECT id FROM deals WHERE conversation_id = ? AND status NOT IN ('cancelled', 'completed') ORDER BY created_at DESC LIMIT 1", v.id);
  if (existing) throw conflict("This conversation already has an active purchase request.", "DEAL_EXISTS");
  const config = parseJson<Record<string, unknown>>(ad.payment_config_json, {});
  const methods = parseJson<string[]>(ad.delivery_methods_json, []);
  const paymentMethods = parseJson<string[]>(ad.payment_methods_json, []);
  const now = Date.now();
  const dealId = newId("deal");
  const arrangement = String(config.arrangement ?? "cod");
  const advance = Number(config.advanceMinor ?? 0);
  await c.var.db.batch([
    c.var.db.stmt(`INSERT INTO deals (id, advertisement_id, conversation_id, buyer_id, seller_id, agreed_price_minor, advance_minor, remaining_minor, delivery_charge_minor, payment_arrangement, payment_method, payment_status, payment_instructions, delivery_method, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, dealId, ad.id, v.id, v.buyer_id, v.seller_id, ad.price_minor, advance, Number(config.remainingMinor ?? ad.price_minor - advance), ad.delivery_charge_minor, arrangement, paymentMethods[0] ?? "cash", arrangement === "cod" || arrangement === "cod_with_advance" ? "cod_due" : "pending", ad.payment_instructions, methods[0] ?? "pickup", now, now),
    c.var.db.stmt("INSERT INTO deal_events (id, deal_id, actor_id, event, from_status, to_status, note, created_at) VALUES (?,?,?,?,?,?,?,?)", newId("dte"), dealId, user.id, "requested", "", "requested", "Buyer expressed purchase interest", now),
    c.var.db.stmt("INSERT INTO notifications (id, user_id, kind, title, body, link, created_at) VALUES (?,?,?,?,?,?,?)", newId("ntf"), v.seller_id, "deal", "New purchase request", `A buyer wants to purchase ${String(ad.title)}.`, `/console/sales/${dealId}`, now),
  ]);
  await notifyEmail(c, v.seller_id, "deals", "dealUpdate", "", String(ad.title), `/console/sales/${dealId}`, "requested");
  return c.json({ id: dealId, status: "requested" }, 201);
});

deals.get("/:id", async (c) => {
  const d = await getDeal(c, c.req.param("id"));
  const [ad, other, events] = await Promise.all([
    c.var.db.one("SELECT id, title, slug, price_minor, status FROM advertisements WHERE id = ?", d.advertisement_id),
    c.var.db.one("SELECT id, full_name, district, area FROM users WHERE id = ?", isBuyer(c, d) ? d.seller_id : d.buyer_id),
    c.var.db.all("SELECT id, actor_id, event, from_status, to_status, note, created_at FROM deal_events WHERE deal_id = ? ORDER BY created_at", d.id),
  ]);
  return c.json({ deal: d, advertisement: ad, other, events, canReview: isBuyer(c, d) && d.status === "completed" && Boolean(d.buyer_confirmed_at && d.seller_confirmed_at) });
});

deals.post("/:id/accept", async (c) => {
  const d = await getDeal(c, c.req.param("id"));
  requireParticipantAction(c, d, "seller");
  if (d.status !== "requested") throw conflict("This request is not waiting for acceptance.");
  await changed(c, d, "accepted", requireUser(c).id);
  return c.json({ ok: true, status: "accepted" });
});

const agreementBody = z.object({
  agreedPriceMinor: minor,
  advanceMinor: minor,
  remainingMinor: minor,
  deliveryChargeMinor: minor,
  paymentArrangement: z.enum(PAYMENT_ARRANGEMENTS),
  paymentMethod: z.enum(PAYMENT_METHODS),
  paymentInstructions: optionalText(1500),
  deliveryMethod: z.enum(DELIVERY_METHODS),
});

deals.patch("/:id/agreement", async (c) => {
  const d = await getDeal(c, c.req.param("id"));
  if (!isBuyer(c, d) && !isSeller(c, d)) throw forbidden();
  if (!["accepted", "agreed"].includes(d.status)) throw conflict("Accept the purchase request before agreeing terms.");
  const b = await readBody(c, agreementBody);
  if (b.agreedPriceMinor <= 0) throw badRequest("The agreed price must be greater than zero.", "PRICE");
  if (b.advanceMinor > b.agreedPriceMinor || (b.remainingMinor + b.advanceMinor > b.agreedPriceMinor && b.paymentArrangement !== "custom")) throw badRequest("The payment amounts do not add up correctly.", "AMOUNTS");
  if (["full_advance", "partial_advance", "cod_with_advance"].includes(b.paymentArrangement) && b.advanceMinor <= 0) throw badRequest("This arrangement requires an advance payment.", "ADVANCE");
  if (b.paymentArrangement === "full_advance" && (b.advanceMinor !== b.agreedPriceMinor || b.remainingMinor !== 0)) throw badRequest("Full advance must equal the agreed price.", "ADVANCE");
  if (b.paymentArrangement === "partial_advance" && b.advanceMinor >= b.agreedPriceMinor) throw badRequest("Partial advance must be less than the agreed price.", "ADVANCE");
  const now = Date.now();
  await c.var.db.batch([
    c.var.db.stmt(`UPDATE deals SET status = 'agreed', agreed_price_minor = ?, advance_minor = ?, remaining_minor = ?, delivery_charge_minor = ?, payment_arrangement = ?, payment_method = ?, payment_instructions = ?, delivery_method = ?, payment_status = ?, buyer_terms_accepted_at = NULL, seller_terms_accepted_at = NULL, updated_at = ? WHERE id = ?`, b.agreedPriceMinor, b.advanceMinor, b.remainingMinor, b.deliveryChargeMinor, b.paymentArrangement, b.paymentMethod, b.paymentInstructions, b.deliveryMethod, ["cod", "cod_with_advance"].includes(b.paymentArrangement) ? "cod_due" : "pending", now, d.id),
    c.var.db.stmt("INSERT INTO deal_events (id, deal_id, actor_id, event, from_status, to_status, note, created_at) VALUES (?,?,?,?,?,?,?,?)", newId("dte"), d.id, requireUser(c).id, "terms_updated", d.status, "agreed", "Terms changed; both parties must accept them again", now),
  ]);
  const other = isBuyer(c, d) ? d.seller_id : d.buyer_id;
  await notify(c, other, "Payment and delivery terms updated", "Review the new terms and accept them before the seller confirms the deal.", `/console/deals/${d.id}`);
  return c.json({ ok: true, status: "agreed" });
});

deals.post("/:id/terms-accept", async (c) => {
  const d = await getDeal(c, c.req.param("id"));
  if (d.status !== "agreed") throw conflict("Terms can be accepted after they are agreed and before the deal is confirmed.", "TERMS_NOT_OPEN");
  const buyer = isBuyer(c, d);
  const seller = isSeller(c, d);
  if (!buyer && !seller) throw forbidden();
  const already = buyer ? d.buyer_terms_accepted_at : d.seller_terms_accepted_at;
  if (already) throw conflict("You have already accepted these terms.", "TERMS_ACCEPTED");
  const now = Date.now();
  await c.var.db.batch([
    c.var.db.stmt(`UPDATE deals SET ${buyer ? "buyer_terms_accepted_at" : "seller_terms_accepted_at"} = ?, updated_at = ? WHERE id = ?`, now, now, d.id),
    c.var.db.stmt("INSERT INTO deal_events (id, deal_id, actor_id, event, from_status, to_status, note, created_at) VALUES (?,?,?,?,?,?,?,?)", newId("dte"), d.id, requireUser(c).id, "terms_accepted", d.status, d.status, `${buyer ? "Buyer" : "Seller"} accepted the current terms`, now),
  ]);
  await notify(c, buyer ? d.seller_id : d.buyer_id, "Terms accepted", `${buyer ? "The buyer" : "The seller"} accepted the current payment and delivery terms.`, `/console/deals/${d.id}`);
  return c.json({ ok: true, buyerAccepted: Boolean(buyer ? now : d.buyer_terms_accepted_at), sellerAccepted: Boolean(seller ? now : d.seller_terms_accepted_at) });
});

deals.post("/:id/confirm", async (c) => {
  const d = await getDeal(c, c.req.param("id"));
  requireParticipantAction(c, d, "seller");
  if (d.status !== "agreed") throw conflict("Agree on terms before confirming the deal.");
  if (!d.buyer_terms_accepted_at || !d.seller_terms_accepted_at) throw conflict("Both parties must accept the current terms before confirmation.", "TERMS_ACCEPTANCE_REQUIRED");
  await changed(c, d, "confirmed", requireUser(c).id);
  await c.var.db.run("UPDATE advertisements SET status = 'reserved', updated_at = ? WHERE id = ?", Date.now(), d.advertisement_id);
  return c.json({ ok: true, status: "confirmed" });
});

const deliveryBody = z.object({
  deliveryMethod: z.enum(DELIVERY_METHODS),
  deliveryDestination: optionalText(500),
  deliveryInstructions: optionalText(1000),
  deliveryChargeMinor: minor,
  deliveryProofAssetId: z.string().max(80).optional().nullable(),
});

deals.post("/:id/delivery", async (c) => {
  const d = await getDeal(c, c.req.param("id"));
  requireParticipantAction(c, d, "seller");
  if (!["confirmed", "delivery_scheduled"].includes(d.status)) throw conflict("Confirm the deal before adding delivery details.");
  if (["in_transit", "delivered"].includes(d.delivery_status)) throw conflict("Delivery details cannot be changed after dispatch or handover.", "DELIVERY_LOCKED");
  const b = await readBody(c, deliveryBody);
  if (b.deliveryMethod !== "pickup" && !b.deliveryDestination.trim()) throw badRequest("Enter the delivery destination or choose personal pickup.", "DESTINATION");
  const ad = await c.var.db.one<{ delivery_available: number; delivery_methods_json: string }>("SELECT delivery_available, delivery_methods_json FROM advertisements WHERE id = ?", d.advertisement_id);
  const offered = parseJson<string[]>(ad?.delivery_methods_json ?? "[]", []);
  if (b.deliveryMethod !== "pickup" && (!ad?.delivery_available || !offered.includes(b.deliveryMethod))) throw badRequest("The advertisement does not offer this delivery method.", "DELIVERY_METHOD");
  if (b.deliveryProofAssetId) await assertOwnAssets(c, [b.deliveryProofAssetId], ["delivery_proof"]);
  const now = Date.now();
  await c.var.db.batch([
    c.var.db.stmt("UPDATE deals SET delivery_method = ?, delivery_destination = ?, delivery_instructions = ?, delivery_charge_minor = ?, delivery_proof_asset_id = ?, delivery_status = 'scheduled', status = 'delivery_scheduled', updated_at = ? WHERE id = ?", b.deliveryMethod, b.deliveryDestination.trim(), b.deliveryInstructions, b.deliveryChargeMinor, b.deliveryProofAssetId ?? d.delivery_proof_asset_id, now, d.id),
    c.var.db.stmt("INSERT INTO deal_events (id, deal_id, actor_id, event, from_status, to_status, note, created_at) VALUES (?,?,?,?,?,?,?,?)", newId("dte"), d.id, requireUser(c).id, "delivery_updated", d.status, "delivery_scheduled", "Delivery details updated privately", now),
  ]);
  await notify(c, d.buyer_id, "Delivery details updated", "The seller added private delivery information to your deal.", `/console/purchases/${d.id}`);
  return c.json({ ok: true, status: "delivery_scheduled", deliveryStatus: "scheduled" });
});

deals.post("/:id/delivery-status", async (c) => {
  const d = await getDeal(c, c.req.param("id"));
  requireParticipantAction(c, d, "seller");
  if (d.status !== "delivery_scheduled") throw conflict("Save delivery details before updating their status.", "DELIVERY_NOT_SCHEDULED");
  const b = await readBody(c, z.object({ status: z.enum(["scheduled", "in_transit", "delivered"]) }));
  const current = d.delivery_status;
  const valid = b.status === "in_transit" && current === "scheduled" && d.delivery_method !== "pickup"
    || b.status === "delivered" && (current === "in_transit" || current === "scheduled" && d.delivery_method === "pickup");
  if (!valid) throw conflict(`Delivery cannot move from ${current} to ${b.status}.`, "INVALID_DELIVERY_TRANSITION");
  const now = Date.now();
  await c.var.db.batch([
    c.var.db.stmt("UPDATE deals SET delivery_status = ?, updated_at = ? WHERE id = ?", b.status, now, d.id),
    c.var.db.stmt("INSERT INTO deal_events (id, deal_id, actor_id, event, from_status, to_status, note, created_at) VALUES (?,?,?,?,?,?,?,?)", newId("dte"), d.id, requireUser(c).id, "delivery_status_changed", current, b.status, "Delivery status recorded by the seller", now),
  ]);
  await notify(c, d.buyer_id, "Delivery status updated", `Delivery is now ${b.status.replaceAll("_", " ")}.`, `/console/purchases/${d.id}`);
  return c.json({ ok: true, deliveryStatus: b.status });
});

deals.post("/:id/payment", async (c) => {
  const d = await getDeal(c, c.req.param("id"));
  requireParticipantAction(c, d, "seller");
  requireOpenDeal(d);
  const b = await readBody(c, z.object({ paymentStatus: z.enum(PAYMENT_STATUSES), paymentReference: optionalText(200), paymentInstructions: optionalText(1500) }));
  await c.var.db.batch([
    c.var.db.stmt("UPDATE deals SET payment_status = ?, payment_reference = ?, payment_instructions = ?, updated_at = ? WHERE id = ?", b.paymentStatus, b.paymentReference, b.paymentInstructions || d.payment_instructions, Date.now(), d.id),
    c.var.db.stmt("INSERT INTO deal_events (id, deal_id, actor_id, event, from_status, to_status, note, created_at) VALUES (?,?,?,?,?,?,?,?)", newId("dte"), d.id, requireUser(c).id, "payment_updated", d.payment_status, b.paymentStatus, b.paymentReference ? `Reference: ${b.paymentReference}` : "Payment status recorded", Date.now()),
  ]);
  await notify(c, d.buyer_id, "Payment status updated", `Payment is now ${b.paymentStatus.replaceAll("_", " ")}.`, `/console/purchases/${d.id}`);
  return c.json({ ok: true });
});

deals.post("/:id/payment-proof", async (c) => {
  const d = await getDeal(c, c.req.param("id"));
  requireParticipantAction(c, d, "buyer");
  requireOpenDeal(d);
  if (d.payment_status === "cod_due") throw conflict("Cash-on-delivery deals do not need an advance payment proof.", "PAYMENT_PROOF_NOT_REQUIRED");
  const form = await c.req.formData();
  const file = form.get("file");
  const assetId = String(form.get("assetId") ?? "") || null;
  let proofId = assetId;
  if (file instanceof File && file.size) {
    const uploaded = await storeAsset(c, "payment_proof", file, null);
    proofId = uploaded.id;
  }
  if (!proofId) throw badRequest("Choose a payment proof file.");
  if (assetId) await assertOwnAssets(c, [assetId], ["payment_proof"]);
  await c.var.db.run("UPDATE deals SET payment_proof_asset_id = ?, updated_at = ? WHERE id = ?", proofId, Date.now(), d.id);
  await event(c, d.id, requireUser(c).id, "payment_proof_uploaded", d.status, d.status, "Private payment proof uploaded");
  await notify(c, d.seller_id, "Payment proof uploaded", "The buyer uploaded a private payment proof.", `/console/sales/${d.id}`);
  return c.json({ ok: true, assetId: proofId }, 201);
});

deals.post("/:id/complete", async (c) => {
  const d = await getDeal(c, c.req.param("id"));
  const user = requireUser(c);
  if (d.status !== "delivery_scheduled" || d.delivery_status !== "delivered") throw conflict("Delivery must be marked delivered before completion can be confirmed.", "DELIVERY_INCOMPLETE");
  const buyer = isBuyer(c, d);
  const seller = isSeller(c, d);
  if (!buyer && !seller) throw forbidden();
  if (buyer && d.buyer_confirmed_at || seller && d.seller_confirmed_at) throw conflict("You have already confirmed completion.", "COMPLETION_CONFIRMED");
  const now = Date.now();
  const buyerAt = buyer ? now : d.buyer_confirmed_at;
  const sellerAt = seller ? now : d.seller_confirmed_at;
  const complete = Boolean(buyerAt && sellerAt);
  await c.var.db.batch([
    c.var.db.stmt("UPDATE deals SET buyer_confirmed_at = ?, seller_confirmed_at = ?, status = ?, completed_at = ?, delivery_status = 'delivered', updated_at = ? WHERE id = ?", buyerAt, sellerAt, complete ? "completed" : d.status, complete ? now : null, now, d.id),
    c.var.db.stmt("INSERT INTO deal_events (id, deal_id, actor_id, event, from_status, to_status, note, created_at) VALUES (?,?,?,?,?,?,?,?)", newId("dte"), d.id, user.id, complete ? "completed" : "completion_confirmed", d.status, complete ? "completed" : d.status, complete ? "Both parties confirmed completion after delivery" : "One party confirmed completion", now),
  ]);
  if (complete) {
    await c.var.db.run("UPDATE advertisements SET status = 'sold', updated_at = ? WHERE id = ?", now, d.advertisement_id);
    await notify(c, d.buyer_id, "Deal completed", "Both parties confirmed this deal. You can now leave a verified review.", `/console/purchases/${d.id}`);
    await notify(c, d.seller_id, "Deal completed", "Both parties confirmed this deal. The advertisement is now sold.", `/console/sales/${d.id}`);
  } else {
    await notify(c, buyer ? d.seller_id : d.buyer_id, "Completion confirmation received", "Waiting for the other party to confirm completion.", `/console/deals/${d.id}`);
  }
  return c.json({ ok: true, completed: complete, reviewEligible: complete && buyer });
});

deals.post("/:id/cancel", async (c) => {
  const d = await getDeal(c, c.req.param("id"));
  if (d.status === "completed") throw conflict("A completed deal cannot be cancelled.");
  await changed(c, d, "cancelled", requireUser(c).id);
  if (d.status === "confirmed" || d.status === "delivery_scheduled") await c.var.db.run("UPDATE advertisements SET status = 'active', updated_at = ? WHERE id = ?", Date.now(), d.advertisement_id);
  return c.json({ ok: true, status: "cancelled" });
});

deals.post("/:id/review", async (c) => {
  const d = await getDeal(c, c.req.param("id"));
  requireParticipantAction(c, d, "buyer");
  if (d.status !== "completed" || !d.buyer_confirmed_at || !d.seller_confirmed_at) throw forbidden("Both parties must confirm completion before a review is unlocked.", "REVIEW_LOCKED");
  const b = await readBody(c, z.object({ rating: z.number().int().min(1).max(5), body: optionalText(2000) }));
  const existing = await c.var.db.one("SELECT 1 FROM reviews WHERE deal_id = ?", d.id);
  if (existing) throw conflict("This completed deal already has a review.", "REVIEW_EXISTS");
  const now = Date.now();
  const reviewId = newId("rev");
  await c.var.db.batch([
    c.var.db.stmt("INSERT INTO reviews (id, deal_id, reviewer_id, seller_id, rating, body, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)", reviewId, d.id, d.buyer_id, d.seller_id, b.rating, b.body, now, now),
    c.var.db.stmt("INSERT INTO notifications (id, user_id, kind, title, body, link, created_at) VALUES (?,?,?,?,?,?,?)", newId("ntf"), d.seller_id, "review", "You received a verified review", `${b.rating} out of 5 stars for a completed deal.`, `/console/reviews`, now),
  ]);
  return c.json({ id: reviewId, ok: true }, 201);
});

deals.patch("/reviews/:id/response", async (c) => {
  const user = requireUser(c);
  const body = await readBody(c, z.object({ response: optionalText(2000) }));
  const changedRows = await c.var.db.run("UPDATE reviews SET seller_response = ?, seller_responded_at = ?, updated_at = ? WHERE id = ? AND seller_id = ?", body.response, Date.now(), Date.now(), c.req.param("id"), user.id);
  if (!changedRows) throw notFound("Review");
  return c.json({ ok: true });
});
