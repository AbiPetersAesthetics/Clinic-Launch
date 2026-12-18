// The front page of the work (owner, 17 Dec 2026): everything a run needs a person for, split into
// what needs Abi, what needs David and what needs both (one shared list on both screens), in place of the "Plan held", "ACTION" and go-ahead emails.
// Tap a line to see it in full and write to Claude about it; the run that raised it picks the note
// up at its next run and replies under it. ALFRED itself never messages a patient.
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { PROJECT_ID, dayTime } from "@/lib/alfred";
import { NotesThread } from "@/components/notes";
import { Pill, type PillTone } from "@/components/pill";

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

const firstSentence = (t: string) => { const m = t.match(/^.*?[.?!](\s|$)/); return m ? m[0].trim() : t; };
const WHO: Record<string, string> = { Abi: "Abi", David: "David", Both: "Abi and David" };

const TYPE_TONE: Record<string, PillTone> = { message: "watch", reply: "watch", call: "watch", goahead: "good", held: "watch", notes: "watch", order: "info", check: "info", problem: "act", info: "quiet" };

function Line({ f, author }: { f: FlagRow; author: "David" | "Abi" }) {
  const [open, setOpen] = useState(false);
  const lead = firstSentence(f.text);
  const n = f.lastNote;
  return (
    <li className={`border-t border-rule first:border-t-0 ${f.urgent ? "border-l-[3px] border-l-act pl-3 -ml-3" : ""}`}>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="w-full text-left py-4 grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-2 hover:bg-[#FAFBFC]">
        <span className="min-w-0">
          <span className="font-serif text-[1.2rem] text-ink">{f.who ?? f.typeLabel}</span>
          {f.clinic && <span className="ml-2 text-[0.85rem] text-ink-2">{f.clinic}</span>}
        </span>
        <span className="text-[0.82rem] text-ink-2 text-right">{f.since ? shortDate(f.since) : ""}</span>
        <span className="col-span-2 flex flex-wrap gap-1.5">
          {f.urgent && <Pill tone="act">Urgent</Pill>}
          <Pill tone={TYPE_TONE[f.type] ?? "info"}>{f.typeLabel}</Pill>
          <Pill tone="quiet">For {WHO[f.forWhom] ?? f.forWhom}</Pill>
          {n && n.status === "open" && !n.reply && <Pill tone="info">Note waiting for the run</Pill>}
          {n && n.status === "open" && n.reply && <Pill tone="act">Run needs more from you</Pill>}
          {n && n.status !== "open" && <Pill tone="good">Answered</Pill>}
        </span>
        <span className={`col-span-2 block text-[0.97rem] leading-relaxed text-ink ${open ? "" : "line-clamp-2"}`}>{open ? f.text : lead}</span>
        {open && <span className="col-span-2"><State f={f} /></span>}
      </button>
      {open && (
        <div className="pb-5">
          <NotesThread kind={f.kind} itemRef={f.ref} label={`${f.typeLabel}: ${f.who ?? f.ref}`} run={f.run} next={f.next} author={author}
            placeholder="Tell Claude what to do. For example: send it. Or: change it to two sessions, then send. Or: no plan needed." />
        </div>
      )}
    </li>
  );
}

const SECTIONS: { title: string; types: string[] }[] = [
  { title: "Patients waiting for a reply", types: ["message", "reply", "call", "goahead"] },
  { title: "Plans not sent", types: ["held", "notes"] },
  { title: "Skincare", types: ["order"] },
  { title: "To check", types: ["check", "problem", "info"] },
];

function Group({ title, rows, author, empty }: { title: string; rows: FlagRow[]; author: "David" | "Abi"; empty: string }) {
  return (
    <div>
      {title && <h3 className="flex items-center gap-2 pb-1 text-[1rem] font-semibold text-ink">{title} {rows.length ? <Pill tone="ink">{rows.length}</Pill> : null}</h3>}
      {rows.length ? <ul>{rows.map((f) => <Line key={f.key} f={f} author={author} />)}</ul> : <p className="text-[0.9rem] text-ink-2 pt-3">{empty}</p>}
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
    <section className="panel space-y-5" id="work" aria-labelledby="work-h">
      <div className="space-y-1">
        <h2 id="work-h" className="section-title">Needs a person {all.length ? <span className="text-slate">{all.length}</span> : null}</h2>
        <p className="text-[0.9rem] text-ink-2 max-w-[60ch]">The same list on Abi's screen and yours, updated every hour. Tap a name to read it in full and tell Claude what to do.</p>
      </div>
      {all.length === 0 && <p className="text-[0.9rem] text-ink-2 border-t border-rule pt-3">Nothing needs a person right now.</p>}
      {all.length > 0 && (
        <div className="space-y-8 divide-y-0">
          {SECTIONS.map((sec) => ({ ...sec, rows: all.filter((f) => sec.types.includes(f.type) || (sec.title === "To check" && !SECTIONS.some((x) => x.types.includes(f.type)))) }))
            .filter((sec) => sec.rows.length > 0)
            .map((sec) => <Group key={sec.title} title={sec.title} rows={sec.rows} author={who} empty="" />)}
        </div>
      )}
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
