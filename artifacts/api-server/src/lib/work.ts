// Work lists and notes (owner, 17 Dec 2026): "we can see everything in one place and then if a plan
// does not go, we can put a note on it and it is addressed by AI on the next run."
//
// Items: every list (plans, skincare orders, ...) is a snapshot "items-<kind>" that a run pushes, the
// same way boards are pushed (scripts/push-board.mjs on the laptop, alfred_save_snapshot in the cloud).
// Notes: written here by David or Abi against an item (kind + ref). The runs cannot reach this server,
// so the bridge is two snapshots they already can read and write:
//   open-notes   rewritten by ALFRED whenever a note changes; a run reads it with alfred_latest_snapshot
//   note-replies a run saves { replies: [{ id, status: "done" | "open", reply, by }] }; ALFRED applies
//                every one it has not applied yet, on each read and every 15 minutes.
// A note is never sent to a patient by ALFRED: the run that picks it up follows its own rules.
import { db } from "@workspace/db";
import { sql } from "drizzle-orm";
import { rowsOf } from "./agent-tables";
import { latestBoardRow } from "./board-data";

export interface KindInfo { kind: string; label: string; run: string; slots: number[]; weekdays?: number[]; when: string; href: string }

// Which run answers notes on which list. Slots are London hours.
export const KINDS: Record<string, KindInfo> = {
  plans: { kind: "plans", label: "Treatment plans", run: "Treatment plans run", slots: [12.5, 18.5], weekdays: [2, 3, 4, 5, 6], when: "12:30 and 18:30, Tuesday to Saturday", href: "/patients/plans" },
  orders: { kind: "orders", label: "Skincare orders", run: "Go-ahead responder", slots: [9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19].map((h) => h + 5 / 60), weekdays: [2, 3, 4, 5, 6], when: "hourly 09:05 to 19:05, Tuesday to Saturday", href: "/clinic/orders" },
  consults: { kind: "consults", label: "Consultations with no plan", run: "Treatment plans run", slots: [12.5, 18.5], weekdays: [2, 3, 4, 5, 6], when: "12:30 and 18:30, Tuesday to Saturday", href: "/patients/plans" },
  general: { kind: "general", label: "General", run: "Morning brief", slots: [7 + 55 / 60], when: "daily 07:55", href: "/notes" },
};

const londonParts = (d: Date) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short", hour12: false }).formatToParts(d).map((x) => [x.type, x.value]));
  const wd = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday);
  return { wd, h: Number(p.hour) % 24 + Number(p.minute) / 60 };
};

// The next slot of a run, as words: "today 18:30", "Tue 22 Dec 12:30".
export function nextRun(k: KindInfo, now = new Date()): string {
  for (let add = 0; add < 9; add++) {
    const day = new Date(now.getTime() + add * 86400000);
    const { wd, h } = londonParts(day);
    if (k.weekdays && !k.weekdays.includes(wd)) continue;
    const slot = k.slots.find((s) => add > 0 || s > londonParts(now).h + 0.02);
    if (slot === undefined) continue;
    const hh = String(Math.floor(slot)).padStart(2, "0"), mm = String(Math.round((slot % 1) * 60)).padStart(2, "0");
    const label = add === 0 ? "today" : add === 1 ? "tomorrow" : day.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Europe/London" });
    void h;
    return `${label} ${hh}:${mm}`;
  }
  return k.when;
}

let ready: Promise<void> | null = null;
export function ensureWork(): Promise<void> {
  ready ??= (async () => {
    for (const ddl of [
      `CREATE TABLE IF NOT EXISTS item_notes (
        id SERIAL PRIMARY KEY, project_id INTEGER NOT NULL DEFAULT 1, kind TEXT NOT NULL, ref TEXT NOT NULL,
        label TEXT, body TEXT NOT NULL, author TEXT NOT NULL DEFAULT 'David', status TEXT NOT NULL DEFAULT 'open',
        reply TEXT, replied_by TEXT, replied_at TIMESTAMPTZ, closed_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`,
      `CREATE TABLE IF NOT EXISTS alfred_kv (key TEXT PRIMARY KEY, value JSONB, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`,
    ]) {
      try { await db.execute(sql.raw(ddl)); }
      catch (err: any) { if ((err?.cause?.code ?? err?.code) !== "23505") { ready = null; throw err; } }
    }
  })();
  return ready;
}

