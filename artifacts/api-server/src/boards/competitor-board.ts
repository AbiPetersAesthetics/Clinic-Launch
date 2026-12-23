// Competitor Diaries: the full weekly report (owner, 13 Dec 2026: the same report he reviewed, in
// ALFRED). How much of each nurse or doctor led rival's online diary is booked, against ours, for the
// next 2 weeks, month and 2 months: rings, a so-what, actions, week by week bars, day by day grids
// and free hours. Built from the latest "competitors" board snapshot
// (abi-peters-skin-clinic/ops/competitors/competitors.json, read every Sunday at 17:10 from public
// booking pages) and the one before it, for the change since last Sunday. Prices and offers stay on
// Market; our takings and diary stay on the Clinic Board.
import SEED from "./competitors-seed.json";

interface Week { week: number; label: string; openHours: number; busyPct: number | null; unknownHours: number; busyHigh: number | null; state: string }
interface Day { date: string; week: number; busyPct: number | null; state: string; hours?: number }
interface Clinic { id: string; name: string; ours?: boolean; town: string; lead: string; system: string; service: string; bookable: string; publishedHours: string; onlineHours: string; status: string; carriedFrom?: string | null; note?: string; weeks: Week[]; days?: Day[] }
export interface CompetitorSnap { updated: string; updatedIso: string; readDate: string; weekOf: string; horizon: { from: string; to: string }; horizons: Record<string, number[]>; clinics: Clinic[]; notReadable?: { name: string; why: string }[]; method?: string[] }

