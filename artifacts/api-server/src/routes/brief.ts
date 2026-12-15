// Today, the brief ALFRED opens on (UX plan 2.1 b): composed by plain rules from what the agents
// already wrote, never by an extra AI pass, so it is never late and cannot invent a figure.
// Ranking: red before amber; proposals before stale sources; money and patients before marketing.
// A stale source is never used in the verdict and is itself an item.
import { Router } from "express";
import { summaryFor, latestAds } from "../lib/board-data";
import { db } from "@workspace/db";
import { sql } from "drizzle-orm";
import { openProposals, recentActivity, sideProposals } from "./proposals";
import { missedRuns } from "../lib/heartbeat";
import { datesAhead } from "./pages";
import { moneyConsistency } from "../lib/consistency";
import { raiseRenewalCards } from "../lib/renewals";
import { operating, markChase, TARGETS } from "../lib/operating";
import type { Summary, Alert, Kpi } from "../boards/summaries";
import { areas } from "../lib/areas";
import type { ProposalRow, ActivityRow } from "../lib/agent-tables";

const router = Router();

export type BriefItem =
  | { kind: "proposal"; id: string; proposal: ProposalRow }
  | { kind: "alert"; id: string; alert: Alert }
  | { kind: "stale"; id: string; area: string; title: string; detail: string; sources: Summary["sources"]; href: string }
  | { kind: "bank"; id: string; title: string; detail: string; bank: unknown; fundingOptions: unknown; sources: Summary["sources"] };

const words = ["Nothing", "One thing", "Two things", "Three things", "Four things", "Five things", "Six things", "Seven things", "Eight things", "Nine things", "Ten things"];
const HREF: Record<string, string> = { ads: "/growth/ads", growth: "/growth", patients: "/patients", clinic: "/clinic/diary", money: "/money" };

function runsLine(runs: ActivityRow[], missed: { agent: string; due: string }[]) {
  const fine = runs.filter((r) => r.status === "ok").length;
  const partial = runs.filter((r) => r.status === "partial");
  const failed = runs.filter((r) => r.status === "failed");
  if (!runs.length && !missed.length) return "No runs logged in the last 24 hours.";
  const bits = [`${runs.length} ${runs.length === 1 ? "run" : "runs"}`];
  if (fine === runs.length && runs.length) bits.push(runs.length === 1 ? "fine" : "all fine");
  else {
    if (fine) bits.push(`${fine} fine`);
    if (partial.length) bits.push(`${partial.length} partial${partial[0].summary ? ` (${partial[0].summary.split(/[.;]/)[0]})` : ""}`);
    if (failed.length) bits.push(`${failed.length} failed`);
  }
  if (missed.length) bits.push(`${missed.length} missed (${missed.map((m) => m.agent).join(", ")})`);
  return `Last 24 hours: ${bits.join(", ")}.`;
}

// What the owner has already said yes to or answered, waiting to be done in his next Claude session.
async function waitingCounts(projectId: number) {
  // Approved outside actions wait for 08:15; approved changes to ALFRED's own records are being applied.
  const r = ((await db.execute(sql`SELECT status, action_class, count(*)::int AS n FROM proposals WHERE project_id = ${projectId} AND status IN ('approved', 'answered', 'chosen', 'asked') GROUP BY status, action_class`)) as any).rows ?? [];
  const n = (f: (x: any) => boolean) => r.filter(f).reduce((t: number, x: any) => t + Number(x.n), 0);
  return { approved: n((x) => x.status === "approved" && x.action_class !== "record"), answered: n((x) => x.status === "answered" || x.status === "chosen" || (x.status === "approved" && x.action_class === "record")), asked: n((x) => x.status === "asked") };
}

