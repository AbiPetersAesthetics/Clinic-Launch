// The operating picture (owner, 15 Dec 2026: "It's now the core of our business. So make it useful
// in that way."). Until now ALFRED measured the launch: ad leads, the countdown, the build. Winchester
// is open, so Today leads with how the clinic itself is running: the week against target, the people
// to chase, and the clinic day. Everything here is read from three snapshots the daily clinic refresh
// writes (ops, plans, reviews; the contract is ops/clinic/OPS-FEED.md in the website repo). Nothing is
// estimated: a figure that was not read shows as not measured.
import { db } from "@workspace/db";
import { sql } from "drizzle-orm";
import { latestBoard } from "./board-data";
import { freshness, dayMonth, type Chip } from "./freshness";

// The 10 Dec 2026 review's weekly numbers. Winchester stands alone at about £14,700 a month, which is
// about £900 a clinic day over sixteen clinic days. Change a target here and every screen follows.
export const TARGETS = { takingsPerDay: 900, treatmentsPerDay: 3.5, consultToTreatment: 0.6, lost: 0.1, reviewsPerWeek: 5, costPerBooked: 30 };

export type ScoreState = "good" | "watch" | "act" | "none";
export interface Score { key: string; label: string; clinic: string; value: string | null; target: string; state: ScoreState; note: string; href: string }
export interface ChaseRow { id: string; who: string; kind: string; clinic: string; date: string; days: number; what: string; value: number | null; href: string | null; last: { action: string; at: string; reason: string | null } | null }

