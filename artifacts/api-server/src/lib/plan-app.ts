import { collectionTimes } from "./opening-times";
// ALFRED talking to the treatment plan app directly (owner, 18 Dec 2026): Refresh pulls the plans
// and the Skincare list straight away instead of waiting for the hourly runs, and a skincare order's
// status (ordered, arrived, collected) can be changed from ALFRED.
// Needs PLAN_APP_KEY on Render: the same automation key the ANS connector uses. Without it,
// Refresh only reloads what ALFRED holds, and a status change is left as a note for the go-ahead
// responder, which applies it at its next hourly run.
// Patient names are cut to first name and initial before anything is stored here.
import { db } from "@workspace/db";
import { sql } from "drizzle-orm";
import { latestBoardRow } from "./board-data";
import { tidyWho } from "./work-rules";
import { addNote } from "./work";

const PLAN_BASE = "https://www.abipetersskinclinic.co.uk/treatment-plan";
export const planAppConnected = () => (process.env.PLAN_APP_KEY ?? "").length >= 32;

export async function planApi(method: string, path: string, body?: unknown): Promise<any> {
  if (!planAppConnected()) throw Object.assign(new Error("ALFRED is not connected to the plan app yet."), { status: 503 });
  const res = await fetch(PLAN_BASE + path, {
    method,
    headers: { "x-automation-key": process.env.PLAN_APP_KEY as string, accept: "application/json", ...(body !== undefined ? { "content-type": "application/json" } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data: any = null;
  try { data = JSON.parse(text); } catch { /* not JSON */ }
  if (!res.ok) throw Object.assign(new Error(`The plan app said ${res.status}${data?.error ? `: ${data.error}` : ""}`), { status: 502 });
  return data;
}

const day = (s: unknown) => (s ? String(s).slice(0, 10) : null);
const money = (s: unknown) => { const n = Number(String(s ?? "").replace(/[^0-9.]/g, "")); return Number.isFinite(n) ? n : 0; };

async function save(projectId: number, key: string, data: unknown) {
  await db.execute(sql`INSERT INTO board_snapshots (project_id, key, data) VALUES (${projectId}, ${key}, ${JSON.stringify(data)}::jsonb)`);
}

function planStatus(p: any): string {
  if (p.outcome) return String(p.outcome);
  if (p.status === "draft") return "draft";
  if (p.expiresAt && Date.parse(p.expiresAt) < Date.now()) return "expired";
  return "open";
}

// Pull the Skincare list and the plans, and store them as the lists ALFRED shows. For plans, what
// the run worked out (emails sent, replies, retail found) is kept and only the live fields change.
export async function refreshFromPlanApp(projectId = 1) {
  const [sk, pl] = await Promise.all([planApi("GET", "/api/skincare"), planApi("GET", "/api/automation/plans")]);
  const plans: any[] = Array.isArray(pl?.plans) ? pl.plans : [];
  const clinicOf = new Map(plans.map((p) => [String(p.id), p.clinic === "bedhampton" ? "Bedhampton" : "Winchester"]));
  const now = new Date().toISOString();

  const orders = (Array.isArray(sk?.orders) ? sk.orders : []).map((o: any) => ({
    ref: String(o.id), who: tidyWho(o.patientName), clinic: o.planId ? clinicOf.get(String(o.planId)) ?? null : null,
    items: o.items ?? null, saleValue: o.saleValue ?? null, stockCost: o.stockCost ?? null, ansInvoice: o.ansInvoice ?? null,
    paid: Boolean(o.paid), soldAt: day(o.soldAt), orderedAt: day(o.orderedAt), arrivedAt: day(o.arrivedAt), collectedAt: day(o.collectedAt),
    collectBy: o.collectBy ?? null, note: o.note ?? null, planRef: o.planId ?? null,
  }));
  await save(projectId, "items-orders", { source: "ALFRED refresh from the plan app", updatedIso: now, items: orders });

  const prev = await latestBoardRow(projectId, "items-plans");
  const known = new Map<string, any>((Array.isArray(prev?.items) ? prev.items : []).map((i: any) => [String(i.ref), i]));
  const items = plans.map((p) => {
    const old = known.get(String(p.id)) ?? {};
    const list: any[] = Array.isArray(p.items) ? p.items : [];
    return {
      ...old,
      ref: String(p.id), who: tidyWho(p.patient?.fullName ?? old.who), clinic: p.clinic === "bedhampton" ? "Bedhampton" : "Winchester",
      href: `https://www.abipetersskinclinic.co.uk/treatment-plan/plans/${p.id}`,
      issued: day(p.issuedAt), status: planStatus(p), views: p.viewCount ?? old.views ?? 0, lastViewed: p.lastViewedAt ? String(p.lastViewedAt).slice(0, 16) : old.lastViewed ?? null,
      items: list.length ? list.map((i) => i.titleSnapshot).join(", ") : old.items ?? null,
      value: list.length ? list.reduce((s, i) => s + money(i.priceSnapshot) * (i.quantity ?? 1), 0) : old.value ?? null,
      outcomeNote: p.outcomeNote ?? old.outcomeNote ?? null, outcomeValue: p.outcomeValue ?? old.outcomeValue ?? null,
    };
  });
  await save(projectId, "items-plans", { source: "ALFRED refresh from the plan app", updatedIso: now, items });
  return { orders: orders.length, plans: items.length, at: now };
}

const STEP: Record<string, { field: string; word: string }> = {
  paid: { field: "paid", word: "paid" },
  ordered: { field: "orderedAt", word: "ordered" },
  arrived: { field: "arrivedAt", word: "arrived" },
  collected: { field: "collectedAt", word: "collected" },
};

// Move a skincare order on one step. Straight into the plan app when ALFRED is connected; otherwise
// a note the go-ahead responder applies at its next run.
type StepResult = { saved: "now" | "next-run"; emailed?: string | null; emailProblem?: string | null };
export async function setOrderStep(projectId: number, ref: string, step: string, author: "Abi" | "David", who?: string): Promise<StepResult> {
  if (step === "ready") return readyForCollection(projectId, ref, author, who);
  if (step.startsWith("to:")) return setOrderStage(projectId, ref, step.slice(3), author, who);
  const s = STEP[step];
  if (!s) throw Object.assign(new Error("Unknown step."), { status: 400 });
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Europe/London" });
  if (planAppConnected()) {
    await planApi("PATCH", `/api/skincare/${encodeURIComponent(ref)}`, { [s.field]: s.field === "paid" ? true : today });
    await refreshFromPlanApp(projectId);
    return { saved: "now" as const };
  }
  await addNote(projectId, { kind: "orders", ref, label: `Skincare: ${who ?? ref}`, author, body: `Status from ALFRED: ${s.word} on ${today}. Set ${s.field} to ${s.field === "paid" ? "true" : today} on this Skincare row.` });
  return { saved: "next-run" as const };
}

// Change status (owner, 19 Dec 2026: "I want to be able to change status of a skincare order via my
// app on my phone"). Puts an order straight into any of the five stages, backwards as well as
// forwards, to put right a wrong tap. Dates already set are kept; a missing one becomes today; the
// stages after the chosen one are cleared. Never sends the ready email: that is the Ready button.
const STAGE_KEYS = ["pay", "order", "ordered", "ready", "collected"] as const;
export async function setOrderStage(projectId: number, ref: string, stage: string, author: "Abi" | "David", who?: string): Promise<StepResult> {
  const at = STAGE_KEYS.indexOf(stage as any);
  if (at < 0) throw Object.assign(new Error("Unknown status."), { status: 400 });
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Europe/London" });
  const row = await latestBoardRow(projectId, "items-orders");
  const o: any = (Array.isArray(row?.items) ? row.items : []).find((i: any) => String(i.ref) === ref) ?? {};
  const keep = (v: any) => (typeof v === "string" && v ? v : today);
  const patch: Record<string, unknown> = {
    orderedAt: at >= 2 ? keep(o.orderedAt) : null,
    arrivedAt: at >= 3 ? keep(o.arrivedAt) : null,
    collectedAt: at >= 4 ? keep(o.collectedAt) : null,
  };
  if (at === 0) patch.paid = false;
  if (at === 1) patch.paid = true;
  if (planAppConnected()) {
    await planApi("PATCH", `/api/skincare/${encodeURIComponent(ref)}`, patch);
    await refreshFromPlanApp(projectId);
    return { saved: "now" as const };
  }
  const said = Object.entries(patch).map(([k, v]) => `${k} ${v === null ? "empty" : String(v)}`).join(", ");
  await addNote(projectId, { kind: "orders", ref, label: `Skincare: ${who ?? ref}`, author, body: `Status from ALFRED: change to ${stage} on ${today}. Set ${said} on this Skincare row.` });
  return { saved: "next-run" as const };
}

// Ready for collection (owner, 18 Dec 2026): one tap per order once its products are put aside.
// Marks it arrived, then sends the plan app's "your skincare is ready" email once, with collection
// times for the next three weeks read live from the diary. The plan app refuses a second send.
export async function readyForCollection(projectId: number, ref: string, author: "Abi" | "David", who?: string): Promise<StepResult> {
  if (!planAppConnected()) {
    const r = await setOrderStep(projectId, ref, "arrived", author, who);
    return { ...r, emailed: null, emailProblem: "ALFRED is not connected to the plan app, so the ready email was not sent. Send it from the plan app." };
  }
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Europe/London" });
  await planApi("PATCH", `/api/skincare/${encodeURIComponent(ref)}`, { arrivedAt: today });
  let emailed: string | null = null, emailProblem: string | null = null;
  try {
    const info: any = await planApi("GET", `/api/skincare/${encodeURIComponent(ref)}/ready-email`);
    if (info?.sent) emailProblem = "The ready email had already gone for this order.";
    else if (!info?.to) emailProblem = "No email address for this patient, so nobody was emailed. Ring them.";
    else {
      const clinic = info.clinic === "bedhampton" ? "bedhampton" : "winchester";
      let openTimes: string[] = [];
      try { openTimes = await collectionTimes(clinic); } catch { /* diary not reachable: send without times */ }
      await planApi("POST", `/api/skincare/${encodeURIComponent(ref)}/ready-email`, { to: info.to, clinic, openTimes });
      emailed = info.to;
      if (!openTimes.length) emailProblem = "Sent without collection times: ALFRED could not read the diary (ANS_MCP_URL).";
    }
  } catch (e: any) { emailProblem = `Marked ready, but the email did not send: ${e?.message ?? e}`; }
  await refreshFromPlanApp(projectId);
  return { saved: "now" as const, emailed, emailProblem };
}
