// The clinic's operating picture on Today (owner, 15 Dec 2026: "It's now the core of our business").
// Three blocks, all from the server's brief: the week against target, the people to chase, and the
// clinic day. People are first name and initial only; a tick is saved so the next refresh does not
// bring them back. Nothing here sends a message: the copy button puts a draft on the clipboard.
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { PROJECT_ID } from "@/lib/alfred";
import { Section, PhoneMore } from "@/components/page";
import { Sources } from "@/components/fresh";
import { DiaryBars } from "@/components/charts";

const gbp0 = (n: number) => `£${Math.round(n).toLocaleString("en-GB")}`;
const DOT: Record<string, string> = { good: "bg-good", watch: "bg-watch", act: "bg-act", none: "bg-line-strong" };
const WORD: Record<string, string> = { good: "On target", watch: "Close", act: "Behind", none: "Not measured yet" };
const TEXT: Record<string, string> = { good: "text-good", watch: "text-watch", act: "text-act", none: "text-ink-2" };
const day = (ymd: string, o: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short" }) => new Date(ymd + "T12:00:00Z").toLocaleDateString("en-GB", { ...o, timeZone: "UTC" });

async function mark(body: Record<string, unknown>) {
  const r = await fetch(`/api/projects/${PROJECT_ID}/chase`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? "Could not save that");
}

export function Scorecard({ op }: { op: any }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <Section title="This week against target" id="week" keepOpen note="Winchester">
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-2.5">
        {op.scorecard.map((s: any) => (
          <button key={s.key} type="button" onClick={() => setOpen(open === s.key ? null : s.key)} aria-expanded={open === s.key}
            className={`text-left rounded-xl border bg-card px-3.5 py-3 grid gap-1 content-start min-w-0 ${open === s.key ? "border-ink" : "border-card-border"}`}>
            <span className="text-[0.82rem] leading-snug text-ink-2 min-h-[2.3em]">{s.label}</span>
            <b className="font-sans tabular text-[1.65rem] sm:text-[1.9rem] leading-none font-extrabold tracking-[-0.02em] text-ink">{s.value ?? "n/a"}</b>
            <span className="text-[0.78rem] text-ink-2">Target {s.target}</span>
            <span className={`inline-flex items-center gap-1.5 text-[0.78rem] font-semibold ${TEXT[s.state]}`}><span className={`w-2 h-2 rounded-full ${DOT[s.state]}`} />{WORD[s.state]}</span>
          </button>
        ))}
      </div>
      {open && (() => { const s = op.scorecard.find((x: any) => x.key === open); return s ? <p className="text-[0.95rem] text-ink leading-relaxed max-w-[62ch]"><b className="font-semibold">{s.label}, {s.clinic}.</b> {s.note}</p> : null; })()}
      {!open && <p className="text-[0.85rem] text-ink-2">Tap a number to see what it is made of.</p>}
      <Sources chips={op.sources} />
    </Section>
  );
}

function draft(r: any) {
  const first = String(r.who).split(" ")[0];
  return r.kind === "plan-follow-up"
    ? `Hi ${first}, it's Abi from Abi Peters Skin Clinic. I just wanted to check your treatment plan reached you, and to see if you have any questions about it. If you'd like to go ahead, you can book here: https://www.abipetersskinclinic.co.uk/book-consultation/ or just reply to this message. Abi`
    : `Hi ${first}, it's Abi from Abi Peters Skin Clinic. It was lovely to meet you at your consultation. If you have any questions, or you'd like to book, just reply to this message or book here: https://www.abipetersskinclinic.co.uk/book-consultation/ Abi`;
}

