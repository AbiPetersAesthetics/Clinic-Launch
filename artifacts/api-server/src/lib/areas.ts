// The state of each part of the business, worked out from the live figures every time Today is
// built (owner, 15 Dec 2026: a score for each area on the main page that opens out, an in-depth
// improvement summary for each, and what has changed). Nothing here is typed by hand.
//
// Score: each measure is scored 0 to 10 as 10 x (actual against target, capped at 1) to the power
// 1.5, so being half way to a target scores 3.5, not 5; the area score is the weighted mean.
// Green 7.5 and over, amber 5 to 7.4, red under 5. Each day's scores and facts are kept in
// health_history, and "since" compares with the newest day at least six days earlier.
import { db } from "@workspace/db";
import { sql } from "drizzle-orm";
import { TARGETS } from "./operating";

type Level = "good" | "watch" | "act" | "none";
type Action = { do: string; why: string; later?: boolean };
export type Area = {
  key: string; title: string; page: string; href: string; score: number | null; level: Level; word: string; headline: string;
  working: string[]; notWorking: string[]; actions: Action[]; facts: Record<string, string>; since: { date: string | null; score: number | null; changes: string[] };
};

const gbp0 = (v: number) => `£${Math.round(v).toLocaleString("en-GB")}`;
const pct = (v: number) => `${Math.round(v * 100)}%`;
const part = (ratio: number) => 10 * Math.pow(Math.max(0, Math.min(1, ratio)), 1.5);
const mean = (xs: [number, number][]) => { const w = xs.reduce((t, [, k]) => t + k, 0); return w ? Math.round((xs.reduce((t, [s, k]) => t + s * k, 0) / w) * 10) / 10 : null; };
const levelOf = (s: number | null): Level => (s == null ? "none" : s >= 7.5 ? "good" : s >= 5 ? "watch" : "act");
const WORD: Record<Level, string> = { good: "On track", watch: "Mixed", act: "Needs work", none: "Not measured yet" };
const num = (v: unknown) => { const x = Number(String(v ?? "").replace(/[^0-9.-]/g, "")); return Number.isFinite(x) && String(v ?? "").trim() !== "" ? x : null; };
const clean = <T,>(xs: (T | null | false | undefined)[]) => xs.filter(Boolean) as T[];

let ready: Promise<void> | null = null;
function ensure() {
  ready ??= db.execute(sql`CREATE TABLE IF NOT EXISTS health_history (project_id int NOT NULL, day date NOT NULL, key text NOT NULL, score real, level text, facts jsonb, PRIMARY KEY (project_id, day, key))`).then(() => undefined);
  return ready;
}

