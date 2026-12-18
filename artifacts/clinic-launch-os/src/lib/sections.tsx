// Section menu for long pages (owner, 18 Nov 2026: "On these massive pages we need a sub menu
// floating to the left where we can click down, stuff should be automatically closed and we can
// open it. Do it for the entire build").
// Every <Section> on a page and every section inside an embedded server board registers here. When a
// page has three or more, the sections start closed and a menu floats at the left: sticky beside the
// page on wide screens, a button at the bottom left on phones and tablets. A page with one or two
// sections is left exactly as it was.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useLocation } from "wouter";
import { ChevronDown } from "lucide-react";

export interface SectionItem {
  key: string;
  title: string;
  open: boolean;
  setOpen: (open: boolean) => void;
  go: () => void;
  el: () => Element | null; // for page order
  idx?: number;              // order inside an embedded board
  remote?: boolean;          // lives inside an embedded board
}

interface Ctx { items: SectionItem[]; localCount: number; register: (it: SectionItem) => () => void }
const SectionsCtx = createContext<Ctx | null>(null);
export const useSections = () => useContext(SectionsCtx);
export const MIN_SECTIONS = 3;

function byPageOrder(a: SectionItem, b: SectionItem) {
  const ea = a.el(), eb = b.el();
  if (ea && eb && ea !== eb) return ea.compareDocumentPosition(eb) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
  return (a.idx ?? 0) - (b.idx ?? 0);
}

export function SectionsProvider({ children }: { children: ReactNode }) {
  const map = useRef(new Map<string, SectionItem>());
  const [version, setVersion] = useState(0);
  const register = useCallback((it: SectionItem) => {
    map.current.set(it.key, it);
    setVersion((v) => v + 1);
    return () => { if (map.current.get(it.key) === it) { map.current.delete(it.key); setVersion((v) => v + 1); } };
  }, []);
  const value = useMemo(() => {
    const items = [...map.current.values()].sort(byPageOrder);
    return { items, localCount: items.filter((i) => !i.remote).length, register };
  }, [version, register]);
  return <SectionsCtx.Provider value={value}>{children}</SectionsCtx.Provider>;
}

function Menu({ items, onPick }: { items: SectionItem[]; onPick?: () => void }) {
  const allOpen = items.every((i) => i.open);
  return (
    <nav aria-label="Sections on this page" className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="eyebrow">On this page</span>
        <button type="button" onClick={() => items.forEach((i) => i.setOpen(!allOpen))} className="text-[0.75rem] text-ink-muted underline min-h-[32px]">{allOpen ? "Close all" : "Open all"}</button>
      </div>
      <ul className="border-t border-border">
        {items.map((i) => (
          <li key={i.key} className="border-b border-border">
            <button type="button" onClick={() => { i.go(); onPick?.(); }} className="w-full text-left flex items-start gap-2 py-2 min-h-[40px] text-[0.84rem] leading-snug text-ink hover:text-slate">
              <span aria-hidden className={`mt-[0.45em] inline-block w-1.5 h-1.5 rounded-full shrink-0 ${i.open ? "bg-ink" : "border border-ink-muted"}`} />
              <span className="min-w-0">{i.title}</span>
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}

// The section menu as a closed drop-down (owner, 18 Dec 2026: the left column was not useful; "let it
// be a drop down ... which we can open and close"). Today places it under its header
// itself; every other long page gets it at the top.
export function SectionsDropdown() {
  const s = useSections();
  const [location] = useLocation();
  const [open, setOpen] = useState(false);
  useEffect(() => { setOpen(false); }, [location]);
  const items = s?.items ?? [];
  if (items.length < MIN_SECTIONS) return null;
  return (
    <div className="border border-[rgba(31,42,68,0.12)] rounded-[2px] bg-white">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}
        className="w-full flex items-center justify-between gap-2 px-4 min-h-[44px] text-[0.9rem] font-semibold text-ink">
        <span>On this page <span className="font-normal text-slate">({items.length} sections)</span></span>
        <ChevronDown aria-hidden className={`w-4 h-4 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && <div className="px-4 pb-3"><Menu items={items} onPick={() => setOpen(false)} /></div>}
    </div>
  );
}

const OWN_DROPDOWN = new Set(["/"]);
export function SectionsFrame({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  return (
    <div className="min-w-0">
      {!OWN_DROPDOWN.has(location) && <div className="mb-4"><SectionsDropdown /></div>}
      {children}
    </div>
  );
}
