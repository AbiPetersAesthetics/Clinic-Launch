// Today (docs/ALFRED-DESIGN.md is the reference for every screen). One sentence says how things
// stand; the cards say what needs a decision; then one idea per area, each a plain sentence with the
// picture that proves it; the dates this week; and what ALFRED did. Built from the server's brief.
import { useState } from "react";
import { Link } from "wouter";
import { Copy } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useBrief, useActivity, decide, dayTime, type BriefItem } from "@/lib/alfred";
import { QuestionStepper } from "@/components/question-stepper";
import { TargetMadeOf, Health, DoNext, Scorecard, FollowUps, ClinicDays, Insights, Revenue } from "@/components/operating";
import { Verdict } from "@/components/verdict";
import { SectionsDropdown } from "@/lib/sections";
import { ProposalCard, nextRun } from "@/components/proposal-card";
import { BankInput } from "@/components/bank-input";
import { Sources } from "@/components/fresh";
import { Page, Section, Rows, RowItem, AlertCard, PhoneMore } from "@/components/page";
import { Insight, Bullet, Funnel, BalanceLine } from "@/components/charts";
import { Skeleton } from "@/components/ui/skeleton";
import { BuildLine } from "@/pages/build";
import { TodayNotes } from "@/components/notes";
import { SkincareTracker } from "@/components/skincare-tracker";
import { ContactsList } from "@/components/contacts-list";
import { WorkDashboard } from "@/components/work-dashboard";
import { AskBox } from "@/components/ask-box";

function greeting() {
  const h = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: "Europe/London" }).format(new Date()));
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}
const gbp = (n: number, dp = 0) => `£${n.toLocaleString("en-GB", { minimumFractionDigits: dp, maximumFractionDigits: dp })}`;

export function BriefItemCard({ item }: { item: BriefItem }) {
  if (item.kind === "proposal") return <ProposalCard p={item.proposal} compact />;
  if (item.kind === "bank") {
    return (
      <article className="rounded-xl border border-card-border bg-card p-4 sm:p-5 grid gap-2.5 min-w-0">
        <span className="text-[0.7rem] font-semibold uppercase tracking-[0.16em] text-slate">Money</span>
        <h3 className="font-sans font-semibold text-[1.06rem] leading-snug text-ink">{item.title}</h3>
        <p className="text-[0.95rem] text-ink-2 leading-relaxed">{item.detail}</p>
        <Sources chips={item.sources} />
        <BankInput bank={item.bank} fundingOptions={item.fundingOptions} />
      </article>
    );
  }
  if (item.kind === "stale") return <AlertCard area={item.area} level="stale" title={item.title} detail={item.detail} sources={item.sources} href={item.href} />;
  const a = item.alert;
  return <AlertCard area={a.area} level={a.level} title={a.title} detail={a.detail} sources={a.sources} href={a.href} />;
}

const RUNWORD: Record<string, string> = { ok: "ran", partial: "ran in part", failed: "failed", missed: "did not run" };

