// The clinic's operating picture on Today (owner, 15 Dec 2026: "It's now the core of our business").
// Three blocks, all from the server's brief: the week against target, the people to chase, and the
// clinic day. People are first name and initial only; a tick is saved so the next refresh does not
// bring them back. Nothing here sends a message: the copy button puts a draft on the clipboard.
import { useState, useEffect } from "react";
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

// What the daily takings target is made of, line by line (owner, 23 Dec 2026).
export function TargetMadeOf({ op }: { op: any }) {
  const t = op?.targetSplit;
  if (!t) return null;
  const g = (v: number) => `${v < 0 ? "-" : ""}£${Math.abs(v).toLocaleString("en-GB")}`;
  return (
    <details className="max-w-[40rem]">
      <summary className="cursor-pointer py-2 text-[0.92rem] font-semibold text-ink underline underline-offset-4 decoration-rule">What the {g(t.perDay)} is made of</summary>
      <div className="grid gap-3 pt-2">
        <p className="text-[0.93rem] text-ink leading-relaxed">Winchester needs about {g(t.month)} a month, with VAT, to pay for itself and Abi. Over about {t.days} clinic days that is {g(t.perDay)} a day.</p>
        <table className="w-full text-[0.93rem] text-ink">
          <thead><tr className="text-[0.78rem] text-ink-2"><th className="text-left font-semibold py-1.5">Where it goes</th><th className="text-right font-semibold py-1.5 pl-3">A day</th><th className="text-right font-semibold py-1.5 pl-3">A month</th></tr></thead>
          <tbody>
            {t.lines.map((l: any) => <tr key={l.label} className="border-t border-rule"><td className="py-1.5">{l.label}</td><td className="text-right tabular pl-3">{g(l.perDay)}</td><td className="text-right tabular pl-3">{g(l.month)}</td></tr>)}
            <tr className="border-t border-ink font-semibold"><td className="py-1.5">Target</td><td className="text-right tabular pl-3">{g(t.perDay)}</td><td className="text-right tabular pl-3">{g(t.month)}</td></tr>
          </tbody>
        </table>
        <p className="text-[0.85rem] text-ink-2 leading-relaxed">Costs are next month's, from the cash model. James's loan repayment and the money kept back for the reserve are not in it.</p>
      </div>
    </details>
  );
}

