// A before and after for a money fact, without saving it (owner, 15 Nov 2026: one finance fact at
// a time, month-ends shown before anything is applied). Reads the live records, runs the same
// buildCashModel every money screen reads, once as saved and once per trial, and prints the
// month-end bank for each. Nothing is written.
// Run: node --env-file=../../.env dist/trial-cli.mjs <trials.json>
// trials.json: [{ "name": "...", "stored": { ...merged over the saved model inputs... },
//                "funding": [{ "id": 9, "depositDate": null }] }, ...]
import { readFileSync } from "node:fs";
import { buildCashModel } from "./routes/cash-model";

const [file] = process.argv.slice(2);
if (!file) { console.error("Give the path to a trials JSON file"); process.exit(1); }

(async () => {
  const trials = JSON.parse(readFileSync(file, "utf8")) as { name: string; stored?: unknown; funding?: { id: number; depositDate: string | null }[] }[];
  const thisYm = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date()).slice(0, 7);
  const run = async (name: string, opts: object) => {
    const J: any = await buildCashModel(1, { months: 24, ...opts });
    const rows = (J.rows ?? []).filter((r: any) => r.month >= thisYm).slice(0, 13);
    const low = rows.reduce((a: any, r: any) => (!a || r.closingBank < a.closingBank ? r : a), null);
    const firstPay = (J.rows ?? []).find((r: any) => (r.payCost ?? 0) > 0);
    const cbs = (J.projectLines ?? []).filter((l: any) => /^Ref \d+ - /.test(l.title));
    const cbsByMonth: Record<string, number> = {};
    for (const l of cbs) for (const p of l.plan ?? []) if (l.remainingExVat >= 0.5) cbsByMonth[p.month] = Math.round(((cbsByMonth[p.month] ?? 0) + l.remainingExVat * p.share * (l.vatBasis === "no VAT" ? 1 : 1.2)) * 100) / 100;
    return {
      name, lowest: `${low?.label} ${Math.round(low?.closingBank)}`, firstPay: firstPay?.label ?? null,
      monthEnds: Object.fromEntries(rows.map((r: any) => [r.month, Math.round(r.closingBank)])),
      ratesPaid: Object.fromEntries(rows.slice(0, 5).map((r: any) => [r.month, Math.round((r.ratesPaid ?? 0) * 100) / 100])),
      loanDrawn: Object.fromEntries(rows.filter((r: any) => r.loanDrawn).map((r: any) => [r.month, Math.round(r.loanDrawn)])),
      cbsWithVatByMonth: cbsByMonth,
      checksFailing: (J.checks ?? []).filter((c: any) => !c.pass).map((c: any) => `${c.name}: ${c.detail}`),
    };
  };
  const out = [await run("As saved", {})];
  for (const t of trials) out.push(await run(t.name, { tryStored: t.stored, tryFunding: t.funding }));
  console.log(JSON.stringify(out, null, 1));
  process.exit(0);
})().catch((err) => { console.error(err instanceof Error ? err.message : err); process.exit(1); });
