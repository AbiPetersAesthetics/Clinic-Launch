// Gift vouchers (owner, 23 Dec 2026): moved in from the "Gift Voucher Tracker" sheet. One row per
// voucher, keyed by its APSC code. Balance is Value minus Used and Expires is Date sold plus 12
// months, both worked out here, never stored. Buyer details live in this table only.
//
// How rows arrive, all through board snapshots (the same route the runs already use):
// - "gift-vouchers-import": the one-off copy of the old sheet. Imported once per snapshot id, so a
//   voucher deleted later never comes back (the startup seed once reinserted deleted rows).
// - "gift-voucher-sales": new sales a run found (the website's GHL alert to accounts@, or the ANS
//   voucher shop email to abi@ with the card message from Stripe). Each sale is matched against the
//   page first (its ref, or the same buyer email, value and date) and added once, as To prepare,
//   with the next APSC code. Test buyers are ignored.
// - "gift-voucher-updates": changes the voucher chat makes after David's say-so, by code: status
//   (Sent after sending), used (when redeemed), a line added to the notes, or the ANS tick once
//   David confirms it is set up there.
// After a snapshot is taken in, its buyer details are stripped from the snapshot row, so they stay
// on this page alone. A "gift-vouchers-check" snapshot keeps the row count and totals (no names).
import { db } from "@workspace/db";
import { sql } from "drizzle-orm";
import { ensureAgentTables, rowsOf } from "./agent-tables";

export const STATUSES = ["To prepare", "Sent", "Ready to collect", "Collected", "Part used", "Used", "Expired", "Refunded"] as const;
export const DELIVERIES = ["Email", "Collect Winchester", "Collect Bedhampton"] as const;
const CLOSED = new Set(["Used", "Expired", "Refunded"]);
const NOT_OWED = new Set(["Expired", "Refunded"]);
const TEST = /test|giftsettest|giftsete2e/i;

const DDL = [
  `CREATE TABLE IF NOT EXISTS gift_vouchers (
    id SERIAL PRIMARY KEY, project_id INTEGER NOT NULL DEFAULT 1, code TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'To prepare',
    value NUMERIC(10,2) NOT NULL DEFAULT 0, used NUMERIC(10,2) NOT NULL DEFAULT 0, name_on TEXT, buyer TEXT, phone TEXT, email TEXT,
    delivery TEXT, date_sold DATE, notes TEXT, set_up_in_ans BOOLEAN NOT NULL DEFAULT FALSE, source_ref TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), UNIQUE (project_id, code))`,
  `CREATE TABLE IF NOT EXISTS gift_voucher_intake (snapshot_id INTEGER PRIMARY KEY, key TEXT NOT NULL, added INTEGER NOT NULL DEFAULT 0, taken_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`,
];
let ready: Promise<void> | null = null;
export const ensureVouchers = () => (ready ??= (async () => {
  try { for (const d of DDL) await db.execute(sql.raw(d)); }
  catch (e: any) { if ((e?.cause?.code ?? e?.code) !== "23505") { ready = null; throw e; } }
})());

export interface Voucher {
  id: number; code: string; status: string; value: number; used: number; balance: number; nameOn: string | null; buyer: string | null;
  phone: string | null; email: string | null; delivery: string | null; dateSold: string | null; expires: string | null; notes: string | null;
  setUpInAns: boolean; closed: boolean; expiresInDays: number | null; updatedAt: string;
}

const londonToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const ymd = (v: unknown) => (v == null ? null : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));
const isDate = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + "T12:00:00Z"));
const days = (a: string, b: string) => Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 86400000);
const money = (v: unknown) => { const n = typeof v === "number" ? v : parseFloat(String(v ?? "").replace(/[£,\s]/g, "")); return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0; };
const txt = (v: unknown, max = 2000) => { const s = typeof v === "string" ? v.trim().slice(0, max) : v == null ? "" : String(v).trim().slice(0, max); return s || null; };
// Date sold plus 12 months, as the sheet's EDATE did (29 Feb rolls back to 28 Feb).
export function plus12(d: string): string {
  const [y, m, day] = d.split("-").map(Number);
  const last = new Date(Date.UTC(y + 1, m, 0)).getUTCDate();
  return `${y + 1}-${String(m).padStart(2, "0")}-${String(Math.min(day, last)).padStart(2, "0")}`;
}

