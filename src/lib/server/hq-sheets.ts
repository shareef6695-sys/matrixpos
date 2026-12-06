import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { db } from "./db";
import { appUrl, sendEmail } from "./email";
import { safeError } from "./redact";
import { billTo } from "./hq-docs";
import { docPdf, loadDoc, newSheet, pdfName, phoneOf, qtyText } from "./hq-pdf";
import { formatMoney } from "@/lib/hq/money";
import { fmtBase, isSaudiHq } from "@/lib/hq/base";
import { fmtDate } from "@/lib/dates";

/**
 * Sales orders, delivery notes, purchase orders and payslips as PDFs, by email, and (all but payslips)
 * by a link that can go on WhatsApp.
 */
export type SheetKind = "order" | "delivery" | "po" | "payslip";
export const SHEET_KINDS: SheetKind[] = ["order", "delivery", "po", "payslip"];

/** Who it goes to and what it says, with the PDF. */
export interface SheetOut {
  bytes: Uint8Array;
  name: string;
  to: { name: string; email: string | null; phone: string | null; country: string | null };
  /** Drafts and orders waiting for approval aren't sent. */
  ready: boolean;
  title: string;
  summary: string;
}

// ---------------- Links ----------------

/** The signature on a share link, so only someone sent it can open the document. */
function sig(kind: SheetKind, id: string) {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET is not set");
  return createHmac("sha256", secret).update(`hq-share:${kind}:${id}`).digest("base64url").slice(0, 32);
}

export function signedOk(kind: SheetKind, id: string, s: string) {
  const want = Buffer.from(sig(kind, id));
  const got = Buffer.from(s);
  return got.length === want.length && timingSafeEqual(got, want);
}

/** A link to the PDF that works without signing in. Payslips never get one. */
export async function shareLink(kind: Exclude<SheetKind, "payslip">, id: string) {
  return `${await appUrl()}/api/share/${kind}/${id}/${sig(kind, id)}`;
}

// ---------------- PDFs ----------------

export async function sheetPdf(kind: SheetKind, id: string): Promise<SheetOut | null> {
  if (kind === "order") {
    const doc = await loadDoc("order", { id });
    if (!doc) return null;
    const o = await db.hqSalesOrder.findUniqueOrThrow({ where: { id }, include: { client: { include: { contacts: true } } } });
    return {
      bytes: await docPdf(doc.d), name: pdfName(doc.d), ready: !doc.draft, title: `Sales order ${o.number}`,
      summary: `our order confirmation ${o.number} for ${formatMoney(o.totalMinor, o.currency)}${o.deliveryDate ? `, for delivery by ${fmtDate(o.deliveryDate)}` : ""}`,
      to: { name: o.client.name, email: billTo(o.client).billToEmail, phone: doc.phone, country: o.client.country },
    };
  }
  if (kind === "delivery") return deliveryPdf(id);
  if (kind === "po") return poPdf(id);
  return payslipPdf(id);
}

async function deliveryPdf(id: string): Promise<SheetOut | null> {
  const d = await db.hqDeliveryNote.findUnique({ where: { id }, include: { lines: { orderBy: { position: "asc" } }, salesOrder: { include: { client: { include: { contacts: true } }, quote: { select: { number: true } } } } } });
  if (!d) return null;
  const c = d.salesOrder.client;
  const title = `Delivery note ${d.number}`;
  const { s, sheet } = await newSheet(title);
  sheet.header(s, "Delivery note", isSaudiHq() ? "إشعار تسليم" : null, d.number, [
    `Date: ${fmtDate(d.date)}`, `Our order: ${d.salesOrder.number}`, d.salesOrder.clientRef ? `Your order: ${d.salesOrder.clientRef}` : "",
    d.salesOrder.quote ? `Quote: ${d.salesOrder.quote.number}` : "",
  ].filter(Boolean), false);
  sheet.parties([
    { label: "Customer", lines: [c.name, c.nameAr ?? "", c.phone ?? ""] },
    { label: "Deliver to", lines: ["", d.deliverTo ?? "", d.carrier ? `By: ${d.carrier}` : ""] },
  ]);
  sheet.table(
    [{ label: "Description", w: 0 }, { label: "Qty", w: 60 }],
    d.lines.map((l, i) => ({ cells: [`${i + 1}.  ${l.description}`, qtyText(l.quantity)], sub: l.serials.length ? `S/N: ${l.serials.join(", ")}` : undefined })),
  );
  if (d.notes) sheet.para(d.notes);
  sheet.signatures([
    { label: "Received in good condition by (name and signature)", value: d.receivedBy ?? "" },
    { label: "Date", value: d.deliveredAt ? fmtDate(d.date) : "" },
  ]);
  return {
    bytes: await sheet.save(), name: `${title}.pdf`, ready: d.status !== "CANCELLED", title,
    summary: `delivery note ${d.number} for your order ${d.salesOrder.clientRef ?? d.salesOrder.number}`,
    to: { name: c.name, email: billTo(c).billToEmail, phone: phoneOf(c), country: c.country },
  };
}

