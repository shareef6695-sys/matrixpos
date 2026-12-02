/**
 * ZATCA Fatoora API (e-invoicing Phase 2): onboarding a till (compliance and production CSIDs), the compliance
 * checks, and reporting (simplified invoices) or clearance (standard invoices).
 *
 * Environments:
 * - SANDBOX: ZATCA's developer portal. Anyone can use it with the OTP 123345; nothing is real.
 * - SIMULATION: the Fatoora simulation portal, with an OTP generated there for a real VAT number.
 * - PRODUCTION: live invoices, with an OTP from the Fatoora portal (fatoora.zatca.gov.sa).
 */
import type { ZatcaEnv } from "./csr";

const BASE: Record<ZatcaEnv, string> = {
  SANDBOX: "https://gw-fatoora.zatca.gov.sa/e-invoicing/developer-portal",
  SIMULATION: "https://gw-fatoora.zatca.gov.sa/e-invoicing/simulation",
  PRODUCTION: "https://gw-fatoora.zatca.gov.sa/e-invoicing/core",
};

export interface CsidResponse {
  requestID: number | string;
  /** Base64 of the certificate's base64 text. */
  binarySecurityToken: string;
  secret: string;
  dispositionMessage?: string;
}

export interface ZatcaResult {
  /** REPORTED, NOT_REPORTED, CLEARED, NOT_CLEARED, or PASS/WARNING/ERROR for compliance checks. */
  status: string;
  warnings: { code: string; message: string }[];
  errors: { code: string; message: string }[];
  /** Standard invoices come back cleared and stamped by ZATCA. */
  clearedInvoice?: string | null;
  httpStatus: number;
}

export class ZatcaApiError extends Error {
  constructor(message: string, readonly httpStatus: number, readonly body: unknown) { super(message); }
}

/** The certificate text out of a binarySecurityToken. */
export const tokenCertificate = (token: string) => Buffer.from(token, "base64").toString("utf8");

const auth = (token: string, secret: string) => `Basic ${Buffer.from(`${token}:${secret}`).toString("base64")}`;

async function call(env: ZatcaEnv, path: string, init: { body: unknown; headers?: Record<string, string>; method?: string }, fetcher: typeof fetch) {
  const res = await fetcher(`${BASE[env]}${path}`, {
    method: init.method ?? "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json", "Accept-Language": "en", "Accept-Version": "V2", ...init.headers },
    body: JSON.stringify(init.body),
    signal: AbortSignal.timeout(30_000),
  });
  const text = await res.text();
  let body: unknown = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  return { status: res.status, body: body as Record<string, unknown> | null };
}

function messages(body: Record<string, unknown> | null) {
  const v = (body?.validationResults ?? {}) as { warningMessages?: { code: string; message: string }[]; errorMessages?: { code: string; message: string }[] };
  const errors = [...(v.errorMessages ?? [])];
  // Auth and format failures come back in other shapes.
  if (!errors.length && body && (body.message || body.errors)) {
    const list = Array.isArray(body.errors) ? body.errors : [body.message];
    for (const e of list) errors.push(typeof e === "string" ? { code: String(body.code ?? "error"), message: e } : { code: String((e as { code?: string }).code ?? "error"), message: String((e as { message?: string }).message ?? JSON.stringify(e)) });
  }
  return { warnings: v.warningMessages ?? [], errors };
}

export function zatcaApi(env: ZatcaEnv, fetcher: typeof fetch = fetch) {
  return {
    /** Step 1: swap the OTP and CSR for a compliance CSID. */
    async complianceCsid(csrPem: string, otp: string): Promise<CsidResponse> {
      const r = await call(env, "/compliance", { body: { csr: Buffer.from(csrPem).toString("base64") }, headers: { OTP: otp } }, fetcher);
      if (r.status !== 200 || !r.body?.binarySecurityToken) throw new ZatcaApiError(firstError(r.body) ?? `ZATCA refused the request (${r.status})`, r.status, r.body);
      return r.body as unknown as CsidResponse;
    },

    /** Step 2: send sample invoices signed with the compliance CSID. */
    async complianceCheck(token: string, secret: string, inv: { hash: string; uuid: string; xml: string }): Promise<ZatcaResult> {
      const r = await call(env, "/compliance/invoices", { body: { invoiceHash: inv.hash, uuid: inv.uuid, invoice: Buffer.from(inv.xml).toString("base64") }, headers: { Authorization: auth(token, secret) } }, fetcher);
      const b = r.body ?? {};
      const status = String(b.reportingStatus ?? b.clearanceStatus ?? (b.validationResults as { status?: string } | undefined)?.status ?? (r.status === 200 ? "PASS" : "ERROR"));
      return { status, ...messages(r.body), httpStatus: r.status };
    },

    /** Step 3: swap the compliance CSID for the production CSID used to sign real invoices. */
    async productionCsid(token: string, secret: string, complianceRequestId: string | number): Promise<CsidResponse> {
      const r = await call(env, "/production/csids", { body: { compliance_request_id: String(complianceRequestId) }, headers: { Authorization: auth(token, secret) } }, fetcher);
      if (r.status !== 200 || !r.body?.binarySecurityToken) throw new ZatcaApiError(firstError(r.body) ?? `ZATCA refused the request (${r.status})`, r.status, r.body);
      return r.body as unknown as CsidResponse;
    },

    /** Simplified (B2C) invoices and notes: report within 24 hours. */
    async report(token: string, secret: string, inv: { hash: string; uuid: string; xml: string }): Promise<ZatcaResult> {
      const r = await call(env, "/invoices/reporting/single", { body: { invoiceHash: inv.hash, uuid: inv.uuid, invoice: Buffer.from(inv.xml).toString("base64") }, headers: { Authorization: auth(token, secret), "Clearance-Status": "0" } }, fetcher);
      return { status: String(r.body?.reportingStatus ?? (r.status === 200 || r.status === 202 ? "REPORTED" : "NOT_REPORTED")), ...messages(r.body), httpStatus: r.status };
    },

    /** Standard (B2B) invoices and notes: cleared by ZATCA before they go to the buyer. */
    async clear(token: string, secret: string, inv: { hash: string; uuid: string; xml: string }): Promise<ZatcaResult> {
      const r = await call(env, "/invoices/clearance/single", { body: { invoiceHash: inv.hash, uuid: inv.uuid, invoice: Buffer.from(inv.xml).toString("base64") }, headers: { Authorization: auth(token, secret), "Clearance-Status": "1" } }, fetcher);
      const cleared = r.body?.clearedInvoice ? Buffer.from(String(r.body.clearedInvoice), "base64").toString("utf8") : null;
      return { status: String(r.body?.clearanceStatus ?? (r.status === 200 || r.status === 202 ? "CLEARED" : "NOT_CLEARED")), ...messages(r.body), clearedInvoice: cleared, httpStatus: r.status };
    },
  };
}

function firstError(body: Record<string, unknown> | null): string | null {
  const m = messages(body);
  return m.errors[0]?.message ?? (typeof body === "string" ? body : null);
}
