// One question at a time (owner, 15 Dec 2026: "the cards make life difficult. It's almost easier to
// just have popups I have to answer"). Only real decisions reach this: reminders sit under This week
// and facts ALFRED can find out are looked up, never asked. Each question is one sentence, one line
// of why and two or three buttons. At most three in a sitting; the rest wait behind one tap.
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { decide, type Proposal } from "@/lib/alfred";
import { afterText } from "@/components/proposal-card";

const AREA: Record<string, string> = { ads: "Ads", money: "Money", clinic: "Clinic", growth: "Growth", patients: "Patients", content: "Studio" };
const SITTING = 3;
const btn = "min-h-[48px] px-6 rounded-full text-[0.95rem] font-semibold disabled:opacity-50";
const firstSentence = (s: string | null) => (s ?? "").split(/(?<=[.?!])\s+/)[0] ?? "";
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

interface Answered { id: number; ask: string; said: string; next: string; at: number }

export function QuestionStepper({ questions, handled, startId }: { questions: Proposal[]; handled?: { reminders: number; lookups: number }; startId?: number | null }) {
  const qc = useQueryClient();
  const [answered, setAnswered] = useState<Answered[]>([]);
  const [allow, setAllow] = useState(SITTING);
  const [detail, setDetail] = useState(false);
  const [values, setValues] = useState<Record<string, string>>({});
  // Tell Claude (owner, 22 Dec 2026): free text on any question, like the patient cards. It goes to the
  // 08:15 run as a note on the card, which reads it before doing anything.
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());

  const gone = new Set(answered.map((a) => a.id));
  let left = questions.filter((q) => !gone.has(q.id));
  // A link from the morning email opens straight at its question.
  if (startId && !answered.length) left = [...left.filter((q) => q.id === startId), ...left.filter((q) => q.id !== startId)];
  const q = answered.length < allow ? left[0] : undefined;
  const last = answered[answered.length - 1];
  const canUndo = !!last && now - last.at < 10_000;

  useEffect(() => { if (!canUndo) return; const t = window.setInterval(() => setNow(Date.now()), 500); return () => window.clearInterval(t); }, [canUndo]);
  useEffect(() => { setDetail(false); setValues({}); setNote(null); setError(null); }, [q?.id]);

  const send = async (p: Proposal, action: "approve" | "reject" | "choose" | "answer" | "snooze" | "ask", said: string, extra: Record<string, unknown> = {}) => {
    setBusy(true); setError(null);
    try {
      const r = await decide(p.id, action, extra);
      const next = action === "snooze" ? "" : action === "reject" ? "Nothing changes." : action === "ask" ? "Claude reads your note at 08:15 before doing anything." : afterText(r.status, r.result);
      setAnswered((a) => [...a, { id: p.id, ask: p.ask ?? p.title, said, next, at: Date.now() }]); setNow(Date.now());
      qc.invalidateQueries({ queryKey: ["alfred"] });
    } catch (e) { setError(e instanceof Error ? e.message : "Could not record that"); }
    finally { setBusy(false); }
  };
  const undo = async () => {
    if (!last) return;
    setBusy(true); setError(null);
    try { await decide(last.id, "undo"); setAnswered((a) => a.slice(0, -1)); qc.invalidateQueries({ queryKey: ["alfred"] }); }
    catch (e) { setError(e instanceof Error ? e.message : "Too late to undo here; change it in the Inbox"); }
    finally { setBusy(false); }
  };

  const lastLine = last && (
    <p className="text-[0.92rem] text-ink-2 flex flex-wrap items-center gap-x-3" aria-live="polite">
      <span><Check aria-hidden className="inline w-4 h-4 -mt-0.5 mr-1 text-good" />{last.said}. {last.next}</span>
      {canUndo && <button type="button" disabled={busy} onClick={undo} className="underline text-slate min-h-[32px]">Undo</button>}
    </p>
  );

  if (!q) {
    const waiting = left.length;
    const lines = [
      handled?.reminders ? `${plural(handled.reminders, "reminder is", "reminders are")} under This week` : null,
      handled?.lookups ? `${plural(handled.lookups, "fact", "facts")} ALFRED is looking up itself` : null,
    ].filter(Boolean);
    if (!answered.length && !waiting) return null;
    return (
      <section aria-label="Questions for you" className="rounded-[10px] border-[1.5px] border-line-strong bg-card p-5 sm:p-6 grid gap-3">
        <h2 className="text-[1.15rem] font-bold text-ink">{waiting ? `That's ${answered.length === 1 ? "one" : answered.length} answered` : "That's everything for today"}</h2>
        {answered.length > 0 && <ul className="grid gap-1.5 text-[0.95rem] text-ink-2">{answered.map((a) => <li key={a.id}><span className="text-ink font-semibold">{a.said}.</span> {a.next}</li>)}</ul>}
        {canUndo && <button type="button" disabled={busy} onClick={undo} className="justify-self-start underline text-slate text-[0.92rem] min-h-[32px]">Undo the last one</button>}
        {waiting > 0 && <button type="button" onClick={() => setAllow((n) => n + SITTING)} className={`${btn} justify-self-start border border-ink text-ink`}>{plural(waiting, "more can wait", "more can wait")}. Ask me now</button>}
        {lines.length > 0 && <p className="text-[0.88rem] text-ink-2 border-t border-border pt-3">Not asked: {lines.join("; ")}.</p>}
        {error && <p className="text-sm text-act" role="alert">{error}</p>}
      </section>
    );
  }

  const kind = q.card_type ?? "approve";
  const fields = q.fields ?? [];
  const outside = q.action_class !== "record";
  const total = Math.min(allow, answered.length + left.length);
  return (
    <section aria-label="A question for you" className="rounded-[10px] border-[1.5px] border-ink bg-card p-5 sm:p-6 grid gap-3.5 min-w-0">
      {lastLine}
      <div className="flex items-center justify-between text-[0.75rem] font-semibold uppercase tracking-[0.14em] text-ink">
        <span>{AREA[q.area] ?? q.area}{q.decide_with ? ` · decide with ${q.decide_with.replace(/ and David|David and /, "")}` : ""}</span>
        <span className="text-ink-2">{answered.length + 1} of {total}</span>
      </div>
      <h2 className="font-sans font-bold text-[1.25rem] sm:text-[1.35rem] leading-snug text-ink">{q.ask ?? q.title}</h2>
      <p className="text-[1rem] text-ink-2 leading-relaxed">{detail ? q.why : firstSentence(q.why)}</p>
      {q.answer && <p className="text-[0.95rem] rounded-lg bg-wash p-3 text-ink"><span className="font-semibold">ALFRED's answer: </span>{q.answer}</p>}
      {detail && (
        <div className="grid gap-1.5 text-[0.9rem] text-ink-2 leading-relaxed border-t border-border pt-3">
          {q.on_approval && <p><span className="font-semibold text-ink">What happens on a yes: </span>{q.on_approval}</p>}
          {q.risk && <p><span className="font-semibold text-ink">Risk: </span>{q.risk}</p>}
          {q.guard && <p><span className="font-semibold text-ink">Checked first: </span>{q.guard}</p>}
          <p>Raised by {q.agent}.{kind === "approve" ? ` ${outside ? "A yes is done at 08:15, checked first and read back." : "A yes is done straight away, with Undo."}` : ""}</p>
        </div>
      )}

      {kind === "approve" && (
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy} onClick={() => send(q, "approve", `${q.ask ?? q.title} ${q.yes_label ?? "Yes"}`)} className={`${btn} bg-ink text-white hover:bg-slate`}>{q.yes_label ?? "Yes"}</button>
          <button type="button" disabled={busy} onClick={() => send(q, "reject", `${q.ask ?? q.title} ${q.no_label ?? "No"}`)} className={`${btn} border border-ink text-ink`}>{q.no_label ?? "No"}</button>
        </div>
      )}
      {kind === "decide" && (
        <div className="flex flex-wrap gap-2">
          {(q.options ?? []).filter((o) => o !== "Other").map((o, i) => <button key={o} type="button" disabled={busy} onClick={() => send(q, "choose", `${q.ask ?? q.title} ${o}`, { option: o })} className={`${btn} ${i === 0 ? "bg-ink text-white hover:bg-slate" : "border border-ink text-ink"}`}>{o}</button>)}
        </div>
      )}
      {kind === "answer" && (
        <form className="grid gap-2.5" onSubmit={(e) => { e.preventDefault(); const v = fields.length ? values : { answer: values.answer ?? "" }; if (!Object.values(v).some((x) => x.trim())) { setError("Type an answer first"); return; } void send(q, "answer", `${q.ask ?? q.title} ${Object.values(v).filter(Boolean).join(", ")}`, { values: v }); }}>
          {(fields.length ? fields : [{ key: "answer", label: "Your answer", type: "text" }]).map((f) => (
            <label key={f.key} className="grid gap-1 text-[0.92rem] text-ink">{f.label}
              <input type={f.type === "date" ? "date" : "text"} inputMode={f.type === "number" ? "decimal" : undefined} value={values[f.key] ?? ""} onChange={(e) => { setError(null); setValues((v) => ({ ...v, [f.key]: e.target.value })); }} className="min-h-[48px] rounded-xl border border-input px-3 text-[1rem] bg-background" />
            </label>
          ))}
          <button type="submit" disabled={busy} className={`${btn} justify-self-start bg-ink text-white`}>Send</button>
        </form>
      )}

      {note !== null && (
        <form className="grid gap-2" onSubmit={(e) => { e.preventDefault(); if (!note.trim()) { setError("Write a note first"); return; } void send(q, "ask", `${q.ask ?? q.title} Note sent`, { question: note.trim() }); }}>
          <label className="grid gap-1 text-[0.92rem] text-ink">Tell Claude
            <textarea autoFocus rows={3} value={note} onChange={(e) => { setError(null); setNote(e.target.value); }} placeholder="Do it differently, hold it, or ask a question" className="rounded-xl border border-input px-3 py-2 text-[1rem] bg-background" />
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={busy} className={`${btn} bg-ink text-white`}>Send to Claude</button>
            <button type="button" onClick={() => setNote(null)} className={`${btn} border border-ink text-ink`}>Cancel</button>
          </div>
        </form>
      )}

      <div className="flex flex-wrap gap-x-5 text-[0.9rem]">
        {note === null && <button type="button" onClick={() => setNote("")} className="underline text-slate min-h-[36px] font-semibold">Tell Claude…</button>}
        <button type="button" onClick={() => setDetail((d) => !d)} aria-expanded={detail} className="underline text-slate min-h-[36px]">{detail ? "Hide the detail" : "Show the detail"}</button>
        <button type="button" disabled={busy} onClick={() => send(q, "snooze", `${q.ask ?? q.title} Asked again tomorrow`)} className="underline text-slate min-h-[36px]">Ask me tomorrow</button>
      </div>
      {error && <p className="text-sm text-act" role="alert">{error}</p>}
    </section>
  );
}
