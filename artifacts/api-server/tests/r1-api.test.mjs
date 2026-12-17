// R1 integration tests: work lists, notes and the note bridge, against a running API.
// Start a local API first, from the Clinic-Launch root, with sign-in switched off:
//   APP_PASSWORD= PORT=8131 node --env-file=.env artifacts/api-server/dist/index.mjs
// Then, from artifacts/api-server:
//   node --env-file=../../.env tests/r1-api.test.mjs
// It writes test notes (body starts "R1 TEST") to the real database and removes them at the end.
// LIVE (default https://clinic-launch.onrender.com) is only asked for its sign-in refusal.
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import assert from "node:assert/strict";

const BASE = process.env.BASE ?? "http://localhost:8131";
const LIVE = process.env.LIVE ?? "https://clinic-launch.onrender.com";
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..", "..", "..");
const require = createRequire(path.join(root, "lib", "db", "package.json"));
const { Client } = require("pg");
const db = new Client({ connectionString: process.env.DATABASE_URL });
await db.connect();

const EM = String.fromCharCode(0x2014), EN = String.fromCharCode(0x2013);
const api = async (method, p, body) => {
  const r = await fetch(BASE + "/api/projects/1" + p, { method, headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  let j = null; try { j = await r.json(); } catch {}
  return { status: r.status, body: j };
};
const notesScript = (...args) => execFileSync(process.execPath, [`--env-file=${path.join(root, ".env")}`, path.join(root, "scripts", "notes.mjs"), ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const openNotes = async () => (await db.query("SELECT data FROM board_snapshots WHERE project_id = 1 AND key = 'open-notes' ORDER BY id DESC LIMIT 1")).rows[0]?.data?.notes ?? [];
const noteById = async (id) => (await api("GET", "/notes")).body.notes.find((n) => n.id === id);

let passed = 0, failed = 0;
const test = async (id, name, fn) => {
  try { await fn(); passed++; console.log(`ok   ${id} ${name}`); }
  catch (e) { failed++; console.log(`FAIL ${id} ${name}\n     ${String(e.message).split("\n")[0]}`); }
};
const made = [];
const add = async (body) => { const r = await api("POST", "/notes", body); if (r.body?.note?.id) made.push(r.body.note.id); return r; };

// Lists
let plans, orders;
await test("A1", "plans list loads with items", async () => { const r = await api("GET", "/work/plans"); assert.equal(r.status, 200); plans = r.body; assert.ok(plans.items.length > 0, "no plans"); });
await test("A2", "orders list loads with items", async () => { const r = await api("GET", "/work/orders"); assert.equal(r.status, 200); orders = r.body; assert.ok(orders.items.length > 0, "no orders"); });
await test("A3", "every row has a ref, a stage and a tone", async () => { for (const i of [...plans.items, ...orders.items]) { assert.ok(i.ref, "ref"); assert.ok(i.stage, `stage on ${i.ref}`); assert.ok(["act", "watch", "good", "quiet"].includes(i.tone), `tone on ${i.ref}`); } });
await test("A4", "an unknown list is a 404", async () => assert.equal((await api("GET", "/work/nonsense")).status, 404));
await test("A5", "lists name the run that answers notes and when", async () => { assert.equal(plans.run, "Treatment plans run"); assert.equal(orders.run, "Go-ahead responder"); assert.ok(plans.next && orders.next); });

// Privacy: nothing but first name and initial
const PII = [/@/, /\b0\d{9,10}\b/, /\+44/, /token/i, /\/p\/[A-Za-z0-9_-]{12,}/];
await test("P1", "plans rows carry no emails, phones or plan tokens", async () => { const s = JSON.stringify(plans.items); for (const re of PII) assert.ok(!re.test(s), `matched ${re}`); });
await test("P2", "orders rows carry no emails, phones or plan tokens", async () => { const s = JSON.stringify(orders.items); for (const re of PII) assert.ok(!re.test(s), `matched ${re}`); });
await test("P3", "names are a first name and at most an initial", async () => { for (const i of [...plans.items, ...orders.items]) if (i.who) assert.match(i.who, /^[A-Z][A-Za-z'\-]+( [A-Z]\.?)?$/, i.who); });

// Notes
const ref = String(plans.items[0].ref);
let n1, n2, n3, n4;
await test("N1", "an empty note is refused", async () => assert.equal((await add({ kind: "plans", ref, body: "   " })).status, 400));
await test("N2", "a note on a plan is saved for the plans run", async () => { const r = await add({ kind: "plans", ref, label: "R1 test plan", body: "R1 TEST note one" }); assert.equal(r.status, 200); n1 = r.body.note; assert.equal(n1.status, "open"); assert.equal(n1.run, "Treatment plans run"); assert.ok(n1.next); });
await test("N3", "dashes in a note become commas", async () => { const r = await add({ kind: "plans", ref, body: `R1 TEST call her ${EM} then book ${EN} done` }); n2 = r.body.note; assert.equal(n2.body, "R1 TEST call her, then book, done"); });
await test("N4", "an unknown kind becomes a general note for the morning brief", async () => { const r = await add({ kind: "zzz", body: "R1 TEST general" }); n3 = r.body.note; assert.equal(n3.kind, "general"); assert.equal(n3.run, "Morning brief"); });
await test("N5", "author is Abi or David, nothing else", async () => { const a = await add({ kind: "orders", ref: "R1TEST", body: "R1 TEST by Abi", author: "Abi" }); n4 = a.body.note; assert.equal(n4.author, "Abi"); const b = await add({ kind: "orders", ref: "R1TEST", body: "R1 TEST by someone", author: "Mallory" }); assert.equal(b.body.note.author, "David"); });
await test("N6", "the plan row counts its open notes", async () => { const r = await api("GET", "/work/plans"); const row = r.body.items.find((i) => String(i.ref) === ref); assert.ok(row.notesOpen >= 2, `notesOpen ${row.notesOpen}`); });
await test("N7", "notes filter by kind and ref", async () => { const r = await api("GET", `/notes?kind=plans&ref=${encodeURIComponent(ref)}`); assert.ok(r.body.notes.every((n) => n.kind === "plans" && n.ref === ref)); assert.ok(r.body.notes.some((n) => n.id === n1.id)); });

// Bridge: open-notes out, note-replies in
await test("B1", "open-notes holds the new note with its run", async () => { const o = await openNotes(); const x = o.find((n) => n.id === n1.id); assert.ok(x, "missing"); assert.equal(x.forRun, "Treatment plans run"); assert.equal(x.note, "R1 TEST note one"); });
await test("B2", "notes.mjs open lists it for the plans kind only", async () => { const out = JSON.parse(notesScript("open", "plans")); assert.ok(out.notes.some((n) => n.id === n1.id)); assert.ok(out.notes.every((n) => n.kind === "plans")); });
await test("B3", "notes.mjs refuses a reply with a dash", async () => { assert.throws(() => notesScript("reply", String(n1.id), "done", `done ${EM} booked`, "R1 test")); });
await test("B4", "a done reply is applied: note done, reply shown, run named", async () => { notesScript("reply", String(n1.id), "done", "R1 TEST booked for Tuesday", "R1 test run"); const n = await noteById(n1.id); assert.equal(n.status, "done"); assert.equal(n.reply, "R1 TEST booked for Tuesday"); assert.equal(n.replied_by, "R1 test run"); });
await test("B5", "a done note leaves open-notes", async () => assert.ok(!(await openNotes()).some((n) => n.id === n1.id)));
await test("B6", "an open reply keeps the note waiting and counts as Needs you", async () => { const before = (await api("GET", "/notes-summary")).body.needYou; notesScript("reply", String(n2.id), "open", "R1 TEST needs David to choose a date", "R1 test run"); const s = (await api("GET", "/notes-summary")).body; const n = await noteById(n2.id); assert.equal(n.status, "open"); assert.ok(n.reply); assert.equal(s.needYou, before + 1); const o = (await openNotes()).find((x) => x.id === n2.id); assert.ok(o?.earlierReply, "earlierReply missing from open-notes"); });
await test("B7", "replies are applied once: reloading changes nothing", async () => { const a = await noteById(n1.id); await api("GET", "/notes-summary"); await api("GET", "/notes"); const b = await noteById(n1.id); assert.equal(a.replied_at, b.replied_at); });
await test("B8", "a reply to a note that does not exist is ignored safely", async () => { notesScript("reply", "999999999", "done", "R1 TEST ghost", "R1 test run"); const r = await api("GET", "/notes-summary"); assert.equal(r.status, 200); });
await test("B9", "replies appear on Today for three days", async () => { const s = (await api("GET", "/notes-summary")).body; assert.ok(s.replies.some((n) => n.id === n1.id)); assert.ok(s.replies.find((n) => n.id === n1.id).href === "/patients/plans"); });

// Owner actions
await test("O1", "close and reopen a note", async () => { await api("POST", `/notes/${n3.id}`, { action: "close" }); assert.equal((await noteById(n3.id)).status, "closed"); assert.ok(!(await openNotes()).some((n) => n.id === n3.id)); await api("POST", `/notes/${n3.id}`, { action: "reopen" }); assert.equal((await noteById(n3.id)).status, "open"); });
await test("O2", "a note with a reply cannot be deleted", async () => { await api("POST", `/notes/${n1.id}`, { action: "delete" }); assert.ok(await noteById(n1.id), "it was deleted"); });
await test("O3", "a note with no reply can be deleted", async () => { await api("POST", `/notes/${n4.id}`, { action: "delete" }); assert.ok(!(await noteById(n4.id))); });
await test("O4", "an unknown action is refused", async () => assert.equal((await api("POST", `/notes/${n3.id}`, { action: "explode" })).status, 400));

// Front page: flags from the runs, and Abi writing to Claude about one
await db.query("INSERT INTO board_snapshots (project_id, key, data) VALUES (1, 'flags-plans', $1)", [{ flags: [
  { key: "R1TEST-held", kind: "plans", ref: "R1TESTPLAN", who: "test person", clinic: "Winchester", type: "held", text: "R1 TEST held: note unclear", forWhom: "Abi", since: "2026-12-16" },
  { key: "R1TEST-prob", kind: "plans", ref: "R1TESTPLAN2", who: "Other P", type: "problem", text: "R1 TEST problem for David, call 07700 900123", forWhom: "David", urgent: true },
  { key: "R1TEST-both", kind: "plans", ref: "R1TESTPLAN3", who: "Third P", type: "info", text: "R1 TEST for both of them", forWhom: "Both" } ] }]);
let dash;
await test("F1", "the dashboard splits flags into Abi and David", async () => { const r = await api("GET", "/work-dashboard"); assert.equal(r.status, 200); dash = r.body; assert.ok(dash.forAbi.some((f) => f.key === "R1TEST-held")); assert.ok(dash.forDavid.some((f) => f.key === "R1TEST-prob")); assert.ok(dash.both.some((f) => f.key === "R1TEST-both")); assert.equal(dash.items.length, dash.both.length + dash.forAbi.length + dash.forDavid.length); });
await test("F2", "urgent flags come first and phone numbers are removed", async () => { const f = dash.forDavid.find((x) => x.key === "R1TEST-prob"); assert.equal(dash.forDavid[0].urgent, true); assert.ok(!/07700/.test(f.text), f.text); });
await test("F3", "each flag names the run that answers it and when", async () => { const f = dash.forAbi.find((x) => x.key === "R1TEST-held"); assert.equal(f.run, "Treatment plans run"); assert.ok(f.next); assert.equal(f.who, "Test P"); });
await test("F4", "Abi's message on a flag reaches open-notes for that run, as Abi", async () => { const r = await add({ kind: "plans", ref: "R1TESTPLAN", label: "Plan held: Test P", body: "R1 TEST send it", author: "Abi" }); const o = (await openNotes()).find((n) => n.id === r.body.note.id); assert.equal(o.by, "Abi"); assert.equal(o.forRun, "Treatment plans run"); assert.equal(o.ref, "R1TESTPLAN"); const d = (await api("GET", "/work-dashboard")).body; assert.equal(d.forAbi.find((x) => x.key === "R1TEST-held").notesOpen, 1); });
await test("F5", "the dashboard reports how fresh each run's flags are", async () => { assert.ok(dash.sources.find((s) => s.key === "flags-plans").pushedIso); assert.ok(dash.sources.some((s) => s.key === "flags-goahead")); assert.ok(dash.lists.length === 2); });
await db.query("DELETE FROM board_snapshots WHERE project_id = 1 AND key = 'flags-plans' AND data::text LIKE '%R1 TEST%'");

// Sign-in on the live site
await test("S1", "live lists refuse a visitor who is not signed in", async () => { for (const p of ["/work/plans", "/work/orders", "/notes", "/notes-summary", "/work-dashboard"]) { const r = await fetch(LIVE + "/api/projects/1" + p); assert.equal(r.status, 401, `${p} gave ${r.status}`); } });
await test("S2", "live refuses a note from a visitor who is not signed in", async () => { const r = await fetch(LIVE + "/api/projects/1/notes", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ body: "R1 TEST intruder" }) }); assert.equal(r.status, 401); });

// Clean up: remove every test note, then rewrite open-notes by adding and deleting one more.
await db.query("DELETE FROM item_notes WHERE project_id = 1 AND (body LIKE 'R1 TEST%' OR ref LIKE 'R1TEST%')");
await db.query("DELETE FROM board_snapshots WHERE project_id = 1 AND key = 'note-replies' AND data::text LIKE '%R1 TEST%'");
const tidy = await api("POST", "/notes", { kind: "general", body: "R1 TEST tidy" });
if (tidy.body?.note?.id) { await db.query("DELETE FROM item_notes WHERE id = $1", [tidy.body.note.id]); await api("POST", `/notes/${tidy.body.note.id}`, { action: "delete" }); }
await test("C1", "no test notes are left behind", async () => { const r = await db.query("SELECT count(*)::int AS n FROM item_notes WHERE body LIKE 'R1 TEST%'"); assert.equal(r.rows[0].n, 0); assert.ok(!(await openNotes()).some((n) => String(n.note).startsWith("R1 TEST"))); });

await db.end();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
