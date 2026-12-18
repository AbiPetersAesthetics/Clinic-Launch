// Work lists (owner, 17 Dec 2026): every plan and every skincare order in one place, each with a note
// box the next run reads and answers. Patients appear as first name and initial; nothing clinical.
import { useMemo, useState } from "react";
import { Link } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import { Page, PageHead } from "@/components/page";
import { NotesThread, NoteLine, useNotes, useWork, type Note } from "@/components/notes";
import { Skeleton } from "@/components/ui/skeleton";
import { Pill, type PillTone } from "@/components/pill";
import { PROJECT_ID, dayMonth, dayTime } from "@/lib/alfred";
import { STAGES, stageOf, stageInfo } from "@/lib/order-stage";
import { StepButton } from "@/components/skincare-tracker";

const gbp = (n: number | null | undefined) => (n == null ? "" : `£${Math.round(n).toLocaleString("en-GB")}`);
const TONE: Record<string, string> = { act: "text-act", watch: "text-watch", good: "text-good", quiet: "text-ink-2" };
const BAR: Record<string, string> = { act: "border-l-act", watch: "border-l-watch", good: "border-l-good", info: "border-l-slate", quiet: "border-l-[#C9CFD8]", ink: "border-l-ink" };
const EDGE: Record<string, string> = { act: "border-l-act", watch: "border-l-watch", good: "border-l-sage-deep", quiet: "border-l-transparent" };

// Filters as chips (owner, 18 Dec 2026): the list itself is the page; chips only narrow it.
function Tabs({ tabs, on, set }: { tabs: { key: string; label: string; n: number }[]; on: string; set: (k: string) => void }) {
  return (
    <div className="flex flex-wrap gap-2" role="tablist">
      {tabs.map((t) => (
        <button key={t.key} role="tab" aria-selected={on === t.key} onClick={() => set(t.key)}
          className={`min-h-[36px] px-3.5 rounded-[999px] border text-[0.85rem] font-semibold normal-case tracking-normal ${on === t.key ? "bg-ink text-white border-ink" : "bg-white text-ink border-[rgba(31,42,68,0.18)]"}`}>
          {t.label} <span className={on === t.key ? "text-white/70" : "text-ink-2"}>{t.n}</span>
        </button>
      ))}
    </div>
  );
}

function Fresh({ data }: { data: any }) {
  return (
    <p className="text-[0.85rem] text-ink-2 max-w-[70ch]">
      {data.updatedIso ? `List as at ${dayTime(data.updatedIso)}${data.source ? `, from the ${data.source}` : ""}.` : "Not pushed yet."} Notes on this list are read and answered by the {data.run} ({data.when}); next {data.next}.
    </p>
  );
}

// One row that opens into its detail and note thread.
function ItemRow({ item, kind, run, next, title, meta, children, status }: { item: any; kind: string; run: string; next: string; title: string; meta: string; children?: React.ReactNode; status?: { label: string; tone: PillTone } }) {
  const [open, setOpen] = useState(false);
  return (
    <li className={`border-t border-rule first:border-t-0 border-l-[3px] ${status ? BAR[status.tone] : EDGE[item.tone] ?? "border-l-transparent"} pl-3`}>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="w-full text-left py-3.5 grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1.5 hover:bg-[#FAFBFC]">
        <span className="font-serif text-[1.15rem] text-ink">{title}</span>
        <span className="font-serif text-[1.15rem] text-ink text-right tabular">{gbp(item.value ?? item.saleValue)}</span>
        <span className="text-[0.88rem] text-ink-2">{meta}</span>
        <span className="text-right">{status ? <Pill tone={status.tone}>{status.label}</Pill> : <Pill tone="quiet">{item.stage}</Pill>}</span>
        {(item.flag || item.notes > 0) && (
          <span className="col-span-2 text-[0.88rem]">
            {item.flag && <span className={TONE[item.tone]}>{item.flag}</span>}
            {item.flag && item.notes > 0 && <span className="text-ink-muted">. </span>}
            {item.notes > 0 && <span className={item.lastNote?.status === "open" && item.lastNote?.reply ? "text-act" : "text-slate"}>{item.notesOpen ? `${item.notesOpen} note${item.notesOpen > 1 ? "s" : ""} waiting` : `${item.notes} note${item.notes > 1 ? "s" : ""}, answered`}</span>}
          </span>
        )}
      </button>
      {open && (
        <div className="pb-5 space-y-5">
          {children}
          <NotesThread kind={kind} itemRef={String(item.ref)} label={title} run={run} next={next} />
        </div>
      )}
    </li>
  );
}

