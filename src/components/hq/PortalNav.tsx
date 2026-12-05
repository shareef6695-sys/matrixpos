"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [["/portal/home", "Overview"], ["/portal/invoices", "Invoices"], ["/portal/quotes", "Quotes"], ["/portal/statement", "Statement"], ["/portal/warranty", "Warranty"]] as const;

export function PortalNav() {
  const path = usePathname();
  return (
    <nav className="-mb-px flex gap-1 overflow-x-auto text-sm">
      {TABS.map(([href, label]) => (
        <Link key={href} href={href} className={`whitespace-nowrap border-b-2 px-3 py-2 ${path === href ? "border-teal-700 font-semibold text-teal-800" : "border-transparent text-slate-600 hover:text-slate-900"}`}>{label}</Link>
      ))}
    </nav>
  );
}
