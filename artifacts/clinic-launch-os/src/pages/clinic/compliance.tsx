// Compliance, now that Winchester trades (ALFRED-PLAN.md section 2, Clinic): only dated items that
// can lapse, each with the date it renews. The verdict says what has lapsed or is close; the list is
// in date order with anything not known at the end. A date not known is asked for on an answer card
// in the Inbox (never guessed); it can also be typed here. Renewals inside the week show on Today.
// The planning-era CQC tracker is kept, unchanged, in Archive.
import { useState } from "react";
import { Link } from "wouter";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { PROJECT_ID, useProposals } from "@/lib/alfred";
import { Page, PageHead, Section, Rows, longDate } from "@/components/page";
import { Skeleton } from "@/components/ui/skeleton";

interface Renewal {
  id: number; key: string; kind: string; title: string; who: string | null; clinic: string | null; cycleMonths: number | null;
  renewsOn: string | null; notApplicable: boolean; note: string | null; updatedAt: string;
  status: "lapsed" | "due" | "current" | "unknown" | "not-applicable"; days: number | null;
}
interface Data { asOf: string; kinds: { key: string; label: string }[]; items: Renewal[] }

const KEY = ["alfred", "renewals"];
const url = `/api/projects/${PROJECT_ID}/renewals`;
const ORDER: Record<Renewal["status"], number> = { lapsed: 0, due: 1, current: 2, unknown: 3, "not-applicable": 4 };
const STATUS: Record<Renewal["status"], { dot: string; text: string; word: (r: Renewal) => string }> = {
  lapsed: { dot: "bg-act border-act", text: "text-act", word: (r) => `Lapsed ${longDate(r.renewsOn!)}` },
  due: { dot: "bg-watch border-watch", text: "text-watch", word: (r) => (r.days === 0 ? "Renews today" : `Renews in ${r.days} ${r.days === 1 ? "day" : "days"}, ${longDate(r.renewsOn!)}`) },
  current: { dot: "bg-good border-good", text: "text-good", word: (r) => `Current, renews ${longDate(r.renewsOn!)}` },
  unknown: { dot: "bg-transparent border-ink-muted", text: "text-ink-muted", word: () => "Date not known" },
  "not-applicable": { dot: "bg-transparent border-line-strong", text: "text-ink-muted", word: () => "Does not apply" },
};
const every = (m: number | null) => (m == null ? "" : m === 12 ? "every year" : m % 12 === 0 ? `every ${m / 12} years` : `every ${m} months`);

function useRenewals() {
  return useQuery({ queryKey: KEY, queryFn: async () => { const r = await fetch(url, { cache: "no-store" }); if (!r.ok) throw new Error("Could not load the compliance list"); return r.json() as Promise<Data>; } });
}

function Item({ r, kind, onSave }: { r: Renewal; kind: string; onSave: (id: number, body: Record<string, unknown>) => Promise<boolean> }) {
  const [edit, setEdit] = useState(false);
  const [date, setDate] = useState(r.renewsOn ?? "");
  const [busy, setBusy] = useState(false);
  const S = STATUS[r.status];
  const save = async (body: Record<string, unknown>) => { setBusy(true); const ok = await onSave(r.id, body); setBusy(false); if (ok) setEdit(false); };
  return (
    <li className="py-3 border-b border-border grid gap-1.5 min-w-0">
      <div className="flex items-start gap-3 min-w-0">
        <span className="min-w-0 flex-1">
          <span className={`block font-semibold leading-snug ${r.notApplicable ? "text-ink-muted" : "text-ink"}`}>{r.title}</span>
          <span className="block text-[0.82rem] text-ink-2 leading-snug">{[kind, r.who, r.clinic, every(r.cycleMonths)].filter(Boolean).join(", ")}</span>
        </span>
        <button type="button" onClick={() => setEdit((e) => !e)} aria-expanded={edit} className="shrink-0 min-h-[40px] px-4 rounded-full border border-ink text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-ink hover:bg-wash">{edit ? "Close" : r.status === "unknown" ? "Add date" : "Change"}</button>
      </div>
      <span className={`inline-flex items-center gap-1.5 text-[0.9rem] font-semibold ${S.text}`}><span aria-hidden className={`w-[10px] h-[10px] rounded-full border-2 shrink-0 ${S.dot}`} />{S.word(r)}</span>
      {r.note && <span className="text-[0.82rem] text-ink-2 leading-snug">{r.note}</span>}
      {edit && (
        <form className="flex flex-wrap items-end gap-2 pt-1" onSubmit={(e) => { e.preventDefault(); if (date) void save({ renewsOn: date, notApplicable: false }); }}>
          <label className="grid gap-1 text-[0.72rem] font-semibold uppercase tracking-[0.12em] text-ink-muted">{r.kind === "policy" ? "Next review" : "Renews or runs out on"}
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="min-h-[44px] rounded-xl border border-input px-3 text-[1rem] font-normal normal-case tracking-normal text-ink bg-background" />
          </label>
          <button type="submit" disabled={busy || !date} className="min-h-[44px] px-5 rounded-full bg-ink text-white text-[0.78rem] font-semibold uppercase tracking-[0.14em] disabled:opacity-50">Save</button>
          <button type="button" disabled={busy} onClick={() => void save(r.notApplicable ? { notApplicable: false } : { notApplicable: true })} className="min-h-[44px] px-4 rounded-full border border-ink text-[0.78rem] font-semibold text-ink">{r.notApplicable ? "It applies" : "Does not apply"}</button>
        </form>
      )}
    </li>
  );
}