export function Scorecard({ op }: { op: any }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <Section title="This week against target" id="week" note="Winchester">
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
      {open === "takings" && <TargetMadeOf op={op} />}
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
    <Section title="The clinic" id="clinic-days">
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

const TONE: Record<string, string> = { act: "bg-act", watch: "bg-watch", good: "bg-good" };

// What ALFRED sees: the few things that matter most, each a plain sentence with what to do.
export function Insights({ op }: { op: any }) {
  const rows: any[] = op.insights ?? [];
  if (!rows.length) return null;
  return (
    <Section title="What ALFRED sees" id="sees">
      <PhoneMore items={rows} phone={3} wide={6} more={(n) => `Show ${n} more`} className="grid gap-2 min-w-0"
        render={(shown) => (
          <ul className="divide-y divide-border -my-1">
            {shown.map((i: any) => (
              <li key={i.key} className="py-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 min-w-0">
                <span className={`mt-[0.5rem] w-2.5 h-2.5 rounded-full ${TONE[i.tone]}`} />
                <a href={i.href} className="font-semibold text-[1.02rem] leading-snug text-ink">{i.headline}</a>
                <span />
                <p className="text-[0.92rem] text-ink-2 leading-relaxed max-w-[62ch]">{i.detail}</p>
              </li>
            ))}
          </ul>
        )} />
    </Section>
  );
}

function MonthBar({ m, side }: { m: any; side: any }) {
  const have = (side.taken ?? 0) + (side.booked ?? 0);
  const max = Math.max(have, side.plan ?? 0, 1);
  const none = side.taken == null && side.booked == null;
  return (
    <div className="grid gap-1 min-w-0">
      <div className="flex items-baseline gap-2">
        <b className="font-sans tabular text-[1.35rem] font-extrabold tracking-[-0.02em] text-ink">{none ? "n/a" : gbp0(have)}</b>
        <span className="text-[0.82rem] text-ink-2">{none ? "not read yet" : m.when === "last" ? "taken" : `${gbp0(side.taken ?? 0)} taken, ${gbp0(side.booked ?? 0)} booked`}</span>
      </div>
      <div className="relative h-3.5 rounded-full bg-wash overflow-hidden" role="img" aria-label={`${m.label}: ${gbp0(side.taken ?? 0)} taken, ${gbp0(side.booked ?? 0)} booked${side.plan != null ? `, plan ${gbp0(side.plan)}` : ""}`}>
        <span className="absolute inset-y-0 left-0 bg-ink" style={{ width: `${(100 * (side.taken ?? 0)) / max}%` }} />
        <span className="absolute inset-y-0 bg-slate" style={{ left: `${(100 * (side.taken ?? 0)) / max}%`, width: `${(100 * (side.booked ?? 0)) / max}%` }} />
        {side.plan != null && side.plan > 0 && <span className="absolute inset-y-0 w-0.5 bg-act" style={{ left: `calc(${(100 * side.plan) / max}% - 2px)` }} />}
      </div>
      {side.plan != null && <span className="text-[0.78rem] text-ink-2">Plan {gbp0(side.plan)}{!none ? (have >= side.plan ? `, ${gbp0(have - side.plan)} ahead` : `, ${gbp0(side.plan - have)} to go`) : ""}</span>}
    </div>
  );
}

// Last month, this month and next month, taken and booked, for each clinic.
export function Revenue({ op }: { op: any }) {
  const [clinic, setClinic] = useState<"winchester" | "bedhampton" | "total">("winchester");
  const r = op.revenue;
  if (!r) return (
    <Section title="Revenue" id="revenue" keepOpen>
      <p className="text-ink-2">Last month, this month and next month, taken and booked for each clinic, appear here after the next read of ANS invoices.</p>
    </Section>
  );
  const names = { winchester: "Winchester", bedhampton: "Bedhampton", total: "Both clinics" } as const;
  return (
    <Section title="Revenue" id="revenue" keepOpen note={names[clinic]}>
      <div className="flex flex-wrap gap-2">
        {(Object.keys(names) as (keyof typeof names)[]).map((k) => (
          <button key={k} type="button" onClick={() => setClinic(k)} aria-pressed={clinic === k} className={`min-h-[36px] px-3.5 rounded-full text-[0.8rem] font-semibold border ${clinic === k ? "bg-ink text-white border-ink" : "border-line-strong text-ink"}`}>{names[k]}</button>
        ))}
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        {r.months.map((m: any) => (
          <div key={m.month} className="grid gap-1.5 min-w-0">
            <span className="text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-ink-2">{m.label}{m.when === "this" ? ", so far" : m.when === "next" ? ", booked" : ""}</span>
            <MonthBar m={m} side={m[clinic]} />
          </div>
        ))}
      </div>
      <p className="text-[0.82rem] text-ink-2">Dark is taken, grey is booked, the red line is the plan. As invoiced in ANS, with VAT.</p>
      <Track rows={op.track ?? []} clinic={clinic} />
      <Sources chips={[r.source]} />
    </Section>
  );
}

const STATUS: Record<string, string> = { above: "text-good", "on track": "text-good", below: "text-act" };

// Forecast against what happened: every month, the plan as agreed beside what was taken and booked.
// Past months stay on the list, so the record of how each month did against its prediction is kept.
function Track({ rows, clinic }: { rows: any[]; clinic: string }) {
  const [all, setAll] = useState(false);
  const withData = rows.filter((r) => r[clinic]?.plan != null || (r[clinic]?.taken ?? 0) > 0 || (r[clinic]?.booked ?? 0) > 0);
  if (!withData.length) return null;
  const nowAt = withData.findIndex((r) => r.when === "now");
  const shown = all ? withData : withData.slice(Math.max(0, nowAt - 2), nowAt < 0 ? 5 : nowAt + 4);
  const max = Math.max(1, ...withData.map((r) => Math.max((r[clinic].taken ?? 0) + (r[clinic].booked ?? 0), r[clinic].plan ?? 0)));
  return (
    <div className="grid gap-2 pt-2 border-t border-border">
      <span className="text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-ink-2">Forecast against what happened</span>
      <ul className="grid gap-1.5" role="list">
        {shown.map((r) => {
          const s = r[clinic], have = (s.taken ?? 0) + (s.booked ?? 0);
          return (
            <li key={r.month} className={`grid grid-cols-[3.6rem_1fr_auto] items-center gap-2.5 text-[0.84rem] ${r.when === "now" ? "font-semibold" : ""}`}>
              <span className="text-ink-2">{r.label}</span>
              <span className="relative h-3 rounded-full bg-wash overflow-hidden" role="img" aria-label={`${r.label}: ${s.taken != null ? gbp0(have) : "not read"}${s.plan != null ? `, plan ${gbp0(s.plan)}` : ""}`}>
                <span className="absolute inset-y-0 left-0 bg-ink" style={{ width: `${(100 * (s.taken ?? 0)) / max}%` }} />
                <span className="absolute inset-y-0 bg-slate" style={{ left: `${(100 * (s.taken ?? 0)) / max}%`, width: `${(100 * (s.booked ?? 0)) / max}%` }} />
                {s.plan != null && s.plan > 0 && <span className="absolute inset-y-0 w-0.5 bg-act" style={{ left: `calc(${(100 * s.plan) / max}% - 2px)` }} />}
              </span>
              <span className="tabular text-right text-ink whitespace-nowrap">
                {s.taken != null ? gbp0(have) : s.plan != null ? `plan ${gbp0(s.plan)}` : ""}
                {s.status ? <span className={`ml-1.5 ${STATUS[s.status]}`}>{s.status}</span> : null}
              </span>
            </li>
          );
        })}
      </ul>
      {withData.length > shown.length || all ? <button type="button" onClick={() => setAll(!all)} className="justify-self-start underline text-[0.85rem] text-ink-2 min-h-[36px]">{all ? "Show fewer months" : `Show all ${withData.length} months`}</button> : null}
      <span className="text-[0.78rem] text-ink-2 max-w-[62ch]">The plan is the forecast as agreed on 16 November and does not move, so each month is judged against what was predicted for it. Above or below means more than 10% away; this month is judged against where the plan says it should be by today.</span>
    </div>
  );
}

// The plan follow-up schedule, person by person (owner, 15 Dec 2026: "we have an automated follow up
// schedule ... it would be useful to know how many follow ups they have had, of what they will get").
// ALFRED sends nothing and asks nothing here: the cloud plans task does the sending. Only people the
// schedule cannot help are marked as needing you.
const DOTSTEP: Record<string, string> = { sent: "bg-ink border-ink", due: "bg-ink border-ink", missed: "bg-act border-act", ahead: "bg-card border-line-strong" };
export function FollowUps({ op }: { op: any }) {
  const f = op.followUps;
  const [open, setOpen] = useState<string | null>(null);
  if (!f) return null;
  const people: any[] = f.people ?? [];
  const short = (ymd: string) => day(ymd, { weekday: "short", day: "numeric", month: "short" });
  return (
    <Section title="Follow-ups" id="follow-ups" keepOpen note={people.length ? `${f.inSchedule} in the schedule, ${gbp0(f.value)}` : undefined}>
      <p className="text-[0.95rem] text-ink leading-relaxed max-w-[62ch]">
        {f.needsYou ? <><b className="font-semibold">{f.needsYou} need{f.needsYou === 1 ? "s" : ""} you.</b> </> : <>Nobody needs you: the schedule is handling everyone. </>}
        Each plan gets the plan email, a nudge on day 3 if it is not opened, a note on day 7 and one on day 25, then it stops at day 30. A booking, a sale or an outcome stops it sooner.
      </p>
      {people.length > 0 && (
        <PhoneMore items={people} phone={5} wide={10} more={(n) => `Show ${n} more`} className="grid gap-2 min-w-0"
          render={(shown) => (
            <ul className="divide-y divide-border -my-1">
              {shown.map((p: any) => (
                <li key={p.id} className="py-3 grid gap-1.5 min-w-0">
                  <button type="button" onClick={() => setOpen(open === p.id ? null : p.id)} aria-expanded={open === p.id} className="text-left grid gap-1.5 min-w-0">
                    <span className="flex items-baseline gap-2 min-w-0">
                      <b className="text-[1.02rem] font-semibold text-ink">{p.who}</b>
                      <span className="text-[0.8rem] text-ink-2">{p.clinic}</span>
                      {p.value != null && <span className="ml-auto tabular text-[1rem] font-semibold text-ink">{gbp0(p.value)}</span>}
                    </span>
                    <span className="flex items-center gap-2.5 min-w-0">
                      <span className="flex items-center gap-1" aria-hidden>
                        {p.steps.map((s: any) => <span key={s.key} className={`w-2.5 h-2.5 rounded-full border ${DOTSTEP[s.state]}`} />)}
                      </span>
                      <span className="text-[0.88rem] text-ink-2 leading-snug">
                        {p.sent} of {p.of} sent{p.finished ? ", finished" : p.next ? `. Next: ${p.next.label.toLowerCase()}, ${short(p.next.due)}` : ""}{p.opened ? `. Opened ${p.views === 1 ? "once" : `${p.views} times`}` : ". Not opened"}
                      </span>
                    </span>
                    {p.needsYou && <span className="text-[0.88rem] font-semibold text-act">{p.needsYou}</span>}
                  </button>
                  {open === p.id && (
                    <div className="grid gap-1 pl-1">
                      {p.steps.map((s: any) => (
                        <span key={s.key} className="text-[0.86rem] text-ink-2">
                          <b className="font-semibold text-ink">{s.label}</b>: {s.state === "sent" ? `sent ${short(s.sent)}` : s.state === "due" ? `due ${short(s.due)}${p.measured ? "" : ", assumed sent"}` : s.state === "missed" ? `was due ${short(s.due)}, not sent` : `goes ${short(s.due)}`}
                        </span>
                      ))}
                      <span className="text-[0.86rem] text-ink-2">Issued {short(p.issued)}; the schedule ends {short(p.ends)}.</span>
                      {p.href && <a href={p.href} target="_blank" rel="noreferrer" className="underline text-[0.86rem] text-ink-2 min-h-[36px] inline-flex items-center">Open the plan</a>}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )} />
      )}
      {!f.measured && people.length > 0 && <p className="text-[0.82rem] text-ink-2">Counts follow the schedule's dates until the morning refresh reads what was actually sent from the accounts inbox.</p>}
      {f.noPlan?.length > 0 && (
        <div className="grid gap-1.5 pt-2 border-t border-border">
          <span className="text-[0.82rem] font-semibold text-ink">Consultations with no plan written ({f.noPlan.length})</span>
          <span className="text-[0.82rem] text-ink-2">The schedule only follows up plans, so these get nothing until a plan is written in ANS notes.</span>
          <ul className="grid gap-1">
            {f.noPlan.map((o: any) => <li key={o.id} className="text-[0.9rem] text-ink">{o.who} <span className="text-ink-2">{o.clinic}, seen {short(o.date)}</span></li>)}
          </ul>
        </div>
      )}
      <Sources chips={[op.sources[1]]} />
    </Section>
  );
}

// How each part of the business is doing (owner, 15 Dec 2026: a score for each area on Today that
// opens out, an in-depth improvement summary for each, and what has changed). Worked out by the
// server from the live figures every time the brief is built (lib/areas.ts): a score out of 10, what
// is working, what is not, what to do next and what has moved since the last check a week earlier.
const HTONE: Record<string, { bar: string; edge: string; text: string; word: string }> = {
  good: { bar: "bg-sage-deep", edge: "border-l-sage-deep", text: "text-good", word: "Green" }, watch: { bar: "bg-watch", edge: "border-l-watch", text: "text-watch", word: "Amber" },
  act: { bar: "bg-act", edge: "border-l-act", text: "text-act", word: "Red" }, none: { bar: "bg-line-strong", edge: "border-l-line-strong", text: "text-ink-muted", word: "Not measured" },
};
const shortDay = (ymd: string) => new Date(ymd + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
function Trend({ a }: { a: any }) {
  if (a.score == null) return <span className="text-[0.78rem] text-ink-muted">Not measured yet</span>;
  if (a.since?.score == null) return <span className="text-[0.78rem] text-ink-muted">First reading</span>;
  const d = Math.round((a.score - a.since.score) * 10) / 10;
  return <span className={`text-[0.78rem] font-semibold tabular ${d > 0 ? "text-good" : d < 0 ? "text-act" : "text-ink-muted"}`}>{d > 0 ? "Up" : d < 0 ? "Down" : "No change"}{d ? ` ${Math.abs(d).toFixed(1)}` : ""} since {shortDay(a.since.date)}</span>;
}
function Tile({ a, selected, onClick }: { a: any; selected: boolean; onClick: () => void }) {
  const t = HTONE[a.level] ?? HTONE.none;
  return (
    <button type="button" onClick={onClick} aria-pressed={selected}
      className={`text-left border-b border-rule py-3.5 grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-0.5 min-w-0 ${selected ? "bg-wash/60 -mx-3 px-3" : "hover:bg-wash/40"}`}>
      <span className="eyebrow truncate">{a.title}</span>
      <span className="row-span-3 flex items-baseline gap-1">
        <span className="font-serif text-[2.1rem] leading-none tabular text-ink">{a.score == null ? "--" : a.score.toFixed(1)}</span>
        <span className="text-[0.78rem] text-ink-muted">/10</span>
      </span>
      <span className={`text-[0.95rem] leading-tight ${t.text}`}><span className="sr-only">{t.word}: </span>{a.word}</span>
      <Trend a={a} />
    </button>
  );
}
function Detail({ a, link }: { a: any; link: boolean }) {
  const t = HTONE[a.level] ?? HTONE.none;
  return (
    <article className={`border-l-2 ${t.edge} pl-4 sm:pl-6 py-1 grid gap-4 min-w-0`} aria-labelledby={`hd-${a.key}`}>
      <header className="grid gap-1">
        <h3 id={`hd-${a.key}`} className="text-[1.5rem] leading-tight text-ink">{a.title} <span className="tabular text-ink-2 font-normal">{a.score == null ? "" : `${a.score.toFixed(1)} out of 10`}</span></h3>
        <p className="text-[1.02rem] text-ink leading-relaxed max-w-[68ch]">{a.headline}</p>
      </header>
      <div className="grid gap-4 sm:grid-cols-2">
        <section className="grid gap-1.5 content-start min-w-0">
          <h4 className="eyebrow">What is working</h4>
          {a.working.length ? <ul className="grid gap-1.5">{a.working.map((x: string, i: number) => <li key={i} className="text-[0.93rem] text-ink leading-snug pl-3 border-l-2 border-good/40">{x}</li>)}</ul> : <p className="text-[0.9rem] text-ink-muted">Nothing on target yet.</p>}
        </section>
        <section className="grid gap-1.5 content-start min-w-0">
          <h4 className="eyebrow">What is not</h4>
          {a.notWorking.length ? <ul className="grid gap-1.5">{a.notWorking.map((x: string, i: number) => <li key={i} className="text-[0.93rem] text-ink leading-snug pl-3 border-l-2 border-act/40">{x}</li>)}</ul> : <p className="text-[0.9rem] text-ink-muted">Nothing off target.</p>}
        </section>
      </div>
      {a.actions.length > 0 && (
        <section className="grid gap-2 border-t border-border pt-3">
          <h4 className="eyebrow">What to do next</h4>
          <ol className="grid gap-2.5">
            {a.actions.map((x: any, i: number) => (
              <li key={i} className="grid grid-cols-[1.6rem_1fr] gap-x-2 min-w-0">
                <span className="tabular text-[0.95rem] font-semibold text-ink-2">{i + 1}.</span>
                <span className="grid gap-0.5 min-w-0"><span className="text-[0.95rem] font-semibold text-ink leading-snug">{x.do}</span><span className="text-[0.88rem] text-ink-2 leading-snug">{x.why}</span></span>
              </li>
            ))}
          </ol>
        </section>
      )}
      <section className="grid gap-1 border-t border-border pt-3">
        <h4 className="eyebrow">Since the last check</h4>
        {a.since?.date ? (
          <>
            <p className="text-[0.9rem] text-ink-2">Compared with {shortDay(a.since.date)}: score {a.since.score == null ? "not measured" : a.since.score.toFixed(1)} then, {a.score == null ? "not measured" : a.score.toFixed(1)} now.</p>
            {a.since.changes.length ? <ul className="grid gap-1">{a.since.changes.map((c: string, i: number) => <li key={i} className="text-[0.9rem] text-ink">{c}</li>)}</ul> : <p className="text-[0.9rem] text-ink-muted">The measures behind it have not moved.</p>}
          </>
        ) : <p className="text-[0.9rem] text-ink-muted">First reading today. From tomorrow this shows what has moved, measured against a week earlier.</p>}
      </section>
      {link && <a href={a.href} className="justify-self-start underline underline-offset-2 text-[0.9rem] text-ink-2 min-h-[40px] inline-flex items-center">Open the {a.title.toLowerCase()} page</a>}
    </article>
  );
}
export function Health({ areas, only, title = "How the business is doing" }: { areas: any[] | undefined; only?: string[]; title?: string }) {
  const list = (areas ?? []).filter((a) => !only || only.includes(a.key));
  const [sel, setSel] = useState<string | null>(only ? list[0]?.key ?? null : null);
  useEffect(() => { if (only) return; const h = (e: Event) => setSel((e as CustomEvent).detail); window.addEventListener("alfred-health", h); return () => window.removeEventListener("alfred-health", h); }, [only]);
  if (!list.length) return null;
  const scored = list.filter((a) => a.score != null);
  const overall = scored.length ? Math.round((scored.reduce((t, a) => t + a.score, 0) / scored.length) * 10) / 10 : null;
  const chosen = list.find((a) => a.key === sel) ?? null;
  return (
    <Section title={title} id={only ? `health-${only.join("-")}` : "health"} keepOpen note={!only && overall != null ? `overall ${overall.toFixed(1)} out of 10` : undefined}>
      <div className={`grid border-t border-rule ${list.length > 2 ? "sm:grid-cols-2 sm:gap-x-10" : ""}`}>
        {list.map((a) => <Tile key={a.key} a={a} selected={sel === a.key} onClick={() => setSel(sel === a.key ? null : a.key)} />)}
      </div>
      {chosen ? <Detail a={chosen} link={!only} /> : <p className="text-[0.88rem] text-ink-2">Tap an area for what is working, what is not and what to do next.</p>}
      <p className="text-[0.78rem] text-ink-muted leading-relaxed">Scored from today's figures each time this page loads, against the targets: green 7.5 and over, amber 5 to 7.4, red under 5. Half way to a target scores about 3.5, so a low score means a real gap.</p>
    </Section>
  );
}

// The few things worth doing next, across every area (owner, 15 Dec 2026: "keep improving usability
// and usefulness"). Taken from each area's own "what to do next", weakest area first: the first action
// of every area that is not green, then the second action of any red area, five at most; actions the
// server marks "later" are left out. Done hides
// an action on this device for seven days; it records nothing and sends nothing.
const DONE_KEY = "alfred-done-actions";
const readDone = (): Record<string, number> => { try { return JSON.parse(localStorage.getItem(DONE_KEY) || "{}") || {}; } catch { return {}; } };
export function DoNext({ areas, needsYou }: { areas: any[] | undefined; needsYou?: number }) {
  const [done, setDone] = useState<Record<string, number>>(readDone);
  const list = (areas ?? []).filter((a) => a.score != null && a.level !== "good").sort((x, y) => x.score - y.score);
  const picks: { id: string; area: any; act: any }[] = [];
  // Actions marked "later" (a decision months away, a standing rule) stay in the area's summary only.
  const nowActs = (a: any) => (a.actions ?? []).filter((x: any) => !x.later);
  for (const a of list) { const x = nowActs(a)[0]; if (x) picks.push({ id: `${a.key}:${x.do}`, area: a, act: x }); }
  for (const a of list.filter((x) => x.level === "act")) { const x = nowActs(a)[1]; if (x) picks.push({ id: `${a.key}:${x.do}`, area: a, act: x }); }
  const now = Date.now();
  const shown = picks.filter((p) => !(done[p.id] && now - done[p.id] < 7 * 86400000)).slice(0, 5);
  const mark = (id: string) => { const next = { ...done, [id]: Date.now() }; setDone(next); try { localStorage.setItem(DONE_KEY, JSON.stringify(next)); } catch { /* private mode */ } };
  if (!list.length) return null;
  return (
    <Section title="Do next" id="do-next" keepOpen note={shown.length ? `${shown.length} ${shown.length === 1 ? "thing" : "things"}` : undefined}>
      {shown.length ? (
        <ol className="grid divide-y divide-border -my-1">
          {shown.map((p, i) => {
            const t = HTONE[p.area.level] ?? HTONE.none;
            return (
              <li key={p.id} className="py-3 grid grid-cols-[1.5rem_1fr_auto] gap-x-2 items-start min-w-0">
                <span className="tabular text-[1rem] font-semibold text-ink-2 pt-px">{i + 1}.</span>
                <span className="grid gap-1 min-w-0">
                  <span className="text-[1rem] font-semibold text-ink leading-snug">{p.act.do}</span>
                  <span className="text-[0.88rem] text-ink-2 leading-snug">{p.act.why}</span>
                  <a href={`#health`} onClick={(e) => { e.preventDefault(); document.getElementById("health")?.scrollIntoView({ behavior: "smooth", block: "start" }); window.dispatchEvent(new CustomEvent("alfred-health", { detail: p.area.key })); }}
                    className={`justify-self-start text-[0.8rem] font-semibold ${t.text} underline underline-offset-2 min-h-[32px] inline-flex items-center`}>{p.area.title}, {p.area.score.toFixed(1)} out of 10</a>
                </span>
                <button type="button" onClick={() => mark(p.id)} className="min-h-[40px] px-3 rounded-full border border-line-strong text-[0.82rem] font-semibold text-ink hover:bg-wash">Done</button>
              </li>
            );
          })}
        </ol>
      ) : <p className="text-[0.95rem] text-ink-2">Everything suggested this week is marked done. New actions appear as the figures move.</p>}
      {needsYou ? <p className="text-[0.85rem] text-ink-2">Plus {needsYou} patient {needsYou === 1 ? "reply" : "replies"} waiting under <a href="#follow-ups" className="underline">Follow-ups</a>.</p> : null}
    </Section>
  );
}
