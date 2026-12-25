/**
 * ZATCA e-invoicing Phase 2 for Saudi businesses.
 *
 * 1. Onboarding: the owner registers each till with ZATCA using a one-time password (OTP) from the Fatoora
 *    portal. The till gets its own key pair and certificate (CSID), after the sample invoices ZATCA asks for pass.
 * 2. Signing: every sale or refund on a registered till becomes a signed simplified tax invoice (or credit note),
 *    chained to the till's previous invoice (counter + previous hash), in the same transaction as the sale.
 * 3. Reporting: signed invoices are sent to ZATCA straight after the sale and retried until accepted
 *    (/api/cron/zatca and each new sale run the retries). ZATCA wants simplified invoices within 24 hours.
 * 4. Corrections: a rejected invoice is fixed and sent again as a new document (resendCorrected).
 *
 * In the SANDBOX environment invoices go to ZATCA's compliance check instead of reporting, so the whole
 * flow can be tried out with the developer portal's OTP (123345).
 */
import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { db } from "./db";
import { openSecret, sealSecret } from "./secret-box";
import { UserError } from "./errors";
import { country } from "@/lib/region";
import { buildCsr, generateKeys, type ZatcaEnv } from "@/lib/zatca/csr";
import { tokenCertificate, zatcaApi, ZatcaApiError, type ZatcaResult } from "@/lib/zatca/api";
import { FIRST_PIH, type ZatcaAddress, type ZatcaDocKind, type ZatcaInvoiceInput, type ZatcaProfile } from "@/lib/zatca/invoice";
import { saleInvoiceInput, validVatReason, type SaleForInvoice } from "@/lib/zatca/sale";
import { signInvoice, type Csid } from "@/lib/zatca/sign";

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

/** Zero-rated and exempt products need ZATCA's reason for charging no VAT, or their invoices would be rejected. */
export async function productProblems(orgId: string): Promise<string[]> {
  const rows = await db.product.findMany({ where: { organizationId: orgId, active: true, vatCode: { in: ["ZERO", "EXEMPT"] } }, select: { vatCode: true, vatReason: true } });
  return rows.some((p) => !validVatReason(p.vatCode, p.vatReason)) ? ["Choose why no VAT is charged on each zero-rated or exempt product, under Products."] : [];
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

const LIVE_TILL = "This till is live with ZATCA, so it can't go back to testing. Use another till to test.";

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
  const problems = [...sellerProblems(org, store), ...await productProblems(orgId)];
  if (problems.length) return { ok: false, message: problems.join(" ") };
  if (!/^\d{6}$/.test(otp)) return { ok: false, message: "The OTP is the 6-digit code from the Fatoora portal." };
  const now = await db.zatcaDevice.findUnique({ where: { registerId }, select: { env: true } });
  if (now?.env === "PRODUCTION" && env !== "PRODUCTION") return { ok: false, message: LIVE_TILL };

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
    const saved = await db.$transaction(async (tx) => {
      // The same lock signSale takes, so no sale is signed halfway through the switch.
      await tx.$queryRaw`SELECT id FROM "ZatcaDevice" WHERE "registerId" = ${registerId} FOR UPDATE`;
      const existing = await tx.zatcaDevice.findUnique({ where: { registerId }, select: { id: true, env: true } });
      if (!existing) { await tx.zatcaDevice.create({ data: { registerId, ...data } }); return true; }
      if (existing.env === "PRODUCTION" && env !== "PRODUCTION") return false;
      if (existing.env === env) {
        // Renewing the certificate: the invoice chain goes on.
        await tx.zatcaDevice.update({ where: { id: existing.id }, data: { ...data, icv: undefined, lastHash: undefined } });
        return true;
      }
      // Moving on from a test environment: what was signed there must never reach the new one.
      await tx.zatcaInvoice.updateMany({ where: { deviceId: existing.id, env: { not: env }, status: { in: ["PENDING", "FAILED", "REJECTED"] } }, data: { status: "TEST" } });
      // The new environment has its own chain. It starts afresh unless the till was tested there before.
      const last = await tx.zatcaInvoice.findFirst({ where: { deviceId: existing.id, env }, orderBy: { icv: "desc" }, select: { icv: true, hash: true } });
      await tx.zatcaDevice.update({ where: { id: existing.id }, data: { ...data, icv: last?.icv ?? 0, lastHash: last?.hash ?? FIRST_PIH } });
      return true;
    });
    if (!saved) return { ok: false, message: LIVE_TILL };
    return { ok: true, message: env === "PRODUCTION" ? "This till is registered with ZATCA. Its invoices are now signed and reported." : "This till is registered with ZATCA for testing.", checks };
  } catch (e) {
    if (e instanceof ZatcaApiError) return { ok: false, message: e.httpStatus === 400 ? `ZATCA refused the request: ${e.message}. The OTP is valid for one hour and can only be used once.` : `ZATCA: ${e.message}` };
    if (e instanceof Error && /fetch failed|timeout|abort/i.test(e.message)) return { ok: false, message: "Couldn't reach ZATCA. Try again in a minute." };
    throw e;
  }
}

