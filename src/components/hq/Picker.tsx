"use client";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { quickClient, quickItem, type QuickClient, type QuickItem } from "@/lib/server/actions/hq-crm";
import { quickSupplier } from "@/lib/server/actions/hq-books";

export interface PickerOption { id: string; label: string; hint?: string }
export type QuickKind = "client" | "supplier" | "item";
export type QuickSupplier = { id: string; name: string; currency: string };
export type QuickRecord<K extends QuickKind> = K extends "client" ? QuickClient : K extends "supplier" ? QuickSupplier : QuickItem;

const NOUN: Record<QuickKind, string> = { client: "customer", supplier: "supplier", item: "item" };

/**
 * A list to pick from that you can type in to search, with "Create new" at the bottom. The new record is made in
 * a pop-up over the form, so nothing typed into the form is lost, and comes back selected.
 */
export function Picker<K extends QuickKind>({
  name, options, value, defaultValue, onChange, onCreated, create, placeholder = "Choose…", emptyLabel, required, className = "", small, ariaLabel, base, stockOnly,
}: {
  /** A new item must be a stock item (goods received). */
  stockOnly?: boolean;
  /** The form field the chosen id is sent as. Leave out for a picker that only drives the form's own state. */
  name?: string;
  options: PickerOption[];
  /** Set to control it from the form; otherwise it keeps its own value. */
  value?: string;
  defaultValue?: string;
  onChange?: (id: string) => void;
  /** Called with a new record instead of onChange: the form adds it to its list and selects it. */
  onCreated?: (r: QuickRecord<K>) => void;
  create?: K;
  placeholder?: string;
  /** An entry for "none", shown first. */
  emptyLabel?: string;
  required?: boolean;
  className?: string;
  small?: boolean;
  ariaLabel?: string;
  /** The books' currency, shown on the new item form. */
  base?: string;
}) {
  const [own, setOwn] = useState(defaultValue ?? "");
  const [added, setAdded] = useState<PickerOption[]>([]);
  const all = useMemo(() => [...options, ...added.filter((a) => !options.some((o) => o.id === a.id))], [options, added]);
  const current = value ?? own;
  const selected = all.find((o) => o.id === current);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [creating, setCreating] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();

  const choose = (id: string) => {
    if (value === undefined) setOwn(id);
    onChange?.(id);
    setOpen(false);
    setQuery("");
  };

  // Closes when you click elsewhere.
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) { setOpen(false); setQuery(""); } };
    document.addEventListener("mousedown", off);
    return () => document.removeEventListener("mousedown", off);
  }, [open]);

  const q = query.trim().toLowerCase();
  const shown = (q ? all.filter((o) => `${o.label} ${o.hint ?? ""}`.toLowerCase().includes(q)) : all).slice(0, 200);
  type Entry = { kind: "empty" } | { kind: "option"; o: PickerOption } | { kind: "create" };
  const entries: Entry[] = [
    ...(emptyLabel !== undefined && !q ? [{ kind: "empty" } as Entry] : []),
    ...shown.map((o) => ({ kind: "option", o }) as Entry),
    ...(create ? [{ kind: "create" } as Entry] : []),
  ];
  const pick = (e: Entry) => {
    if (e.kind === "create") { setOpen(false); setCreating(true); }
    else choose(e.kind === "empty" ? "" : e.o.id);
  };

  return (
    <div ref={box} className={`relative ${className}`}>
      {name && <input type="hidden" name={name} value={current} />}
      <input
        ref={input}
        className={`input pe-7 ${small ? "text-xs" : ""}`}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={ariaLabel}
        autoComplete="off"
        required={required}
        value={open ? query : selected?.label ?? (current ? "" : emptyLabel ?? "")}
        placeholder={open ? "Type to search…" : placeholder}
        onFocus={() => { setOpen(true); setActive(0); }}
        onClick={() => setOpen(true)}
        onChange={(e) => { setQuery(e.target.value); setOpen(true); setActive(0); }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setActive((a) => Math.min(a + 1, entries.length - 1)); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
          else if (e.key === "Enter" && open) { e.preventDefault(); if (entries[active]) pick(entries[active]); }
          else if (e.key === "Escape" || e.key === "Tab") { setOpen(false); setQuery(""); }
        }}
      />
      <span className="pointer-events-none absolute end-2 top-1/2 -translate-y-1/2 text-xs text-slate-400">▾</span>
      {open && (
        <ul id={listId} role="listbox" className="absolute z-30 mt-1 max-h-72 w-full min-w-56 overflow-auto rounded-lg border border-slate-200 bg-white py-1 text-sm shadow-lg">
          {!shown.length && q && <li className="px-3 py-1.5 text-slate-500">Nothing matches “{query.trim()}”</li>}
          {entries.map((e, i) => (
            <li
              key={e.kind === "option" ? e.o.id : e.kind}
              role="option"
              aria-selected={i === active}
              className={`cursor-pointer px-3 py-1.5 ${i === active ? "bg-violet-50" : ""} ${e.kind === "create" ? "border-t border-slate-100 font-semibold text-violet-700" : ""}`}
              onMouseEnter={() => setActive(i)}
              onMouseDown={(ev) => { ev.preventDefault(); pick(e); }}
            >
              {e.kind === "empty" ? <span className="text-slate-500">{emptyLabel}</span>
                : e.kind === "create" ? `+ Create new ${NOUN[create!]}${q ? `: “${query.trim()}”` : ""}`
                : <>{e.o.label}{e.o.hint && <span className="ms-2 text-xs text-slate-500">{e.o.hint}</span>}</>}
            </li>
          ))}
        </ul>
      )}
      {creating && create && (
        <QuickCreate
          kind={create}
          base={base}
          stockOnly={stockOnly}
          initialName={query.trim()}
          onClose={() => { setCreating(false); setQuery(""); input.current?.focus(); }}
          onSaved={(r) => {
            const rec = r as QuickRecord<K>;
            setAdded((a) => [...a, { id: rec.id, label: rec.name }]);
            setCreating(false);
            // A form that keeps its own list selects the new record itself, from the record (its list isn't updated yet).
            if (onCreated) { onCreated(rec); if (value === undefined) setOwn(rec.id); setOpen(false); setQuery(""); }
            else choose(rec.id);
          }}
        />
      )}
    </div>
  );
}

