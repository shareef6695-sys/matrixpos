import "server-only";
/**
 * ZATCA Phase 2 e-invoicing for Horizon HQ's own documents: its invoices and credit notes to clients, and the
 * MatrixPOS subscription invoices it sends Gulf shops.
 *
 * Horizon HQ registers once as an e-invoicing unit (EGS) with an OTP from the Fatoora portal, like a till does.
 * Then, while e-invoicing is switched on (Books → ZATCA), every document is signed and chained when it goes out:
 * standard (B2B) documents are cleared by ZATCA before the client sees them, simplified ones are reported straight
 * after and retried by the ZATCA cron until accepted. Off by default, so nothing changes until Horizon's wave starts.
 */
import { randomUUID } from "node:crypto";
import type { HqZatcaDoc, Prisma } from "@prisma/client";
import { db } from "./db";
import { openSecret, sealSecret } from "./secret-box";
import { rateFor } from "./hq";
import { outcome, sampleInvoice, samples } from "./zatca";
import { LEGAL, seller as legalSeller } from "@/lib/legal";
import { isSaudiHq } from "@/lib/hq/base";
import { country } from "@/lib/region";
import { buildCsr, generateKeys, type ZatcaEnv } from "@/lib/zatca/csr";
import { tokenCertificate, zatcaApi, ZatcaApiError } from "@/lib/zatca/api";
import { FIRST_PIH, type ZatcaInvoiceInput } from "@/lib/zatca/invoice";
import { signInvoice, type Csid } from "@/lib/zatca/sign";
import { minorDigits } from "@/lib/hq/money";
import { fmtDate, londonDate } from "@/lib/dates";
import { buyerProblems, hqZatcaInput, type HqZatcaClient, type HqZatcaDocInput } from "@/lib/hq/zatca-doc";

type Tx = Prisma.TransactionClient;
export type HqZatcaKind = "INVOICE" | "CREDIT_NOTE" | "POS_INVOICE";

async function settings() {
  return db.hqSettings.findUnique({ where: { id: "hq" } });
}

/** Horizon's details as ZATCA needs them. */
export async function hqSeller(): Promise<ZatcaInvoiceInput["seller"]> {
  const s = await settings();
  const l = legalSeller();
  return {
    name: l.nameAr || l.name, vatNumber: l.vatNumber, crn: l.companyNumber,
    address: { street: s?.zatcaStreet ?? "", building: s?.zatcaBuilding ?? "", district: s?.zatcaDistrict ?? "", city: s?.zatcaCity ?? "", postalCode: s?.zatcaPostcode ?? "" },
  };
}

/** What's missing before Horizon HQ can register with ZATCA. */
export async function hqSellerProblems(): Promise<string[]> {
  if (!isSaudiHq()) return ["ZATCA e-invoicing is for Horizon HQ (the Saudi site)."];
  const p: string[] = [];
  const s = await hqSeller();
  if (!country("SA").taxIdPattern!.test(s.vatNumber)) p.push("Set INVOICE_VAT_NUMBER (15 digits) in app.env.");
  if (!s.crn) p.push("Set INVOICE_COMPANY_NUMBER (the CR number) in app.env.");
  if (!legalSeller().nameAr) p.push("Set INVOICE_COMPANY_NAME_AR (the Arabic name) in app.env.");
  if (!s.address.street) p.push("Add the street.");
  if (!/^\d{4}$/.test(s.address.building)) p.push("Add the 4-digit building number.");
  if (!s.address.district) p.push("Add the district.");
  if (!s.address.city) p.push("Add the city.");
  if (!/^\d{5}$/.test(s.address.postalCode)) p.push("Add the 5-digit postal code.");
  return p;
}

/** True when HQ documents are being e-invoiced. */
export async function hqZatcaOn() {
  if (!isSaudiHq()) return false;
  const [s, d] = await Promise.all([settings(), db.hqZatcaDevice.findUnique({ where: { id: "hq" }, select: { id: true } })]);
  return !!(s?.zatcaEnabled && d);
}

const LIVE_HQ = "Horizon HQ is live with ZATCA, so it can't go back to testing.";

export interface OnboardResult { ok: boolean; message: string; checks?: { name: string; status: string; errors: string[] }[] }

