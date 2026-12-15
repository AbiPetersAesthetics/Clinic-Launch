import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { Qbo, QboError } from "./qbo.js";

const ok = (data: unknown) => {
  let t = JSON.stringify(data, null, 1);
  if (t.length > 150000) t = t.slice(0, 150000) + "\n... (cut: narrow the dates or the query)";
  return { content: [{ type: "text" as const, text: t }] };
};
const fail = (e: unknown) => ({ isError: true, content: [{ type: "text" as const, text: e instanceof QboError ? e.message : "Unexpected error talking to QuickBooks." }] });
const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");

// QuickBooks report rows are nested; flatten them into readable lines.
function flatten(report: any) {
  const cols = (report.Columns?.Column || []).map((c: any) => c.ColTitle || c.ColType);
  const out: any[] = [];
  const walk = (rows: any[], depth: number) => {
    for (const r of rows || []) {
      if (r.Header?.ColData) out.push({ depth, section: r.Header.ColData[0]?.value });
      if (r.ColData) out.push({ depth, values: Object.fromEntries(r.ColData.map((c: any, i: number) => [cols[i] || i, c.value])) });
      if (r.Rows?.Row) walk(r.Rows.Row, depth + 1);
      if (r.Summary?.ColData) out.push({ depth, total: Object.fromEntries(r.Summary.ColData.map((c: any, i: number) => [cols[i] || i, c.value])) });
    }
  };
  walk(report.Rows?.Row, 0);
  return { title: report.Header?.ReportName, period: `${report.Header?.StartPeriod || ""} to ${report.Header?.EndPeriod || ""}`, currency: report.Header?.Currency, rows: out };
}

export function registerTools(server: McpServer, qbo: Qbo) {
  server.tool("company_info", "The connected QuickBooks company: name, address, country, financial year start.", {}, async () => {
    try {
      const j = await qbo.call("GET", "query", { query: "select * from CompanyInfo" });
      const c = j.QueryResponse?.CompanyInfo?.[0] || {};
      return ok({ name: c.CompanyName, legalName: c.LegalName, country: c.Country, fiscalYearStartMonth: c.FiscalYearStartMonth, address: c.CompanyAddr });
    } catch (e) { return fail(e); }
  });

  const report = (name: string, desc: string) =>
    server.tool(name.replace(/([a-z])([A-Z])/g, "$1_$2").toLowerCase(), desc, { from: ymd, to: ymd, accounting_method: z.enum(["Accrual", "Cash"]).optional(), summarize_by: z.enum(["Total", "Month", "Week", "Quarter", "Year"]).optional() },
      async ({ from, to, accounting_method, summarize_by }) => {
        try {
          const p: Record<string, string> = { start_date: from, end_date: to };
          if (accounting_method) p.accounting_method = accounting_method;
          if (summarize_by) p.summarize_column_by = summarize_by;
          return ok(flatten(await qbo.call("GET", `reports/${name}`, p)));
        } catch (e) { return fail(e); }
      });
  report("ProfitAndLoss", "Profit and loss between two dates, optionally by month.");
  report("BalanceSheet", "Balance sheet at the end date.");
  report("CashFlow", "Cash flow statement between two dates.");

  server.tool("run_report", "Any QuickBooks report by name, for example TaxSummary (VAT), AgedReceivables, AgedPayables, GeneralLedger, TransactionList, VendorExpenses, CustomerSales, ItemSales, TrialBalance. Params are the report's own query parameters.",
    { name: z.string(), params: z.record(z.string()).optional(), raw: z.boolean().optional() },
    async ({ name, params, raw }) => {
      try {
        const j = await qbo.call("GET", `reports/${name}`, params || {});
        return ok(raw ? j : flatten(j));
      } catch (e) { return fail(e); }
    });

  server.tool("query", "Read any QuickBooks entity with its SQL-like query language, for example \"select * from Invoice where TxnDate >= '2026-12-01' maxresults 100\", \"select * from Purchase where TxnDate >= '2026-11-01'\", \"select * from Account where Active = true\", \"select * from Bill where Balance > '0'\", \"select * from TaxCode\". Max 1000 rows per page; use startposition to page.",
    { query: z.string().min(10) },
    async ({ query }) => {
      try { return ok((await qbo.call("GET", "query", { query })).QueryResponse || {}); } catch (e) { return fail(e); }
    });

  server.tool("get", "Read one entity by type and id, for example entity \"invoice\" id \"145\".",
    { entity: z.string(), id: z.string() },
    async ({ entity, id }) => {
      try { return ok(await qbo.call("GET", `${entity.toLowerCase()}/${encodeURIComponent(id)}`)); } catch (e) { return fail(e); }
    });

  server.tool("write", "Create, update, delete or void any QuickBooks entity (invoice, bill, purchase, journalentry, customer, vendor, item, account, deposit, payment and so on). For create, send the entity body. For update, send the full or sparse body with Id and SyncToken (read it first with get). For delete or void, send Id and SyncToken. Saves straight away; summary is a plain English description of the change.",
    {
      entity: z.string(),
      operation: z.enum(["create", "update", "delete", "void"]),
      body: z.record(z.unknown()),
      summary: z.string(),
    },
    async ({ entity, operation, body, summary }) => {
      try {
        const params: Record<string, string> = operation === "create" || operation === "update" ? {} : { operation };
        const j = await qbo.call("POST", entity.toLowerCase(), params, body);
        return ok({ saved: true, change: summary, result: j });
      } catch (e) { return fail(e); }
    });

  server.tool("send_invoice", "Email an invoice to the customer from QuickBooks, optionally to a different address.",
    { id: z.string(), email: z.string().email().optional() },
    async ({ id, email }) => {
      try { return ok(await qbo.call("POST", `invoice/${encodeURIComponent(id)}/send`, email ? { sendTo: email } : {})); } catch (e) { return fail(e); }
    });
}