function shape(r: any, today: string): Voucher {
  const value = money(r.value), used = money(r.used), dateSold = ymd(r.date_sold);
  const expires = dateSold ? plus12(dateSold) : null;
  return {
    id: r.id, code: r.code, status: r.status, value, used, balance: Math.round((value - used) * 100) / 100, nameOn: r.name_on, buyer: r.buyer,
    phone: r.phone, email: r.email, delivery: r.delivery, dateSold, expires, notes: r.notes, setUpInAns: !!r.set_up_in_ans,
    closed: CLOSED.has(r.status), expiresInDays: expires ? days(today, expires) : null, updatedAt: new Date(r.updated_at).toISOString(),
  };
}

export async function voucherList(projectId: number): Promise<Voucher[]> {
  await ensureVouchers();
  const today = londonToday();
  const rows = rowsOf<any>(await db.execute(sql`SELECT * FROM gift_vouchers WHERE project_id = ${projectId} ORDER BY code`));
  return rows.map((r) => shape(r, today));
}

export function voucherSummary(list: Voucher[]) {
  const nums = list.map((v) => parseInt(v.code.replace(/^APSC-/, ""), 10)).filter(Number.isFinite);
  const next = (nums.length ? Math.max(...nums) : 0) + 1;
  return {
    sold: list.length,
    totalSold: Math.round(list.reduce((s, v) => s + v.value, 0) * 100) / 100,
    stillOwed: Math.round(list.filter((v) => !NOT_OWED.has(v.status)).reduce((s, v) => s + v.balance, 0) * 100) / 100,
    toPrepare: list.filter((v) => v.status === "To prepare").length,
    notInAns: list.filter((v) => !v.setUpInAns && !NOT_OWED.has(v.status)).length,
    nextCode: `APSC-${String(next).padStart(4, "0")}`,
  };
}

async function nextCode(projectId: number) {
  const r = rowsOf<{ n: number | null }>(await db.execute(sql`SELECT MAX(NULLIF(regexp_replace(code, '\\D', '', 'g'), '')::int) AS n FROM gift_vouchers WHERE project_id = ${projectId}`));
  return `APSC-${String((r[0]?.n ?? 0) + 1).padStart(4, "0")}`;
}

function clean(b: any) {
  const status = STATUSES.includes(b?.status) ? b.status : undefined;
  const delivery = b?.delivery == null || b.delivery === "" ? undefined : DELIVERIES.includes(b.delivery) ? b.delivery : undefined;
  return { status, delivery, value: b?.value === undefined ? undefined : money(b.value), used: b?.used === undefined ? undefined : money(b.used),
    nameOn: b?.nameOn === undefined ? undefined : txt(b.nameOn, 120), buyer: b?.buyer === undefined ? undefined : txt(b.buyer, 120),
    phone: b?.phone === undefined ? undefined : txt(b.phone, 40), email: b?.email === undefined ? undefined : txt(b.email, 200),
    dateSold: b?.dateSold === undefined ? undefined : isDate(b.dateSold) ? b.dateSold : null, notes: b?.notes === undefined ? undefined : txt(b.notes, 4000),
    setUpInAns: typeof b?.setUpInAns === "boolean" ? b.setUpInAns : undefined };
}

// A new voucher always takes the next code: one code per voucher, never reused.
export async function addVoucher(projectId: number, b: any, sourceRef: string | null = null): Promise<string> {
  await ensureVouchers();
  const c = clean(b);
  if (!(c.value && c.value > 0)) throw new Error("A voucher needs a value");
  for (let tries = 0; tries < 3; tries++) {
    const code = await nextCode(projectId);
    try {
      await db.execute(sql`INSERT INTO gift_vouchers (project_id, code, status, value, used, name_on, buyer, phone, email, delivery, date_sold, notes, set_up_in_ans, source_ref)
        VALUES (${projectId}, ${code}, ${c.status ?? "To prepare"}, ${c.value}, ${c.used ?? 0}, ${c.nameOn ?? null}, ${c.buyer ?? null}, ${c.phone ?? null}, ${c.email ?? null},
        ${c.delivery ?? null}, ${c.dateSold ?? londonToday()}, ${c.notes ?? null}, FALSE, ${sourceRef})`);
      return code;
    } catch (e: any) { if ((e?.cause?.code ?? e?.code) !== "23505") throw e; }
  }
  throw new Error("Could not take the next voucher code; try again");
}

