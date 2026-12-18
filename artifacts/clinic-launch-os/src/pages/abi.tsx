// Abi's screen (/abi): the clinic dashboard (owner, 17 Dec 2026). What needs a person, today and
// tomorrow in the diary, how the clinic, patients and reviews are doing, plans in follow-up, stock,
// what to film and decisions with David. David's Today is the wider one (money, growth, ads).
import { usePage, useProposals, type Chip } from "@/lib/alfred";
import { ProposalCard } from "@/components/proposal-card";
import { Page, PageHead, Section, Rows, NotYet, Fold, PhoneMore, longDay } from "@/components/page";
import { Sources } from "@/components/fresh";
import { StockList } from "@/pages/clinic/pages";
import { Skeleton } from "@/components/ui/skeleton";
import { ScriptView } from "@/components/script-view";
import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { PROJECT_ID } from "@/lib/alfred";
import { SkincareTracker } from "@/components/skincare-tracker";
import { ContactsList } from "@/components/contacts-list";
import { WorkDashboard, useWorkDashboard } from "@/components/work-dashboard";
import { useBrief } from "@/lib/alfred";
import { Health, FollowUps, ClinicDays } from "@/components/operating";

// The way into Ready for Winchester: days to go, done so far, and the next three things due.
function ReadyCard() {
  const { data } = useQuery({ queryKey: ["alfred", "readiness"], queryFn: async () => { const r = await fetch(`/api/projects/${PROJECT_ID}/readiness`, { cache: "no-store" }); if (!r.ok) throw new Error("Could not load"); return r.json(); } });
  if (!data || data.daysToOpening < 0) return null;
  const next = (data.thisWeek as number[]).map((id) => data.items.find((i: any) => i.id === id)).filter((i: any) => i && i.owner !== "David").slice(0, 3);
  const pct = data.counts.total ? Math.round((100 * data.counts.done) / data.counts.total) : 0;
  return (
    <Link href="/abi/ready" className="block rounded-xl border border-ink p-4 grid gap-3 no-underline">
      <span className="text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-ink-muted">Ready for Winchester</span>
      <b className="font-sans text-[1.25rem] leading-snug font-medium text-ink">{data.daysToFirstPatients > 0 ? `${data.daysToFirstPatients} days to the first patients` : `${data.daysToOpening} days to opening`}, {data.counts.done} of {data.counts.total} done</b>
      <div className="h-1.5 rounded-full bg-muted overflow-hidden"><div className="h-full bg-ink rounded-full" style={{ width: `${pct}%` }} /></div>
      {next.length > 0 && <ul className="grid gap-1 text-[0.9rem] text-ink list-disc pl-5">{next.map((i: any) => <li key={i.id}>{i.title}</li>)}</ul>}
      <span className="text-[0.78rem] font-semibold uppercase tracking-[0.16em] text-ink">Open the list ›</span>
    </Link>
  );
}

function Day({ label, d }: { label: string; d: any }) {
  return (
    <div className="border-t border-line-strong pt-2.5 grid gap-0.5">
      <span className="text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-ink-muted">{label}</span>
      <b className="font-sans tabular text-[1.6rem] leading-[1.1] font-medium text-ink">{d.blocked ? "Blocked out" : d.appts ? `${d.appts} ${d.appts === 1 ? "appointment" : "appointments"}` : "No clinic"}</b>
      <span className="text-[0.8rem] text-ink-muted">{d.appts && !d.blocked ? `${d.clinic}, ${d.first} to ${d.last}${d.consults ? `; ${d.consults} consultation${d.consults === 1 ? "" : "s"}` : ""}` : d.clinic ?? ""}</span>
    </div>
  );
}

export default function AbiPage() {
  const { data } = usePage("abi");
  const { data: props } = useProposals();
  const { data: brief } = useBrief();
  const { data: work } = useWorkDashboard();
  const needs = work ? (work.both?.length ?? 0) + work.forAbi.length + work.forDavid.length : 0;
  const urgent = work ? [...(work.both ?? []), ...work.forAbi, ...work.forDavid].filter((f) => f.urgent).length : 0;
  const joint = (props?.open ?? []).filter((p) => (p.decide_with ?? "").includes("Abi"));
  const greet = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: "Europe/London" }).format(new Date())) < 12 ? "Good morning" : "Hello";
  return (
    <Page>
      <PageHead eyebrow="For Abi" title={`${greet}, Abi.`}>
        {data && <p className="font-sans font-semibold text-[1.3rem] leading-snug text-ink max-w-[46ch]">{[urgent ? `${urgent} urgent` : null, needs ? `${needs} ${needs === 1 ? "thing needs" : "things need"} a person` : null, data.today?.appts && !data.today.blocked ? `${data.today.appts} in clinic today` : null, data.film.length ? `${data.film.length} ${data.film.length === 1 ? "clip" : "clips"} to film this week` : null, joint.length ? `${joint.length} ${joint.length === 1 ? "decision" : "decisions"} to make with David` : null, data.stock.length ? `${data.stock.length} stock ${data.stock.length === 1 ? "item" : "items"} low` : null].filter(Boolean).join(", ") || "Nothing to do here today"}.</p>}
        {data && <Sources chips={data.sources as Chip[]} />}
      </PageHead>
      <WorkDashboard who="Abi" />
      <SkincareTracker who="Abi" />
      <ContactsList />
      {!data ? <Skeleton className="h-40 rounded-xl" /> : (
        <>
          <ReadyCard />
          <div className="grid grid-cols-2 gap-x-5 mt-6"><Day label="Today" d={data.today} /><Day label="Tomorrow" d={data.tomorrow} /></div>
          {brief?.operating && <ClinicDays op={brief.operating} />}
          {brief?.health && <Health areas={brief.health} only={["clinic", "patients", "reputation"]} title="How the clinic is doing" />}
          {brief?.operating && <FollowUps op={brief.operating} />}
          <Section title="Film this week">
            {data.film.length ? <><Rows>{data.film.slice(0, 3).map((v: any) => (
              <li key={v.id} className="py-3 border-b border-border grid gap-1">
                <div className="flex justify-between gap-3"><span className="font-semibold text-ink">{v.title}</span><span className="text-[0.8rem] text-ink-muted">by {longDay(v.filmBy)}</span></div>
                <p className="text-[0.9rem] text-ink">"{v.hook}"</p>
                <ScriptView script={v.script} scriptRef={v.scriptRef} />
              </li>
            ))}</Rows>
            {data.film.length > 3 && <Fold label={`Show the other ${data.film.length - 3}`}><Rows>{data.film.slice(3).map((v: any) => (
              <li key={v.id} className="py-3 border-b border-border grid gap-1">
                <div className="flex justify-between gap-3"><span className="font-semibold text-ink">{v.title}</span><span className="text-[0.8rem] text-ink-muted">by {longDay(v.filmBy)}</span></div>
                <p className="text-[0.9rem] text-ink">"{v.hook}"</p>
                <ScriptView script={v.script} scriptRef={v.scriptRef} />
              </li>
            ))}</Rows></Fold>}</> : <p className="text-[0.9rem] text-ink-muted">Nothing to film this week.</p>}
          </Section>
          {joint.length > 0 && <Section title="To decide with David"><PhoneMore items={joint} phone={1} more={(n) => `Show ${n} more`} render={(shown) => <div className="grid gap-3">{shown.map((p) => <ProposalCard key={p.id} p={p} compact />)}</div>} /></Section>}
          <Section title="Reviews to ask for"><NotYet what={data.reviewsNote} /></Section>
          <Section title="Stock that is low"><StockList compact /></Section>
        </>
      )}
    </Page>
  );
}