function AddItem({ kinds, onAdd }: { kinds: Data["kinds"]; onAdd: (body: Record<string, unknown>) => Promise<boolean> }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState(""); const [kind, setKind] = useState("registration"); const [date, setDate] = useState("");
  if (!open) return <button type="button" onClick={() => setOpen(true)} className="justify-self-start min-h-[44px] px-5 rounded-full border border-ink text-[0.78rem] font-semibold text-ink">Add something that can lapse</button>;
  const field = "min-h-[44px] rounded-xl border border-input px-3 text-[1rem] font-normal normal-case tracking-normal text-ink bg-background";
  const lab = "grid gap-1 text-[0.72rem] font-semibold uppercase tracking-[0.12em] text-ink-muted";
  return (
    <form className="grid gap-2 sm:grid-cols-[1fr_auto_auto_auto] sm:items-end" onSubmit={(e) => { e.preventDefault(); if (title.trim()) void onAdd({ title, kind, renewsOn: date || null }).then((ok) => { if (ok) { setTitle(""); setDate(""); setOpen(false); } }); }}>
      <label className={lab}>What<input value={title} onChange={(e) => setTitle(e.target.value)} className={field} placeholder="Fire extinguisher service" /></label>
      <label className={lab}>Kind<select value={kind} onChange={(e) => setKind(e.target.value)} className={field}>{kinds.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}</select></label>
      <label className={lab}>Renews on<input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={field} /></label>
      <button type="submit" disabled={!title.trim()} className="justify-self-start min-h-[44px] px-6 rounded-full bg-ink text-white text-[0.78rem] font-semibold uppercase tracking-[0.14em] disabled:opacity-50">Add</button>
    </form>
  );
}

export function ComplianceArea() {
  const qc = useQueryClient();
  const { data, isLoading, error } = useRenewals();
  const { data: props } = useProposals();
  const [err, setErr] = useState<string | null>(null);
  const send = async (method: string, path: string, body: unknown) => {
    setErr(null);
    const r = await fetch(path, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setErr(j.error ?? "Could not save"); return false; }
    qc.setQueryData(KEY, j);
    void qc.invalidateQueries({ queryKey: ["alfred"] });
    return true;
  };
  const items = [...(data?.items ?? [])].sort((a, b) => ORDER[a.status] - ORDER[b.status] || (a.renewsOn ?? "").localeCompare(b.renewsOn ?? ""));
  const kindLabel = (k: string) => data?.kinds.find((x) => x.key === k)?.label ?? k;
  const live = items.filter((i) => !i.notApplicable);
  const lapsed = live.filter((i) => i.status === "lapsed"), due = live.filter((i) => i.status === "due"), unknown = live.filter((i) => i.status === "unknown");
  const asks = (props?.open ?? []).filter((p) => p.agent === "Compliance").length;
  const verdict = lapsed.length ? `${lapsed.length === 1 ? `${lapsed[0].title} has` : `${lapsed.length} items have`} lapsed.`
    : due.length ? `${due.length === 1 ? `${due[0].title} renews` : `${due.length} items renew`} in the next 30 days.`
    : unknown.length === live.length ? "No renewal date is known yet." : "Nothing lapses in the next 30 days.";
  const sub = unknown.length ? `${unknown.length} of ${live.length} renewal dates are not known${asks ? `; the ${asks === 1 ? "question is" : `${asks} questions are`} in the Inbox` : ""}. Until a date is known, nothing can warn you before it lapses.` : `Every date is known. Each shows on Today in the week it falls, and anything within 30 days is a card on Clinic.`;
  return (
    <Page>
      <PageHead eyebrow="Clinic" title="Compliance" back={{ href: "/clinic", label: "Clinic" }}>
        {error ? <p className="text-act">{String((error as Error).message)}</p>
          : isLoading || !data ? <Skeleton className="h-20 w-full max-w-xl rounded-xl" />
          : <div className="rounded-[10px] bg-ink px-5 py-5 sm:px-7 sm:py-6"><p className="font-sans font-semibold text-[1.3rem] sm:text-[1.6rem] leading-snug text-white">{verdict}</p></div>}
        {data && <p className="text-[0.98rem] text-ink-2 leading-relaxed max-w-[62ch]">{sub}{unknown.length > 0 && asks > 0 && <> <Link href="/inbox" className="underline">Open the Inbox</Link>.</>}</p>}
      </PageHead>
      {data && (
        <Section title="What can lapse, by date" note={`${live.length - unknown.length} of ${live.length} dated`}>
          <Rows>{items.map((r) => <Item key={r.id} r={r} kind={kindLabel(r.kind)} onSave={(id, body) => send("PATCH", `${url}/${id}`, body)} />)}</Rows>
          {err && <p className="text-act text-[0.9rem]">{err}</p>}
          <AddItem kinds={data.kinds} onAdd={(body) => send("POST", url, body)} />
        </Section>
      )}
      <p className="text-[0.85rem] text-ink-2 leading-relaxed max-w-[62ch]">Only dates are kept here; certificates and signed consents stay where they are filed, and nothing about a patient is stored. The planning-era CQC tracker is kept unchanged in the <Link href="/archive/compliance" className="underline">Archive</Link>.</p>
    </Page>
  );
}