/** Registers Horizon HQ with ZATCA: key, CSR, compliance CSID with the OTP, the sample checks, production CSID. */
export async function onboardHq(env: ZatcaEnv, otp: string, fetcher: typeof fetch = fetch): Promise<OnboardResult> {
  const problems = await hqSellerProblems();
  if (problems.length) return { ok: false, message: problems.join(" ") };
  if (!/^\d{6}$/.test(otp)) return { ok: false, message: "The OTP is the 6-digit code from the Fatoora portal." };
  const now = await db.hqZatcaDevice.findUnique({ where: { id: "hq" }, select: { env: true } });
  if (now?.env === "PRODUCTION" && env !== "PRODUCTION") return { ok: false, message: LIVE_HQ };
  const seller = await hqSeller();
  const serial = randomUUID();
  const keys = generateKeys();
  const csr = buildCsr(env, {
    commonName: "HorizonHQ-EGS1", solution: "MatrixPOS HQ", model: "Web", serial, vatNumber: seller.vatNumber, organization: LEGAL.company,
    branch: "Head office", location: [seller.address.street, seller.address.city].join(", "), industry: "IT services", standard: true, simplified: true,
  }, keys.privateKeyPem);
  const api = zatcaApi(env, fetcher);
  try {
    const compliance = await api.complianceCsid(csr, otp);
    const csid: Csid = { certificate: tokenCertificate(compliance.binarySecurityToken), privateKeyPem: keys.privateKeyPem };
    const checks: NonNullable<OnboardResult["checks"]> = [];
    let pih = FIRST_PIH, icv = 0;
    for (const s of samples()) {
      const signed = signInvoice(sampleInvoice(seller, s, ++icv, pih), csid);
      const uuid = /<cbc:UUID>([^<]+)<\/cbc:UUID>/.exec(signed.xml)![1];
      const r = await api.complianceCheck(compliance.binarySecurityToken, compliance.secret, { hash: signed.hash, uuid, xml: signed.xml });
      checks.push({ name: `${s.profile.toLowerCase()} ${s.kind.toLowerCase().replace("_", " ")}`, status: r.status, errors: r.errors.map((e) => `${e.code}: ${e.message}`) });
      pih = signed.hash;
    }
    if (checks.some((c) => c.errors.length || /ERROR|NOT_/.test(c.status))) return { ok: false, message: "ZATCA's checks on the sample invoices failed.", checks };
    let certificate = csid.certificate, secret = compliance.secret;
    if (env !== "SANDBOX") {
      const prod = await api.productionCsid(compliance.binarySecurityToken, compliance.secret, compliance.requestID);
      certificate = tokenCertificate(prod.binarySecurityToken);
      secret = prod.secret;
    }
    const data = { env, serial, privateKey: sealSecret(keys.privateKeyPem), certificate, secret: sealSecret(secret), complianceRequestId: String(compliance.requestID), activatedAt: new Date() };
    const saved = await db.$transaction(async (tx) => {
      // The same lock sign() takes, so no document is signed halfway through the switch.
      await tx.$queryRaw`SELECT id FROM "HqZatcaDevice" WHERE id = 'hq' FOR UPDATE`;
      const existing = await tx.hqZatcaDevice.findUnique({ where: { id: "hq" }, select: { env: true } });
      if (!existing) { await tx.hqZatcaDevice.create({ data: { id: "hq", ...data, icv: 0, lastHash: FIRST_PIH } }); return true; }
      if (existing.env === "PRODUCTION" && env !== "PRODUCTION") return false;
      // Renewing the certificate carries on the invoice chain.
      if (existing.env === env) { await tx.hqZatcaDevice.update({ where: { id: "hq" }, data }); return true; }
      // Moving on from a test environment: what was signed there must never reach the new one, which has its own chain.
      await tx.hqZatcaDoc.updateMany({ where: { env: { not: env }, status: { in: ["PENDING", "FAILED"] } }, data: { status: "TEST" } });
      const last = await tx.hqZatcaDoc.findFirst({ where: { env }, orderBy: { icv: "desc" }, select: { icv: true, hash: true } });
      await tx.hqZatcaDevice.update({ where: { id: "hq" }, data: { ...data, icv: last?.icv ?? 0, lastHash: last?.hash ?? FIRST_PIH } });
      return true;
    });
    if (!saved) return { ok: false, message: LIVE_HQ };
    return { ok: true, message: env === "PRODUCTION" ? "Horizon HQ is registered with ZATCA. Switch e-invoicing on when you're ready." : "Horizon HQ is registered with ZATCA for testing.", checks };
  } catch (e) {
    if (e instanceof ZatcaApiError) return { ok: false, message: e.httpStatus === 400 ? `ZATCA refused the request: ${e.message}. The OTP is valid for one hour and can only be used once.` : `ZATCA: ${e.message}` };
    if (e instanceof Error && /fetch failed|timeout|abort/i.test(e.message)) return { ok: false, message: "Couldn't reach ZATCA. Try again in a minute." };
    throw e;
  }
}

