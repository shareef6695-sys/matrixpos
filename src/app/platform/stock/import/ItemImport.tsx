"use client";
import { useActionState, useState, startTransition } from "react";
import Link from "next/link";
import { previewItemImport, runItemImport, type ImportState, type PreviewRow } from "@/lib/server/actions/hq-import";
import { headerLabel, IMPORT_COLUMNS } from "@/lib/hq/item-import";

const ACTION: Record<PreviewRow["action"], { label: string; cls: string }> = {
  create: { label: "New", cls: "bg-emerald-100 text-emerald-800" },
  update: { label: "Update", cls: "bg-sky-100 text-sky-800" },
  unchanged: { label: "No change", cls: "bg-slate-100 text-slate-600" },
  error: { label: "Problem", cls: "bg-red-100 text-red-800" },
};

const csvCell = (v: string) => {
  const safe = /^[=+\-@\t\r]/.test(v) && !/^-?\d+(\.\d+)?$/.test(v) ? `'${v}` : v;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

/** The rows with problems, as CSV that opens in Excel (Arabic included), with the problems in a last column. */
function downloadProblems(rows: PreviewRow[]) {
  const bad = rows.filter((r) => r.action === "error");
  const lines = [[...IMPORT_COLUMNS.map(headerLabel), "Problems / الأخطاء"], ...bad.map((r) => [...r.cells, r.errors.join("; ")])];
  const blob = new Blob(["﻿" + lines.map((l) => l.map(csvCell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "items-to-fix.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function ItemImport({ date, canStock }: { date: string; canStock: boolean }) {
  const [file, setFile] = useState<File | null>(null);
  const [openingDate, setOpeningDate] = useState(date);
  const [filter, setFilter] = useState<"all" | "error">("all");
  const [preview, check, checking] = useActionState<ImportState, FormData>(previewItemImport, undefined);
  const [result, run, running] = useActionState<ImportState, FormData>(runItemImport, undefined);
  const [stage, setStage] = useState<"pick" | "preview" | "done">("pick");
  const shown = stage === "done" ? result : preview;
  const form = () => {
    const fd = new FormData();
    if (file) fd.set("file", file);
    fd.set("openingDate", openingDate);
    return fd;
  };
  const onCheck = () => startTransition(() => { setStage("preview"); check(form()); });
  const onRun = () => startTransition(() => { setStage("done"); run(form()); });
  const c = shown?.counts;
  const rows = (shown?.rows ?? []).filter((r) => filter === "all" || r.action === "error");
  const busy = checking || running;
  const doable = c ? c.create + c.update : 0;
  return (
    <div className="space-y-4">
      <div className="card space-y-3">
        <div className="grid gap-3 sm:grid-cols-[1fr_200px]">
          <div>
            <label className="label" htmlFor="file">Excel or CSV file</label>
            <input id="file" type="file" className="input" accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
              onChange={(e) => { setFile(e.target.files?.[0] ?? null); setStage("pick"); }} />
          </div>
          {canStock && (
            <div>
              <label className="label" htmlFor="openingDate">Opening stock date</label>
              <input id="openingDate" type="date" className="input" value={openingDate} onChange={(e) => setOpeningDate(e.target.value)} />
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="btn-secondary" disabled={!file || busy} onClick={onCheck}>{checking ? "Checking…" : "Check file"}</button>
          {stage !== "pick" && !shown?.done && c && doable > 0 && !shown?.error && (
            <button type="button" className="btn-primary" disabled={busy} onClick={onRun}>
              {running ? "Importing…" : `Import ${doable} item${doable === 1 ? "" : "s"}${c.error ? `, skip ${c.error} with problems` : ""}`}
            </button>
          )}
        </div>
        {stage !== "pick" && shown?.error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{shown.error}</p>}
        {stage === "done" && result?.ok && (
          <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{result.ok} <Link href="/platform/stock" className="font-semibold underline">Go to stock</Link></p>
        )}
        {stage !== "pick" && !!shown?.ignored?.length && <p className="text-xs text-slate-500">Columns not used: {shown.ignored.join(", ")}</p>}
      </div>

      {stage !== "pick" && c && (
        <div className="card p-0">
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3 text-sm">
            <span className="badge bg-emerald-100 text-emerald-800">{c.create} new</span>
            <span className="badge bg-sky-100 text-sky-800">{c.update} to update</span>
            {c.unchanged > 0 && <span className="badge bg-slate-100 text-slate-600">{c.unchanged} no change</span>}
            {c.opening > 0 && <span className="badge bg-amber-100 text-amber-800">{c.opening} with opening stock</span>}
            {c.error > 0 && <span className="badge bg-red-100 text-red-800">{c.error} with problems</span>}
            <span className="ms-auto flex gap-2">
              {c.error > 0 && (
                <>
                  <button type="button" className={`badge px-3 py-1 ${filter === "all" ? "bg-violet-700 text-white" : "bg-white ring-1 ring-slate-200"}`} onClick={() => setFilter("all")}>All</button>
                  <button type="button" className={`badge px-3 py-1 ${filter === "error" ? "bg-violet-700 text-white" : "bg-white ring-1 ring-slate-200"}`} onClick={() => setFilter("error")}>Problems</button>
                  <button type="button" className="btn-secondary py-1 text-xs" onClick={() => downloadProblems(shown!.rows!)}>Download rows to fix</button>
                </>
              )}
            </span>
          </div>
          <div className="max-h-[60vh] overflow-auto">
            <table className="table text-sm">
              <thead><tr><th>Row</th><th></th><th>Code</th><th>Name</th><th className="text-end">Opening</th><th>Details</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.line}>
                    <td className="tabular-nums text-slate-500">{r.line}</td>
                    <td><span className={`badge ${ACTION[r.action].cls}`}>{ACTION[r.action].label}</span></td>
                    <td className="font-mono text-xs">{r.code}</td>
                    <td>{r.name}</td>
                    <td className="text-end tabular-nums">{r.opening ?? ""}</td>
                    <td className="text-xs">
                      {r.errors.length ? <ul className="text-red-700">{r.errors.map((e) => <li key={e}>{e}</li>)}</ul>
                        : r.action === "update" && r.changes.length ? <span className="text-slate-600">Changes {r.changes.join(", ")}</span> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
