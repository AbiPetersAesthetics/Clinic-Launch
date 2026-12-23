// The Winchester Build Cash Board and The Winchester Money Plan, built from the live plan
// each time they are opened, for the Build Cash Board and Money Plan tabs. The pages are the
// ones published on 11 October 2026; only their figures and dates follow Launch OS.
import { Router } from "express";
import { db } from "@workspace/db";
import { sql } from "drizzle-orm";
import { buildCashModel } from "./cash-model";
import { PATIENT_MODEL, PRICES, WINC_SCENARIOS, WINC_OPTS } from "../lib/cash-model-defaults";
import { monthsFrom, wincForecast } from "../lib/growth-model";
import BOARD_TEMPLATE from "../boards/board-template.html";
import ENGINE from "../boards/engine.gen.txt";
import { boardRefresh } from "../boards/board-refresh";
import { boardLines } from "../boards/board-lines";
import { embedBoard } from "../boards/board-embed";
import { makeRun } from "../boards/plan-run";
import { planData } from "../boards/plan-data";
import { renderMoneyPlan } from "../boards/money-plan";
import { renderCashLine } from "../boards/cash-line";
import { renderOpeningBoard } from "../boards/opening-board";
import { renderAdsBoard, type AdsSet } from "../boards/ads-board";
import { renderAdsIdeas } from "../boards/ads-ideas";
import { renderClinicBoard } from "../boards/clinic-board";
import { renderCompetitorBoard } from "../boards/competitor-board";
import { renderPatientMaths, PM_DEFAULTS, type PMConfig, type Treatment } from "../boards/patient-maths";
import ADS_HEAD from "../boards/ads-board-head.html";
import { summaryFor, BOARD_SUMMARY, latestAds } from "../lib/board-data";
import { embedChrome, withTokens } from "../boards/embed-chrome";

const router = Router();

// Today in the clinic's time zone, as yyyy-mm-dd.
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

// Every live plan line in an active phase, with the active property's figures where it has them.
async function planLines(projectId: number) {
  const r = await db.execute(sql`
    SELECT t.id, p.name AS phase, p.sort_order, t.title,
      coalesce(o.selected_cost, t.selected_cost) AS sel, coalesce(o.committed_cost, t.committed_cost) AS com,
      coalesce(o.actual_cost, t.actual_cost) AS act, coalesce(o.amount_paid_gbp, t.amount_paid_gbp) AS amt,
      coalesce(o.paid_status, t.paid_status) AS paid, coalesce(o.status, t.status) AS status
    FROM launch_tasks t
    JOIN launch_phases p ON p.id = t.phase_id AND p.status = 'active' AND p.project_id = ${projectId}
    LEFT JOIN property_task_overrides o ON o.task_id = t.id
      AND o.property_id = (SELECT id FROM clinic_properties WHERE project_id = ${projectId} AND is_active_for_project = TRUE LIMIT 1)
    WHERE NOT t.archived
    ORDER BY p.sort_order, t.id`);
  return (r as any).rows ?? r;
}

// What each plan line is made of, for the hover on the board's line chart: the items on Abi's
// Rooms & Kit board under it, and what the card register holds against it.
async function lineDetail(projectId: number) {
  const items = await db.execute(sql`SELECT task_id, name, amount_gbp, status FROM kit_items WHERE project_id = ${projectId} AND task_id IS NOT NULL ORDER BY task_id, id`);
  const card = await db.execute(sql`SELECT e.task_id, e.date, e.description, e.amount_gbp, e.kind, c.name AS card FROM card_entries e JOIN credit_cards c ON c.id = e.card_id WHERE e.project_id = ${projectId} AND e.task_id IS NOT NULL ORDER BY e.task_id, e.date, e.id`);
  return { items: ((items as any).rows ?? items) as any[], card: ((card as any).rows ?? card) as any[] };
}

// Every board gets the ALFRED tokens, except the Build Cash Board (the owner's master record, kept
// exactly as it is); ?embed=1 hides the board's own title and reports its height to ALFRED.
const page = (res: any, html: string, req?: any, opts: { master?: boolean } = {}) => {
  res.setHeader("Cache-Control", "no-store");
  const embed = req?.query?.embed === "1";
  // Owner, 16 Nov 2026: the Build Cash Board takes the app look too. Appearance only: its content,
  // figures and controls are untouched.
  const styled = withTokens(html);
  res.type("html").send(embedChrome(styled, { embed, hideHead: !opts.master }));
};
const failed = (res: any, what: string, err: unknown) => {
  console.error(`[boards ${what}]`, err);
  const msg = String(err instanceof Error ? err.message : err).replace(/&/g, "&amp;").replace(/</g, "&lt;");
  res.status(500).type("html").send(`<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><title>${what}</title></head><body style="font-family: system-ui, sans-serif; padding: 24px; color: #1F2A44"><h1 style="font-size: 18px">The ${what} could not be built from the plan</h1><p>${msg}</p></body></html>`);
};

