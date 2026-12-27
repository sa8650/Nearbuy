import { CheckCircle2, CreditCard, MapPin, PackageCheck, Truck } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { api, upload } from "../../lib/api";
import { useApi } from "../../lib/hooks";
import { dateTime, money, statusLabel } from "../../lib/format";
import { useSession } from "../../lib/session";
import { Button, Empty, Input, Note, PageHead, Select, StatusBadge, Textarea, useAction } from "../../components/ui";
import { DELIVERY_METHODS, DELIVERY_LABEL, PAYMENT_ARRANGEMENTS, PAYMENT_LABEL, PAYMENT_METHODS, PAYMENT_METHOD_LABEL, PAYMENT_STATUSES } from "../../../shared/domain";

export function DealList({ role }: { role: "buying" | "selling" }) {
  const { data, error, loading } = useApi<{ items: any[]; total: number; page: number; pages: number }>(`/deals?role=${role}`);
  return <div>
    <PageHead title={role === "buying" ? "My purchases" : "My sales"}>{role === "buying" ? "Track purchase requests, agreed terms, payment and delivery." : "Review purchase requests, confirm buyers, arrange delivery and record completion."}</PageHead>
    {loading ? <p className="py-12 text-center text-muted">Loading deals…</p> : error ? <Note tone="danger">{error.message}</Note> : data?.items.length ? <div className="space-y-3">{data.items.map((d) => <Link key={d.id} to={`/console/deals/${d.id}`} className="block rounded-box border bg-surface p-4 transition hover:border-brand"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-lg">{d.adTitle}</h2><p className="mt-1 text-sm text-muted">with {d.otherName}</p></div><StatusBadge status={d.status} /></div><div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm"><span><span className="text-muted">Agreed price </span><strong>{money(d.agreed_price_minor)}</strong></span><span><span className="text-muted">Payment </span>{statusLabel(d.payment_status)}</span><span><span className="text-muted">Delivery </span>{statusLabel(d.delivery_status)}</span></div></Link>)}</div> : <Empty title={role === "buying" ? "No purchases yet" : "No sales yet"} icon={role === "buying" ? CreditCard : PackageCheck}>{role === "buying" ? "Find an advertisement and select ‘I want to buy this’ to start a request." : "When a buyer sends a purchase request, it will appear here."}</Empty>}
  </div>;
}

