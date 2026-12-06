import { notFound } from "next/navigation";
import { db } from "@/lib/server/db";
import { companyDetails } from "@/lib/server/company";
import { onlinePay } from "@/lib/server/hq-online-pay";
import { startOnlinePayment } from "@/lib/server/actions/hq-pay";
import { ActionForm } from "@/components/FormMessage";
import { formatMoney, minorToInput } from "@/lib/hq/money";
import { payable } from "@/lib/hq/online-pay";
import { fmtDate } from "@/lib/dates";

// The link's secret is the only key, so the page is never indexed and never passes its address on to other sites.
export const metadata = { title: "Pay invoice", robots: { index: false, follow: false }, referrer: "no-referrer" as const };
export const dynamic = "force-dynamic";

/** The payment link: a client pays what's left on an HQ invoice by card. Drafts are never shown. */
export default async function PayInvoice({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ paid?: string }> }) {
  const { token } = await params;
  const { paid } = await searchParams;
  if (!/^[A-Za-z0-9_-]{40,60}$/.test(token)) notFound();
  const inv = await db.hqInvoice.findUnique({ where: { publicToken: token } });
  if (!inv || inv.status === "DRAFT") notFound();
  const [s, pay] = await Promise.all([companyDetails(), onlinePay()]);
  const left = inv.totalMinor - inv.paidMinor;
  const open = payable(inv.status, inv.totalMinor, inv.paidMinor);
  return (
    <main className="min-h-screen bg-slate-100 px-4 py-10">
      <div className="mx-auto max-w-md space-y-4">
        <div className="card space-y-3">
          <p className="text-sm text-slate-500">{s.name}</p>
          <h1 className="text-xl font-bold">Invoice {inv.number}</h1>
          {inv.title && <p className="text-sm text-slate-600">{inv.title}</p>}
          <dl className="grid grid-cols-2 gap-y-1 text-sm">
            <dt className="text-slate-500">Billed to</dt><dd className="text-end">{inv.billToName}</dd>
            <dt className="text-slate-500">Due</dt><dd className="text-end">{fmtDate(inv.dueDate)}</dd>
            <dt className="text-slate-500">Total</dt><dd className="text-end tabular-nums">{formatMoney(inv.totalMinor, inv.currency)}</dd>
            {inv.paidMinor > 0 && <><dt className="text-slate-500">Paid so far</dt><dd className="text-end tabular-nums">{formatMoney(inv.paidMinor, inv.currency)}</dd></>}
            <dt className="font-semibold">Left to pay</dt><dd className="text-end font-semibold tabular-nums">{inv.status === "VOID" ? "Cancelled" : formatMoney(Math.max(left, 0), inv.currency)}</dd>
          </dl>
        </div>

        {paid && (
          <div className="card bg-emerald-50 text-sm text-emerald-900 ring-emerald-200">
            <p className="font-semibold">Thank you, your payment went through.</p>
            <p className="mt-1">It can take a minute to show on the invoice. Your card company&apos;s receipt comes by email.</p>
          </div>
        )}

        {open && pay.on ? (
          <div className="card">
            <ActionForm action={startOnlinePayment} className="space-y-3" submit={`Pay by card`} pendingLabel="Opening the payment page…">
              <input type="hidden" name="token" value={token} />
              {pay.part ? (
                <div>
                  <label className="label" htmlFor="amount">Amount to pay ({inv.currency})</label>
                  <input id="amount" name="amount" className="input" inputMode="decimal" defaultValue={minorToInput(left, inv.currency)} />
                  <p className="mt-1 text-xs text-slate-500">You can pay all of it or part now and the rest later with this same link.</p>
                </div>
              ) : (
                <p className="text-sm">You&apos;ll pay <b>{formatMoney(left, inv.currency)}</b> on {pay.gateway!.name}&apos;s secure page.</p>
              )}
              {pay.gateway!.mode === "test" && <p className="text-xs font-semibold text-amber-700">Test mode: no real money is taken.</p>}
            </ActionForm>
          </div>
        ) : !paid && (
          <div className="card text-sm text-slate-600">
            {inv.status === "PAID" ? "This invoice is paid in full. Thank you." : inv.status === "VOID" ? "This invoice was cancelled, so there is nothing to pay." : "Online payment isn't available for this invoice. Please pay by bank transfer using the details on the invoice."}
          </div>
        )}

        <p className="text-center text-sm"><a href={`/i/${token}`} className="text-violet-700 underline">View or download the invoice</a></p>
      </div>
    </main>
  );
}
