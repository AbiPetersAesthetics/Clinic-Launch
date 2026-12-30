// What the Ads page says is running, off and connected (src/boards/ads-running.ts, and the summary
// that carries it). Run: npm run test:ads. No database.
import { execSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";

const tmp = mkdtempSync(join(tmpdir(), "ads-running-"));
const load = async (src, name) => {
  const out = join(tmp, name);
  execSync(`npx esbuild ${src} --bundle --platform=node --format=esm --outfile="${out}"`, { stdio: ["ignore", "ignore", "inherit"] });
  return import(pathToFileURL(out).href);
};
const { running, connections, heldBookings, adNote, plainName } = await load("src/boards/ads-running.ts", "r.mjs");
const { adsSummary } = await load("src/boards/summaries.ts", "s.mjs");

let passed = 0, failed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log(`ok   ${name}`); } catch (e) { failed++; console.log(`FAIL ${name}\n     ${e.message.split("\n")[0]}`); } };
const NOW = new Date("2026-12-30T10:00:00Z");
const snap = () => ({
  updated: "30 December 2026, 08:19", updatedIso: "2026-12-30T08:19:00Z", windowFrom: "12 Nov", spend: { total: 60 }, totals: { linkClicks: 10 },
  metaCampaigns: { asOf: "2026-12-30T08:19:00Z", campaigns: [
    { id: "1", name: "APA | Winchester | New Year | Jan 2027", status: "ACTIVE", start: "2026-12-26", stop: "2027-01-31", perDay: 10 },
    { id: "2", name: "APA | Winchester | Opening Cold | Dec 2026", status: "PAUSED", start: "2026-12-06", stop: null, perDay: 10 },
    { id: "3", name: "Finished", status: "ACTIVE", start: "2026-12-01", stop: "2026-12-24", perDay: 5 },
    { id: "4", name: "Not begun", status: "ACTIVE", start: "2027-01-10", stop: null, perDay: 5 }] },
  adsets: [{ name: "NY", spend: 46, leads: 6 }, { name: "OC", spend: 14, leads: 0 }],
  ads: [{ creative: "B", adset: "NY", status: "Active", spend: 11, impressions: 1000, clicks: 10, leads: 0, frequency: 1 }, { creative: "A", adset: "NY", status: "Active", spend: 35, impressions: 4000, clicks: 50, leads: 6, frequency: 1 }, { creative: "C", adset: "OC", status: "Active", spend: 14, impressions: 900, clicks: 9, leads: 0, frequency: 1 }],
  leads: [{ name: "X Y", status: "open", formIso: "2026-12-29T10:00:00Z", held: { apptIso: "2027-01-06T10:00:00Z", ghlBookedTag: false } }, ...Array.from({ length: 5 }, (_, i) => ({ name: `L${i}`, status: "open", formIso: "2026-12-28T10:00:00Z" }))],
  checks: { uncertain: Array.from({ length: 273 }, () => "note") },
  plan: { campaignDetails: { 1: { name: "New Year skin plan", adsets: ["NY"], ads: { A: { name: "Video", words: "Hello" } } }, 2: { adsets: ["OC"] } }, targets: { costPerLead: [5, 10], costPerBooked: 30, costPerPaying: 60 }, campaigns: [{ name: "Evergreen", start: "2026-11-12", end: null, status: "live", perDay: 30 }, { name: "Valentine's", start: "2027-01-25", end: "2027-02-13", perDay: 5, status: "planned" }] },
});

test("only campaigns active in Meta and inside their dates are live", () => assert.deepEqual(running(snap(), NOW).live.map((c) => c.id), ["1"]));
test("paused, finished and not yet begun campaigns are off", () => assert.deepEqual(running(snap(), NOW).off.map((c) => c.id).sort(), ["2", "3", "4"]));
test("daily budget counts live campaigns only", () => assert.equal(running(snap(), NOW).perDay, 10));
test("campaign spend and leads are the sum of its audiences", () => { const c = running(snap(), NOW).live[0]; assert.equal(c.spend, 46); assert.equal(c.leads, 6); assert.equal(c.costPerLead, 7.67); });
test("an unrecorded campaign shows its figures as unknown, not zero", () => { const o = running(snap(), NOW).off.find((c) => c.id === "3"); assert.equal(o.spend, null); });
test("a hand-recorded final spend shows for a campaign outside the lead ads", () => { const p = snap(); p.plan.campaignDetails[3] = { spend: 252.3 }; assert.equal(running(p, NOW).off.find((c) => c.id === "3").spend, 252.3); });
test("ads under a paused campaign are not shown as running", () => assert.deepEqual(running(snap(), NOW).live[0].ads.map((a) => a.name), ["Video", "B"]));
test("ad with no recorded words still shows", () => assert.equal(running(snap(), NOW).live[0].ads[1].words, undefined));
test("days left and day number", () => { const c = running(snap(), NOW).live[0]; assert.equal(c.daysLeft, 32); assert.equal(c.day, 5); });
test("last day of a campaign still counts as live", () => assert.equal(running(snap(), new Date("2027-01-31T20:00:00Z")).live.some((c) => c.id === "1"), true));
test("pause point at £20 with no lead", () => { assert.equal(adNote(19.99, 0, false).tone, "watch"); assert.equal(adNote(20, 0, false).tone, "act"); });
test("ad above the £10 target is not called on target", () => assert.equal(adNote(30, 2, true).tone, "watch"));
test("plain name drops the house prefixes", () => assert.equal(plainName("APA | Winchester | New Year | Jan 2027"), "New Year"));
test("empty snapshot does not throw", () => { assert.deepEqual(running({}, NOW).live, []); assert.equal(connections({}, NOW).length, 3); });
test("all leads accounted for: forms live", () => assert.equal(connections(snap(), NOW)[1].state, "live"));
test("a lead missing from GoHighLevel is flagged", () => { const p = snap(); p.adsets[0].leads = 8; const c = connections(p, NOW)[1]; assert.equal(c.state, "stale"); assert.match(c.text, /2 missing/); });
test("a missed run turns the connections stale", () => assert.equal(connections(snap(), new Date("2026-12-31T20:00:00Z"))[0].state, "stale"));
test("held bookings leave out counted ones", () => { const p = snap(); p.leads.push({ status: "booked", held: { apptIso: "x" } }); assert.equal(heldBookings(p).length, 1); });
test("summary names Meta's live campaign, never the plan's", () => { const s = adsSummary(snap(), NOW); assert.match(s.extra.thisMonth, /New Year skin plan \(£10 a day\)/); assert.doesNotMatch(s.extra.thisMonth, /Evergreen/); });
test("checking notes are no longer counted as bookings", () => { const s = adsSummary(snap(), NOW); assert.ok(!s.alerts.some((a) => /273/.test(a.title))); assert.ok(s.alerts.some((a) => a.id === "ads-held")); });
test("a filming job six weeks overdue is not raised", () => { const v = { videos: [{ id: "V12", title: "Gift", filmBy: "2026-11-16", status: "todo", hook: "h", forCampaign: "c" }] }; assert.ok(!adsSummary(snap(), NOW, v).alerts.some((a) => a.id === "ads-film")); });
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
