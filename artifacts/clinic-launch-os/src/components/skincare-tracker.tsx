// Skincare tracker on the front page (owner, 18 Dec 2026: "I'm lost on it"). Every skincare order
// that is not finished, in five columns from sold to collected, so it is plain at a glance what has
// to be ordered, what is on its way and what is sitting on the shelf waiting for someone.
// Data: the orders list (items-orders, pushed hourly by the go-ahead responder from the plan app's
// Skincare list). Tap an order to open the full list with its notes.
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useWork } from "@/components/notes";
import { PROJECT_ID, dayMonth } from "@/lib/alfred";
import { STAGES, stageOf, type StageKey } from "@/lib/order-stage";

const gbp = (n: number | null | undefined) => (n == null ? "" : `£${Math.round(n).toLocaleString("en-GB")}`);
const daysSince = (s: string | null | undefined) => (s ? Math.max(0, Math.floor((Date.now() - Date.parse(s.length <= 10 ? `${s}T12:00:00Z` : s)) / 86400000)) : null);

// Five stages (owner, 18 Dec 2026): to pay, to order, ordered, ready to collect, collected.
type Col = { key: string; title: string; hint: string; colour: string; pick: (o: any) => boolean; when: (o: any) => string; next?: { step: string; label: string } };
const WHEN: Record<StageKey, (o: any) => string> = {
  pay: (o) => `Sold ${o.soldAt ? dayMonth(o.soldAt) : ""}, not paid`,
  order: (o) => `Paid ${o.soldAt ? dayMonth(o.soldAt) : ""}`,
  ordered: (o) => `Ordered ${dayMonth(o.orderedAt)}${o.paid ? "" : ". Not paid yet"}`,
  ready: (o) => `Arrived ${dayMonth(o.arrivedAt)}${o.collectBy ? `. ${o.collectBy}` : ""}${o.paid ? "" : ". Not paid yet"}`,
  collected: (o) => `Collected ${dayMonth(o.collectedAt)}`,
};
const COLS: Col[] = STAGES.map((st) => ({
  key: st.key, title: st.label, hint: st.key === "collected" ? "Last 14 days" : st.hint, colour: st.colour, next: st.next, when: WHEN[st.key],
  pick: (o: any) => stageOf(o) === st.key && (st.key !== "collected" || (daysSince(o.collectedAt) ?? 99) <= 14),
}));

// The status move: one tap per step. Saved in the plan app at once when ALFRED is connected to it,
// otherwise left for the go-ahead responder, which applies it within the hour.
export function StepButton({ o, next, author }: { o: any; next: { step: string; label: string }; author: "David" | "Abi" }) {
  const qc = useQueryClient();
  const [state, setState] = useState<"idle" | "busy" | "later" | "error">("idle");
  const [said, setSaid] = useState("");
  const pending = o.notesOpen && /^Status from ALFRED/.test(String(o.lastNote?.body ?? ""));
  if ((pending || state === "later") && !said) return <span className="block mt-1.5 text-[0.8rem] text-slate">Change saved, applied at the next hourly run.</span>;
  const go = async () => {
    setState("busy");
    try {
      const r = await fetch(`/api/projects/${PROJECT_ID}/orders/${encodeURIComponent(o.ref)}/step`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ step: next.step, author, who: o.who }) });
      if (!r.ok) throw new Error();
      const j = await r.json();
      setState(j.saved === "now" ? "idle" : "later");
      if (next.step === "ready") setSaid(j.emailed ? `Emailed ${j.emailed} with collection times.${j.emailProblem ? ` ${j.emailProblem}` : ""}` : j.emailProblem ?? "");
      await qc.invalidateQueries({ queryKey: ["alfred"] });
    } catch { setState("error"); }
  };
  return (
    <span className="flex items-center gap-2 mt-1.5">
      <button type="button" onClick={go} disabled={state === "busy"}
        className="min-h-[34px] px-3 rounded-[2px] bg-ink text-white text-[0.8rem] font-semibold normal-case tracking-normal disabled:opacity-50">{state === "busy" ? "Saving" : next.label}</button>
      {state === "error" && <span className="text-[0.8rem] text-act">Could not save. Try again.</span>}
      {said && <span className="text-[0.8rem] text-slate">{said}</span>}
    </span>
  );
}

