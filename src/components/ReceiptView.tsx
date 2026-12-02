import { formatWeight } from "@/lib/pos/money";
import { VAT_LETTERS, type VatCode } from "@/lib/pos/vat";
import { country, formatMoney, toDecimal, type Region } from "@/lib/region";
import { qrPath } from "@/lib/qr";
import { zatcaQr } from "@/lib/zatca/qr";

/**
 * An 80mm till receipt, used by the till (printed offline) and the back office (reprints).
 * In the UK it's an English VAT receipt. In the GCC it's a bilingual English and Arabic tax invoice, and in
 * Saudi Arabia a ZATCA simplified tax invoice (or simplified credit note for refunds) with the Fatoora QR code.
 */

export interface ReceiptData {
  region: Region;
  seller: { name: string; nameAr?: string | null; vatNumber?: string | null; companyNo?: string | null; footer?: string | null };
  store: { name: string; address?: string | null; phone?: string | null };
  registerName: string;
  kind: "SALE" | "REFUND";
  receiptNo: string;
  originalReceiptNo?: string | null;
  createdAt: string | Date;
  lines: { name: string; nameAr?: string | null; quantity: number; unit: "EACH" | "PER_KG"; unitPricePence: number; grossPence: number; discountPence: number; promotionName?: string | null; vatCode: VatCode }[];
  totalPence: number;
  discountPence: number;
  changePence: number;
  payments: { method: string; reference?: string | null; amountPence: number }[];
  vat: { vatCode: VatCode; vatRate: number; grossPence: number; vatPence: number }[];
  cashier?: string | null;
  customer?: string | null;
  /** ZATCA Phase 2 QR (with the signature) once the invoice has been signed. Falls back to the Phase 1 QR. */
  zatcaQr?: string | null;
}

const METHOD: Record<string, [string, string]> = {
  CASH: ["Cash", "نقداً"], CARD_MANUAL: ["Card", "بطاقة"], STRIPE_TERMINAL: ["Card (Stripe)", "بطاقة"], SUMUP: ["Card (SumUp)", "بطاقة"],
  DOJO: ["Card (Dojo)", "بطاقة"], VOUCHER: ["Voucher", "قسيمة"],
};

const AR = {
  total: "الإجمالي شامل الضريبة", totalEx: "الإجمالي بدون الضريبة", vat: "ضريبة القيمة المضافة", saved: "التوفير", change: "الباقي",
  rate: "النسبة", net: "الصافي", receipt: "رقم الفاتورة", date: "التاريخ", servedBy: "الكاشير", tel: "هاتف", cr: "السجل التجاري",
  refundOf: "مرتجع للفاتورة", creditNote: "إشعار دائن مبسط", items: "صنف", loyalty: "الولاء", exempt: "معفى",
};

