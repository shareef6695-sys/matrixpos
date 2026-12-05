import { hqBase } from "@/lib/hq/base";
import { seller } from "@/lib/legal";
import { fmtDate } from "@/lib/dates";

/**
 * "VAT on documents": how VAT is filled in on quotes, invoices, sales orders, bills and purchase orders for this
 * HQ. The rates follow the HQ's country (Horizon HQ: Saudi 15% and 0%; Matrix HQ: UK 20%, 5% and 0%), so there is
 * nothing to pick; charging VAT at all is switched on in the server's environment.
 */
export function VatRatesCard({ registeredFrom }: { registeredFrom: string | null }) {
  const b = hqBase();
  const s = seller();
  const saudi = b.country === "SA";
  const envFile = saudi ? "app.env on the Riyadh server" : "Vercel (Settings → Environment Variables)";
  return (
    <div className="card mb-6">
      <h2 className="mb-1 font-semibold">VAT on documents</h2>
      <p className="mb-3 text-sm text-slate-600">
        The rates follow the company&apos;s country: <b>{saudi ? "Saudi Arabia (ZATCA)" : "United Kingdom (HMRC)"}</b>. New lines start at <b>{b.vatRate}%</b>, and each line has a VAT list to change it.
      </p>
      <table className="table mb-3 max-w-2xl text-sm">
        <thead><tr><th>Rate</th><th>Use it for</th></tr></thead>
        <tbody>
          {saudi ? (
            <>
              <tr><td className="font-semibold">15% standard</td><td>Almost everything sold or bought in Saudi Arabia. The default on new lines.</td></tr>
              <tr><td className="font-semibold">0% zero-rated</td><td>Sales to clients outside Saudi Arabia (exports, box 4 of the return), or zero-rated sales at home (box 3).</td></tr>
              <tr><td className="font-semibold">Zero-rated, exempt, out of scope</td><td>On a bill or purchase order, choose it in the <b>VAT</b> list at the top: its lines then carry no VAT and go in boxes 10 or 11.</td></tr>
              <tr><td className="font-semibold">Reverse charge, imports</td><td>Also in that list on bills and purchase orders: the 15% is worked out for you.</td></tr>
            </>
          ) : (
            <>
              <tr><td className="font-semibold">20% standard</td><td>Most sales and purchases. The default on new lines.</td></tr>
              <tr><td className="font-semibold">5% reduced</td><td>Reduced-rate goods and services.</td></tr>
              <tr><td className="font-semibold">0%</td><td>Zero-rated, exempt, or sales to customers abroad.</td></tr>
            </>
          )}
        </tbody>
      </table>
      <div className={`rounded-lg p-3 text-xs ${s.chargeVat ? "bg-slate-50 text-slate-600" : "bg-amber-50 text-amber-900"}`}>
        {s.chargeVat
          ? <>VAT is switched on{s.vatNumber ? <> (VAT number {s.vatNumber})</> : null}{registeredFrom ? <>, for documents dated from {fmtDate(registeredFrom)}</> : null}. Documents dated earlier carry no VAT.</>
          : <>VAT is switched off, so documents have no VAT column. To switch it on, set <code>CHARGE_VAT=true</code> and <code>INVOICE_VAT_NUMBER</code> in {envFile} and redeploy.</>}
      </div>
    </div>
  );
}