// ---------- Signing each sale ----------

type Device = Prisma.ZatcaDeviceGetPayload<object>;

/** Signs a sale as the next invoice in the till's chain. The caller has locked the till's row. */
function signNext(device: Device, seller: Seller, sale: SaleForInvoice) {
  const key = openSecret(device.privateKey);
  if (!key) throw new Error("ZATCA device key can't be read (check SECRETS_ENCRYPTION_KEY)");
  const icv = device.icv + 1, uuid = randomUUID();
  const signed = signInvoice(saleInvoiceInput(sale, { uuid, icv, pih: device.lastHash, seller }), { certificate: device.certificate, privateKeyPem: key });
  return { env: device.env, uuid, icv, hash: signed.hash, qr: signed.qr, xml: signed.xml };
}

/** Adds each line's reason for carrying no VAT, from its product. */
async function withReasons<L extends { productId: string | null; vatCode: string }>(tx: Prisma.TransactionClient, orgId: string, lines: L[]) {
  const ids = [...new Set(lines.filter((l) => l.productId && (l.vatCode === "ZERO" || l.vatCode === "EXEMPT")).map((l) => l.productId!))];
  const reasons = ids.length ? new Map((await tx.product.findMany({ where: { id: { in: ids }, organizationId: orgId }, select: { id: true, vatReason: true } })).map((p) => [p.id, p.vatReason])) : null;
  return lines.map((l) => ({ ...l, vatReason: l.productId ? reasons?.get(l.productId) ?? null : null }));
}

/**
 * Signs a sale on a registered till, inside the sale's transaction so the invoice chain never has gaps.
 * Returns the Phase 2 QR for the receipt, or null when the till isn't registered (Phase 1 QR is printed).
 */
