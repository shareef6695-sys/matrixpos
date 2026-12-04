/**
 * ZATCA e-invoicing Phase 2 for Saudi businesses.
 *
 * 1. Onboarding: the owner registers each till with ZATCA using a one-time password (OTP) from the Fatoora
 *    portal. The till gets its own key pair and certificate (CSID), after the sample invoices ZATCA asks for pass.
 * 2. Signing: every sale or refund on a registered till becomes a signed simplified tax invoice (or credit note),
 *    chained to the till's previous invoice (counter + previous hash), in the same transaction as the sale.
 * 3. Reporting: signed invoices are sent to ZATCA straight after the sale and retried until accepted
 *    (/api/cron/zatca runs the retries). ZATCA wants simplified invoices within 24 hours.
 *
 * In the SANDBOX environment invoices go to ZATCA's compliance check instead of reporting, so the whole
 * flow can be tried out with the developer portal's OTP (123345).
 */
import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { openSecret, sealSecret } from "./secret-box";
import { UserError } from "./errors";
import { country } from "@/lib/region";
import { buildCsr, generateKeys, type ZatcaEnv } from "@/lib/zatca/csr";
import { tokenCertificate, zatcaApi, ZatcaApiError, type ZatcaResult } from "@/lib/zatca/api";
import { FIRST_PIH, type ZatcaAddress, type ZatcaDocKind, type ZatcaInvoiceInput, type ZatcaLine, type ZatcaProfile, type ZatcaVatCategory } from "@/lib/zatca/invoice";
import { signInvoice, type Csid } from "@/lib/zatca/sign";

const CATEGORY: Record<string, ZatcaVatCategory> = { STANDARD: "S", REDUCED: "S", ZERO: "Z", EXEMPT: "E" };
const MEANS: Record<string, string> = { CASH: "10", CARD_MANUAL: "48", STRIPE_TERMINAL: "48", SUMUP: "48", DOJO: "48" };

type Seller = ZatcaInvoiceInput["seller"];

/** What ZATCA needs about the seller before a till can be registered. Returns the problems, if any. */
export function sellerProblems(org: { vatNumber: string | null; companyNo: string | null; country: string; currency: string }, store: { addressLine1: string | null; buildingNo: string | null; district: string | null; town: string | null; postcode: string | null }): string[] {
  const p: string[] = [];
  if (org.country !== "SA") p.push("ZATCA e-invoicing is for businesses in Saudi Arabia.");
  if (org.currency !== "SAR") p.push("Invoices must be in Saudi riyals (SAR).");
  if (!org.vatNumber || !country("SA").taxIdPattern!.test(org.vatNumber)) p.push("Add your 15-digit VAT number in Settings.");
  if (!org.companyNo) p.push("Add your commercial registration (CR) number in Settings.");
  if (!store.addressLine1) p.push("Add the store's street.");
  if (!/^\d{4}$/.test(store.buildingNo ?? "")) p.push("Add the store's 4-digit building number.");
  if (!store.district) p.push("Add the store's district.");
  if (!store.town) p.push("Add the store's city.");
  if (!/^\d{5}$/.test(store.postcode ?? "")) p.push("Add the store's 5-digit postal code.");
  return p;
}

function sellerOf(org: { name: string; nameAr: string | null; vatNumber: string | null; companyNo: string | null }, store: { addressLine1: string | null; addressLine2: string | null; buildingNo: string | null; district: string | null; town: string | null; postcode: string | null }): Seller {
  const address: ZatcaAddress = {
    street: store.addressLine1 ?? "", additional: store.addressLine2, building: store.buildingNo ?? "",
    district: store.district ?? "", city: store.town ?? "", postalCode: store.postcode ?? "",
  };
  return { name: org.nameAr || org.name, vatNumber: org.vatNumber ?? "", crn: org.companyNo ?? "", address };
}

// ---------- Onboarding ----------

/** Sample documents ZATCA wants to see signed correctly before it issues the production certificate. */
export function samples(): { profile: ZatcaProfile; kind: ZatcaDocKind }[] {
  const out: { profile: ZatcaProfile; kind: ZatcaDocKind }[] = [];
  for (const profile of ["STANDARD", "SIMPLIFIED"] as const) for (const kind of ["INVOICE", "CREDIT_NOTE", "DEBIT_NOTE"] as const) out.push({ profile, kind });
  return out;
}

