// The work (owner, 17 and 18 Dec 2026): everything a run needs a person for, as one task inbox shared
// by Abi's screen and David's. Overhauled 18 Dec 2026 because the list read as a white sheet of text:
// summary tiles that filter, each task its own card with a coloured edge, the plan behind it, and
// one-tap answers ("Send it as built", "I've replied", "Done") that go to the run as a note. The run
// that raised it acts at its next hourly run and replies on the card. ALFRED never messages a patient.
import { useEffect, useState } from "react";
import { ChevronDown, RefreshCw } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { PROJECT_ID, dayTime } from "@/lib/alfred";
import { NotesThread } from "@/components/notes";
import { Pill, type PillTone } from "@/components/pill";

interface FlagRow {
  key: string; kind: string; ref: string; who: string | null; clinic: string | null; type: string; typeLabel: string;
  text: string; forWhom: "Abi" | "David" | "Both"; since: string | null; urgent: boolean; run: string; next: string;
  ageDays: number | null; plan: { value: number | null; items: string | null; issued: string | null; href: string | null } | null;
  notesOpen: number; lastNote: { body: string; author: string; status: string; reply: string | null; replied_by: string | null } | null;
}
interface Dash {
  both?: FlagRow[]; forAbi: FlagRow[]; forDavid: FlagRow[];
  sources: { key: string; run: string; pushedIso: string | null; stale: boolean }[];
  lists: { kind: string; label: string; href: string; total: number; needLook: number; updatedIso: string | null }[];
  notes: { waiting: number; needYou: number };
}

export const useWorkDashboard = () => useQuery({
  queryKey: ["alfred", "work-dashboard"],
  queryFn: async () => { const r = await fetch(`/api/projects/${PROJECT_ID}/work-dashboard`, { cache: "no-store" }); if (!r.ok) throw new Error("Could not load"); return (await r.json()) as Dash; },
  refetchInterval: 5 * 60_000,
});

const gbp = (n: number | null | undefined) => (n == null ? "" : `£${Math.round(n).toLocaleString("en-GB")}`);
const WHO: Record<string, string> = { Abi: "Abi", David: "David", Both: "Abi and David" };
const age = (d: number | null) => (d == null ? "" : d === 0 ? "Today" : d === 1 ? "1 day" : `${d} days`);

