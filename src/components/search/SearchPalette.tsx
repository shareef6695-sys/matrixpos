"use client";
import { useRouter } from "next/navigation";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { groupHits, KIND_BADGE, KIND_LABEL, matchCommands, normalise, type Command, type SearchHit, type SearchKind } from "@/lib/search";

export interface SearchConfig {
  commands: Command[];
  kinds: SearchKind[];
  /** Keeps each person's recent results apart in a shared browser. */
  userKey: string;
  /** Where records are searched: /api/hq/search or /api/admin/search. */
  endpoint: string;
  placeholder: string;
  /** Prefixes offered as chips, like "inv:". */
  scopeHints: string[];
  /** One line of examples for the empty search. */
  examples: React.ReactNode;
  tone?: "violet" | "brand";
  footnote?: string;
}

const OPEN_EVENT = "hq-search-open";
export const openSearch = () => window.dispatchEvent(new Event(OPEN_EVENT));

// Recently opened results, kept in memory for this tab only: MatrixPOS keeps nothing in browser storage
// (tests/privacy.test.ts). They last while you move between pages and go on reload or sign out.
type Recent = { kind: SearchKind | "page"; id: string; title: string; subtitle?: string; href: string };
const recents = new Map<string, Recent[]>();
const readRecent = (userKey: string) => recents.get(userKey) ?? [];
function saveRecent(userKey: string, r: Recent) {
  recents.clear(); // only ever the person signed in now
  recents.set(userKey, [r, ...readRecent(userKey).filter((x) => x.href !== r.href)].slice(0, 8));
}