const gbp0 = (n: number) => `£${Math.round(n).toLocaleString("en-GB")}`;
const pct = (n: number) => `${Math.round(n * 100)}%`;
const londonToday = (d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
const daysSince = (ymd: string, today: string) => Math.max(0, Math.round((Date.parse(today + "T12:00:00Z") - Date.parse(ymd + "T12:00:00Z")) / 86400000));
const rows = (r: unknown) => (((r as any).rows ?? r) as any[]);
const n = (x: unknown): number | null => (typeof x === "number" && Number.isFinite(x) ? x : null);
const higher = (v: number, target: number): ScoreState => (v >= target ? "good" : v >= target * 0.7 ? "watch" : "act");
const lower = (v: number, target: number): ScoreState => (v <= target ? "good" : v <= target * 1.8 ? "watch" : "act");

let ready: Promise<unknown> | null = null;
function ensure() {
  ready ??= db.execute(sql`CREATE TABLE IF NOT EXISTS chase_marks (
    id SERIAL PRIMARY KEY, project_id INTEGER NOT NULL DEFAULT 1, chase_id TEXT NOT NULL, action TEXT NOT NULL,
    reason TEXT, who TEXT, kind TEXT, clinic TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
  return ready;
}

export const CHASE_ACTIONS = ["contacted", "booked", "lost"] as const;
export const LOST_REASONS = ["Price", "Thinking it over", "Only wanted the analysis", "Not suitable", "Went elsewhere", "No reply"];
// A person who was messaged comes back after this many days if nothing has changed: the second nudge.
const QUIET_DAYS = 5;

export async function markChase(projectId: number, body: any) {
  await ensure();
  const id = String(body?.id ?? "").slice(0, 120), action = String(body?.action ?? "");
  if (!id) throw new Error("Say who this is about.");
  if (action === "undo") {
    await db.execute(sql`DELETE FROM chase_marks WHERE id = (SELECT id FROM chase_marks WHERE project_id = ${projectId} AND chase_id = ${id} ORDER BY created_at DESC LIMIT 1)`);
    return { ok: true };
  }
  if (!(CHASE_ACTIONS as readonly string[]).includes(action)) throw new Error("Choose messaged, booked or not going ahead.");
  const reason = action === "lost" ? (LOST_REASONS.includes(String(body?.reason)) ? String(body.reason) : null) : null;
  if (action === "lost" && !reason) throw new Error("Say why, so the reasons add up.");
  // First name and initial only, as the feed sends it: never a full name.
  const who = String(body?.who ?? "").slice(0, 40) || null;
  await db.execute(sql`INSERT INTO chase_marks (project_id, chase_id, action, reason, who, kind, clinic) VALUES (${projectId}, ${id}, ${action}, ${reason}, ${who}, ${String(body?.kind ?? "").slice(0, 40) || null}, ${String(body?.clinic ?? "").slice(0, 40) || null})`);
  return { ok: true };
}

async function marks(projectId: number) {
  await ensure();
  const all = rows(await db.execute(sql`SELECT chase_id, action, reason, created_at FROM chase_marks WHERE project_id = ${projectId} ORDER BY created_at ASC`));
  const latest = new Map<string, { action: string; at: string; reason: string | null }>();
  for (const m of all) latest.set(m.chase_id, { action: m.action, at: new Date(m.created_at).toISOString(), reason: m.reason ?? null });
  const since = Date.now() - 28 * 86400000;
  const recent = [...latest.values()].filter((m) => Date.parse(m.at) >= since);
  const reasons: Record<string, number> = {};
  for (const m of recent) if (m.action === "lost" && m.reason) reasons[m.reason] = (reasons[m.reason] ?? 0) + 1;
  return { latest, outcomes: { days: 28, contacted: recent.filter((m) => m.action === "contacted").length, booked: recent.filter((m) => m.action === "booked").length, lost: recent.filter((m) => m.action === "lost").length, reasons } };
}

const week = (ops: any, label: string) => (ops?.weeks ?? []).find((w: any) => w.label === label) ?? null;

export function scorecard(ops: any | null, reviews: any | null, cpb: number | null): Score[] {
  const T = TARGETS;
  const tw = week(ops, "This week")?.winchester, lw = week(ops, "Last week")?.winchester;
  const out: Score[] = [];

  // 1. Takings per clinic day: this week once a day has been worked, otherwise last week.
  const soFar = n(tw?.clinicDaysSoFar) ?? 0;
  const useThis = soFar >= 1 && n(tw?.taken) != null;
  const wk = useThis ? tw : lw, days = useThis ? soFar : n(lw?.clinicDays) ?? 0;
  const perDay = wk && days > 0 && n(wk.taken) != null ? wk.taken / days : null;
  const lastPerDay = lw && n(lw.taken) != null && n(lw.clinicDays) ? lw.taken / lw.clinicDays : null;
  out.push({
    key: "takings", label: "Taken per clinic day", clinic: "Winchester", href: "/money/takings",
    value: perDay != null ? gbp0(perDay) : null, target: `${gbp0(T.takingsPerDay)} a day`,
    state: perDay != null ? higher(perDay, T.takingsPerDay) : "none",
    note: perDay == null ? "Read from ANS invoices by the clinic refresh."
      : useThis ? `This week so far: ${gbp0(tw.taken)} over ${soFar} ${soFar === 1 ? "clinic day" : "clinic days"}${n(tw.booked) ? `, ${gbp0(tw.booked)} more booked` : ""}.${lastPerDay != null ? ` Last week ${gbp0(lastPerDay)} a day.` : ""} As invoiced, with VAT.`
        : `Last week: ${gbp0(lw.taken)} over ${days} clinic days. As invoiced, with VAT.`,
  });

  // 2. Treatments per clinic day, done and booked, for the week in progress.
  const tDays = n(tw?.clinicDays) ?? 0;
  const tPer = tw && tDays > 0 && n(tw.treatments) != null ? tw.treatments / tDays : null;
  out.push({
    key: "treatments", label: "Treatments per clinic day", clinic: "Winchester", href: "/clinic/diary",
    value: tPer != null ? (Math.round(tPer * 10) / 10).toString() : null, target: `${T.treatmentsPerDay} a day`,
    state: tPer != null ? higher(tPer, T.treatmentsPerDay) : "none",
    note: tPer == null ? "Read from the ANS diary by the clinic refresh."
      : `This week: ${tw.treatments} treatments and ${tw.consultations ?? 0} consultations over ${tDays} clinic days, done and booked.${lw && n(lw.treatments) != null && n(lw.clinicDays) ? ` Last week ${(Math.round((lw.treatments / lw.clinicDays) * 10) / 10)} a day.` : ""}`,
  });

  // 3. Consultations that became treatment.
  const c = ops?.consultations;
  const held = n(c?.held) ?? 0, nothing = n(c?.nothingYet) ?? 0;
  const conv = held >= 5 ? (held - nothing) / held : null;
  out.push({
    key: "conversion", label: "Consultations that led to treatment", clinic: c?.clinic ?? "Winchester", href: "/patients",
    value: conv != null ? pct(conv) : null, target: `${pct(T.consultToTreatment)} or more`,
    state: conv != null ? higher(conv, T.consultToTreatment) : "none",
    note: !c ? "Read from the ANS diary by the clinic refresh." : held < 5 ? `Only ${held} consultations held so far: needs five.`
      : `${held} consultations, ${dayMonth(c.from)} to ${dayMonth(c.to)}: ${c.treatedSameDay ?? 0} treated or bought on the day, ${c.treatedLater ?? 0} came back, ${c.bookedAhead ?? 0} booked ahead, ${nothing} nothing yet.`,
  });

  // 4. Bookings lost: cancelled and not rebooked, or did not show.
  const a = ops?.attendance?.winchester;
  const total = a ? (n(a.attended) ?? 0) + (n(a.cancelled) ?? 0) + (n(a.noShows) ?? 0) : 0;
  const lostN = a ? Math.max(0, (n(a.cancelled) ?? 0) - (n(a.rebooked) ?? 0)) + (n(a.noShows) ?? 0) : 0;
  const lost = total >= 10 ? lostN / total : null;
  out.push({
    key: "lost", label: "Bookings lost", clinic: "Winchester", href: "/clinic/diary",
    value: lost != null ? pct(lost) : null, target: `under ${pct(T.lost)}`,
    state: lost != null ? lower(lost, T.lost) : "none",
    note: !a ? "Read from the ANS diary by the clinic refresh." : total < 10 ? "Too few bookings to measure yet."
      : `${a.cancelled} cancelled (${a.rebooked ?? 0} of them rebooked) and ${a.noShows} did not show, of ${total} bookings, ${dayMonth(ops.attendance.from)} to ${dayMonth(ops.attendance.to)}.`,
  });

  // 5. What the ads pay for a booked consultation.
  out.push({
    key: "cpb", label: "Ad cost per booked consultation", clinic: "Winchester", href: "/growth/ads",
    value: cpb != null ? `£${cpb.toFixed(2)}` : null, target: `under ${gbp0(T.costPerBooked)}`,
    state: cpb != null ? lower(cpb, T.costPerBooked) : "none",
    note: cpb != null ? "Meta spend divided by consultations booked from the ads, since the opening ads began." : "No consultation booked from the ads yet.",
  });

  // 6. New Google reviews.
  const mine = (reviews?.profiles ?? []).filter((p: any) => p.ours);
  const w = mine.find((p: any) => /winchester/i.test(String(p.clinic ?? p.name))) ?? null;
  const b = mine.find((p: any) => /bedhampton/i.test(String(p.clinic ?? p.name))) ?? null;
  const r7 = n(w?.last7Days);
  out.push({
    key: "reviews", label: "New Google reviews, 7 days", clinic: "Winchester", href: "/patients/reviews",
    value: r7 != null ? String(r7) : null, target: `${T.reviewsPerWeek} a week`,
    state: r7 != null ? higher(r7, T.reviewsPerWeek) : "none",
    note: !w ? "Read from the Google profile by the clinic refresh."
      : `Winchester has ${w.reviews} reviews at ${Number(w.rating).toFixed(1)} stars${n(w.unanswered) ? `, ${w.unanswered} without a reply` : ""}.${b ? ` Bedhampton ${b.reviews} reviews${n(b.last7Days) != null ? `, ${b.last7Days} new` : ""}${n(b.unanswered) ? `, ${b.unanswered} without a reply` : ""}.` : ""}`,
  });
  return out;
}

export async function operating(projectId: number, cpb: number | null = null) {
  const now = new Date(), today = londonToday(now);
  const [ops, plans, reviews, m] = await Promise.all([latestBoard(projectId, "ops"), latestBoard(projectId, "plans"), latestBoard(projectId, "reviews"), marks(projectId)]);

  // Who to chase: plans with no answer first (they carry a value), then consultations with nothing booked.
  const planRows: any[] = plans?.chase ?? [], opsRows: any[] = ops?.chase ?? [];
  const planNames = new Set(planRows.map((p) => `${p.who}|${p.clinic}`));
  const raw = [...planRows, ...opsRows.filter((o) => !planNames.has(`${o.who}|${o.clinic}`))];
  const chaseAll: ChaseRow[] = raw.map((r) => ({
    id: String(r.id), who: String(r.who ?? "Someone"), kind: String(r.kind ?? ""), clinic: String(r.clinic ?? ""), date: String(r.date ?? today),
    days: daysSince(String(r.date ?? today), today), what: String(r.what ?? ""), value: n(r.value), href: r.href ?? null, last: m.latest.get(String(r.id)) ?? null,
  }));
  const quiet = (r: ChaseRow) => r.last && (r.last.action !== "contacted" || daysSince(londonToday(new Date(r.last.at)), today) < QUIET_DAYS);
  const chase = chaseAll.filter((r) => !quiet(r)).sort((x, y) => (y.value ?? 0) - (x.value ?? 0) || y.days - x.days);
  const waitingOnThem = chaseAll.filter((r) => r.last?.action === "contacted" && quiet(r)).length;

  const days: any[] = (ops?.days ?? []).filter((d: any) => d.date >= today).slice(0, 5);
  const ahead = (ops?.weeks ?? []).filter((w: any) => w.label !== "Last week").map((w: any) => {
    const side = (k: "winchester" | "bedhampton") => { const s = w[k]; const cap = (n(s?.bookedMins) ?? 0) + (n(s?.openMins) ?? 0); return s && cap > 0 ? { fill: s.bookedMins / cap, bookedMins: s.bookedMins, openMins: s.openMins, clinicDays: s.clinicDays ?? null, booked: n(s.booked), taken: n(s.taken) } : null; };
    return { from: w.from, to: w.to, label: w.label, winchester: side("winchester"), bedhampton: side("bedhampton") };
  });

  const sources: Chip[] = [freshness("ops", ops?.updatedIso ?? null, { now }), freshness("plans", plans?.updatedIso ?? null, { now }), freshness("reviews", reviews?.updatedIso ?? null, { now })];
  const tw = week(ops, "This week")?.winchester ?? null;
  return {
    asOf: now.toISOString(), today, targets: TARGETS, sources,
    measured: !!ops, stale: sources[0].state === "stale",
    scorecard: scorecard(ops, reviews, cpb),
    week: tw ? { taken: n(tw.taken), booked: n(tw.booked), clinicDays: n(tw.clinicDays), clinicDaysSoFar: n(tw.clinicDaysSoFar) } : null,
    chase, chaseTotal: chase.length, chaseValue: chase.reduce((t, r) => t + (r.value ?? 0), 0), waitingOnThem,
    outcomes: m.outcomes, reasons: LOST_REASONS,
    plans: plans?.clinics ?? null,
    consultations: ops?.consultations ?? null, attendance: ops?.attendance ?? null, patients: ops?.patients ?? null,
    days, ahead,
    notes: [ops?.notes, plans?.notes, reviews?.notes].filter(Boolean),
  };
}
