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
import { buildCashModel } from "../routes/cash-model";
import { WINC_KEEP_PCT } from "./cash-model-defaults";

// The 10 Dec 2026 review's weekly numbers. Winchester stands alone at about £14,700 a month, which is
// about £900 a clinic day over sixteen clinic days. Change a target here and every screen follows.
export const TARGETS = { takingsPerDay: 900, treatmentsPerDay: 3.5, consultToTreatment: 0.6, lost: 0.1, reviewsPerWeek: 5, costPerBooked: 30 };

// What the daily target is made of (owner, 23 Dec 2026: "Ideally we would know what the 900
// constitutes?"). The month behind it is the owner's Winchester break-even, 14,700 with VAT. Each cost
// is read from the cash model for next month, so the split follows the model; whatever is not
// spoken for is shown as the margin left over, never hidden. The per day figures always add up to the target.
export const TARGET_MONTH = 14700;
export interface TargetSplit { month: number; perDay: number; days: number; lines: { label: string; month: number; perDay: number }[] }
export function targetSplit(J: any, today: string): TargetSplit | null {
  const row = (J?.rows ?? []).find((r: any) => r.month > today.slice(0, 7));
  const pay = J?.config?.pay;
  if (!row?.running || !pay) return null;
  const salary = pay.capMonthly ?? 0;
  const payCost = salary + ((pay.niRatePct ?? 15) / 100) * Math.max(0, salary - (pay.niThresholdAnnual ?? 5000) / 12);
  const vat = TARGET_MONTH / 6, products = TARGET_MONTH * (5 / 6 - WINC_KEEP_PCT / 100);
  const costs: [string, number][] = [
    ["VAT", vat], ["Products used in treatments", products], ["Rent", row.rentAccrued ?? 0], ["Business rates", row.rates ?? 0],
    ["Utilities, insurance and software", (row.running.utilities ?? 0) + (row.running.general ?? 0)], ["Advertising", row.running.marketing ?? 0],
    ["Abi's pay, with employer's National Insurance", payCost],
  ];
  const lines = costs.map(([label, m]) => ({ label, month: Math.round(m), perDay: Math.round((m * TARGETS.takingsPerDay) / TARGET_MONTH) }));
  const left = TARGET_MONTH - lines.reduce((t, l) => t + l.month, 0), leftDay = TARGETS.takingsPerDay - lines.reduce((t, l) => t + l.perDay, 0);
  lines.push({ label: left >= 0 ? "Left over as a margin" : "Not covered by the target", month: left, perDay: leftDay });
  return { month: TARGET_MONTH, perDay: TARGETS.takingsPerDay, days: Math.round(TARGET_MONTH / TARGETS.takingsPerDay), lines };
}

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
  // One day in, and that day still in progress, is not a rate: this week counts from its second clinic day.
  const useThis = soFar >= 2 && n(tw?.taken) != null;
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

export interface Insight { key: string; tone: "act" | "watch" | "good"; headline: string; detail: string; href: string }