/** Opens a section the link points at (#id), even when it's a folded <details>, once the page has drawn it. */
export function revealHash(hash: string) {
  const id = decodeURIComponent(hash.replace(/^#/, ""));
  if (!id) return;
  let tries = 0;
  const go = () => {
    const el = document.getElementById(id);
    if (!el) { if (++tries < 30) setTimeout(go, 100); return; }
    if (el instanceof HTMLDetailsElement) el.open = true;
    el.scrollIntoView({ block: "start", behavior: "smooth" });
    el.querySelector<HTMLElement>("input:not([type=hidden]), select, textarea")?.focus({ preventScroll: true });
  };
  go();
}

const BADGE_CLS: Partial<Record<SearchKind | "page" | "action", string>> = {
  client: "bg-sky-100 text-sky-800", contact: "bg-sky-50 text-sky-700", lead: "bg-amber-100 text-amber-800",
  quote: "bg-indigo-100 text-indigo-800", invoice: "bg-violet-100 text-violet-800", credit: "bg-rose-100 text-rose-800",
  payment: "bg-emerald-100 text-emerald-800", recurring: "bg-violet-50 text-violet-700", bill: "bg-orange-100 text-orange-800",
  supplier: "bg-orange-50 text-orange-700", account: "bg-slate-200 text-slate-700", bank: "bg-teal-100 text-teal-800",
  project: "bg-fuchsia-100 text-fuchsia-800", task: "bg-fuchsia-50 text-fuchsia-700", contract: "bg-lime-100 text-lime-800",
  item: "bg-yellow-100 text-yellow-800", shop: "bg-cyan-100 text-cyan-800",
  product: "bg-emerald-100 text-emerald-800", customer: "bg-sky-100 text-sky-800", sale: "bg-violet-100 text-violet-800",
  posSupplier: "bg-orange-50 text-orange-700", order: "bg-amber-100 text-amber-800", offer: "bg-rose-100 text-rose-800",
  posBill: "bg-orange-100 text-orange-800", ledger: "bg-slate-200 text-slate-700", staff: "bg-fuchsia-100 text-fuchsia-800", store: "bg-cyan-100 text-cyan-800",
  page: "bg-slate-100 text-slate-600",
};
const badge = (k: SearchKind | "page" | "action") => (k === "page" ? "Page" : k === "action" ? "Do" : KIND_BADGE[k]);

/** Bolds the part of the text the query matched, when it matched as written. */
function Mark({ text, q }: { text: string; q: string }) {
  const n = normalise(q);
  if (n.length < 2) return <>{text}</>;
  const i = text.toLowerCase().indexOf(n);
  if (i < 0) return <>{text}</>;
  return <>{text.slice(0, i)}<mark className="rounded bg-yellow-100 px-0.5 text-inherit">{text.slice(i, i + n.length)}</mark>{text.slice(i + n.length)}</>;
}

interface Row { key: string; kind: SearchKind | "page" | "action"; title: string; subtitle?: string; meta?: string; href: string; actions?: { label: string; href: string }[]; recent: Recent }

const TONES = {
  violet: { on: "bg-violet-50", text: "text-violet-900", action: "bg-violet-600 text-white", chip: "border-violet-200 text-violet-700 hover:bg-violet-100", spin: "border-t-violet-600", hint: "hover:bg-violet-100 hover:text-violet-800" },
  brand: { on: "bg-brand-50", text: "text-brand-900", action: "bg-brand-700 text-white", chip: "border-brand-100 text-brand-800 hover:bg-brand-50", spin: "border-t-brand-700", hint: "hover:bg-brand-50 hover:text-brand-800" },
};

/**
 * The search palette for Matrix HQ and the shop back office: Ctrl+K (or /) from anywhere. Finds pages and actions as you type, and records from every module
 * the role can open, with typos, document numbers and amounts. Arrow keys move, Enter opens, Ctrl+Enter opens in a new tab.
 */
export function SearchPalette({ commands, kinds, userKey, endpoint, placeholder, scopeHints, examples, tone = "violet", footnote = "Only shows what your role can open" }: SearchConfig) {
  const T = TONES[tone];
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [hitsFor, setHitsFor] = useState("");
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [active, setActive] = useState(0);
  const [recent, setRecent] = useState<Recent[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const opener = useRef<Element | null>(null);

  const show = useCallback(() => {
    opener.current = document.activeElement;
    setRecent(readRecent(userKey).filter((r) => r.kind === "page" || kinds.includes(r.kind)));
    setOpen(true);
  }, [userKey, kinds]);
  const close = useCallback(() => {
    setOpen(false);
    if (opener.current instanceof HTMLElement) opener.current.focus();
  }, []);

  // Ctrl+K or Cmd+K anywhere; "/" when not typing in a field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName));
      if ((e.key === "k" || e.key === "K") && (e.ctrlKey || e.metaKey) && !e.altKey) {
        e.preventDefault();
        if (open) close(); else show();
      } else if (e.key === "/" && !typing && !open && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        show();
      }
    };
    document.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_EVENT, show);
    return () => { document.removeEventListener("keydown", onKey); window.removeEventListener(OPEN_EVENT, show); };
  }, [open, show, close]);

  useEffect(() => {
    if (open) { setActive(0); requestAnimationFrame(() => input.current?.select()); }
  }, [open]);

  // Records come from the server, a moment after typing stops. Older answers are dropped.
  useEffect(() => {
    if (!open) return;
    const term = q.trim();
    if (!term) { setHits([]); setHitsFor(""); setLoading(false); return; }
    const ctl = new AbortController();
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`${endpoint}?q=${encodeURIComponent(term)}`, { signal: ctl.signal, cache: "no-store" });
        if (!res.ok) throw new Error(String(res.status));
        const body = (await res.json()) as { hits: SearchHit[] };
        setHits(body.hits);
        setHitsFor(term);
        setFailed(false);
      } catch (e) {
        if ((e as Error).name !== "AbortError") setFailed(true);
      } finally {
        if (!ctl.signal.aborted) setLoading(false);
      }
    }, 140);
    return () => { clearTimeout(t); ctl.abort(); };
  }, [q, open, endpoint]);

  const term = q.trim();
  const sections = useMemo(() => {
    const out: { title: string; rows: Row[] }[] = [];
    const cmdRow = (c: Command): Row => ({ key: `c:${c.section}:${c.label}:${c.href}`, kind: c.section === "Actions" ? "action" : "page", title: c.label, subtitle: c.section === "Pages" && c.keywords && !c.keywords.includes(" ") ? c.keywords : undefined, href: c.href, recent: { kind: "page", id: c.href, title: c.label, href: c.href } });
    if (!term) {
      if (recent.length) out.push({ title: "Recent", rows: recent.map((r) => ({ key: `r:${r.href}`, kind: r.kind, title: r.title, subtitle: r.subtitle, href: r.href, recent: r })) });
      const quick = commands.filter((c) => c.section === "Actions").slice(0, 6);
      if (quick.length) out.push({ title: "Quick actions", rows: quick.map(cmdRow) });
      return out;
    }
    const scoped = /^[a-z]+\s*:/i.test(term);
    const cmds = scoped ? [] : matchCommands(term, commands, 5);
    const current = hitsFor === term ? hits : [];
    const hitGroups = groupHits(current).map((g) => ({
      title: KIND_LABEL[g.kind],
      rows: g.hits.map((x): Row => ({ key: `${x.kind}:${x.id}`, kind: x.kind, title: x.title, subtitle: x.subtitle, meta: x.meta, href: x.href, actions: x.actions,
        recent: { kind: x.kind, id: x.id, title: x.title, subtitle: x.subtitle, href: x.href } })),
    }));
    const cmdSection = cmds.length ? [{ title: "Pages and actions", rows: cmds.map(cmdRow) }] : [];
    // Whichever matched better goes first: typing "vat" puts the VAT page first, "MPI-2026" an invoice.
    const cmdsFirst = (cmds[0]?.score ?? 0) >= (current[0]?.score ?? 0);
    return cmdsFirst ? [...cmdSection, ...hitGroups] : [...hitGroups, ...cmdSection];
  }, [term, recent, commands, hits, hitsFor]);
  const rows = useMemo(() => sections.flatMap((s) => s.rows), [sections]);

  useEffect(() => setActive(0), [term, hitsFor]);
  useEffect(() => {
    list.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const go = (r: Row | undefined, newTab = false, href = r?.href) => {
    if (!r || !href) return;
    saveRecent(userKey, r.recent);
    if (newTab) { window.open(href, "_blank", "noopener"); return; }
    setOpen(false);
    setQ("");
    const [path, hash] = href.split("#");
    router.push(path + (hash ? `#${hash}` : ""));
    if (hash) revealHash(hash);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => (rows.length ? (a + 1) % rows.length : 0)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => (rows.length ? (a - 1 + rows.length) % rows.length : 0)); }
    else if (e.key === "Home" && e.ctrlKey) { e.preventDefault(); setActive(0); }
    else if (e.key === "End" && e.ctrlKey) { e.preventDefault(); setActive(Math.max(0, rows.length - 1)); }
    else if (e.key === "Enter") { e.preventDefault(); go(rows[active], e.ctrlKey || e.metaKey); }
    else if (e.key === "Escape") { e.preventDefault(); if (q) setQ(""); else close(); }
    else if (e.key === "Tab") { e.preventDefault(); }
  };

  if (!open) return null;
  let index = -1;
  const waiting = !!term && (loading || hitsFor !== term);
  return (
    <div className="fixed inset-0 z-[60] print:hidden" role="dialog" aria-modal="true" aria-label="Search">
      <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-[1px]" onClick={close} />
      <div className="relative mx-auto mt-0 flex max-h-[100dvh] w-full max-w-2xl flex-col overflow-hidden bg-white shadow-2xl sm:mt-[10vh] sm:max-h-[75vh] sm:rounded-2xl sm:border sm:border-slate-200">
        <div className="flex items-center gap-3 border-b border-slate-200 px-4">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" className="h-5 w-5 shrink-0 text-slate-400" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          <input
            ref={input}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder={placeholder}
            className="h-14 min-w-0 flex-1 bg-transparent text-base text-slate-900 outline-none placeholder:text-slate-400"
            role="combobox"
            aria-expanded="true"
            aria-controls="hq-search-results"
            aria-activedescendant={rows[active] ? `hq-search-${active}` : undefined}
            aria-autocomplete="list"
            autoComplete="off"
            spellCheck={false}
            maxLength={100}
          />
          {waiting && <span className={`h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-slate-200 ${T.spin}`} aria-label="Searching" />}
          <button type="button" onClick={close} className="rounded-md border border-slate-200 px-1.5 py-0.5 text-[11px] font-medium text-slate-500 hover:bg-slate-50">Esc</button>
        </div>

        <div ref={list} id="hq-search-results" role="listbox" aria-label="Results" className="flex-1 overflow-y-auto overscroll-contain p-2">
          {sections.map((s) => (
            <Fragment key={s.title}>
              <div className="px-3 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-wide text-slate-400 first:pt-1">{s.title}</div>
              {s.rows.map((r) => {
                index += 1;
                const i = index;
                const on = i === active;
                return (
                  <div key={r.key} id={`hq-search-${i}`} data-index={i} role="option" aria-selected={on}
                    onMouseMove={() => active !== i && setActive(i)}
                    onClick={(e) => go(r, e.ctrlKey || e.metaKey)}
                    className={`group flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 ${on ? T.on : ""}`}>
                    <span className={`w-16 shrink-0 rounded px-1.5 py-0.5 text-center text-[10px] font-semibold uppercase tracking-wide ${r.kind === "action" ? T.action : BADGE_CLS[r.kind] ?? "bg-slate-100 text-slate-600"}`}>{badge(r.kind)}</span>
                    <span className="min-w-0 flex-1">
                      <span className={`block truncate text-sm ${on ? `font-semibold ${T.text}` : "font-medium text-slate-800"}`}><Mark text={r.title} q={term} /></span>
                      {r.subtitle && <span className="block truncate text-xs text-slate-500"><Mark text={r.subtitle} q={term} /></span>}
                    </span>
                    {r.actions?.map((a) => (
                      <button key={a.href} type="button" onClick={(e) => { e.stopPropagation(); go(r, e.ctrlKey || e.metaKey, a.href); }}
                        className={`hidden shrink-0 rounded-md border bg-white px-2 py-0.5 text-xs font-medium sm:block ${T.chip} ${on ? "" : "sm:invisible sm:group-hover:visible"}`}>{a.label}</button>
                    ))}
                    {r.meta && <span className="shrink-0 text-sm tabular-nums text-slate-600">{r.meta}</span>}
                    {on && <span className="hidden shrink-0 text-xs text-slate-400 sm:inline" aria-hidden="true">↵</span>}
                  </div>
                );
              })}
            </Fragment>
          ))}
          {!rows.length && term && !waiting && (
            <div className="px-4 py-10 text-center text-sm text-slate-500">
              {failed ? "Search isn't available right now. Try again in a moment." : <>Nothing found for <strong className="text-slate-700">{term}</strong>. Try fewer letters, a document number or an amount.</>}
            </div>
          )}
          {!term && (
            <div className="px-3 pb-2 pt-4 text-xs leading-relaxed text-slate-500">
              <p>{examples}</p>
              <p className="mt-1">Search one kind with a prefix: {scopeHints.map((s, n) => <Fragment key={s}>{n ? " " : ""}<button type="button" onClick={() => { setQ(`${s} `); input.current?.focus(); }} className={`rounded bg-slate-100 px-1 font-mono text-slate-600 ${T.hint}`}>{s}</button></Fragment>)}</p>
            </div>
          )}
        </div>

        <div className="hidden items-center gap-4 border-t border-slate-200 bg-slate-50 px-4 py-2 text-[11px] text-slate-500 sm:flex">
          <span><kbd className="font-sans font-semibold">↑↓</kbd> move</span>
          <span><kbd className="font-sans font-semibold">↵</kbd> open</span>
          <span><kbd className="font-sans font-semibold">Ctrl ↵</kbd> new tab</span>
          <span><kbd className="font-sans font-semibold">Esc</kbd> close</span>
          <span className="ml-auto">{footnote}</span>
        </div>
      </div>
    </div>
  );
}