// Where a plan stands, as a coloured pill.
function planStatus(p: any): { label: string; tone: PillTone } {
  if (p.stage === "Went ahead") return { label: "Went ahead", tone: "good" };
  if (p.stage === "Went ahead in part") return { label: "Went ahead in part", tone: "good" };
  if (p.stage === "Said no") return { label: "Said no", tone: "quiet" };
  if (p.stage === "No answer, closed") return { label: "Closed, no answer", tone: "quiet" };
  if (p.stage === "Not issued") return { label: "Not sent yet", tone: "watch" };
  if (p.tone === "act") return { label: "Needs a look", tone: "act" };
  if (p.tone === "watch") return { label: "Needs a look", tone: "watch" };
  return { label: "Waiting for an answer", tone: "info" };
}

const STEP_WORD: Record<string, string> = { plan: "Plan sent", unopened: "Did it reach you (unopened)", questions: "Any questions", lastcall: "Last note", other: "Other email" };

export function PlansPage() {
  const { data } = useWork("plans");
  const [tab, setTab] = useState("all");
  const items: any[] = data?.items ?? [];
  const groups = useMemo(() => ({
    attention: items.filter((i) => (i.stage === "Open" || i.stage === "Not issued") && (i.tone === "act" || i.tone === "watch" || i.notesOpen)),
    open: items.filter((i) => i.stage === "Open"),
    ahead: items.filter((i) => /Went ahead/.test(i.stage)),
    closed: items.filter((i) => /Said no|closed/.test(i.stage)),
    all: items,
  }), [items]);
  // Flat list, newest first (owner, 18 Dec 2026), each plan coloured by where it stands.
  const list = ((groups as any)[tab] as any[]).slice().sort((a, b) => String(b.issued ?? "9999").localeCompare(String(a.issued ?? "9999")));
  const openValue = groups.open.reduce((s, i) => s + (i.value ?? 0), 0);
  return (
    <Page>
      <PageHead eyebrow="Patients" title="Treatment plans" back={{ href: "/patients", label: "Patients" }}>
        {data && <p className="font-serif text-[1.35rem] sm:text-[1.6rem] leading-snug text-ink max-w-[40ch]">{groups.open.length} plans worth {gbp(openValue)} are waiting for an answer. {groups.attention.length ? `${groups.attention.length} need a look.` : "None needs a look."}</p>}
        {data && <Fresh data={data} />}
      </PageHead>
      {!data ? <Skeleton className="h-40" /> : (
        <section className="panel space-y-4">
          <Tabs on={tab} set={setTab} tabs={[
            { key: "all", label: "All", n: groups.all.length },
            { key: "attention", label: "Needs a look", n: groups.attention.length },
            { key: "open", label: "Waiting for an answer", n: groups.open.length },
            { key: "ahead", label: "Went ahead", n: groups.ahead.length },
            { key: "closed", label: "Closed", n: groups.closed.length },
          ]} />
          {list.length === 0 ? <p className="text-ink-2 py-4">Nothing here.</p> : (
            <ul>
              {list.map((p) => (
                <ItemRow key={p.ref} item={p} kind="plans" run={data.run} next={data.next} title={`${p.who}, ${p.clinic}`} status={planStatus(p)}
                  meta={`${p.issued ? `Sent ${dayMonth(p.issued)}${p.views ? `, opened ${p.views === 1 ? "once" : `${p.views} times`}` : ", not opened"}` : "Written, not sent to the patient"}${p.touches?.length ? `, ${p.touches.length} email${p.touches.length > 1 ? "s" : ""} sent` : ""}`}>
                  <dl className="grid grid-cols-1 sm:grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-1 sm:gap-y-2 text-[0.92rem]">
                    {p.items && <><dt className="eyebrow pt-0.5">In the plan</dt><dd className="text-ink">{p.items}</dd></>}
                    {p.outcomeNote && <><dt className="eyebrow pt-0.5">Outcome</dt><dd className="text-ink">{p.outcomeNote}{p.outcomeValue ? `, ${gbp(p.outcomeValue)}` : ""}</dd></>}
                    {Array.isArray(p.touches) && p.touches.length > 0 && <><dt className="eyebrow pt-0.5">Emails</dt><dd className="text-ink">{p.touches.map((t: any) => `${STEP_WORD[t.stage] ?? t.stage} ${dayMonth(t.at)}`).join("; ")}</dd></>}
                    {p.replied && <><dt className="eyebrow pt-0.5">Replies</dt><dd className="text-ink">{p.lastFrom === "them" ? "They wrote last, and are waiting" : "They replied and we answered"}</dd></>}
                  </dl>
                  {p.href && <a href={p.href} target="_blank" rel="noreferrer" className="inline-block text-[0.85rem] underline text-slate">Open the plan in the plan app</a>}
                </ItemRow>
              ))}
            </ul>
          )}
        </section>
      )}
    </Page>
  );
}