export interface NoteRow { id: number; kind: string; ref: string; label: string | null; body: string; author: string; status: string; reply: string | null; replied_by: string | null; replied_at: string | null; closed_at: string | null; created_at: string; updated_at: string }

const DASH = /[\u2013\u2014]/;
const clean = (s: unknown, max = 2000) => String(s ?? "").replace(/[\u2013\u2014]/g, ",").trim().slice(0, max);

// Rewrite open-notes so the runs see every note still waiting for them.
export async function refreshOpenNotes(projectId = 1) {
  const open = rowsOf<NoteRow>(await db.execute(sql`SELECT * FROM item_notes WHERE project_id = ${projectId} AND status = 'open' ORDER BY created_at ASC`));
  const data = {
    updatedIso: new Date().toISOString(),
    howToReply: "Save a snapshot named note-replies: { replies: [{ id, status: \"done\" or \"open\", reply: \"what you did, one or two plain sentences\", by: \"<run name>\" }] }. Use status open when you need more from David, and say what in the reply.",
    notes: open.map((n) => ({ id: n.id, kind: n.kind, ref: n.ref, label: n.label, note: n.body, by: n.author, at: new Date(n.created_at).toISOString(), forRun: KINDS[n.kind]?.run ?? KINDS.general.run, earlierReply: n.reply })),
  };
  await db.execute(sql`INSERT INTO board_snapshots (project_id, key, data) VALUES (${projectId}, 'open-notes', ${JSON.stringify(data)}::jsonb)`);
  return data;
}

// Apply every note-replies snapshot saved since the last one applied.
export async function ingestReplies(projectId = 1) {
  await ensureWork();
  const kv = rowsOf<{ value: any }>(await db.execute(sql`SELECT value FROM alfred_kv WHERE key = 'note-replies-applied'`))[0];
  const last = Number(kv?.value?.id ?? 0);
  const snaps = rowsOf<{ id: number; data: any }>(await db.execute(sql`SELECT id, data FROM board_snapshots WHERE project_id = ${projectId} AND key = 'note-replies' AND id > ${last} ORDER BY id ASC`));
  if (!snaps.length) return 0;
  let applied = 0;
  for (const s of snaps) {
    for (const r of Array.isArray(s.data?.replies) ? s.data.replies : []) {
      const id = Number(r?.id); if (!id) continue;
      const status = r?.status === "open" ? "open" : "done";
      const reply = clean(r?.reply, 1500) || (status === "done" ? "Done." : "");
      await db.execute(sql`UPDATE item_notes SET reply = ${reply}, replied_by = ${clean(r?.by, 80) || "A run"}, replied_at = NOW(), status = ${status}, closed_at = ${status === "done" ? sql`NOW()` : null}, updated_at = NOW() WHERE project_id = ${projectId} AND id = ${id}`);
      applied++;
    }
  }
  await db.execute(sql`INSERT INTO alfred_kv (key, value, updated_at) VALUES ('note-replies-applied', ${JSON.stringify({ id: snaps[snaps.length - 1].id })}::jsonb, NOW()) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`);
  if (applied) await refreshOpenNotes(projectId);
  return applied;
}