export async function editVoucher(projectId: number, code: string, b: any) {
  await ensureVouchers();
  const c = clean(b);
  if (b?.status !== undefined && !c.status) throw new Error("Unknown status");
  if (b?.delivery && !c.delivery) throw new Error("Unknown delivery");
  const set = (v: unknown) => v !== undefined;
  const r = rowsOf<any>(await db.execute(sql`UPDATE gift_vouchers SET
    status = ${set(c.status) ? c.status! : sql`status`}, value = ${set(c.value) ? c.value! : sql`value`}, used = ${set(c.used) ? c.used! : sql`used`},
    name_on = ${set(c.nameOn) ? c.nameOn : sql`name_on`}, buyer = ${set(c.buyer) ? c.buyer : sql`buyer`}, phone = ${set(c.phone) ? c.phone : sql`phone`},
    email = ${set(c.email) ? c.email : sql`email`}, delivery = ${b?.delivery === "" ? null : set(c.delivery) ? c.delivery! : sql`delivery`},
    date_sold = ${set(c.dateSold) ? c.dateSold : sql`date_sold`}, notes = ${set(c.notes) ? c.notes : sql`notes`},
    set_up_in_ans = ${set(c.setUpInAns) ? c.setUpInAns! : sql`set_up_in_ans`}, updated_at = NOW()
    WHERE project_id = ${projectId} AND code = ${code} RETURNING id`));
  if (!r.length) throw new Error(`${code} is not on the page`);
}

async function latestSnap(projectId: number, key: string) {
  try {
    const r = rowsOf<{ id: number; data: any }>(await db.execute(sql`SELECT id, data FROM board_snapshots WHERE project_id = ${projectId} AND key = ${key} ORDER BY created_at DESC, id DESC LIMIT 1`));
    return r[0] ?? null;
  } catch (e: any) { if ((e?.cause?.code ?? e?.code) === "42P01") return null; throw e; } // no snapshots table yet
}
async function taken(id: number) { return rowsOf(await db.execute(sql`SELECT 1 FROM gift_voucher_intake WHERE snapshot_id = ${id}`)).length > 0; }
async function markTaken(projectId: number, snap: { id: number }, key: string, added: number) {
  await db.execute(sql`INSERT INTO gift_voucher_intake (snapshot_id, key, added) VALUES (${snap.id}, ${key}, ${added}) ON CONFLICT DO NOTHING`);
  // Buyer details stay on the page alone: the snapshot keeps only what was done with it.
  await db.execute(sql`UPDATE board_snapshots SET data = ${JSON.stringify({ takenIntoGiftVouchers: true, added, at: new Date().toISOString() })}::jsonb WHERE id = ${snap.id} AND project_id = ${projectId}`);
}