function build(op: any, money: any, growth: any): Omit<Area, "since">[] {
  const tile = (k: string) => (op?.scorecard ?? []).find((t: any) => t.key === k) ?? null;
  const out: Omit<Area, "since">[] = [];
  const ms: any[] = op?.revenue?.months ?? [];
  const th = ms.find((m) => m.when === "this"), nx = ms.find((m) => m.when === "next");
  const plansW = op?.plans?.winchester, plansB = op?.plans?.bedhampton;
  const avgSpend = plansW?.wentAhead ? plansW.wentAheadValue / plansW.wentAhead : null;
  const cons = op?.consultations, attW = op?.attendance?.winchester, fu = op?.followUps;
  const ahead: any[] = (op?.ahead ?? []).filter((w: any) => w.winchester?.fill != null);

  // Marketing.
  {
    const cpb = num(tile("cpb")?.value) ?? num((growth?.kpis ?? []).find((k: any) => /booked consultation/i.test(k.label))?.value);
    const m = String(growth?.verdict ?? "").match(/(\d+) of (\d+) leads booked/);
    const booked = m ? Number(m[1]) : null, leads = m ? Number(m[2]) : null;
    const share = booked != null && leads ? booked / leads : null;
    const score = mean(clean<[number, number]>([cpb != null && [part(30 / cpb), 2], share != null && [part(share / 0.5), 1]]));
    const lv = levelOf(score);
    out.push({ key: "marketing", title: "Marketing", page: "growth", href: "/growth", score, level: lv, word: lv === "good" ? "Strong" : WORD[lv],
      headline: cpb != null && cpb <= 30 ? `Consultations cost ${gbp0(cpb)} each to book from ads, about half the £30 target. Demand is not the constraint.` : "Ads cost more per booked consultation than the £30 target.",
      working: clean([cpb != null && cpb <= 30 && `Cost per booked consultation ${tile("cpb")?.value ?? gbp0(cpb)} against a £30 target.`, share != null && share >= 0.4 && `${booked} of ${leads} ad leads booked a consultation (${pct(share)}).`]),
      notWorking: clean([share != null && share < 0.4 && `Only ${pct(share)} of ad leads book (${booked} of ${leads}).`, cpb != null && cpb > 30 && `Cost per booked consultation ${gbp0(cpb)}, over the £30 target.`,
        "Cost per paying patient cannot be judged until about 8 January: a cheap consultation is only worth it if it turns into treatment."]),
      actions: clean<Action>([
        { do: "Hold ad spend where it is until consultations convert better.", why: `More free consultations at ${tile("conversion")?.value ?? "the current"} conversion only fills the diary with people who do not buy.` },
        ahead.some((w) => w.winchester.fill < 0.5) && { do: `Point the ads at the weeks with space: ${ahead.filter((w) => w.winchester.fill < 0.5).map((w) => `${w.label} (${pct(w.winchester.fill)} full)`).join(", ")}.`, why: "Leads generated now book into January, not December." },
        { do: "From about 8 January, judge every ad on cost per paying patient, and cut the ones that bring consultations but no treatment.", why: "Cost per lead hides which ads bring buyers.", later: true },
      ]),
      facts: clean<[string, string]>([cpb != null && ["Cost per booked consultation", gbp0(cpb)], share != null && ["Leads that booked", pct(share)]]).reduce((o, [k, v]) => ({ ...o, [k]: v }), {}) });
  }

  // Clinic diary.
  {
    const tk = tile("takings"), tr = tile("treatments");
    const tkv = num(tk?.value), trv = num(tr?.value);
    const fillMean = ahead.length ? ahead.slice(0, 5).reduce((t, w) => t + w.winchester.fill, 0) / Math.min(5, ahead.length) : null;
    const weak = ahead.filter((w) => w.winchester.fill < 0.6);
    const score = mean(clean<[number, number]>([tkv != null && [part(tkv / TARGETS.takingsPerDay), 2], trv != null && [part(trv / 3.5), 2], fillMean != null && [part(fillMean / 0.85), 1]]));
    const lv = levelOf(score);
    out.push({ key: "clinic", title: "Clinic diary", page: "clinic", href: "/clinic", score, level: lv, word: lv === "watch" && trv != null && trv < 3.5 ? "Busy, not productive" : WORD[lv],
      headline: trv != null && trv < 3.5 ? `The diary is full but mostly of free consultations: ${tr?.value} treatments a clinic day against 3.5.` : "The diary is earning what it should.",
      working: clean([tkv != null && tkv >= TARGETS.takingsPerDay && `Takings ${tk?.value} a clinic day against £${TARGETS.takingsPerDay} (${tk?.note ?? ""})`.trim(), fillMean != null && fillMean >= 0.75 && `Winchester is ${pct(fillMean)} full on average over the next five weeks.`]),
      notWorking: clean([trv != null && trv < 3.5 && `${tr?.value} treatments a clinic day against 3.5. ${tr?.note ?? ""}`.trim(), tkv != null && tkv < TARGETS.takingsPerDay && `Takings ${tk?.value} a clinic day, under £${TARGETS.takingsPerDay}.`,
        weak.length > 0 && `Space to fill: ${weak.map((w) => `${w.label} ${pct(w.winchester.fill)} full, ${Math.round((w.winchester.openMins ?? 0) / 60)} hours open`).join("; ")}.`]),
      actions: clean<Action>([
        trv != null && trv < 3.5 && { do: "Cap free consultations at three a clinic day and keep a treatment slot after each one.", why: `A patient ready to go ahead can be treated there and then${avgSpend ? `; a Winchester plan that goes ahead is worth about ${gbp0(avgSpend)} on average` : ""}.` },
        weak.length > 0 && { do: `Fill ${weak[0].label} now: open those slots to the follow-up list and the January ads first.`, why: `${Math.round((weak[0].winchester.openMins ?? 0) / 60)} hours are still open that week.` },
        { do: "Book review appointments and course sessions before the patient leaves.", why: "Booked-ahead treatment is the cheapest way to fill the diary." },
      ]),
      facts: clean<[string, string]>([tk?.value && ["Takings per clinic day", tk.value], tr?.value && ["Treatments per clinic day", tr.value], fillMean != null && ["Next five weeks full", pct(fillMean)]]).reduce((o, [k, v]) => ({ ...o, [k]: v }), {}) });
  }

  // Patients.
  {
    const cv = tile("conversion"), lo = tile("lost");
    const cvv = num(cv?.value), lov = num(lo?.value);
    const score = mean(clean<[number, number]>([cvv != null && [part(cvv / 60), 2], lov != null && [part(10 / Math.max(lov, 0.1)), 1]]));
    const lv = levelOf(score);
    const extra = cons?.held && cvv != null ? Math.max(0, Math.round(cons.held * 0.6) - Math.round(cons.held * cvv / 100)) : null;
    out.push({ key: "patients", title: "Patients", page: "patients", href: "/patients", score, level: lv, word: WORD[lv],
      headline: lv === "act" ? "This is where the money leaks: too few consultations become treatment and too many bookings are lost." : lv === "good" ? "Consultations are turning into treatment." : "Part of the patient journey is off target.",
      working: clean([plansW?.issued && `Abi writes a plan for most consultations: ${plansW.issued} Winchester plans since ${String(plansW.from).slice(8, 10)}/${String(plansW.from).slice(5, 7)}, ${plansW.opened} opened by the patient.`,
        plansW?.wentAhead && `${plansW.wentAhead} Winchester plans have gone ahead, worth ${gbp0(plansW.wentAheadValue)}; nobody has said no.`,
        fu?.inSchedule && `Every open plan is in the automated follow-up: ${fu.inSchedule} plans worth ${gbp0(fu.value ?? 0)}.`]),
      notWorking: clean([cvv != null && cvv < 60 && `${cv?.value} of consultations led to treatment against 60%. ${cv?.note ?? ""}`.trim(),
        lov != null && lov > 10 && `${lo?.value} of Winchester bookings were lost${attW ? `: ${attW.cancelled} cancelled (${attW.rebooked} rebooked) and ${attW.noShows} no-shows since ${String(op.attendance.from).slice(8, 10)}/${String(op.attendance.from).slice(5, 7)}` : ""}.`,
        fu?.needsYou && `${fu.needsYou} patient${fu.needsYou === 1 ? " has" : "s have"} replied to a plan email and nobody has answered.`,
        plansB?.noAnswer && `At Bedhampton ${plansB.noAnswer} of ${plansB.issued} plans expired with no answer before the follow-up schedule existed.`]),
      actions: clean<Action>([
        fu?.needsYou && { do: `Answer the ${fu.needsYou} patient${fu.needsYou === 1 ? "" : "s"} waiting on a reply today (Follow-ups on Today).`, why: "The automated schedule never answers a reply; these are warm patients." },
        cvv != null && cvv < 60 && { do: "End every consultation with a choice: treat today, or book the first treatment before leaving.", why: `${extra ? `${extra} more of last week's ${cons.held} consultations converting would reach 60%` : "Most consultations end with nothing booked"}${extra && avgSpend ? `, worth about ${gbp0(extra * avgSpend)}` : ""}.` },
        lov != null && lov > 10 && { do: "Take a small deposit for consultations, or confirm every booking by text the day before.", why: `${lo?.value} lost against a 10% target; each lost slot is a clinic hour that earns nothing.` },
        { do: "Record an outcome and a reason for every consultation in ANS (treated, booked, thinking, price, not suitable, analysis only).", why: "Without reasons nobody can tell whether the gap is price, the offer or the close." },
      ]),
      facts: clean<[string, string]>([cv?.value && ["Consultations to treatment", cv.value], lo?.value && ["Bookings lost", lo.value], fu && ["Plans needing a person", String(fu.needsYou ?? 0)]]).reduce((o, [k, v]) => ({ ...o, [k]: v }), {}) });
  }

  // Revenue.
  {
    const have = (s: any) => (s?.taken ?? 0) + (s?.booked ?? 0);
    const r1 = th?.total?.plan ? have(th.total) / th.total.plan : null, r2 = nx?.total?.plan ? have(nx.total) / nx.total.plan : null;
    const score = mean(clean<[number, number]>([r1 != null && [part(r1), 7], r2 != null && [part(r2 / 0.6), 3]]));
    const lv = levelOf(score);
    const line = (m: any, k: "winchester" | "bedhampton", name: string) => m?.[k]?.plan ? { name, have: have(m[k]), plan: m[k].plan, gap: m[k].plan - have(m[k]) } : null;
    const W = line(th, "winchester", "Winchester"), B = line(th, "bedhampton", "Bedhampton"), NW = line(nx, "winchester", "Winchester"), NB = line(nx, "bedhampton", "Bedhampton");
    out.push({ key: "revenue", title: "Revenue", page: "money", href: "/money/takings", score, level: lv, word: lv !== "good" && W && W.gap <= 0 ? "Winchester ahead" : WORD[lv],
      headline: th ? `${th.label}: ${gbp0(have(th.total))} taken and booked against a plan of ${gbp0(th.total.plan ?? 0)}${nx ? `; ${nx.label} has ${gbp0(have(nx.total))} booked so far against ${gbp0(nx.total.plan ?? 0)}` : ""}.` : "No invoice read yet.",
      working: clean([W && W.gap <= 0 && `${th.label}, Winchester: ${gbp0(W.have)} against ${gbp0(W.plan)}, ${gbp0(-W.gap)} ahead of plan in its opening month.`, th?.winchester?.retail && `Skincare is selling: ${gbp0(th.winchester.retail)} of Winchester's ${th.label} takings.`]),
      notWorking: clean([B && B.gap > 0 && `${th.label}, Bedhampton: ${gbp0(B.have)} against ${gbp0(B.plan)}, ${gbp0(B.gap)} short. It is fading faster than the plan expects.`, W && W.gap > 0 && `${th.label}, Winchester: ${gbp0(W.gap)} short of plan.`,
        NW && `${nx.label}, Winchester: ${gbp0(NW.have)} booked against ${gbp0(NW.plan)}${NB ? `; Bedhampton ${gbp0(NB.have)} against ${gbp0(NB.plan)}` : ""}.`]),
      actions: clean<Action>([
        NW && NW.gap > 0 && { do: `Book ${nx.label} now: ${gbp0(NW.gap)} of Winchester treatment is still to find.`, why: avgSpend ? `About ${Math.ceil(NW.gap / avgSpend)} plans going ahead at the ${gbp0(avgSpend)} average would close it.` : "January is the first month without opening demand." },
        B && B.gap > 0 && { do: "Tell Bedhampton patients about Saturdays and book their next visit (the Saturdays email is ready to send).", why: `Bedhampton is ${gbp0(B.gap)} behind for ${th.label}.` },
        { do: "Lift spend per visit with skincare and courses, not discounts.", why: "Prices are already under the local competition; price is not the constraint.", later: true },
      ]),
      facts: clean<[string, string]>([th && [`${th.label} taken and booked`, gbp0(have(th.total))], nx && [`${nx.label} booked`, gbp0(have(nx.total))]]).reduce((o, [k, v]) => ({ ...o, [k]: v }), {}) });
  }

  // Money.
  {
    const low = (money?.kpis ?? []).find((k: any) => /lowest month-end/i.test(k.label)), bank = (money?.kpis ?? []).find((k: any) => k.label === "Bank");
    const lowV = num(low?.value), stale = money?.state === "stale";
    const asAt = String(bank?.source?.asOf ?? "").slice(0, 10);
    const isMonday = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "short" }).format(new Date()) === "Mon";
    const bankAge = /^\d{4}-\d{2}-\d{2}$/.test(asAt) ? Math.floor((Date.now() - Date.parse(asAt + "T12:00:00Z")) / 86400000) : null;
    let score = lowV == null ? null : Math.round(Math.min(10, (lowV / 20000) * 10) * 10) / 10;
    if (score != null && lowV != null && lowV < 10000) score = Math.min(score, 4);
    if (score != null && stale) score = Math.min(score, 5);
    const lv = levelOf(score);
    out.push({ key: "money", title: "Money", page: "money", href: "/money", score, level: lv, word: stale ? "Bank figure out of date" : lv === "watch" ? "Safe, but tight" : WORD[lv],
      headline: money?.verdict ?? "No bank figure yet.",
      working: clean([bank && `In the bank: ${bank.value} (${bank.compare}).`, lowV != null && lowV >= 10000 && `No month-end falls below the £10,000 floor; the lowest is ${low.value}, ${low.compare}.`]),
      notWorking: clean([lowV != null && lowV < 15000 && `Little margin: the lowest month-end is ${low.value}, ${gbp0(lowV - 10000)} above the floor.`, stale && "The bank figure is more than 7 days old, so the forecast is not reliable."]),
      actions: clean<Action>([
        bankAge != null && (bankAge >= 5 || (isMonday && bankAge >= 1)) && { do: "Send this week's bank balances (all Tide accounts, the pots and Stripe).", why: isMonday && bankAge < 5 ? `Monday is bank day: a fresh figure keeps the forecast honest (the last one is ${bankAge} day${bankAge === 1 ? "" : "s"} old).` : `The figure is ${bankAge} days old; after 7 ALFRED stops trusting the forecast.` },
        { do: "Decide on James's loan at the end of February.", why: "The forecast draws it on 1 March; if January and February beat the plan it may not be needed.", later: true },
        { do: "Keep spending to what is planned until January's takings are in.", why: "December's low is after the CBS invoice and the rent.", later: true },
      ]),
      facts: clean<[string, string]>([bank?.value && ["Bank", bank.value], low?.value && ["Lowest month-end", low.value]]).reduce((o, [k, v]) => ({ ...o, [k]: v }), {}) });
  }

  // Reputation.
  {
    const rv = op?.reviews, w = rv?.winchester, b = rv?.bedhampton;
    const un = (w?.unanswered ?? 0) + (b?.unanswered ?? 0), r7 = w?.last7 ?? null;
    const score = rv ? mean(clean<[number, number]>([r7 != null && [part(r7 / 5), 3], [10 * (1 - Math.min(1, un / 20)), 2]])) : null;
    const lv = levelOf(score);
    out.push({ key: "reputation", title: "Reputation", page: "patients", href: "/patients/reviews", score, level: lv, word: WORD[lv],
      headline: w ? `Winchester has ${w.reviews} Google reviews at ${Number(w.rating).toFixed(1)} stars${r7 != null ? `, ${r7} in the last 7 days` : ""}.` : "Reviews not read yet.",
      working: clean([w && Number(w.rating) >= 4.8 && `Winchester is rated ${Number(w.rating).toFixed(1)} from ${w.reviews} reviews.`, r7 != null && r7 >= 5 && `${r7} new Winchester reviews this week, against 5 a week.`, b && `Bedhampton has ${b.reviews} reviews behind it.`]),
      notWorking: clean([un > 0 && `${un} reviews have no reply${b?.unanswered ? ` (Bedhampton ${b.unanswered})` : ""}.`, r7 != null && r7 < 5 && `Only ${r7} new Winchester reviews this week, against 5.`, "Winchester is not yet in the Google map top 3 for treatment searches."]),
      actions: clean<Action>([
        un > 0 && { do: `Reply to the ${un} unanswered reviews (drafts come with the Tuesday search and reviews run).`, why: "Replies count towards map ranking and show new patients the clinic is attentive." },
        { do: "Ask every Winchester patient for a review on the day, naming the treatment and the town.", why: "Reviews that mention treatment and Winchester are the biggest lever on the map top 3." },
      ]),
      facts: clean<[string, string]>([w && ["Winchester reviews", String(w.reviews)], r7 != null && ["New this week", String(r7)], ["Without a reply", String(un)]]).reduce((o, [k, v]) => ({ ...o, [k]: v }), {}) });
  }
  return out;
}

