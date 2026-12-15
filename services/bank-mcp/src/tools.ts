import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { EnableBanking, BankError, LinkStore, Link, signState } from "./eb.js";

// Read only. The connector never initiates a payment or changes anything at a bank: Enable
// Banking's account information service has no way to, and no tool here asks for one.

const ok = (data: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(data, null, 1) }] });
const fail = (e: unknown) => ({ isError: true, content: [{ type: "text" as const, text: e instanceof BankError ? e.message : "Unexpected error talking to the bank connector." }] });
const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");
const daysLeft = (iso: string) => Math.floor((Date.parse(iso) - Date.now()) / 86400000);

// The balance to quote when a bank gives several: booked before available, interim before closing
// (interim is today's; closing is the end of the last business day).
const ORDER = ["ITBD", "CLBD", "ITAV", "CLAV", "XPCD", "OPBD", "OPAV"];
function pickBalance(list: any[]) {
  const sorted = [...list].sort((a, b) => (ORDER.indexOf(a.balance_type) + 99) % 99 - (ORDER.indexOf(b.balance_type) + 99) % 99);
  return sorted[0];
}

function findAccount(links: Link[], account: string) {
  const q = account.toLowerCase();
  for (const l of links) for (const a of l.accounts) {
    if (a.uid === account || (a.name ?? "").toLowerCase().includes(q) || (a.ref ?? "").endsWith(account)) return { link: l, acc: a };
  }
  throw new BankError(`No linked account matches "${account}". Use list_connections to see them.`);
}

