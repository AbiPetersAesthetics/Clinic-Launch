// A soft filled status pill (owner, 18 Dec 2026): colour carries the status so a list can be read at a glance.
export type PillTone = "act" | "watch" | "good" | "info" | "quiet" | "ink";
export function Pill({ tone = "info", children }: { tone?: PillTone; children: React.ReactNode }) {
  return <span className={`pill pill-${tone}`}>{children}</span>;
}
