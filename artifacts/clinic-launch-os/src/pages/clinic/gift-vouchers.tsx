// Gift vouchers (owner, 23 Dec 2026): moved in from the "Gift Voucher Tracker" sheet. One row per
// voucher under its APSC code. Balance is Value minus Used, Expires is Date sold plus 12 months.
// A voucher is only redeemable once it exists in ANS as a voucher discount under its code and value,
// so the "Set up in ANS" tick stays off until David confirms; anything unticked shows on Today, as do
// new sales (To prepare) and vouchers expiring within 30 days with money left. Used, Expired and
// Refunded vouchers grey out like handled work. Buyer details are kept here and nowhere else.
// Making and sending a voucher stays David's to approve in chat; this page records what happened.
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { PROJECT_ID } from "@/lib/alfred";
import { Page, PageHead, Section, longDate } from "@/components/page";
import { Skeleton } from "@/components/ui/skeleton";

interface Voucher {
  id: number; code: string; status: string; value: number; used: number; balance: number; nameOn: string | null; buyer: string | null;
  phone: string | null; email: string | null; delivery: string | null; dateSold: string | null; expires: string | null; notes: string | null;
  setUpInAns: boolean; closed: boolean; expiresInDays: number | null; updatedAt: string;
}
interface Data {
  asOf: string; statuses: string[]; deliveries: string[]; items: Voucher[];
  summary: { sold: number; totalSold: number; stillOwed: number; toPrepare: number; notInAns: number; nextCode: string };
}

