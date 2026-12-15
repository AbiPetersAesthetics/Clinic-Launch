import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { PlansClient, PlansError } from "./plans.js";

const ok = (data: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(data, null, 1) }] });
const fail = (e: unknown) => ({
  isError: true,
  content: [{ type: "text" as const, text: e instanceof PlansError ? e.message : "Unexpected error talking to the plan app." }],
});
const enc = encodeURIComponent;
const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");
const priceList = z.enum(["winchester", "winchesterFounders", "bedhampton"]);

// The app's words for an outcome, and the ones on its "Did this convert?" buttons.
const OUTCOME = { went_ahead: "converted", took_some: "partial", did_not_go_ahead: "declined", not_yet: null } as const;

const skincareFields = {
  patientName: z.string().optional(),
  items: z.string().optional().describe("What was sold, as on the ANS invoice"),
  saleValue: z.number().nonnegative().nullable().optional().describe("Invoice total in pounds"),
  stockCost: z.number().nonnegative().nullable().optional(),
  ansInvoice: z.string().nullable().optional().describe("For example PINV_0027328"),
  paid: z.boolean().optional(),
  soldAt: ymd.nullable().optional(),
  orderedAt: ymd.nullable().optional(),
  arrivedAt: ymd.nullable().optional(),
  collectedAt: ymd.nullable().optional(),
  collectBy: z.string().nullable().optional(),
  note: z.string().nullable().optional(),
  planId: z.string().nullable().optional(),
};

