// The four area command pages (ALFRED-PLAN.md section 2): Money, Growth, Patients and Clinic. Each
// opens with its verdict, four figures, what needs David and one line on what is next, then lists
// every page of the area as ruled rows. One phone screen, one scroll.
import { useState, type ReactNode } from "react";
import { BoardShell } from "@/components/board-shell";
import { BankInput, AccountsView } from "@/components/bank-input";
import { AREAS } from "@/components/shell/nav";
import { AreaLinks, Fold, Section } from "@/components/page";
import { useSummary, useCashModel, dayMonth, useBrief } from "@/lib/alfred";
import { Health } from "@/components/operating";
import { OutlookChart } from "@/components/outlook-chart";
import { SplitBar, InOutColumns, Ring, DiaryColumns } from "@/components/viz";
import { Funnel } from "@/components/charts";

const money0 = (n: number) => `£${Math.round(n).toLocaleString("en-GB")}`;

function AreaPage({ area, board, next, children, lead }: { area: string; board: string; next?: ReactNode; children?: ReactNode; lead?: ReactNode }) {
  const a = AREAS.find((x) => x.key === area)!;
  const { data: brief } = useBrief();
  const HEALTH: Record<string, string[]> = { money: ["money", "revenue"], patients: ["patients", "reputation"], clinic: ["clinic"] };
  return (
    <BoardShell board={board} eyebrow={a.label} title={a.label} next={next} lead={<>{HEALTH[area] && <Health areas={brief?.health} only={HEALTH[area]} title="How this area is doing" />}{lead}</>}
      after={<Section title={`In ${a.label}`}><AreaLinks links={a.pages.map((p) => ({ href: p.href, label: p.label, note: p.note }))} /></Section>}>
      {children}
    </BoardShell>
  );
}

const MARK: Record<string, { word: string; cls: string }> = {
  better: { word: "Better than expected", cls: "bg-good" }, "on track": { word: "On track", cls: "bg-ink" }, worse: { word: "Worse than expected", cls: "bg-act" }, stale: { word: "No verdict: stale figures", cls: "bg-ink-muted" },
};

// The outlook: the plan against where we are heading over the next four month-ends, the reasons
// they differ (each with a pound figure), what the outlook relies on, and the rule in small print.
function Outlook({ o }: { o?: any }) {
  if (!o) return null;
  const m = MARK[o.state] ?? MARK.stale;
  return (
    <section className="grid gap-4 rounded-2xl bg-card border border-border shadow-[0_1px_3px_rgba(31,42,68,0.07)] p-4 sm:p-6" aria-labelledby="outlook-h">
      <h2 id="outlook-h" className="inline-flex items-center gap-2 text-[0.85rem] font-extrabold uppercase tracking-[0.12em] text-ink"><span aria-hidden className={`inline-block w-3 h-3 rounded-full ${m.cls}`} />The bank, next four months</h2>
      {o.points && <OutlookChart points={o.points} />}
      {o.reasons?.length > 0 && (
        <ul className="grid gap-2 border-t border-line-strong pt-3">
          {o.reasons.map((r: any, i: number) => <li key={i} className="flex gap-3 text-[1rem] text-ink leading-snug"><span className={`font-extrabold tabular shrink-0 w-[5.5rem] text-right ${r.amount >= 0 ? "text-good" : "text-act"}`}>{r.amount >= 0 ? "+" : "minus "}£{Math.abs(Math.round(r.amount)).toLocaleString("en-GB")}</span><span>{r.text}</span></li>)}
        </ul>
      )}
      {o.relies?.length > 0 && <p className="text-[0.95rem] text-ink-2 leading-relaxed"><span className="font-semibold text-ink">This relies on: </span>{o.relies.join("; ")}.</p>}
      <details className="text-[0.82rem] text-ink-muted leading-relaxed"><summary className="cursor-pointer underline underline-offset-2 min-h-[32px] inline-flex items-center">How better or worse is judged</summary><p className="pt-1">{o.rule}</p></details>
    </section>
  );
}

// Money in and out of the bank for each month of the plan, straight from the monthly model.
function InOut() {
  const { data } = useCashModel();
  const rows: any[] = (data?.rows ?? []).slice(0, 12);
  if (rows.length < 2) return null;
  return (
    <Section title="In and out of the bank, month by month" id="inout-h" note="the plan">
      <Fold label="Show each month">
      <InOutColumns rows={rows.map((r) => ({ label: r.label, in: r.moneyIn, out: r.moneyOutBank, title: `${r.label}: in ${money0(r.moneyIn)}, out ${money0(r.moneyOutBank)}, bank at the end ${money0(r.closingBank)}` }))}
        ariaLabel={`Money into and out of the bank each month. ${rows.map((r) => `${r.label}: in ${money0(r.moneyIn)}, out ${money0(r.moneyOutBank)}`).join("; ")}`} inLabel="Into the bank" outLabel="Out of the bank" />
      </Fold>
      <p className="text-[0.82rem] text-ink-muted leading-relaxed">Takings, funding and refunds in; the build, rent, rates, running costs and repayments out. The same figures as the Money Plan.</p>
    </Section>
  );
}