const KEY = ["alfred", "gift-vouchers"];
const url = `/api/projects/${PROJECT_ID}/gift-vouchers`;
const gbp = (n: number) => `£${n.toLocaleString("en-GB", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
const lab = "grid gap-1 text-[0.72rem] font-semibold uppercase tracking-[0.12em] text-ink-muted min-w-0";
const field = "min-h-[44px] w-full rounded-xl border border-input px-3 text-[1rem] font-normal normal-case tracking-normal text-ink bg-background";
const TONE: Record<string, string> = {
  "To prepare": "bg-[#F6EBD9] text-[#7A5418]", Sent: "bg-[#E4ECF5] text-[#2D4A6B]", "Ready to collect": "bg-[#F5F0D6] text-[#6B5B14]",
  Collected: "bg-[#E1EFEC] text-[#2E5F55]", "Part used": "bg-[#ECE6F3] text-[#54407A]", Used: "bg-[#E3EFE6] text-[#2F6340]",
  Expired: "bg-[#ECEEF1] text-[#5A6372]", Refunded: "bg-[#F5E3E3] text-[#8A2E2E]",
};

function useVouchers() {
  return useQuery({ queryKey: KEY, queryFn: async () => { const r = await fetch(url, { cache: "no-store" }); if (!r.ok) throw new Error("Could not load the gift vouchers"); return r.json() as Promise<Data>; } });
}

function Tile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="border border-[rgba(31,42,68,0.12)] rounded-[2px] p-3 sm:p-4 min-w-0">
      <p className="text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-ink-muted">{label}</p>
      <p className="font-serif text-[1.5rem] leading-tight text-ink">{value}</p>
      {note && <p className="text-[0.78rem] text-ink-2">{note}</p>}
    </div>
  );
}

function Fact({ k, v }: { k: string; v: React.ReactNode }) {
  return <div className="min-w-0"><dt className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-ink-muted">{k}</dt><dd className="text-[0.95rem] text-ink break-words">{v}</dd></div>;
}

function Row({ v, data, onSave }: { v: Voucher; data: Data; onSave: (code: string, body: Record<string, unknown>) => Promise<boolean> }) {
  const [edit, setEdit] = useState(false);
  const [f, setF] = useState({ status: v.status, used: String(v.used), delivery: v.delivery ?? "", notes: v.notes ?? "" });
  const [busy, setBusy] = useState(false);
  const save = async (body: Record<string, unknown>) => { setBusy(true); const ok = await onSave(v.code, body); setBusy(false); return ok; };
  const expiring = !v.closed && v.balance > 0 && v.expiresInDays != null && v.expiresInDays >= 0 && v.expiresInDays <= 30;
  return (
    <li className={`${v.closed ? "bg-[#EEF0F3] opacity-60" : "bg-white"} border border-[rgba(31,42,68,0.10)] rounded-[2px] p-4 grid gap-3 min-w-0`}
      style={{ borderLeft: `5px solid ${v.closed ? "#C9CFD8" : v.status === "To prepare" || !v.setUpInAns ? "#C9A25A" : "#7FA49A"}` }}>
      <div className="flex items-start justify-between gap-3 min-w-0">
        <div className="min-w-0">
          <p className="text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-ink-muted">{v.code}</p>
          <p className="font-serif text-[1.3rem] leading-tight text-ink">{v.nameOn ?? "No name yet"}</p>
          {v.buyer && v.buyer !== v.nameOn && <p className="text-[0.85rem] text-ink-2">Bought by {v.buyer}</p>}
        </div>
        <span className={`shrink-0 rounded-full px-3 py-1 text-[0.78rem] font-semibold ${TONE[v.status] ?? "bg-wash text-ink"}`}>{v.status}</span>
      </div>
      <dl className="grid grid-cols-3 gap-3">
        <Fact k="Value" v={gbp(v.value)} /><Fact k="Used" v={gbp(v.used)} /><Fact k="Balance" v={<b>{gbp(v.balance)}</b>} />
      </dl>
      <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Fact k="Delivery" v={v.delivery ?? "Not set"} />
        <Fact k="Sold" v={v.dateSold ? longDate(v.dateSold) : "Not set"} />
        <Fact k="Expires" v={v.expires ? <span className={expiring ? "text-act font-semibold" : ""}>{longDate(v.expires)}</span> : "Not set"} />
        <Fact k="Phone" v={v.phone ?? "None"} />
      </dl>
      {v.email && <dl><Fact k="Email" v={v.email} /></dl>}
      {v.notes && <p className="text-[0.88rem] text-ink-2 leading-snug whitespace-pre-wrap">{v.notes}</p>}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <label className="inline-flex items-center gap-2 min-h-[44px] text-[0.92rem] font-semibold text-ink cursor-pointer">
          <input type="checkbox" className="w-5 h-5 accent-[#1F2A44]" checked={v.setUpInAns} disabled={busy} onChange={(e) => void save({ setUpInAns: e.target.checked })} />
          Set up in ANS
        </label>
        {!v.setUpInAns && !["Expired", "Refunded"].includes(v.status) && <span className="text-[0.82rem] text-act">Cannot be redeemed until it is in ANS as a voucher discount of {gbp(v.value)} under {v.code}.</span>}
        <button type="button" onClick={() => setEdit((e) => !e)} aria-expanded={edit} className="ml-auto min-h-[40px] px-4 rounded-full border border-ink text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-ink hover:bg-wash">{edit ? "Close" : "Change"}</button>
      </div>
      {edit && (
        <form className="grid gap-2 sm:grid-cols-3" onSubmit={(e) => { e.preventDefault(); void save({ status: f.status, used: f.used, delivery: f.delivery, notes: f.notes }).then((ok) => ok && setEdit(false)); }}>
          <label className={lab}>Status<select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })} className={field}>{data.statuses.map((s) => <option key={s}>{s}</option>)}</select></label>
          <label className={lab}>Used (£)<input inputMode="decimal" value={f.used} onChange={(e) => setF({ ...f, used: e.target.value })} className={field} /></label>
          <label className={lab}>Delivery<select value={f.delivery} onChange={(e) => setF({ ...f, delivery: e.target.value })} className={field}><option value="">Not set</option>{data.deliveries.map((d) => <option key={d}>{d}</option>)}</select></label>
          <label className={`${lab} sm:col-span-3`}>Notes<textarea rows={3} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} className={`${field} py-2`} /></label>
          <button type="submit" disabled={busy} className="justify-self-start min-h-[44px] px-6 rounded-full bg-ink text-white text-[0.78rem] font-semibold uppercase tracking-[0.14em] disabled:opacity-50">Save</button>
        </form>
      )}
    </li>
  );
}

function AddVoucher({ data, onAdd }: { data: Data; onAdd: (body: Record<string, unknown>) => Promise<boolean> }) {
  const empty = { value: "", nameOn: "", buyer: "", phone: "", email: "", delivery: "Email", dateSold: new Date().toISOString().slice(0, 10), notes: "" };
  const [open, setOpen] = useState(false);
  const [f, setF] = useState(empty);
  if (!open) return <button type="button" onClick={() => setOpen(true)} className="justify-self-start min-h-[44px] px-5 rounded-full border border-ink text-[0.78rem] font-semibold text-ink">Add a voucher as {data.summary.nextCode}</button>;
  const set = (k: keyof typeof empty) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  return (
    <form className="grid gap-2 sm:grid-cols-3 border border-[rgba(31,42,68,0.12)] rounded-[2px] p-4" onSubmit={(e) => { e.preventDefault(); if (parseFloat(f.value) > 0) void onAdd(f).then((ok) => { if (ok) { setF(empty); setOpen(false); } }); }}>
      <p className="sm:col-span-3 text-[0.9rem] text-ink-2">Goes on as <b className="text-ink">{data.summary.nextCode}</b>, To prepare. One code per voucher.</p>
      <label className={lab}>Value (£)<input inputMode="decimal" value={f.value} onChange={set("value")} className={field} /></label>
      <label className={lab}>Name on it<input value={f.nameOn} onChange={set("nameOn")} className={field} /></label>
      <label className={lab}>Delivery<select value={f.delivery} onChange={set("delivery")} className={field}>{data.deliveries.map((d) => <option key={d}>{d}</option>)}</select></label>
      <label className={lab}>Buyer<input value={f.buyer} onChange={set("buyer")} className={field} /></label>
      <label className={lab}>Phone<input value={f.phone} onChange={set("phone")} className={field} /></label>
      <label className={lab}>Email<input type="email" value={f.email} onChange={set("email")} className={field} /></label>
      <label className={lab}>Date sold<input type="date" value={f.dateSold} onChange={set("dateSold")} className={field} /></label>
      <label className={`${lab} sm:col-span-2`}>Notes<input value={f.notes} onChange={set("notes")} className={field} placeholder="Where it was bought, amount paid, card message" /></label>
      <button type="submit" disabled={!(parseFloat(f.value) > 0)} className="justify-self-start min-h-[44px] px-6 rounded-full bg-ink text-white text-[0.78rem] font-semibold uppercase tracking-[0.14em] disabled:opacity-50">Add</button>
    </form>
  );
}

export function GiftVouchersArea() {
  const qc = useQueryClient();
  const { data, isLoading, error } = useVouchers();
  const [err, setErr] = useState<string | null>(null);
  const send = async (method: string, path: string, body: unknown) => {
    setErr(null);
    const r = await fetch(path, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setErr(j.error ?? "Could not save"); return false; }
    qc.setQueryData(KEY, j);
    void qc.invalidateQueries({ queryKey: ["alfred", "work-dashboard"] });
    return true;
  };
  const s = data?.summary;
  const items = [...(data?.items ?? [])].sort((a, b) => Number(a.closed) - Number(b.closed) || a.code.localeCompare(b.code));
  const verdict = !s ? "" : s.sold === 0 ? "No gift vouchers sold yet." : `${gbp(s.stillOwed)} still owed on gift vouchers.`;
  const sub = !s ? "" : [
    s.toPrepare ? `${s.toPrepare} new ${s.toPrepare === 1 ? "sale" : "sales"} to prepare.` : "Nothing to prepare.",
    s.notInAns ? `${s.notInAns} not set up in ANS yet, so ${s.notInAns === 1 ? "it cannot" : "they cannot"} be redeemed until ${s.notInAns === 1 ? "it is" : "they are"}.` : "Every voucher is set up in ANS.",
  ].join(" ");
  return (
    <Page>
      <PageHead eyebrow="Clinic" title="Gift vouchers" back={{ href: "/clinic", label: "Clinic" }}>
        {error ? <p className="text-act">{String((error as Error).message)}</p>
          : isLoading || !data ? <Skeleton className="h-20 w-full max-w-xl rounded-xl" />
          : <div className="pb-6 border-b border-rule"><p className="font-serif text-[1.6rem] sm:text-[1.9rem] leading-snug text-ink">{verdict}</p></div>}
        {data && <p className="text-[0.98rem] text-ink-2 leading-relaxed max-w-[62ch]">{sub}</p>}
      </PageHead>
      {data && s && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <Tile label="Vouchers sold" value={String(s.sold)} />
            <Tile label="Total sold" value={gbp(s.totalSold)} note="face value; VAT is due when redeemed" />
            <Tile label="Still owed" value={gbp(s.stillOwed)} note="balances, not expired or refunded" />
            <Tile label="To prepare" value={String(s.toPrepare)} />
          </div>
          <Section title="Every voucher" note={`Next code ${s.nextCode}`}>
            <ul className="grid gap-3">{items.map((v) => <Row key={v.code} v={v} data={data} onSave={(code, body) => send("PATCH", `${url}/${encodeURIComponent(code)}`, body)} />)}</ul>
            {err && <p className="text-act text-[0.9rem]">{err}</p>}
            <AddVoucher data={data} onAdd={(body) => send("POST", url, body)} />
          </Section>
        </>
      )}
      <p className="text-[0.85rem] text-ink-2 leading-relaxed max-w-[62ch]">Sales from the website (Stripe, then a GHL alert to accounts@) and the ANS voucher shop (an email to abi@, card message from Stripe) come in as To prepare. Nothing goes to a customer until David says send. Buyer details are kept on this page and in the email to them, nowhere else.</p>
    </Page>
  );
}
