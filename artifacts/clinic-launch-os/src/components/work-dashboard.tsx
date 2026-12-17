// The front page of the work (owner, 17 Dec 2026): everything a run needs a person for, split into
// what needs Abi, what needs David and what needs both (one shared list on both screens), in place of the "Plan held", "ACTION" and go-ahead emails.
// Tap a line to see it in full and write to Claude about it; the run that raised it picks the note
// up at its next run and replies under it. ALFRED itself never messages a patient.
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { PROJECT_ID, dayTime } from "@/lib/alfred";
import { NotesThread } from "@/components/notes";

interface FlagRow {
  key: string; kind: string; ref: string; who: string | null; clinic: string | null; type: string; typeLabel: string;
  text: string; forWhom: "Abi" | "David" | "Both"; since: string | null; urgent: boolean; run: string; next: string;
  notesOpen: number; lastNote: { body: string; author: string; status: string; reply: string | null; replied_by: string | null } | null;
}
interface Dash {
  both?: FlagRow[]; forAbi: FlagRow[]; forDavid: FlagRow[];
  sources: { key: string; run: string; pushedIso: string | null; stale: boolean }[];
  lists: { kind: string; label: string; href: string; total: number; needLook: number; updatedIso: string | null }[];
  notes: { waiting: number; needYou: number };
}

export const useWorkDashboard = () => useQuery({
  queryKey: ["alfred", "work-dashboard"],
  queryFn: async () => { const r = await fetch(`/api/projects/${PROJECT_ID}/work-dashboard`, { cache: "no-store" }); if (!r.ok) throw new Error("Could not load"); return (await r.json()) as Dash; },
  refetchInterval: 5 * 60_000,
});

const shortDate = (s: string | null) => (s ? new Date(s.length <= 10 ? `${s}T12:00:00Z` : s).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Europe/London" }) : null);

function State({ f }: { f: FlagRow }) {
  const n = f.lastNote;
  if (!n) return null;
  if (n.status === "open" && n.reply) return <p className="text-[0.88rem] text-act">{n.replied_by}: {n.reply}</p>;
  if (n.status === "open") return <p className="text-[0.88rem] text-slate">{n.author}'s note is waiting for the {f.run}, {f.next}.</p>;
  return <p className="text-[0.88rem] text-good">{n.replied_by ?? "Done"}: {n.reply ?? "done"}</p>;
}

function Line({ f, author }: { f: FlagRow; author: "David" | "Abi" }) {
  const [open, setOpen] = useState(false);
  const head = [f.forWhom === "Both" ? "For Abi and David" : `For ${f.forWhom}`, f.typeLabel, [f.who, f.clinic].filter(Boolean).join(", "), f.since ? `since ${shortDate(f.since)}` : null].filter(Boolean).join(". ");
  return (
    <li className={`border-t border-t-rule border-l-2 ${f.urgent ? "border-l-act" : f.notesOpen ? "border-l-slate" : "border-l-watch"} pl-3 py-3`}>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="w-full text-left space-y-1">
        <span className={`block text-[0.7rem] font-semibold uppercase tracking-[0.14em] ${f.urgent ? "text-act" : "text-slate"}`}>{f.urgent ? `Urgent. ${head}` : head}</span>
        <span className="block text-[0.98rem] text-ink">{f.text}</span>
        <State f={f} />
      </button>
      {open && (
        <div className="mt-3">
          <NotesThread kind={f.kind} itemRef={f.ref} label={`${f.typeLabel}: ${f.who ?? f.ref}`} run={f.run} next={f.next} author={author}
            placeholder="Tell Claude what to do. For example: send it. Or: change it to two sessions, then send. Or: no plan needed." />
        </div>
      )}
    </li>
  );
}

function Group({ title, rows, author, empty }: { title: string; rows: FlagRow[]; author: "David" | "Abi"; empty: string }) {
  return (
    <div className="space-y-1">
      {title && <h3 className="text-[0.72rem] font-semibold uppercase tracking-[0.16em] text-ink">{title} {rows.length ? <span className="text-slate">{rows.length}</span> : null}</h3>}
      {rows.length ? <ul>{rows.map((f) => <Line key={f.key} f={f} author={author} />)}</ul> : <p className="text-[0.9rem] text-ink-2 border-t border-rule pt-3">{empty}</p>}
    </div>
  );
}

// One shared list on both screens (owner, 17 Dec 2026: there is work for Abi, for David and for both).
// who only decides whose name goes on a message written from this screen, and which group is "you".
export function WorkDashboard({ who = "David" }: { who?: "David" | "Abi" }) {
  const { data, isError } = useWorkDashboard();
  if (isError) return <p className="text-[0.9rem] text-act">The work list could not load. Try again in a minute.</p>;
  if (!data) return null;
  const neverReported = data.sources.filter((s) => !s.pushedIso);
  const stale = data.sources.filter((s) => s.pushedIso && s.stale);
  // Owner, 17 Dec 2026: who it is for matters less than seeing it. One list, worst first; each line
  // says who it is mainly for.
  const all = [...(data.both ?? []), ...data.forAbi, ...data.forDavid].sort((x, y) => Number(y.urgent) - Number(x.urgent) || String(x.since ?? "").localeCompare(String(y.since ?? "")));
  return (
    <section className="space-y-5 border-t border-rule pt-6" id="work" aria-labelledby="work-h">
      <div className="space-y-1">
        <h2 id="work-h" className="section-title">Needs a person {all.length ? <span className="text-slate">{all.length}</span> : null}</h2>
        <p className="text-[0.9rem] text-ink-2 max-w-[60ch]">Plans held, patients waiting for a reply and anything else the runs could not finish. The same list on Abi's screen and yours. Tap one to see it and tell Claude what to do; the run that raised it picks your message up at its next run and replies here.</p>
      </div>
      <Group title="" rows={all} author={who} empty="Nothing needs a person right now." />
      {(
        <ul className="grid grid-cols-1 sm:grid-cols-3 gap-x-6">
          {data.lists.map((l) => (
            <li key={l.kind} className="border-t border-rule py-3">
              <a href={l.href} className="block">
                <span className="eyebrow">{l.label}</span>
                <span className="block text-[1.05rem] text-ink">{l.needLook ? `${l.needLook} need a look` : "Nothing to look at"}<span className="text-ink-2">, {l.total} in all</span></span>
                <span className="block text-[0.8rem] text-ink-2">{l.updatedIso ? `List as at ${dayTime(l.updatedIso)}` : "No list yet"}</span>
              </a>
            </li>
          ))}
          <li className="border-t border-rule py-3">
            <a href="/notes" className="block">
              <span className="eyebrow">Notes</span>
              <span className={`block text-[1.05rem] ${data.notes.needYou ? "text-act" : "text-ink"}`}>{data.notes.needYou ? `${data.notes.needYou} need you` : data.notes.waiting ? `${data.notes.waiting} waiting for a run` : "None waiting"}</span>
            </a>
          </li>
        </ul>
      )}
      {(neverReported.length > 0 || stale.length > 0) && (
        <p className="text-[0.8rem] text-ink-2">
          {neverReported.map((s) => `The ${s.run} has not reported here yet.`).join(" ")}
          {stale.map((s) => ` The ${s.run} last reported ${dayTime(s.pushedIso!)}.`).join("")}
        </p>
      )}
    </section>
  );
}
