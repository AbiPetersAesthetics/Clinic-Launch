// The state of each part of the business, worked out from the live figures every time Today is
// built (owner, 15 Dec 2026: "on each part of the tab ... on the main page as a traffic light or
// score which we can expand"). One light per area, a headline and the few facts behind it. Nothing
// here is typed by hand, so it moves when the figures move. Green: on target. Amber: mixed, or one
// thing off target. Red: the area is losing money or patients now.
type Level = "good" | "watch" | "act" | "none";
export type Area = { key: string; title: string; page: string; href: string; level: Level; word: string; headline: string; points: string[] };

const gbp0 = (v: number) => `£${Math.round(v).toLocaleString("en-GB")}`;
const WORD: Record<Level, string> = { good: "Strong", watch: "Mixed", act: "Needs work", none: "Not measured yet" };
const worst = (ls: Level[]) => (ls.includes("act") ? "act" : ls.includes("watch") ? "watch" : ls.every((l) => l === "none") ? "none" : "good") as Level;

export function areas(op: any, money: any, growth: any): Area[] {
  const tile = (k: string) => (op?.scorecard ?? []).find((t: any) => t.key === k) ?? null;
  const st = (t: any): Level => (t?.state === "good" || t?.state === "act" || t?.state === "watch" ? t.state : "none");
  const line = (t: any) => (t && t.value != null ? `${t.label}: ${t.value} (target ${t.target}).` : null);
  const out: Area[] = [];

  // Marketing: what a booked consultation costs, from the ads summary.
  {
    const cpb = tile("costPerBooked") ?? tile("cpb") ?? (op?.scorecard ?? []).find((t: any) => /booked consultation/i.test(t.label));
    const lv: Level = growth?.state === "act" ? "act" : st(cpb) !== "none" ? st(cpb) : growth?.state === "good" ? "good" : "none";
    out.push({ key: "marketing", title: "Marketing", page: "growth", href: "/growth", level: lv, word: WORD[lv],
      headline: lv === "good" ? "Finding people is not the problem: consultations are cheap to book." : lv === "act" ? "Ads are costing too much for what they book." : "Ads are working, but not everywhere.",
      points: [line(cpb), growth?.verdict ?? null, "Judge ads on cost per paying patient from about 8 January, not on leads."].filter(Boolean) as string[] });
  }

  // Clinic: takings and treatments per clinic day, and how full the weeks ahead are.
  {
    const tk = tile("takings"), tr = tile("treatments");
    const weak = (op?.ahead ?? []).filter((w: any) => w.winchester && w.winchester.fill != null && w.winchester.fill < 0.5).map((w: any) => `${w.label} ${Math.round(w.winchester.fill * 100)}%`);
    const lvs = [st(tk), st(tr)];
    const lv: Level = lvs.every((l) => l === "act") ? "act" : worst(lvs) === "act" || weak.length ? "watch" : worst(lvs);
    out.push({ key: "clinic", title: "Clinic diary", page: "clinic", href: "/clinic", level: lv, word: lv === "watch" ? "Busy, not yet productive" : WORD[lv],
      headline: st(tr) === "act" ? "The diary is full of consultations; too few treatments in it." : lv === "good" ? "The diary is earning what it should." : "The diary needs watching.",
      points: [line(tk), line(tr), (op?.ahead ?? []).slice(0, 5).filter((w: any) => w.winchester?.fill != null).length ? `How full, Winchester: ${(op.ahead as any[]).slice(0, 5).filter((w) => w.winchester?.fill != null).map((w) => `${w.label} ${Math.round(w.winchester.fill * 100)}%`).join(", ")}.` : null,
        weak.length ? `Fill now: ${weak.join(", ")}.` : null].filter(Boolean) as string[] });
  }

  // Patients: consultations that become treatment, bookings lost, follow-ups that need a person.
  {
    const cv = tile("conversion"), lo = tile("lost"), fu = op?.followUps;
    const lvs = [st(cv), st(lo)];
    const lv: Level = lvs.filter((l) => l === "act").length >= 2 ? "act" : worst(lvs);
    out.push({ key: "patients", title: "Patients", page: "patients", href: "/patients", level: lv, word: WORD[lv],
      headline: lv === "act" ? "Where the money leaks: too few consultations become treatment, too many bookings are lost." : lv === "good" ? "Consultations are turning into treatment." : "One part of the patient journey is off target.",
      points: [line(cv), line(lo), fu?.inSchedule ? `${fu.inSchedule} plans worth ${gbp0(fu.value ?? 0)} in the follow-up schedule${fu.needsYou ? `; ${fu.needsYou} need${fu.needsYou === 1 ? "s" : ""} a person` : ""}.` : null].filter(Boolean) as string[] });
  }

  // Revenue: this month taken and booked against the plan, per clinic; next month booked so far.
  {
    const ms: any[] = op?.revenue?.months ?? [];
    const th = ms.find((m) => m.when === "this"), nx = ms.find((m) => m.when === "next");
    const have = (s: any) => (s?.taken ?? 0) + (s?.booked ?? 0);
    const side = (name: string, s: any) => (s?.plan ? `${name}: ${gbp0(have(s))} taken and booked against ${gbp0(s.plan)} planned` : null);
    let lv: Level = "none";
    if (th?.total?.plan) { const r = have(th.total) / th.total.plan; lv = r >= 1 ? "good" : r >= 0.85 ? "watch" : "act"; if (lv !== "good" && have(th.winchester) >= (th.winchester?.plan ?? Infinity)) lv = "watch"; }
    out.push({ key: "revenue", title: "Revenue", page: "money", href: "/money/takings", level: lv, word: lv === "watch" ? "Winchester ahead, overall short" : WORD[lv],
      headline: !th ? "No invoice read yet." : `${th.label}: ${gbp0(have(th.total))} taken and booked against a plan of ${gbp0(th.total.plan ?? 0)}.`,
      points: [th ? side(`${th.label}, Winchester`, th.winchester) : null, th ? side(`${th.label}, Bedhampton`, th.bedhampton) : null,
        nx ? side(`${nx.label} so far, both clinics`, nx.total) : null].filter(Boolean).map((x) => `${x}.`) as string[] });
  }

  // Money: the lowest month-end ahead against the 10,000 floor, and whether the bank figure is fresh.
  {
    const low = (money?.kpis ?? []).find((k: any) => /lowest month-end/i.test(k.label));
    const bank = (money?.kpis ?? []).find((k: any) => k.label === "Bank");
    const v = low?.value ? Number(String(low.value).replace(/[^0-9.-]/g, "")) : null;
    const lv: Level = money?.state === "stale" ? "watch" : v == null ? "none" : v < 10000 ? "act" : v < 15000 ? "watch" : "good";
    out.push({ key: "money", title: "Money", page: "money", href: "/money", level: lv, word: lv === "watch" && money?.state !== "stale" ? "Safe, but tight" : money?.state === "stale" ? "Bank figure out of date" : WORD[lv],
      headline: money?.verdict ?? "No bank figure yet.",
      points: [bank ? `Bank: ${bank.value} (${bank.compare}).` : null, low ? `Lowest month-end ahead: ${low.value}, ${low.compare}. The floor is £10,000.` : null, "Send the bank balances every week; after 7 days the figure is out of date."].filter(Boolean) as string[] });
  }

  // Reputation: new Winchester reviews this week and replies owed.
  {
    const rv = op?.reviews, w = rv?.winchester, b = rv?.bedhampton;
    const un = (w?.unanswered ?? 0) + (b?.unanswered ?? 0);
    const r7 = tile("reviews");
    const lv: Level = !rv ? "none" : st(r7) === "act" ? "watch" : un >= 10 ? "watch" : st(r7) === "none" ? "watch" : "good";
    out.push({ key: "reputation", title: "Reputation", page: "patients", href: "/patients/reviews", level: lv, word: WORD[lv],
      headline: w ? `Winchester has ${w.reviews} Google reviews at ${Number(w.rating).toFixed(1)} stars${w.last7 != null ? `, ${w.last7} this week` : ""}.` : "Reviews not read yet.",
      points: [b ? `Bedhampton: ${b.reviews} reviews${b.unanswered ? `, ${b.unanswered} without a reply` : ""}.` : null, un ? `${un} reviews have no reply.` : null, "Ask every Winchester patient on the day: reviews are what move the clinic into the map top 3."].filter(Boolean) as string[] });
  }
  return out;
}