async function poPdf(id: string): Promise<SheetOut | null> {
  const o = await db.hqPurchaseOrder.findUnique({ where: { id }, include: { supplier: true, lines: { orderBy: { position: "asc" } } } });
  if (!o) return null;
  const title = `Purchase order ${o.number}`;
  const money = (n: number) => formatMoney(n, o.currency);
  const { s, sheet } = await newSheet(title);
  sheet.header(s, "Purchase order", isSaudiHq() ? "أمر شراء" : null, o.number, [
    `Date: ${fmtDate(o.orderDate)}`, o.expectedDate ? `Deliver by: ${fmtDate(o.expectedDate)}` : "",
  ].filter(Boolean));
  sheet.parties([
    { label: "Supplier", lines: [o.supplier.name, o.supplier.address ?? "", o.supplier.vatNumber ? `VAT no. ${o.supplier.vatNumber}` : ""] },
    ...(o.deliverTo ? [{ label: "Deliver to", lines: ["", o.deliverTo] }] : []),
  ]);
  sheet.table(
    [{ label: "Description", w: 0 }, { label: "Qty", w: 45 }, { label: "Price", w: 75 }, { label: "VAT", w: 40 }, { label: "Amount", w: 80 }],
    o.lines.map((l) => ({ cells: [l.description, qtyText(l.quantity), money(l.unitMinor), Number(l.taxPct) ? `${Number(l.taxPct)}%` : "", money(l.netMinor)] })),
  );
  sheet.totals([...(o.taxMinor > 0 ? [["VAT", money(o.taxMinor)] as [string, string]] : []), [`Total (${o.currency})`, money(o.totalMinor), true, 11.5]]);
  if (o.notes) sheet.para(o.notes);
  if (o.terms) { sheet.para("Terms", 8.5, true); sheet.para(o.terms, 8.5); }
  sheet.para(`Please quote ${o.number} on your delivery note and invoice.`, 8.5);
  return {
    bytes: await sheet.save(), name: `${title}.pdf`, ready: !["DRAFT", "AWAITING_APPROVAL", "CANCELLED"].includes(o.status), title,
    summary: `our purchase order ${o.number} for ${money(o.totalMinor)}${o.expectedDate ? `, for delivery by ${fmtDate(o.expectedDate)}` : ""}`,
    to: { name: o.supplier.name, email: o.supplier.email, phone: o.supplier.phone, country: null },
  };
}