export async function composeBrief(projectId: number) {
  const now = new Date();
  // Any renewal date not known yet is asked for on an answer card (one per kind) before the Inbox is read.
  try { await raiseRenewalCards(projectId); } catch (err) { console.error("[renewal cards]", err); }
  const [ads, clinic, money, patients, open, runs, missed, dates] = await Promise.all([
    summaryFor(projectId, "growth"), summaryFor(projectId, "clinic"), summaryFor(projectId, "money"), summaryFor(projectId, "patients"),
    openProposals(projectId), recentActivity(projectId, new Date(now.getTime() - 24 * 3600000).toISOString()),
    missedRuns(projectId, now).catch(() => []),
    datesAhead(projectId, 7).catch(() => []),
  ]);
  const consistency = await moneyConsistency(projectId).catch(() => [] as { name: string; ok: boolean; detail: string }[]);
  const broken = consistency.filter((c) => !c.ok);
  const summaries = [money, clinic, patients, ads];
  const fresh = (s: Summary) => s.state !== "stale";
  // Compliance renewal warnings stand even when the ANS figures behind the Clinic summary are stale.
  // Red is kept for something that goes wrong without the owner (15 Dec 2026). An alert resting only on
  // stale figures cannot say that, so it shows as a watch.
  const alerts = summaries.flatMap((s) => (fresh(s) ? s.alerts : s.alerts.filter((a) => a.id.startsWith("renewal-"))))
    .map((a) => (a.level === "act" && a.sources.length > 0 && a.sources.every((c) => c.state === "stale") ? { ...a, level: "watch" as const } : a));

  const items: BriefItem[] = [];
  for (const a of alerts.filter((a) => a.level === "act")) items.push({ kind: "alert", id: a.id, alert: a });
  // The brief logs its own run only after it is built, so it never reports itself as missed (20 Nov 2026).
  const missedOthers = (missed as { agent: string; due: string }[]).filter((m) => m.agent !== "Brief");
  for (const m of missedOthers) items.push({ kind: "alert", id: `missed-${m.agent}`, alert: { id: `missed-${m.agent}`, area: "growth", level: "watch", title: `${m.agent} did not run`, detail: `It was due ${m.due} and has not logged a run since. See Activity.`, sources: [], href: "/activity" } });
  if (broken.length) items.push({ kind: "alert", id: "money-consistency", alert: { id: "money-consistency", area: "money", level: "act", title: "Two money screens disagree", detail: broken.map((c) => `${c.name}: ${c.detail}`).join(" "), sources: [], href: "/money" } });
  const mx = money.extra as any;
  if (mx?.bankStale) items.push({ kind: "bank", id: "bank", title: mx.bank ? "The bank balance is out of date" : "Type the bank balance", detail: money.verdict, bank: mx.bank, fundingOptions: mx.fundingOptions, sources: [money.sources[0]] });
  for (const s of summaries) if (!fresh(s) && s.key !== "money") items.push({ kind: "stale", id: `stale-${s.key}`, area: s.key, title: `${s.title} figures are stale`, detail: s.verdict, sources: s.sources.filter((c) => c.state === "stale"), href: HREF[s.key] });
  for (const a of alerts.filter((a) => a.level === "watch")) items.push({ kind: "alert", id: a.id, alert: a });

  const anyAct = items.some((i) => i.kind === "alert" && i.alert.level === "act");
  const state = anyAct ? "act" : items.length ? "watch" : "good";
  const toOpen = Math.ceil((Date.parse("2026-12-08T00:00:00Z") - now.getTime()) / 86400000);
  const ax = ads.extra as any;
  const op = await operating(projectId, typeof ax?.viz?.cpb === "number" ? ax.viz.cpb : null).catch((err) => { console.error("[operating]", err); return null; });
  const parts: string[] = [];
  // The clinic is open: lead with the clinic, not the launch (owner, 15 Dec 2026).
  if (op?.measured && !op.stale && op.week?.taken != null) {
    const t = op.scorecard[0];
    if (t?.value) parts.push(`Winchester ${t.note.startsWith("This week") ? "is taking" : "took"} ${t.value} a clinic day ${t.note.startsWith("This week") ? "this week" : "last week"} against £${TARGETS.takingsPerDay}`);
    const fu = op.followUps; if (fu?.inSchedule) parts.push(`${fu.inSchedule} plans worth £${Math.round(fu.value).toLocaleString("en-GB")} are in the follow-up schedule${fu.needsYou ? `, ${fu.needsYou} need you` : ""}`);
  } else if (op?.followUps?.inSchedule) parts.push(`${op.followUps.inSchedule} plans are in the follow-up schedule${op.followUps.needsYou ? `, ${op.followUps.needsYou} need you` : ""}`);
  else if (fresh(ads) && ax?.leads) parts.push(`${ax.booked} of ${ax.leads} ad leads have booked a consultation`);
  if (toOpen > 0) parts.push(`Winchester opens in ${toOpen} ${toOpen === 1 ? "day" : "days"}`);
  const lead = state === "good" ? "On track." : state === "watch" ? "Watch." : "Act.";
  // Owner, 15 Dec 2026: only real decisions are asked, one at a time. The count is questions only;
  // warnings show under Worth a look, reminders under This week, and neither claims to need him.
  const needs = open.length ? `${open.length <= 10 ? words[open.length].replace(/ things?$/, "") : open.length} ${open.length === 1 ? "question" : "questions"} for you.` : "No questions for you.";
  const side = await sideProposals(projectId).catch(() => ({ reminders: [], lookups: [] }));
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  const dayLabel = (d: string) => d <= today ? "Today" : new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  const reminderDates = side.reminders.map((r) => { const d = r.due_on ?? today; return { date: d < today ? today : d, label: dayLabel(d), area: r.area, what: r.title, href: "/inbox", reminderId: r.id }; });
  const allDates = [...(dates as any[]), ...reminderDates].sort((a, b) => a.date.localeCompare(b.date));
  const verdict = `${lead} ${parts.length ? parts.join("; ") + ". " : ""}${needs}`;

  const pick = (s: Summary, label: string): Kpi | undefined => s.kpis.find((k) => k.label === label);
  const vitals = [pick(money, "Bank"), pick(ads, "Leads, 7 days"), pick(ads, "Booked, 7 days"), pick(clinic, "Diary, next 14 days")].filter(Boolean) as Kpi[];

  return {
    asOf: now.toISOString(),
    state, verdict,
    items: items.slice(0, 5), more: Math.max(0, items.length - 5), total: open.length,
    questions: open,
    operating: op,
    health: op ? await areas(projectId, op, money, ads, op.today) : [],
    handled: { reminders: side.reminders.length, lookups: side.lookups.length },
    vitals,
    runs: { line: runsLine(runs, missedOthers), count: runs.length, since: new Date(now.getTime() - 24 * 3600000).toISOString() },
    areas: [money, ads, patients, clinic].map((s) => ({ key: s.key, title: s.title, state: s.state, verdict: s.verdict, href: s.key === "growth" ? "/growth" : `/${s.key}`, sources: s.sources, extra: s.extra })),
    dates: allDates,
    waiting: await waitingCounts(projectId),
  };
}