// What ALFRED sees (owner, 15 Dec 2026: "We would benefit from growth insights", "useful like
// Iron Man's"). Plain rules over measured figures, biggest money first, each saying what to do. Never
// an AI pass, so a line cannot invent a number.
function insights(ops: any, plans: any, reviews: any, months: any[], ahead: any[], chase: ChaseRow[]): Insight[] {
  const out: (Insight & { w: number })[] = [];
  const T = TARGETS;
  // Owner, 15 Dec 2026: plans are emailed to the patient separately, outside the plan app, so the
  // app's own "emailed" flag says nothing about whether a plan was sent. Never report one as unsent.
  const pw = plans?.clinics?.winchester;
  if (pw?.open) out.push({ w: 90, key: "plans-open", tone: "watch", href: "#follow-ups", headline: `${pw.open} Winchester plans worth ${gbp0(pw.openValue)} have no answer`, detail: `${pw.wentAhead} of ${pw.issued} plans have gone ahead so far, worth ${gbp0(pw.wentAheadValue)}. Each is in the follow-up schedule, which messages them on day 3 if unopened, day 7 and day 25, then stops at day 30.` });
  const c = ops?.consultations;
  if (c && c.held >= 5) { const led = c.held - c.nothingYet; const r = led / c.held; out.push({ w: r >= T.consultToTreatment ? 20 : 80, key: "conversion", tone: r >= T.consultToTreatment ? "good" : "act", href: "#follow-ups", headline: `${c.nothingYet} of ${c.held} consultations since opening have nothing booked`, detail: `${c.treatedSameDay} were treated or bought on the day and ${c.bookedAhead} booked ahead: ${pct(r)} against a target of ${pct(T.consultToTreatment)}. Those with a plan are in the follow-up schedule; any without a plan are listed under it.` }); }
  const tw = week(ops, "This week")?.winchester;
  if (tw && n(tw.treatments) != null && n(tw.consultations) != null && tw.treatments + tw.consultations > 0) { const share = tw.consultations / (tw.treatments + tw.consultations); if (share >= 0.6) out.push({ w: 70, key: "mix", tone: "watch", href: "/clinic/diary", headline: `${pct(share)} of this week's Winchester appointments are free consultations`, detail: `${tw.consultations} consultations and ${tw.treatments} treatments over ${tw.clinicDays} clinic days. Paid treatment time is ${(Math.round((tw.treatments / Math.max(1, tw.clinicDays)) * 10) / 10)} a day against ${T.treatmentsPerDay}. Capping consultations at three a day leaves room to treat on the day.` }); }
  const a = ops?.attendance?.winchester;
  if (a) { const tot = a.attended + a.cancelled + a.noShows, gone = Math.max(0, a.cancelled - (a.rebooked ?? 0)) + a.noShows; if (tot >= 10 && gone / tot > T.lost) out.push({ w: 60, key: "lost", tone: "watch", href: "/clinic/diary", headline: `${gone} of ${tot} Winchester bookings were lost`, detail: `${Math.max(0, a.cancelled - (a.rebooked ?? 0))} cancelled without rebooking and ${a.noShows} did not show, ${dayMonth(ops.attendance.from)} to ${dayMonth(ops.attendance.to)}. A reminder the day before, or a small deposit on consultations, is the usual fix.` }); }
  const thin = ahead.find((w: any) => w.label !== "This week" && w.winchester && w.winchester.fill < 0.6);
  if (thin) out.push({ w: 50, key: "gap", tone: "watch", href: "/clinic/diary", headline: `The week of ${dayMonth(thin.from)} is ${pct(thin.winchester.fill)} booked at Winchester`, detail: `${Math.round(thin.winchester.openMins / 60)} hours are still open. It is the first week ahead under 60% full, so it is the one to point the ads and the follow-ups at.` });
  const [, cur, next] = months;
  for (const [mo, when, wgt] of [[cur, "this month", 65], [next, "next month", 55]] as const) {
    const w = mo?.winchester; if (!w || w.plan == null || (w.taken == null && w.booked == null)) continue;
    const have = (w.taken ?? 0) + (w.booked ?? 0), gap = w.plan - have;
    out.push({ w: gap > 0 ? wgt : 15, key: `rev-${mo.month}`, tone: gap > 0 ? "watch" : "good", href: "/money/takings", headline: gap > 0 ? `Winchester is ${gbp0(gap)} short of the plan for ${mo.label}` : `Winchester is ${gbp0(-gap)} ahead of the plan for ${mo.label}`, detail: `${gbp0(w.taken ?? 0)} taken and ${gbp0(w.booked ?? 0)} booked ${when}, against ${gbp0(w.plan)} in the plan. As invoiced, with VAT.` });
  }
  const mine = (reviews?.profiles ?? []).filter((p: any) => p.ours);
  const un = mine.reduce((t: number, p: any) => t + (n(p.unanswered) ?? 0), 0);
  if (un >= 5) out.push({ w: 25, key: "replies", tone: "watch", href: "/patients/reviews", headline: `${un} Google reviews have no reply`, detail: mine.map((p: any) => `${p.clinic}: ${p.unanswered ?? 0}`).join(", ") + ". Replies are drafted by the Tuesday run and posted after your yes." });
  const px = ops?.patients?.winchester;
  if (px?.new) out.push({ w: 10, key: "new", tone: "good", href: "/patients", headline: `${px.new} new patients at Winchester this month`, detail: `${px.returning} returning. Month to date, from the ANS diary.` });
  void chase;
  return out.sort((x, y) => y.w - x.w).map(({ w, ...i }) => i);
}

