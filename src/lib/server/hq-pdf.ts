import "server-only";
import { salesVatCode } from "@/lib/hq/saudi-vat";
import { LEGAL, hqName, printedRegistration } from "@/lib/legal";
import { PDFDocument, rgb, type Color, type PDFImage, type PDFPage } from "pdf-lib";
import { clean, textKit, type TextKit } from "./pdf-text";
import { hasArabic } from "@/lib/hq/bidi";
import { isSaudiHq } from "@/lib/hq/base";
import { db } from "./db";
import { billTo } from "./hq-docs";
import { companyDetails, companyLogo } from "@/lib/server/company";
import { fitLogo } from "@/lib/hq/logo";
import { safeError } from "./redact";
import { formatMoney } from "@/lib/hq/money";
import { fmtDate } from "@/lib/dates";
import { showBank, taxDoc, type DocData } from "@/components/hq/HqDocument";
import { docZatca } from "./hq-zatca";
import { payUrlFor } from "./hq-online-pay";
import { invoiceRefs } from "./hq-chain";
import { qrPath } from "@/lib/qr";

export type DocKind = "quote" | "invoice" | "credit" | "order";

/** A quote, invoice, credit note or sales order ready to render, with what's needed to send it. */
export interface LoadedDoc { d: DocData; token: string; clientId: string | null; phone: string | null; draft: boolean }

const lines = { orderBy: { position: "asc" as const }, include: { item: { select: { vatCode: true } } } };

export async function loadDoc(kind: DocKind, where: { id: string } | { publicToken: string }): Promise<LoadedDoc | null> {
  if (kind === "invoice") {
    const inv = await db.hqInvoice.findUnique({ where: where as { id: string }, include: { lines, client: { include: { contacts: true } } } });
    if (!inv) return null;
    const to = inv.status === "DRAFT" ? billTo(inv.client) : inv;
    return {
      token: inv.publicToken, clientId: inv.clientId, phone: phoneOf(inv.client), draft: inv.status === "DRAFT",
      d: {
        kind: "invoice", number: inv.number, title: inv.title, status: inv.status, currency: inv.currency, issueDate: inv.issueDate, endDate: inv.dueDate,
        subtotalMinor: inv.subtotalMinor, discountMinor: inv.discountMinor, taxMinor: inv.taxMinor, totalMinor: inv.totalMinor, paidMinor: inv.paidMinor,
        notes: inv.notes, terms: inv.terms, billToName: to.billToName ?? inv.client.name, billToNameAr: inv.client.nameAr, billToAddress: to.billToAddress, billToEmail: to.billToEmail, billToVatNumber: to.billToVatNumber, lines: inv.lines,
        refs: await invoiceRefs(inv),
        zatca: await docZatca("INVOICE", inv.id),
        payUrl: await payUrlFor(inv),
      },
    };
  }
  if (kind === "quote") {
    const q = await db.hqQuote.findUnique({ where: where as { id: string }, include: { lines, client: { include: { contacts: true } } } });
    if (!q) return null;
    const to = billTo(q.client);
    return {
      token: q.publicToken, clientId: q.clientId, phone: phoneOf(q.client), draft: q.status === "DRAFT",
      d: {
        kind: "quote", number: q.number, title: q.title, status: q.status, currency: q.currency, issueDate: q.issueDate, endDate: q.expiryDate,
        subtotalMinor: q.subtotalMinor, discountMinor: q.discountMinor, taxMinor: q.taxMinor, totalMinor: q.totalMinor, notes: q.notes, terms: q.terms,
        billToName: to.billToName, billToNameAr: q.client.nameAr, billToAddress: to.billToAddress, billToEmail: to.billToEmail, billToVatNumber: to.billToVatNumber, lines: q.lines,
      },
    };
  }
  if (kind === "order") {
    const o = await db.hqSalesOrder.findUnique({ where: { id: (where as { id: string }).id ?? "" }, include: { lines, client: { include: { contacts: true } }, quote: { select: { number: true } } } });
    if (!o) return null;
    const to = billTo(o.client);
    return {
      token: "", clientId: o.clientId, phone: phoneOf(o.client), draft: o.status === "DRAFT",
      d: {
        kind: "order", number: o.number, title: o.title, status: o.status, currency: o.currency, issueDate: o.orderDate, endDate: o.deliveryDate, clientRef: o.clientRef,
        refs: o.quote ? [["Quote", o.quote.number]] : undefined,
        subtotalMinor: o.subtotalMinor, discountMinor: o.discountMinor, taxMinor: o.taxMinor, totalMinor: o.totalMinor, notes: o.notes, terms: o.terms,
        billToName: to.billToName, billToNameAr: o.client.nameAr, billToAddress: to.billToAddress, billToEmail: to.billToEmail, billToVatNumber: to.billToVatNumber, lines: o.lines,
      },
    };
  }
  const c = await db.hqCreditNote.findUnique({ where: where as { id: string }, include: { lines, invoice: { include: { client: { include: { contacts: true } } } } } });
  if (!c) return null;
  const inv = c.invoice;
  return {
    token: c.publicToken, clientId: inv.clientId, phone: phoneOf(inv.client), draft: false,
    d: {
      kind: "credit", against: inv.number, number: c.number, title: c.reason, status: c.status, currency: c.currency, issueDate: c.date, endDate: null,
      subtotalMinor: c.subtotalMinor, discountMinor: c.discountMinor, taxMinor: c.taxMinor, totalMinor: c.totalMinor,
      notes: null, terms: null, billToName: inv.billToName ?? inv.client.name, billToNameAr: inv.client.nameAr, billToAddress: inv.billToAddress, billToEmail: inv.billToEmail, billToVatNumber: inv.billToVatNumber, lines: c.lines,
      zatca: await docZatca("CREDIT_NOTE", c.id),
    },
  };
}