// Takes in the import and any new sales. Cheap when there is nothing new: two small reads.
export async function syncGiftVouchers(projectId = 1): Promise<{ imported: number; sales: number; updated: number }> {
  await ensureAgentTables();
  await ensureVouchers();
  let imported = 0, sales = 0;
  const imp = await latestSnap(projectId, "gift-vouchers-import");
  if (imp && Array.isArray(imp.data?.vouchers) && !(await taken(imp.id))) {
    for (const v of imp.data.vouchers) {
      const code = txt(v.code, 20);
      if (!code || !/^APSC-\d{4,}$/.test(code)) continue;
      const c = clean(v);
      const r = rowsOf(await db.execute(sql`INSERT INTO gift_vouchers (project_id, code, status, value, used, name_on, buyer, phone, email, delivery, date_sold, notes, set_up_in_ans, source_ref)
        VALUES (${projectId}, ${code}, ${c.status ?? "To prepare"}, ${c.value ?? 0}, ${c.used ?? 0}, ${c.nameOn ?? null}, ${c.buyer ?? null}, ${c.phone ?? null}, ${c.email ?? null},
        ${c.delivery ?? null}, ${c.dateSold ?? null}, ${c.notes ?? null}, ${c.setUpInAns ?? false}, ${txt(v.ref, 200)})
        ON CONFLICT (project_id, code) DO NOTHING RETURNING id`));
      imported += r.length;
    }
    await markTaken(projectId, imp, "gift-vouchers-import", imported);
  }
  const sal = await latestSnap(projectId, "gift-voucher-sales");
  if (sal && Array.isArray(sal.data?.sales) && !(await taken(sal.id))) {
    for (const s of sal.data.sales) {
      const email = txt(s.email, 200), ref = txt(s.ref, 200), value = money(s.value), date = isDate(s.dateSold) ? s.dateSold : londonToday();
      if (!value || TEST.test(email ?? "") || TEST.test(String(s.buyer ?? ""))) continue;
      const dupe = rowsOf(await db.execute(sql`SELECT 1 FROM gift_vouchers WHERE project_id = ${projectId} AND (
        (${ref}::text IS NOT NULL AND (source_ref = ${ref} OR notes ILIKE ${"%" + (ref ?? "") + "%"}))
        OR (${email}::text IS NOT NULL AND lower(email) = lower(${email}) AND value = ${value} AND date_sold = ${date}))`));
      if (dupe.length) continue;
      await addVoucher(projectId, { ...s, value, dateSold: date, status: "To prepare" }, ref);
      sales++;
    }
    await markTaken(projectId, sal, "gift-voucher-sales", sales);
  }
  let updated = 0;
  const upd = await latestSnap(projectId, "gift-voucher-updates");
  if (upd && Array.isArray(upd.data?.updates) && !(await taken(upd.id))) {
    for (const u of upd.data.updates) {
      const code = txt(u.code, 20);
      if (!code) continue;
      const cur = rowsOf<any>(await db.execute(sql`SELECT notes FROM gift_vouchers WHERE project_id = ${projectId} AND code = ${code}`))[0];
      if (!cur) continue;
      const body: any = {};
      if (STATUSES.includes(u.status)) body.status = u.status;
      if (u.used !== undefined) body.used = u.used;
      if (typeof u.setUpInAns === "boolean") body.setUpInAns = u.setUpInAns;
      const line = txt(u.addNote, 1000);
      if (line) body.notes = cur.notes ? `${cur.notes} ${line}` : line;
      if (Object.keys(body).length) { await editVoucher(projectId, code, body); updated++; }
    }
    await markTaken(projectId, upd, "gift-voucher-updates", updated);
  }
  if (imported || sales || updated) {
    const sum = voucherSummary(await voucherList(projectId));
    await db.execute(sql`INSERT INTO board_snapshots (project_id, key, data) VALUES (${projectId}, 'gift-vouchers-check', ${JSON.stringify({ ...sum, imported, sales, updated, at: new Date().toISOString() })}::jsonb)`);
  }
  return { imported, sales, updated };
}

// Today: a new sale to prepare, a voucher not yet set up in ANS (it cannot be redeemed until it
// is), and one expiring in the next 30 days with money left on it.
export async function voucherFlags(projectId: number) {
  const list = await voucherList(projectId);
  const out: any[] = [];
  const clinic = (v: Voucher) => (v.delivery === "Collect Winchester" ? "Winchester" : v.delivery === "Collect Bedhampton" ? "Bedhampton" : null);
  const gbp = (n: number) => `£${n % 1 ? n.toFixed(2) : n}`;
  const how = (d: string | null) => (d === "Email" ? ", by email" : d === "Collect Winchester" ? ", to collect at Winchester" : d === "Collect Bedhampton" ? ", to collect at Bedhampton" : "");
  const day = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/London" });
  for (const v of list) {
    const base = { kind: "vouchers", ref: v.code, who: v.nameOn ? `${v.code}, ${v.nameOn}` : v.code, clinic: clinic(v), forWhom: "David", urgent: false, since: v.dateSold, run: "Gift vouchers", next: "", plan: null, notesOpen: 0, lastNote: null };
    if (v.status === "To prepare") out.push({ ...base, key: `voucher:${v.code}:prepare`, type: "voucher-prepare", typeLabel: "New voucher sale",
      text: `New sale: ${gbp(v.value)} voucher${v.nameOn ? ` for ${v.nameOn}` : ""}${how(v.delivery)}. Make the voucher and show David the email and PDF before anything is sent.` });
    if (!v.setUpInAns && !NOT_OWED.has(v.status)) out.push({ ...base, key: `voucher:${v.code}:ans`, type: "voucher-ans", typeLabel: "Set up in ANS",
      text: `Set up ${v.code} in ANS as a voucher discount of ${gbp(v.value)}, or it cannot be redeemed.` });
    if (!v.closed && v.balance > 0 && v.expiresInDays != null && v.expiresInDays >= 0 && v.expiresInDays <= 30) out.push({ ...base, key: `voucher:${v.code}:expiring`, type: "voucher-expiring", typeLabel: "Voucher expiring",
      text: `${v.code} expires ${v.expiresInDays === 0 ? "today" : `in ${v.expiresInDays} ${v.expiresInDays === 1 ? "day" : "days"}`} (${day(v.expires!)}) with ${gbp(v.balance)} left.` });
  }
  return out;
}
