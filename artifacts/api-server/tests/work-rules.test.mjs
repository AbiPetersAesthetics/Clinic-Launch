// R1 unit tests: the rules behind the work lists and notes (src/lib/work-rules.ts).
// Run: npm run test:work (bundles the TS lib with esbuild, then asserts). No database.
import { execSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";

const tmp = mkdtempSync(join(tmpdir(), "work-rules-"));
const out = join(tmp, "work-rules.mjs");
execSync(`npx esbuild src/lib/work-rules.ts --bundle --platform=node --format=esm --outfile="${out}"`, { stdio: "inherit" });
const { flags, nextRun, KINDS, clean, tidyWho, tidyFlags } = await import(pathToFileURL(out).href);

let passed = 0, failed = 0;
const test = (id, name, fn) => {
  try { fn(); passed++; console.log(`ok   ${id} ${name}`); }
  catch (e) { failed++; console.log(`FAIL ${id} ${name}\n     ${e.message.split("\n")[0]}`); }
};
// Thursday 17 December 2026, midday in London (GMT, so UTC equals London).
const NOW = Date.parse("2026-12-17T12:00:00Z");
const ago = (n) => new Date(NOW - n * 86400000).toISOString().slice(0, 10);

// Plans
test("U1", "converted plan reads Went ahead", () => assert.deepEqual(flags("plans", { status: "converted" }, NOW), { stage: "Went ahead", flag: null, tone: "good" }));
test("U2", "partial plan reads Went ahead in part", () => assert.equal(flags("plans", { status: "partial" }, NOW).stage, "Went ahead in part"));
test("U3", "declined plan is quiet", () => assert.equal(flags("plans", { status: "declined" }, NOW).tone, "quiet"));
test("U4", "expired plan reads No answer, closed", () => assert.equal(flags("plans", { status: "expired" }, NOW).stage, "No answer, closed"));
test("U5", "draft plan is flagged Not issued", () => { const f = flags("plans", { status: "draft" }, NOW); assert.equal(f.stage, "Not issued"); assert.equal(f.tone, "watch"); });
test("U6", "patient replied last: act", () => assert.equal(flags("plans", { status: "open", issued: ago(2), views: 1, replied: true, lastFrom: "them" }, NOW).tone, "act"));
test("U7", "we replied last: not flagged as waiting on us", () => assert.notEqual(flags("plans", { status: "open", issued: ago(2), views: 1, replied: true, lastFrom: "us" }, NOW).tone, "act"));
test("U8", "unopened at day 2: quiet", () => assert.equal(flags("plans", { status: "open", issued: ago(2), views: 0 }, NOW).tone, "quiet"));
test("U9", "unopened at day 3: watch, with the day count", () => { const f = flags("plans", { status: "open", issued: ago(3), views: 0 }, NOW); assert.equal(f.tone, "watch"); assert.match(f.flag, /3 days/); });
test("U10", "opened at day 24: quiet", () => assert.equal(flags("plans", { status: "open", issued: ago(24), views: 2 }, NOW).tone, "quiet"));
test("U11", "opened at day 25: last follow-up", () => assert.match(flags("plans", { status: "open", issued: ago(25), views: 2 }, NOW).flag, /Day 25 of 30/));
test("U12", "missing status is treated as open", () => assert.equal(flags("plans", { issued: ago(1), views: 1 }, NOW).stage, "Open"));

// Skincare orders
test("U13", "collected order is quiet whatever else is set", () => assert.deepEqual(flags("orders", { collectedAt: ago(1), paid: false }, NOW), { stage: "Collected", flag: null, tone: "quiet" }));
test("U14", "unpaid order: act, do not order", () => { const f = flags("orders", { paid: false }, NOW); assert.equal(f.tone, "act"); assert.match(f.flag, /do not order/); });
test("U15", "paid 1 day ago, not ordered: watch", () => assert.equal(flags("orders", { paid: true, soldAt: ago(1) }, NOW).tone, "watch"));
test("U16", "paid 2 days ago, not ordered: act", () => assert.equal(flags("orders", { paid: true, soldAt: ago(2) }, NOW).tone, "act"));
test("U17", "note mentions the basket: watch", () => assert.match(flags("orders", { paid: true, soldAt: ago(3), orderedAt: ago(2), note: "Still in Healthxchange basket" }, NOW).flag, /basket/));
test("U18", "note says needs Abi to sign: watch", () => assert.equal(flags("orders", { paid: true, soldAt: ago(3), orderedAt: ago(2), note: "needs Abi to sign" }, NOW).tone, "watch"));
test("U19", "ordered 4 days, not arrived: quiet", () => assert.equal(flags("orders", { paid: true, orderedAt: ago(4) }, NOW).tone, "quiet"));
test("U20", "ordered 5 days, not arrived: watch", () => assert.match(flags("orders", { paid: true, orderedAt: ago(5) }, NOW).flag, /5 days/));
test("U21", "arrived 6 days: quiet", () => assert.equal(flags("orders", { paid: true, orderedAt: ago(9), arrivedAt: ago(6) }, NOW).tone, "quiet"));
test("U22", "arrived 7 days: watch", () => assert.equal(flags("orders", { paid: true, orderedAt: ago(9), arrivedAt: ago(7) }, NOW).tone, "watch"));
test("U23", "arrived 14 days: act", () => assert.equal(flags("orders", { paid: true, orderedAt: ago(20), arrivedAt: ago(14) }, NOW).tone, "act"));

// Next run, in London time
const at = (iso) => new Date(iso);
test("U24", "plans note at 13:00 Thursday: today 13:30 (hourly from 17 Dec)", () => assert.equal(nextRun(KINDS.plans, at("2026-12-17T13:00:00Z")), "today 13:30"));
test("U25", "plans note at 21:00 Thursday: tomorrow 08:30", () => assert.equal(nextRun(KINDS.plans, at("2026-12-17T21:00:00Z")), "tomorrow 08:30"));
test("U26", "plans note at 19:00 Saturday: runs at weekends now, today 19:30", () => assert.equal(nextRun(KINDS.plans, at("2026-12-19T19:00:00Z")), "today 19:30"));
test("U27", "orders note on Sunday morning: today 10:05", () => assert.equal(nextRun(KINDS.orders, at("2026-12-20T10:00:00Z")), "today 10:05"));
test("U28", "orders note at 09:30 Wednesday: today 10:05", () => assert.equal(nextRun(KINDS.orders, at("2026-12-16T09:30:00Z")), "today 10:05"));
test("U29", "general note after 07:55: tomorrow 07:55", () => assert.equal(nextRun(KINDS.general, at("2026-12-17T09:00:00Z")), "tomorrow 07:55"));
test("U30", "summer time: 11:45 UTC in June is 12:45 London, so 13:30 next", () => assert.equal(nextRun(KINDS.plans, at("2027-06-15T11:45:00Z")), "today 13:30"));

// Note text
test("U31", "em and en dashes become commas", () => assert.equal(clean("Call her \u2014 then book \u2013 done"), "Call her, then book, done"));
test("U32", "text is trimmed and capped at 2000 characters", () => { assert.equal(clean("  hi  "), "hi"); assert.equal(clean("x".repeat(2500)).length, 2000); });
test("U33", "empty and missing text become empty", () => { assert.equal(clean(""), ""); assert.equal(clean(undefined), ""); });

// Names
test("U34", "a lower case initial is capitalised", () => assert.equal(tidyWho("Ojasvi k"), "Ojasvi K"));
test("U35", "a full name is cut to first name and initial", () => assert.equal(tidyWho("jane mary smith"), "Jane S"));
test("U36", "a first name alone stays as it is", () => assert.equal(tidyWho("Bev"), "Bev"));
test("U37", "no name gives null", () => { assert.equal(tidyWho(""), null); assert.equal(tidyWho(null), null); });

// Flags from the runs
const SRC = { key: "flags-plans", run: "Treatment plans run" };
test("U38", "a held plan flag is tidied and kept", () => { const [f] = tidyFlags({ flags: [{ kind: "plans", ref: "abc", who: "sian swyny", clinic: "Winchester", type: "held", text: "Note says two sessions or three", forWhom: "Abi", since: "2026-12-16T10:00:00Z" }] }, SRC); assert.equal(f.who, "Sian S"); assert.equal(f.typeLabel, "Plan held"); assert.equal(f.run, "Treatment plans run"); assert.equal(f.forWhom, "Abi"); });
test("U39", "emails and phone numbers are stripped from flag text", () => { const [f] = tidyFlags({ flags: [{ kind: "goahead", ref: "x", type: "call", text: "Call her on 07849 989869 or jane@example.com" }] }, SRC); assert.ok(!/07849|@/.test(f.text), f.text); });
test("U40", "unknown kind and type fall back safely; forWhom defaults to Abi", () => { const [f] = tidyFlags({ flags: [{ kind: "zzz", ref: "x", type: "zzz", text: "hello" }] }, SRC); assert.equal(f.kind, "general"); assert.equal(f.type, "info"); assert.equal(f.forWhom, "Abi"); });
test("U43", "a flag can be for both of them", () => { const fs = tidyFlags({ flags: [{ ref: "a", text: "x", forWhom: "Both" }, { ref: "b", text: "y", forWhom: "Abi and David" }, { ref: "c", text: "z", forWhom: "David" }] }, SRC); assert.deepEqual(fs.map((f) => f.forWhom), ["Both", "Both", "David"]); });
test("U41", "a flag with no text is dropped; a bad snapshot gives none", () => { assert.equal(tidyFlags({ flags: [{ kind: "plans", ref: "x" }] }, SRC).length, 0); assert.equal(tidyFlags(null, SRC).length, 0); assert.equal(tidyFlags({ flags: "no" }, SRC).length, 0); });
test("U42", "go-ahead flags are answered by the go-ahead responder", () => assert.equal(KINDS.goahead.run, "Go-ahead responder"));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
