// Competitor Diaries: how much of each nurse or doctor led rival's online diary is already booked,
// against ours, for the next 2 weeks, month and 2 months. Built from the latest "competitors" board
// snapshot (abi-peters-skin-clinic/ops/competitors/competitors.json, read every Sunday at 17:10 from
// public booking pages) and the one before it, for the change since last Sunday. Prices and offers
// stay on Market; our own takings and capacity stay on the Clinic Board and the Capacity review.
import HEAD from "./ads-board-head.html";
import SEED from "./competitors-seed.json";

interface Week { week: number; label: string; openHours: number; busyPct: number | null; unknownHours: number; busyHigh: number | null; state: string }
interface Clinic { id: string; name: string; ours?: boolean; town: string; lead: string; system: string; service: string; bookable: string; publishedHours: string; onlineHours: string; status: string; carriedFrom?: string | null; note?: string; weeks: Week[] }
export interface CompetitorSnap { updated: string; updatedIso: string; readDate: string; weekOf: string; horizon: { from: string; to: string }; horizons: Record<string, number[]>; clinics: Clinic[]; notReadable?: { name: string; why: string }[]; method?: string[] }

const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const HZ: { id: string; label: string }[] = [{ id: "2w", label: "Next 2 weeks" }, { id: "1m", label: "Next month" }, { id: "2m", label: "Next 2 months" }];
const fmtDay = (ymd: string) => new Date(ymd + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

// Booked share over a set of weeks, measured hours only, with the range if unknown days were full.
function share(c: Clinic, weeks: number[]) {
  const ws = c.weeks.filter((w) => weeks.includes(w.week));
  const open = ws.reduce((s, w) => s + w.openHours, 0);
  const booked = ws.reduce((s, w) => s + (w.busyPct == null ? 0 : (w.openHours * w.busyPct) / 100), 0);
  const unknown = ws.reduce((s, w) => s + (w.unknownHours || 0), 0);
  return {
    open, booked, unknown,
    pct: open ? Math.round((100 * booked) / open) : null,
    high: open + unknown ? Math.round((100 * (booked + unknown)) / (open + unknown)) : null,
  };
}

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

function bars(s: CompetitorSnap, prev: CompetitorSnap | null, hz: string) {
  const weeks = s.horizons[hz] ?? [];
  const rows = s.clinics.map((c) => {
    const sh = share(c, weeks);
    let change = "";
    const p = prev?.clinics.find((x) => x.id === c.id);
    if (p) {
      // Same calendar weeks in last Sunday's read: it was one week further out.
      const pw = weeks.map((w) => w + 1).filter((w) => p.weeks.some((x) => x.week === w));
      const was = pw.length ? share(p, pw).pct : null;
      if (was != null && sh.pct != null) { const d = sh.pct - was; change = d === 0 ? "no change" : `${d > 0 ? "up" : "down"} ${Math.abs(d)}`; }
    }
    return { c, sh, change };
  }).filter((r) => r.sh.open > 0 || r.sh.unknown > 0)
    .sort((a, b) => (b.sh.pct ?? -1) - (a.sh.pct ?? -1));
  return rows.map(({ c, sh, change }) => {
    const w = sh.pct ?? 0;
    const range = sh.unknown > 0 && sh.high != null && sh.high !== sh.pct ? `${sh.pct ?? 0} to ${sh.high}%` : `${sh.pct ?? "n/a"}%`;
    return `<li class="cb-row${c.ours ? " us" : ""}"><div class="cb-name"><b>${esc(c.name)}</b><em>${esc(c.town)}, ${esc(c.lead.toLowerCase())}</em></div>
      <div class="cb-track" role="img" aria-label="${esc(c.name)} ${esc(range)} booked"><i style="width:${w}%"></i>${sh.unknown > 0 && sh.high != null ? `<s style="left:${w}%;width:${Math.max(0, sh.high - w)}%"></s>` : ""}</div>
      <div class="cb-val"><b>${esc(range)}</b><em>${Math.round(sh.booked)} of ${Math.round(sh.open)} h${change ? `; ${esc(change)} on last Sunday` : ""}</em></div></li>`;
  }).join("");
}

function grid(s: CompetitorSnap) {
  const weeks = s.horizons["2m"] ?? [];
  const head = weeks.map((w) => `<th>${esc(s.clinics[0]?.weeks.find((x) => x.week === w)?.label ?? w)}</th>`).join("");
  const body = s.clinics.map((c) => `<tr${c.ours ? ' class="us"' : ""}><th>${esc(c.name)}</th>${weeks.map((w) => {
    const x = c.weeks.find((y) => y.week === w);
    if (!x || (x.busyPct == null && !x.unknownHours)) return `<td class="off">${x?.state === "not yet bookable" ? "not open" : "closed"}</td>`;
    if (x.busyPct == null) return `<td class="unk">?</td>`;
    const v = x.busyPct;
    const bg = v >= 85 ? "#1F2A44" : v >= 60 ? "#445B72" : v >= 35 ? "#A7C0B6" : "#EFF3F8";
    const fg = v >= 60 ? "#fff" : "#1F2A44";
    return `<td style="background:${bg};color:${fg}">${v}${x.unknownHours && x.busyHigh != null && x.busyHigh !== v ? "+" : ""}</td>`;
  }).join("")}</tr>`).join("");
  return `<div class="cb-scroll"><table class="cb-grid"><thead><tr><th>% booked, by week</th>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
}

export function renderCompetitorBoard(snap: CompetitorSnap | null, prev: CompetitorSnap | null): string {
  const s = (snap ?? (SEED as unknown as CompetitorSnap));
  const seeded = !snap;
  const ageD = s.updatedIso ? (Date.now() - Date.parse(s.updatedIso)) / 86400000 : null;
  const fresh = ageD == null ? "" : `<span class="pill ${ageD < 8 ? "good" : ageD < 15 ? "warn" : "bad"}">Read ${esc(s.updated)}${ageD >= 8 ? ", Sunday read missed" : ""}</span>`;
  const ours = s.clinics.find((c) => c.ours);
  const o2 = ours ? share(ours, s.horizons["2w"] ?? []).pct : null;
  const o2m = ours ? share(ours, s.horizons["2m"] ?? []).pct : null;
  // Only rivals whose diary was readable for most of the 2 months count towards the verdict.
  const rivals2m = s.clinics.filter((c) => !c.ours && c.weeks.filter((w) => (s.horizons["2m"] ?? []).includes(w.week) && w.openHours > 0).length >= Math.ceil((s.horizons["2m"] ?? []).length / 2)).map((c) => ({ c, p: share(c, s.horizons["2m"] ?? []).pct ?? 0 })).sort((a, b) => b.p - a.p);
  const ahead = rivals2m.filter((r) => o2m != null && r.p > o2m).map((r) => r.c.name);
  const verdict = o2 == null ? "No read yet" : `We are ${o2}% booked for the next 2 weeks and ${o2m}% over 2 months${ahead.length ? `; only ${ahead.join(" and ")} ${ahead.length === 1 ? "is" : "are"} fuller` : ", the fullest diary read"}.`;
  const acts = competitorActions(s);
  const tabs = HZ.map((h, i) => `<button type="button" class="cb-tab${i === 0 ? " on" : ""}" data-h="${h.id}" aria-pressed="${i === 0}">${esc(h.label)}<small>${esc(fmtDay(s.horizon.from))} to ${esc(h.id === "2w" ? fmtDay(addDays(s.horizon.from, 13)) : h.id === "1m" ? fmtDay(addDays(s.horizon.from, 27)) : fmtDay(s.horizon.to))}</small></button>`).join("");
  const panes = HZ.map((h, i) => `<ol class="cb-bars" data-pane="${h.id}"${i === 0 ? "" : " hidden"}>${bars(s, prev, h.id)}</ol>`).join("");
  const read = s.clinics.filter((c) => !c.ours).map((c) => `<tr><th>${esc(c.name)}</th><td>${esc(c.system)}</td><td>${esc(c.service)}</td><td>${esc(c.bookable)}</td><td>${esc(c.publishedHours)}</td><td>${esc(c.onlineHours)}</td></tr>`).join("");
  const body = `<div class="board">
  <div class="head"><div style="display:grid;gap:6px"><span class="eyebrow">Abi Peters Skin Clinic &middot; Competitor diaries &middot; nurse and doctor led clinics only</span>
    <h1>Competitor diaries</h1>
    <p>How much of each rival's online diary is already booked, against ours. Read from public booking pages every Sunday evening, ready for Monday.</p></div>
    <div class="tag" style="display:grid;gap:6px;justify-items:end"><span class="verdict"><i class="dot"></i>${esc(verdict)}</span>${fresh}</div></div>
  ${seeded ? `<p class="muted-s">First read, taken by hand on 13 December. The Sunday run replaces it, and the change since last Sunday appears from the second read.</p>` : ""}
  ${acts.length ? `<div class="card"><span class="q">Raised by this read</span><h2>This week's actions</h2><ol class="cb-acts">${acts.map((a) => `<li><b>${esc(a.title)}</b><span>${esc(a.why)}</span></li>`).join("")}</ol><p class="muted-s">The Sunday run also raises these as proposals, so they appear in Needs you and the brief.</p></div>` : ""}
  <div class="card"><span class="q">Share of online time already booked</span><h2>Who is filling</h2>
    <div class="cb-tabs" role="group" aria-label="Period">${tabs}</div>
    ${panes}
    <p class="muted-s">The pale band is days with no slots at all, which could be full or closed, so the figure is a range. Weeks further out always look emptier because people book late.</p></div>
  <div class="card"><span class="q">Week by week</span><h2>% booked in each week</h2>${grid(s)}<p class="muted-s">? means no slots that week (full or closed); + means some days had none.</p></div>
  <details class="card"><summary><b>How each diary is read</b></summary>
    <div class="cb-scroll"><table class="cb-read"><thead><tr><th>Clinic</th><th>System</th><th>Read with</th><th>Bookable online</th><th>Published hours</th><th>Hours used</th></tr></thead><tbody>${read}</tbody></table></div>
    <ul class="muted-s">${(s.method ?? []).map((m) => `<li>${esc(m)}</li>`).join("")}${(s.notReadable ?? []).map((n) => `<li>${esc(n.name)}: ${esc(n.why)}.</li>`).join("")}</ul></details>
  <p class="muted-s">Prices and offers are on Market. Our takings and diary are on the Clinic Board.</p>
</div>
<script>
document.querySelectorAll('.cb-tab').forEach(function(b){b.addEventListener('click',function(){var h=b.getAttribute('data-h');document.querySelectorAll('.cb-tab').forEach(function(x){var on=x===b;x.classList.toggle('on',on);x.setAttribute('aria-pressed',on?'true':'false');});document.querySelectorAll('[data-pane]').forEach(function(p){p.hidden=p.getAttribute('data-pane')!==h;});try{parent.postMessage({type:'alfred-board-height',height:document.documentElement.scrollHeight},'*');}catch(e){}});});
</script>`;
  return page(body);
}

function addDays(ymd: string, n: number) { const d = new Date(ymd + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }

const CSS = `<style>
.cb-tabs{display:flex;flex-wrap:wrap;gap:8px;margin:6px 0 14px}
.cb-tab{font:inherit;font-weight:700;font-size:.85rem;min-height:44px;padding:6px 14px;border-radius:999px;border:1px solid var(--line);background:var(--sheet);color:var(--ink);cursor:pointer;display:flex;flex-direction:column;align-items:flex-start}
.cb-tab small{font-weight:400;font-size:.75rem;color:var(--muted)}
.cb-tab.on{background:var(--ink);color:#fff;border-color:var(--ink)}.cb-tab.on small{color:#C9D3DF}
.cb-bars[hidden]{display:none}
.cb-bars{list-style:none;margin:0;padding:0;display:grid;gap:10px}
.cb-row{display:grid;grid-template-columns:minmax(0,190px) minmax(0,1fr) minmax(0,150px);gap:12px;align-items:center}
.cb-name b{display:block;font-size:.9rem}.cb-name em,.cb-val em{display:block;font-style:normal;font-size:.75rem;color:var(--muted)}
.cb-val b{font-variant-numeric:tabular-nums}
.cb-track{position:relative;height:16px;border-radius:8px;background:var(--panel);overflow:hidden}
.cb-track i{position:absolute;left:0;top:0;bottom:0;background:var(--slate);border-radius:8px}
.cb-track s{position:absolute;top:0;bottom:0;background:repeating-linear-gradient(45deg,var(--panel) 0 3px,var(--line) 3px 5px)}
.cb-row.us .cb-track i{background:var(--ink)}.cb-row.us .cb-name b{color:var(--ink)}
.cb-acts{margin:0;padding-left:20px;display:grid;gap:8px}.cb-acts b{display:block}.cb-acts span{color:var(--muted);font-size:.85rem}
.cb-scroll{overflow-x:auto}
.cb-grid,.cb-read{border-collapse:collapse;width:100%;font-size:.8rem;font-variant-numeric:tabular-nums}
.cb-grid th,.cb-grid td,.cb-read th,.cb-read td{padding:6px;border-bottom:1px solid var(--line);text-align:left}
.cb-grid td{text-align:center;font-weight:700;min-width:44px}.cb-grid td.off{color:var(--muted);font-weight:400;font-size:.7rem}.cb-grid td.unk{color:var(--muted)}
.cb-grid tr.us th{color:var(--ink);font-weight:800}
@media (max-width:640px){.cb-row{grid-template-columns:minmax(0,1fr) auto}.cb-track{grid-column:1/-1;order:3}}
</style>`;

function page(body: string) {
  return `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">${HEAD.replace("<title>Winchester Ads Board</title>", "<title>Competitor diaries</title>")}${CSS}</head><body>${body}</body></html>`;
}