const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const HZ: { id: string; label: string }[] = [{ id: "2w", label: "Next 2 weeks" }, { id: "1m", label: "Next month" }, { id: "2m", label: "Next 2 months" }];
const COL = ["#1F2A44", "#445B72", "#A7C0B6", "#7D8FA3", "#6E8C80", "#9AAABB", "#2F3E5C", "#8FAEA2", "#5A6E86", "#4E6A62"];
const addDays = (ymd: string, n: number) => { const d = new Date(ymd + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const fmtDay = (ymd: string) => new Date(ymd + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const h1 = (n: number) => (Math.round(n * 10) / 10).toString().replace(/\.0$/, "");

function share(c: Clinic, weeks: number[]) {
  const ws = c.weeks.filter((w) => weeks.includes(w.week));
  const open = ws.reduce((s, w) => s + w.openHours, 0);
  const booked = ws.reduce((s, w) => s + (w.busyPct == null ? 0 : (w.openHours * w.busyPct) / 100), 0);
  const unknown = ws.reduce((s, w) => s + (w.unknownHours || 0), 0);
  return { open, booked, unknown, pct: open ? Math.round((100 * booked) / open) : null, high: open + unknown ? Math.round((100 * (booked + unknown)) / (open + unknown)) : null };
}
// A calendar month, from the days inside it (owner, 23 Dec 2026: this month, next month and the one
// after, under the rolling tabs). A day's hours are its own "hours" when the read wrote them,
// otherwise the week's hours split evenly over its measured days; a clinic read by week only is
// split by the weekdays of that week that fall in the month.
function monthShare(c: Clinic, s: CompetitorSnap, a: string, b: string) {
  let open = 0, booked = 0, unknown = 0;
  const inR = (d: string) => d >= a && d <= b && d <= s.horizon.to;
  for (const w of c.weeks) {
    const mon = addDays(s.horizon.from, (w.week - 1) * 7);
    const dates = [0, 1, 2, 3, 4, 5].map((k) => addDays(mon, k));
    if (!dates.some(inR)) continue;
    const ds = (c.days ?? []).filter((d) => d.week === w.week);
    if (ds.length) {
      const meas = ds.filter((d) => d.busyPct != null), unk = ds.filter((d) => d.busyPct == null && /no slots/.test(d.state));
      const per = meas.length ? w.openHours / meas.length : 0, perU = unk.length ? (w.unknownHours || 0) / unk.length : 0;
      for (const d of meas) if (inR(d.date)) { const h = d.hours ?? per; open += h; booked += (h * (d.busyPct as number)) / 100; }
      for (const d of unk) if (inR(d.date)) unknown += d.hours ?? perU;
    } else {
      const f = dates.slice(0, 5).filter(inR).length / 5;
      open += w.openHours * f; booked += ((w.openHours * (w.busyPct ?? 0)) / 100) * f; unknown += (w.unknownHours || 0) * f;
    }
  }
  return { open, booked, unknown, pct: open ? Math.round((100 * booked) / open) : null, high: open + unknown ? Math.round((100 * (booked + unknown)) / (open + unknown)) : null };
}

type Sh = ReturnType<typeof share>;
interface Hz { id: string; label: string; sub: string; ws: number[]; get: (c: Clinic, snap: CompetitorSnap) => Sh; was: (c: Clinic, prev: CompetitorSnap) => number | null }
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function horizons(s: CompetitorSnap): { main: Hz[]; months: Hz[] } {
  const end = (hz: string) => (hz === "2w" ? addDays(s.horizon.from, 13) : hz === "1m" ? addDays(s.horizon.from, 27) : s.horizon.to);
  const main = HZ.map((h) => {
    const ws = s.horizons[h.id] ?? [];
    return { id: h.id, label: h.label, sub: `${fmtDay(s.horizon.from)} to ${fmtDay(end(h.id))}`, ws, get: (c: Clinic) => share(c, ws),
      was: (c: Clinic, prev: CompetitorSnap) => { const p = prev.clinics.find((x) => x.id === c.id); const pw = ws.map((w) => w + 1).filter((w) => p?.weeks.some((x) => x.week === w)); return p && pw.length ? share(p, pw).pct : null; } };
  });
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Europe/London" });
  const y0 = +today.slice(0, 4), m0 = +today.slice(5, 7) - 1;
  const months = ["This month", "Next month", "Following month"].map((label, k) => {
    const y = y0 + Math.floor((m0 + k) / 12), m = (m0 + k) % 12;
    const a = `${y}-${String(m + 1).padStart(2, "0")}-01`;
    const b = new Date(Date.UTC(y, m + 1, 0)).toISOString().slice(0, 10);
    const from = a > s.horizon.from ? a : s.horizon.from, to = b < s.horizon.to ? b : s.horizon.to;
    const ws = (s.horizons["2m"] ?? []).filter((w) => { const mon = addDays(s.horizon.from, (w - 1) * 7); return mon <= to && addDays(mon, 5) >= from; });
    const sub = from <= to ? `${MONTHS[m]}: ${fmtDay(from)} to ${fmtDay(to)}${to < b ? " so far" : ""}` : `${MONTHS[m]}: not read yet`;
    return { id: `m${k}`, label, sub, ws: from <= to ? ws : [], get: (c: Clinic, snap: CompetitorSnap) => monthShare(c, snap, a, b),
      was: (c: Clinic, prev: CompetitorSnap) => { const p = prev.clinics.find((x) => x.id === c.id); return p ? monthShare(p, prev, a, b).pct : null; } };
  });
  return { main, months };
}

const readableFor = (s: CompetitorSnap, c: Clinic, ws: number[]) => c.weeks.filter((w) => ws.includes(w.week) && w.openHours > 0).length >= Math.ceil(ws.length / 2);

// The triggers ALFRED raises (at most three). The Sunday run turns the same rules into proposals.
export function competitorActions(s: CompetitorSnap): { title: string; why: string }[] {
  const ours = s.clinics.find((c) => c.ours);
  if (!ours) return [];
  const out: { title: string; why: string }[] = [];
  const two = share(ours, s.horizons["2w"] ?? [1, 2]).pct;
  if (two != null && two >= 90) out.push({ title: "Ask Winchester followers about extra treatment-only sessions, and keep a waiting list", why: `Our next 2 weeks are ${two}% booked online.` });
  const late = ours.weeks.filter((w) => w.week >= 5 && w.week <= 7 && w.busyPct != null && w.busyPct < 40);
  if (late.length) out.push({ title: "Fill the quiet weeks from the chair: rebook at checkout and offer skin courses into them", why: `${late.map((w) => `${w.label} is ${w.busyPct}%`).join(", ")} booked.` });
  const full = s.clinics.filter((c) => !c.ours && (share(c, s.horizons["1m"] ?? [1, 2, 3, 4]).pct ?? 0) >= 95);
  if (full.length) out.push({ title: "Post next available appointments on Google and Instagram this week", why: `${full.map((c) => c.name).join(" and ")} ${full.length === 1 ? "is" : "are"} 95% or more booked for the month. Don't name rivals in posts.` });
  return out.slice(0, 3);
}

function ring(pct: number | null, us: boolean) {
  const R = 36, w = 11, C = 2 * Math.PI * (R - w / 2), v = Math.max(0, Math.min(100, pct ?? 0));
  return `<svg width="84" height="84" viewBox="0 0 84 84" role="img" aria-label="${v}% booked"><circle cx="42" cy="42" r="${R - w / 2}" fill="none" stroke="rgba(239,243,248,.16)" stroke-width="${w}"/>${pct == null ? "" : `<circle cx="42" cy="42" r="${R - w / 2}" fill="none" stroke="${us ? "#A7C0B6" : "#EFF3F8"}" stroke-width="${w}" stroke-linecap="round" stroke-dasharray="${((C * v) / 100).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 42 42)"/>`}</svg>`;
}

function rings(s: CompetitorSnap, prev: CompetitorSnap | null, hz: Hz) {
  const out = s.clinics.map((c) => {
    const sh = hz.get(c, s);
    if (!sh.open && !sh.unknown) return "";
    let change = "";
    if (prev) {
      const was = hz.was(c, prev);
      if (was != null && sh.pct != null) { const d = sh.pct - was; change = d === 0 ? "no change on last Sunday" : `${d > 0 ? "up" : "down"} ${Math.abs(d)} on last Sunday`; }
    }
    const big = sh.pct == null ? "?" : sh.unknown > 0 && sh.high != null && sh.high !== sh.pct ? `${sh.pct}<small>to ${sh.high}%</small>` : `${sh.pct}%`;
    return `<div class="cr${c.ours ? " us" : ""}">${ring(sh.pct, !!c.ours)}<div><h3>${esc(c.ours ? "Abi Peters (us)" : c.name)}</h3><div class="pct">${big}</div><div class="s">${h1(sh.booked)}h booked of ${h1(sh.open)}h${sh.unknown ? `, ${h1(sh.unknown)}h unknown` : ""}${change ? `; ${esc(change)}` : ""}</div></div></div>`;
  }).join("");
  return out || `<p class="seed">No diary read reaches this month yet. The Sunday read covers the next 9 weeks.</p>`;
}

function panel(c: Clinic, ws: number[], maxH: number, i: number) {
  const W = 320, H = 210, L = 28, B = 22, T = 18, bw = (W - L - 6) / ws.length;
  const y = (h: number) => H - B - ((H - B - T) * h) / maxH;
  const ticks = [0, 10, 20, 30, 40, 50].filter((t) => t <= maxH).map((t) => `<line x1="${L}" x2="${W - 4}" y1="${y(t)}" y2="${y(t)}" stroke="#E3E9F0"/><text x="${L - 4}" y="${y(t) + 4}" text-anchor="end" class="tk">${t}h</text>`).join("");
  const bars = ws.map((wk, k) => {
    const w = c.weeks.find((x) => x.week === wk);
    const x = L + k * bw + bw * 0.14, bwi = bw * 0.72;
    const lab = esc(w?.label ?? "");
    if (!w) return "";
    const top = w.openHours + (w.unknownHours || 0);
    const booked = w.busyPct == null ? 0 : (w.openHours * w.busyPct) / 100;
    const txt = w.busyPct == null ? (w.unknownHours ? "?" : w.state === "not yet bookable" ? "n/a" : "closed") : w.unknownHours && w.busyHigh != null && w.busyHigh !== w.busyPct ? `${w.busyPct}-${w.busyHigh}` : `${w.busyPct}%`;
    const short = ws.length > 6 && w.busyPct != null ? String(w.busyPct) : txt;
    return `<g><title>${lab}: ${w.openHours ? `${h1(booked)}h booked of ${h1(w.openHours)}h` : "no measured hours"}${w.unknownHours ? `, ${h1(w.unknownHours)}h with no slots` : ""}</title>
      ${w.unknownHours ? `<rect x="${x}" y="${y(top)}" width="${bwi}" height="${y(w.openHours) - y(top)}" rx="3" fill="url(#hat)"/>` : ""}
      ${w.openHours ? `<rect x="${x}" y="${y(w.openHours)}" width="${bwi}" height="${y(0) - y(w.openHours)}" rx="3" fill="#fff" stroke="#445B72" stroke-dasharray="3 2"/>` : ""}
      ${booked ? `<rect x="${x}" y="${y(booked)}" width="${bwi}" height="${y(0) - y(booked)}" rx="3" fill="${COL[i % COL.length]}"/>` : ""}
      <text x="${x + bwi / 2}" y="${(top ? y(top) : y(0)) - 5}" text-anchor="middle" class="bl">${short}</text>
      <text x="${x + bwi / 2}" y="${H - 6}" text-anchor="middle" class="tk">${ws.length > 6 ? esc((w.label.split(/[- ]/)[0] || "")) : esc(w.label.replace(/-.*? /, " ").replace(/ Jan$| Dec$| Feb$/, (m) => m))}</text></g>`;
  }).join("");
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(c.name)}: offered and booked hours by week"><defs><pattern id="hat" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="#EFF3F8"/><line x1="0" y1="0" x2="0" y2="6" stroke="#9AA8B8" stroke-width="2"/></pattern></defs>${ticks}${bars}</svg>`;
}

const heat = (v: number) => (v >= 85 ? ["#1F2A44", "#fff"] : v >= 60 ? ["#445B72", "#fff"] : v >= 35 ? ["#A7C0B6", "#1F2A44"] : ["#EFF3F8", "#1F2A44"]);

function calendar(c: Clinic, s: CompetitorSnap, ws: number[]) {
  const wd = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const days = c.days ?? [];
  if (!days.length) return `<p class="ms">Read weekly only.</p>`;
  const rows = ws.map((w) => {
    const mon = addDays(s.horizon.from, (w - 1) * 7);
    const cells = wd.map((_, k) => {
      const d = addDays(mon, k);
      const r = days.find((x) => x.date === d);
      if (!r || r.busyPct == null) return `<div class="d off" title="${esc(fmtDay(d))}: ${esc(r?.state ?? "not read")}"></div>`;
      const [bg, fg] = heat(r.busyPct);
      return `<div class="d" style="background:${bg};color:${fg}" title="${esc(fmtDay(d))}: ${r.busyPct}% booked">${r.busyPct}</div>`;
    }).join("");
    return `<div class="w">${esc(fmtDay(mon))}</div>${cells}`;
  }).join("");
  return `<div class="grid"><div></div>${wd.map((d) => `<div class="h">${d}</div>`).join("")}${rows}</div>`;
}

function freeTable(s: CompetitorSnap, ws: number[]) {
  const cs = s.clinics;
  const head = cs.map((c) => `<th class="n">${esc(c.ours ? "Us" : c.name.replace(/ \(.*\)/, "").replace("Winchester Medical Aesthetics", "Winchester Medical").replace("The Aesthetics Bae", "Aesthetics Bae").replace("Chichester Beauty Aesthetics", "Chichester").replace("Jessica Skin Clinic", "Jessica").replace("Sarah Hartfree Medical", "Sarah Hartfree"))}</th>`).join("");
  const tot = cs.map(() => 0);
  const rows = ws.map((wk) => `<tr><th>${esc(cs[0]?.weeks.find((w) => w.week === wk)?.label ?? wk)}</th>${cs.map((c, i) => {
    const w = c.weeks.find((x) => x.week === wk);
    if (!w || !w.openHours) return `<td class="n mt">${w?.unknownHours ? "?" : w?.state === "not yet bookable" ? "n/a" : "closed"}</td>`;
    const free = w.openHours - (w.busyPct == null ? 0 : (w.openHours * w.busyPct) / 100);
    tot[i] += free;
    return `<td class="n">${h1(free)}h</td>`;
  }).join("")}</tr>`).join("");
  return `<div class="sc"><table><thead><tr><th>Week</th>${head}</tr></thead><tbody>${rows}<tr class="tot"><th>Total</th>${tot.map((t) => `<td class="n">${h1(t)}h</td>`).join("")}</tr></tbody></table></div>`;
}

function soWhat(s: CompetitorSnap) {
  const ours = s.clinics.find((c) => c.ours);
  const by = (id: string, hz: string) => { const c = s.clinics.find((x) => x.id === id); return c ? share(c, s.horizons[hz] ?? []).pct : null; };
  const p = (v: number | null) => (v == null ? "n/a" : `${v}%`);
  if (!ours) return "";
  const quiet = ours.weeks.filter((w) => w.week >= 5 && w.busyPct != null && w.busyPct < 30);
  const firstQuiet = quiet[0]?.label;
  return `<p class="verdict">We are short of time to sell, not short of demand. Our online diary is ${p(by("ours", "2w"))} booked for the next two weeks, and the one real risk is ${firstQuiet ? `from ${esc(firstQuiet)}` : "later in the period"}.</p>
  <div class="moves">
    <div class="mv key"><div class="mvn">1</div><div><h3>Demand is bigger than our diary. Add supply now.</h3><p>Our online time is <b>${p(by("ours", "2w"))}</b> booked for the next 2 weeks and <b>${p(by("ours", "1m"))}</b> for the month. Winchester Medical, with the most hours in town, is <b>${p(by("wma", "2w"))}</b> booked, so every enquiry we cannot fit is a booking for them.</p><p class="lever">Lever: ask our Winchester followers if they want extra treatment-only sessions, open the dates that get a yes, and keep a waiting list.</p></div></div>
    <div class="mv"><div class="mvn">2</div><div><h3>We have taken the nurse-led position. Charge for it.</h3><p>Over 2 months we are <b>${p(by("ours", "2m"))}</b> booked against Winchester Medical at <b>${p(by("wma", "2m"))}</b>. Jessica Skin Clinic shows <b>${p(by("jessica", "2m"))}</b>, but many of its days show no slots, so it may be level with us. Dr Victoria, a doctor, is <b>${p(by("drv", "2m"))}</b>.</p><p class="lever">Lever: end founding prices on schedule and raise prices gradually. Microneedling is furthest below the market (see Market).</p></div></div>
    <div class="mv"><div class="mvn">3</div><div><h3>Fill the quiet weeks from the chair, not from ads.</h3><p>${quiet.length ? `${esc(quiet.map((w) => `${w.label} is ${w.busyPct}%`).join(", "))} booked.` : "No week below 30% yet."} Winchester opened on 8 December, so very few patients are due back yet.</p><p class="lever">Lever: rebook every patient before they leave, offer skin courses whose later sessions land in those weeks, give waiting-list patients those dates, and run a Valentine's evening.</p></div></div>
    <div class="mv"><div class="mvn">4</div><div><h3>Win the patients the others cannot fit in.</h3><p>Dr Victoria is <b>${p(by("drv", "1m"))}</b> booked for the next month. The Aesthetics Bae takes bookings until 7.30pm and Chichester until nearly 8pm, while we finish at 5.15pm.</p><p class="lever">Lever: post next available appointments each week, and test demand for an evening session before adding one.</p></div></div>
  </div>`;
}

export function renderCompetitorBoard(snap: CompetitorSnap | null, prev: CompetitorSnap | null): string {
  const s = (snap ?? (SEED as unknown as CompetitorSnap));
  const seeded = !snap;
  const ageD = s.updatedIso ? (Date.now() - Date.parse(s.updatedIso)) / 86400000 : null;
  const ours = s.clinics.find((c) => c.ours);
  const ws2m = s.horizons["2m"] ?? [];
  const o2 = ours ? share(ours, s.horizons["2w"] ?? []).pct : null;
  const o2m = ours ? share(ours, ws2m).pct : null;
  const ahead = s.clinics.filter((c) => !c.ours && readableFor(s, c, ws2m)).filter((c) => o2m != null && (share(c, ws2m).pct ?? 0) > o2m).map((c) => c.name);
  const finding = o2 == null ? "No read yet." : `Read the same way as every rival, our online diary is ${o2}% booked for the next 2 weeks and ${o2m}% over 2 months${ahead.length ? `; only ${ahead.join(" and ")} ${ahead.length === 1 ? "is" : "are"} fuller` : ", the fullest diary read"}. Weeks further out always look emptier because people book late; the change since last Sunday shows the pace.`;
  const acts = competitorActions(s);
  const H = horizons(s), ALL = [...H.main, ...H.months];
  const btn = (h: Hz, on: boolean) => `<button type="button" class="htab${on ? " on" : ""}" data-h="${h.id}" aria-pressed="${on}">${esc(h.label)}<small>${esc(h.sub)}</small></button>`;
  const tabs = H.main.map((h, i) => btn(h, i === 0)).join("");
  const mtabs = H.months.map((h) => btn(h, false)).join("");
  const pane = (hz: string, html: string, cls = "") => `<div data-pane="${hz}" class="${cls}"${hz === "2w" ? "" : " hidden"}>${html}</div>`;
  const maxH = (ws: number[]) => Math.max(40, Math.ceil(Math.max(...s.clinics.flatMap((c) => c.weeks.filter((w) => ws.includes(w.week)).map((w) => w.openHours + (w.unknownHours || 0)))) / 5) * 5);
  const readRows = s.clinics.filter((c) => !c.ours).map((c) => `<tr><th>${esc(c.name)}</th><td>${esc(c.system)}</td><td>${esc(c.service)}</td><td>${esc(c.bookable)}</td><td>${esc(c.publishedHours)}</td><td>${esc(c.onlineHours)}</td></tr>`).join("");

  const body = `<div class="ap">
  <section class="hero"><div class="wrap">
    <p class="brand">Abi Peters Skin Clinic, ALFRED &middot; nurse and doctor led clinics only</p>
    <h1>Competitor diaries</h1>
    <div class="period"><span>Read <b>${esc(s.updated)}</b> from each clinic's public booking page</span><span>Hours checked against published hours</span>${ageD != null && ageD >= 8 ? `<span class="warn">Sunday read missed: figures ${Math.round(ageD)} days old</span>` : ""}</div>
    <div class="tabs" role="group" aria-label="Period">${tabs}</div>
    <div class="tabs months" role="group" aria-label="Calendar month">${mtabs}</div>
    <p class="finding">${esc(finding)}</p>
    ${ALL.map((h) => pane(h.id, rings(s, prev, h), "rings")).join("")}
    ${seeded ? `<p class="seed">First read, taken by hand on 13 December. The Sunday run replaces it; the change since last Sunday appears from the second read.</p>` : ""}
  </div></section>
  <section class="body"><div class="wrap stack">
    ${acts.length ? `<div class="card" id="actions"><h2>This week's actions</h2><p class="lead">Raised by the numbers below, at most three. The Sunday run also raises them in Needs you.</p><ol class="acts">${acts.map((a) => `<li><div><b>${esc(a.title)}</b><span>${esc(a.why)}</span></div></li>`).join("")}</ol></div>` : ""}
    <div class="card" id="sowhat"><h2>So what</h2>${soWhat(s)}</div>
    <div class="card"><h2>Diary consumption by week</h2><p class="lead">Each bar is one week of the hours the clinic offers online. Solid is booked, outline is still free, hatched is a working day with no slots at all, which could be full or closed. Same scale for every clinic. Follows the tab at the top; a month shows every week that touches it.</p>
      ${ALL.map((h) => { const ws = h.ws; if (!ws.length) return pane(h.id, `<p class="ms">Not read yet.</p>`); const m = maxH(ws); return pane(h.id, `<div class="panels">${s.clinics.map((c, i) => `<div class="panel${c.ours ? " us" : ""}"><h3>${esc(c.ours ? "Abi Peters (us)" : c.name)}</h3><div class="s">${esc(c.onlineHours)}</div>${panel(c, ws, m, i)}</div>`).join("")}</div>`); }).join("")}
    </div>
    <div class="card"><h2>Day by day</h2><p class="lead">How full each open day is. Hatched days are closed, not working or show no bookable slots.</p>
      <div class="scale"><span>0%</span><span class="bar"></span><span>100% booked</span></div>
      ${ALL.map((h) => pane(h.id, `<div class="cals">${s.clinics.map((c) => `<div class="cal${c.ours ? " us" : ""}"><h3>${esc(c.ours ? "Abi Peters (us)" : c.name)}</h3>${calendar(c, s, h.ws)}</div>`).join("")}</div>`)).join("")}
    </div>
    <div class="card"><h2>Free hours left to sell</h2><p class="lead">Offered hours less booked hours, by week. Days with no slots are left out.</p>${ALL.map((h) => pane(h.id, freeTable(s, h.ws))).join("")}</div>
    <details class="card"><summary><b>How each diary is read</b></summary>
      <div class="sc"><table><thead><tr><th>Clinic</th><th>System</th><th>Read with</th><th>Bookable online</th><th>Published hours</th><th>Hours used</th></tr></thead><tbody>${readRows}</tbody></table></div>
      <ul>${(s.method ?? []).map((m) => `<li>${esc(m)}</li>`).join("")}${(s.notReadable ?? []).map((n) => `<li>${esc(n.name)}: ${esc(n.why)}.</li>`).join("")}</ul></details>
    <p class="ms">Prices and offers are on Market. Our takings and diary are on the Clinic Board.</p>
  </div></section>
</div>
<script>
document.querySelectorAll('.htab').forEach(function(b){b.addEventListener('click',function(){var h=b.getAttribute('data-h');document.querySelectorAll('.htab').forEach(function(x){var on=x===b;x.classList.toggle('on',on);x.setAttribute('aria-pressed',on?'true':'false');});document.querySelectorAll('[data-pane]').forEach(function(p){p.hidden=p.getAttribute('data-pane')!==h;});try{parent.postMessage({type:'alfred-board-height',height:document.documentElement.scrollHeight},'*');}catch(e){}});});
</script>`;
  return page(body);
}

const CSS = `<style>
*{box-sizing:border-box;min-width:0}
body{margin:0;background:#EFF3F8;color:#1F2A44;font:15px/1.5 Mulish,"Avenir Next","Segoe UI",system-ui,sans-serif}
[hidden]{display:none!important}
.ap .wrap{max-width:1240px;margin:0 auto;padding:clamp(20px,4vw,44px) max(4vw,16px)}
.hero{background:#1F2A44;color:#EFF3F8}
.brand{font-size:13px;color:#A7C0B6;font-weight:600;margin:0 0 8px}
.hero h1{font-family:"Source Serif 4",Georgia,serif;font-weight:600;font-size:clamp(30px,5vw,44px);line-height:1.05;margin:0;color:#fff}
.period{display:flex;flex-wrap:wrap;gap:6px 18px;margin:12px 0 0;font-size:14px;color:#C9D3DF}.period b{color:#fff}.period .warn{color:#F3C7C7;font-weight:700}
.tabs{display:flex;flex-wrap:wrap;gap:8px;margin:16px 0 0}.tabs.months{margin-top:8px}.tabs.months .htab{background:transparent;border-style:dashed}.tabs.months .htab.on{background:#A7C0B6;border-style:solid}
.htab{font:inherit;font-size:14px;font-weight:700;color:#fff;background:rgba(239,243,248,.08);border:1px solid rgba(167,192,182,.45);border-radius:10px;padding:8px 14px;cursor:pointer;display:flex;flex-direction:column;align-items:flex-start;min-height:44px}
.htab small{font-weight:400;font-size:12px;color:#C9D3DF}.htab.on{background:#A7C0B6;border-color:#A7C0B6;color:#1F2A44}.htab.on small{color:#1F2A44}
.finding{font-size:clamp(16px,2vw,19px);max-width:70ch;margin:16px 0 0;color:#fff}
.rings{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr));gap:12px;margin-top:20px}
.cr{display:grid;grid-template-columns:84px minmax(0,1fr);gap:12px;align-items:center;background:rgba(239,243,248,.06);border:1px solid rgba(167,192,182,.35);border-radius:12px;padding:12px}
.cr.us{background:rgba(167,192,182,.16);border-color:#A7C0B6}
.cr h3{margin:0;font-size:14px;color:#fff}.cr .pct{font-family:"Source Serif 4",Georgia,serif;font-size:30px;line-height:1.05;color:#fff}.cr .pct small{font-size:14px;margin-left:6px;color:#C9D3DF}.cr .s{font-size:12.5px;color:#C9D3DF}
.seed{font-size:13px;color:#C9D3DF;margin:14px 0 0}
.stack{display:grid;gap:18px}
.card{background:#fff;border:1px solid #D5DDE7;border-radius:14px;padding:clamp(16px,2.4vw,24px)}
.card h2{font-family:"Source Serif 4",Georgia,serif;font-weight:600;font-size:clamp(22px,3vw,28px);margin:0 0 6px}
.lead{color:#445B72;margin:0 0 14px;max-width:80ch}
.acts{margin:0;padding:0;list-style:none;display:grid;gap:10px;counter-reset:a}
.acts li{display:grid;grid-template-columns:36px minmax(0,1fr);gap:12px;background:#EFF3F8;border-radius:12px;padding:14px}
.acts li::before{counter-increment:a;content:counter(a);width:32px;height:32px;border-radius:50%;background:#1F2A44;color:#fff;display:flex;align-items:center;justify-content:center;font-weight:700}
.acts b{display:block}.acts span{font-size:14px;color:#445B72}
.verdict{font-family:"Source Serif 4",Georgia,serif;font-size:clamp(19px,2.3vw,24px);line-height:1.25;margin:4px 0 16px;max-width:62ch}
.moves{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:14px}
.mv{display:grid;grid-template-columns:40px minmax(0,1fr);gap:12px;background:#EFF3F8;border-radius:12px;padding:16px}
.mv.key{background:#1F2A44}.mv.key h3,.mv.key p,.mv.key b{color:#fff}.mv.key .lever{border-top-color:rgba(167,192,182,.5)}
.mvn{width:36px;height:36px;border-radius:50%;background:#A7C0B6;color:#1F2A44;font-weight:700;display:flex;align-items:center;justify-content:center}
.mv h3{margin:4px 0 8px;font-size:16px}.mv p{margin:0 0 8px;font-size:14px;color:#445B72}.mv b{color:#1F2A44}.lever{border-top:1px solid #C9D3DF;padding-top:8px;font-weight:600}
.panels{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:12px}
.panel{border:1px solid #D5DDE7;border-radius:12px;padding:12px 12px 4px}.panel.us{border:2px solid #1F2A44}
.panel h3,.cal h3{margin:0;font-size:14px}.panel .s{font-size:12px;color:#445B72;min-height:2.4em}
.panel svg{display:block;width:100%;height:auto}.tk{font-size:10px;fill:#445B72}.bl{font-size:11px;font-weight:700;fill:#1F2A44}
.scale{display:flex;align-items:center;gap:8px;font-size:12px;color:#445B72;margin:0 0 12px}.scale .bar{width:150px;height:10px;border-radius:5px;background:linear-gradient(90deg,#EFF3F8,#A7C0B6 50%,#445B72 75%,#1F2A44)}
.cals{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,250px),1fr));gap:12px}
.cal{border:1px solid #D5DDE7;border-radius:12px;padding:12px}.cal.us{border:2px solid #1F2A44}
.grid{display:grid;grid-template-columns:48px repeat(6,minmax(0,1fr));gap:3px;margin-top:8px;font-variant-numeric:tabular-nums}
.grid .h,.grid .w{font-size:11px;color:#445B72;text-align:center}.grid .w{text-align:left;align-self:center}
.grid .d{height:26px;border-radius:5px;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:700}
.grid .d.off{background:repeating-linear-gradient(135deg,#fff 0 4px,#E6EBF1 4px 6px)}
.sc{overflow-x:auto}table{border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums}
th,td{padding:8px 6px;text-align:left;border-bottom:1px solid #D5DDE7;font-size:13.5px}thead th{font-size:12px;color:#445B72;background:#EFF3F8}
td.n,th.n{text-align:right;white-space:nowrap}td.mt{color:#9AA8B8}tr.tot td,tr.tot th{font-weight:700;border-top:2px solid #1F2A44}
details summary{cursor:pointer}details ul{color:#445B72;font-size:14px}.ms{font-size:12.5px;color:#445B72}
</style>`;

function page(body: string) {
  return `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>Competitor diaries</title><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Mulish:wght@400;600;700&family=Source+Serif+4:opsz,wght@8..60,500;8..60,600&display=swap">${CSS}</head><body>${body}</body></html>`;
}
