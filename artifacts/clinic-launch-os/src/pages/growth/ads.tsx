// Ads (owner, 30 Dec 2026: "overhaul advertising... I dont even know what im currently running").
// The page answers four questions in order: what is running, is it working, is everything
// connected, and what is next. What is live comes from Meta's own status, never from the plan.
import { Link } from "wouter";
import { Play } from "lucide-react";
import { useSummary } from "@/lib/alfred";
import { KpiGrid } from "@/components/kpi";
import { NeedsYou } from "@/components/board-shell";
import { Page, PageHead, Section, AreaLinks, longDay } from "@/components/page";
import { Flow, Pill } from "@/components/viz";
import { Skeleton } from "@/components/ui/skeleton";

export const ADS_PAGES = [
  { href: "/patients/pathway", label: "Every lead", note: "Every lead from form to diary, with the accuracy checks" },
  { href: "/growth/ads/every-ad", label: "Every ad and audience", note: "Each ad best first; audience fatigue; the all-time figures" },
  { href: "/growth/ads/last-14-days", label: "Last 14 days", note: "Day by day, and this week against last" },
  { href: "/growth/ads/patient-maths", label: "Patient Maths", note: "Leads, clicks and budget needed for the patients Abi can take" },
  { href: "/growth/ads/simulator", label: "Simulator", note: "What a budget would buy" },
  { href: "/growth/plan", label: "12 month plan", note: "The 12 month calendar, month by month, ideas" },
  { href: "/growth/ads/how-it-works", label: "How it works", note: "The scheduled runs and the data" },
];

interface RunningAd { name: string; what?: string; headline?: string; words?: string; image?: string; video?: boolean; spend: number; leads: number; costPerLead: number | null; clickRate: number | null; tone: "good" | "watch" | "act" | "muted"; note: string; flag?: string }
interface Campaign { id: string; name: string; metaName: string; perDay: number; start: string; stop: string | null; daysLeft: number | null; day: number; spend: number | null; leads: number | null; costPerLead: number | null; audience?: string; goesTo?: string; offer?: string; ads: RunningAd[] }
interface Off { id: string; name: string; start: string; stop: string | null; spend: number | null; leads: number | null; costPerLead: number | null; why?: string }
interface Conn { label: string; state: "live" | "stale" | "off" | "missing"; text: string; checked?: string }

const gbp = (n: number) => `£${n.toFixed(2)}`;
const NOTE = { good: "text-good", watch: "text-watch", act: "text-act", muted: "text-ink-muted" };
const CONN = {
  live: { word: "Live", tone: "good" as const },
  stale: { word: "Check", tone: "act" as const },
  off: { word: "Off", tone: "muted" as const },
  missing: { word: "Not set up", tone: "watch" as const },
};

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="min-w-0"><dt className="eyebrow">{label}</dt><dd className="mt-1 text-[0.95rem] text-ink leading-snug">{children}</dd></div>;
}

function AdCard({ ad }: { ad: RunningAd }) {
  return (
    <li className="border border-border bg-card p-3 sm:p-4 grid grid-cols-[84px_minmax(0,1fr)] sm:grid-cols-[150px_minmax(0,1fr)] gap-4 sm:gap-6 items-start">
      <span className="relative block aspect-[4/5] bg-wash overflow-hidden">
        {ad.image && <img src={ad.image} alt={ad.what ?? ad.name} className="w-full h-full object-cover" />}
        {ad.video && <span className="absolute left-2 bottom-2 inline-flex items-center gap-1 bg-ink text-white text-[0.7rem] font-semibold px-2 py-1"><Play aria-hidden className="w-3 h-3" />Video</span>}
      </span>
      <div className="min-w-0 grid gap-2">
        <h4 className="font-sans font-bold text-[1.05rem] text-ink leading-snug">{ad.name}</h4>
        <p className={`text-[0.92rem] font-semibold leading-snug ${NOTE[ad.tone]}`}>{ad.note}</p>
        {ad.flag && <p className="text-[0.9rem] font-semibold text-act bg-act-bg px-3 py-2 leading-snug">{ad.flag}</p>}
        <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2 max-w-md">
          <Fact label="Leads"><b className="text-[1.25rem] tabular-nums">{ad.leads}</b></Fact>
          <Fact label="Spent"><b className="text-[1.25rem] tabular-nums">{gbp(ad.spend)}</b></Fact>
          <Fact label="Per lead"><b className="text-[1.25rem] tabular-nums">{ad.costPerLead != null ? gbp(ad.costPerLead) : "none"}</b></Fact>
        </dl>
        {ad.words
          ? <p className="text-[0.92rem] text-ink-2 leading-relaxed max-w-[62ch]">{ad.headline && <b className="block text-ink">{ad.headline}</b>}{ad.words}</p>
          : <p className="text-[0.85rem] text-ink-muted">The wording of this ad has not been recorded in ALFRED yet.</p>}
      </div>
    </li>
  );
}