export function registerTools(server: McpServer, app: PlansClient) {
  // ---------- Read ----------

  server.tool(
    "list_plans",
    "Treatment plans in the plan app, newest first (up to 200): patient name and email, clinic, status, issued date and by whom, patient link, link expiry, views, emailed from the app, and outcome. Filter by status, by days (issued within, or created within for drafts) and by a name or email search.",
    { status: z.enum(["draft", "issued", "superseded"]).optional(), days: z.number().int().positive().optional(), search: z.string().optional() },
    async ({ status, days, search }) => {
      try {
        const q = new URLSearchParams();
        if (status) q.set("status", status);
        if (days) q.set("days", String(days));
        if (search) q.set("q", search);
        return ok((await app.call("GET", `/plans?${q}`)).plans);
      } catch (e) { return fail(e); }
    },
  );

  server.tool(
    "get_plan",
    "One plan in full: patient, price list, opening note, every item with its id, price, step and whether it was taken, total, patient link, views, outcome, and for a draft the pre-issue checks.",
    { plan_id: z.string() },
    async ({ plan_id }) => {
      try { return ok((await app.call("GET", `/plans/${enc(plan_id)}`)).plan); } catch (e) { return fail(e); }
    },
  );

  server.tool(
    "find_patients",
    "Search the plan app's patients by name or email (2+ characters). Returns id, name, email, town and postcode.",
    { query: z.string().min(2) },
    async ({ query }) => {
      try { return ok((await app.call("GET", `/patients?q=${enc(query)}`)).patients); } catch (e) { return fail(e); }
    },
  );

  server.tool(
    "search_catalogue",
    "The plan builder's catalogue on one price list: skincare products, treatments and prescription items, each with the ref that edit_draft adds by, its title and its price on that list. winchesterFounders is for Winchester patients who booked before 8 December 2026.",
    { price_list: priceList, query: z.string().optional(), kind: z.enum(["product", "treatment", "pom"]).optional() },
    async ({ price_list, query, kind }) => {
      try {
        const q = new URLSearchParams({ list: price_list, q: query ?? "" });
        if (kind) q.set("kind", kind);
        return ok((await app.call("GET", `/catalogue?${q}`)).items);
      } catch (e) { return fail(e); }
    },
  );

  server.tool(
    "list_skincare",
    "Skincare tab rows: open orders plus the last 30 days collected (patient, items, sale value, ANS invoice, paid, sold, ordered, arrived, collected, collect by, note, plan id).",
    {},
    async () => {
      try { return ok((await app.call("GET", "/skincare")).orders); } catch (e) { return fail(e); }
    },
  );

  // ---------- Write (each saves straight away) ----------

  server.tool(
    "create_draft",
    "Start a new draft plan (Winchester price list until edit_draft says otherwise). Pass patient_id for a patient already in the app (find_patients first, by email), or full_name and email to create the patient. Returns planId and patientId.",
    {
      patient_id: z.string().optional(),
      full_name: z.string().optional(),
      email: z.string().email().optional(),
      phone: z.string().optional(),
      ans_client_ref: z.string().optional().describe("ANS client id"),
    },
    async ({ patient_id, full_name, email, phone, ans_client_ref }) => {
      try {
        if (!patient_id && !full_name) throw new PlansError("Give patient_id, or full_name and email.");
        const body = patient_id
          ? { patientId: patient_id }
          : { fullName: full_name, email: email ?? null, phone: phone ?? null, ansClientRef: ans_client_ref ?? null };
        return ok(await app.call("POST", "/plans", body));
      } catch (e) { return fail(e); }
    },
  );

  server.tool(
    "edit_draft",
    "Edit a draft exactly as the builder screen does, in one save. In this order: switch price_list (lines still at the old list price move to the new one), remove items by id, set_prices on existing items, then add catalogue refs (times adds the same line that many times, for a course; price types over the list price, with the £ sign). Directions, steps, title, aftercare and review date are written by the app as on the builder. opening_note sets the note at the top. Returns the plan and any repricing notes.",
    {
      plan_id: z.string(),
      price_list: priceList.optional(),
      remove_item_ids: z.array(z.string()).optional(),
      set_prices: z.array(z.object({ item_id: z.string(), price: z.string() })).optional(),
      add: z.array(z.object({ ref: z.string(), times: z.number().int().min(1).max(6).optional(), price: z.string().optional() })).optional(),
      opening_note: z.string().optional(),
      title: z.string().optional(),
    },
    async ({ plan_id, price_list, remove_item_ids, set_prices, add, opening_note, title }) => {
      try {
        return ok(await app.call("POST", `/plans/${enc(plan_id)}/compose`, {
          priceList: price_list,
          removeItemIds: remove_item_ids,
          setPrices: set_prices?.map((s) => ({ itemId: s.item_id, price: s.price })),
          add,
          introNote: opening_note,
          title,
        }));
      } catch (e) { return fail(e); }
    },
  );

  server.tool(
    "issue_plan",
    "Issue a draft: freezes it as part of the clinical record and creates the patient link (the patient opens it with their surname). Does NOT email anyone. Returns the plan with its link.",
    { plan_id: z.string() },
    async ({ plan_id }) => {
      try {
        await app.call("POST", `/plans/${enc(plan_id)}/issue`, {});
        return ok((await app.call("GET", `/plans/${enc(plan_id)}`)).plan);
      } catch (e) { return fail(e); }
    },
  );

  server.tool(
    "record_outcome",
    "Set 'Did this convert?' on an issued plan: went_ahead, took_some, did_not_go_ahead, or not_yet (clears it). spent is what they actually spent in pounds. taken_item_ids (item ids from get_plan) are stored for took_some only, and replace the previous ticks, so pass every taken item, old and new. The note replaces the previous note, so include the old text when adding to it.",
    {
      plan_id: z.string(),
      outcome: z.enum(["went_ahead", "took_some", "did_not_go_ahead", "not_yet"]),
      spent: z.number().nonnegative().optional(),
      note: z.string().optional(),
      taken_item_ids: z.array(z.string()).optional(),
    },
    async ({ plan_id, outcome, spent, note, taken_item_ids }) => {
      try {
        return ok(await app.call("POST", `/plans/${enc(plan_id)}/outcome`, {
          outcome: OUTCOME[outcome],
          value: spent ?? null,
          note: note ?? null,
          takenItemIds: taken_item_ids,
        }));
      } catch (e) { return fail(e); }
    },
  );

  server.tool(
    "extend_link",
    "Reopen or extend an issued plan's patient link for another standard window from now. Nothing the patient reads changes.",
    { plan_id: z.string() },
    async ({ plan_id }) => {
      try { return ok(await app.call("POST", `/plans/${enc(plan_id)}/extend`, {})); } catch (e) { return fail(e); }
    },
  );

  server.tool(
    "add_skincare",
    "Add a Skincare tab row. patientName and items are required.",
    skincareFields,
    async (fields) => {
      try { return ok((await app.call("POST", "/skincare", fields)).order); } catch (e) { return fail(e); }
    },
  );

  server.tool(
    "update_skincare",
    "Change fields on a Skincare tab row by id. Only the fields given change; null clears one.",
    { id: z.string(), ...skincareFields },
    async ({ id, ...fields }) => {
      try { return ok((await app.call("PATCH", `/skincare/${enc(id)}`, fields)).order); } catch (e) { return fail(e); }
    },
  );
}