export function sampleInvoice(seller: Seller, s: { profile: ZatcaProfile; kind: ZatcaDocKind }, icv: number, pih: string): ZatcaInvoiceInput {
  return {
    profile: s.profile, kind: s.kind, number: `SME${String(icv).padStart(5, "0")}`, uuid: randomUUID(), issuedAt: new Date(), icv, pih, seller,
    buyer: s.profile === "STANDARD"
      ? { name: "Sample Buyer Co", vatNumber: "399999999900003", address: { street: "Prince Sultan", building: "2322", district: "Al-Murabba", city: "Riyadh", postalCode: "23333" } }
      : null,
    billingReference: s.kind === "INVOICE" ? null : "SME00001", reason: s.kind === "INVOICE" ? null : "Goods returned",
    paymentMeans: "10", totalHalalas: 115_00,
    lines: [{ name: "Sample item", quantity: 1, unit: "PCE", grossHalalas: 115_00, category: "S", rateBp: 1500 }],
  };
}

export interface OnboardResult { ok: boolean; message: string; checks?: { name: string; status: string; errors: string[] }[] }

/**
 * Registers a till with ZATCA. Generates its key and CSR, gets a compliance CSID with the OTP, passes ZATCA's
 * sample invoice checks, then gets the production CSID. Replaces any earlier registration of the till.
 */
export async function onboardTill(orgId: string, registerId: string, env: ZatcaEnv, otp: string, fetcher: typeof fetch = fetch): Promise<OnboardResult> {
  const register = await db.register.findFirst({ where: { id: registerId, store: { organizationId: orgId } }, include: { store: { include: { organization: true } } } });
  if (!register) throw new UserError("Till not found");
  const { store } = register;
  const org = store.organization;
  const problems = sellerProblems(org, store);
  if (problems.length) return { ok: false, message: problems.join(" ") };
  if (!/^\d{6}$/.test(otp)) return { ok: false, message: "The OTP is the 6-digit code from the Fatoora portal." };

  const seller = sellerOf(org, store);
  const serial = randomUUID();
  const keys = generateKeys();
  const csr = buildCsr(env, {
    commonName: `MatrixPOS-${store.code}-${register.number}`, solution: "MatrixPOS", model: "Web", serial,
    vatNumber: seller.vatNumber, organization: org.name, branch: store.name,
    location: [store.addressLine1, store.town].filter(Boolean).join(", "), industry: "Retail", standard: true, simplified: true,
  }, keys.privateKeyPem);

  const api = zatcaApi(env, fetcher);
  try {
    const compliance = await api.complianceCsid(csr, otp);
    const complianceCsid: Csid = { certificate: tokenCertificate(compliance.binarySecurityToken), privateKeyPem: keys.privateKeyPem };

    const checks: NonNullable<OnboardResult["checks"]> = [];
    let pih = FIRST_PIH;
    let icv = 0;
    for (const s of samples()) {
      const signed = signInvoice(sampleInvoice(seller, s, ++icv, pih), complianceCsid);
      const inv = { hash: signed.hash, uuid: "", xml: signed.xml };
      inv.uuid = /<cbc:UUID>([^<]+)<\/cbc:UUID>/.exec(signed.xml)![1];
      const r = await api.complianceCheck(compliance.binarySecurityToken, compliance.secret, inv);
      checks.push({ name: `${s.profile.toLowerCase()} ${s.kind.toLowerCase().replace("_", " ")}`, status: r.status, errors: r.errors.map((e) => `${e.code}: ${e.message}`) });
      pih = signed.hash;
    }
    const failed = checks.filter((c) => c.errors.length || /ERROR|NOT_/.test(c.status));
    if (failed.length) return { ok: false, message: "ZATCA's checks on the sample invoices failed.", checks };

    // The developer portal hands back a fixed sample production certificate that doesn't match our key, so
    // in the sandbox the till keeps signing with its compliance certificate (and invoices go to the compliance check).
    let certificate = complianceCsid.certificate, secret = compliance.secret;
    if (env !== "SANDBOX") {
      const prod = await api.productionCsid(compliance.binarySecurityToken, compliance.secret, compliance.requestID);
      certificate = tokenCertificate(prod.binarySecurityToken);
      secret = prod.secret;
    }

    const data = {
      organizationId: orgId, env, serial, privateKey: sealSecret(keys.privateKeyPem), certificate, secret: sealSecret(secret),
      complianceRequestId: String(compliance.requestID), icv: 0, lastHash: FIRST_PIH, activatedAt: new Date(),
    };
    const existing = await db.zatcaDevice.findUnique({ where: { registerId }, select: { id: true, _count: { select: { invoices: true } } } });
    if (existing?._count.invoices) {
      // Keep the invoice chain going on the new certificate.
      await db.zatcaDevice.update({ where: { id: existing.id }, data: { ...data, icv: undefined, lastHash: undefined } });
    } else {
      await db.zatcaDevice.upsert({ where: { registerId }, create: { registerId, ...data }, update: data });
    }
    return { ok: true, message: env === "PRODUCTION" ? "This till is registered with ZATCA. Its invoices are now signed and reported." : "This till is registered with ZATCA for testing.", checks };
  } catch (e) {
    if (e instanceof ZatcaApiError) return { ok: false, message: e.httpStatus === 400 ? `ZATCA refused the request: ${e.message}. The OTP is valid for one hour and can only be used once.` : `ZATCA: ${e.message}` };
    if (e instanceof Error && /fetch failed|timeout|abort/i.test(e.message)) return { ok: false, message: "Couldn't reach ZATCA. Try again in a minute." };
    throw e;
  }
}

