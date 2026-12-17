// A note on any item, answered by the run that owns its list (lib/work.ts in the api-server).
// ALFRED never messages a patient from a note: the run follows its own rules and replies here.
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { PROJECT_ID, dayTime } from "@/lib/alfred";

export interface Note { id: number; kind: string; ref: string; label: string | null; body: string; author: string; status: string; reply: string | null; replied_by: string | null; replied_at: string | null; created_at: string; run: string; next: string | null }

async function j<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { cache: "no-store", ...init });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(body?.error ?? "Something went wrong");
  return body as T;
}

export const useNotes = (kind?: string, ref?: string) => useQuery({
  queryKey: ["alfred", "notes", kind ?? "", ref ?? ""],
  queryFn: () => j<{ notes: Note[]; kinds: any[] }>(`/api/projects/${PROJECT_ID}/notes?${new URLSearchParams({ ...(kind ? { kind } : {}), ...(ref ? { ref } : {}) })}`),
});
export const useNotesSummary = () => useQuery({ queryKey: ["alfred", "notes-summary"], queryFn: () => j<{ waiting: number; needYou: number; replies: (Note & { href: string })[] }>(`/api/projects/${PROJECT_ID}/notes-summary`), refetchInterval: 5 * 60_000 });
export const useWork = (kind: string) => useQuery({ queryKey: ["alfred", "work", kind], queryFn: () => j<any>(`/api/projects/${PROJECT_ID}/work/${kind}`) });

export function NoteLine({ n, onAction }: { n: Note; onAction?: (id: number, a: string) => void }) {
  const state = n.status === "open" ? (n.reply ? "Needs you" : `Waiting for ${n.run}, ${n.next}`) : n.status === "done" ? "Done" : "Closed";
  return (
    <li className="py-3 border-t border-rule space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <span className="eyebrow">{n.author}, {dayTime(n.created_at)}</span>
        <span className={`text-[0.72rem] font-semibold uppercase tracking-[0.14em] ${n.status === "open" ? (n.reply ? "text-act" : "text-slate") : "text-good"}`}>{state}</span>
      </div>
      <p className="text-[0.98rem] text-ink whitespace-pre-wrap">{n.body}</p>
      {n.reply && (
        <div className="border-l-2 border-sage-deep pl-3">
          <p className="text-[0.8rem] text-ink-2">{n.replied_by}{n.replied_at ? `, ${dayTime(n.replied_at)}` : ""}</p>
          <p className="text-[0.95rem] text-ink whitespace-pre-wrap">{n.reply}</p>
        </div>
      )}
      {onAction && (
        <div className="flex gap-4 text-[0.8rem]">
          {n.status === "open" && <button type="button" className="underline text-slate" onClick={() => onAction(n.id, "close")}>Close</button>}
          {n.status !== "open" && <button type="button" className="underline text-slate" onClick={() => onAction(n.id, "reopen")}>Reopen for the next run</button>}
          {n.status === "open" && !n.reply && <button type="button" className="underline text-slate" onClick={() => onAction(n.id, "delete")}>Delete</button>}
        </div>
      )}
    </li>
  );
}

export function NotesThread({ kind, itemRef, label, run, next, author = "David", placeholder }: { kind: string; itemRef: string; label: string; run?: string; next?: string; author?: "David" | "Abi"; placeholder?: string }) {
  const qc = useQueryClient();
  const { data } = useNotes(kind, itemRef);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const refresh = () => { qc.invalidateQueries({ queryKey: ["alfred", "work-dashboard"] }); qc.invalidateQueries({ queryKey: ["alfred", "notes"] }); qc.invalidateQueries({ queryKey: ["alfred", "work"] }); qc.invalidateQueries({ queryKey: ["alfred", "notes-summary"] }); };
  const save = async () => {
    if (!text.trim()) return;
    setBusy(true); setErr(null);
    try {
      await j(`/api/projects/${PROJECT_ID}/notes`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, ref: itemRef, label, body: text, author }) });
      setText(""); refresh();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  const act = async (id: number, action: string) => { await j(`/api/projects/${PROJECT_ID}/notes/${id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) }).catch(() => null); refresh(); };
  const notes = [...(data?.notes ?? [])].reverse();
  return (
    <div className="space-y-3">
      {notes.length > 0 && <ul>{notes.map((n) => <NoteLine key={n.id} n={n} onAction={act} />)}</ul>}
      <label className="block">
        <span className="eyebrow">{author === "Abi" ? "Message for Claude, picked up at the next run" : "Note for the next run"}</span>
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={2000}
          placeholder={placeholder ?? "For example: she said she will decide in January, so pause the follow-ups and ask again on 6 Jan."}
          className="mt-2 w-full border border-rule rounded-[2px] bg-white px-3 py-2 text-[0.95rem] text-ink placeholder:text-ink-muted focus:outline-none focus:border-slate" />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" disabled={busy || !text.trim()} onClick={save}
          className="min-h-[40px] px-4 rounded-[2px] bg-ink text-white text-[0.72rem] font-semibold uppercase tracking-[0.14em] disabled:opacity-40">{busy ? "Saving" : author === "Abi" ? "Send to Claude" : "Leave note"}</button>
        {run && <span className="text-[0.85rem] text-ink-2">Picked up by the {run}{next ? `, next ${next}` : ""}. It replies here.</span>}
      </div>
      {err && <p className="text-[0.85rem] text-act">{err}</p>}
    </div>
  );
}

// On Today: replies from the runs in the last three days, and notes that now need you.
export function TodayNotes() {
  const { data } = useNotesSummary();
  if (!data || (!data.waiting && !data.replies.length)) return null;
  return (
    <section className="space-y-3 border-t border-rule pt-6" id="notes">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="section-title">Notes</h2>
        <a href="/notes" className="text-[0.85rem] text-slate underline">{data.waiting ? `${data.waiting} waiting for a run` : "All notes"}{data.needYou ? `, ${data.needYou} need you` : ""}</a>
      </div>
      {data.replies.length > 0 && (
        <ul>{data.replies.slice(0, 4).map((n) => (
          <li key={n.id} className="py-3 border-t border-rule">
            <a href={n.href} className="block space-y-1">
              <span className="eyebrow">{n.label ?? n.kind}</span>
              <p className="text-[0.95rem] text-ink-2">You: {n.body}</p>
              <p className={`text-[0.95rem] ${n.status === "open" ? "text-act" : "text-ink"}`}>{n.replied_by}: {n.reply}</p>
            </a>
          </li>
        ))}</ul>
      )}
    </section>
  );
}
