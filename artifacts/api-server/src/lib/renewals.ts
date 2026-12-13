// Compliance, now that Winchester trades (ALFRED-PLAN.md section 2, Clinic): only dated items that
// can lapse. Insurance, registrations and contracts, training, policy reviews and the filming consent
// form, each with the date it renews. A date ALFRED does not know is never guessed: it is asked for
// on one answer card per kind, and the answer is applied to this register the moment David sends it.
// The planning-era CQC tracker (compliance_items) is untouched and kept in Archive.
import { db } from "@workspace/db";
import { sql } from "drizzle-orm";
import { ensureAgentTables, rowsOf } from "./agent-tables";

export const RENEWALS_DDL = `CREATE TABLE IF NOT EXISTS renewals (
  id SERIAL PRIMARY KEY, project_id INTEGER NOT NULL DEFAULT 1, key TEXT NOT NULL, kind TEXT NOT NULL,
  title TEXT NOT NULL, who TEXT, clinic TEXT, cycle_months INTEGER, renews_on DATE, not_applicable BOOLEAN NOT NULL DEFAULT FALSE,
  note TEXT, sort_order INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (project_id, key))`;

let ready: Promise<void> | null = null;
export const ensureRenewals = () => (ready ??= (async () => {
  try { await db.execute(sql.raw(RENEWALS_DDL)); }
  catch (e: any) { if ((e?.cause?.code ?? e?.code) !== "23505") { ready = null; throw e; } }
})());

export const KINDS: { key: string; label: string; ask: string }[] = [
  { key: "insurance", label: "Insurance", ask: "Insurance: when does each policy renew?" },
  { key: "registration", label: "Registrations and contracts", ask: "Registrations and contracts: when does each renew?" },
  { key: "training", label: "Training", ask: "Training: when does each certificate run out?" },
  { key: "policy", label: "Policies and assessments", ask: "Policies: when is each due for review?" },
  { key: "consent", label: "Consent for filming", ask: "Filming consent: when is the form due for review?" },
];

export interface RenewalItem {
  id: number; key: string; kind: string; title: string; who: string | null; clinic: string | null; cycleMonths: number | null;
  renewsOn: string | null; notApplicable: boolean; note: string | null; updatedAt: string;
  status: "lapsed" | "due" | "current" | "unknown" | "not-applicable"; days: number | null;
}

const londonToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const ymd = (v: unknown) => (v == null ? null : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));
const isDate = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + "T12:00:00Z"));
export const DUE_WITHIN_DAYS = 30;

export async function renewalsList(projectId: number): Promise<RenewalItem[]> {
  await ensureRenewals();
  const today = londonToday();
  const rows = rowsOf<any>(await db.execute(sql`SELECT * FROM renewals WHERE project_id = ${projectId} ORDER BY sort_order, id`));
  return rows.map((r) => {
    const renewsOn = ymd(r.renews_on);
    const days = renewsOn ? Math.round((Date.parse(renewsOn + "T12:00:00Z") - Date.parse(today + "T12:00:00Z")) / 86400000) : null;
    const status: RenewalItem["status"] = r.not_applicable ? "not-applicable" : days == null ? "unknown" : days < 0 ? "lapsed" : days <= DUE_WITHIN_DAYS ? "due" : "current";
    return { id: r.id, key: r.key, kind: r.kind, title: r.title, who: r.who, clinic: r.clinic, cycleMonths: r.cycle_months == null ? null : Number(r.cycle_months), renewsOn, notApplicable: !!r.not_applicable, note: r.note, updatedAt: new Date(r.updated_at).toISOString(), status, days };
  });
}

// One answer card per kind for the dates not known yet. A card already open for that kind is left
// alone (its fields are the dates unknown when it was raised); once it is answered, any date still
// unknown is asked for again on a fresh card.
export async function raiseRenewalCards(projectId: number): Promise<number> {
  await ensureAgentTables();
  const items = await renewalsList(projectId);
  const open = rowsOf<{ id: number; kind: string }>(await db.execute(sql`SELECT id, kind FROM proposals WHERE project_id = ${projectId} AND agent = 'Compliance' AND status IN ('proposed', 'snoozed', 'answered', 'asked') ORDER BY id`));
  // Undo can reopen a card after its follow-up was raised: keep the older one and withdraw the newer.
  const has = new Set<string>();
  for (const o of open) {
    if (has.has(o.kind)) await db.execute(sql`UPDATE proposals SET status = 'withdrawn', result = ${"Withdrawn: the earlier card for these dates is open again."}, updated_at = NOW() WHERE id = ${o.id}`);
    has.add(o.kind);
  }
  let raised = 0;
  for (const k of KINDS) {
    const unknown = items.filter((i) => i.kind === k.key && i.status === "unknown");
    if (!unknown.length || has.has(`renewal-${k.key}`)) continue;
    const fields = unknown.map((i) => ({ key: i.key, label: `${i.title}${i.who ? ` (${i.who})` : ""}`, type: "date" }));
    const why = `${unknown.length === 1 ? "This renewal date is" : `These ${unknown.length} renewal dates are`} not known, so nothing can warn you before ${unknown.length === 1 ? "it lapses" : "they lapse"}. Type each date from the certificate, policy or confirmation email. Leave blank any you need to look up: ALFRED asks again for those. If one does not apply, mark it on the Compliance page.`;
    await db.execute(sql`INSERT INTO proposals (project_id, area, kind, agent, title, why, on_approval, card_type, action_class, fields, apply, sources)
      VALUES (${projectId}, 'clinic', ${`renewal-${k.key}`}, 'Compliance', ${k.ask}, ${why}, ${"Each date you type goes on the Compliance page at once, with Undo, and from then on shows in Today's dates when it comes up."}, 'answer', 'record', ${JSON.stringify(fields)}::jsonb, ${JSON.stringify({ type: "renewal-dates", kind: k.key })}::jsonb, '[]'::jsonb)`);
    raised++;
  }
  if (raised) await db.execute(sql`INSERT INTO activity (project_id, agent, status, summary, started_at, finished_at) VALUES (${projectId}, 'Compliance', 'ok', ${`Asked for ${raised} ${raised === 1 ? "set" : "sets"} of renewal dates that are not known yet (one card per kind, in the Inbox).`}, NOW(), NOW())`);
  return raised;
}