router.get("/projects/:projectId/boards/build-cash", async (req, res) => {
  try {
    const projectId = parseInt(req.params.projectId);
    const asOf = today();
    const J = await buildCashModel(projectId, { months: 36 });
    let html = boardRefresh(BOARD_TEMPLATE.replace(/\r\n/g, "\n"), J, asOf);
    html = boardLines(html, await planLines(projectId), J.projectLines, asOf, await lineDetail(projectId));
    page(res, embedBoard(html), req, { master: true });
  } catch (err) { failed(res, "Build Cash Board", err); }
});

router.get("/projects/:projectId/boards/money-plan", async (req, res) => {
  try {
    const projectId = parseInt(req.params.projectId);
    const asOf = today();
    const J = await buildCashModel(projectId, { months: 36 });
    const D = planData(makeRun(J), J.config);
    const html = renderMoneyPlan({ D, LIVE: J, ENGINE, lib: { PATIENT_MODEL, PRICES, WINC_SCENARIOS, WINC_OPTS, monthsFrom, wincForecast }, asOf });
    // The plan in a white ALFRED frame with the brand fonts (it was a warm cream ground and system
    // fonts, which the app rules out), pinned light as ALFRED is.
    page(res, `<!doctype html><html lang="en-GB" data-theme="light"><head><meta charset=utf8><meta name=viewport content="width=device-width,initial-scale=1,viewport-fit=cover"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Mulish:wght@400;600;700&family=Source+Serif+4:opsz,wght@8..60,500;8..60,600&display=swap"><style>:root{color-scheme:light;box-sizing:border-box;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}html{scroll-padding-top:env(safe-area-inset-top,0px)}body{margin:0;padding:0;font:14px "Mulish","Avenir Next","Segoe UI",system-ui,sans-serif;background:#FFFFFF;color:#1F2A44}img{max-width:100%}[hidden]:not([hidden=until-found i]){display:none!important}</style></head><body>${html}</body></html>`, req);
  } catch (err) { failed(res, "Money Plan", err); }
});

// The Cash Line: the balance day by day to the end of December, from the same model.
router.get("/projects/:projectId/boards/cash-line", async (req, res) => {
  try {
    const projectId = parseInt(req.params.projectId);
    const asOf = today();
    const J = await buildCashModel(projectId, { months: 12 });
    const last = await db.execute(sql`SELECT max(coalesce(o.payment_date, t.payment_date)) AS d FROM launch_tasks t LEFT JOIN property_task_overrides o ON o.task_id = t.id WHERE t.title ~ '^Ref [0-9]+ - ' AND NOT t.archived`);
    const cbsLastPaid = String(((last as any).rows ?? last)[0]?.d ?? asOf).slice(0, 10);
    const oct = await db.execute(sql`SELECT coalesce(sum(e.amount_gbp), 0) AS v FROM card_entries e JOIN credit_cards c ON c.id = e.card_id WHERE e.project_id = ${projectId} AND e.kind = 'purchase' AND c.holder = 'Abi Flitney' AND e.description LIKE 'CBS interim payment 1: VAT on %'`);
    const octVatLoan = Number(((oct as any).rows ?? oct)[0]?.v ?? 0);
    // What has been spent so far: each plan line's payments out of Tide, and the card register.
    const dates = await db.execute(sql`SELECT t.id, coalesce(o.payment_date, t.payment_date) AS d FROM launch_tasks t LEFT JOIN property_task_overrides o ON o.task_id = t.id`);
    const dateOf = new Map(((dates as any).rows ?? dates).map((r: any) => [Number(r.id), r.d ? String(r.d).slice(0, 10) : ""]));
    // CBS: Abi's register entries are the VAT on each valuation, so Tide's share carries only what VAT is left.
    const history: any[] = J.projectLines.filter(l => l.paid > 0.005).map(l => ({ source: "bank", date: dateOf.get(l.taskId) || "", what: l.title, line: "", phase: l.phase, amount: l.paid, vat: /^no VAT/.test(l.vatBasis) ? 0 : Math.round(Math.max(0, /^Ref \d+ - /.test(l.title) ? (l.paid + l.paidOnCard) * (1 - l.exVat / l.recorded) - l.paidOnCard : l.paid * (1 - l.exVat / l.recorded)) * 100) / 100 }));
    const entries = await db.execute(sql`SELECT e.date, e.kind, e.description, e.amount_gbp, e.vat_gbp, c.name AS card, c.holder, c.last4, t.title, p.name AS phase FROM card_entries e JOIN credit_cards c ON c.id = e.card_id LEFT JOIN launch_tasks t ON t.id = e.task_id LEFT JOIN launch_phases p ON p.id = t.phase_id WHERE e.project_id = ${projectId} AND e.kind IN ('purchase', 'refund')`);
    for (const e of ((entries as any).rows ?? entries)) {
      const sign = e.kind === "refund" ? -1 : 1;
      history.push({ source: "card", date: String(e.date ?? "").slice(0, 10), what: e.description, line: e.title ?? "", phase: e.phase ?? "", amount: sign * Number(e.amount_gbp), vat: e.vat_gbp == null ? null : sign * Number(e.vat_gbp), card: e.card, holder: e.holder, last4: e.last4 });
    }
    page(res, renderCashLine({ J, asOf, cbsLastPaid, octVatLoan, history }), req);
  } catch (err) { failed(res, "Cash Line", err); }
});