export function phoneOf(c: { phone: string | null; contacts?: { phone: string | null; isPrimary: boolean }[] }) {
  const contact = c.contacts?.find((x) => x.isPrimary && x.phone) ?? c.contacts?.find((x) => x.phone);
  return c.phone || contact?.phone || null;
}

export const pdfName = (d: DocData) => `${d.kind === "credit" ? "Credit note" : d.kind === "quote" ? "Quote" : d.kind === "order" ? "Sales order" : d.status === "PAID" ? "Receipt" : "Invoice"} ${d.number}.pdf`;

// ---------------- Drawing ----------------

const A4 = { w: 595.28, h: 841.89 }, M = 50;
const INK = rgb(0.12, 0.16, 0.22), MUTED = rgb(0.39, 0.45, 0.55), BRAND = rgb(0.36, 0.13, 0.71), RULE = rgb(0.82, 0.85, 0.89);

/** An A4 PDF drawn top to bottom, starting a new page when it runs out of room. */
class Sheet {
  page: PDFPage;
  y = A4.h - M;
  onNewPage: (() => void) | null = null;
  constructor(readonly pdf: PDFDocument, readonly k: TextKit, readonly logo: PDFImage | null = null) { this.page = pdf.addPage([A4.w, A4.h]); }
  text(t: string, x: number, size = 9.5, b = false, color: Color = INK) { this.k.draw(this.page, t, x, this.y, size, b, color); }
  right(t: string, xr: number, size = 9.5, b = false, color: Color = INK) { this.text(t, xr - this.k.width(t, size, b), size, b, color); }
  rule(thick = 0.4, at = this.y) { this.page.drawLine({ start: { x: M, y: at }, end: { x: A4.w - M, y: at }, thickness: thick, color: RULE }); }
  /** Moves to a new page if fewer than h points are left. */
  room(h: number) {
    if (this.y - h >= M + 20) return false;
    this.page = this.pdf.addPage([A4.w, A4.h]);
    this.y = A4.h - M;
    this.onNewPage?.();
    return true;
  }
  para(t: string, size = 9.5, b = false, color: Color = INK) {
    for (const l of this.k.wrap(t, size, A4.w - 2 * M, b)) { this.room(size + 4); this.text(l, M, size, b, color); this.y -= size + 3; }
    this.y -= 6;
  }

