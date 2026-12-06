import Link from "next/link";
import { Pill } from "@/components/hq/ui";
import { DELIVERY_STATUS, INVOICE_STATUS, ORDER_STATUS, QUOTE_STATUS } from "@/lib/hq/labels";
import { fmtDate } from "@/lib/dates";
import type { ChainDoc, SalesChain as Chain } from "@/lib/server/hq-chain";

function Step({ title, docs, href, map, here, empty }: { title: string; docs: ChainDoc[]; href: string; map: Record<string, { label: string; cls: string }>; here?: string; empty: string }) {
  return (
    <div className="min-w-0 flex-1 rounded-lg bg-slate-50 p-2.5">
      <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</div>
      {docs.map((d) => (
        <div key={d.id} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 py-0.5">
          {d.id === here
            ? <span className="font-mono text-xs font-semibold">{d.number}</span>
            : <Link href={`${href}/${d.id}`} className="font-mono text-xs font-semibold text-violet-700">{d.number}</Link>}
          <Pill s={d.status} map={map} /><span className="text-xs text-slate-500">{fmtDate(d.date)}</span>
        </div>
      ))}
      {!docs.length && <div className="text-xs text-slate-500">{empty}</div>}
    </div>
  );
}

/** The whole sale at a glance: quote → sales order → delivery notes → invoices, each linked. */
export function SalesChain({ chain, here }: { chain: Chain; here?: string }) {
  if (!chain.quote && !chain.order) return null;
  const arrow = <div className="hidden items-center text-slate-400 md:flex" aria-hidden>→</div>;
  return (
    <div className="card mb-4 print:hidden">
      <h2 className="mb-2 text-sm font-semibold">This sale, step by step</h2>
      <div className="flex flex-col gap-2 md:flex-row">
        <Step title="Quote" docs={chain.quote ? [chain.quote] : []} href="/platform/quotes" map={QUOTE_STATUS} here={here} empty="Not from a quote" />
        {arrow}
        <Step title="Sales order" docs={chain.order ? [chain.order] : []} href="/platform/orders" map={ORDER_STATUS} here={here} empty="None yet" />
        {arrow}
        <Step title="Delivery notes" docs={chain.deliveries} href="/platform/deliveries" map={DELIVERY_STATUS} here={here} empty="None yet" />
        {arrow}
        <Step title="Invoices" docs={chain.invoices} href="/platform/invoices" map={INVOICE_STATUS} here={here} empty="None yet" />
      </div>
    </div>
  );
}
