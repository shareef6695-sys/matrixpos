"use client";
import { COMPANY } from "@/components/PoweredBy";
import { ReceiptView } from "@/components/ReceiptView";
import { tillRegion } from "./money";
import type { Bootstrap, QueuedSale } from "./types";

/** 80mm receipt. Printed with the browser's print dialog, so it works with any receipt or A4 printer. */
export function Receipt({ sale, boot }: { sale: QueuedSale; boot: Bootstrap }) {
  const arabic = new Map(boot.products.map((p) => [p.id, p.nameAr]));
  return (
    <ReceiptView poweredBy={COMPANY} r={{
        region: tillRegion(),
        seller: { name: boot.org.name, nameAr: boot.org.nameAr, vatNumber: boot.org.vatNumber, companyNo: boot.org.companyNo, footer: boot.org.receiptFooter },
        store: boot.store, registerName: boot.register.name,
        kind: sale.kind, receiptNo: sale.receiptNo, originalReceiptNo: sale._originalReceiptNo, createdAt: sale.createdAt,
        lines: sale.lines.map((l) => ({ ...l, nameAr: l.productId ? arabic.get(l.productId) : null })),
        totalPence: sale.totalPence, discountPence: sale.discountPence, changePence: sale.changePence,
        payments: sale.payments, vat: sale.vat, cashier: sale._cashier, customer: sale._customer, zatcaQr: sale._zatcaQr,
      }} />
  );
}