  /** The seller on the left and the document's title, number and dates on the right. */
  header(s: Company, heading: string, arabic: string | null, number: string, meta: string[], vat = true) {
    const top = this.y;
    if (this.logo) {
      // The company logo above its name, at most 180 × 54 points.
      const { width, height } = fitLogo(this.logo.width, this.logo.height, 180, 54);
      this.page.drawImage(this.logo, { x: M, y: this.y + 12 - height, width, height });
      this.y -= height + 6;
    }
    this.text(s.name, M, 16, true, BRAND); this.y -= 18;
    if (isSaudiHq() && LEGAL.companyAr) { this.text(LEGAL.companyAr, M, 13, true, BRAND); this.y -= 17; }
    for (const l of [...s.address, s.email, s.phone, s.website, printedRegistration(s.companyNumber, s.country), vat && s.vatNumber ? `VAT no. ${s.vatNumber}` : ""].filter(Boolean)) { this.text(l, M, 9, false, MUTED); this.y -= 12; }
    const leftEnd = this.y;
    this.y = top;
    this.right(heading, A4.w - M, 18, true); this.y -= 18;
    if (arabic) { this.right(arabic, A4.w - M, 14, true); this.y -= 18; }
    this.right(number, A4.w - M, 10, true); this.y -= 18;
    for (const m of meta) { this.right(m, A4.w - M); this.y -= 13; }
    this.y = Math.min(this.y, leftEnd) - 18;
  }

  /** One or two blocks side by side, such as who it's for and where it goes. */
  parties(blocks: { label: string; lines: string[] }[]) {
    const top = this.y;
    let end = top;
    const w = blocks.length > 1 ? (A4.w - 2 * M) / 2 - 10 : 300;
    blocks.forEach((b, i) => {
      this.y = top;
      const x = M + i * (w + 20);
      this.text(b.label.toUpperCase(), x, 8, true, MUTED); this.y -= 13;
      // The first line (a name) is bold; empty lines are left out.
      b.lines.forEach((l, j) => {
        if (!l) return;
        for (const t of this.k.wrap(l, j ? 9.5 : 10.5, w, !j)) { this.text(t, x, j ? 9.5 : 10.5, !j); this.y -= (j ? 12 : 13) + (hasArabic(t) ? 3 : 0); }
      });
      end = Math.min(end, this.y);
    });
    this.y = end - 12;
  }

  /** A table: the first column takes what the others leave and wraps; the rest are right-aligned. */
  table(cols: { label: string; w: number }[], rows: { cells: string[]; sub?: string }[]) {
    const descW = A4.w - 2 * M - cols.slice(1).reduce((n, c) => n + c.w, 0) - 10;
    const head = () => {
      this.text(cols[0].label.toUpperCase(), M, 8, true, MUTED);
      let x = M + descW + 10;
      for (const c of cols.slice(1)) { x += c.w; this.right(c.label.toUpperCase(), x, 8, true, MUTED); }
      this.y -= 6; this.rule(0.8); this.y -= 14;
    };
    head();
    this.onNewPage = head;
    for (const r of rows) {
      const desc = this.k.wrap(r.cells[0], 9.5, descW);
      const sub = r.sub ? this.k.wrap(r.sub, 8, descW) : [];
      this.room(desc.length * 12 + sub.length * 10 + 8);
      const rowTop = this.y;
      let x = M + descW + 10;
      cols.slice(1).forEach((c, i) => { x += c.w; this.right(r.cells[i + 1] ?? "", x); });
      for (const t of desc) { this.text(t, M); this.y -= 12; }
      for (const t of sub) { this.text(t, M, 8, false, MUTED); this.y -= 10; }
      this.y = Math.min(this.y, rowTop - 12) - 4;
      this.rule(0.4, this.y + 6);
      this.y -= 6;
    }
    this.onNewPage = null;
  }