// Delivery check-in (owner, 18 Dec 2026: "when I have a delivery, I can pack up"): tick every order
// that came in the box, oldest first, and mark them all arrived in one tap.
function DeliveryPanel({ orders }: { orders: any[] }) {
  const qc = useQueryClient();
  const [ticked, setTicked] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  if (!orders.length) return null;
  const chosen = orders.filter((o) => ticked[o.ref]);
  const go = async () => {
    setBusy(true); setSaid("");
    let now = 0, later = 0, failed = 0;
    for (const o of chosen) {
      try {
        const r = await fetch(`/api/projects/${PROJECT_ID}/orders/${encodeURIComponent(o.ref)}/step`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ step: "arrived", author: "David", who: o.who }) });
        if (!r.ok) throw new Error();
        const j = await r.json(); if (j.saved === "now") now++; else later++;
      } catch { failed++; }
    }
    setTicked({}); setBusy(false);
    setSaid(`${now + later} marked arrived${later ? ` (${later} applied at the next hourly run)` : ""}${failed ? `. ${failed} could not be saved, try again` : ""}. Pack them up, oldest first.`);
    await qc.invalidateQueries({ queryKey: ["alfred"] });
  };
  return (
    <div className="rounded-[2px] border border-[rgba(31,42,68,0.15)] bg-[#F5F7F9] p-4 space-y-3">
      <p className="text-[0.95rem] font-semibold text-ink">Delivery in? Tick what came, oldest first.</p>
      <ul className="space-y-1.5">
        {orders.map((o) => (
          <li key={o.ref}>
            <label className="flex items-start gap-3 min-h-[40px] cursor-pointer">
              <input type="checkbox" className="mt-1 w-5 h-5" checked={!!ticked[o.ref]} onChange={(e) => setTicked({ ...ticked, [o.ref]: e.target.checked })} />
              <span className="text-[0.92rem] text-ink"><b>{o.who}</b>{o.clinic ? `, ${o.clinic}` : ""}: {o.items}<span className="text-ink-2"> (ordered {o.orderedAt ? dayMonth(o.orderedAt) : "?"})</span></span>
            </label>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" disabled={busy || !chosen.length} onClick={go} className="min-h-[40px] px-4 rounded-[2px] bg-ink text-white text-[0.88rem] font-semibold normal-case tracking-normal disabled:opacity-40">
          {busy ? "Saving" : `Mark ${chosen.length || ""} arrived`}
        </button>
        <button type="button" onClick={() => setTicked(Object.fromEntries(orders.map((o) => [o.ref, true])))} className="text-[0.85rem] text-slate underline">Tick all</button>
      </div>
      {said && <p className="text-[0.88rem] text-good">{said}</p>}
    </div>
  );
}

// Skincare orders by stage (owner, 18 Dec 2026): to pay, to order, ordered, ready to collect,
// collected. Each order shows its stage and the one tap that moves it on.
export function OrdersPage() {
  const { data } = useWork("orders");
  const [tab, setTab] = useState("open");
  const items: any[] = data?.items ?? [];
  const byStage = (k: string) => items.filter((i) => stageOf(i) === k);
  const open = items.filter((i) => stageOf(i) !== "collected");
  const list = (tab === "open" ? open : tab === "all" ? items : byStage(tab))
    .slice().sort((a, b) => STAGES.findIndex((s) => s.key === stageOf(a)) - STAGES.findIndex((s) => s.key === stageOf(b)) || String(a.soldAt ?? "").localeCompare(String(b.soldAt ?? "")));
  const openValue = open.reduce((s, i) => s + (i.saleValue ?? 0), 0);
  const tone = (k: string): PillTone => (k === "pay" ? "act" : k === "order" ? "watch" : k === "collected" ? "good" : "info");
  return (
    <Page>
      <PageHead eyebrow="Clinic" title="Skincare orders" back={{ href: "/clinic", label: "Clinic" }}>
        {data && <p className="font-serif text-[1.35rem] sm:text-[1.6rem] leading-snug text-ink max-w-[44ch]">{open.length} orders worth {gbp(openValue)} not collected: {STAGES.filter((s) => s.key !== "collected").map((s) => `${byStage(s.key).length} ${s.label.toLowerCase()}`).join(", ")}.</p>}
        {data && <Fresh data={data} />}
      </PageHead>
      {!data ? <Skeleton className="h-40" /> : (
        <section className="panel space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {STAGES.map((s) => {
              const n = byStage(s.key).length;
              const on = tab === s.key;
              return (
                <button key={s.key} type="button" onClick={() => setTab(on ? "open" : s.key)} aria-pressed={on}
                  className={`text-left bg-white border rounded-[2px] px-3 py-2.5 normal-case tracking-normal ${on ? "border-ink ring-1 ring-ink" : "border-[rgba(31,42,68,0.10)]"}`}
                  style={{ borderTop: `4px solid ${n ? s.colour : "#D5DDE7"}` }}>
                  <span className={`block font-serif text-[1.7rem] leading-none tabular ${n ? "text-ink" : "text-ink-muted"}`}>{n}</span>
                  <span className="block mt-1 text-[0.82rem] font-semibold text-ink-2">{s.label}</span>
                </button>
              );
            })}
          </div>
          {(tab === "ordered" || tab === "open") && <DeliveryPanel orders={byStage("ordered").slice().sort((a, b) => String(a.orderedAt ?? "").localeCompare(String(b.orderedAt ?? "")))} />}
          <Tabs on={tab === "all" ? "all" : tab === "open" ? "open" : ""} set={setTab} tabs={[
            { key: "open", label: "Not collected", n: open.length },
            { key: "all", label: "All", n: items.length },
          ]} />
          {list.length === 0 ? <p className="text-ink-2 py-4">Nothing here.</p> : (
            <ul>
              {list.map((o) => {
                const st = stageInfo(o);
                return (
                <ItemRow key={o.ref} item={o} kind="orders" run={data.run} next={data.next} title={`${o.who}${o.clinic ? `, ${o.clinic}` : ""}`}
                  status={{ label: st.label, tone: tone(st.key) }}
                  meta={`${o.items ?? ""}. Sold ${o.soldAt ? dayMonth(o.soldAt) : "?"}${o.paid ? ", paid" : ", not paid"}${o.collectBy ? `. ${o.collectBy}` : ""}`}>
                  <ol className="grid grid-cols-5 gap-2 text-[0.78rem]">
                    {[["Paid", o.paid ? (o.soldAt ?? "yes") : null], ["Ordered", o.orderedAt], ["Arrived", o.arrivedAt], ["Collected", o.collectedAt]].map(([l, at]) => (
                      <li key={l as string} className={`border-t-2 pt-1 ${at ? "border-sage-deep text-ink" : "border-rule text-ink-muted"}`}>
                        <span className="block font-semibold uppercase tracking-[0.12em] text-[0.66rem]">{l}</span>{at ? (at === "yes" ? "yes" : dayMonth(String(at))) : "not yet"}
                      </li>
                    ))}
                  </ol>
                  {st.next && <StepButton o={o} next={st.next} author="David" />}
                  <dl className="grid grid-cols-1 sm:grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-1 sm:gap-y-2 text-[0.92rem]">
                    <dt className="eyebrow pt-0.5">Items</dt><dd className="text-ink">{o.items}</dd>
                    {o.note && <><dt className="eyebrow pt-0.5">Note</dt><dd className="text-ink">{o.note}</dd></>}
                    {o.ansInvoice && <><dt className="eyebrow pt-0.5">ANS invoice</dt><dd className="text-ink">{o.ansInvoice}</dd></>}
                    {o.stockCost != null && <><dt className="eyebrow pt-0.5">Cost</dt><dd className="text-ink">{gbp(o.stockCost)}, so {gbp((o.saleValue ?? 0) - o.stockCost)} kept before VAT</dd></>}
                  </dl>
                </ItemRow>
                );
              })}
            </ul>
          )}
        </section>
      )}
    </Page>
  );
}