// What each kind of task is, its colour, and the answers that need no typing.
type Group = "urgent" | "reply" | "plan" | "other" | "ack";
const KIND: Record<string, { group: Group; tone: PillTone; edge: string; quick: { label: string; body: string }[]; ask: string }> = {
  message: { group: "reply", tone: "watch", edge: "#C9A25A", quick: [{ label: "I've replied", body: "Done: already replied to by {who}." }], ask: "Tell Claude what to reply, or what to do" },
  reply: { group: "reply", tone: "watch", edge: "#C9A25A", quick: [{ label: "I've replied", body: "Done: already replied to by {who}." }], ask: "Tell Claude what to reply, or what to do" },
  call: { group: "reply", tone: "watch", edge: "#C9A25A", quick: [{ label: "I've called", body: "Done: called by {who}." }], ask: "Tell Claude what happened on the call" },
  goahead: { group: "reply", tone: "good", edge: "#3F7A68", quick: [{ label: "I've booked them", body: "Done: booked by {who}." }], ask: "Tell Claude which time to offer or book" },
  held: { group: "plan", tone: "watch", edge: "#445B72", quick: [{ label: "Send it as built", body: "send it" }, { label: "No plan needed", body: "no plan needed" }], ask: "Or tell Claude what to change, then send" },
  notes: { group: "plan", tone: "watch", edge: "#445B72", quick: [{ label: "No plan needed", body: "no plan needed" }], ask: "Write the plan: Current plan: and the items" },
  order: { group: "other", tone: "info", edge: "#7FA49A", quick: [{ label: "Ordered", body: "ordered" }, { label: "Handed over", body: "collected" }], ask: "Tell Claude what to do" },
  check: { group: "other", tone: "info", edge: "#7FA49A", quick: [{ label: "Done", body: "Done: checked by {who}, nothing more needed." }], ask: "Tell Claude what you found" },
  problem: { group: "other", tone: "act", edge: "#A33A3A", quick: [{ label: "Seen", body: "Seen by {who}." }], ask: "Tell Claude what to do" },
  info: { group: "other", tone: "quiet", edge: "#C9CFD8", quick: [{ label: "Seen", body: "Seen by {who}." }], ask: "Tell Claude what to do" },
  // Acknowledge (owner, 21 Dec 2026): something already answered or done, brought in so it is
  // plainly seen and signed off rather than lost between runs.
  // Gift vouchers (owner, 23 Dec 2026): from ALFRED's own Gift vouchers page, not a run. Answered
  // on that page (or with "Done in ANS" here), so they carry no notes for a run.
  "voucher-prepare": { group: "other", tone: "watch", edge: "#C9A25A", quick: [], ask: "" },
  "voucher-ans": { group: "other", tone: "watch", edge: "#C9A25A", quick: [], ask: "" },
  "voucher-expiring": { group: "other", tone: "watch", edge: "#C9A25A", quick: [], ask: "" },
  ack: { group: "ack", tone: "quiet", edge: "#9DB3A6", quick: [{ label: "Acknowledged", body: "Acknowledged by {who}: already handled, nothing more needed." }], ask: "Tell Claude if anything is still needed" },
};
const kindOf = (f: FlagRow) => KIND[f.type] ?? KIND.info;
const groupOf = (f: FlagRow): Group => (f.urgent ? "urgent" : kindOf(f).group);
// Greyed (owner, 18 Dec 2026): once Abi or David has answered or left a note, the card turns grey
// and drops to the bottom, so what is still white is what still needs someone. A card comes back
// to full colour if the run replies that it needs more.
const handled = (f: FlagRow) => !!f.lastNote && !(f.lastNote.status === "open" && f.lastNote.reply);
// Done (owner, 18 Dec 2026: "these grey, when do they disappear"): once the run has confirmed a note
// as done, the card leaves the list straight away and folds into "Done" at the bottom. A note still
// waiting for the run stays, greyed, so it is plain the run has not picked it up yet.
const isDone = (f: FlagRow) => f.lastNote?.status === "done" || f.lastNote?.status === "closed";

const TILES: { key: Group; label: string; tone: string }[] = [
  { key: "urgent", label: "Urgent", tone: "#A33A3A" },
  { key: "reply", label: "Patients waiting", tone: "#C9A25A" },
  { key: "plan", label: "Plans not sent", tone: "#445B72" },
  { key: "other", label: "To check", tone: "#7FA49A" },
  { key: "ack", label: "Handled, to acknowledge", tone: "#9DB3A6" },
];

async function post(url: string, body: unknown) {
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error((await r.json().catch(() => null))?.error ?? `Saving failed (${r.status})`);
  return r.json().catch(() => null);
}

function Status({ f }: { f: FlagRow }) {
  const n = f.lastNote;
  if (!n) return null;
  if (n.status === "open" && n.reply) return <div className="rounded-[2px] bg-[#F8E6E6] px-3 py-2 text-[0.92rem] text-act"><b>{n.replied_by} needs more:</b> {n.reply}</div>;
  if (n.status === "open") return <div className="rounded-[2px] bg-[#E9EEF4] px-3 py-2 text-[0.92rem] text-slate"><b>{n.author}:</b> "{n.body}". The {f.run} picks this up {f.next}.</div>;
  return <div className="rounded-[2px] bg-[#E6F0EC] px-3 py-2 text-[0.92rem] text-good"><b>{n.replied_by ?? "Done"}:</b> {n.reply ?? "done"}</div>;
}

