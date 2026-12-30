// What is running in Meta right now, what is off, and whether each link in the chain is alive
// (owner, 30 Dec 2026: "I dont even know what im currently running"). Pure functions over the
// Ads Pathway snapshot. The plain words, pictures and hand-checked connections come from ads-plan.json
// (campaignDetails, connectionsChecked), which every push merges in as plan. Meta's own status decides what is live, never the plan: on 30 Dec the plan
// still called the evergreen campaigns live a week after they were paused.
import { freshness } from "../lib/freshness";

export interface RunningAd { name: string; what?: string; headline?: string; words?: string; image?: string; video?: boolean; spend: number; leads: number; costPerLead: number | null; clickRate: number | null; frequency: number; tone: "good" | "watch" | "act" | "muted"; note: string; flag?: string }
export interface RunningCampaign { id: string; name: string; metaName: string; perDay: number; start: string; stop: string | null; daysLeft: number | null; day: number; spend: number | null; leads: number | null; costPerLead: number | null; audience?: string; goesTo?: string; offer?: string; ads: RunningAd[] }
export interface OffCampaign { id: string; name: string; start: string; stop: string | null; spend: number | null; leads: number | null; costPerLead: number | null; why?: string }
export interface Link { label: string; state: "live" | "stale" | "off" | "missing"; text: string; checked?: string }

const PAUSE_AT = 20;
const r2 = (n: number) => Math.round(n * 100) / 100;
const gbp = (n: number) => `£${n.toFixed(2)}`;
const londonDay = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
const between = (a: string, b: string) => Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 86400000);

/** "APA | Winchester | New Year | Jan 2027" reads as "New Year" when no plain name is recorded. */
export const plainName = (n: string) => n.split("|").map((s) => s.trim()).filter((s) => s && !/^(APA|Winchester|Traffic|2-2-5|[A-Z][a-z]{2} \d{4})$/.test(s)).join(", ") || n;

export function isLive(c: any, today: string): boolean {
  return String(c.status).toUpperCase() === "ACTIVE" && c.start <= today && (!c.stop || c.stop >= today);
}

export function adNote(spend: number, leads: number, best: boolean): { tone: RunningAd["tone"]; note: string } {
  if (leads > 0) {
    const c = spend / leads;
    if (c <= 10) return { tone: "good", note: best ? "Doing the work. Keep it running." : "On target." };
    return { tone: "watch", note: "Bringing leads, above the £10 target." };
  }
  if (spend >= PAUSE_AT) return { tone: "act", note: `No lead from ${gbp(spend)}. Past the £${PAUSE_AT} pause point.` };
  return { tone: "watch", note: `No lead yet. The pause point is £${PAUSE_AT}.` };
}

export function running(p: any, now = new Date()): { live: RunningCampaign[]; off: OffCampaign[]; perDay: number; read: string | null } {
  const today = londonDay(now);
  const details = p?.plan?.campaignDetails ?? {};
  const all: any[] = p?.metaCampaigns?.campaigns ?? [];
  // A campaign's figures are the sum of its own audiences, which campaignDetails names. Without
  // that link the figure is unknown, not zero.
  const totals = (id: string) => {
    const names: string[] | undefined = details[id]?.adsets;
    // A finished campaign outside the lead ads carries its final spend by hand.
    if (!names) return { spend: typeof details[id]?.spend === "number" ? details[id].spend : null, leads: null, costPerLead: null };
    const rows = (p.adsets ?? []).filter((a: any) => names.includes(a.name));
    if (!rows.length) return { spend: null, leads: null, costPerLead: null };
    const spend = r2(rows.reduce((s: number, a: any) => s + Number(a.spend ?? 0), 0));
    const leads = rows.reduce((s: number, a: any) => s + Number(a.leads ?? 0), 0);
    return { spend, leads, costPerLead: leads ? r2(spend / leads) : null };
  };
  const live = all.filter((c) => isLive(c, today)).map((c): RunningCampaign => {
    const d = details[c.id] ?? {};
    const rows = (p.ads ?? []).filter((a: any) => (d.adsets ?? []).includes(a.adset) && a.status === "Active");
    const costs = rows.filter((a: any) => a.leads > 0).map((a: any) => a.spend / a.leads);
    const best = costs.length ? Math.min(...costs) : null;
    const ads = rows.map((a: any): RunningAd => {
      const w = d.ads?.[a.creative] ?? {};
      return {
        name: w.name ?? a.creative, what: w.what, headline: w.headline, words: w.words, image: w.image, video: w.video, flag: w.flag,
        spend: a.spend, leads: a.leads, costPerLead: a.leads ? r2(a.spend / a.leads) : null,
        clickRate: a.impressions ? a.clicks / a.impressions : null, frequency: a.frequency,
        ...adNote(a.spend, a.leads, a.leads > 0 && a.spend / a.leads === best),
      };
    }).sort((x: RunningAd, y: RunningAd) => y.leads - x.leads || y.spend - x.spend);
    return {
      id: c.id, name: d.name ?? plainName(c.name), metaName: c.name, perDay: c.perDay, start: c.start, stop: c.stop ?? null,
      daysLeft: c.stop ? between(today, c.stop) : null, day: between(c.start, today) + 1,
      ...totals(c.id), audience: d.audience, goesTo: d.goesTo, offer: d.offer, ads,
    };
  });
  const off = all.filter((c) => !isLive(c, today)).map((c): OffCampaign => ({
    id: c.id, name: details[c.id]?.name ?? plainName(c.name), start: c.start, stop: c.stop ?? null, ...totals(c.id), why: details[c.id]?.why,
  })).sort((a, b) => b.start.localeCompare(a.start));
  return { live, off, perDay: live.reduce((s, c) => s + Number(c.perDay ?? 0), 0), read: p?.metaCampaigns?.asOf ?? null };
}

/** Bookings that are in the ANS diary but not counted, because GHL has no booked tag for the person. */
export const heldBookings = (p: any): any[] => (p?.leads ?? []).filter((l: any) => l.held?.apptIso && l.held.ghlBookedTag !== true && l.status !== "booked");

export function connections(p: any, now = new Date()): Link[] {
  const f = freshness("meta", p?.updatedIso ?? null, { now });
  const ok = f.state !== "stale";
  const age = f.text.replace(/^Meta, /, "");
  const leads: any[] = p?.leads ?? [];
  const newest = leads.map((l) => l.formIso).filter(Boolean).sort().pop();
  const meta = (p?.adsets ?? []).reduce((s: number, a: any) => s + Number(a.leads ?? 0), 0);
  const when = newest ? new Date(newest).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" }) : null;
  const gap = meta - leads.length;
  return [
    { label: "Meta to ALFRED", state: ok ? "live" : "stale", text: `Read ${age}. Meta is read at 08:00, 12:00 and 16:00 by a run on David's computer, so the computer must be on.` },
    { label: "Lead forms to GoHighLevel", state: !ok ? "stale" : gap > 0 ? "stale" : "live", text: `${gap === 0 ? `All ${leads.length} leads in Meta are in GoHighLevel.` : gap > 0 ? `Meta has ${meta} leads and GoHighLevel has ${leads.length}: ${gap} missing.` : `GoHighLevel has ${leads.length} leads, Meta reports ${meta}.`}${when ? ` Newest: ${when}.` : ""}` },
    { label: "Bookings from ANS", state: ok ? "live" : "stale", text: `Each lead is matched to the diary by phone, email or full name. Read ${age}.` },
    ...((p?.plan?.connectionsChecked ?? []) as Link[]),
  ];
}