  totals(rows: [label: string, value: string, bold?: boolean, size?: number][]) {
    this.y -= 4;
    for (const [label, value, b = false, size = 9.5] of rows) {
      this.room(16);
      this.right(label, A4.w - M - 95, size, b); this.right(value, A4.w - M, size, b);
      this.y -= size + 5;
    }
    this.y -= 10;
  }

  /** Lines to sign on, side by side. */
  signatures(labels: { label: string; value?: string }[]) {
    this.room(70);
    this.y -= 30;
    const w = (A4.w - 2 * M) / labels.length - 20;
    labels.forEach((l, i) => {
      const x = M + i * (w + 20);
      if (l.value) this.text(l.value, x, 9.5);
      this.page.drawLine({ start: { x, y: this.y - 6 }, end: { x: x + w, y: this.y - 6 }, thickness: 0.6, color: MUTED });
      this.k.draw(this.page, l.label, x, this.y - 18, 8, false, MUTED);
    });
    this.y -= 30;
  }

  /** Page numbers when it runs over a page; the finished file. */
  async save() {
    const pages = this.pdf.getPages();
    if (pages.length > 1) pages.forEach((p, i) => { const t = `Page ${i + 1} of ${pages.length}`; p.drawText(t, { x: A4.w - M - this.k.reg.widthOfTextAtSize(t, 8), y: M - 20, size: 8, font: this.k.reg, color: MUTED }); });
    return this.pdf.save();
  }
}

type Company = Awaited<ReturnType<typeof companyDetails>>;

/** A new A4 PDF with its title and author set. */
export async function newSheet(title: string) {
  const s = await companyDetails();
  const pdf = await PDFDocument.create();
  pdf.setTitle(clean(title));
  pdf.setAuthor(clean(s.name));
  pdf.setCreator(hqName());
  return { s, sheet: new Sheet(pdf, await textKit(pdf), await embedLogo(pdf)) };
}

/** The company logo in this PDF, or null. A logo that can't be read leaves the PDF without one rather than failing it. */
async function embedLogo(pdf: PDFDocument) {
  try {
    const logo = await companyLogo();
    if (!logo) return null;
    return logo.type === "image/png" ? await pdf.embedPng(logo.bytes) : await pdf.embedJpg(logo.bytes);
  } catch (e) {
    console.error("PDF logo failed", safeError(e));
    return null;
  }
}

export const qtyText = (q: unknown) => Number(q).toLocaleString("en-GB", { maximumFractionDigits: 3 });

