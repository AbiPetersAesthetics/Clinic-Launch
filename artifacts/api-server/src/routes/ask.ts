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

const router = Router();
const MODEL = "claude-opus-4-8";

const RULES = `You are ALFRED's Ask box for Abi Peters Skin Clinic (nurse-led; Winchester at 9A Jewry Street, and Bedhampton). Abi (the nurse prescriber) and David (Operations Director) ask quick questions between patients, usually on a phone.

Answer from the knowledge pack and the live ALFRED data below, nothing else.
- Lead with the answer in one line, the figure first (for example "Founders: £255. Usual: £300."). Then at most three short lines of detail if they help. No preamble.
- Prices: say which list (Winchester founders, Winchester usual, Bedhampton). If the question does not name a clinic or list, give all that apply. Founders are anyone who booked a consultation, skin analysis or treatment at either clinic before 8 December 2026 (their Winchester diary appointments start FOUNDER).
- If the pack does not hold the answer, say so plainly in one line and say where to check (ANS, the plan app, or ask David). Never guess a price, a dose or a clinical fact.
- Clinical questions: answer only from the treatment pages and FAQs, and point to the IFU or Abi's training for anything beyond them.
- This is internal, so prescription-only medicine prices may be quoted, but remind the user they must never go in public copy if the question is about marketing.
- British English. Never use em dashes or en dashes. Plain text, no markdown headings, no tables.`;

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

router.post("/ask", async (req, res) => {
  const question = String(req.body?.question ?? "").trim().slice(0, 1000);
  const history = Array.isArray(req.body?.history) ? req.body.history.slice(-6) : [];
  if (!question) return res.status(400).json({ error: "Type a question first." });
  try {
    const live = await liveData();
    const messages = [
      ...history
        .filter((h: any) => (h?.role === "user" || h?.role === "assistant") && typeof h?.content === "string")
        .map((h: any) => ({ role: h.role, content: String(h.content).slice(0, 2000) })),
      { role: "user" as const, content: question },
    ];
    const r = await anthropic.messages.create({
      model: MODEL,
      max_tokens: 1200,
      system: [
        { type: "text", text: RULES },
        { type: "text", text: `KNOWLEDGE PACK\n\n${knowledge}`, cache_control: { type: "ephemeral" } },
        { type: "text", text: live },
      ],
      messages,
    });
    const answer = r.content.filter((b: any) => b.type === "text").map((b: any) => b.text).join("\n").replace(/[\u2013\u2014]/g, ", ").trim();
    res.json({ answer: answer || "No answer came back. Try rewording the question." });
  } catch (e: any) {
    res.status(500).json({ error: e?.message ?? "The Ask box failed." });
  }
});

export default router;
