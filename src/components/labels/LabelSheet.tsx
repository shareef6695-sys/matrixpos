"use client";
import { useMemo, useState } from "react";
import { barcodeSymbol } from "@/lib/pos/barcode-svg";
import { qrPath } from "@/lib/qr";
import { formatMoney, type CurrencyCode } from "@/lib/region";
import { LABEL_FORMATS, formatById, paginate, type LabelFormat } from "@/lib/labels";

export type LabelItem = { productId: string; name: string; pricePence: number; perKg: boolean; barcode: string | null; plu: string | null };
type Row = LabelItem & { count: number };
type Kind = "stock" | "shelf";
type Show = { qr: boolean; price: boolean; date: boolean };

const searchText = (p: LabelItem) => `${p.name} ${p.barcode ?? ""} ${p.plu ?? ""}`.toLowerCase();

export function LabelSheet({ initial, catalogue, initialKind, initialFormat, qrBase, date, reference, store, currency = "GBP" }: {
  initial: Row[]; catalogue: LabelItem[]; initialKind: Kind; initialFormat: string; qrBase: string; date: string; reference: string | null; store: string | null; currency?: CurrencyCode;
}) {
  const formatGBP = (n: number) => formatMoney(n, currency);
  const [rows, setRows] = useState<Row[]>(initial);
  const [kind, setKind] = useState<Kind>(initialKind);
  const [formatId, setFormatId] = useState(initialFormat);
  const [show, setShow] = useState<Show>({ qr: true, price: true, date: initialKind === "stock" });
  const [skip, setSkip] = useState(0);
  const [q, setQ] = useState("");
  const fmt = formatById(formatId);

  const qrs = useMemo(() => {
    const m = new Map<string, { size: number; path: string }>();
    for (const r of rows) if (!m.has(r.productId)) m.set(r.productId, qrPath(qrBase + r.productId));
    return m;
  }, [rows, qrBase]);
  const labels = rows.flatMap((r) => Array<Row>(Math.max(0, r.count)).fill(r));
  const matches = q.trim().length >= 2 ? catalogue.filter((p) => searchText(p).includes(q.trim().toLowerCase())).slice(0, 8) : [];

  const setCount = (i: number, n: number) => setRows((rs) => rs.map((r, k) => (k === i ? { ...r, count: Math.max(0, Math.min(1000, Number.isFinite(n) ? Math.round(n) : 0)) } : r)));
  const add = (p: LabelItem) => { setRows((rs) => (rs.some((r) => r.productId === p.productId) ? rs : [...rs, { ...p, count: 1 }])); setQ(""); };

  const render = (r: Row | null, i: number) => (
    <div key={i} className="label-cell" style={{ width: `${fmt.w}mm`, height: `${fmt.h}mm` }}>
      {r && <Label row={r} fmt={fmt} kind={kind} show={show} qr={qrs.get(r.productId)!} date={date} reference={reference} store={store} currency={currency} />}
    </div>
  );

  return (
    <div className="label-root">
      <style>{printCss(fmt)}</style>
      <div className="no-print grid gap-6 xl:grid-cols-[1fr_340px]">
        <div className="card overflow-x-auto p-0">
          <table className="table">
            <thead><tr><th>Product</th><th>Barcode</th><th className="text-end">Price</th><th className="text-end">Labels</th><th /></tr></thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.productId}>
                  <td className="font-medium">{r.name}</td>
                  <td className="text-slate-500">{r.barcode ?? (r.perKg ? (r.plu ? `PLU ${r.plu}` : "weighed") : <span className="text-amber-700">none</span>)}</td>
                  <td className="text-end">{formatGBP(r.pricePence)}{r.perKg && "/kg"}</td>
                  <td className="text-end"><input type="number" min={0} max={1000} value={r.count} onChange={(e) => setCount(i, e.target.valueAsNumber)} className="input w-20 text-end" aria-label={`Labels for ${r.name}`} /></td>
                  <td className="text-end"><button type="button" onClick={() => setRows((rs) => rs.filter((_, k) => k !== i))} className="text-sm text-slate-500 hover:text-red-600">Remove</button></td>
                </tr>
              ))}
              {!rows.length && <tr><td colSpan={5} className="p-6 text-center text-slate-500">Add products below to print their labels.</td></tr>}
            </tbody>
          </table>
          <div className="relative border-t border-slate-100 p-3">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Add a product: type a name, barcode or PLU" className="input" aria-label="Add a product" />
            {matches.length > 0 && (
              <ul className="absolute start-3 end-3 z-10 mt-1 max-h-72 overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-lg">
                {matches.map((p) => (
                  <li key={p.productId}><button type="button" onClick={() => add(p)} className="flex w-full justify-between px-3 py-2 text-start text-sm hover:bg-slate-50"><span>{p.name}</span><span className="text-slate-500">{p.barcode ?? p.plu ?? ""}</span></button></li>
                ))}
              </ul>
            )}
          </div>
        </div>
        <div className="card h-fit space-y-3">
          <div><label className="label" htmlFor="lbl-kind">Label type</label>
            <select id="lbl-kind" className="input" value={kind} onChange={(e) => { const k = e.target.value as Kind; setKind(k); setShow((x) => ({ ...x, date: k === "stock" })); }}>
              <option value="stock">Item label (stick on each item)</option>
              <option value="shelf">Shelf-edge label (big price)</option>
            </select>
          </div>
          <div><label className="label" htmlFor="lbl-format">Printer and label size</label>
            <select id="lbl-format" className="input" value={formatId} onChange={(e) => setFormatId(e.target.value)}>
              {LABEL_FORMATS.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            </select>
          </div>
          {fmt.sheet && <div><label className="label" htmlFor="lbl-skip">Labels already used on the first sheet</label><input id="lbl-skip" type="number" min={0} max={fmt.sheet.cols * fmt.sheet.rows - 1} value={skip} onChange={(e) => setSkip(Math.max(0, e.target.valueAsNumber || 0))} className="input w-24" /></div>}
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            <label className="flex items-center gap-2"><input type="checkbox" checked={show.price} onChange={(e) => setShow({ ...show, price: e.target.checked })} /> Price</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={show.qr} onChange={(e) => setShow({ ...show, qr: e.target.checked })} /> QR code</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={show.date} onChange={(e) => setShow({ ...show, date: e.target.checked })} /> Date{reference ? " and reference" : ""}</label>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-primary" disabled={!labels.length} onClick={() => window.print()}>Print {labels.length} label{labels.length === 1 ? "" : "s"}</button>
            <button type="button" className="btn-secondary" onClick={() => setRows((rs) => rs.map((r) => ({ ...r, count: 1 })))}>One of each</button>
          </div>
          <p className="text-xs text-slate-500">
            {fmt.sheet ? "In the print window choose A4, scale 100% (or “Actual size”) and no margins." : `In the print window pick your label printer, paper size ${fmt.w} × ${fmt.h} mm, scale 100% and no margins.`}
            {" "}The QR code opens the product in the back office.
          </p>
        </div>
      </div>

      <h2 className="no-print mb-2 mt-6 text-sm font-semibold text-slate-500">Preview</h2>
      <div className="label-print">
        {fmt.sheet ? (
          paginate(labels, fmt.sheet.cols * fmt.sheet.rows, skip).map((page, p) => (
            <div key={p} className="label-page" style={{
              padding: `${fmt.sheet!.top}mm 0 0 ${fmt.sheet!.left}mm`,
              gridTemplateColumns: `repeat(${fmt.sheet!.cols}, ${fmt.w}mm)`, gridAutoRows: `${fmt.h}mm`,
              columnGap: `${fmt.sheet!.gapX}mm`, rowGap: `${fmt.sheet!.gapY}mm`,
            }}>
              {page.map(render)}
            </div>
          ))
        ) : (
          <div className="label-roll">{labels.map(render)}</div>
        )}
      </div>
    </div>
  );
}

