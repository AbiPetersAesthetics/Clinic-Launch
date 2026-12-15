// Loads the latest inputs for each board summary, the same rows the board renderers read.
import { db } from "@workspace/db";
import { sql } from "drizzle-orm";
import { buildCashModel } from "../routes/cash-model";
import { adsSummary, clinicSummary, moneySummary, growthSummary, patientsSummary, type CardLite, type Summary, type Alert } from "../boards/summaries";
import { renewalsList, type RenewalItem } from "./renewals";

const first = (r: unknown) => (((r as any).rows ?? r) as any[])[0] ?? null;

export async function latestAds(projectId: number): Promise<any | null> {
  try { return first(await db.execute(sql`SELECT data FROM ads_pathway_snapshots WHERE project_id = ${projectId} ORDER BY created_at DESC LIMIT 1`))?.data ?? null; } catch { return null; }
}

export async function latestBoard(projectId: number, key: string): Promise<any | null> {
  try { return first(await db.execute(sql`SELECT data FROM board_snapshots WHERE project_id = ${projectId} AND key = ${key} ORDER BY created_at DESC LIMIT 1`))?.data ?? null; } catch { return null; }
}

// The latest snapshot with the time it was pushed, for sources whose file carries no date of its own.
export async function latestBoardRow(projectId: number, key: string): Promise<any | null> {
  try {
    const r = first(await db.execute(sql`SELECT data, created_at FROM board_snapshots WHERE project_id = ${projectId} AND key = ${key} ORDER BY created_at DESC LIMIT 1`));
    return r ? { ...r.data, pushedIso: new Date(r.created_at).toISOString() } : null;
  } catch { return null; }
}

const londonToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

// Each open card's balance today: opening, purchases, transfers, fees and interest add; payments
// and refunds take off. Entries dated after today are not yet on the card.
export async function cardBalances(projectId: number): Promise<CardLite[]> {
  const today = londonToday();
  const cards = ((await db.execute(sql`SELECT id, name, credit_limit_gbp, status FROM credit_cards WHERE project_id = ${projectId}`)) as any).rows ?? [];
  const entries = ((await db.execute(sql`SELECT card_id, date, kind, amount_gbp FROM card_entries WHERE project_id = ${projectId}`)) as any).rows ?? [];
  return cards.filter((c: any) => c.status !== "closed").map((c: any) => {
    const mine = entries.filter((e: any) => Number(e.card_id) === Number(c.id) && String(e.date) <= today);
    const balance = mine.reduce((s: number, e: any) => s + (e.kind === "payment" || e.kind === "refund" ? -1 : 1) * Number(e.amount_gbp), 0);
    const last = mine.map((e: any) => String(e.date)).sort().pop() ?? null;
    return { name: c.name, limit: Number(c.credit_limit_gbp ?? 0), balance: Math.round(balance * 100) / 100, lastEntry: last };
  });
}

export type SummaryKey = "ads" | "clinic" | "money" | "growth" | "patients";
export async function summaryFor(projectId: number, key: SummaryKey): Promise<Summary> {
  if (key === "ads" || key === "growth") {
    const s = adsSummary(await latestAds(projectId), new Date(), await latestBoardRow(projectId, "videos"));
    return key === "growth" ? growthSummary(s) : s;
  }
  if (key === "patients") {
    const p = await latestAds(projectId);
    const open = (p?.leads ?? []).filter((l: any) => (l.status === "open" && l.formIso) || (l.attended === true && l.treated !== true)).length;
    return patientsSummary(p, await latestBoard(projectId, "clinic"), open, new Date(), await latestBoard(projectId, "ops"), await latestBoard(projectId, "plans"));
  }
  if (key === "clinic") {
    // Compliance renewals: what has lapsed or renews within 30 days. These warnings stand whatever
    // the age of the ANS figures, because a lapsed policy does not wait for the diary refresh.
    let expiring: number | null = null;
    const extraAlerts: Alert[] = [];
    try {
      const items = (await renewalsList(projectId)).filter((r) => !r.notApplicable);
      const dated = items.filter((r) => r.renewsOn);
      const lapsed = items.filter((r) => r.status === "lapsed"), due = items.filter((r) => r.status === "due");
      expiring = dated.length ? lapsed.length + due.length : null;
      const day = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
      const names = (xs: RenewalItem[]) => xs.map((r) => `${r.title}, ${day(r.renewsOn!)}`).join("; ");
      if (lapsed.length) extraAlerts.push({ id: "renewal-lapsed", area: "clinic", level: "act", title: lapsed.length === 1 ? `${lapsed[0].title} has lapsed` : `${lapsed.length} compliance items have lapsed`, detail: `Ran out: ${names(lapsed)}. Renew, then type the new date on the Compliance page.`, sources: [], href: "/clinic/compliance" });
      if (due.length) extraAlerts.push({ id: "renewal-due", area: "clinic", level: "watch", title: due.length === 1 ? `${due[0].title} renews in ${due[0].days} ${due[0].days === 1 ? "day" : "days"}` : `${due.length} compliance items renew in the next 30 days`, detail: `${names(due)}.`, sources: [], href: "/clinic/compliance" });
    } catch { expiring = null; }
    const s = clinicSummary(await latestBoard(projectId, "clinic"), new Date(), { expiring });
    s.alerts = [...extraAlerts, ...s.alerts];
    return s;
  }
  let J: any = null, J2: any = null;
  try { J = await buildCashModel(projectId, { months: 13 }); } catch (err) { console.error("[summary money]", err); }
  // The forecast with the undated loan drawn this month, shown beside the one without it.
  if (J?.availableLoans?.length) { try { J2 = await buildCashModel(projectId, { months: 13, drawAvailableLoans: true }); } catch { J2 = null; } }
  return moneySummary(J, await cardBalances(projectId), new Date(), await latestBoard(projectId, "clinic"), J2, await latestBoard(projectId, "plan-baseline"));
}

// Which summary each board page shows above its detail.
export const BOARD_SUMMARY: Record<string, SummaryKey> = {
  growth: "growth", patients: "patients", ads: "ads", "ads-ideas": "ads", opening: "ads", clinic: "clinic",
  "build-cash": "money", "cash-line": "money", "money-plan": "money", money: "money",
};