export async function signSale(tx: Prisma.TransactionClient, orgId: string, registerId: string, sale: Omit<SaleForInvoice, "lines"> & { lines: (SaleForInvoice["lines"][number] & { productId: string | null })[] }): Promise<string | null> {
  // Lock the till's chain so two sales syncing at once can't get the same counter.
  const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "ZatcaDevice" WHERE "registerId" = ${registerId} AND "organizationId" = ${orgId} FOR UPDATE`;
  if (!rows.length) return null;
  const device = await tx.zatcaDevice.findUniqueOrThrow({ where: { id: rows[0].id } });
  const register = await tx.register.findUniqueOrThrow({ where: { id: registerId }, include: { store: { include: { organization: true } } } });
  const org = register.store.organization;
  if (org.country !== "SA" || org.currency !== "SAR") return null;

  const signed = signNext(device, sellerOf(org, register.store), { ...sale, lines: await withReasons(tx, orgId, sale.lines) });
  await tx.zatcaInvoice.create({ data: { saleId: sale.id, organizationId: orgId, deviceId: device.id, profile: "SIMPLIFIED", ...signed } });
  await tx.zatcaDevice.update({ where: { id: device.id }, data: { icv: signed.icv, lastHash: signed.hash } });
  return signed.qr;
}

/**
 * Corrects an e-invoice ZATCA rejected: builds it again from the sale with today's business details and product VAT
 * reasons, and sends it as a new document. As ZATCA asks, it has its own UUID, counter and hash and follows the
 * till's latest invoice, but keeps the date of the sale. The sale itself, stock and accounts don't change, and the
 * customer needs no new receipt. The rejected copy is kept in ZatcaRejected.
 */
export async function resendCorrected(orgId: string, saleId: string, fetcher: typeof fetch = fetch): Promise<string> {
  const ready = await db.$transaction(async (tx) => {
    const found = await tx.zatcaInvoice.findFirst({ where: { saleId, organizationId: orgId }, select: { deviceId: true } });
    if (!found) return false;
    await tx.$queryRaw`SELECT id FROM "ZatcaDevice" WHERE id = ${found.deviceId} FOR UPDATE`;
    // Read again under the lock, so pressing the button twice corrects it once.
    const old = await tx.zatcaInvoice.findUniqueOrThrow({ where: { saleId }, include: { device: true } });
    if (old.status !== "REJECTED" || old.env !== old.device.env) return false;
    const sale = await tx.sale.findUniqueOrThrow({ where: { id: saleId }, include: { lines: true, payments: true, store: { include: { organization: true } } } });
    const original = sale.originalSaleId ? await tx.sale.findFirst({ where: { id: sale.originalSaleId, organizationId: orgId }, select: { receiptNo: true } }) : null;
    const signed = signNext(old.device, sellerOf(sale.store.organization, sale.store), {
      id: sale.id, receiptNo: sale.receiptNo, kind: sale.kind, createdAt: sale.createdAt, totalPence: sale.totalPence,
      lines: await withReasons(tx, orgId, sale.lines), payments: sale.payments, originalReceiptNo: original?.receiptNo ?? null,
    });
    await tx.zatcaRejected.create({
      data: {
        saleId, organizationId: orgId, deviceId: old.deviceId, env: old.env, uuid: old.uuid, icv: old.icv, hash: old.hash, qr: old.qr, xml: old.xml,
        messages: old.messages ?? undefined, sentAt: old.sentAt, createdAt: old.createdAt,
      },
    });
    await tx.zatcaInvoice.update({ where: { saleId }, data: { ...signed, status: "PENDING", messages: Prisma.DbNull, attempts: 0, nextAttemptAt: new Date(), sentAt: null, createdAt: new Date() } });
    await tx.zatcaDevice.update({ where: { id: old.deviceId }, data: { icv: signed.icv, lastHash: signed.hash } });
    return true;
  });
  return ready ? sendInvoice(saleId, fetcher) : "NONE";
}

// ---------- Reporting ----------

// At most an hour apart, so an invoice gets many chances inside ZATCA's 24 hours.
const RETRY_MINUTES = [1, 5, 15, 30, 60];
/** After this long without reaching ZATCA, the shop is told: it leaves half of the 24 hours to sort it out. */
const LATE_HOURS = 12;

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
  if (inv.env !== inv.device.env) {
    // Signed for another environment (a test invoice on a till that is now live): never send it.
    await db.zatcaInvoice.updateMany({ where: { saleId, uuid: inv.uuid }, data: { status: "TEST" } });
    return "TEST";
  }
  const token = Buffer.from(inv.device.certificate).toString("base64");
  const api = zatcaApi(inv.device.env, fetcher);
  const payload = { hash: inv.hash, uuid: inv.uuid, xml: inv.xml };
  let status: string, retry: boolean, messages: Prisma.InputJsonValue;
  try {
    const secret = openSecret(inv.device.secret) ?? "";
    const r = inv.device.env === "SANDBOX" ? await api.complianceCheck(token, secret, payload) : await api.report(token, secret, payload);
    ({ status, retry } = outcome(r));
    messages = { status: r.status, http: r.httpStatus, warnings: r.warnings, errors: r.errors };
  } catch (e) {
    status = "FAILED"; retry = true;
    const msg = e instanceof Error ? e.message : String(e);
    messages = { error: /fetch failed|timeout|abort|ENOTFOUND|ECONN/i.test(msg) ? "Couldn't reach ZATCA. It will be sent again automatically." : msg };
  }
  const attempts = inv.attempts + 1;
  const wait = RETRY_MINUTES[Math.min(attempts - 1, RETRY_MINUTES.length - 1)];
  // Only while it's still this document and still waiting: a second sender must not undo an accepted one.
  await db.zatcaInvoice.updateMany({
    where: { saleId, uuid: inv.uuid, status: { in: ["PENDING", "FAILED"] } },
    data: { status, messages, attempts, sentAt: new Date(), nextAttemptAt: retry ? new Date(Date.now() + wait * 60_000) : new Date() },
  });
  return status;
}

/**
 * Sends invoices that are waiting or due a retry, oldest first, until there are none left or the time is up (the next
 * run carries on). With an orgId, only that business's.
 */
export async function sendPending({ orgId, budgetMs = 200_000, fetcher = fetch }: { orgId?: string; budgetMs?: number; fetcher?: typeof fetch } = {}) {
  const stopAt = Date.now() + budgetMs;
  const counts: Record<string, number> = {};
  let sent = 0;
  const tried = new Set<string>();
  while (Date.now() < stopAt) {
    const due = await db.zatcaInvoice.findMany({
      where: { ...(orgId ? { organizationId: orgId } : {}), status: { in: ["PENDING", "FAILED"] }, nextAttemptAt: { lte: new Date() }, saleId: { notIn: [...tried] } },
      orderBy: [{ createdAt: "asc" }, { icv: "asc" }], take: 100, select: { saleId: true },
    });
    if (!due.length) break;
    for (const d of due) {
      if (Date.now() >= stopAt) break;
      const s = await sendInvoice(d.saleId, fetcher);
      counts[s] = (counts[s] ?? 0) + 1;
      sent++;
      // Only the ones that didn't go could come round again.
      if (s === "FAILED") tried.add(d.saleId);
    }
  }
  return { sent, ...counts };
}

/** After a sale: sends its invoice, then anything of the shop's that is overdue, so nothing waits for the cron. */
export async function sendAfterSale(orgId: string, saleId: string, fetcher: typeof fetch = fetch) {
  const s = await sendInvoice(saleId, fetcher);
  // If this one couldn't get through, the others won't either.
  if (s !== "FAILED") await sendPending({ orgId, budgetMs: 20_000, fetcher });
}

const lateSince = () => new Date(Date.now() - LATE_HOURS * 3_600_000);
/** E-invoices that need someone: rejected, or still not with ZATCA long after the sale. */
export const zatcaAttentionWhere = (orgId: string): Prisma.ZatcaInvoiceWhereInput => ({
  organizationId: orgId, OR: [{ status: "REJECTED" }, { status: { in: ["PENDING", "FAILED"] }, sale: { createdAt: { lt: lateSince() } } }],
});

/** How many e-invoices need attention, for the warning on every back office page. */
export async function zatcaAttention(orgId: string) {
  const [rejected, late] = await Promise.all([
    db.zatcaInvoice.count({ where: { organizationId: orgId, status: "REJECTED" } }),
    db.zatcaInvoice.count({ where: { organizationId: orgId, status: { in: ["PENDING", "FAILED"] }, sale: { createdAt: { lt: lateSince() } } } }),
  ]);
  return { rejected, late };
}