async function payslipPdf(id: string): Promise<SheetOut | null> {
  const p = await db.hqPayslip.findUnique({ where: { id }, include: { run: true, employee: true } });
  if (!p) return null;
  const saudi = p.run.kind === "SAUDI";
  const title = `Payslip ${p.run.period} ${p.name}`;
  const { s, sheet } = await newSheet(title);
  sheet.header(s, "Payslip", isSaudiHq() ? "قسيمة راتب" : null, p.run.period, [`Paid: ${fmtDate(p.run.payDate)}`], false);
  const e = p.employee;
  sheet.parties([
    { label: "Employee", lines: [p.name, e?.nameAr ?? "", e?.number ? `Staff no. ${e.number}` : "", e?.jobTitle ?? ""] },
    { label: saudi ? "ID / Iqama" : "NI number", lines: ["", (saudi ? p.idNumber : e?.niNumber) ?? "", saudi && p.days !== 30 ? `Days paid: ${p.days} of 30` : ""] },
  ]);
  const rows = (xs: [string, number, boolean?][]) => xs.filter(([, v]) => v).map(([k, v, neg]) => ({ cells: [k, neg ? `-${fmtBase(v)}` : fmtBase(v)] }));
  sheet.table([{ label: "Earnings", w: 0 }, { label: "", w: 100 }], rows(saudi ? [
    ["Basic salary", p.basicMinor], ["Housing allowance", p.housingMinor], ["Transport allowance", p.transportMinor], ["Other allowances", p.otherAllowMinor],
    [p.additionsNote ? `Additions: ${p.additionsNote}` : "Overtime and bonus", p.additionsMinor], [`Unpaid leave (${p.unpaidDays} days)`, p.absenceMinor, true],
    ["End-of-service benefit", p.eosbPaidMinor],
  ] : [["Gross pay", p.grossMinor]]));
  sheet.y -= 8;
  const deductions = rows(saudi ? [["GOSI", p.gosiEmployeeMinor], [p.deductNote ? `Recovered: ${p.deductNote}` : "Advances recovered", p.otherDeductMinor]]
    : [["Income tax (PAYE)", p.taxMinor], ["National Insurance", p.eeNiMinor], ["Pension", p.eePensionMinor], ["Student loan", p.studentLoanMinor], ["Other deductions", p.otherDeductMinor]]);
  if (deductions.length) sheet.table([{ label: "Deductions", w: 0 }, { label: "", w: 100 }], deductions);
  sheet.totals([["Net pay", fmtBase(p.netMinor), true, 12]]);
  if (p.iban) sheet.para(`Paid to ${p.iban}`, 8.5);
  if (saudi && p.gosiEmployerMinor > 0) sheet.para(`The company also paid ${fmtBase(p.gosiEmployerMinor)} GOSI for you this month.`, 8.5);
  return {
    bytes: await sheet.save(), name: `${title}.pdf`, ready: p.run.status !== "DRAFT", title: `Payslip ${p.run.period}`,
    summary: `your payslip for ${p.run.period}`,
    to: { name: p.name, email: e?.email ?? null, phone: null, country: null },
  };
}

// ---------------- Email ----------------

const NOUN: Record<SheetKind, string> = { order: "client", delivery: "client", po: "supplier", payslip: "employee" };

/** Emails the document as a PDF. Returns what went wrong, or null. */
export async function emailSheet(kind: SheetKind, id: string): Promise<string | null> {
  let out: SheetOut | null;
  try {
    out = await sheetPdf(kind, id);
  } catch (e) {
    console.error("PDF failed", safeError(e));
    return "The PDF couldn't be made, so nothing was sent.";
  }
  if (!out) return "Not found";
  if (!out.ready) return "This can't be sent yet.";
  if (!out.to.email) return `The ${NOUN[kind]} has no email address. Add one on the ${NOUN[kind]}, or download the PDF and send it yourself.`;
  const { companyDetails } = await import("./company");
  const s = await companyDetails();
  const ok = await sendEmail({
    to: out.to.email,
    subject: `${out.title} from ${s.name}`,
    attachments: [{ filename: out.name, content: out.bytes, contentType: "application/pdf" }],
    text: [`Hello ${out.to.name},`, "", `Please find attached ${out.summary}.`, "", "Thank you,", s.name].join("\n"),
  });
  return ok ? null : "The email couldn't be sent. Check the email settings, or download the PDF and send it yourself.";
}

/** The WhatsApp message for a document, with its link. */
export async function sheetShareText(kind: Exclude<SheetKind, "payslip">, id: string, to: string, summary: string) {
  const { companyDetails } = await import("./company");
  return `Hello ${to}, here is ${summary}. View or download it here: ${await shareLink(kind, id)}\n\nThank you, ${(await companyDetails()).name}`;
}