function CampaignPanel({ c }: { c: Campaign }) {
  return (
    <article className="grid gap-5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h3 className="font-serif text-[1.5rem] text-ink leading-tight">{c.name}</h3>
        <Pill tone="good">Live</Pill>
        <span className="text-[0.85rem] text-ink-muted">Day {c.day}{c.stop ? `, ends ${longDay(c.stop)}` : ", no end date"}</span>
      </div>
      <dl className="grid grid-cols-2 sm:grid-cols-4 gap-x-6 gap-y-4">
        <Fact label="Budget"><b>£{c.perDay} a day</b></Fact>
        <Fact label="Spent so far"><b>{c.spend != null ? gbp(c.spend) : "not known"}</b></Fact>
        <Fact label="Leads"><b>{c.leads ?? "not known"}</b></Fact>
        <Fact label="Per lead"><b>{c.costPerLead != null ? gbp(c.costPerLead) : "none yet"}</b></Fact>
        {c.offer && <div className="col-span-2"><Fact label="The offer">{c.offer}</Fact></div>}
        {c.audience && <div className="col-span-2"><Fact label="Who sees it">{c.audience}</Fact></div>}
        {c.goesTo && <div className="col-span-2 sm:col-span-4"><Fact label="What happens when they tap">{c.goesTo}</Fact></div>}
      </dl>
      {c.ads.length > 0
        ? <ul className="grid gap-3">{c.ads.map((a) => <AdCard key={a.name} ad={a} />)}</ul>
        : <p className="text-[0.9rem] text-ink-muted">This campaign is new to ALFRED. Its ads are listed under Every ad and audience until its details are recorded.</p>}
      <p className="text-[0.8rem] text-ink-muted">In Ads Manager this is called "{c.metaName}".</p>
    </article>
  );
}

