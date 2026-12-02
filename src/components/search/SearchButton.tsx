"use client";
import { useEffect, useState } from "react";
import { openSearch } from "./SearchPalette";

/** Opens the search palette. `bar` is a wide box for a top bar; `icon` is a small button for phones. */
export function SearchButton({ variant = "bar", label = "Search…", className = "" }: { variant?: "bar" | "icon"; label?: string; className?: string }) {
  const [mac, setMac] = useState(false);
  useEffect(() => setMac(/Mac|iPhone|iPad/.test(navigator.platform)), []);
  const icon = (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" className={variant === "icon" ? "h-5 w-5" : "h-4 w-4 shrink-0"} aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
  );
  if (variant === "icon") {
    return <button type="button" onClick={openSearch} aria-label="Search" className={`rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 ${className}`}>{icon}</button>;
  }
  return (
    <button type="button" onClick={openSearch} aria-keyshortcuts="Control+K Meta+K /"
      className={`flex w-full items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-start text-sm text-slate-500 hover:border-slate-300 hover:bg-white ${className}`}>
      {icon}
      <span className="flex-1 truncate">{label}</span>
      <kbd className="rounded border border-slate-200 bg-white px-1.5 text-[11px] font-medium text-slate-500">{mac ? "⌘" : "Ctrl"} K</kbd>
    </button>
  );
}