// ---------- Documents ----------

const toClient = (c: { name: string; nameAr: string | null; isCompany: boolean; vatNumber: string | null; companyNo: string | null; country: string; addressLine1: string | null; addressLine2: string | null; buildingNo: string | null; district: string | null; town: string | null; postcode: string | null }): HqZatcaClient => c;

/** The document, as ZATCA input (without the chain fields), or a reason it can't be e-invoiced. */
async function loadDoc(kind: HqZatcaKind, id: string): Promise<Omit<HqZatcaDocInput, "uuid" | "icv" | "pih" | "seller"> | string> {
  if (kind === "INVOICE") {
    const i = await db.hqInvoice.findUniqueOrThrow({ where: { id }, include: { lines: { orderBy: { position: "asc" }, include: { item: { select: { kind: true, vatCode: true } } } }, client: true } });
    const sarRate = i.currency === "SAR" ? 1 : 1 / Number(i.perGbp);
    return {
      kind: "INVOICE", number: i.number, issuedAt: new Date(), client: toClient(i.client), currency: i.currency, sarRate, totalMinor: i.totalMinor,
      lines: i.lines.map((l) => ({ description: l.description, quantity: Number(l.quantity), amountMinor: l.amountMinor, taxPct: Number(l.taxPct), goods: l.item?.kind === "PRODUCT", vatCode: l.item?.vatCode })),
    };
  }
  if (kind === "CREDIT_NOTE") {
    const c = await db.hqCreditNote.findUniqueOrThrow({ where: { id }, include: { lines: { orderBy: { position: "asc" }, include: { item: { select: { kind: true, vatCode: true } } } }, invoice: { include: { client: true } } } });
    const sarRate = c.currency === "SAR" ? 1 : 1 / Number(c.perGbp);
    return {
      kind: "CREDIT_NOTE", number: c.number, issuedAt: new Date(), client: toClient(c.invoice.client), currency: c.currency, sarRate, totalMinor: c.totalMinor,
      billingReference: c.invoice.number, reason: c.reason || "Credit against the invoice",
      lines: c.lines.map((l) => ({ description: l.description, quantity: Number(l.quantity), amountMinor: l.amountMinor, taxPct: Number(l.taxPct), goods: l.item?.kind === "PRODUCT", vatCode: l.item?.vatCode })),
    };
  }
  const p = await db.subscriptionInvoice.findUniqueOrThrow({ where: { id }, include: { organization: { include: { stores: { orderBy: { createdAt: "asc" }, take: 1 } } } } });
  const org = p.organization, store = org?.stores[0];
  const client: HqZatcaClient = {
    name: org?.nameAr || p.billToName, isCompany: true, vatNumber: p.billToVatNumber ?? org?.vatNumber ?? null, companyNo: org?.companyNo ?? null,
    country: org?.country ?? null, addressLine1: store?.addressLine1 ?? null, addressLine2: store?.addressLine2 ?? null,
    buildingNo: store?.buildingNo ?? null, district: store?.district ?? null, town: store?.town ?? null, postcode: store?.postcode ?? null,
  };
  const rate = p.currency === "SAR" ? 1 : await rateFor(p.currency, p.issuedAt);
  if (!rate) return `Add an exchange rate for ${p.currency} under Currencies first`;
  const sarRate = p.currency === "SAR" ? 1 : 1 / rate;
  return {
    kind: "INVOICE", number: p.number, issuedAt: new Date(), client, currency: p.currency, sarRate, totalMinor: p.totalPence,
    // A shop without a complete Saudi national address gets a simplified invoice, which ZATCA accepts without one.
    profile: buyerProblems(client).length ? "SIMPLIFIED" : "STANDARD",
    paymentMeans: p.method === "CARD" ? "48" : "30",
    lines: [{ description: p.description, quantity: 1, amountMinor: p.netPence, taxPct: p.netPence ? Math.round((p.vatPence / p.netPence) * 100) : 0 }],
  };
}

