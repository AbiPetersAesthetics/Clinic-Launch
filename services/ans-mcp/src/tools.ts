import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import * as cheerio from "cheerio";
import { AnsClient, AnsError } from "./ans.js";

// Known IDs (endpoints.md). Practitioner and clinic can still be passed explicitly.
const CLINICS: Record<string, number> = { winchester: 22893, bedhampton: 21718 };
const ABI = 15471;

const ok = (data: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(data, null, 1) }] });
const fail = (e: unknown) => ({ isError: true, content: [{ type: "text" as const, text: e instanceof AnsError ? e.message : "Unexpected error talking to ANS." }] });
const clinicId = (c: string | number) => (typeof c === "number" ? c : CLINICS[c.toLowerCase()] ?? Number(c));
const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");
const hhmm = z.string().regex(/^\d{2}:\d{2}$/, "Use HH:MM");
const dmy = (iso: string) => { const [y, m, d] = iso.slice(0, 10).split("-").map(Number); return `${d}/${m}/${y}`; };

// Vue props on ANS pages hold the data as JSON in an attribute such as :treatments="[...]".
function prop(html: string, tag: string, attr: string): any {
  const $ = cheerio.load(html);
  const v = $(tag).first().attr(attr);
  if (!v) throw new AnsError(`ANS page layout has changed: <${tag} ${attr}> not found.`);
  return JSON.parse(v);
}

const pick = (o: Record<string, any>, keys: RegExp) => Object.fromEntries(Object.entries(o).filter(([k]) => keys.test(k)));