function printCss(fmt: LabelFormat) {
  return `
.label-print { color: #000; font-family: Arial, Helvetica, sans-serif; }
.label-cell { overflow: hidden; box-sizing: border-box; background: #fff; }
.label-page { display: grid; width: 210mm; height: 297mm; box-sizing: border-box; background: #fff; margin-bottom: 8mm; box-shadow: 0 1px 4px rgba(0,0,0,.15); align-content: start; }
.label-page .label-cell { outline: 1px dashed #cbd5e1; }
.label-roll { display: flex; flex-wrap: wrap; gap: 4mm; }
.label-roll .label-cell { outline: 1px solid #cbd5e1; border-radius: 1.5mm; }
@media print {
  @page { size: ${fmt.sheet ? "A4 portrait" : `${fmt.w}mm ${fmt.h}mm`}; margin: 0; }
  html, body { background: #fff !important; }
  aside, main > :not(.label-root), .no-print { display: none !important; }
  .min-h-screen { min-height: 0 !important; }
  main { padding: 0 !important; }
  .label-print, .label-print * { visibility: visible; }
  .label-page { margin: 0; box-shadow: none; break-after: page; }
  .label-page .label-cell, .label-roll .label-cell { outline: none; }
  .label-roll { display: block; }
  .label-roll .label-cell { break-after: page; }
  .label-roll .label-cell:last-child, .label-page:last-child { break-after: auto; }
}`;
}

