// Collection times for the "your skincare is ready" email (owner, 18 Dec 2026), read live from
// Abi's diary in ANS: her weekly rota plus one-off changes (extra days open, closures such as
// Christmas). A day runs from her morning start to her afternoon finish.
import { callMcpTool } from "./mcp-call";

const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const CLINIC = { winchester: { practitioner: 15471, clinicId: 22893 }, bedhampton: { practitioner: 17003, clinicId: 21718 } };

const nice = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  const ap = h >= 12 ? "pm" : "am";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return m ? `${h12}:${String(m).padStart(2, "0")}${ap}` : `${h12}${ap}`;
};
const ymd = (s: string | null | undefined) => (s ? String(s).slice(0, 10) : "");

export async function collectionTimes(clinic: "winchester" | "bedhampton", days = 21): Promise<string[]> {
  const c = CLINIC[clinic];
  const a: any = await callMcpTool("ans", "ans_read", { path: `/settings/practitioner-availability-json/${c.practitioner}` });
  const week = a?.weeks?.[0];
  const exceptions: any[] = (a?.exceptions ?? []).filter((e: any) => !e.clinic_id || e.clinic_id === c.clinicId);
  const out: string[] = [];
  const start = new Date();
  start.setUTCDate(start.getUTCDate() + 1);
  for (let i = 0; i < days; i++) {
    const d = new Date(start); d.setUTCDate(start.getUTCDate() + i);
    const iso = d.toISOString().slice(0, 10);
    const day = DAYS[d.getUTCDay()];
    let from: string | null = null, to: string | null = null;
    if (week && String(week[`${day}_not_available`]) !== "1") {
      from = week[`${day}_from`] || null;
      to = (week[`${day}_pm_from`] && week[`${day}_pm_to`]) ? week[`${day}_pm_to`] : week[`${day}_to`] || null;
    }
    // One-off changes win over the rota.
    const closed = exceptions.some((e) => e.type === 3 && e.marks_not_available && ymd(e.range_from) <= iso && iso <= ymd(e.range_to));
    const extra = exceptions.find((e) => e.type === 1 && ymd(e.specific_date) === iso);
    if (extra) { from = extra.from_time; to = extra.to_time; }
    if (closed) { from = null; to = null; }
    if (from && to) out.push(`${d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })}, ${nice(from)} to ${nice(to)}`);
  }
  return out;
}
