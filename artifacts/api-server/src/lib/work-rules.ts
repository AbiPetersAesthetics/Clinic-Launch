// Pure rules for the work lists and notes, kept apart from the database so they can be tested
// (tests/work-rules.test.mjs). work.ts uses them.
export interface KindInfo { kind: string; label: string; run: string; slots: number[]; weekdays?: number[]; when: string; href: string }

// Which run answers notes on which list. Slots are London hours.
export const KINDS: Record<string, KindInfo> = {
  plans: { kind: "plans", label: "Treatment plans", run: "Treatment plans run", slots: [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20].map((h) => h + 0.5), when: "hourly 08:30 to 20:30, every day", href: "/patients/plans" },
  orders: { kind: "orders", label: "Skincare orders", run: "Go-ahead responder", slots: [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20].map((h) => h + 5 / 60), when: "hourly 08:05 to 20:05, every day", href: "/clinic/orders" },
  consults: { kind: "consults", label: "Consultations with no plan", run: "Treatment plans run", slots: [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20].map((h) => h + 0.5), when: "hourly 08:30 to 20:30, every day", href: "/patients/plans" },
  goahead: { kind: "goahead", label: "Go-aheads", run: "Go-ahead responder", slots: [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20].map((h) => h + 5 / 60), when: "hourly 08:05 to 20:05, every day", href: "/" },
  messages: { kind: "messages", label: "Patient messages", run: "Diary replies", slots: [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20].map((h) => h + 7 / 60), when: "hourly 08:07 to 20:07, every day", href: "/" },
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

export const clean = (s: unknown, max = 2000) => String(s ?? "").replace(/\s*[\u2013\u2014]+\s*/g, ", ").trim().slice(0, max);

const d = (s: any) => (s ? String(s).slice(0, 10) : null);
// Whole days since a date, counted from its start, never below 0 (a sale today is 0, not -1).
const days = (from: string | null, now = Date.now()) => (from ? Math.max(0, Math.floor((now - Date.parse(String(from).slice(0, 10) + "T00:00:00Z")) / 86400000)) : null);

// What is wrong with an item, in words, worst first. Plain rules only.
export function flags(kind: string, i: any, now = Date.now()): { stage: string; flag: string | null; tone: "act" | "watch" | "good" | "quiet" } {
  if (kind === "orders") {
    const arrived = d(i.arrivedAt), collected = d(i.collectedAt), ordered = d(i.orderedAt);
    if (collected) return { stage: "Collected", flag: null, tone: "quiet" };
    if (!i.paid) return { stage: "Not paid", flag: "Not paid yet: do not order until it is", tone: "act" };
    if (!ordered) return { stage: "Paid", flag: (() => { const n = days(d(i.soldAt), now); return n === 0 ? "Paid today, not ordered yet" : `Paid ${n ?? "?"} day${n === 1 ? "" : "s"} ago, not ordered`; })(), tone: (days(d(i.soldAt), now) ?? 0) >= 2 ? "act" : "watch" };
    if (/basket|not yet checked out|needs abi to sign/i.test(String(i.note ?? ""))) return { stage: arrived ? "Arrived" : "Ordered", flag: "The note says it may still be in the supplier basket", tone: "watch" };
    if (!arrived) return { stage: "Ordered", flag: (days(ordered, now) ?? 0) >= 5 ? `Ordered ${days(ordered, now)} days ago, not arrived` : null, tone: (days(ordered, now) ?? 0) >= 5 ? "watch" : "quiet" };
    const wait = days(arrived, now) ?? 0;
    return { stage: "Arrived", flag: wait >= 7 ? `Waiting ${wait} days to be collected` : null, tone: wait >= 14 ? "act" : wait >= 7 ? "watch" : "quiet" };
  }
  if (kind === "plans") {
    const st = String(i.status ?? "open");
    if (st === "converted") return { stage: "Went ahead", flag: null, tone: "good" };
    if (st === "partial") return { stage: "Went ahead in part", flag: null, tone: "good" };
    if (st === "declined") return { stage: "Said no", flag: null, tone: "quiet" };
    if (st === "expired") return { stage: "No answer, closed", flag: null, tone: "quiet" };
    if (st === "draft") return { stage: "Not issued", flag: "Written but not issued to the patient yet", tone: "watch" };
    const age = days(d(i.issued), now) ?? 0;
    if (i.replied && i.lastFrom === "them") return { stage: "Open", flag: "They replied and nobody has answered", tone: "act" };
    if (!i.views) return { stage: "Open", flag: age >= 3 ? `Not opened after ${age} days` : null, tone: age >= 3 ? "watch" : "quiet" };
    return { stage: "Open", flag: age >= 25 ? `Day ${age} of 30: last follow-up` : null, tone: age >= 25 ? "watch" : "quiet" };
  }
  return { stage: String(i.status ?? ""), flag: null, tone: "quiet" };
}

// A name as ALFRED shows it: first name and an initial, capitalised ("Ojasvi k" becomes "Ojasvi K").
// Anything longer than that is cut back, so a run that sends a full name never shows one.
export function tidyWho(who: unknown): string | null {
  const parts = String(who ?? "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return null;
  const cap = (w: string) => w.charAt(0).toUpperCase() + w.slice(1);
  const first = cap(parts[0]);
  return parts.length > 1 ? `${first} ${parts[parts.length - 1].charAt(0).toUpperCase()}` : first;
}

// Flags: what a run needs a person for (a held plan, notes needed, a go-ahead with no time picked,
// skincare to order). Each run pushes its whole current set as a snapshot "flags-<source>"; the
// latest push replaces the last. Notes on a flag go to the run that raised it (its kind).
export const FLAG_SOURCES = [
  { key: "flags-plans", run: "Treatment plans run", staleHours: 30 },
  { key: "flags-goahead", run: "Go-ahead responder", staleHours: 26 },
  { key: "flags-diary", run: "Diary replies", staleHours: 26 },
  // Catch-up sweep (owner, 21 Dec 2026): a one-off or occasional sweep of every inbox and GHL when
  // the hourly runs have been off, including things already handled, so nothing falls between runs.
  // Kept apart from flags-diary so the next hourly run does not overwrite it.
  { key: "flags-sweep", run: "Diary replies", staleHours: 24 * 14 },
];
export const FLAG_TYPES: Record<string, string> = {
  held: "Plan held", notes: "Plan notes needed", goahead: "Go-ahead to answer", reply: "Patient replied",
  order: "Skincare to order", call: "Call the patient", problem: "Problem", info: "For information",
  message: "Waiting for a reply", check: "To check", ack: "To acknowledge",
};
// Who a flag is for (owner, 17 Dec 2026: some work is for Abi and David together).
export type Whom = "Abi" | "David" | "Both";
export function whom(v: unknown): Whom {
  const s = String(v ?? "").toLowerCase();
  if (s === "both" || (s.includes("abi") && s.includes("david"))) return "Both";
  return s === "david" ? "David" : "Abi";
}
export interface Flag { key: string; kind: string; ref: string; who: string | null; clinic: string | null; type: string; typeLabel: string; text: string; forWhom: Whom; since: string | null; urgent: boolean; source: string; run: string }

// Tidy one run's flags: known kind, first name and initial only, no dashes, never contact details.
export function tidyFlags(raw: unknown, source: { key: string; run: string }): Flag[] {
  const list = Array.isArray((raw as any)?.flags) ? (raw as any).flags : [];
  const out: Flag[] = [];
  for (const f of list) {
    const kind = KINDS[String(f?.kind)] ? String(f.kind) : "general";
    const ref = clean(f?.ref, 200) || "general";
    let text = clean(f?.text, 400);
    if (!text) continue;
    text = text.replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "[email removed]").replace(/(\+44|\b0)\s?\d[\d\s]{8,12}\d/g, "[number removed]");
    const type = FLAG_TYPES[String(f?.type)] ? String(f.type) : "info";
    out.push({ key: clean(f?.key, 200) || `${kind}:${ref}:${type}`, kind, ref, who: tidyWho(f?.who), clinic: clean(f?.clinic, 40) || null, type, typeLabel: FLAG_TYPES[type], text, forWhom: whom(f?.forWhom), since: f?.since ? String(f.since).slice(0, 16) : null, urgent: Boolean(f?.urgent), source: source.key, run: source.run });
  }
  return out;
}