function AreaInsights({ areas }: { areas: any[] }) {
  const by = Object.fromEntries(areas.map((a) => [a.key, a]));
  const money = by.money, growth = by.growth, patients = by.patients, clinic = by.clinic;
  const src = (a: any) => (a?.sources?.[0]?.text ?? "");
  return (
    <div>
      {money?.extra?.viz?.points?.length > 1 && (() => {
        const v = money.extra.viz;
        const under = v.points.filter((p: any) => p.value < 0);
        const loan = money.extra.availableLoans?.[0];
        return (
          <Insight href="/money" fold="Show the bank by month" foot={src(money)} sentence={under.length ? `The bank is forecast to go overdrawn in ${under.length} ${under.length === 1 ? "month" : "months"}, first in ${under[0].label}.` : `The bank stays in credit every month of the forecast. The lowest month-end is ${gbp(v.low?.bank ?? 0)}, in ${v.low?.month}.`}>
            <BalanceLine points={v.points} floor={v.floor} compare={v.withLoan && loan ? { points: v.withLoan, label: `if the ${gbp(loan.principal)} loan is drawn now` } : null} ariaLabel="Forecast month-end bank balance, with the £10,000 reference line" />
          </Insight>
        );
      })()}
      {growth?.extra?.viz && (() => {
        const v = growth.extra.viz;
        return v.cpb != null ? (
          <Insight href="/growth" foot={src(growth)} sentence={`Each booked consultation is costing ${gbp(v.cpb, 2)}. Our limit is ${gbp(v.cpbTarget)}.`}>
            <Bullet value={v.cpb} target={v.cpbTarget} status={v.cpb <= v.cpbTarget ? "good" : v.cpb <= v.cpbTarget * 1.5 ? "watch" : "bad"} valueLabel={gbp(v.cpb, 2)} targetLabel={`limit ${gbp(v.cpbTarget)}`} ariaLabel={`Cost per booked consultation ${gbp(v.cpb, 2)} against a limit of ${gbp(v.cpbTarget)}`} />
          </Insight>
        ) : <Insight href="/growth" foot={src(growth)} sentence="No consultations have been booked from the ads yet." />;
      })()}
      {patients?.extra?.viz && (
        <Insight href="/patients" fold="Show the funnel" foot={src(patients)} sentence={`${patients.extra.booked} of ${patients.extra.leads} people who asked have booked a consultation.${patients.extra.waiting ? ` ${patients.extra.waiting} have not booked yet.` : ""}`}>
          <Funnel stages={patients.extra.viz.funnel} ariaLabel="From leads to booked consultations to paying patients" />
        </Insight>
      )}
      {clinic?.extra && clinic.extra.fill14 != null && (
        <Insight href="/clinic" foot={src(clinic)} sentence={`The diary is ${Math.round(clinic.extra.fill14 * 100)}% booked over the next 14 days at ${clinic.extra.where}.${clinic.extra.toOpen > 0 ? ` Winchester opens in ${clinic.extra.toOpen} days.` : ""}`}>
          <Bullet value={clinic.extra.fill14 * 100} max={100} status="neutral" valueLabel={`${Math.round(clinic.extra.fill14 * 100)}% booked`} ariaLabel={`Diary ${Math.round(clinic.extra.fill14 * 100)} per cent booked over the next 14 days`} />
        </Insight>
      )}
    </div>
  );
}

