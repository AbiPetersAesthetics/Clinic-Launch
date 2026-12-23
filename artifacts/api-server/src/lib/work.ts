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
import { syncGiftVouchers, voucherFlags } from "./vouchers";
import { db } from "@workspace/db";
import { sql } from "drizzle-orm";
import { rowsOf } from "./agent-tables";
import { latestBoardRow } from "./board-data";

import { KINDS, nextRun, flags, clean, tidyWho, tidyFlags, FLAG_SOURCES, type KindInfo, type Flag } from "./work-rules";
export { KINDS, nextRun };
export type { KindInfo };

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


// Rewrite open-notes so the runs see every note still waiting for them.
export async function refreshOpenNotes(projectId = 1) {
  const open = rowsOf<NoteRow>(await db.execute(sql`SELECT * FROM item_notes WHERE project_id = ${projectId} AND status = 'open' ORDER BY created_at ASC`));
  // Settled (owner, 19 Dec 2026): a note a run has marked done used to drop out of this snapshot, so
  // the next hourly run forgot it and raised the same person again (a test contact was re-alerted
  // every hour after David had said it was a test). Done and closed notes from the last 30 days stay
  // here as standing answers the runs must respect.
  const settled = rowsOf<NoteRow>(await db.execute(sql`SELECT * FROM item_notes WHERE project_id = ${projectId} AND status IN ('done', 'closed') AND COALESCE(closed_at, updated_at) > NOW() - INTERVAL '30 days' ORDER BY COALESCE(closed_at, updated_at) DESC LIMIT 200`));
  const data = {
    updatedIso: new Date().toISOString(),
    howToReply: "Save a snapshot named note-replies: { replies: [{ id, status: \"done\" or \"open\", reply: \"what you did, one or two plain sentences\", by: \"<run name>\" }] }. Use status open when you need more from David, and say what in the reply.",
    notes: open.map((n) => ({ id: n.id, kind: n.kind, ref: n.ref, label: n.label, note: n.body, by: n.author, at: new Date(n.created_at).toISOString(), forRun: KINDS[n.kind]?.run ?? KINDS.general.run, earlierReply: n.reply })),
    settledRule: "Each settled entry is a final answer from David or Abi about that item (kind and ref). Do not raise a flag, an alert, an urgent email or any message about it again, and do not ask again, unless something genuinely new has arrived from that person after settledAt. Do not reply to settled entries.",
    settled: settled.map((n) => ({ kind: n.kind, ref: n.ref, label: n.label, note: n.body, by: n.author, reply: n.reply, settledAt: new Date(n.closed_at ?? n.updated_at).toISOString(), forRun: KINDS[n.kind]?.run ?? KINDS.general.run })),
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
  if (!snaps.length) {
    // An open-notes written before settled answers existed (19 Dec 2026) is rewritten once, here,
    // since every ALFRED page load calls this.
    if (!(await latestBoardRow(projectId, "open-notes"))?.settledRule) await refreshOpenNotes(projectId);
    return 0;
  }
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
  const flagsByRef = new Map<string, Flag[]>();
  for (const f of (await currentFlags(projectId)).flags) flagsByRef.set(f.ref, [...(flagsByRef.get(f.ref) ?? []), f]);
  const byRef = new Map<string, NoteRow[]>();
  for (const n of notes) byRef.set(n.ref, [...(byRef.get(n.ref) ?? []), n]);
  const out = items.map((i0) => {
    const ns = byRef.get(String(i0.ref)) ?? [];
    const i = kind === "orders" ? withPendingStatus(i0, ns) : i0;
    return { ...i, who: tidyWho(i.who), ...flags(kind, i), attention: flagsByRef.get(String(i.ref)) ?? [], notes: ns.length, notesOpen: ns.filter((n) => n.status === "open").length, lastNote: ns.length ? ns[ns.length - 1] : null };
  });
  return { kind, label: info.label, run: info.run, when: info.when, next: nextRun(info), updatedIso: snap?.updatedIso ?? snap?.pushedIso ?? null, source: snap?.source ?? null, items: out, notesWithoutItem: [...byRef.keys()].filter((r) => !items.some((i) => String(i.ref) === r)).length };
}

// Status changes waiting for a run (owner, 19 Dec 2026: "they need to move over the board straight
// away"). When ALFRED is not connected to the plan app, a status tap is saved as a "Status from
// ALFRED" note for the go-ahead responder to apply. Until it does, the order is shown as if the change
// had already been made, so the card moves at once. Applied oldest first; a closed note no longer
// counts, because by then the run has written the change to the plan app.
const PENDING = /\b(paid|soldAt|orderedAt|arrivedAt|collectedAt)(?: to)? (true|false|empty|\d{4}-\d{2}-\d{2})\b/g;
function withPendingStatus(item: any, notes: NoteRow[]) {
  let o = item;
  for (const n of notes) {
    if (n.status !== "open" || !/^Status from ALFRED/.test(String(n.body ?? ""))) continue;
    const patch: Record<string, unknown> = {};
    for (const m of String(n.body).matchAll(PENDING)) patch[m[1]] = m[2] === "empty" ? null : m[2] === "true" ? true : m[2] === "false" ? false : m[2];
    if (Object.keys(patch).length) o = { ...o, ...patch, pendingStatus: true };
  }
  return o;
}

// The latest flags from every run, with how old each push is.
export async function currentFlags(projectId: number) {
  const flags: Flag[] = [];
  const sources: { key: string; run: string; pushedIso: string | null; stale: boolean }[] = [];
  for (const src of FLAG_SOURCES) {
    const r = rowsOf<{ data: any; created_at: string }>(await db.execute(sql`SELECT data, created_at FROM board_snapshots WHERE project_id = ${projectId} AND key = ${src.key} ORDER BY id DESC LIMIT 1`))[0];
    const pushedIso = r ? new Date(r.created_at).toISOString() : null;
    sources.push({ key: src.key, run: src.run, pushedIso, stale: !pushedIso || Date.now() - Date.parse(pushedIso) > src.staleHours * 3600000 });
    if (r) flags.push(...tidyFlags(r.data, src));
  }
  return { flags, sources };
}

// The front page: what each person needs to do, the notes on it, and how fresh each list is.
export async function workDashboard(projectId: number) {
  await ensureWork();
  await ingestReplies(projectId).catch(() => 0);
  const { flags: runFlags, sources } = await currentFlags(projectId);
  // Gift vouchers (owner, 23 Dec 2026): new sales to prepare, vouchers not yet set up in ANS and
  // any expiring within 30 days with money left come from ALFRED's own Gift vouchers page.
  let voucherItems: any[] = [];
  try { await syncGiftVouchers(projectId); voucherItems = await voucherFlags(projectId); } catch (err) { console.error("[gift vouchers today]", err); }
  const flags = [...runFlags, ...voucherItems];
  const notes = rowsOf<NoteRow>(await db.execute(sql`SELECT * FROM item_notes WHERE project_id = ${projectId} AND status <> 'closed' ORDER BY created_at ASC`));
  // Context for a plan flag: what is in the plan, its value and the link, so the line says more than "Plan held".
  const planSnap = await latestBoardRow(projectId, "items-plans");
  const plans = new Map<string, any>((Array.isArray(planSnap?.items) ? planSnap.items : []).map((i: any) => [String(i.ref), i]));
  const withNotes = flags.map((f) => {
    const ns = notes.filter((n) => n.kind === f.kind && n.ref === f.ref);
    const last = ns[ns.length - 1];
    const p = f.kind === "plans" ? plans.get(f.ref) : null;
    const plan = p ? { value: p.value ?? null, items: Array.isArray(p.items) ? p.items.join(", ") : p.items ?? null, issued: p.issued ?? null, href: p.href ?? null } : null;
    const ageDays = f.since ? Math.max(0, Math.floor((Date.now() - Date.parse(f.since.length <= 10 ? `${f.since}T12:00:00Z` : f.since)) / 86400000)) : null;
    return { ...f, plan, ageDays, notesOpen: ns.filter((n) => n.status === "open").length, lastNote: last ? { body: last.body, author: last.author, status: last.status, reply: last.reply, replied_by: last.replied_by } : null, next: nextRun(KINDS[f.kind] ?? KINDS.general) };
  }).sort((a, b) => Number(b.urgent) - Number(a.urgent) || String(a.since ?? "").localeCompare(String(b.since ?? "")));
  const lists = [];
  for (const kind of ["plans", "orders"]) {
    const w = await workList(projectId, kind);
    lists.push({ kind, label: w.label, href: KINDS[kind].href, total: w.items.length, needLook: w.items.filter((i: any) => i.tone === "act" || i.tone === "watch").length, updatedIso: w.updatedIso });
  }
  const s = await notesSummary(projectId);
  return { items: withNotes, both: withNotes.filter((f) => f.forWhom === "Both"), forAbi: withNotes.filter((f) => f.forWhom === "Abi"), forDavid: withNotes.filter((f) => f.forWhom === "David"), sources, lists, notes: { waiting: s.waiting, needYou: s.needYou } };
}
