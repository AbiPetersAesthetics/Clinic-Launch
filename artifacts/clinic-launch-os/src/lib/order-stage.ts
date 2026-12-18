// The five stages of a skincare order (owner, 18 Dec 2026): to pay, to order, ordered, ready to
// collect, collected. One place decides the stage, so the tracker on Today and the orders list agree.
export type StageKey = "pay" | "order" | "ordered" | "ready" | "collected";
export const STAGES: { key: StageKey; label: string; hint: string; colour: string; next?: { step: string; label: string } }[] = [
  { key: "pay", label: "To pay", hint: "Sold, payment not taken", colour: "#A33A3A", next: { step: "paid", label: "Mark paid" } },
  { key: "order", label: "To order", hint: "Paid, not ordered yet", colour: "#C9A25A", next: { step: "ordered", label: "Mark ordered" } },
  { key: "ordered", label: "Ordered", hint: "On its way. Tap Ready once it is bagged up: the patient is emailed collection times", colour: "#445B72", next: { step: "ready", label: "Ready for collection" } },
  { key: "ready", label: "Ready to collect", hint: "Arrived, on the shelf", colour: "#7FA49A", next: { step: "collected", label: "Mark collected" } },
  { key: "collected", label: "Collected", hint: "Handed over", colour: "#3F7A68" },
];
export function stageOf(o: any): StageKey {
  if (o.collectedAt) return "collected";
  if (o.arrivedAt) return "ready";
  if (o.orderedAt) return "ordered";
  if (!o.paid) return "pay";
  return "order";
}
export const stageInfo = (o: any) => STAGES.find((s) => s.key === stageOf(o))!;