// Forecast against what happened (owner, 15 Dec 2026: actuals "feed into the financial forecast which
// keeps the historical tail so we can see how we performed against prediction"). The prediction is the
// plan as agreed (the plan-baseline snapshot), which never moves, so every past month keeps the figure
// it was judged against. Actuals are the latest invoice read for each month, gathered across every
// revenue snapshot so a month stays on record after it drops out of the daily read.
async function track(projectId: number, today: string) {
  const [snaps, base] = await Promise.all([
    db.execute(sql`SELECT data FROM board_snapshots WHERE project_id = ${projectId} AND key = 'revenue' ORDER BY created_at DESC LIMIT 90`).then(rows).catch(() => [] as any[]),
    latestBoard(projectId, "plan-baseline"),
  ]);
  const actual = new Map<string, any>();
  for (const sn of snaps) for (const mo of [...(sn.data?.months ?? []), ...(sn.data?.history ?? [])]) if (mo?.month && !actual.has(mo.month)) actual.set(mo.month, mo);
  const plan = new Map<string, any>(((base?.rows ?? []) as any[]).map((r) => [r.month, r]));
  const cur = today.slice(0, 7);
  const keys = [...new Set([...actual.keys(), ...plan.keys()])].sort().filter((k) => k >= "2026-06" && k <= `${Number(cur.slice(0, 4)) + 1}-${cur.slice(5)}`);
  const label = (k: string) => new Date(k + "-15T12:00:00Z").toLocaleDateString("en-GB", { month: "short", year: "2-digit", timeZone: "UTC" });
  return keys.map((k) => {
    const a = actual.get(k), p = plan.get(k);
    const side = (ck: "winchester" | "bedhampton", pk: "wincGross" | "bedhGross") => {
      const taken = n(a?.[ck]?.taken), booked = k >= cur ? n(a?.[ck]?.booked) : 0, pl = p ? Math.round(p[pk] ?? 0) : null;
      return { taken, booked, plan: pl };
    };
    const w = side("winchester", "wincGross"), b = side("bedhampton", "bedhGross");
    const add = (x: number | null, y: number | null) => (x == null && y == null ? null : (x ?? 0) + (y ?? 0));
    const total = { taken: add(w.taken, b.taken), booked: add(w.booked, b.booked), plan: w.plan == null && b.plan == null ? null : (w.plan ?? 0) + (b.plan ?? 0) };
    const judge = (s: { taken: number | null; booked: number | null; plan: number | null }) => {
      if (s.plan == null || s.plan <= 0 || s.taken == null) return null;
      const have = s.taken + (s.booked ?? 0);
      if (k < cur) return have >= s.plan * 1.1 ? "above" : have >= s.plan * 0.9 ? "on track" : "below";
      if (k === cur) { const dim = new Date(Date.UTC(Number(k.slice(0, 4)), Number(k.slice(5)), 0)).getUTCDate(); const due = s.plan * (Number(today.slice(8)) / dim); return have >= s.plan ? "above" : have >= due * 0.9 ? "on track" : "below"; }
      return null;
    };
    return { month: k, label: label(k), when: k < cur ? "past" : k === cur ? "now" : "ahead", winchester: { ...w, status: judge(w) }, bedhampton: { ...b, status: judge(b) }, total: { ...total, status: judge(total) } };
  });
}

// The plan follow-up schedule (the cloud task "Patients: treatment plans, follow-ups, missing notes",
// Part B, owner 11 to 15 Dec 2026). Days count from the day the plan was issued; touches go at the
// 12:30 run, Tuesday to Saturday, so a step due on a Sunday or Monday goes on the Tuesday. Any booking,
// sale or recorded outcome stops it, and it ends for good at day 30. A plan's real sends come from the
// plans snapshot (touches, read from the accounts@ sent mail) when the refresh has read them; until
// then the steps are what the schedule says should have gone.
export const FOLLOW_UP_STEPS = [
  { key: "plan", day: 0, label: "Plan emailed" },
  { key: "unopened", day: 3, label: "Did it reach you", onlyIfUnopened: true },
  { key: "questions", day: 7, label: "Any questions" },
  { key: "closing", day: 25, label: "Link closes soon" },
] as const;
const runDay = (ymd: string) => { let d = ymd; for (let i = 0; i < 3; i++) { const w = new Date(d + "T12:00:00Z").getUTCDay(); if (w >= 2 && w <= 6) return d; d = new Date(Date.parse(d + "T12:00:00Z") + 86400000).toISOString().slice(0, 10); } return d; };
const plusDays = (ymd: string, k: number) => new Date(Date.parse(ymd + "T12:00:00Z") + k * 86400000).toISOString().slice(0, 10);