export function registerTools(server: McpServer, eb: EnableBanking, store: LinkStore, cfg: { stateKey: string; callbackUrl: string }) {
  server.tool(
    "find_bank",
    "Search the UK banks and card providers Enable Banking can reach (for example Tide, Barclaycard, Virgin Money). Returns the exact name to pass to link_bank and whether business or personal accounts are supported.",
    { query: z.string().min(2) },
    async ({ query }) => {
      try {
        const r = await eb.call<any>("GET", "/aspsps?country=GB");
        const q = query.toLowerCase();
        return ok((r.aspsps || []).filter((a: any) => a.name.toLowerCase().includes(q)).map((a: any) => ({ name: a.name, psu_types: a.psu_types, max_consent_days: a.maximum_consent_validity ? Math.floor(a.maximum_consent_validity / 86400) : null })));
      } catch (e) { return fail(e); }
    },
  );

  server.tool(
    "link_bank",
    "Start linking a bank or card account. Returns a web address for the account owner (David) to open and approve in the bank's own app or website. Give the address to David in chat; nothing is linked until he approves. Consent lasts up to 180 days, then this is run again.",
    { bank: z.string().describe("Exact name from find_bank"), psu_type: z.enum(["business", "personal"]), days: z.number().int().min(1).max(180).default(180) },
    async ({ bank, psu_type, days }) => {
      try {
        const valid_until = new Date(Date.now() + days * 86400000).toISOString();
        const state = signState({ bank, psu_type, exp: Date.now() + 60 * 60000 }, cfg.stateKey);
        const r = await eb.call<any>("POST", "/auth", { access: { valid_until }, aspsp: { name: bank, country: "GB" }, state, redirect_url: cfg.callbackUrl, psu_type });
        return ok({ open_this: r.url, note: "Valid for one hour. After approving, the page says which accounts were linked." });
      } catch (e) { return fail(e); }
    },
  );

  server.tool(
    "list_connections",
    "Every linked bank: its accounts, when consent ends and days left. Anything under 14 days should be raised so David can relink before it lapses.",
    {},
    async () => {
      try {
        const links = await store.all();
        return ok(links.map((l) => ({ bank: l.bank, psu_type: l.psu_type, linked_at: l.linked_at, consent_ends: l.valid_until, days_left: daysLeft(l.valid_until), relink_soon: daysLeft(l.valid_until) < 14, accounts: l.accounts.map((a) => ({ uid: a.uid, name: a.name, currency: a.currency, last4: a.ref?.slice(-4) })) })));
      } catch (e) { return fail(e); }
    },
  );

  server.tool(
    "get_balances",
    "Balances for every linked account (or one, by name, last four digits or uid), read live from the bank. Each has the quoted balance, its type and as-of time, plus every balance the bank gave. On a credit card a negative amount is what is owed.",
    { account: z.string().optional() },
    async ({ account }) => {
      try {
        const links = await store.all();
        if (!links.length) throw new BankError("No banks linked yet. Use find_bank, then link_bank.");
        const targets = account ? [findAccount(links, account)] : links.flatMap((l) => l.accounts.map((acc) => ({ link: l, acc })));
        const out = [];
        for (const { link, acc } of targets) {
          try {
            const r = await eb.call<any>("GET", `/accounts/${acc.uid}/balances`);
            const b = pickBalance(r.balances || []);
            out.push({
              bank: link.bank, account: acc.name, last4: acc.ref?.slice(-4),
              balance: b ? Number(b.balance_amount.amount) : null, currency: b?.balance_amount.currency,
              type: b?.balance_type, as_of: b?.last_change_date_time ?? b?.reference_date ?? null, read_at: new Date().toISOString(),
              all: (r.balances || []).map((x: any) => ({ type: x.balance_type, name: x.name, amount: Number(x.balance_amount.amount), as_of: x.last_change_date_time ?? x.reference_date })),
            });
          } catch (e) {
            out.push({ bank: link.bank, account: acc.name, error: e instanceof BankError ? e.message : "read failed" });
          }
        }
        return ok(out);
      } catch (e) { return fail(e); }
    },
  );

  server.tool(
    "get_transactions",
    "Transactions on one linked account between two dates (booked and pending), newest first: date, amount (negative is money out), status, counterparty and reference. Capped at 500.",
    { account: z.string(), from: ymd, to: ymd.optional() },
    async ({ account, from, to }) => {
      try {
        const { link, acc } = findAccount(await store.all(), account);
        const rows: any[] = [];
        let key: string | undefined;
        do {
          const q = new URLSearchParams({ date_from: from, ...(to ? { date_to: to } : {}), ...(key ? { continuation_key: key } : {}) });
          const r = await eb.call<any>("GET", `/accounts/${acc.uid}/transactions?${q}`);
          for (const t of r.transactions || []) {
            const amt = Number(t.transaction_amount?.amount ?? 0);
            rows.push({
              date: t.booking_date ?? t.value_date ?? t.transaction_date,
              amount: t.credit_debit_indicator === "DBIT" ? -Math.abs(amt) : Math.abs(amt),
              currency: t.transaction_amount?.currency,
              status: t.status === "PDNG" ? "pending" : "booked",
              counterparty: (t.credit_debit_indicator === "DBIT" ? t.creditor?.name : t.debtor?.name) ?? null,
              reference: (t.remittance_information || []).join(" ").slice(0, 140) || null,
            });
          }
          key = r.continuation_key || undefined;
        } while (key && rows.length < 500);
        rows.sort((a, b) => String(b.date).localeCompare(String(a.date)));
        return ok({ bank: link.bank, account: acc.name, from, to: to ?? "today", count: rows.length, transactions: rows.slice(0, 500) });
      } catch (e) { return fail(e); }
    },
  );

  server.tool(
    "remove_connection",
    "Revoke one bank's consent and forget it. Only when David asks in chat; reading stops until he links it again.",
    { bank: z.string() },
    async ({ bank }) => {
      try {
        const links = await store.all();
        const hit = links.filter((l) => l.bank.toLowerCase() === bank.toLowerCase());
        if (!hit.length) throw new BankError(`No linked bank called "${bank}".`);
        for (const l of hit) { try { await eb.call("DELETE", `/sessions/${l.session_id}`); } catch { /* already expired at the bank */ } }
        await store.save(links.filter((l) => !hit.includes(l)));
        return ok({ removed: hit.map((l) => l.bank) });
      } catch (e) { return fail(e); }
    },
  );
}