export function MoneyArea() {
  const { data } = useSummary("money");
  const [open, setOpen] = useState(() => new URLSearchParams(window.location.search).has("bank"));
  return (
    <AreaPage area="money" board="money" lead={<><Outlook o={data?.extra?.outlook} /><InOut /></>} next={<>After paying anything from the bank, type the new balance here; anything bought on a card is added to the card's register.</>}>
      <Section title="The bank" id="bank-h">
        {!open && data?.extra?.bank?.accounts?.length ? (
          <>
          <Fold label="Show each account">
          <SplitBar ariaLabel="The bank, by account" total={{ label: `In the bank, ${dayMonth(data.extra.bank.asAt)}`, value: `£${data.extra.bank.balanceGbp.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` }}
            format={(n) => `£${n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
            parts={data.extra.bank.accounts.map((a: any) => ({ label: a.name, value: a.arriving ? null : a.balanceGbp, note: a.balanceGbp == null ? "not measured yet" : `${a.arriving ? `£${a.balanceGbp.toLocaleString("en-GB")} arriving, not counted; ` : ""}${a.source === "statement" ? "from statement" : a.source}, dated ${dayMonth(a.asAt)}` }))} />
          </Fold>
          </>
        ) : null}
        {!open && data?.extra?.bank && !data.extra.bank.accounts?.length && <p className="text-[1rem] text-ink">£{Math.round(data.extra.bank.balanceGbp).toLocaleString("en-GB")} typed for {new Date(data.extra.bank.asAt + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short" })}, all accounts as one.</p>}
        {!open && (data?.extra?.expected ?? []).length > 0 && <p className="text-[0.95rem] text-ink-2">Expected, not yet in the bank: {data!.extra.expected.map((e: any) => `${e.label} £${Math.round(e.amount).toLocaleString("en-GB")}`).join("; ")}.</p>}
        {!open && (data?.extra?.availableLoans ?? []).length > 0 && <p className="text-[0.95rem] text-ink-2">Available to draw when you choose, not in the forecast: {data!.extra.availableLoans.map((l: any) => `${l.label} £${Math.round(l.principal).toLocaleString("en-GB")}`).join("; ")}.</p>}
        {open && data ? <BankInput bank={data.extra?.bank ?? null} fundingOptions={data.extra?.fundingOptions ?? []} autoFocus />
          : <button type="button" onClick={() => setOpen(true)} className="justify-self-start min-h-[44px] px-6 rounded-full bg-ink text-white text-[0.85rem] font-semibold">Update the bank</button>}
      </Section>
    </AreaPage>
  );
}

export function GrowthArea() {
  const { data } = useSummary("growth");
  return <AreaPage area="growth" board="growth" next={data?.extra?.thisMonth} />;
}

export function PatientsArea() {
  const { data } = useSummary("patients");
  const x = data?.extra;
  return (
    <AreaPage area="patients" board="patients" next="From opening on 8 December the clinic refresh reads new patients, attendance, conversion and who is due back from ANS each morning."
      lead={x?.viz?.funnel && x.leads > 0 ? (
        <Section title="From asking to booking" id="pat-funnel">
          <div className="grid gap-6 sm:grid-cols-[auto_1fr] items-center">
            <Ring value={x.booked / x.leads} label="Leads that booked" sub={`${x.booked} of ${x.leads} since the ads began`} tone="good" />
            <Fold label="Show the funnel"><Funnel stages={x.viz.funnel} ariaLabel="From leads to booked consultations to paying patients" /></Fold>
          </div>
        </Section>
      ) : undefined} />
  );
}

export function ClinicArea() {
  const { data } = useSummary("clinic");
  const toOpen: number | undefined = data?.extra?.toOpen;
  const days: any[] = data?.extra?.viz?.days ?? [];
  const bookedH = days.reduce((s, d) => s + (d.blocked ? 0 : d.booked), 0) / 60, openH = days.reduce((s, d) => s + (d.blocked ? 0 : d.open), 0) / 60;
  return (
    <AreaPage area="clinic" board="clinic" next={toOpen != null && toOpen > 0 ? `Model days on 2 and 3 December, then Winchester opens on 8 December. The opening checklist archives itself after that.` : "Attendance, no-shows and return visits are read from ANS each morning."}
      lead={days.length > 0 ? (
        <Section title={`The diary at ${data?.extra?.where ?? "the clinic"}, day by day`} id="diary-h" note={`${bookedH.toFixed(1)} h booked of ${openH.toFixed(1)} h open`}>
          <div className="grid gap-6 sm:grid-cols-[auto_1fr] items-end">
            <div className="flex sm:grid gap-6 justify-around">
              {data?.extra?.fill14 != null && <Ring value={data.extra.fill14} label="Diary booked" sub="next 14 days" size={118} />}
              {toOpen != null && toOpen > 0 && <Ring value={Math.max(0, 1 - toOpen / 60)} center={String(toOpen)} label="Days to opening" sub="Winchester, 8 December" tone="sage" size={118} />}
            </div>
            <Fold label="Show each day"><DiaryColumns days={days} ariaLabel={`Booked time against open time for each clinic day. ${days.map((d) => `${d.label}: ${d.blocked ? "blocked" : `${Math.round((100 * d.booked) / (d.open || 1))} per cent`}`).join("; ")}`} /></Fold>
          </div>
          <p className="text-[0.82rem] text-ink-muted">Each column is as tall as that day's open time and filled to what is booked. Hatched days are blocked.</p>
        </Section>
      ) : undefined} />
  );
}