function followUpSchedule(planRows: any[], opsRows: any[], planNames: Set<string>, today: string) {
  const people = planRows.map((r) => {
    const issued = String(r.date ?? today), opened = (n(r.views) ?? 0) > 0;
    const steps = FOLLOW_UP_STEPS.filter((s) => !("onlyIfUnopened" in s) || !opened || (r.touches ?? []).some((t: any) => t.stage === s.key));
    const touches: any[] = Array.isArray(r.touches) ? r.touches : [];
    // Read from the sent mail only when a thread was found; a plan sent outside accounts@ stays on the schedule's dates.
    const measured = Array.isArray(r.touches) && r.touches.length > 0;
    const used = new Set<any>();
    const rows = steps.map((s) => {
      const due = runDay(plusDays(issued, s.day));
      const t = touches.find((x) => x.stage === s.key) ?? touches.find((x) => x.stage === "other" && !used.has(x) && String(x.at) >= plusDays(due, -2) && (s.key !== "plan"));
      if (t) used.add(t);
      return { key: s.key, label: s.label, due, sent: t ? String(t.at) : measured ? null : due <= today ? due : null, state: t ? "sent" : due <= today ? (measured ? "missed" : "due") : "ahead" };
    });
    const done = rows.filter((x) => x.state === "sent" || x.state === "due").length;
    const next = rows.find((x) => x.state === "ahead") ?? null;
    const ends = plusDays(issued, 30);
    const finished = today > ends;
    return {
      id: String(r.id), who: String(r.who ?? "Someone"), clinic: String(r.clinic ?? ""), issued, value: n(r.value), opened, views: n(r.views) ?? 0, href: r.href ?? null,
      measured, replied: !!r.replied, steps: rows, sent: done, of: rows.length, next, ends, finished,
      needsYou: finished ? "The schedule has finished with no answer." : r.replied && r.lastFrom !== "us" ? "They replied and nobody has answered yet: the schedule never answers a reply." : rows.some((x) => x.state === "missed") ? "A follow-up that was due was not sent." : null,
    };
  });
  // Consultations with nothing booked and no plan in the app: the schedule never reaches these.
  const noPlan = opsRows.filter((o) => !planNames.has(`${o.who}|${o.clinic}`)).map((o) => ({ id: String(o.id), who: String(o.who), clinic: String(o.clinic), date: String(o.date), href: o.href ?? null }));
  const at = (k: string) => people.filter((p) => !p.finished && p.next?.key === k).length;
  return {
    steps: FOLLOW_UP_STEPS.map((s) => ({ key: s.key, day: s.day, label: s.label })),
    people: people.sort((a, b) => Number(!!b.needsYou) - Number(!!a.needsYou) || (b.value ?? 0) - (a.value ?? 0)),
    inSchedule: people.filter((p) => !p.finished).length, needsYou: people.filter((p) => p.needsYou).length,
    value: people.reduce((t, p) => t + (p.value ?? 0), 0), measured: people.some((p) => p.measured),
    waiting: { unopened: at("unopened"), questions: at("questions"), closing: at("closing") }, noPlan,
  };
}