router.get("/projects/:projectId/brief", async (req, res) => {
  try {
    res.setHeader("Cache-Control", "no-store");
    res.json(await composeBrief(parseInt(req.params.projectId)));
  } catch (err) {
    console.error("[brief]", err);
    res.status(500).json({ error: "Could not build today's brief" });
  }
});

router.post("/projects/:projectId/chase", async (req, res) => {
  try { res.json(await markChase(parseInt(req.params.projectId), req.body ?? {})); }
  catch (err) { res.status(400).json({ error: err instanceof Error ? err.message : "Could not save that" }); }
});

// What the command palette can find: leads (first name and initial only), ads, plan lines and card entries.
router.get("/projects/:projectId/search-index", async (req, res) => {
  try {
    const projectId = parseInt(req.params.projectId);
    const snap = await latestAds(projectId);
    const ads = new Map<string, string>();
    for (const a of snap?.ads ?? []) if (!ads.has(a.creative) || a.status === "Active") ads.set(a.creative, a.status);
    const rows = (r: unknown) => ((r as any).rows ?? r) as any[];
    const lines = rows(await db.execute(sql`SELECT t.id, t.title, p.name AS phase FROM launch_tasks t JOIN launch_phases p ON p.id = t.phase_id AND p.project_id = ${projectId} WHERE NOT t.archived ORDER BY p.sort_order, t.id LIMIT 400`));
    const entries = rows(await db.execute(sql`SELECT e.id, e.description, e.date, c.name AS card FROM card_entries e JOIN credit_cards c ON c.id = e.card_id WHERE e.project_id = ${projectId} ORDER BY e.date DESC LIMIT 200`));
    res.json({
      leads: (snap?.leads ?? []).map((l: any) => ({ name: l.name, status: l.status, ad: l.ad })),
      ads: [...ads.entries()].map(([name, status]) => ({ name, status })),
      lines, entries,
    });
  } catch (err) {
    console.error("[search-index]", err);
    res.status(500).json({ error: "Could not build the search index" });
  }
});

export default router;
