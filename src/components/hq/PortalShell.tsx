import Link from "next/link";
import { CompanyLogo } from "./CompanyLogo";
import { PortalNav } from "./PortalNav";
import type { Company } from "@/lib/server/company";

/** The customer portal's frame, in the HQ company's own name (not MatrixPOS). */
export function PortalCard({ co, title, children }: { co: Company; title: string; children: React.ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-6 text-center">{co.logoUrl ? <CompanyLogo url={co.logoUrl} name={co.name} className="mx-auto max-h-14 max-w-[220px]" /> : <div className="text-xl font-bold">{co.name}</div>}</div>
        <div className="card">
          <h1 className="mb-4 text-xl font-bold">{title}</h1>
          {children}
        </div>
        <p className="mt-6 text-center text-xs text-slate-500">{[co.email, co.phone].filter(Boolean).join(" · ")}</p>
      </div>
    </main>
  );
}

export function PortalFrame({ co, clientName, contactName, signOut, children }: { co: Company; clientName: string; contactName: string; signOut: () => Promise<void>; children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white print:hidden">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-4 px-4 py-3">
          <Link href="/portal/home" className="flex items-center gap-2">{co.logoUrl ? <CompanyLogo url={co.logoUrl} name={co.name} className="max-h-9 max-w-[160px]" /> : <span className="font-bold">{co.name}</span>}</Link>
          <div className="text-sm text-slate-600"><b>{clientName}</b> · {contactName}</div>
          <form action={signOut} className="ms-auto"><button className="text-sm text-slate-600 hover:text-slate-900">Sign out</button></form>
        </div>
        <div className="mx-auto max-w-5xl px-4"><PortalNav /></div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-6">{children}</main>
      <footer className="mx-auto max-w-5xl px-4 pb-8 text-xs text-slate-500 print:hidden">{co.name}{co.email ? ` · ${co.email}` : ""}{co.phone ? ` · ${co.phone}` : ""}</footer>
    </div>
  );
}