/** The pop-up form for a new customer, supplier or item. Drawn outside the page's form, as forms can't be nested. */
export function QuickCreate({ kind, initialName, base, stockOnly, onClose, onSaved }: {
  kind: QuickKind; initialName?: string; base?: string; stockOnly?: boolean; onClose: () => void; onSaved: (r: QuickClient | QuickSupplier | QuickItem) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [stock, setStock] = useState(true);
  useEffect(() => { dialog.current?.showModal(); }, []);
  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setPending(true);
    setError(null);
    try {
      const f = new FormData(e.currentTarget);
      const r = kind === "client" ? await quickClient(f) : kind === "supplier" ? await quickSupplier(f) : await quickItem(f);
      if ("error" in r) setError(r.error);
      else onSaved(r.record);
    } catch {
      setError("It couldn't be saved. Check your connection and try again.");
    } finally {
      setPending(false);
    }
  };
  const field = (label: string, input: React.ReactNode, wide = false) => <div className={wide ? "sm:col-span-2" : ""}><label className="label">{label}</label>{input}</div>;
  return createPortal(
    <dialog ref={dialog} onClose={onClose} onCancel={onClose} className="m-auto max-h-[90vh] w-[calc(100%-2rem)] max-w-xl overflow-auto rounded-xl p-0 shadow-2xl backdrop:bg-slate-900/40">
      <form onSubmit={submit} className="p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-bold">New {NOUN[kind]}</h2>
          <button type="button" className="text-slate-500" onClick={() => dialog.current?.close()} aria-label="Close">✕</button>
        </div>
        {error && <div className="mb-3 rounded-lg border border-red-200 bg-red-50 p-2 text-sm text-red-800">{error}</div>}
        <div className="grid gap-3 sm:grid-cols-2">
          {kind === "client" && <>
            {field("Name", <input name="name" className="input" defaultValue={initialName} required maxLength={160} autoFocus />, true)}
            {field("Arabic name (optional)", <input name="nameAr" className="input" dir="rtl" lang="ar" maxLength={160} />, true)}
            {field("Phone", <input name="phone" className="input" type="tel" maxLength={40} />)}
            {field("Email", <input name="email" className="input" type="email" maxLength={200} />)}
            {field("VAT number (optional)", <input name="vatNumber" className="input" maxLength={30} />)}
            {field("Country", <input name="country" className="input" maxLength={80} placeholder={base === "SAR" ? "Saudi Arabia" : "United Kingdom"} />)}
            {field("Address", <input name="addressLine1" className="input" maxLength={200} placeholder="Street and building" />, true)}
            {field("City", <input name="town" className="input" maxLength={100} />)}
            {field("Postcode", <input name="postcode" className="input" maxLength={20} />)}
            <input type="hidden" name="currency" value={base ?? ""} />
          </>}
          {kind === "supplier" && <>
            {field("Name", <input name="name" className="input" defaultValue={initialName} required maxLength={160} autoFocus />, true)}
            {field("Phone", <input name="phone" className="input" type="tel" maxLength={40} />)}
            {field("Email", <input name="email" className="input" type="email" maxLength={200} />)}
            {field("VAT number (optional)", <input name="vatNumber" className="input" maxLength={30} />)}
            {field("Currency", <input name="currency" className="input uppercase" defaultValue={base} maxLength={3} />)}
            {field("Address", <textarea name="address" className="input min-h-16" maxLength={500} />, true)}
          </>}
          {kind === "item" && <>
            {field("Name", <input name="name" className="input" defaultValue={initialName} required maxLength={160} autoFocus />, true)}
            {stockOnly ? <input type="hidden" name="type" value="stock" /> : <div className="sm:col-span-2 flex gap-4 text-sm">
              <label className="flex items-center gap-2"><input type="radio" name="type" value="stock" checked={stock} onChange={() => setStock(true)} /> Stock item (counts what's on hand)</label>
              <label className="flex items-center gap-2"><input type="radio" name="type" value="service" checked={!stock} onChange={() => setStock(false)} /> Service (no stock)</label>
            </div>}
            {field(`Sale price${base ? ` (${base})` : ""}`, <input name="price" className="input" inputMode="decimal" placeholder="0.00" />)}
            {field(`Cost${base ? ` (${base})` : ""} (optional)`, <input name="cost" className="input" inputMode="decimal" placeholder="0.00" />)}
            {field("Unit", <input name="unit" className="input" maxLength={20} placeholder="each, m, box, hour" />)}
            {field("Code / SKU (optional)", <input name="sku" className="input uppercase" maxLength={40} />)}
            {stock && <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" name="serialized" /> Has serial numbers</label>}
            {field("Description (optional)", <textarea name="description" className="input min-h-14" maxLength={2000} />, true)}
          </>}
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={() => dialog.current?.close()}>Cancel</button>
          <button className="btn-primary" disabled={pending}>{pending ? "Saving…" : `Save and use this ${NOUN[kind]}`}</button>
        </div>
      </form>
    </dialog>,
    document.body,
  );
}
