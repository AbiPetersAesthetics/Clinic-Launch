// The Ask box at the top of Today (owner, 18 Dec 2026): Abi types a question
// such as "founders price for cheek 1ml?" and ALFRED answers from the knowledge
// pack (prices, treatment pages, FAQs, memberships) plus live menu and
// competitor data. See api-server/src/routes/ask.ts.
import { useState } from "react";
import { Send, Loader2, X } from "lucide-react";

type Turn = { role: "user" | "assistant"; content: string };

const EXAMPLES = ["Founders price for cheek filler 1ml?", "How long does Sculptra take to work?", "HarmonyCa with Skinvive price?"];

export function AskBox() {
  const [q, setQ] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function ask(question: string) {
    const text = question.trim();
    if (!text || busy) return;
    setBusy(true);
    setErr("");
    setQ("");
    const history = turns.slice(-6);
    setTurns((t) => [...t, { role: "user", content: text }]);
    try {
      const r = await fetch("/api/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: text, history }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || `The server said ${r.status}`);
      setTurns((t) => [...t, { role: "assistant", content: j.answer }]);
    } catch (e: any) {
      setErr(e?.message || "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  }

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
            <p key={i} className={t.role === "user" ? "text-[0.9rem] text-ink-2" : "text-[1rem] text-ink leading-relaxed whitespace-pre-wrap"}>
              {t.role === "user" ? `You: ${t.content}` : t.content}
            </p>
          ))}
        </div>
      )}
      {busy && <p className="text-[0.9rem] text-ink-2 inline-flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" />Looking it up...</p>}
      {err && <p className="text-[0.9rem] text-act">{err}</p>}

      <form onSubmit={(e) => { e.preventDefault(); ask(q); }} className="flex gap-2">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Ask about prices, treatments, aftercare..."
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
