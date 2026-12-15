// A figure, set like a printed briefing: a small label above, the numeral large in the sans face
// with tabular figures, one comparison line, and the source and age as quiet small print beneath.
// No box: a hairline rule above groups it. "Not measured yet" is a value, with its reason and date.
import { Fresh } from "@/components/fresh";
import type { Kpi } from "@/lib/alfred";

const TONE: Record<string, string> = { good: "text-good", watch: "text-watch", act: "text-act" };
const EDGE: Record<string, string> = { good: "border-t-good", watch: "border-t-watch", act: "border-t-act" };

export function KpiTile({ kpi }: { kpi: Kpi }) {
  const label = kpi.value != null ? `${kpi.label}, ${kpi.value}${kpi.source ? `, ${kpi.source.text}` : ""}` : `${kpi.label}, not measured yet`;
  const stale = kpi.source?.state === "stale";
  return (
    <div role="group" aria-label={label} className={`rounded-[10px] bg-card border border-rule px-4 pt-3.5 pb-3.5 grid gap-1 content-start min-w-0 h-full`}>
      <span className="text-[0.86rem] font-medium text-slate leading-snug">{kpi.label}</span>
      {kpi.value != null ? (
        <b className={`font-serif text-[2.2rem] sm:text-[2.6rem] leading-none font-semibold tracking-[-0.01em] ${stale ? "text-ink-muted" : TONE[kpi.tone ?? ""] ?? "text-ink"}`}>{kpi.value}</b>
      ) : (
        <b className="font-serif text-[1.3rem] leading-snug font-medium text-ink-muted pt-1">Not measured yet</b>
      )}
      {kpi.value != null && kpi.compare && <span className="text-[0.78rem] text-ink-muted leading-snug">{kpi.compare}</span>}
      {kpi.value == null && kpi.notMeasured && <span className="text-[0.78rem] text-ink-muted leading-snug">{kpi.notMeasured.reason}{kpi.notMeasured.from ? `; from ${kpi.notMeasured.from}` : ""}</span>}
      {/* A figure that does not exist yet carries no age: a fresh chip would suggest it was read. */}
      {kpi.source && kpi.value != null && <span><Fresh chip={kpi.source} /></span>}
    </div>
  );
}

export function KpiGrid({ kpis, max = 4 }: { kpis: Kpi[]; max?: number }) {
  const shown = kpis.slice(0, max);
  return (
    <div className={`grid gap-3 grid-cols-2 ${shown.length === 3 ? "lg:grid-cols-3" : "lg:grid-cols-4"}`}>
      {shown.map((k) => <KpiTile key={k.label} kpi={k} />)}
    </div>
  );
}