export default function HomePage() {
  const { data, isLoading, error, refetch } = useBrief();
  const { data: act } = useActivity();
  const qc = useQueryClient();
  // A link from the morning email opens straight at its question (/?q=<id>).
  const [startId] = useState(() => { const n = Number(new URLSearchParams(window.location.search).get("q")); return Number.isFinite(n) && n > 0 ? n : null; });
  const tick = async (id: number) => { try { await decide(id, "tick"); } finally { qc.invalidateQueries({ queryKey: ["alfred"] }); } };
  const date = new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/London" });

  if (error) {
    const msg = error instanceof Error ? error.message : String(error);
    return (
      <Page>
        <h1 className="font-sans font-semibold text-[1.75rem] text-ink">Today's brief could not be built</h1>
        <p className="text-ink-2">The server said: {msg}. Every area still opens from the tabs.</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => refetch()} className="min-h-[44px] px-6 rounded-full bg-ink text-white text-[0.8rem] font-semibold">Try again</button>
          <button type="button" onClick={() => navigator.clipboard?.writeText(`ALFRED Today failed: ${msg}`)} className="min-h-[44px] px-5 rounded-full border border-ink text-[0.8rem] font-semibold inline-flex items-center gap-2"><Copy className="w-4 h-4" />Copy for Claude</button>
        </div>
      </Page>
    );
  }

  const items = data?.items ?? [];
  const last = act?.runs?.[0];
  return (
    <Page>
      <header className="grid gap-3">
        <p className="text-[1rem] font-semibold text-ink">{greeting()}, David. <span className="font-normal text-ink-2">{date}.</span></p>
        {isLoading || !data ? <Skeleton className="h-28 w-full rounded-[10px]" /> : <div className="pb-6 border-b border-rule"><Verdict state={data.state} text={data.verdict} />{data.operating && <div className="pt-3"><TargetMadeOf op={data.operating} /></div>}</div>}
        <SectionsDropdown />
      </header>

      <AskBox />

      {data && <QuestionStepper questions={data.questions ?? []} handled={data.handled} startId={startId} />}

      {data?.waiting && (data.waiting.approved + data.waiting.answered + data.waiting.asked) > 0 && (
        <p className="text-[0.95rem] text-ink-2 -mt-3"><Link href="/inbox" className="underline">{[data.waiting.approved ? `${data.waiting.approved} ${data.waiting.approved === 1 ? "yes" : "yeses"} of yours will be done ${nextRun()}` : null, data.waiting.answered ? `${data.waiting.answered} ${data.waiting.answered === 1 ? "answer" : "answers"} of yours will be applied ${nextRun()}` : null, data.waiting.asked ? `${data.waiting.asked} ${data.waiting.asked === 1 ? "question" : "questions"} of yours will be answered ${nextRun()}` : null].filter(Boolean).join("; ")}</Link></p>
      )}

      {data && <WorkDashboard who="David" />}
      {data && <SkincareTracker />}
      {data && <ContactsList />}
      {data?.health && <DoNext areas={data.health} needsYou={data.operating?.followUps?.needsYou} />}
      {data && <TodayNotes />}
      {data?.health && <Health areas={data.health} />}
      {data?.operating && <Revenue op={data.operating} />}
      {data?.operating && <FollowUps op={data.operating} />}

      {data && data.dates.length > 0 && (
        <Section title="This week" id="dates" keepOpen note={`${data.dates.length} ${data.dates.length === 1 ? "date" : "dates"}`}>
          <PhoneMore items={data.dates} phone={3} wide={5} more={(n) => `Show ${n} more ${n === 1 ? "date" : "dates"}`} className="grid gap-3 min-w-0"
            render={(shown) => (
              <Rows>
                {shown.map((d, i) => (
                  d.reminderId ? (
                    <RowItem key={i}>
                      <span className="w-[6.5rem] shrink-0 text-[0.92rem] text-ink-2">{d.label}</span>
                      <span className="min-w-0 flex-1 text-[1rem] text-ink">{d.what}</span>
                      <button type="button" onClick={() => tick(d.reminderId!)} className="shrink-0 -my-1 min-h-[40px] px-3 rounded-full border border-line-strong text-[0.82rem] font-semibold text-ink hover:bg-wash">Done</button>
                    </RowItem>
                  ) : (
                  <RowItem key={i} href={d.href}>
                    <span className="w-[6.5rem] shrink-0 text-[0.92rem] text-ink-2">{d.label}</span>
                    <span className="min-w-0 text-[1rem] text-ink">{d.what}</span>
                  </RowItem>
                  )
                ))}
              </Rows>
            )} />
        </Section>
      )}

      {/* Warnings only: questions are asked one at a time at the top (owner, 15 Dec 2026). */}
      {!isLoading && items.length > 0 && (
        <Section title="Worth a look" id="needs" keepOpen note={items.length > 1 ? `${items.length} warnings` : undefined}>
          <PhoneMore items={items} phone={1} wide={3} more={(n) => `Show ${n} more ${n === 1 ? "warning" : "warnings"}`}
            render={(shown) => <div className="grid gap-3 md:grid-cols-2 items-start">{shown.map((it) => <div key={it.id} className="min-w-0"><BriefItemCard item={it} /></div>)}</div>} />
        </Section>
      )}

      {data?.operating && <Insights op={data.operating} />}
      {data?.operating && <Scorecard op={data.operating} />}
      {data?.operating && <ClinicDays op={data.operating} />}
      {data && <Section title="Where things stand" id="stand"><AreaInsights areas={data.areas} /></Section>}

      {data && (
        <p className="text-[0.85rem] text-ink-2 leading-relaxed">
          {data.runs.line}{last ? ` Last: ${last.agent} ${RUNWORD[last.status] ?? last.status} ${dayTime(last.started_at ?? last.finished_at)}.` : ""} <Link href="/activity" className="underline">Activity</Link>
          <br /><BuildLine />
        </p>
      )}
    </Page>
  );
}