export async function listNotes(projectId: number, f: { kind?: string; ref?: string; status?: string } = {}) {
  await ensureWork();
  await ingestReplies(projectId).catch(() => 0);
  const rows = rowsOf<NoteRow>(await db.execute(sql`SELECT * FROM item_notes WHERE project_id = ${projectId}
    AND (${f.kind ?? null}::text IS NULL OR kind = ${f.kind ?? null})
    AND (${f.ref ?? null}::text IS NULL OR ref = ${f.ref ?? null})
    AND (${f.status ?? null}::text IS NULL OR status = ${f.status ?? null})
    ORDER BY created_at DESC LIMIT 300`));
  return rows.map((n) => ({ ...n, run: KINDS[n.kind]?.run ?? KINDS.general.run, next: n.status === "open" ? nextRun(KINDS[n.kind] ?? KINDS.general) : null }));
}

export async function addNote(projectId: number, body: any) {
  await ensureWork();
  const kind = KINDS[String(body?.kind)] ? String(body.kind) : "general";
  const ref = clean(body?.ref, 200) || "general";
  const text = clean(body?.body);
  if (!text) throw Object.assign(new Error("Write the note first."), { status: 400 });
  if (DASH.test(String(body?.body))) void 0; // dashes are swapped for commas by clean()
  const author = body?.author === "Abi" ? "Abi" : "David";
  const r = rowsOf<NoteRow>(await db.execute(sql`INSERT INTO item_notes (project_id, kind, ref, label, body, author) VALUES (${projectId}, ${kind}, ${ref}, ${clean(body?.label, 200) || null}, ${text}, ${author}) RETURNING *`))[0];
  await refreshOpenNotes(projectId);
  return { ...r, run: KINDS[kind].run, next: nextRun(KINDS[kind]) };
}

export async function setNote(projectId: number, id: number, action: string) {
  await ensureWork();
  if (action === "close") await db.execute(sql`UPDATE item_notes SET status = 'closed', closed_at = NOW(), updated_at = NOW() WHERE project_id = ${projectId} AND id = ${id}`);
  else if (action === "reopen") await db.execute(sql`UPDATE item_notes SET status = 'open', closed_at = NULL, updated_at = NOW() WHERE project_id = ${projectId} AND id = ${id}`);
  else if (action === "delete") await db.execute(sql`DELETE FROM item_notes WHERE project_id = ${projectId} AND id = ${id} AND reply IS NULL`);
  else throw Object.assign(new Error("Unknown action."), { status: 400 });
  await refreshOpenNotes(projectId);
}

// Counts for Today: notes waiting for a run, and replies in the last 3 days.
export async function notesSummary(projectId: number) {
  await ensureWork();
  await ingestReplies(projectId).catch(() => 0);
  const waiting = rowsOf<NoteRow>(await db.execute(sql`SELECT * FROM item_notes WHERE project_id = ${projectId} AND status = 'open' ORDER BY created_at ASC`));
  const replies = rowsOf<NoteRow>(await db.execute(sql`SELECT * FROM item_notes WHERE project_id = ${projectId} AND replied_at > NOW() - INTERVAL '3 days' ORDER BY replied_at DESC LIMIT 10`));
  return { waiting: waiting.length, needYou: waiting.filter((n) => n.reply).length, replies: replies.map((n) => ({ ...n, href: KINDS[n.kind]?.href ?? "/notes" })) };
}

// Lists
const d = (s: any) => (s ? String(s).slice(0, 10) : null);
const days = (from: string | null, now = Date.now()) => (from ? Math.floor((now - Date.parse(from + "T12:00:00Z")) / 86400000) : null);