export function DealDetail() {
  const { id = "" } = useParams();
  const { data, error, loading, reload } = useApi<any>(`/deals/${id}`);
  const { user } = useSession();
  const [busy, run] = useAction();
  const [tab, setTab] = useState<"overview" | "terms" | "delivery" | "review">("overview");
  const [terms, setTerms] = useState<any>({});
  const [delivery, setDelivery] = useState<any>({});
  const [payment, setPayment] = useState<any>({});
  const [review, setReview] = useState({ rating: 5, body: "" });
  const [proof, setProof] = useState<File | null>(null);
  const [deliveryProof, setDeliveryProof] = useState<File | null>(null);

  useEffect(() => {
    if (!data?.deal) return;
    const d = data.deal;
    setTerms({ agreedPrice: d.agreed_price_minor / 100, advance: d.advance_minor / 100, remaining: d.remaining_minor / 100, deliveryCharge: d.delivery_charge_minor / 100, paymentArrangement: d.payment_arrangement, paymentMethod: d.payment_method, paymentInstructions: d.payment_instructions, deliveryMethod: d.delivery_method });
    setDelivery({ deliveryMethod: d.delivery_method, deliveryDestination: d.delivery_destination, deliveryInstructions: d.delivery_instructions, deliveryCharge: d.delivery_charge_minor / 100 });
    setPayment({ paymentStatus: d.payment_status, paymentReference: d.payment_reference, paymentInstructions: d.payment_instructions });
  }, [data?.deal?.id, data?.deal?.updated_at]);

  const act = async (path: string, body: unknown = {}, done = "Updated") => {
    const ok = await run(() => api.post(`/deals/${id}/${path}`, body), done);
    if (ok) await reload();
    return ok;
  };
  const saveTerms = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await run(() => api.patch(`/deals/${id}/agreement`, { agreedPriceMinor: Math.round(Number(terms.agreedPrice) * 100), advanceMinor: Math.round(Number(terms.advance) * 100), remainingMinor: Math.round(Number(terms.remaining) * 100), deliveryChargeMinor: Math.round(Number(terms.deliveryCharge) * 100), paymentArrangement: terms.paymentArrangement, paymentMethod: terms.paymentMethod, paymentInstructions: terms.paymentInstructions, deliveryMethod: terms.deliveryMethod }), "Terms saved; both parties must accept them again");
    if (ok) await reload();
  };
  const saveDelivery = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await run(async () => {
      let assetId: string | null = null;
      if (deliveryProof) { const uploaded = await upload("delivery_proof", deliveryProof); assetId = uploaded.id; }
      await api.post(`/deals/${id}/delivery`, { deliveryMethod: delivery.deliveryMethod, deliveryDestination: delivery.deliveryDestination, deliveryInstructions: delivery.deliveryInstructions, deliveryChargeMinor: Math.round(Number(delivery.deliveryCharge) * 100), deliveryProofAssetId: assetId });
    }, "Delivery details saved privately");
    if (ok) { setDeliveryProof(null); await reload(); }
  };
  const savePayment = async (e: React.FormEvent) => { e.preventDefault(); await act("payment", payment, "Payment confirmation saved"); };
  const uploadProof = async () => {
    if (!proof) return;
    const form = new FormData(); form.set("file", proof);
    const ok = await run(() => api.post(`/deals/${id}/payment-proof`, form), "Private payment proof uploaded");
    if (ok) { setProof(null); await reload(); }
  };
  const complete = async () => { await act("complete", {}, "Completion confirmed"); };
  const cancel = async () => { if (window.confirm("Cancel this deal?")) await act("cancel", {}, "Deal cancelled"); };
  const submitReview = async (e: React.FormEvent) => { e.preventDefault(); const ok = await run(() => api.post(`/deals/${id}/review`, review), "Verified review published"); if (ok) { setTab("overview"); await reload(); } };

  if (loading) return <p className="py-12 text-center text-muted">Loading deal…</p>;
  if (error || !data) return <Note tone="danger">{error?.message ?? "Deal not found"}</Note>;
  const d = data.deal;
  const buyer = d.buyer_id === user?.id;
  const seller = d.seller_id === user?.id;
  const buyerAccepted = Boolean(d.buyer_terms_accepted_at);
  const sellerAccepted = Boolean(d.seller_terms_accepted_at);
  const currentAccepted = buyer ? buyerAccepted : sellerAccepted;
  const canTerms = ["accepted", "agreed"].includes(d.status) && (buyer || seller);
  const canAcceptTerms = d.status === "agreed" && (buyer || seller) && !currentAccepted;
  const canConfirm = seller && d.status === "agreed" && buyerAccepted && sellerAccepted;
  const canDelivery = seller && ["confirmed", "delivery_scheduled"].includes(d.status) && !["in_transit", "delivered"].includes(d.delivery_status);
  const canPayment = seller && ["confirmed", "delivery_scheduled"].includes(d.status);
  const alreadyCompletedByMe = buyer ? Boolean(d.buyer_confirmed_at) : Boolean(d.seller_confirmed_at);
  const canComplete = (buyer || seller) && d.status === "delivery_scheduled" && d.delivery_status === "delivered" && !alreadyCompletedByMe;
  const canReview = buyer && d.status === "completed";
  const tabs: ("overview" | "terms" | "delivery" | "review")[] = ["overview", "terms", "delivery", ...(canReview ? ["review" as const] : [])];

  return <div className="mx-auto max-w-5xl">
    <PageHead title={data.advertisement?.title ?? "Deal"} action={<StatusBadge status={d.status} />}><Link to={buyer ? "/console/purchases" : "/console/sales"} className="text-brand hover:underline">← Back to {buyer ? "purchases" : "sales"}</Link></PageHead>
    <div className="mb-5 flex flex-wrap gap-2">{tabs.map((t) => <button key={t} onClick={() => setTab(t)} className={`rounded-full px-4 py-2 text-sm capitalize ${tab === t ? "bg-brand-dark text-white" : "bg-sunken text-muted"}`}>{t === "overview" ? "Deal overview" : t === "terms" ? "Payment terms" : t === "delivery" ? "Delivery & payment" : "Leave a review"}</button>)}</div>

    {tab === "overview" && <div className="grid items-start gap-5 lg:grid-cols-[1fr_320px]">
      <section className="rounded-box border bg-surface p-5">
        <h2 className="text-xl">Agreement summary</h2>
        <dl className="mt-4 grid gap-4 sm:grid-cols-2"><Summary label="Status" value={statusLabel(d.status)} /><Summary label="Agreed price" value={money(d.agreed_price_minor)} /><Summary label="Advance" value={money(d.advance_minor)} /><Summary label="Remaining" value={money(d.remaining_minor)} /><Summary label="Payment" value={`${PAYMENT_LABEL[d.payment_arrangement as keyof typeof PAYMENT_LABEL] ?? d.payment_arrangement} · ${statusLabel(d.payment_status)}`} /><Summary label="Delivery" value={`${DELIVERY_LABEL[d.delivery_method as keyof typeof DELIVERY_LABEL] ?? d.delivery_method} · ${statusLabel(d.delivery_status)}`} /></dl>
        <div className="mt-4 flex flex-wrap gap-2"><StatusBadge status={buyerAccepted ? "accepted" : "pending"} /><span className="text-xs text-muted">Buyer terms {buyerAccepted ? "accepted" : "not accepted"}</span><StatusBadge status={sellerAccepted ? "accepted" : "pending"} /><span className="text-xs text-muted">Seller terms {sellerAccepted ? "accepted" : "not accepted"}</span></div>
        {d.delivery_destination && <div className="mt-5 rounded-ctl bg-sunken p-4"><h3 className="flex items-center gap-2 text-sm font-semibold"><MapPin className="size-4" />Private delivery destination</h3><p className="mt-2 text-sm text-muted">{d.delivery_destination}</p>{d.delivery_instructions && <p className="mt-2 text-sm text-muted">{d.delivery_instructions}</p>}</div>}
        <div className="mt-5 flex flex-wrap gap-2">
          {seller && d.status === "requested" && <Button tone="primary" onClick={() => void act("accept", {}, "Purchase request accepted")}>Accept request</Button>}
          {canAcceptTerms && <Button tone="primary" onClick={() => void act("terms-accept", {}, "Terms accepted")}>Accept current terms</Button>}
          {canConfirm && <Button tone="primary" onClick={() => void act("confirm", {}, "Deal confirmed and advertisement reserved")}>Confirm deal & select buyer</Button>}
          {seller && ["confirmed", "delivery_scheduled"].includes(d.status) && d.delivery_status !== "delivered" && <Button tone="primary" icon={Truck} onClick={() => setTab("delivery")}>Update delivery</Button>}
          {canComplete && <Button tone="primary" icon={CheckCircle2} onClick={() => void complete()}>Confirm completion as {buyer ? "buyer" : "seller"}</Button>}
          {d.status !== "completed" && (buyer || seller) && <Button tone="danger" onClick={() => void cancel()}>Cancel deal</Button>}
        </div>
        {buyer && ["confirmed", "delivery_scheduled"].includes(d.status) && d.payment_status !== "cod_due" && <div className="mt-5 border-t pt-4"><h3 className="text-sm font-semibold">Payment proof (private)</h3><p className="mt-1 text-xs text-muted">Upload evidence directly; Nearbuy does not verify or hold the payment.</p><input type="file" accept="image/*,application/pdf" className="mt-2 block text-sm" onChange={(e) => setProof(e.target.files?.[0] ?? null)} />{proof && <Button size="sm" className="mt-2" onClick={() => void uploadProof()}>Upload proof</Button>}</div>}
        <Note className="mt-5" tone="info">Nearbuy records the agreement and delivery status; it does not process payments, hold funds, or guarantee delivery.</Note>
      </section>
      <aside className="rounded-box border bg-surface p-5"><h2 className="text-lg">Activity</h2><ol className="mt-4 space-y-4">{data.events.map((e: any) => <li key={e.id} className="border-l-2 border-brand-soft pl-3"><p className="text-sm font-medium">{statusLabel(e.event.replaceAll("_", " "))}</p><p className="text-xs text-muted">{dateTime(e.created_at)}</p>{e.note && <p className="mt-1 text-xs text-muted">{e.note}</p>}</li>)}</ol></aside>
    </div>}

    {tab === "terms" && <section className="rounded-box border bg-surface p-5">
      <h2 className="text-xl">Agree payment & delivery terms</h2><p className="mt-1 text-sm text-muted">Both parties must accept the current terms. Editing them resets both acceptances. The seller confirms the final deal separately.</p>
      <div className="mt-4 flex flex-wrap gap-3 text-sm"><span>Buyer: {buyerAccepted ? "accepted" : "not accepted"}</span><span>Seller: {sellerAccepted ? "accepted" : "not accepted"}</span></div>
      <form onSubmit={saveTerms} className="mt-5 grid gap-4 sm:grid-cols-2">
        <Input label="Agreed price (BDT)" type="number" min="0" step="0.01" required value={terms.agreedPrice ?? ""} onChange={(e) => setTerms((t: any) => ({ ...t, agreedPrice: e.target.value }))} />
        <Input label="Advance (BDT)" type="number" min="0" step="0.01" value={terms.advance ?? ""} onChange={(e) => setTerms((t: any) => ({ ...t, advance: e.target.value }))} />
        <Input label="Remaining (BDT)" type="number" min="0" step="0.01" value={terms.remaining ?? ""} onChange={(e) => setTerms((t: any) => ({ ...t, remaining: e.target.value }))} />
        <Input label="Delivery charge (BDT)" type="number" min="0" step="0.01" value={terms.deliveryCharge ?? ""} onChange={(e) => setTerms((t: any) => ({ ...t, deliveryCharge: e.target.value }))} />
        <Select label="Payment arrangement" options={Object.fromEntries(PAYMENT_ARRANGEMENTS.map((p) => [p, PAYMENT_LABEL[p]]))} value={terms.paymentArrangement ?? "cod"} onChange={(e) => setTerms((t: any) => ({ ...t, paymentArrangement: e.target.value }))} />
        <Select label="Payment method" options={Object.fromEntries(PAYMENT_METHODS.map((p) => [p, PAYMENT_METHOD_LABEL[p]]))} value={terms.paymentMethod ?? "cash"} onChange={(e) => setTerms((t: any) => ({ ...t, paymentMethod: e.target.value }))} />
        <Select label="Delivery method" options={Object.fromEntries(DELIVERY_METHODS.map((p) => [p, DELIVERY_LABEL[p]]))} value={terms.deliveryMethod ?? "pickup"} onChange={(e) => setTerms((t: any) => ({ ...t, deliveryMethod: e.target.value }))} />
        <div className="sm:col-span-2"><Textarea label="Payment instructions" value={terms.paymentInstructions ?? ""} onChange={(e) => setTerms((t: any) => ({ ...t, paymentInstructions: e.target.value }))} /></div>
        <div className="flex flex-wrap gap-2 sm:col-span-2"><Button type="submit" tone="primary" busy={busy} disabled={!canTerms}>Save agreed terms</Button>{canAcceptTerms && <Button type="button" onClick={() => void act("terms-accept", {}, "Terms accepted")}>Accept current terms</Button>}</div>
      </form>
    </section>}

    {tab === "delivery" && <div className="grid items-start gap-5 lg:grid-cols-2">
      <form onSubmit={saveDelivery} className="rounded-box border bg-surface p-5"><h2 className="text-xl">Delivery details</h2><p className="mt-1 text-sm text-muted">Only you and the other deal participant can see this destination.</p><div className="mt-4 space-y-4"><Select label="Delivery method" options={Object.fromEntries(DELIVERY_METHODS.map((p) => [p, DELIVERY_LABEL[p]]))} value={delivery.deliveryMethod ?? "pickup"} onChange={(e) => setDelivery((v: any) => ({ ...v, deliveryMethod: e.target.value }))} /><Textarea label="Delivery destination" value={delivery.deliveryDestination ?? ""} onChange={(e) => setDelivery((v: any) => ({ ...v, deliveryDestination: e.target.value }))} /><Textarea label="Delivery instructions" optional value={delivery.deliveryInstructions ?? ""} onChange={(e) => setDelivery((v: any) => ({ ...v, deliveryInstructions: e.target.value }))} /><Input label="Delivery charge (BDT)" type="number" min="0" step="0.01" value={delivery.deliveryCharge ?? ""} onChange={(e) => setDelivery((v: any) => ({ ...v, deliveryCharge: e.target.value }))} /><Input label="Delivery proof (optional)" type="file" accept="image/*,application/pdf" onChange={(e) => setDeliveryProof(e.target.files?.[0] ?? null)} /><Button type="submit" tone="primary" busy={busy} disabled={!canDelivery}>Save delivery privately</Button></div></form>
      <div className="space-y-5">
        <section className="rounded-box border bg-surface p-5"><h2 className="text-xl">Delivery progress</h2><p className="mt-2 text-sm text-muted">Current status: <strong>{statusLabel(d.delivery_status)}</strong></p><p className="mt-2 text-xs text-muted">Courier and local delivery require an in-transit update before handover. Pickup is marked delivered at handover.</p><div className="mt-4 flex flex-wrap gap-2">{seller && d.status === "delivery_scheduled" && d.delivery_method !== "pickup" && d.delivery_status === "scheduled" && <Button tone="primary" onClick={() => void act("delivery-status", { status: "in_transit" }, "Delivery marked in transit")}>Mark in transit</Button>}{seller && d.status === "delivery_scheduled" && (d.delivery_status === "in_transit" || d.delivery_method === "pickup" && d.delivery_status === "scheduled") && <Button tone="primary" onClick={() => void act("delivery-status", { status: "delivered" }, "Delivery marked delivered")}>Mark delivered</Button>}</div></section>
        <form onSubmit={savePayment} className="rounded-box border bg-surface p-5"><h2 className="text-xl">Payment confirmation</h2><p className="mt-1 text-sm text-muted">Record what was actually paid. Nearbuy does not hold funds.</p><div className="mt-4 space-y-4"><Select label="Payment status" options={Object.fromEntries(PAYMENT_STATUSES.map((p) => [p, statusLabel(p)]))} value={payment.paymentStatus ?? "pending"} onChange={(e) => setPayment((v: any) => ({ ...v, paymentStatus: e.target.value }))} /><Input label="Transaction reference" optional value={payment.paymentReference ?? ""} onChange={(e) => setPayment((v: any) => ({ ...v, paymentReference: e.target.value }))} /><Textarea label="Payment instructions / note" optional value={payment.paymentInstructions ?? ""} onChange={(e) => setPayment((v: any) => ({ ...v, paymentInstructions: e.target.value }))} /><Button type="submit" tone="primary" busy={busy} disabled={!canPayment}>Record payment status</Button></div></form>
      </div>
    </div>}

    {tab === "review" && canReview && <section className="mx-auto max-w-2xl rounded-box border bg-surface p-6"><h2 className="text-2xl">Review this completed deal</h2><p className="mt-2 text-sm text-muted">Both parties confirmed completion after delivery, so this review is tied to a verified transaction.</p><form onSubmit={submitReview} className="mt-5 space-y-4"><Select label="Star rating" options={Object.fromEntries([5, 4, 3, 2, 1].map((n) => [String(n), `${n} star${n === 1 ? "" : "s"}`]))} value={String(review.rating)} onChange={(e) => setReview((r) => ({ ...r, rating: Number(e.target.value) }))} /><Textarea label="Written review (optional)" rows={5} value={review.body} onChange={(e) => setReview((r) => ({ ...r, body: e.target.value }))} /><Button type="submit" tone="primary" busy={busy}>Publish verified review</Button></form></section>}
  </div>;
}

function Summary({ label, value }: { label: string; value: string }) { return <div><dt className="text-sm text-muted">{label}</dt><dd className="mt-1 font-medium">{value}</dd></div>; }
