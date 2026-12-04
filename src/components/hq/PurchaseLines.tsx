import { formatMoney } from "@/lib/hq/money";
import { fmtQty } from "@/lib/hq/stock";

/** The lines of a purchase request or order, with what's been received and billed on an order. */
export function PurchaseLines({ lines, currency, accounts, items, progress }: {
  lines: { id: string; description: string; quantity: unknown; unitMinor: number; taxPct: unknown; netMinor: number; taxMinor: number; accountId: string | null; itemId: string | null; receivedQty?: unknown; billedQty?: unknown }[];
  currency: string; accounts: Map<string, string>; items: Map<string, { name: string; trackStock: boolean }>; progress?: boolean;
}) {
  const net = lines.reduce((n, l) => n + l.netMinor, 0), tax = lines.reduce((n, l) => n + l.taxMinor, 0);
  return (
    <div className="card overflow-x-auto p-0">
      <table className="table">
        <thead><tr><th>Description</th><th>Goes to</th><th className="text-end">Qty</th><th className="text-end">Price</th><th className="text-end">VAT</th><th className="text-end">Amount</th>{progress && <><th className="text-end">Received</th><th className="text-end">Billed</th></>}</tr></thead>
        <tbody>
          {lines.map((l) => {
            const it = l.itemId ? items.get(l.itemId) : undefined;
            return (
              <tr key={l.id} className="align-top">
                <td className="whitespace-pre-line">{l.description}</td>
                <td className="text-xs text-slate-600">{it?.trackStock ? "Stock" : l.accountId ? accounts.get(l.accountId) ?? "" : ""}</td>
                <td className="text-end tabular-nums">{fmtQty(l.quantity)}</td>
                <td className="text-end tabular-nums">{formatMoney(l.unitMinor, currency)}</td>
                <td className="text-end tabular-nums">{Number(l.taxPct) ? `${Number(l.taxPct)}%` : ""}</td>
                <td className="text-end tabular-nums">{formatMoney(l.netMinor, currency)}</td>
                {progress && <>
                  <td className={`text-end tabular-nums ${Number(l.receivedQty) >= Number(l.quantity) ? "text-emerald-700" : ""}`}>{fmtQty(l.receivedQty)}</td>
                  <td className={`text-end tabular-nums ${Number(l.billedQty) >= Number(l.quantity) ? "text-emerald-700" : ""}`}>{fmtQty(l.billedQty)}</td>
                </>}
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          {tax > 0 && <tr><td colSpan={5} className="text-end text-slate-500">VAT</td><td className="text-end tabular-nums">{formatMoney(tax, currency)}</td>{progress && <td colSpan={2} />}</tr>}
          <tr className="font-bold"><td colSpan={5} className="text-end">Total</td><td className="text-end tabular-nums">{formatMoney(net + tax, currency)}</td>{progress && <td colSpan={2} />}</tr>
        </tfoot>
      </table>
    </div>
  );
}