export function ReceiptView({ r, poweredBy }: { r: ReceiptData; poweredBy?: string }) {
  const c = country(r.region.country);
  const bi = c.bilingual;
  const money = (n: number) => formatMoney(n, r.region.currency);
  const when = new Date(r.createdAt);
  const tz = r.region.timeZone;
  const date = when.toLocaleDateString("en-GB", { timeZone: tz });
  const time = when.toLocaleTimeString("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit" });
  const refund = r.kind === "REFUND";
  const vatTotal = r.vat.reduce((a, v) => a + v.vatPence, 0);
  const items = r.lines.reduce((a, l) => a + (l.unit === "EACH" ? Math.abs(l.quantity) : 1), 0);

  // Saudi simplified tax invoices must carry the QR code. Amounts are always positive in the QR, credit notes too.
  const qr = c.zatca && r.seller.vatNumber
    ? r.zatcaQr ?? zatcaQr({
        sellerName: r.seller.nameAr || r.seller.name, vatNumber: r.seller.vatNumber, timestamp: r.createdAt,
        total: toDecimal(Math.abs(r.totalPence), r.region.currency), vat: toDecimal(Math.abs(vatTotal), r.region.currency),
      })
    : null;
  const code = qr ? qrPath(qr) : null;

  const title = refund
    ? (c.zatca ? ["Simplified credit note", AR.creditNote] : ["Refund", "مرتجع"])
    : c.code === "GB" ? null : [c.receiptTitle, c.receiptTitleAr];

  return (
    <div dir="ltr" className="print-area mx-auto w-[300px] bg-white p-3 font-mono text-[12px] leading-snug text-black">
      <div className="text-center">
        <div className="text-base font-bold">{r.seller.name}</div>
        {bi && r.seller.nameAr && <div className="text-base font-bold" dir="rtl">{r.seller.nameAr}</div>}
        <div>{r.store.name}</div>
        {r.store.address && <div>{r.store.address}</div>}
        {r.store.phone && <div>Tel <bdi>{r.store.phone}</bdi>{bi && <> · <bdi dir="rtl">{AR.tel}</bdi></>}</div>}
        {r.seller.vatNumber && (
          c.code === "GB"
            ? <div>VAT No. {r.seller.vatNumber}</div>
            : <><div>{c.taxIdLabel}</div><div dir="rtl">{c.taxIdLabelAr}</div><div><bdi>{r.seller.vatNumber}</bdi></div></>
        )}
        {title && <div className="mt-1 font-bold">{title[0]}{bi && <div dir="rtl">{title[1]}</div>}</div>}
      </div>
      <div className="my-2 border-t border-dashed border-black" />
      {refund && c.code === "GB" && <div className="mb-1 text-center font-bold">*** REFUND ***</div>}
      {refund && r.originalReceiptNo && <Row l="Refund of" ar={bi ? AR.refundOf : null} r={r.originalReceiptNo} />}
      {r.lines.map((l, i) => (
        <div key={i} className="mb-0.5">
          <div className="flex justify-between gap-2">
            <span className="truncate">{l.name}</span>
            <span className="whitespace-nowrap">{money(l.grossPence)} {VAT_LETTERS[l.vatCode]}</span>
          </div>
          {bi && l.nameAr && <div className="truncate" dir="rtl">{l.nameAr}</div>}
          {(l.unit === "PER_KG" || Math.abs(l.quantity) > 1) && (
            <div className="ps-2 text-[11px]">
              {l.unit === "PER_KG" ? `${formatWeight(Math.abs(l.quantity))} @ ${money(l.unitPricePence)}/kg` : `${Math.abs(l.quantity)} @ ${money(l.unitPricePence)}`}
            </div>
          )}
          {l.discountPence !== 0 && (
            <div className="flex justify-between ps-2 text-[11px]"><span>{l.promotionName ?? "Discount"}</span><span>-{money(Math.abs(l.discountPence))}</span></div>
          )}
        </div>
      ))}
      <div className="my-2 border-t border-dashed border-black" />
      {r.discountPence !== 0 && <Row l="You saved" ar={bi ? AR.saved : null} r={money(Math.abs(r.discountPence))} />}
      {bi && <Row l="Total excl. VAT" ar={AR.totalEx} r={money(r.totalPence - vatTotal)} />}
      {bi && <Row l="VAT" ar={AR.vat} r={money(vatTotal)} />}
      <Row l={`TOTAL (${items} items)`} ar={bi ? AR.total : null} r={money(r.totalPence)} bold />
      {r.payments.map((p, i) => {
        const m = METHOD[p.method] ?? [p.method, p.method];
        return <Row key={i} l={m[0] + (p.reference ? ` ${p.reference}` : "")} ar={bi ? m[1] : null} r={money(p.amountPence)} />;
      })}
      {r.changePence > 0 && <Row l="Change" ar={bi ? AR.change : null} r={money(r.changePence)} bold />}
      <div className="my-2 border-t border-dashed border-black" />
      <div className="grid grid-cols-4 text-[11px]">
        <span>{bi ? <>VAT<br /><span dir="rtl">الضريبة</span></> : "VAT"}</span>
        <span className="text-end">{bi ? <>Rate<br />{AR.rate}</> : "Rate"}</span>
        <span className="text-end">{bi ? <>Net<br />{AR.net}</> : "Net"}</span>
        <span className="text-end">{bi ? <>VAT<br />{AR.vat.split(" ")[0]}</> : "VAT"}</span>
        {r.vat.map((v) => (
          <span key={v.vatCode} className="contents">
            <span>{VAT_LETTERS[v.vatCode]}</span>
            <span className="text-end">{v.vatCode === "EXEMPT" ? (bi ? `Exempt ${AR.exempt}` : "Exempt") : `${v.vatRate / 100}%`}</span>
            <span className="text-end">{money(v.grossPence - v.vatPence)}</span>
            <span className="text-end">{money(v.vatPence)}</span>
          </span>
        ))}
      </div>
      <div className="my-2 border-t border-dashed border-black" />
      {r.customer && <div>Loyalty{bi && <> · <bdi dir="rtl">{AR.loyalty}</bdi></>}: {r.customer}</div>}
      {r.cashier && <div>Served by{bi && <> · <bdi dir="rtl">{AR.servedBy}</bdi></>}: {r.cashier}</div>}
      <div>{r.registerName} · {date} {time}</div>
      <div>{bi ? "Invoice" : "Receipt"}{bi && <> · <bdi dir="rtl">{AR.receipt}</bdi></>}: <bdi>{r.receiptNo}</bdi></div>
      {code && (
        <div className="mt-2 flex justify-center">
          <svg viewBox={`-2 -2 ${code.size + 4} ${code.size + 4}`} width={r.zatcaQr ? 160 : 132} height={r.zatcaQr ? 160 : 132} shapeRendering="crispEdges" aria-label="ZATCA QR code">
            <rect x={-2} y={-2} width={code.size + 4} height={code.size + 4} fill="#fff" />
            <path d={code.path} fill="#000" />
          </svg>
        </div>
      )}
      {r.seller.footer && <div className="mt-2 text-center">{r.seller.footer}</div>}
      {r.seller.companyNo && <div className="mt-1 text-center text-[10px]">{c.code === "GB" ? "Company No." : <>CR No. · <bdi dir="rtl">{AR.cr}</bdi>:</>} <bdi>{r.seller.companyNo}</bdi></div>}
      {poweredBy && <div className="mt-2 text-center text-[9px]">Powered by {poweredBy}</div>}
    </div>
  );
}

/** A label and amount; on bilingual receipts the Arabic label sits under the English one, right to left. */
function Row({ l, ar, r, bold }: { l: string; ar?: string | null; r: string; bold?: boolean }) {
  return (
    <div className={bold ? "font-bold" : ""}>
      <div className="flex justify-between gap-2"><span>{l}</span><span className="whitespace-nowrap">{r}</span></div>
      {ar && <div dir="rtl" className="text-[11px]">{ar}</div>}
    </div>
  );
}