export function NotesPage() {
  const qc = useQueryClient();
  const { data } = useNotes();
  const [tab, setTab] = useState("open");
  const notes: Note[] = data?.notes ?? [];
  const g = { open: notes.filter((n) => n.status === "open"), needYou: notes.filter((n) => n.status === "open" && n.reply), done: notes.filter((n) => n.status !== "open"), all: notes };
  const list = (g as any)[tab] as Note[];
  const act = async (id: number, action: string) => {
    await fetch(`/api/projects/${PROJECT_ID}/notes/${id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) });
    qc.invalidateQueries({ queryKey: ["alfred"] });
  };
  const HREF: Record<string, string> = { plans: "/patients/plans", consults: "/patients/plans", orders: "/clinic/orders", general: "/notes" };
  return (
    <Page>
      <PageHead eyebrow="More" title="Notes" back={{ href: "/more", label: "More" }}>
        <p className="font-serif text-[1.35rem] sm:text-[1.6rem] leading-snug text-ink max-w-[40ch]">{g.open.length ? `${g.open.length} notes are waiting for a run.` : "No notes are waiting."}{g.needYou.length ? ` ${g.needYou.length} need you.` : ""}</p>
        <p className="text-[0.85rem] text-ink-2 max-w-[70ch]">Leave a note on any plan or order and the run that owns that list reads it on its next run, does what it can within its rules, and replies here. A note for nothing in particular goes to the morning brief.</p>
      </PageHead>
      <section className="panel space-y-4">
        <Tabs on={tab} set={setTab} tabs={[{ key: "open", label: "Waiting", n: g.open.length }, { key: "needYou", label: "Needs you", n: g.needYou.length }, { key: "done", label: "Answered", n: g.done.length }, { key: "all", label: "All", n: g.all.length }]} />
        {list.length === 0 ? <p className="text-ink-2 py-4">Nothing here.</p> : (
          <ul>{list.map((n) => (
            <div key={n.id}>
              <Link href={HREF[n.kind] ?? "/notes"} className="block pt-3 text-[0.85rem] text-slate underline">{n.label ?? n.kind}</Link>
              <NoteLine n={n} onAction={act} />
            </div>
          ))}</ul>
        )}
      </section>
      <section className="space-y-4 border-t border-rule pt-6">
        <h2 className="section-title">A general note</h2>
        <NotesThread kind="general" itemRef="general" label="General note" run="morning brief" next={data?.kinds?.find((k: any) => k.kind === "general")?.next} />
      </section>
    </Page>
  );
}
