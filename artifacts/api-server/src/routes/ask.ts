// ALFRED "Ask" box on Today (owner, 18 Dec 2026). Abi or David types a question
// ("how much is the founders price for cheek filler 1ml?") and gets a short answer
// drawn from the knowledge pack (src/knowledge/ask-knowledge.md, built from the
// website repo by scripts/build-ask-knowledge.mts) plus live ALFRED data: the
// menu and competitor prices. The pack sits in a cached system block, so repeat
// questions are cheap.
import { Router } from "express";
import { anthropic } from "@workspace/integrations-anthropic-ai";
import { db, treatmentsTable, competitorPricesTable, competitorsTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import knowledge from "../knowledge/ask-knowledge.md";
import { callMcpTool, mcpUrl } from "../lib/mcp-call";
import { planApi } from "../lib/plan-app";

const router = Router();
const MODEL = "claude-opus-4-8";

const RULES = `You are ALFRED's Ask box for Abi Peters Skin Clinic (nurse-led; Winchester at 9A Jewry Street, and Bedhampton). Abi (the nurse prescriber) and David (Operations Director) ask quick questions between patients, usually on a phone.

Answer from the knowledge pack and the live ALFRED data below, nothing else.
- Lead with the answer in one line, the figure first (for example "Founders: £255. Usual: £300."). Then at most three short lines of detail if they help. No preamble.
- Prices: say which list (Winchester founders, Winchester usual, Bedhampton). If the question does not name a clinic or list, give all that apply. Founders are anyone who booked a consultation, skin analysis or treatment at either clinic before 8 December 2026 (their Winchester diary appointments start FOUNDER).
- If the pack does not hold the answer, say so plainly in one line and say where to check (ANS, the plan app, or ask David). Never guess a price, a dose or a clinical fact.
- Clinical questions: answer only from the treatment pages and FAQs, and point to the IFU or Abi's training for anything beyond them.
- This is internal, so prescription-only medicine prices may be quoted, but remind the user they must never go in public copy if the question is about marketing.
- British English. Never use em dashes or en dashes. Plain text, no markdown headings, no tables.

BOOKING AND EMAILING (owner, 18 Dec 2026). You can look up patients, free times and the diary in ANS with your tools, and you can PROPOSE a booking or an email. You never book or send yourself: propose_booking and propose_email put a card on screen with a Confirm button, and only the person tapping it books or sends.
- Booking flow: find the patient (find_patient, then patient_details for the one you mean; if several match, ask which). Find the treatment id with list_treatments (Winchester filler items are the ones marked "(Winchester)"; a free consultation or skin analysis is 413845, 45 minutes, type 0). Offer real free times from free_slots (Winchester unless told otherwise; Tuesday to Saturday). When they pick one, call propose_booking with exactly that time.
- New patient: if find_patient finds nobody, ask for first name, surname, mobile, email and date of birth (and gender if they want it recorded), then propose_booking with new_patient filled in. Never invent any detail.
- If the patient was a founder (booked at either clinic before 8 December 2026: an appointment or note in patient_details from before then), set founder true so the diary note starts FOUNDER.
- Emails go from the clinic mailbox, with replies to abi@abipetersaesthetics.co.uk, to the patient's email from ANS. Write as Abi would on her phone: warm, short, first name, dates as "Tuesday 12 January at 10am", signed "Abi" then "Abi Peters Skin Clinic". Never name or price a prescription-only medicine in an email (say "anti-wrinkle treatment"), no claims, no discounts as percentages. Show the full email in propose_email; the person confirms the exact text.
- After proposing, say one line such as "Tap Book it to confirm." Do not claim anything is booked or sent until the system tells you it was confirmed.`;

async function liveData(): Promise<string> {
  try {
    const menu = await db.select().from(treatmentsTable);
    const comp = await db
      .select({ name: competitorsTable.name, key: competitorPricesTable.treatmentKey, price: competitorPricesTable.priceGbp, q: competitorPricesTable.priceQualifier, date: competitorPricesTable.capturedDate })
      .from(competitorPricesTable)
      .innerJoin(competitorsTable, eq(competitorsTable.id, competitorPricesTable.competitorId));
    const m = menu
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((t) => `- ${t.displayName} [${t.key}]: Winchester ${t.priceWinchester ?? "-"}, Bedhampton ${t.priceBedhampton ?? "-"}${t.courseSize ? `, course of ${t.courseSize}: Winchester ${t.coursePriceWinchester ?? "-"}, Bedhampton ${t.coursePriceBedhampton ?? "-"}` : ""}${t.productCostEstimateGbp != null ? `, stock cost ${t.productCostEstimateGbp} ex VAT` : ""}${t.isPom ? " (POM)" : ""}${t.description ? `. Notes: ${t.description}` : ""}`)
      .join("\n");
    const c = comp.map((r) => `- ${r.name}: ${r.key} ${r.q === "poa" ? "price on application" : `${r.q === "from" ? "from " : ""}£${r.price}`} (${r.date || "undated"})`).join("\n");
    return `LIVE ALFRED DATA (usual prices; the pack's price lists win if they differ)\n\nOur menu, with market notes:\n${m}\n\nCompetitor prices (${comp.length} rows):\n${c || "none recorded"}`;
  } catch (e: any) {
    return `LIVE ALFRED DATA unavailable: ${e?.message ?? e}`;
  }
}

type Pending =
  | { kind: "booking"; id: string; summary: string; client_id?: number; new_patient?: any; patient_name: string; clinic: "winchester" | "bedhampton"; date: string; time: string; length: number; appointment_type: 0 | 1; treatment_ids: number[]; treatment_names?: string; founder?: boolean }
  | { kind: "email"; id: string; summary: string; to: string; patient_name: string; subject: string; body: string };

const TOOLS: any[] = [
  { name: "find_patient", description: "Search ANS patients by name, phone or email. Returns id, name and contact number.", input_schema: { type: "object", properties: { query: { type: "string" } }, required: ["query"] } },
  { name: "patient_details", description: "One ANS patient record as text: contact details, date of birth, appointments past and future, notes.", input_schema: { type: "object", properties: { client_id: { type: "number" } }, required: ["client_id"] } },
  { name: "list_treatments", description: "Every ANS treatment with id, category, price and length in minutes.", input_schema: { type: "object", properties: {} } },
  { name: "free_slots", description: "Free online start times for a treatment, day by day, between two dates (at most 21 days).", input_schema: { type: "object", properties: { from: { type: "string", description: "YYYY-MM-DD" }, to: { type: "string", description: "YYYY-MM-DD" }, treatment_id: { type: "number" }, clinic: { type: "string", enum: ["winchester", "bedhampton"] } }, required: ["from", "to", "treatment_id"] } },
  { name: "diary", description: "Diary entries between two dates (both clinics), to check a patient's existing bookings or clashes.", input_schema: { type: "object", properties: { from: { type: "string" }, to: { type: "string" } }, required: ["from", "to"] } },
  { name: "propose_booking", description: "Put a booking on screen for the person to confirm. Nothing is booked until they tap it.", input_schema: { type: "object", properties: {
      client_id: { type: "number", description: "ANS patient id; leave out for a new patient" },
      new_patient: { type: "object", properties: { first_name: { type: "string" }, surname: { type: "string" }, mobile: { type: "string" }, email: { type: "string" }, dob: { type: "string", description: "YYYY-MM-DD" }, gender: { type: "string", enum: ["female", "male", "non-binary", "prefer not to say"] } }, required: ["first_name", "surname", "mobile", "email", "dob"] },
      patient_name: { type: "string" }, clinic: { type: "string", enum: ["winchester", "bedhampton"] }, date: { type: "string", description: "YYYY-MM-DD" }, time: { type: "string", description: "HH:MM" },
      length: { type: "number", description: "minutes" }, appointment_type: { type: "number", enum: [0, 1], description: "0 consultation, 1 treatment" },
      treatment_ids: { type: "array", items: { type: "number" } }, treatment_names: { type: "string" }, founder: { type: "boolean" } },
    required: ["patient_name", "clinic", "date", "time", "length", "appointment_type", "treatment_ids"] } },
  { name: "propose_email", description: "Put an email on screen for the person to confirm before it is sent (replies go to abi@). Nothing is sent until they tap it.", input_schema: { type: "object", properties: { to: { type: "string" }, patient_name: { type: "string" }, subject: { type: "string" }, body: { type: "string", description: "Plain text, complete, signed off" } }, required: ["to", "patient_name", "subject", "body"] } },
];

const dmy = (iso: string) => { const [y, m, d] = iso.split("-").map(Number); return `${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}/${y}`; };
const dayName = (iso: string) => new Date(iso + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const clean = (t: string) => t.replace(/[\u2013\u2014]/g, ", ");

async function runTool(name: string, input: any, pending: Pending[]): Promise<string> {
  switch (name) {
    case "find_patient": return JSON.stringify(await callMcpTool("ans", "search_patients", { query: String(input.query) }));
    case "patient_details": {
      const r = await callMcpTool("ans", "ans_read", { path: `/clients/${Number(input.client_id)}` });
      const text = typeof r === "string" ? r : r.text ?? JSON.stringify(r);
      return String(text).replace(/Your browser isn't supported[\s\S]*?latest version\.?/, "").slice(0, 6000);
    }
    case "list_treatments": return JSON.stringify((await callMcpTool("ans", "list_treatments", {})).map((t: any) => ({ id: t.id, name: t.name, category: t.category, price: t.price, minutes: t.minutes })));
    case "free_slots": {
      const out: Record<string, string[]> = {};
      const from = new Date(input.from + "T12:00:00Z"), to = new Date(input.to + "T12:00:00Z");
      for (let d = new Date(from), n = 0; d <= to && n < 21; d.setUTCDate(d.getUTCDate() + 1), n++) {
        const iso = d.toISOString().slice(0, 10);
        const r = await callMcpTool("ans", "get_availability", { date: iso, treatment_id: Number(input.treatment_id), clinic: input.clinic ?? "winchester", practitioner_id: input.clinic === "bedhampton" ? 17003 : 15471 });
        const times = (Array.isArray(r) ? r.flat() : []).map((x: any) => x?.start).filter(Boolean);
        if (times.length) out[`${dayName(iso)} (${iso})`] = times;
      }
      return Object.keys(out).length ? JSON.stringify(out) : "No free times in that range.";
    }
    case "diary": return JSON.stringify(await callMcpTool("ans", "list_appointments", { from: input.from, to: input.to }));
    case "propose_booking": {
      const id = `b${Date.now()}`;
      const when = `${dayName(input.date)} at ${input.time}`;
      pending.push({ kind: "booking", id, ...input, summary: `Book ${input.patient_name}${input.new_patient ? " (new patient)" : ""}: ${input.treatment_names ?? "appointment"}, ${when}, ${input.clinic === "bedhampton" ? "Bedhampton" : "Winchester"}, ${input.length} min. ANS sends the confirmation email.` });
      return "Shown on screen with a Book it button. Not booked until the person taps it.";
    }
    case "propose_email": {
      const id = `e${Date.now()}`;
      pending.push({ kind: "email", id, to: input.to, patient_name: input.patient_name, subject: clean(input.subject), body: clean(input.body), summary: `Email ${input.patient_name} (replies to abi@)` });
      return "Shown on screen with a Send button. Not sent until the person taps it.";
    }
  }
  return "Unknown tool.";
}

router.post("/ask", async (req, res) => {
  const question = String(req.body?.question ?? "").trim().slice(0, 1000);
  const history = Array.isArray(req.body?.history) ? req.body.history.slice(-10) : [];
  if (!question) return res.status(400).json({ error: "Type a question first." });
  try {
    const live = await liveData();
    const messages: any[] = [
      ...history
        .filter((h: any) => (h?.role === "user" || h?.role === "assistant") && typeof h?.content === "string")
        .map((h: any) => ({ role: h.role, content: String(h.content).slice(0, 4000) })),
      { role: "user", content: `${question}\n\n(Today is ${new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Europe/London" })}.)` },
    ];
    const canAct = !!mcpUrl("ans");
    const pending: Pending[] = [];
    let answer = "";
    for (let turn = 0; turn < 12; turn++) {
      const r: any = await anthropic.messages.create({
        model: MODEL,
        max_tokens: 2000,
        system: [
          { type: "text", text: RULES },
          { type: "text", text: `KNOWLEDGE PACK\n\n${knowledge}`, cache_control: { type: "ephemeral" } },
          { type: "text", text: live + (canAct ? "" : "\n\nANS tools are not connected yet (ANS_MCP_URL missing): say bookings and emails will work once David adds the connector keys on Render.") },
        ],
        messages,
        ...(canAct ? { tools: TOOLS } : {}),
      });
      messages.push({ role: "assistant", content: r.content });
      const uses = r.content.filter((b: any) => b.type === "tool_use");
      if (!uses.length) { answer = r.content.filter((b: any) => b.type === "text").map((b: any) => b.text).join("\n"); break; }
      const results = [];
      for (const u of uses) {
        let out: string;
        try { out = await runTool(u.name, u.input, pending); } catch (e: any) { out = `Error: ${e?.message ?? e}`; }
        results.push({ type: "tool_result", tool_use_id: u.id, content: out.slice(0, 20000) });
      }
      messages.push({ role: "user", content: results });
    }
    res.json({ answer: clean(answer).trim() || "No answer came back. Try rewording the question.", pending });
  } catch (e: any) {
    res.status(500).json({ error: e?.message ?? "The Ask box failed." });
  }
});

// The only place ALFRED books or emails: the person tapped Book it or Send on a proposed card.
router.post("/ask/confirm", async (req, res) => {
  const a = req.body?.action as Pending | undefined;
  try {
    if (a?.kind === "booking") {
      const winchester = a.clinic !== "bedhampton";
      if (!/^\d{4}-\d{2}-\d{2}$/.test(a.date) || !/^\d{2}:\d{2}$/.test(a.time) || !Array.isArray(a.treatment_ids) || !a.treatment_ids.length) throw new Error("The booking is missing a date, time or treatment.");
      let clientId = Number(a.client_id) || 0;
      if (!clientId) {
        const p = a.new_patient;
        if (!p?.first_name || !p?.surname || !p?.mobile || !p?.email || !/^\d{4}-\d{2}-\d{2}$/.test(p?.dob ?? "")) throw new Error("A new patient needs first name, surname, mobile, email and date of birth.");
        const found = await callMcpTool("ans", "search_patients", { query: p.email });
        if (Array.isArray(found) && found.length) throw new Error(`ANS already has a patient with that email (${found[0].name}). Ask again and I'll use that record.`);
        const [y, m, d] = p.dob.split("-").map(Number);
        const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
        const gender = { female: "1", male: "0", "non-binary": "2" }[String(p.gender ?? "").toLowerCase()] ?? "4";
        await callMcpTool("ans", "ans_write", { method: "POST", path: "/clients", summary: `Create patient ${p.first_name} ${p.surname} from ALFRED Ask`, form: {
          firstname: p.first_name, surname: p.surname, telephone: p.mobile, email: p.email, dob_day: String(d), dob_month: months[m - 1], dob_year: String(y),
          address_line_1: "", address_line_2: "", address_line_3: "", county: "", postcode: "", gender, marketing: "0", preferred_contact_method: "0",
          clinic_id: winchester ? "22893" : "21718", find_us: "7", friends_name: "" } });
        const again = await callMcpTool("ans", "search_patients", { query: p.email });
        clientId = Array.isArray(again) && again[0]?.id;
        if (!clientId) throw new Error("ANS did not create the patient. Nothing was booked.");
      }
      const stamp = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Europe/London" });
      await callMcpTool("ans", "ans_write", { method: "POST", path: "/appointments", summary: `Book ${a.patient_name} ${a.date} ${a.time} from ALFRED Ask`, form: {
        start_date: dmy(a.date), start_time: a.time, length: String(a.length), client_id: String(clientId),
        clinic_id: winchester ? "22893" : "21718", practitioner_id: winchester ? "15471" : "17003", appointment_type: String(a.appointment_type ?? 1),
        parent_id: "null", color: "", notes: `${a.founder ? "FOUNDER. " : ""}Booked from ALFRED Ask ${stamp}.`, send_email: "1", send_sms: "0",
        "treatment[]": a.treatment_ids.map(String) } });
      const day = await callMcpTool("ans", "list_appointments", { from: a.date, to: a.date });
      const hit = (Array.isArray(day) ? day : []).find((x: any) => String(x.patient?.id ?? x.client?.id ?? x.patient_id ?? x.client_id) === String(clientId) && String(x.start ?? "").includes(a.time));
      if (!hit) return res.json({ ok: false, message: `ANS took the request but I can't see ${a.patient_name} at ${a.time} on ${dayName(a.date)}. Check the diary.` });
      return res.json({ ok: true, message: `Booked: ${a.patient_name}, ${dayName(a.date)} at ${a.time}. ANS has sent the confirmation email.` });
    }
    if (a?.kind === "email") {
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(a.to) || !a.subject || !a.body) throw new Error("The email is missing an address, subject or text.");
      await planApi("POST", "/api/automation/email", { to: a.to, subject: clean(a.subject), text: clean(a.body) });
      return res.json({ ok: true, message: `Sent to ${a.patient_name}. Replies go to abi@.` });
    }
    res.status(400).json({ error: "Nothing to confirm." });
  } catch (e: any) {
    const msg = String(e?.message ?? e);
    res.status(/422/.test(msg) ? 409 : 500).json({ error: /422/.test(msg) ? "ANS refused it, usually because the time is no longer free or outside Abi's hours. Nothing was booked." : msg });
  }
});

export default router;