export function registerTools(server: McpServer, ans: AnsClient) {
  // ---------- Read tools ----------

  server.tool(
    "list_appointments",
    "Diary entries between two dates (both clinics): start, end, confirmed, practitioner id, patient id and name, and the diary title. Entries with no patient are time blocks such as Admin Break.",
    { from: ymd, to: ymd, include_cancelled: z.boolean().optional() },
    async ({ from, to, include_cancelled }) => {
      try {
        const q = new URLSearchParams({ cancelled: include_cancelled ? "1" : "0", pending: "0", start: `${from}T00:00:00`, end: `${to}T23:59:59`, timeZone: "utc" });
        const rows = await ans.json<any[]>(`/appointments/feed?${q}`);
        return ok(rows.map((r) => ({
          id: r.id, start: r.start, end: r.end, confirmed: r.confirmed,
          practitioner_id: r.resourceIds?.[0], is_block: !r.client,
          patient: r.client ? { id: r.client.id, name: r.client.name } : null,
          title: String(r.title || "").slice(0, 120),
        })));
      } catch (e) { return fail(e); }
    },
  );

  server.tool(
    "get_availability",
    "Free online booking start times for one day, as patients see them on the booking page.",
    { date: ymd, clinic: z.union([z.string(), z.number()]).default("winchester"), practitioner_id: z.number().default(ABI), treatment_id: z.number() },
    async ({ date, clinic, practitioner_id, treatment_id }) => {
      try {
        const q = `practitioner=&date=${encodeURIComponent(dmy(date))}&treatment_id%5B%5D=${treatment_id}&clinic_id=${clinicId(clinic)}`;
        return ok(await ans.json(`/practitioners/${practitioner_id}/sort-availability?${q}`));
      } catch (e) { return fail(e); }
    },
  );

  server.tool(
    "list_availability_exceptions",
    "One-off changes to a practitioner's hours: open on a specific date (type 1) or closed for a date range (type 3).",
    { practitioner_id: z.number().default(ABI) },
    async ({ practitioner_id }) => {
      try {
        const a = await ans.json<any>(`/settings/practitioner-availability-json/${practitioner_id}`);
        return ok((a.exceptions || []).map((x: any) => pick(x, /^(id|type|specific_date|range_from|range_to|from_time|to_time|whole_day|marks_not_available|clinic_id)$/)));
      } catch (e) { return fail(e); }
    },
  );

  server.tool(
    "search_patients",
    "Find patients by name, phone or email. Returns id, name and contact number only.",
    { query: z.string().min(2) },
    async ({ query }) => {
      try {
        const $ = cheerio.load(await ans.html(`/clients/feed?search=${encodeURIComponent(query)}`));
        const out: any[] = [];
        $("tr[onclick], tr[onClick]").each((_, tr) => {
          const id = Number((($(tr).attr("onclick") || "").match(/\/clients\/(\d+)/) || [])[1]);
          const c = $(tr).find("td").map((_, td) => $(td).text().replace(/\s+/g, " ").trim()).get();
          if (id) out.push({ id, name: c[0], contact: c[1] || null });
        });
        return ok(out.slice(0, 20));
      } catch (e) { return fail(e); }
    },
  );

  server.tool(
    "list_treatments",
    "Every treatment by category with its ANS price, length in minutes and pricing flags.",
    {},
    async () => {
      try {
        const types = prop(await ans.html("/treatments"), "reorder-treatment-type", ":types") as { id: number; treatment_type: string }[];
        const out: any[] = [];
        for (const t of types) {
          const list = prop(await ans.html(`/treatments/${t.id}`), "reorder-treatments", ":treatments") as any[];
          for (const x of list) out.push({ category: t.treatment_type, id: x.id, name: x.name, price: x.price, from_price: x.price_or_min_practitioner_treatment_price, fixed_price: x.fixed_price, practitioner_prices: x.use_practitioner_prices, minutes: x.length, deposit_required: x.deposit_required, hidden_price: x.hide_prices });
        }
        return ok(out);
      } catch (e) { return fail(e); }
    },
  );

  // The Stock page carries every retail product, its price and per-clinic stock as Vue props.
  async function stockData() {
    const html = await ans.html("/stock");
    const brands = prop(html, "stock-form", ":products") as Record<string, { retailProducts: any[] }>;
    const stock = prop(html, "stock-form", ":stock") as any[];
    const clinics = prop(html, "stock-form", ":clinics") as { id: number; name: string }[];
    return { brands, stock, clinics };
  }

  server.tool(
    "list_products",
    "Retail products by brand with their selling prices and repurchase reminder settings.",
    {},
    async () => {
      try {
        const { brands } = await stockData();
        return ok(Object.entries(brands).map(([brand, b]) => ({
          brand,
          products: (b.retailProducts || []).map((p) => ({ id: p.id, name: p.name, price: p.price, reminder: p.enable_reminders ? `${p.interval} ${p.interval_units === 1 ? "months" : "units"}` : null })),
        })));
      } catch (e) { return fail(e); }
    },
  );

  server.tool(
    "get_stock",
    "Current retail stock by product and clinic.",
    {},
    async () => {
      try {
        const { brands, stock, clinics } = await stockData();
        const name = new Map<number, string>();
        for (const b of Object.values(brands)) for (const p of b.retailProducts || []) name.set(p.id, p.name);
        const clinic = new Map(clinics.map((c) => [c.id, c.name]));
        return ok(stock.filter((s) => /Retail/i.test(s.productable_type) && name.has(s.productable_id)).map((s) => ({
          product: name.get(s.productable_id), clinic: clinic.get(s.clinic_id) || s.clinic_id, stock: Number(s.amount),
        })));
      } catch (e) { return fail(e); }
    },
  );

  server.tool(
    "get_payments",
    "Payments list totals (first page of ANS Payments), grouped by type, method and status. No patient names are returned.",
    { search: z.string().optional() },
    async ({ search }) => {
      try {
        const $ = cheerio.load(await ans.html(`/payments${search ? `?search=${encodeURIComponent(search)}` : ""}`));
        const head = $("table thead th").map((_, th) => $(th).text().trim()).get();
        const col = (n: string) => head.indexOf(n);
        const totals: Record<string, { count: number; amount: number }> = {};
        $("table tbody tr").each((_, tr) => {
          const c = $(tr).find("td").map((_, td) => $(td).text().replace(/\s+/g, " ").trim()).get();
          const amount = Number((c[col("Amount")] || "").replace(/[^0-9.\-]/g, "")) || 0;
          const key = [c[col("Type")], c[col("Method")], c[col("Status")]].join(" / ");
          totals[key] ??= { count: 0, amount: 0 };
          totals[key].count++; totals[key].amount = Math.round((totals[key].amount + amount) * 100) / 100;
        });
        return ok({ note: "First page of ANS Payments only.", totals });
      } catch (e) { return fail(e); }
    },
  );

  // ---------- Write tools ----------

  server.tool(
    "add_availability_exception",
    "Add a one-off change to a practitioner's hours. Either open at a clinic on one date between two times, or close for a date range.",
    {
      practitioner_id: z.number().default(ABI),
      clinic: z.union([z.string(), z.number()]),
      kind: z.enum(["open", "closed"]),
      date: ymd.describe("The date (open) or first date (closed)"),
      to_date: ymd.optional().describe("Last date for closed; defaults to date"),
      from_time: hhmm.optional(),
      to_time: hhmm.optional(),
    },
    async (a) => {
      try {
        if (a.kind === "open" && (!a.from_time || !a.to_time)) throw new AnsError("Opening hours need from_time and to_time.");
        const cid = clinicId(a.clinic);
        const add = a.kind === "open"
          ? { type: 1, specific_date: dmy(a.date), range_from: null, range_to: null, from_time: a.from_time, to_time: a.to_time, whole_day: 0, marks_not_available: 0 }
          : { type: 3, specific_date: null, range_from: dmy(a.date), range_to: dmy(a.to_date || a.date), from_time: null, to_time: null, whole_day: 1, marks_not_available: 1 };
        const summary = a.kind === "open"
          ? `Open practitioner ${a.practitioner_id} at clinic ${cid} on ${a.date}, ${a.from_time} to ${a.to_time}.`
          : `Close practitioner ${a.practitioner_id} at clinic ${cid} from ${a.date} to ${a.to_date || a.date}.`;
        // ANS saves the whole list of exceptions at once, with dates as D/M/Y, exactly as its page does.
        const cur = await ans.json<any>(`/settings/practitioner-availability-json/${a.practitioner_id}`);
        const list = (cur.exceptions || []).map((x: any) => ({
          ...x,
          specific_date: x.specific_date ? dmy(x.specific_date) : null,
          range_from: x.range_from ? dmy(x.range_from) : null,
          range_to: x.range_to ? dmy(x.range_to) : null,
        }));
        list.push({ uuid: crypto.randomUUID(), months_occurrence: 0, on_day: 0, clinic_id: cid, practitioner_id: a.practitioner_id, ...add });
        await ans.request(`/practitioners/${a.practitioner_id}/set-availability-exceptions`, { json: list });
        const after = await ans.json<any>(`/settings/practitioner-availability-json/${a.practitioner_id}`);
        if ((after.exceptions || []).length !== list.length) throw new AnsError("ANS did not keep the change. Check the exceptions page.");
        return ok({ saved: true, change: summary, exceptions_now: after.exceptions.length });
      } catch (e) { return fail(e); }
    },
  );

  // ---------- Full access ----------
  // Everything the portal can do, for whatever the typed tools above do not cover. Changes save
  // straight away (owner, 15 Dec 2026). Prescriptions are blocked in ans.ts.

  server.tool(
    "ans_read",
    "Read any ANS portal page or JSON feed by path, for example /clients/123, /appointments/456, /reports/overview or /settings/gift-vouchers. HTML is returned as readable text with links and form fields listed; JSON is returned as is.",
    { path: z.string().startsWith("/"), raw_html: z.boolean().optional() },
    async ({ path, raw_html }) => {
      try {
        const body = await ans.request(path, { accept: "html" });
        const t = body.trim();
        if (t.startsWith("{") || t.startsWith("[")) return ok(JSON.parse(t));
        if (raw_html) return { content: [{ type: "text" as const, text: t.slice(0, 200000) }] };
        const $ = cheerio.load(t);
        $("script,style,noscript,svg").remove();
        const forms = $("form").map((_, f) => ({
          method: ($(f).attr("method") || "get").toUpperCase(),
          action: $(f).attr("action"),
          fields: $(f).find("[name]").map((_, e) => ({ name: $(e).attr("name"), value: $(e).attr("type") === "password" || $(e).attr("name") === "_token" ? undefined : ($(e).val() ?? $(e).text()) })).get(),
        })).get().filter((f: any) => !/logout/.test(f.action || ""));
        const trim = (v: any) => (Array.isArray(v) && v.length > 40 ? { total: v.length, first_40: v.slice(0, 40) } : v);
        const props = $("*").toArray().flatMap((el: any) => Object.entries(el.attribs || {}).filter(([k, v]) => k.startsWith(":") && /^[\[{]/.test(String(v).trim())).map(([k, v]) => ({ component: el.name, prop: k, data: (() => { try { return trim(JSON.parse(String(v))); } catch { return null; } })() })));
        const links = [...new Set($("a[href]").map((_, a) => $(a).attr("href")).get().filter((h: string) => h.includes("aestheticnursesoftware.com") || h.startsWith("/")))].slice(0, 200);
        const text = $("body").text().replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim().slice(0, 60000);
        let out = JSON.stringify({ text, forms, props, links }, null, 1);
        if (out.length > 150000) out = JSON.stringify({ text, forms, props: props.map((p: any) => ({ component: p.component, prop: p.prop, note: "large, read with raw_html or a narrower page" })), links }, null, 1);
        return { content: [{ type: "text" as const, text: out.slice(0, 150000) }] };
      } catch (e) { return fail(e); }
    },
  );

  server.tool(
    "ans_write",
    "Send any change to ANS: a form post (Laravel style, use _method for PUT, PATCH or DELETE) or a JSON request, to any portal path. Find the path and fields first with ans_read. It saves straight away.",
    {
      method: z.enum(["POST", "PUT", "PATCH", "DELETE"]),
      path: z.string().startsWith("/"),
      form: z.record(z.union([z.string(), z.array(z.string())])).optional(),
      json: z.unknown().optional(),
      summary: z.string().describe("Plain English description of the change, for the reply"),
    },
    async ({ method, path, form, json, summary }) => {
      try {
        if (!form && json === undefined && method !== "DELETE") throw new AnsError("Give form fields or a JSON body.");
        const f = form ? { ...form } : undefined;
        if (f && method !== "POST") f._method = method;
        const res = await ans.request(path, f ? { method: "POST", form: f } : { method, json: json ?? {} });
        let detail: unknown = res.slice(0, 2000);
        try { detail = JSON.parse(res); } catch { /* HTML response */ }
        return ok({ saved: true, change: summary, response: detail });
      } catch (e) { return fail(e); }
    },
  );
}