// The Winchester opening board, its ad figures from the latest Ads Pathway snapshot.
router.get("/projects/:projectId/boards/opening", async (req, res) => {
  try {
    const projectId = parseInt(req.params.projectId);
    let snap: any = null;
    try {
      const r = await db.execute(sql`SELECT data FROM ads_pathway_snapshots WHERE project_id = ${projectId} ORDER BY created_at DESC LIMIT 1`);
      snap = (((r as any).rows ?? r)[0])?.data ?? null;
    } catch { /* no snapshots table yet: the board says so */ }
    page(res, renderOpeningBoard(snap), req);
  } catch (err) { failed(res, "Opening Board", err); }
});

// The Ads Board: every ad now, the data schedule and the 12 month plan, from the same snapshot.
router.get("/projects/:projectId/boards/ads", async (req, res) => {
  try {
    const projectId = parseInt(req.params.projectId);
    let snap: any = null;
    try {
      const r = await db.execute(sql`SELECT data FROM ads_pathway_snapshots WHERE project_id = ${projectId} ORDER BY created_at DESC LIMIT 1`);
      snap = (((r as any).rows ?? r)[0])?.data ?? null;
    } catch { /* no snapshots table yet */ }
    page(res, renderAdsBoard(snap, undefined, adsSetFor(req, res)), req);
  } catch (err) { failed(res, "Ads Board", err); }
});

// Founding ads, opening ads or both (owner, 15 Dec 2026). ?set= chooses, and a cookie remembers the
// choice so every Ads page opens on it; no choice means the opening ads.
function adsSetFor(req: any, res: any): { set: AdsSet; embed: boolean } {
  const ok = (v: unknown): v is AdsSet => v === "opening" || v === "founding" || v === "both";
  const q = req.query?.set;
  const fromCookie = /(?:^|;\s*)ads_set=(opening|founding|both)/.exec(String(req.headers?.cookie ?? ""))?.[1];
  if (ok(q)) res.setHeader("Set-Cookie", `ads_set=${q}; Path=/; Max-Age=31536000; SameSite=Lax`);
  return { set: ok(q) ? q : ok(fromCookie) ? fromCookie : "opening", embed: req.query?.embed === "1" };
}

// One section of the Ads Board on its own Growth page: ads, leads, plan, simulator, last14, how.
router.get("/projects/:projectId/boards/ads/:section", async (req, res, next) => {
  if (req.params.section === "summary") return next();
  try {
    const projectId = parseInt(req.params.projectId);
    const snap = await latestAds(projectId);
    page(res, renderAdsBoard(snap, req.params.section, adsSetFor(req, res)), req);
  } catch (err) { failed(res, "Ads Board", err); }
});

