// The Ask box at the top of Today (owner, 18 Dec 2026). Abi or David asks anything: prices and
// treatment facts come from the knowledge pack; "find Pete a slot next week" looks up ANS. A booking
// or an email is only ever proposed as a card, and happens when someone taps Book it or Send.
// See api-server/src/routes/ask.ts.
import { useState } from "react";
import { Send, Loader2, X, CalendarCheck, Mail } from "lucide-react";

type Pending =
  | { kind: "booking"; id: string; summary: string; [k: string]: any }
  | { kind: "email"; id: string; summary: string; to: string; subject: string; body: string; [k: string]: any };
type Turn = { role: "user" | "assistant"; content: string; pending?: Pending[] };

const EXAMPLES = ["Founders price for cheek filler 1ml?", "Find a consultation slot next week", "HarmonyCa with Skinvive price?"];

function ActionCard({ p, onDone }: { p: Pending; onDone: (msg: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState<"open" | "done" | "dropped">("open");
  const [err, setErr] = useState("");
  const confirm = async () => {
    setBusy(true); setErr("");
    try {
      const r = await fetch("/api/ask/confirm", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: p }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || `The server said ${r.status}`);
      setState("done"); onDone(j.message);
    } catch (e: any) { setErr(e?.message || "It did not go through."); } finally { setBusy(false); }
  };
  if (state === "dropped") return null;
  return (
    <div className={`rounded-[10px] border px-3 py-3 grid gap-2 ${state === "done" ? "bg-[#EEF0F3] opacity-60 border-rule" : "bg-[#F5F7F9] border-[rgba(31,42,68,0.2)]"}`}>
      <p className="text-[0.9rem] font-semibold text-ink inline-flex items-center gap-2">
        {p.kind === "booking" ? <CalendarCheck className="w-4 h-4" /> : <Mail className="w-4 h-4" />}{p.summary}
      </p>
      {p.kind === "email" && (
        <div className="text-[0.88rem] text-ink-2 whitespace-pre-wrap bg-white rounded-[6px] border border-rule px-3 py-2">
          <b>To:</b> {p.to}{"\n"}<b>Subject:</b> {p.subject}{"\n\n"}{p.body}
        </div>
      )}
      {err && <p className="text-[0.85rem] text-act">{err}</p>}
      {state === "open" && (
        <div className="flex gap-2">
          <button type="button" disabled={busy} onClick={confirm} className="min-h-[40px] px-4 rounded-full bg-ink text-white text-[0.85rem] font-semibold disabled:opacity-50 inline-flex items-center gap-2">
            {busy && <Loader2 className="w-4 h-4 animate-spin" />}{p.kind === "booking" ? "Book it" : "Send"}
          </button>
          <button type="button" disabled={busy} onClick={() => setState("dropped")} className="min-h-[40px] px-4 rounded-full border border-rule text-[0.85rem] text-ink-2">Not this</button>
        </div>
      )}
      {state === "done" && <p className="text-[0.85rem] text-good font-semibold">Done</p>}
    </div>
  );
}

export function AskBox() {
  const [q, setQ] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function ask(question: string) {
    const text = question.trim();
    if (!text || busy) return;
    setBusy(true); setErr(""); setQ("");
    const history = turns.slice(-10).map(({ role, content }) => ({ role, content }));
    setTurns((t) => [...t, { role: "user", content: text }]);
    try {
      const r = await fetch("/api/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: text, history }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || `The server said ${r.status}. Try again in a moment.`);
      setTurns((t) => [...t, { role: "assistant", content: j.answer, pending: j.pending ?? [] }]);
    } catch (e: any) {
      setErr(e?.message || "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  }
  // A confirmation goes into the conversation, so a follow-up ("now email her the time") knows it happened.
  const noteDone = (msg: string) => setTurns((t) => [...t, { role: "assistant", content: `Confirmed: ${msg}` }]);

  return (
    <section aria-label="Ask ALFRED" className="rounded-xl border border-card-border bg-card p-4 sm:p-5 grid gap-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[0.7rem] font-semibold uppercase tracking-[0.16em] text-slate">Ask ALFRED</span>
        {turns.length > 0 && (
          <button type="button" onClick={() => { setTurns([]); setErr(""); }} className="text-[0.75rem] text-ink-2 inline-flex items-center gap-1 min-h-[32px]">
            <X className="w-3.5 h-3.5" />Clear
          </button>
        )}
      </div>

      {turns.length > 0 && (
        <div className="grid gap-2.5">
          {turns.map((t, i) => (
            <div key={i} className="grid gap-2">
              <p className={t.role === "user" ? "text-[0.9rem] text-ink-2" : "text-[1rem] text-ink leading-relaxed whitespace-pre-wrap"}>
                {t.role === "user" ? `You: ${t.content}` : t.content}
              </p>
              {t.pending?.map((p) => <ActionCard key={p.id} p={p} onDone={noteDone} />)}
            </div>
          ))}
        </div>
      )}
      {busy && <p className="text-[0.9rem] text-ink-2 inline-flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" />Looking it up...</p>}
      {err && <p className="text-[0.9rem] text-act">{err}</p>}

      <form onSubmit={(e) => { e.preventDefault(); ask(q); }} className="flex gap-2">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Ask, or say: find Pete a slot next week"
          aria-label="Your question"
          className="flex-1 min-w-0 min-h-[44px] rounded-full border border-rule bg-white px-4 text-[1rem] text-ink outline-none focus:border-ink"
        />
        <button type="submit" disabled={busy || !q.trim()} aria-label="Ask" className="min-h-[44px] min-w-[44px] px-4 rounded-full bg-ink text-white disabled:opacity-40 inline-flex items-center justify-center">
          <Send className="w-4 h-4" />
        </button>
      </form>

      {turns.length === 0 && (
        <div className="flex flex-wrap gap-2">
          {EXAMPLES.map((e) => (
            <button key={e} type="button" onClick={() => ask(e)} className="text-[0.8rem] text-ink-2 border border-rule rounded-full px-3 min-h-[36px]">{e}</button>
          ))}
        </div>
      )}
    </section>
  );
}