export async function workList(projectId: number, kind: string) {
  await ensureWork();
  const info = KINDS[kind];
  if (!info) throw Object.assign(new Error("Unknown list."), { status: 404 });
  const snap = await latestBoardRow(projectId, `items-${kind}`);
  let items: any[] = Array.isArray(snap?.items) ? snap.items : [];
  // Until a run pushes items-plans, the open plans come from the clinic refresh's plans snapshot.
  if (kind === "plans" && !items.length) {
    const p = await latestBoardRow(projectId, "plans");
    items = (p?.chase ?? []).map((c: any) => ({ ref: String(c.id).replace(/^plan-/, ""), who: c.who, clinic: c.clinic, issued: c.date, value: c.value, status: "open", views: c.views, touches: c.touches, replied: c.replied, lastFrom: c.lastFrom, href: c.href }));
  }
  const notes = rowsOf<NoteRow>(await db.execute(sql`SELECT * FROM item_notes WHERE project_id = ${projectId} AND kind = ${kind} ORDER BY created_at ASC`));
  const byRef = new Map<string, NoteRow[]>();
  for (const n of notes) byRef.set(n.ref, [...(byRef.get(n.ref) ?? []), n]);
  const out = items.map((i) => {
    const ns = byRef.get(String(i.ref)) ?? [];
    return { ...i, ...flags(kind, i), notes: ns.length, notesOpen: ns.filter((n) => n.status === "open").length, lastNote: ns.length ? ns[ns.length - 1] : null };
  });
  return { kind, label: info.label, run: info.run, when: info.when, next: nextRun(info), updatedIso: snap?.updatedIso ?? snap?.pushedIso ?? null, source: snap?.source ?? null, items: out, notesWithoutItem: [...byRef.keys()].filter((r) => !items.some((i) => String(i.ref) === r)).length };
}

// What is wrong with an item, in words, worst first. Plain rules only.
function flags(kind: string, i: any): { stage: string; flag: string | null; tone: "act" | "watch" | "good" | "quiet" } {
  if (kind === "orders") {
    const arrived = d(i.arrivedAt), collected = d(i.collectedAt), ordered = d(i.orderedAt);
    if (collected) return { stage: "Collected", flag: null, tone: "quiet" };
    if (!i.paid) return { stage: "Not paid", flag: "Not paid yet: do not order until it is", tone: "act" };
    if (!ordered) return { stage: "Paid", flag: `Paid ${days(d(i.soldAt)) ?? "?"} days ago, not ordered`, tone: (days(d(i.soldAt)) ?? 0) >= 2 ? "act" : "watch" };
    if (/basket|not yet checked out|needs abi to sign/i.test(String(i.note ?? ""))) return { stage: arrived ? "Arrived" : "Ordered", flag: "The note says it may still be in the supplier basket", tone: "watch" };
    if (!arrived) return { stage: "Ordered", flag: (days(ordered) ?? 0) >= 5 ? `Ordered ${days(ordered)} days ago, not arrived` : null, tone: (days(ordered) ?? 0) >= 5 ? "watch" : "quiet" };
    const wait = days(arrived) ?? 0;
    return { stage: "Arrived", flag: wait >= 7 ? `Waiting ${wait} days to be collected` : null, tone: wait >= 14 ? "act" : wait >= 7 ? "watch" : "quiet" };
  }
  if (kind === "plans") {
    const st = String(i.status ?? "open");
    if (st === "converted") return { stage: "Went ahead", flag: null, tone: "good" };
    if (st === "partial") return { stage: "Went ahead in part", flag: null, tone: "good" };
    if (st === "declined") return { stage: "Said no", flag: null, tone: "quiet" };
    if (st === "expired") return { stage: "No answer, closed", flag: null, tone: "quiet" };
    if (st === "draft") return { stage: "Not issued", flag: "Written but not issued to the patient yet", tone: "watch" };
    const age = days(d(i.issued)) ?? 0;
    if (i.replied && i.lastFrom === "them") return { stage: "Open", flag: "They replied and nobody has answered", tone: "act" };
    if (!i.views) return { stage: "Open", flag: age >= 3 ? `Not opened after ${age} days` : null, tone: age >= 3 ? "watch" : "quiet" };
    return { stage: "Open", flag: age >= 25 ? `Day ${age} of 30: last follow-up` : null, tone: age >= 25 ? "watch" : "quiet" };
  }
  return { stage: String(i.status ?? ""), flag: null, tone: "quiet" };
}