function ChaseItem({ r, reasons, onDone }: { r: any; reasons: string[]; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const go = async (action: string, reason?: string) => {
    setBusy(true); setErr(null);
    try { await mark({ id: r.id, action, reason, who: r.who, kind: r.kind, clinic: r.clinic }); onDone(); }
    catch (e) { setErr(e instanceof Error ? e.message : "Could not save that"); setBusy(false); }
  };
  const copy = async () => { try { await navigator.clipboard.writeText(draft(r)); setCopied(true); setTimeout(() => setCopied(false), 2500); } catch { setErr("Could not copy: select the text instead."); } };
  const btn = "min-h-[40px] px-3.5 rounded-full text-[0.82rem] font-semibold disabled:opacity-50";
  return (
    <li className="py-3.5 grid gap-2 min-w-0">
      <div className="flex items-baseline gap-2 min-w-0">
        <b className="text-[1.02rem] font-semibold text-ink">{r.who}</b>
        <span className="text-[0.8rem] text-ink-2">{r.clinic}</span>
        {r.value != null && <span className="ml-auto tabular text-[1rem] font-semibold text-ink">{gbp0(r.value)}</span>}
      </div>
      <p className="text-[0.93rem] text-ink-2 leading-snug">{r.what}{r.last?.action === "contacted" ? ` Messaged ${day(r.last.at.slice(0, 10), { day: "numeric", month: "short" })}, still nothing.` : ""}</p>
      {!why ? (
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy} onClick={() => go("contacted")} className={`${btn} bg-ink text-white`}>Messaged</button>
          <button type="button" disabled={busy} onClick={() => go("booked")} className={`${btn} border border-ink text-ink`}>Booked</button>
          <button type="button" disabled={busy} onClick={() => setWhy(true)} className={`${btn} border border-line-strong text-ink`}>Not going ahead</button>
          <button type="button" onClick={copy} className={`${btn} underline text-ink-2 px-1`}>{copied ? "Copied" : "Copy a message"}</button>
          {r.href && <a href={r.href} target="_blank" rel="noreferrer" className={`${btn} underline text-ink-2 px-1 inline-flex items-center`}>Open</a>}
        </div>
      ) : (
        <div className="grid gap-2">
          <span className="text-[0.85rem] text-ink-2">Why not? This builds the picture of why people say no.</span>
          <div className="flex flex-wrap gap-2">
            {reasons.map((x) => <button key={x} type="button" disabled={busy} onClick={() => go("lost", x)} className={`${btn} border border-line-strong text-ink`}>{x}</button>)}
            <button type="button" onClick={() => setWhy(false)} className={`${btn} underline text-ink-2 px-1`}>Back</button>
          </div>
        </div>
      )}
      {err && <p className="text-[0.85rem] text-act">{err}</p>}
    </li>
  );
}

export function Chase({ op }: { op: any }) {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: ["alfred"] });
  const rows: any[] = op.chase ?? [];
  const o = op.outcomes;
  const head = rows.length ? `${rows.length} to chase${op.chaseValue ? `, ${gbp0(op.chaseValue)} in plans` : ""}` : undefined;
  return (
    <Section title="People to chase" id="chase" keepOpen note={head}>
      {rows.length === 0 ? (
        <p className="text-ink-2">{op.measured || op.plans ? "Nobody is waiting on you today." : "The list appears after the next clinic refresh: every treatment plan with no answer, and every consultation with nothing booked."}</p>
      ) : (
        <PhoneMore items={rows} phone={4} wide={8} more={(n) => `Show ${n} more`} className="grid gap-2 min-w-0"
          render={(shown) => <ul className="divide-y divide-border -my-1">{shown.map((r: any) => <ChaseItem key={r.id} r={r} reasons={op.reasons} onDone={refresh} />)}</ul>} />
      )}
      <p className="text-[0.85rem] text-ink-2 leading-relaxed max-w-[62ch]">
        Biggest plan first. Someone you have messaged comes back after five days if nothing has changed.
        {op.waitingOnThem ? ` ${op.waitingOnThem} messaged and waiting.` : ""}
        {o && (o.booked || o.lost) ? ` Last ${o.days} days: ${o.booked} booked, ${o.lost} not going ahead${Object.keys(o.reasons).length ? ` (${Object.entries(o.reasons).map(([k, v]) => `${k} ${v}`).join(", ")})` : ""}.` : ""}
        {" "}ALFRED never sends a message: Copy a message gives you the words.
      </p>
    </Section>
  );
}

export function ClinicDays({ op }: { op: any }) {
  const days: any[] = op.days ?? [];
  const ahead: any[] = (op.ahead ?? []).filter((w: any) => w.winchester);
  if (!days.length && !ahead.length) return null;
  const label = (d: string) => d === op.today ? "Today" : day(d);
  return (
    <Section title="The clinic" id="clinic-days" keepOpen>
      {days.length > 0 && (
        <ul className="divide-y divide-border -my-1">
          {days.slice(0, 3).map((d) => (
            <li key={d.date} className="py-2.5 flex items-baseline gap-3 min-w-0">
              <span className="w-[6.5rem] shrink-0 text-[0.92rem] text-ink-2">{label(d.date)}</span>
              <span className="min-w-0 flex-1 text-[1rem] text-ink">{d.clinic}: {d.treatments} {d.treatments === 1 ? "treatment" : "treatments"}, {d.consultations} {d.consultations === 1 ? "consultation" : "consultations"}{d.first ? `, ${d.first} to ${d.last}` : ""}{d.freeMins ? `. ${Math.round(d.freeMins / 30) / 2} h free` : ""}</span>
              {d.bookedValue ? <span className="tabular text-[0.95rem] font-semibold text-ink shrink-0">{gbp0(d.bookedValue)}</span> : null}
            </li>
          ))}
        </ul>
      )}
      {ahead.length > 0 && (
        <div className="grid gap-2">
          <span className="text-[0.82rem] text-ink-2">How full Winchester is, week by week</span>
          <DiaryBars ariaLabel="How full the Winchester diary is in each of the coming weeks"
            days={ahead.map((w) => ({ label: w.label === "This week" ? "This week" : w.label, booked: w.winchester.bookedMins, open: w.winchester.bookedMins + w.winchester.openMins }))} />
        </div>
      )}
    </Section>
  );
}