// ---------- Signing each sale ----------

/** A sale as recordSale has checked it, ready to become an e-invoice. */
export interface SaleForInvoice {
  id: string;
  receiptNo: string;
  kind: "SALE" | "REFUND";
  createdAt: Date;
  totalPence: number;
  lines: { name: string; quantity: number; unit: "EACH" | "PER_KG"; netPence: number; vatCode: string; vatRate: number }[];
  payments: { method: string; amountPence: number }[];
  originalReceiptNo?: string | null;
}

/**
 * Signs a sale on a registered till, inside the sale's transaction so the invoice chain never has gaps.
 * Returns the Phase 2 QR for the receipt, or null when the till isn't registered (Phase 1 QR is printed).
 */
export async function signSale(tx: Prisma.TransactionClient, orgId: string, registerId: string, sale: SaleForInvoice): Promise<string | null> {
  // Lock the till's chain so two sales syncing at once can't get the same counter.
  const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "ZatcaDevice" WHERE "registerId" = ${registerId} AND "organizationId" = ${orgId} FOR UPDATE`;
  if (!rows.length) return null;
  const device = await tx.zatcaDevice.findUniqueOrThrow({ where: { id: rows[0].id } });
  const register = await tx.register.findUniqueOrThrow({ where: { id: registerId }, include: { store: { include: { organization: true } } } });
  const org = register.store.organization;
  if (org.country !== "SA" || org.currency !== "SAR") return null;

  const key = openSecret(device.privateKey);
  if (!key) throw new Error("ZATCA device key can't be read (check SECRETS_ENCRYPTION_KEY)");
  const lines: ZatcaLine[] = sale.lines.map((l) => ({
    name: l.name,
    quantity: l.unit === "PER_KG" ? Math.abs(l.quantity) / 1000 : Math.abs(l.quantity),
    unit: l.unit === "PER_KG" ? "KGM" : "PCE",
    grossHalalas: Math.abs(l.netPence),
    category: CATEGORY[l.vatCode] ?? "S",
    rateBp: l.vatCode === "EXEMPT" ? 0 : l.vatRate,
  }));
  const main = [...sale.payments].sort((a, b) => Math.abs(b.amountPence) - Math.abs(a.amountPence))[0];
  const icv = device.icv + 1;
  const uuid = randomUUID();
  const signed = signInvoice({
    profile: "SIMPLIFIED", kind: sale.kind === "REFUND" ? "CREDIT_NOTE" : "INVOICE", number: sale.receiptNo, uuid, issuedAt: sale.createdAt,
    icv, pih: device.lastHash, seller: sellerOf(org, register.store), buyer: null,
    billingReference: sale.kind === "REFUND" ? sale.originalReceiptNo ?? null : null, reason: sale.kind === "REFUND" ? "Goods returned by the customer" : null,
    paymentMeans: MEANS[main?.method ?? ""] ?? "1", lines, totalHalalas: Math.abs(sale.totalPence),
  }, { certificate: device.certificate, privateKeyPem: key });

  await tx.zatcaInvoice.create({ data: { saleId: sale.id, organizationId: orgId, deviceId: device.id, profile: "SIMPLIFIED", uuid, icv, hash: signed.hash, qr: signed.qr, xml: signed.xml } });
  await tx.zatcaDevice.update({ where: { id: device.id }, data: { icv, lastHash: signed.hash } });
  return signed.qr;
}

// ---------- Reporting ----------

const RETRY_MINUTES = [1, 5, 15, 30, 60, 120, 240];

export function outcome(r: ZatcaResult): { status: string; retry: boolean } {
  if (r.httpStatus === 200 || r.httpStatus === 202) {
    if (/CLEARED/.test(r.status) && !/NOT_/.test(r.status)) return { status: r.warnings.length ? "WARNING" : "CLEARED", retry: false };
    if (/NOT_/.test(r.status) || r.status === "ERROR") return { status: "REJECTED", retry: false };
    return { status: r.warnings.length ? "WARNING" : "REPORTED", retry: false };
  }
  // 400: ZATCA rejected the invoice itself. 409: already reported. Anything else: try again later.
  if (r.httpStatus === 400) return { status: "REJECTED", retry: false };
  if (r.httpStatus === 409) return { status: "REPORTED", retry: false };
  return { status: "FAILED", retry: true };
}

/** Sends one invoice to ZATCA. Safe to call more than once. */
export async function sendInvoice(saleId: string, fetcher: typeof fetch = fetch): Promise<string> {
  const inv = await db.zatcaInvoice.findUnique({ where: { saleId }, include: { device: true } });
  if (!inv) return "NONE";
  if (!["PENDING", "FAILED"].includes(inv.status)) return inv.status;
  const secret = openSecret(inv.device.secret);
  const token = Buffer.from(inv.device.certificate).toString("base64");
  const api = zatcaApi(inv.device.env, fetcher);
  const payload = { hash: inv.hash, uuid: inv.uuid, xml: inv.xml };
  let status: string, retry: boolean, messages: Prisma.InputJsonValue;
  try {
    const r = inv.device.env === "SANDBOX" ? await api.complianceCheck(token, secret ?? "", payload) : await api.report(token, secret ?? "", payload);
    ({ status, retry } = outcome(r));
    messages = { status: r.status, http: r.httpStatus, warnings: r.warnings, errors: r.errors };
  } catch (e) {
    status = "FAILED"; retry = true;
    const msg = e instanceof Error ? e.message : String(e);
    messages = { error: /fetch failed|timeout|abort|ENOTFOUND|ECONN/i.test(msg) ? "Couldn't reach ZATCA. It will be sent again automatically." : msg };
  }
  const attempts = inv.attempts + 1;
  const wait = RETRY_MINUTES[Math.min(attempts - 1, RETRY_MINUTES.length - 1)];
  await db.zatcaInvoice.update({
    where: { saleId },
    data: { status, messages, attempts, sentAt: new Date(), nextAttemptAt: retry ? new Date(Date.now() + wait * 60_000) : new Date() },
  });
  return status;
}

/** Sends invoices that are waiting or due a retry, oldest first in each till's chain. */
export async function sendPending(limit = 100, fetcher: typeof fetch = fetch) {
  const due = await db.zatcaInvoice.findMany({
    where: { status: { in: ["PENDING", "FAILED"] }, nextAttemptAt: { lte: new Date() } },
    orderBy: [{ deviceId: "asc" }, { icv: "asc" }], take: limit, select: { saleId: true },
  });
  const counts: Record<string, number> = {};
  for (const d of due) {
    const s = await sendInvoice(d.saleId, fetcher);
    counts[s] = (counts[s] ?? 0) + 1;
  }
  return { sent: due.length, ...counts };
}

/** ZATCA status for the back office. */
export async function zatcaSummary(orgId: string) {
  const [devices, byStatus, oldestWaiting] = await Promise.all([
    db.zatcaDevice.findMany({ where: { organizationId: orgId }, select: { registerId: true, env: true, icv: true, activatedAt: true } }),
    db.zatcaInvoice.groupBy({ by: ["status"], where: { organizationId: orgId }, _count: true }),
    db.zatcaInvoice.findFirst({ where: { organizationId: orgId, status: { in: ["PENDING", "FAILED"] } }, orderBy: { createdAt: "asc" }, select: { createdAt: true } }),
  ]);
  return { devices, counts: Object.fromEntries(byStatus.map((b) => [b.status, b._count])) as Record<string, number>, oldestWaiting: oldestWaiting?.createdAt ?? null };
}