// Ads Ideas: researched Meta approaches and benchmarks, from the same snapshot (data.ideas).
router.get("/projects/:projectId/boards/ads-ideas", async (req, res) => {
  try {
    const projectId = parseInt(req.params.projectId);
    let snap: any = null;
    try {
      const r = await db.execute(sql`SELECT data FROM ads_pathway_snapshots WHERE project_id = ${projectId} ORDER BY created_at DESC LIMIT 1`);
      snap = (((r as any).rows ?? r)[0])?.data ?? null;
    } catch { /* no snapshots table yet */ }
    page(res, renderAdsIdeas(snap), req);
  } catch (err) { failed(res, "Ads Ideas", err); }
});

// Patient Maths: the leads-needed method, worked out live on every open from the treatment list (product
// costs), the latest Ads Pathway snapshot and the owner's rules, which a "patient-maths-config" board
// snapshot may override. Nothing is cached, so a changed stock cost changes the answer at once.
router.get("/projects/:projectId/boards/patient-maths", async (req, res) => {
  try {
    const projectId = parseInt(req.params.projectId);
    const snap = await latestAds(projectId);
    const t = await db.execute(sql`SELECT key, display_name, category, price_winchester, product_cost_estimate_gbp FROM treatments ORDER BY sort_order`);
    let over: Partial<PMConfig> = {};
    try {
      const c = await db.execute(sql`SELECT data FROM board_snapshots WHERE project_id = ${projectId} AND key = 'patient-maths-config' ORDER BY created_at DESC LIMIT 1`);
      over = (((c as any).rows ?? c)[0])?.data ?? {};
    } catch { /* no override: the owner's 18 Nov rules */ }
    page(res, renderPatientMaths(snap, ((t as any).rows ?? t) as Treatment[], { ...PM_DEFAULTS, ...over }, today(), ADS_HEAD), req);
  } catch (err) { failed(res, "Patient Maths", err); }
});

// The Clinic Board: the latest "clinic" board snapshot plus the Ads Pathway leads for ad-booked consultations.
router.get("/projects/:projectId/boards/clinic", async (req, res) => {
  try {
    const projectId = parseInt(req.params.projectId);
    let clinic: any = null, ads: any = null;
    try {
      const r = await db.execute(sql`SELECT data FROM board_snapshots WHERE project_id = ${projectId} AND key = 'clinic' ORDER BY created_at DESC LIMIT 1`);
      clinic = (((r as any).rows ?? r)[0])?.data ?? null;
    } catch { /* no board snapshots yet */ }
    try {
      const r = await db.execute(sql`SELECT data FROM ads_pathway_snapshots WHERE project_id = ${projectId} ORDER BY created_at DESC LIMIT 1`);
      ads = (((r as any).rows ?? r)[0])?.data ?? null;
    } catch { /* no ads snapshots yet */ }
    page(res, renderClinicBoard(clinic, ads), req);
  } catch (err) { failed(res, "Clinic Board", err); }
});

// Competitor diaries: the latest "competitors" snapshot (read every Sunday from public booking
// pages) and the one before it, for the change since last Sunday. Before the first Sunday run it
// shows the hand read of 13 Dec 2026 bundled with the server.
router.get("/projects/:projectId/boards/competitors", async (req, res) => {
  try {
    const projectId = parseInt(req.params.projectId);
    let rows: any[] = [];
    try {
      const r = await db.execute(sql`SELECT data FROM board_snapshots WHERE project_id = ${projectId} AND key = 'competitors' ORDER BY created_at DESC LIMIT 12`);
      rows = ((r as any).rows ?? r) as any[];
    } catch { /* no board snapshots yet */ }
    // A re-run replaces its week: take the newest row per weekOf.
    const byWeek: any[] = [];
    for (const row of rows) if (!byWeek.some((x) => x.weekOf === row.data?.weekOf)) byWeek.push(row.data);
    page(res, renderCompetitorBoard(byWeek[0] ?? null, byWeek[1] ?? null), req);
  } catch (err) { failed(res, "Competitor diaries", err); }
});

// The verdict and KPIs a board opens with (UX plan 2.4), the same figures Today reads.
router.get("/projects/:projectId/boards/:key/summary", async (req, res) => {
  try {
    const key = BOARD_SUMMARY[req.params.key];
    if (!key) { res.status(404).json({ error: "No summary for that board" }); return; }
    res.setHeader("Cache-Control", "no-store");
    res.json(await summaryFor(parseInt(req.params.projectId), key));
  } catch (err) {
    console.error("[board summary]", err);
    res.status(500).json({ error: "Could not build the summary" });
  }
});

export default router;