// The answer card's applier: each valid date typed against an item's key is set on that item.
export async function applyRenewalDates(projectId: number, values: Record<string, unknown>) {
  await ensureRenewals();
  const before: { key: string; title: string; renewsOn: string | null }[] = [];
  const after: { key: string; renewsOn: string }[] = [];
  for (const [key, v] of Object.entries(values ?? {})) {
    if (!isDate(v)) continue;
    const r = rowsOf<any>(await db.execute(sql`SELECT title, renews_on FROM renewals WHERE project_id = ${projectId} AND key = ${key}`))[0];
    if (!r) continue;
    before.push({ key, title: r.title, renewsOn: ymd(r.renews_on) });
    await db.execute(sql`UPDATE renewals SET renews_on = ${v}, updated_at = NOW() WHERE project_id = ${projectId} AND key = ${key}`);
    after.push({ key, renewsOn: v });
  }
  const summary = after.length
    ? `Renewal dates set: ${after.map((a) => { const b = before.find((x) => x.key === a.key)!; return `${b.title} ${a.renewsOn} (was ${b.renewsOn ?? "not known"})`; }).join("; ")}.`
    : "No date in the answer could be read, so nothing changed.";
  return { summary, before, after };
}

export async function revertRenewalDates(projectId: number, before: { key: string; renewsOn: string | null }[]) {
  for (const b of before ?? []) await db.execute(sql`UPDATE renewals SET renews_on = ${b.renewsOn}, updated_at = NOW() WHERE project_id = ${projectId} AND key = ${b.key}`);
  return "Renewal dates put back as they were.";
}

// David's own edit from the Compliance page: a date, or "does not apply". Logged with before and after.
export async function editRenewal(projectId: number, id: number, body: { renewsOn?: unknown; notApplicable?: unknown; note?: unknown }) {
  await ensureRenewals();
  const r = rowsOf<any>(await db.execute(sql`SELECT * FROM renewals WHERE project_id = ${projectId} AND id = ${id}`))[0];
  if (!r) throw new Error("That item is not on the list");
  const renewsOn = body.renewsOn === null || body.renewsOn === "" ? null : body.renewsOn === undefined ? ymd(r.renews_on) : body.renewsOn;
  if (renewsOn != null && !isDate(renewsOn)) throw new Error("Give the date as day, month and year");
  const na = body.notApplicable === undefined ? !!r.not_applicable : !!body.notApplicable;
  const note = body.note === undefined ? r.note : String(body.note ?? "").trim().slice(0, 300) || null;
  if (note && /[\u2013\u2014]/.test(note)) throw new Error("No dashes, please");
  await db.execute(sql`UPDATE renewals SET renews_on = ${renewsOn}, not_applicable = ${na}, note = ${note}, updated_at = NOW() WHERE project_id = ${projectId} AND id = ${id}`);
  const was = r.not_applicable ? "does not apply" : ymd(r.renews_on) ?? "not known";
  const now = na ? "does not apply" : renewsOn ?? "not known";
  if (was !== now) await db.execute(sql`INSERT INTO activity (project_id, agent, status, summary, started_at, finished_at) VALUES (${projectId}, 'Compliance', 'ok', ${`${r.title}: ${was} to ${now} (typed on the Compliance page).`}, NOW(), NOW())`);
}

export async function addRenewal(projectId: number, body: { title?: unknown; kind?: unknown; who?: unknown; renewsOn?: unknown }) {
  await ensureRenewals();
  const title = String(body.title ?? "").trim().slice(0, 140);
  if (!title) throw new Error("Give the item a name");
  if (/[\u2013\u2014]/.test(title)) throw new Error("No dashes, please");
  const kind = KINDS.some((k) => k.key === body.kind) ? String(body.kind) : "registration";
  const renewsOn = isDate(body.renewsOn) ? body.renewsOn : null;
  const key = `own-${Date.now().toString(36)}`;
  await db.execute(sql`INSERT INTO renewals (project_id, key, kind, title, who, renews_on, sort_order) VALUES (${projectId}, ${key}, ${kind}, ${title}, ${String(body.who ?? "").trim().slice(0, 60) || null}, ${renewsOn}, 900)`);
  await db.execute(sql`INSERT INTO activity (project_id, agent, status, summary, started_at, finished_at) VALUES (${projectId}, 'Compliance', 'ok', ${`Added to Compliance: ${title}, ${renewsOn ?? "date not known"}.`}, NOW(), NOW())`);
}