export async function areas(projectId: number, op: any, money: any, growth: any, today: string): Promise<Area[]> {
  const list = build(op, money, growth);
  try {
    await ensure();
    for (const a of list) await db.execute(sql`INSERT INTO health_history (project_id, day, key, score, level, facts) VALUES (${projectId}, ${today}, ${a.key}, ${a.score}, ${a.level}, ${JSON.stringify(a.facts)}::jsonb) ON CONFLICT (project_id, day, key) DO UPDATE SET score = EXCLUDED.score, level = EXCLUDED.level, facts = EXCLUDED.facts`);
    const rows: any[] = ((await db.execute(sql`SELECT day::text AS day, key, score, facts FROM health_history WHERE project_id = ${projectId} AND day < ${today} ORDER BY day DESC`)) as any).rows ?? [];
    const weekAgo = new Date(Date.parse(today + "T12:00:00Z") - 6 * 86400000).toISOString().slice(0, 10);
    return list.map((a) => {
      const mine = rows.filter((r) => r.key === a.key);
      const prev = mine.find((r) => r.day <= weekAgo) ?? mine[0] ?? null;
      if (!prev) return { ...a, since: { date: null, score: null, changes: [] } };
      const pf = (typeof prev.facts === "string" ? JSON.parse(prev.facts) : prev.facts) ?? {};
      const changes = Object.entries(a.facts).filter(([k, v]) => pf[k] != null && pf[k] !== v).map(([k, v]) => `${k}: ${pf[k]} to ${v}.`);
      return { ...a, since: { date: prev.day, score: prev.score == null ? null : Math.round(Number(prev.score) * 10) / 10, changes } };
    });
  } catch (err) {
    console.error("[health history]", err);
    return list.map((a) => ({ ...a, since: { date: null, score: null, changes: [] } }));
  }
}