// Change status (owner, 19 Dec 2026): put an order into any stage, backwards as well as forwards,
// from the phone. Same save path as the step button; it never sends the ready email.
export function StatusPicker({ o, author }: { o: any; author: "David" | "Abi" }) {
  const qc = useQueryClient();
  const [state, setState] = useState<"idle" | "busy" | "later" | "error">("idle");
  const current = stageOf(o);
  const pick = async (to: string) => {
    if (!to || to === current) return;
    setState("busy");
    try {
      const r = await fetch(`/api/projects/${PROJECT_ID}/orders/${encodeURIComponent(o.ref)}/step`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ step: `to:${to}`, author, who: o.who }) });
      if (!r.ok) throw new Error();
      const j = await r.json();
      setState(j.saved === "now" ? "idle" : "later");
      await qc.invalidateQueries({ queryKey: ["alfred"] });
    } catch { setState("error"); }
  };
  return (
    <label className="flex items-center gap-2 mt-1.5 text-[0.8rem] text-ink-2">
      <span>Status</span>
      <select value={current} disabled={state === "busy"} onChange={(e) => pick(e.target.value)}
        className="min-h-[34px] px-2 rounded-[2px] border border-[rgba(31,42,68,0.25)] bg-white text-ink text-[0.85rem] disabled:opacity-50">
        {STAGES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
      </select>
      {state === "busy" && <span>Saving</span>}
      {state === "later" && <span>Saved, applied at the next hourly run.</span>}
      {state === "error" && <span className="text-act">Could not save. Try again.</span>}
    </label>
  );
}

export function SkincareTracker({ who = "David" }: { who?: "David" | "Abi" }) {
  const { data } = useWork("orders");
  if (!data) return null;
  const items: any[] = data.items ?? [];
  const open = items.filter((o) => !o.collectedAt);
  const openValue = open.reduce((s, o) => s + (o.saleValue ?? 0), 0);
  return (
    <section className="space-y-4" id="skincare" aria-labelledby="skincare-h">
      <div className="flex items-end justify-between gap-3 flex-wrap">
        <div>
          <h2 id="skincare-h" className="section-title">Skincare tracker</h2>
          <p className="text-[0.9rem] text-ink-2">{open.length ? `${open.length} orders worth ${gbp(openValue)} not collected yet.` : "Every order has been collected."} Updated every hour from the Skincare list.</p>
        </div>
        <a href="/clinic/orders" className="text-[0.88rem] font-semibold text-slate underline">Open the full list</a>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3">
        {COLS.map((c) => {
          const rows = items.filter(c.pick).sort((a, b) => String(a.soldAt ?? "").localeCompare(String(b.soldAt ?? "")));
          return (
            <div key={c.key} className="bg-white border border-[rgba(31,42,68,0.10)] rounded-[2px] flex flex-col" style={{ borderTop: `4px solid ${rows.length ? c.colour : "#D5DDE7"}` }}>
              <div className="px-4 pt-3 pb-2 flex items-baseline justify-between gap-2">
                <div>
                  <p className="text-[0.95rem] font-semibold text-ink">{c.title}</p>
                  <p className="text-[0.78rem] text-ink-2">{c.hint}</p>
                </div>
                <span className={`font-serif text-[1.8rem] leading-none tabular ${rows.length ? "text-ink" : "text-ink-muted"}`}>{rows.length}</span>
              </div>
              {rows.length === 0 ? <p className="px-4 pb-4 text-[0.85rem] text-ink-muted">Nothing here.</p> : (
                <ul className="pb-1">
                  {rows.map((o) => {
                    const warn = c.key !== "collected" && (o.tone === "act" || o.tone === "watch");
                    return (
                      <li key={o.ref} className="border-t border-[rgba(31,42,68,0.08)] px-4 py-2.5">
                        <a href="/clinic/orders" className="block hover:bg-[#FAFBFC] no-underline">
                          <span className="flex items-baseline justify-between gap-2">
                            <span className="font-serif text-[1.05rem] text-ink">{o.who}</span>
                            <span className="text-[0.85rem] text-ink tabular">{gbp(o.saleValue)}</span>
                          </span>
                          <span className="block text-[0.82rem] text-ink-2 line-clamp-2">{o.items}</span>
                          <span className="block text-[0.78rem] text-ink-2 mt-0.5">{c.when(o)}</span>
                          {warn && o.flag && <span className={`block mt-1 text-[0.8rem] font-semibold ${o.tone === "act" ? "text-act" : "text-watch"}`}>{o.flag}</span>}
                        </a>
                        {c.next && <StepButton o={o} next={c.next} author={who} />}
                        <StatusPicker o={o} author={who} />
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
