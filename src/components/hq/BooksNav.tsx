import Link from "next/link";
import { isSaudiHq } from "@/lib/hq/base";

const TABS = [
  ["/platform/accounts", "Overview"], ["/platform/accounts/reports", "Reports"], ["/platform/accounts/chart", "Chart of accounts"], ["/platform/accounts/mapping", "Account mapping"],
  ["/platform/accounts/journals", "Journals"], ["/platform/accounts/vat", "VAT"], ["/platform/accounts/year-end", "Year end"], ["/platform/accounts/settings", "Lock date"],
] as const;

/** Horizon HQ (Saudi) has a ZATCA e-invoicing tab too. */
export function BooksNav({ current }: { current: string }) {
  const tabs: readonly (readonly [string, string])[] = isSaudiHq() ? [...TABS.slice(0, 6), ["/platform/accounts/zatca", "ZATCA"], ...TABS.slice(6)] : TABS;
  return (
    <nav className="mb-6 flex flex-wrap gap-2 print:hidden">
      {tabs.map(([href, label]) => (
        <Link key={href} href={href} className={`badge px-3 py-1.5 text-sm ${current === href ? "bg-violet-700 text-white" : "bg-white ring-1 ring-slate-200"}`}>{label}</Link>
      ))}
    </nav>
  );
}
