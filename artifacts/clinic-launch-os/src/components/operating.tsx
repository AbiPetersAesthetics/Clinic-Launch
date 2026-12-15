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

const TONE: Record<string, string> = { act: "bg-act", watch: "bg-watch", good: "bg-good" };

// What ALFRED sees: the few things that matter most, each a plain sentence with what to do.
export function Insights({ op }: { op: any }) {
  const rows: any[] = op.insights ?? [];
  if (!rows.length) return null;
  return (
    <Section title="What ALFRED sees" id="sees" keepOpen>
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

// How each part of the business is doing, one traffic light per area (owner, 15 Dec 2026). Worked
// out by the server from the live figures every time the brief is built (lib/areas.ts). On Today
// it is a row of lights that opens out; on an area's own page it shows that area's assessments open.
const LIGHT: Record<string, string> = { good: "bg-good", watch: "bg-watch", act: "bg-act", none: "bg-ink-muted" };
const LIGHT_WORD: Record<string, string> = { good: "Green", watch: "Amber", act: "Red", none: "Grey" };
function HealthRow({ a, open, onToggle, href }: { a: any; open: boolean; onToggle: () => void; href: boolean }) {
  return (
    <li className="py-2.5 grid gap-1.5 min-w-0">
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex items-center gap-3 text-left min-h-[44px] min-w-0">
        <span aria-label={LIGHT_WORD[a.level]} role="img" className={`w-3.5 h-3.5 rounded-full shrink-0 ${LIGHT[a.level] ?? LIGHT.none}`} />
        <span className="grid min-w-0">
          <span className="text-[1.02rem] font-semibold text-ink">{a.title} <span className="font-normal text-ink-2">· {a.word}</span></span>
          <span className="text-[0.9rem] text-ink-2 leading-snug">{a.headline}</span>
        </span>
        <span aria-hidden className="ml-auto text-ink-muted text-[0.9rem]">{open ? "Hide" : "Show"}</span>
      </button>
      {open && (
        <div className="grid gap-1.5 pl-[1.6rem]">
          <ul className="grid gap-1 list-disc pl-4">
            {a.points.map((p: string, i: number) => <li key={i} className="text-[0.92rem] text-ink leading-snug">{p}</li>)}
          </ul>
          {href && <a href={a.href} className="underline text-[0.88rem] text-ink-2 min-h-[36px] inline-flex items-center">Open {a.title}</a>}
        </div>
      )}
    </li>
  );
}
export function Health({ areas, only, title = "How the business is doing" }: { areas: any[] | undefined; only?: string[]; title?: string }) {
  const list = (areas ?? []).filter((a) => !only || only.includes(a.key));
  const [open, setOpen] = useState<string | null>(only ? list[0]?.key ?? null : null);
  if (!list.length) return null;
  const count = (l: string) => list.filter((a) => a.level === l).length;
  return (
    <Section title={title} id={only ? `health-${only.join("-")}` : "health"} keepOpen
      note={only ? undefined : [count("good") && `${count("good")} green`, count("watch") && `${count("watch")} amber`, count("act") && `${count("act")} red`].filter(Boolean).join(", ")}>
      <ul className="divide-y divide-border -my-1">
        {list.map((a) => <HealthRow key={a.key} a={a} open={open === a.key} onToggle={() => setOpen(open === a.key ? null : a.key)} href={!only} />)}
      </ul>
      <p className="text-[0.8rem] text-ink-muted">Worked out from today's figures each time this page loads. Green on target, amber mixed, red losing money or patients now.</p>
    </Section>
  );
}