function Label({ row, fmt, kind, show, qr, date, reference, store, currency }: {
  row: Row; fmt: LabelFormat; kind: Kind; show: Show; qr: { size: number; path: string }; date: string; reference: string | null; store: string | null; currency: CurrencyCode;
}) {
  const { w, h } = fmt;
  const pad = Math.min(2, h * 0.07);
  const price = `${formatMoney(row.pricePence, currency)}${row.perKg ? "/kg" : ""}`;
  const sym = row.barcode ? barcodeSymbol(row.barcode) : null;
  const meta = [date, reference, store].filter(Boolean).join(" · ");
  // On small labels with a barcode the QR would squeeze the bars too thin, so it only appears when there is room.
  const roomForQr = show.qr && (!sym || w >= 45);

  if (kind === "shelf") {
    const qrSize = Math.min(h * 0.36, w * 0.22);
    return (
      <div style={{ padding: `${pad}mm`, height: "100%", boxSizing: "border-box", display: "flex", flexDirection: "column" }}>
        <div style={{ fontWeight: 700, fontSize: `${Math.max(2.2, h * 0.1)}mm`, lineHeight: 1.15, maxHeight: `${h * 0.25}mm`, overflow: "hidden" }}>{row.name}</div>
        {show.price && <div style={{ fontWeight: 800, fontSize: `${h * (sym || roomForQr ? 0.3 : 0.42)}mm`, lineHeight: 1, marginTop: "auto", letterSpacing: "-0.02em" }}>{price}</div>}
        <div style={{ display: "flex", alignItems: "flex-end", gap: "1.5mm", marginTop: "auto" }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            {sym && <Bars sym={sym} height={h * 0.16} digits={Math.max(1.6, h * 0.055)} maxWidth={w * 0.5} />}
            {!sym && row.plu && <div style={{ fontSize: `${Math.max(1.8, h * 0.07)}mm` }}>PLU {row.plu}</div>}
            {show.date && meta && <div style={{ fontSize: `${Math.max(1.5, h * 0.05)}mm`, color: "#333" }}>{meta}</div>}
          </div>
          {roomForQr && <Qr qr={qr} size={qrSize} />}
        </div>
      </div>
    );
  }

  const qrSize = Math.min(h - pad * 2 - (show.date ? 3 : 0), w * 0.32);
  return (
    <div style={{ padding: `${pad}mm`, height: "100%", boxSizing: "border-box", display: "flex", gap: "1.2mm" }}>
      <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
        <div style={{ fontWeight: 700, fontSize: `${Math.max(1.9, Math.min(3.2, h * 0.095))}mm`, lineHeight: 1.12, maxHeight: `${h * (sym ? 0.25 : 0.45)}mm`, overflow: "hidden" }}>{row.name}</div>
        {show.price && <div style={{ fontWeight: 800, fontSize: `${Math.max(2.6, Math.min(6, h * 0.15))}mm`, lineHeight: 1.1 }}>{price}</div>}
        <div style={{ marginTop: "auto" }}>
          {sym ? <Bars sym={sym} height={h * (show.date && !roomForQr ? 0.24 : 0.3)} digits={Math.max(1.5, Math.min(2.4, h * 0.07))} />
            : row.plu ? <div style={{ fontSize: `${Math.max(1.8, h * 0.08)}mm` }}>PLU {row.plu}</div> : null}
          {show.date && meta && !roomForQr && <div style={{ fontSize: `${Math.max(1.4, h * 0.055)}mm`, whiteSpace: "nowrap", overflow: "hidden" }}>{meta}</div>}
        </div>
      </div>
      {roomForQr && (
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", width: `${qrSize}mm` }}>
          <Qr qr={qr} size={qrSize} />
          {show.date && <div style={{ fontSize: `${Math.max(1.4, h * 0.055)}mm`, lineHeight: 1.1, textAlign: "center", marginTop: "0.5mm" }}>{date}{reference && <><br />{reference}</>}</div>}
        </div>
      )}
    </div>
  );
}

function Bars({ sym, height, digits, maxWidth }: { sym: NonNullable<ReturnType<typeof barcodeSymbol>>; height: number; digits: number; maxWidth?: number }) {
  const total = sym.quietLeft + sym.modules.length + sym.quietRight;
  const rects: React.ReactNode[] = [];
  for (let i = 0; i < sym.modules.length; ) {
    if (sym.modules[i] !== "1") { i++; continue; }
    let j = i;
    while (sym.modules[j] === "1") j++;
    rects.push(<rect key={i} x={sym.quietLeft + i} y={0} width={j - i} height={1} />);
    i = j;
  }
  return (
    <div style={{ maxWidth: maxWidth ? `${maxWidth}mm` : undefined }}>
      <svg viewBox={`0 0 ${total} 1`} preserveAspectRatio="none" shapeRendering="crispEdges" style={{ display: "block", width: "100%", height: `${height}mm` }} role="img" aria-label={`Barcode ${sym.text}`}>
        <g fill="#000">{rects}</g>
      </svg>
      <div style={{ fontSize: `${digits}mm`, lineHeight: 1, marginTop: "0.4mm", textAlign: "center", letterSpacing: "0.08em", fontFamily: "ui-monospace, monospace" }}>{sym.text}</div>
    </div>
  );
}

function Qr({ qr, size }: { qr: { size: number; path: string }; size: number }) {
  return (
    <svg viewBox={`-1 -1 ${qr.size + 2} ${qr.size + 2}`} shapeRendering="crispEdges" style={{ display: "block", width: `${size}mm`, height: `${size}mm`, flexShrink: 0 }} role="img" aria-label="QR code">
      <path d={qr.path} fill="#000" />
    </svg>
  );
}