function Task({ f, author }: { f: FlagRow; author: "David" | "Abi" }) {
  const qc = useQueryClient();
  const k = kindOf(f);
  const [writing, setWriting] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const waiting = f.lastNote?.status === "open" && !f.lastNote.reply;
  // Every card folds (owner, 18 Dec 2026). Open by default, and it closes itself once a note has
  // gone to the run, so what is left open is what still needs someone.
  const [open, setOpen] = useState(!waiting);
  useEffect(() => { if (waiting) setOpen(false); }, [waiting]);
  const summary = waiting ? `Note sent: "${f.lastNote!.body}". The ${f.run} picks it up ${f.next}.` : f.text;
  const quick = async (q: { label: string; body: string }) => {
    setBusy(q.label); setErr(null);
    try {
      await post(`/api/projects/${PROJECT_ID}/notes`, { kind: f.kind, ref: f.ref, label: `${f.typeLabel}: ${f.who ?? f.ref}`, body: q.body.replace("{who}", author), author });
      ["work-dashboard", "notes", "work", "notes-summary"].forEach((key) => qc.invalidateQueries({ queryKey: ["alfred", key] }));
    } catch (e: any) { setErr(e.message); } finally { setBusy(null); }
  };
  const tickAns = async () => {
    setBusy("ans"); setErr(null);
    try {
      const r = await fetch(`/api/projects/${PROJECT_ID}/gift-vouchers/${encodeURIComponent(f.ref)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ setUpInAns: true }) });
      if (!r.ok) throw new Error((await r.json().catch(() => null))?.error ?? `Saving failed (${r.status})`);
      ["work-dashboard", "gift-vouchers"].forEach((key) => qc.invalidateQueries({ queryKey: ["alfred", key] }));
    } catch (e: any) { setErr(e.message); } finally { setBusy(null); }
  };
  return (
    <li className={`${handled(f) ? "bg-[#EEF0F3] opacity-60" : "bg-white"} border border-[rgba(31,42,68,0.10)] rounded-[2px] overflow-hidden`} style={{ borderLeft: `5px solid ${handled(f) ? "#C9CFD8" : f.urgent ? "#A33A3A" : k.edge}` }}>
      <div className="p-4 sm:p-5 space-y-3">
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="w-full text-left flex items-start justify-between gap-3 normal-case tracking-normal">
          <div className="min-w-0">
            <p className="font-serif text-[1.3rem] leading-tight text-ink">{f.who ?? f.typeLabel}</p>
            <p className="text-[0.85rem] text-ink-2">{[f.clinic, `for ${WHO[f.forWhom] ?? f.forWhom}`].filter(Boolean).join(" · ")}</p>
          </div>
          <div className="flex flex-col items-end gap-1 shrink-0">
            {handled(f) ? <Pill tone="quiet">Handled</Pill> : f.urgent ? <Pill tone="act">Urgent</Pill> : <Pill tone={k.tone}>{f.typeLabel}</Pill>}
            {f.ageDays != null && <span className={`text-[0.8rem] ${f.ageDays >= 3 ? "text-act font-semibold" : "text-ink-2"}`}>{age(f.ageDays)}</span>}
          </div>
          <ChevronDown aria-hidden className={`w-5 h-5 shrink-0 mt-1 text-ink-2 transition-transform ${open ? "rotate-180" : ""}`} />
        </button>
        {!open && <p className={`text-[0.92rem] line-clamp-1 ${waiting ? "text-slate" : "text-ink-2"}`}>{summary}</p>}
        {open && <>
        <p className="text-[1rem] leading-relaxed text-ink">{f.text}</p>
        {f.plan && (f.plan.items || f.plan.value) && (
          <div className="rounded-[2px] bg-[#F5F7F9] px-3 py-2 text-[0.9rem] text-ink-2">
            <span className="font-semibold text-ink">Plan{f.plan.value ? ` ${gbp(f.plan.value)}` : ""}:</span> {f.plan.items}
            {f.plan.href && <> · <a href={f.plan.href} target="_blank" rel="noreferrer" className="underline text-slate">Open the plan</a></>}
          </div>
        )}
        <Status f={f} />
        {f.kind === "vouchers" && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {f.type === "voucher-ans" && (
              <button type="button" disabled={!!busy} onClick={() => void tickAns()}
                className="min-h-[40px] px-4 rounded-[2px] text-[0.88rem] font-semibold normal-case tracking-normal bg-ink text-white disabled:opacity-50">{busy ? "Saving" : "Done in ANS"}</button>
            )}
            <Link href="/clinic/gift-vouchers" className="min-h-[40px] inline-flex items-center px-4 rounded-[2px] text-[0.88rem] font-semibold bg-white text-ink border border-[rgba(31,42,68,0.25)]">Open Gift vouchers</Link>
          </div>
        )}
        {!waiting && f.kind !== "vouchers" && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {k.quick.filter((q) => q.body !== "send it" || !!f.plan).map((q, i) => (
              <button key={q.label} type="button" disabled={!!busy} onClick={() => quick(q)}
                className={`min-h-[40px] px-4 rounded-[2px] text-[0.88rem] font-semibold normal-case tracking-normal disabled:opacity-50 ${i === 0 ? "bg-ink text-white" : "bg-white text-ink border border-[rgba(31,42,68,0.25)]"}`}>
                {busy === q.label ? "Sending" : q.label}
              </button>
            ))}
            <button type="button" onClick={() => setWriting(!writing)} aria-expanded={writing}
              className="min-h-[40px] px-3 text-[0.88rem] font-semibold text-slate underline normal-case tracking-normal">{writing ? "Close" : "Tell Claude…"}</button>
          </div>
        )}
        {err && <p className="text-[0.85rem] text-act">{err}</p>}
        {waiting && (
          <button type="button" onClick={() => setWriting(!writing)} className="text-[0.85rem] text-slate underline">{writing ? "Hide the thread" : "Change or add to your note"}</button>
        )}
        {writing && <NotesThread kind={f.kind} itemRef={f.ref} label={`${f.typeLabel}: ${f.who ?? f.ref}`} run={f.run} next={f.next} author={author} placeholder={k.ask} />}
        </>}
      </div>
    </li>
  );
}

// One shared inbox on both screens. who decides whose name goes on an answer given from this screen.
export function WorkDashboard({ who = "David" }: { who?: "David" | "Abi" }) {
  const { data, isError, dataUpdatedAt, isFetching } = useWorkDashboard();
  const qc = useQueryClient();
  // Refresh (owner, 18 Dec 2026): reloads everything ALFRED holds straight away. The runs themselves
  // still check the inboxes, ANS and the plan app on their hourly schedule.
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const refresh = async () => {
    setBusy(true); setSaid(null);
    try {
      const r = await post(`/api/projects/${PROJECT_ID}/refresh`, {});
      setSaid(r?.connected ? `Plans and skincare pulled from the plan app now. Patient messages come in with the hourly diary run.` : `Reloaded. Plans, skincare and messages come in with the hourly runs.`);
    } catch (e: any) { setSaid(`Could not reach the plan app (${e.message}). Showing the last hourly update.`); }
    await qc.invalidateQueries({ queryKey: ["alfred"] });
    setBusy(false);
  };
  const [filter, setFilter] = useState<Group | "all">("all");
  if (isError) return <p className="text-[0.9rem] text-act">The work list could not load. Try again in a minute.</p>;
  if (!data) return null;
  const neverReported = data.sources.filter((s) => !s.pushedIso);
  const stale = data.sources.filter((s) => s.pushedIso && s.stale);
  const everything = [...(data.both ?? []), ...data.forAbi, ...data.forDavid];
  const done = everything.filter(isDone);
  const all = everything.filter((f) => !isDone(f))
    .sort((x, y) => Number(handled(x)) - Number(handled(y)) || Number(y.urgent) - Number(x.urgent) || (y.ageDays ?? 0) - (x.ageDays ?? 0));
  const count = (g: Group) => all.filter((f) => groupOf(f) === g && !handled(f)).length;
  const shown = filter === "all" ? all : all.filter((f) => groupOf(f) === filter);
  const plans = data.lists.find((l) => l.kind === "plans");
  const orders = data.lists.find((l) => l.kind === "orders");
  return (
    <section className="space-y-4" id="work" aria-labelledby="work-h">
      <div className="flex items-end justify-between gap-3 flex-wrap">
        <div>
          <h2 id="work-h" className="section-title">Needs a person</h2>
          <p className="text-[0.9rem] text-ink-2">Patient messages on every channel (email and everything in GHL: WhatsApp, Instagram, Messenger, texts), plans and go-aheads. Same list for Abi and David; the runs check every hour.</p>
        </div>
        <div className="flex items-center gap-3">
          {filter !== "all" && <button type="button" onClick={() => setFilter("all")} className="text-[0.88rem] font-semibold text-slate underline normal-case tracking-normal">Show all {all.length}</button>}
          <button type="button" onClick={refresh} disabled={busy || isFetching}
            className="inline-flex items-center gap-2 min-h-[38px] px-3 rounded-[2px] bg-white border border-[rgba(31,42,68,0.25)] text-[0.85rem] font-semibold text-ink normal-case tracking-normal disabled:opacity-60">
            <RefreshCw aria-hidden className={`w-4 h-4 ${busy || isFetching ? "animate-spin" : ""}`} />
            {busy || isFetching ? "Refreshing" : `Refresh${dataUpdatedAt ? `, ${new Date(dataUpdatedAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" })}` : ""}`}
          </button>
        </div>
      </div>

      {said && <p className="text-[0.85rem] text-slate">{said}</p>}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 sm:gap-3">
        {TILES.map((t) => {
          const n = count(t.key);
          const on = filter === t.key;
          return (
            <button key={t.key} type="button" onClick={() => setFilter(on ? "all" : t.key)} aria-pressed={on}
              className={`text-left bg-white border rounded-[2px] px-4 py-3 normal-case tracking-normal ${on ? "border-ink ring-1 ring-ink" : "border-[rgba(31,42,68,0.10)]"}`}
              style={{ borderTop: `4px solid ${n ? t.tone : "#D5DDE7"}` }}>
              <span className={`block font-serif text-[2rem] leading-none tabular ${n ? "text-ink" : "text-ink-muted"}`}>{n}</span>
              <span className="block mt-1 text-[0.85rem] font-semibold text-ink-2">{t.label}</span>
            </button>
          );
        })}
      </div>

      {shown.length === 0
        ? <p className="bg-white border border-[rgba(31,42,68,0.10)] rounded-[2px] px-4 py-6 text-center text-ink-2">{all.length ? "Nothing in this group." : "Nothing needs a person right now."}</p>
        : <ul className="space-y-3">{shown.map((f) => <Task key={f.key} f={f} author={who} />)}</ul>}
      {done.length > 0 && (
        <details className="bg-white border border-[rgba(31,42,68,0.10)] rounded-[2px] px-4 py-3">
          <summary className="cursor-pointer text-[0.9rem] font-semibold text-ink-2">Done, {done.length}: {done.map((f) => f.who ?? f.typeLabel).join(", ")}</summary>
          <ul className="mt-2 space-y-1.5">
            {done.map((f) => <li key={f.key} className="text-[0.88rem] text-ink-2"><span className="font-semibold text-ink">{f.who ?? f.typeLabel}:</span> {f.lastNote?.reply || f.lastNote?.body}</li>)}
          </ul>
        </details>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-3">
        {plans && <a href={plans.href} className="bg-white border border-[rgba(31,42,68,0.10)] rounded-[2px] px-4 py-3 block no-underline">
          <span className="block text-[0.85rem] font-semibold text-ink-2">Treatment plans</span>
          <span className="block text-[1.05rem] text-ink">{plans.total} plans{plans.needLook ? <>, <span className="text-watch font-semibold">{plans.needLook} need a look</span></> : ""}</span>
        </a>}
        {orders && <a href={orders.href} className="bg-white border border-[rgba(31,42,68,0.10)] rounded-[2px] px-4 py-3 block no-underline">
          <span className="block text-[0.85rem] font-semibold text-ink-2">Skincare orders</span>
          <span className="block text-[1.05rem] text-ink">{orders.total} orders{orders.needLook ? <>, <span className="text-watch font-semibold">{orders.needLook} need a look</span></> : ""}</span>
        </a>}
        <a href="/notes" className="bg-white border border-[rgba(31,42,68,0.10)] rounded-[2px] px-4 py-3 block no-underline">
          <span className="block text-[0.85rem] font-semibold text-ink-2">Your notes to the runs</span>
          <span className={`block text-[1.05rem] ${data.notes.needYou ? "text-act font-semibold" : "text-ink"}`}>{data.notes.needYou ? `${data.notes.needYou} need you` : data.notes.waiting ? `${data.notes.waiting} waiting for a run` : "None waiting"}</span>
        </a>
      </div>

      {(neverReported.length > 0 || stale.length > 0) && (
        <p className="text-[0.8rem] text-ink-2">
          {neverReported.map((s) => `The ${s.run} has not reported here yet.`).join(" ")}
          {stale.map((s) => ` The ${s.run} last reported ${dayTime(s.pushedIso!)}.`).join("")}
        </p>
      )}
    </section>
  );
}
