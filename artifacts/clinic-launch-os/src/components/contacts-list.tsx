// Everyone who got in touch (owner, 18 Dec 2026: "I'm not fully convinced that all of our patients
// are being pulled into ALFRED"). Needs a person only shows the flagged few; this is the whole list
// from the diary desk's sweep of every channel, answered or not, so it is plain that nobody fell
// through. Data: the "contacts" snapshot. Patients are first name and initial only.
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown } from "lucide-react";
import { PROJECT_ID } from "@/lib/alfred";

type Person = { who: string; channel: string; last: string; status: "waiting" | "missed" | "late" | "answered" | "fine"; note: string };
// narrative (owner, 21 Dec 2026): a short plain account of what has happened with patients since the
// last check, above the list, so routine scheduling reads as a story rather than rows.
type Contacts = { people: Person[]; source?: string; notPatients?: number; updatedIso?: string; pushedIso?: string; period?: string; narrative?: string[] };

const GROUPS: { key: Person["status"]; title: string; hint: string; colour: string; open: boolean }[] = [
  { key: "waiting", title: "Waiting for a reply", hint: "Each of these is also on Needs a person", colour: "#A33A3A", open: true },
  { key: "missed", title: "Not answered in time", hint: "Too late to help now, worth a sorry", colour: "#B7791F", open: true },
  { key: "late", title: "Answered, but slowly", hint: "More than two days", colour: "#B7791F", open: false },
  { key: "answered", title: "Answered", hint: "", colour: "#5E7F6A", open: false },
  { key: "fine", title: "Nothing to answer", hint: "Thanks, emoji, already booked", colour: "#C9CFD8", open: false },
];

function Group({ g, people }: { g: (typeof GROUPS)[number]; people: Person[] }) {
  const [open, setOpen] = useState(g.open && people.length > 0);
  return (
    <div className="bg-white border border-[rgba(31,42,68,0.10)] rounded-[2px]" style={{ borderLeft: `5px solid ${people.length ? g.colour : "#D5DDE7"}` }}>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} disabled={!people.length}
        className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left normal-case tracking-normal disabled:cursor-default">
        <span className="flex items-baseline gap-3 min-w-0">
          <span className={`font-serif text-[1.6rem] leading-none tabular ${people.length ? "text-ink" : "text-ink-muted"}`}>{people.length}</span>
          <span className="min-w-0">
            <span className="block text-[0.98rem] font-semibold text-ink">{g.title}</span>
            {g.hint && <span className="block text-[0.82rem] text-ink-2">{g.hint}</span>}
          </span>
        </span>
        {people.length > 0 && <ChevronDown aria-hidden className={`w-5 h-5 shrink-0 text-ink-2 transition-transform ${open ? "rotate-180" : ""}`} />}
      </button>
      {open && (
        <ul className="border-t border-[rgba(31,42,68,0.08)] divide-y divide-[rgba(31,42,68,0.08)]">
          {people.map((p) => (
            <li key={p.who} className="px-4 py-3 grid grid-cols-1 sm:grid-cols-[11rem_1fr] gap-x-4 gap-y-0.5">
              <div className="min-w-0">
                <p className="font-serif text-[1.1rem] leading-tight text-ink">{p.who}</p>
                <p className="text-[0.8rem] text-ink-2">{p.channel} · {p.last}</p>
              </div>
              <p className="text-[0.92rem] text-ink-2 leading-relaxed min-w-0">{p.note}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function ContactsList() {
  const { data } = useQuery<Contacts>({
    queryKey: ["alfred", "contacts"],
    queryFn: () => fetch(`/api/projects/${PROJECT_ID}/contacts`).then((r) => r.json()),
  });
  if (!data?.people?.length) return null;
  const by = (k: Person["status"]) => data.people.filter((p) => p.status === k);
  const when = data.updatedIso ?? data.pushedIso;
  return (
    <section className="space-y-3" id="contacts" aria-labelledby="contacts-h">
      <div>
        <h2 id="contacts-h" className="section-title">Everyone who got in touch</h2>
        <p className="text-[0.9rem] text-ink-2">
          {data.people.length} patients by email, WhatsApp, Instagram, Messenger, texts and the website{data.period ? `, ${data.period}` : ""}.
          {data.notPatients ? ` ${data.notPatients} more were sales pitches, spam or us, and are left out.` : ""}
          {when ? ` Checked ${new Date(when).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" })}.` : ""}
        </p>
      </div>
      {!!data.narrative?.length && (
        <div className="bg-white border border-[rgba(31,42,68,0.10)] rounded-[2px] px-4 py-4 space-y-2">
          <p className="text-[0.8rem] font-semibold uppercase tracking-[0.12em] text-ink-2">What has been happening</p>
          {data.narrative.map((t, i) => <p key={i} className="text-[0.95rem] leading-relaxed text-ink">{t}</p>)}
        </div>
      )}
      <div className="space-y-2">{GROUPS.map((g) => <Group key={g.key} g={g} people={by(g.key)} />)}</div>
      <p className="text-[0.82rem] text-ink-2">Not covered yet: phone calls and voicemail, because the clinic phone is not connected to GHL.</p>
    </section>
  );
}