/** What would stop a document from being cleared, so the page can say so before it goes out. */
export async function hqDocProblems(kind: HqZatcaKind, id: string): Promise<string[]> {
  const d = await loadDoc(kind, id);
  if (typeof d === "string") return [d];
  const p: string[] = [];
  if (minorDigits(d.currency) !== 2) p.push("ZATCA e-invoices can only be in currencies with two decimals");
  if (kind !== "POS_INVOICE") {
    const date = kind === "INVOICE" ? (await db.hqInvoice.findUniqueOrThrow({ where: { id } })).issueDate : (await db.hqCreditNote.findUniqueOrThrow({ where: { id } })).date;
    if (londonDate(date) !== londonDate()) p.push(`It must be dated today (${fmtDate(new Date())}), the day ZATCA ${d.profile === "SIMPLIFIED" ? "receives" : "clears"} it: change its date first`);
  }
  if (d.profile === "SIMPLIFIED") return p;
  return [...p, ...buyerProblems(d.client).map((x) => `Add ${x}`)];
}

/** The latest e-invoice for a document, if any. */
export const latestHqZatca = (kind: HqZatcaKind, id: string) =>
  db.hqZatcaDoc.findFirst({ where: { docKind: kind, docId: id }, orderBy: { createdAt: "desc" } });