export async function operating(projectId: number, cpb: number | null = null) {
  const now = new Date(), today = londonToday(now);
  const [ops0, plans, reviews, revenue, m, J, tr] = await Promise.all([latestBoard(projectId, "ops"), latestBoard(projectId, "plans"), latestBoard(projectId, "reviews"), latestBoard(projectId, "revenue"), marks(projectId), buildCashModel(projectId, { months: 24 }).catch(() => null), track(projectId, today).catch(() => [])]);
  // Money for each week comes from the invoice read (revenue), the rest of the week from the diary (ops).
  const ops = ops0 ? { ...ops0, weeks: (ops0.weeks ?? []).map((w: any) => { const r = (revenue?.weeks ?? []).find((x: any) => x.from === w.from); const side = (k: string) => (r?.[k] && n(r[k].taken) != null ? { ...w[k], taken: r[k].taken, booked: r[k].booked ?? 0 } : w[k]); return { ...w, winchester: side("winchester"), bedhampton: side("bedhampton") }; }) } : null;
  const planOf = (month: string) => ((J as any)?.rows ?? []).find((r: any) => r.month === month) ?? null;
  const months = (revenue?.months ?? []).map((mo: any) => {
    const p = planOf(mo.month);
    const side = (k: "winchester" | "bedhampton", pk: "winc" | "bedh") => ({ taken: n(mo[k]?.taken), booked: n(mo[k]?.booked), retail: n(mo[k]?.retail), treatments: n(mo[k]?.treatments), plan: p ? Math.round(p[pk]?.gross ?? 0) : null });
    const w = side("winchester", "winc"), b = side("bedhampton", "bedh");
    const sum = (x: number | null, y: number | null) => (x == null && y == null ? null : (x ?? 0) + (y ?? 0));
    return { month: mo.month, label: mo.label, when: mo.month < today.slice(0, 7) ? "last" : mo.month === today.slice(0, 7) ? "this" : "next", winchester: w, bedhampton: b, total: { taken: sum(w.taken, b.taken), booked: sum(w.booked, b.booked), plan: p ? Math.round(p.total?.gross ?? 0) : null } };
  });

  // Who to chase: plans with no answer first (they carry a value), then consultations with nothing booked.
  const planRows: any[] = plans?.chase ?? [], opsRows: any[] = ops?.chase ?? [];
  const planNames = new Set(planRows.map((p) => `${p.who}|${p.clinic}`));
  const raw = [...planRows, ...opsRows.filter((o) => !planNames.has(`${o.who}|${o.clinic}`))];
  const chaseAll: ChaseRow[] = raw.map((r) => ({
    id: String(r.id), who: String(r.who ?? "Someone"), kind: String(r.kind ?? ""), clinic: String(r.clinic ?? ""), date: String(r.date ?? today),
    days: daysSince(String(r.date ?? today), today), what: String(r.what ?? "").replace(/, (not )?emailed/i, ""), value: n(r.value), href: r.href ?? null, last: m.latest.get(String(r.id)) ?? null,
  }));
  const quiet = (r: ChaseRow) => r.last && (r.last.action !== "contacted" || daysSince(londonToday(new Date(r.last.at)), today) < QUIET_DAYS);
  const chase = chaseAll.filter((r) => !quiet(r)).sort((x, y) => (y.value ?? 0) - (x.value ?? 0) || y.days - x.days);
  const waitingOnThem = chaseAll.filter((r) => r.last?.action === "contacted" && quiet(r)).length;
  const followUps = followUpSchedule(planRows, opsRows, planNames, today);

  const days: any[] = (ops?.days ?? []).filter((d: any) => d.date >= today).slice(0, 5);
  const ahead = (ops?.weeks ?? []).filter((w: any) => w.label !== "Last week").map((w: any) => {
    const side = (k: "winchester" | "bedhampton") => { const s = w[k]; const cap = (n(s?.bookedMins) ?? 0) + (n(s?.openMins) ?? 0); return s && cap > 0 ? { fill: s.bookedMins / cap, bookedMins: s.bookedMins, openMins: s.openMins, clinicDays: s.clinicDays ?? null, booked: n(s.booked), taken: n(s.taken) } : null; };
    return { from: w.from, to: w.to, label: w.label, winchester: side("winchester"), bedhampton: side("bedhampton") };
  });

  const sources: Chip[] = [freshness("ops", ops?.updatedIso ?? null, { now }), freshness("plans", plans?.updatedIso ?? null, { now }), freshness("reviews", reviews?.updatedIso ?? null, { now })];
  const revenueChip = freshness("ansTakings", revenue?.updatedIso ?? null, { now });
  const tw = week(ops, "This week")?.winchester ?? null;
  return {
    asOf: now.toISOString(), today, targets: TARGETS, targetSplit: targetSplit(J, today), sources,
    measured: !!ops, stale: sources[0].state === "stale",
    scorecard: scorecard(ops, reviews, cpb),
    week: tw ? { taken: n(tw.taken), booked: n(tw.booked), clinicDays: n(tw.clinicDays), clinicDaysSoFar: n(tw.clinicDaysSoFar) } : null,
    followUps,
    chase, chaseTotal: chase.length, chaseValue: chase.reduce((t, r) => t + (r.value ?? 0), 0), waitingOnThem,
    outcomes: m.outcomes, reasons: LOST_REASONS,
    plans: plans?.clinics ?? null,
    consultations: ops?.consultations ?? null, attendance: ops?.attendance ?? null, patients: ops?.patients ?? null,
    days, ahead,
    revenue: months.length ? { months, source: revenueChip, notes: revenue?.notes ?? "" } : null,
    track: tr,
    reviews: (() => { const mine = (reviews?.profiles ?? []).filter((p: any) => p.ours); const pick = (re: RegExp) => { const x = mine.find((p: any) => re.test(String(p.clinic ?? p.name))); return x ? { reviews: n(x.reviews), rating: n(x.rating), last7: n(x.last7Days), unanswered: n(x.unanswered) } : null; }; return mine.length ? { winchester: pick(/winchester/i), bedhampton: pick(/bedhampton/i) } : null; })(),
    insights: insights(ops, plans, reviews, months, ahead, chase),
    notes: [ops?.notes, plans?.notes, reviews?.notes, revenue?.notes].filter(Boolean),
  };
}