export default function AdsCommandPage() {
  const { data: s, isLoading, error } = useSummary("ads");
  const x = (s?.extra ?? {}) as any;
  const live: Campaign[] = x.running?.live ?? [];
  const off: Off[] = x.running?.off ?? [];
  const conns: Conn[] = x.connections ?? [];
  const upcoming: { name: string; start: string; end: string | null; perDay: number; conditional: boolean }[] = x.upcoming ?? [];
  const steps: { label: string; value: string; sub: string; pending?: boolean }[] = x.pathway ?? [];
  const nAds = live.reduce((n, c) => n + c.ads.length, 0);
  const broken = conns.filter((c) => c.state === "stale").length;
  return (
    <Page>
      <PageHead eyebrow="Growth · Winchester" title="Ads" back={{ href: "/growth", label: "Growth" }}>
        {error ? <p className="text-act">The Ads summary could not be built: {String((error as Error).message)}</p>
          : isLoading || !s ? <Skeleton className="h-16 w-full max-w-xl rounded-xl" />
          : (
            <div className="grid gap-3">
              <p className="font-serif text-[1.6rem] sm:text-[2rem] leading-[1.2] text-ink max-w-[34ch]">
                {live.length === 0 ? "Nothing is running." : `${live.length === 1 ? "One campaign is" : `${live.length} campaigns are`} running, with ${nAds} ${nAds === 1 ? "ad" : "ads"}, at £${x.running.perDay} a day.`}
              </p>
              <p className="text-[0.95rem] text-ink-2 leading-relaxed max-w-[62ch]">{s.verdict}</p>
              <p className="text-[0.85rem] font-semibold"><a href="#connections" className={`underline underline-offset-4 ${broken ? "text-act" : "text-good"}`}>{broken ? `${broken} ${broken === 1 ? "connection needs" : "connections need"} checking` : "Meta, GoHighLevel and ANS are all feeding in"}</a></p>
            </div>
          )}
      </PageHead>

      {s && (
        <Section title="Running now" keepOpen>
          {live.length ? <div className="grid gap-10">{live.map((c) => <CampaignPanel key={c.id} c={c} />)}</div>
            : <p className="text-ink-2">No campaign is active in Meta, so nothing is being spent.</p>}
        </Section>
      )}

      {s && <Section title="Is it working? This week against last" keepOpen><KpiGrid kpis={s.kpis} max={4} />
        {x.advice?.why && <p className="text-[0.95rem] text-ink-2 leading-relaxed max-w-[70ch]"><b className="text-ink">Budget advice, from Monday's review: {x.advice.action === "hold" ? `hold at £${x.advice.current} a day` : `${x.advice.action} to £${x.advice.proposed} a day`}.</b> {x.advice.why}</p>}
      </Section>}

      {steps.length > 0 && (
        <Section title="From ad to paying patient, since 12 November" keepOpen>
          <Flow steps={steps} ariaLabel={`From ad to paying patient: ${steps.map((st) => `${st.label} ${st.value}`).join(", ")}`} />
          {x.held > 0 && <p className="text-[0.9rem] text-ink-2">{x.held} more {x.held === 1 ? "lead has" : "leads have"} a consultation in the diary but no booked tag in GoHighLevel, so {x.held === 1 ? "it is" : "they are"} not in the booked figure.</p>}
        </Section>
      )}

      <NeedsYou board="ads" summary={s} max={3} />

      {conns.length > 0 && (
        <div id="connections" className="scroll-mt-20">
          <Section title="Connections" keepOpen>
            <ul className="border-t border-border">
              {conns.map((c) => (
                <li key={c.label} className="grid sm:grid-cols-[230px_minmax(0,1fr)] gap-x-6 gap-y-1 py-3 border-b border-border">
                  <span className="flex items-center gap-3 sm:justify-between"><b className="text-ink">{c.label}</b><Pill tone={CONN[c.state].tone}>{CONN[c.state].word}</Pill></span>
                  <span className="text-[0.92rem] text-ink-2 leading-relaxed">{c.text}{c.checked && <span className="text-ink-muted"> Checked by hand {longDay(c.checked)}.</span>}</span>
                </li>
              ))}
            </ul>
          </Section>
        </div>
      )}

      {upcoming.length > 0 && (
        <Section title="Coming up" keepOpen>
          <ul className="border-t border-border">
            {upcoming.map((u) => (
              <li key={u.name} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-3 border-b border-border">
                <b className="text-ink">{u.name}</b>
                <span className="text-[0.92rem] text-ink-2">{longDay(u.start)}{u.end ? ` to ${longDay(u.end)}` : ""}, {u.perDay ? `£${u.perDay} a day` : "budget not set"}{u.conditional ? ", only if agreed" : ""}</span>
              </li>
            ))}
          </ul>
          <p className="text-[0.85rem] text-ink-muted">Planned dates. Nothing switches on without your yes.</p>
        </Section>
      )}

      {off.length > 0 && (
        <Section title={`Switched off (${off.length})`}>
          <ul className="border-t border-border">
            {off.map((o) => (
              <li key={o.id} className="grid sm:grid-cols-[minmax(0,1fr)_auto] gap-x-6 gap-y-1 py-3 border-b border-border">
                <span><b className="text-ink">{o.name}</b>{o.why && <span className="block text-[0.88rem] text-ink-muted">{o.why}</span>}</span>
                <span className="text-[0.92rem] text-ink-2 tabular-nums sm:text-right">{o.spend != null ? gbp(o.spend) : "spend not known"}{o.leads ? `, ${o.leads} leads at ${gbp(o.costPerLead!)}` : ""}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section title="More detail" keepOpen><AreaLinks links={ADS_PAGES} /></Section>
      {s && <p className="text-[0.78rem] text-ink-muted">{s.keeper}. <Link href="/sources" className="underline">Sources</Link></p>}
    </Page>
  );
}