/** Signs a document as the next in Horizon HQ's chain. Locks the device row, so two documents never share a counter. */
async function sign(tx: Tx, kind: HqZatcaKind, id: string): Promise<HqZatcaDoc | string> {
  const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "HqZatcaDevice" WHERE id = 'hq' FOR UPDATE`;
  if (!rows.length) return "Register Horizon HQ with ZATCA first (Books → ZATCA)";
  const device = await tx.hqZatcaDevice.findUniqueOrThrow({ where: { id: "hq" } });
  const d = await loadDoc(kind, id);
  if (typeof d === "string") return d;
  const key = openSecret(device.privateKey);
  if (!key) throw new Error("ZATCA key can't be read (check SECRETS_ENCRYPTION_KEY)");
  const icv = device.icv + 1, uuid = randomUUID();
  const input = hqZatcaInput({ ...d, uuid, icv, pih: device.lastHash, seller: await hqSeller() });
  const signed = signInvoice(input, { certificate: device.certificate, privateKeyPem: key });
  const doc = await tx.hqZatcaDoc.create({ data: { docKind: kind, docId: id, number: d.number, profile: input.profile, env: device.env, uuid, icv, hash: signed.hash, qr: signed.qr, xml: signed.xml } });
  await tx.hqZatcaDevice.update({ where: { id: "hq" }, data: { icv, lastHash: signed.hash } });
  return doc;
}

const RETRY_MINUTES = [1, 5, 15, 30, 60, 120, 240];

/** Clears (standard) or reports (simplified) one signed document. Safe to call again. */
export async function submitHqDoc(docId: string, fetcher: typeof fetch = fetch): Promise<HqZatcaDoc> {
  const doc = await db.hqZatcaDoc.findUniqueOrThrow({ where: { id: docId } });
  if (!["PENDING", "FAILED"].includes(doc.status)) return doc;
  const device = await db.hqZatcaDevice.findUniqueOrThrow({ where: { id: "hq" } });
  // Signed for another environment (a test document, and Horizon is now live): never send it.
  if (doc.env !== device.env) return db.hqZatcaDoc.update({ where: { id: doc.id }, data: { status: "TEST" } });
  const secret = openSecret(device.secret) ?? "";
  const token = Buffer.from(device.certificate).toString("base64");
  const api = zatcaApi(device.env, fetcher);
  const payload = { hash: doc.hash, uuid: doc.uuid, xml: doc.xml };
  let status: string, retry: boolean, messages: Prisma.InputJsonValue, clearedXml: string | null = null;
  try {
    const r = device.env === "SANDBOX" ? await api.complianceCheck(token, secret, payload)
      : doc.profile === "STANDARD" ? await api.clear(token, secret, payload) : await api.report(token, secret, payload);
    ({ status, retry } = outcome(r));
    if (doc.profile === "STANDARD" && status === "REPORTED") status = "CLEARED"; // the sandbox's compliance check
    clearedXml = r.clearedInvoice ?? null;
    messages = { status: r.status, http: r.httpStatus, warnings: r.warnings, errors: r.errors };
  } catch (e) {
    status = "FAILED"; retry = true;
    const msg = e instanceof Error ? e.message : String(e);
    messages = { error: /fetch failed|timeout|abort|ENOTFOUND|ECONN/i.test(msg) ? "Couldn't reach ZATCA." : msg };
  }
  const attempts = doc.attempts + 1;
  const wait = RETRY_MINUTES[Math.min(attempts - 1, RETRY_MINUTES.length - 1)];
  return db.hqZatcaDoc.update({
    where: { id: doc.id },
    data: { status, messages, attempts, sentAt: new Date(), clearedXml, nextAttemptAt: retry ? new Date(Date.now() + wait * 60_000) : new Date() },
  });
}

export const isAccepted = (s: string) => ["CLEARED", "REPORTED", "WARNING"].includes(s);

/** True once a document has gone to ZATCA (or is on its way): it can't be changed or voided, only credited. */
export async function zatcaLocked(kind: HqZatcaKind, id: string) {
  const d = await latestHqZatca(kind, id);
  return !!d && d.status !== "REJECTED";
}

/** ZATCA's messages on a document, for the page. */
export function zatcaMessages(doc: HqZatcaDoc): string[] {
  const m = (doc.messages ?? {}) as { error?: string; errors?: { code: string; message: string }[]; warnings?: { code: string; message: string }[] };
  return [...(m.error ? [m.error] : []), ...(m.errors ?? []).map((e) => `${e.code}: ${e.message}`), ...(m.warnings ?? []).map((w) => `Warning ${w.code}: ${w.message}`)];
}

/**
 * E-invoices a document that's going out. Standard documents must be cleared first: the result says whether it
 * may go out. A standard document that couldn't reach ZATCA keeps its signed copy, which is sent again next time as
 * long as the document hasn't changed. Simplified documents go out at once and are reported afterwards.
 */
export async function einvoice(kind: HqZatcaKind, id: string, changedAt?: Date, fetcher: typeof fetch = fetch): Promise<{ ok: true; doc: HqZatcaDoc | null } | { ok: false; error: string }> {
  if (!(await hqZatcaOn())) return { ok: true, doc: null };
  const last = await latestHqZatca(kind, id);
  if (last && isAccepted(last.status)) return { ok: true, doc: last };
  let doc: HqZatcaDoc;
  if (last && (last.status === "FAILED" || last.status === "PENDING") && (!changedAt || changedAt <= last.createdAt)) doc = last;
  else {
    if (kind !== "POS_INVOICE") {
      const problems = await hqDocProblems(kind, id);
      if (problems.length) return { ok: false, error: `Before it can be e-invoiced: ${problems.join("; ")}.` };
    }
    const signed = await db.$transaction((tx) => sign(tx, kind, id));
    if (typeof signed === "string") return { ok: false, error: signed };
    doc = signed;
  }
  doc = await submitHqDoc(doc.id, fetcher);
  if (doc.profile === "SIMPLIFIED" || isAccepted(doc.status)) return { ok: true, doc };
  const why = zatcaMessages(doc);
  return { ok: false, error: doc.status === "FAILED" ? "Couldn't reach ZATCA, so it hasn't gone out. Try again in a minute." : `ZATCA rejected it: ${why.join("; ") || doc.status}. Fix it and send again.` };
}

/** Sends documents waiting or due a retry, in chain order. Run by the ZATCA cron. */
export async function sendPendingHq(limit = 100, fetcher: typeof fetch = fetch) {
  if (!(await db.hqZatcaDevice.findUnique({ where: { id: "hq" }, select: { id: true } }))) return { hqSent: 0 };
  const due = await db.hqZatcaDoc.findMany({ where: { status: { in: ["PENDING", "FAILED"] }, profile: "SIMPLIFIED", nextAttemptAt: { lte: new Date() } }, orderBy: { icv: "asc" }, take: limit, select: { id: true } });
  for (const d of due) await submitHqDoc(d.id, fetcher);
  return { hqSent: due.length };
}

/** For MatrixPOS subscription invoices: e-invoiced as they're issued, without holding up billing if ZATCA is down. */
export async function einvoiceSubscription(id: string) {
  try {
    return await einvoice("POS_INVOICE", id);
  } catch (e) {
    console.error("ZATCA e-invoicing of subscription invoice failed", id, e);
    return null;
  }
}

/** The QR to print on a document: from its e-invoice, once ZATCA has it (or a simplified one is waiting to go). */
export async function docZatca(kind: HqZatcaKind, id: string) {
  if (!isSaudiHq()) return null;
  const d = await latestHqZatca(kind, id);
  if (!d || !(isAccepted(d.status) || (d.profile === "SIMPLIFIED" && ["PENDING", "FAILED"].includes(d.status)))) return null;
  return { qr: d.qr, simplified: d.profile === "SIMPLIFIED" };
}