/** The same quote, invoice, credit note or sales order as the page shows, as an A4 PDF. */
export async function docPdf(d: DocData): Promise<Uint8Array> {
  const { s, sheet } = await newSheet(pdfName(d).replace(/\.pdf$/, ""));
  const money = (n: number) => formatMoney(n, d.currency);
  const paid = d.kind === "invoice" && d.status === "PAID";
  const { heading, arabic, qrText } = taxDoc(d, s.name, s.vatNumber, paid);

  sheet.header(s, heading, arabic, d.number, [
    `Date: ${fmtDate(d.issueDate)}`,
    d.against ? `Against invoice: ${d.against}` : "",
    d.clientRef ? `Your order: ${d.clientRef}` : "",
    ...(d.refs ?? []).map(([k, v]) => `${k}: ${v}`),
    d.endDate ? `${d.kind === "quote" ? "Valid until" : d.kind === "order" ? "Deliver by" : "Due"}: ${fmtDate(d.endDate)}` : "",
  ].filter(Boolean));
  sheet.parties([{
    label: d.kind === "quote" ? "Prepared for" : d.kind === "order" ? "Ordered by" : d.kind === "credit" ? "Credited to" : "Bill to",
    lines: [d.billToName, d.billToNameAr ?? "", d.billToAddress ?? "", d.billToEmail ?? "", d.billToVatNumber ? `VAT no. ${d.billToVatNumber}` : ""],
  }]);
  if (d.title) { for (const l of sheet.k.wrap(d.title, 11.5, A4.w - 2 * M, true)) { sheet.text(l, M, 11.5, true); sheet.y -= 15; } sheet.y -= 12; }

  const anyDiscount = d.lines.some((l) => Number(l.discountPct) > 0);
  const anyTax = d.lines.some((l) => Number(l.taxPct) > 0);
  sheet.table(
    [{ label: "Description", w: 0 }, { label: "Qty", w: 40 }, { label: "Price", w: 75 }, ...(anyDiscount ? [{ label: "Disc", w: 40 }] : []), ...(anyTax ? [{ label: "VAT", w: 35 }] : []), { label: "Amount", w: 80 }],
    d.lines.map((l) => ({ cells: [l.description, qtyText(l.quantity), money(l.unitMinor), ...(anyDiscount ? [Number(l.discountPct) ? `${Number(l.discountPct)}%` : ""] : []), ...(anyTax ? [`${Number(l.taxPct)}%`] : []), money(l.amountMinor)] })),
  );

  const due = d.totalMinor - (d.paidMinor ?? 0);
  sheet.totals([
    ...(d.discountMinor > 0 ? [["Subtotal", money(d.subtotalMinor)], ["Discount", `-${money(d.discountMinor)}`]] as [string, string][] : []),
    ...(d.taxMinor > 0 ? [["VAT", money(d.taxMinor)]] as [string, string][] : []),
    [`${d.kind === "credit" ? "Total credited" : "Total"} (${d.currency})`, money(d.totalMinor), true, 11.5],
    ...(d.kind === "invoice" && (d.paidMinor ?? 0) > 0 ? [["Paid", `-${money(d.paidMinor!)}`], ["Left to pay", money(due), true]] as [string, string, boolean?][] : []),
  ]);

  // Zero-rated, exempt and out of scope lines: the reason, as a tax invoice must give it.
  const reasons = [...new Set(d.lines.map((l) => salesVatCode(l.item?.vatCode)).filter((c) => !!c))];
  for (const c of reasons) sheet.para(`No VAT on ${c!.category === "Z" ? "zero-rated" : c!.category === "E" ? "exempt" : "out of scope"} items: ${c!.text} (${c!.code}).`, 8.5, false, MUTED);
  if (!d.taxMinor && !s.chargeVat) sheet.para(`${s.name} is not registered for VAT, so no VAT is charged.`, 8.5, false, MUTED);
  if (d.notes) sheet.para(d.notes);
  if (d.payUrl) {
    sheet.para("Pay online by card", 10, true);
    sheet.para(d.payUrl);
  }
  if (showBank(d, due) && s.bank.length) {
    sheet.para(d.kind === "quote" ? "Bank details" : "How to pay", 10, true);
    sheet.para(`By bank transfer, using ${d.number} as the reference.`);
    for (const l of s.bank) sheet.para(l);
  }
  if (d.terms) { sheet.para("Terms", 8.5, true, MUTED); sheet.para(d.terms, 8.5, false, MUTED); }
  if (qrText) {
    // The ZATCA QR code, drawn as vector squares.
    const q = qrPath(qrText);
    const size = 100;
    sheet.room(size + 10);
    const { page, y } = sheet;
    page.drawRectangle({ x: M, y: y - size, width: size, height: size, color: rgb(1, 1, 1) });
    page.drawSvgPath(q.path, { x: M, y, scale: size / q.size, color: rgb(0, 0, 0) });
    sheet.y = y - size / 2;
    sheet.text(d.zatca ? "ZATCA e-invoice" : "ZATCA QR code", M + size + 10, 8, false, MUTED);
    sheet.y = y - size - 10;
  }
  return sheet.save();
}

/** The response for a PDF: shown in the browser to preview and print, or downloaded. */
export function pdfResponse(bytes: Uint8Array, name: string, download: boolean) {
  const safe = name.replace(/[^\w .-]/g, "");
  return new Response(Buffer.from(bytes), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `${download ? "attachment" : "inline"}; filename="${safe}"`,
      "cache-control": "private, no-store",
      "x-robots-tag": "noindex",
      "referrer-policy": "no-referrer",
    },
  });
}
