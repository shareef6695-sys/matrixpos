import Link from "next/link";
import { certificateExpiry } from "@/lib/zatca/csr";
import { notFound } from "next/navigation";
import { db } from "@/lib/server/db";
import { requireHq } from "@/lib/server/hq";
import { hqSellerProblems, zatcaMessages } from "@/lib/server/hq-zatca";
import { onboardHqZatca, retryHqZatca, saveHqZatcaSettings } from "@/lib/server/actions/hq-saudi";
import { PageHeader } from "@/components/admin";
import { BooksNav } from "@/components/hq/BooksNav";
import { ActionForm } from "@/components/FormMessage";
import { HqZatcaOnboard } from "@/components/hq/ZatcaForms";
import { isSaudiHq } from "@/lib/hq/base";
import { fmtDate, fmtDateTime } from "@/lib/dates";

export const metadata = { title: "ZATCA e-invoicing" };

const STATUS: Record<string, string> = {
  CLEARED: "bg-emerald-100 text-emerald-800", REPORTED: "bg-emerald-100 text-emerald-800", WARNING: "bg-amber-100 text-amber-800",
  PENDING: "bg-slate-100 text-slate-700", TEST: "bg-slate-100 text-slate-700", FAILED: "bg-amber-100 text-amber-800", REJECTED: "bg-red-100 text-red-700",
};
const LINK: Record<string, string> = { INVOICE: "/platform/invoices/", CREDIT_NOTE: "/platform/credit-notes/" };

export default async function HqZatca() {
  const h = await requireHq("accounts.view");
  if (!isSaudiHq()) notFound();
  const [s, device, problems, docs, counts] = await Promise.all([
    db.hqSettings.findUnique({ where: { id: "hq" } }),
    db.hqZatcaDevice.findUnique({ where: { id: "hq" }, select: { env: true, icv: true, activatedAt: true, certificate: true } }),
    hqSellerProblems(),
    db.hqZatcaDoc.findMany({ orderBy: { createdAt: "desc" }, take: 50 }),
    db.hqZatcaDoc.groupBy({ by: ["status"], _count: true }),
  ]);
  const edit = h.can("accounts.edit");
  const expires = device ? certificateExpiry(device.certificate) : null;
  const daysLeft = expires ? Math.floor((expires.getTime() - Date.now()) / 86_400_000) : null;
  const owner = h.role === "OWNER";
  return (
    <div>
      <PageHeader title="ZATCA e-invoicing" sub="Phase 2 for Horizon's own invoices, credit notes and MatrixPOS subscription invoices. Off until you switch it on, so you can register and test first." />
      <BooksNav current="/platform/accounts/zatca" />
      <div className="mb-6 grid gap-6 lg:grid-cols-2">
        <div className="card">
          <h2 className="mb-1 font-semibold">National address and switch</h2>
          <p className="mb-3 text-xs text-slate-500">The name, VAT number and CR number come from app.env (INVOICE_COMPANY_NAME_AR, INVOICE_VAT_NUMBER, INVOICE_COMPANY_NUMBER).</p>
          {edit ? (
            <ActionForm action={saveHqZatcaSettings} className="space-y-3" submit="Save">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2"><label className="label">Street</label><input name="zatcaStreet" className="input" defaultValue={s?.zatcaStreet ?? ""} /></div>
                <div><label className="label">Building number</label><input name="zatcaBuilding" className="input" inputMode="numeric" defaultValue={s?.zatcaBuilding ?? ""} /></div>
                <div><label className="label">District</label><input name="zatcaDistrict" className="input" defaultValue={s?.zatcaDistrict ?? ""} /></div>
                <div><label className="label">City</label><input name="zatcaCity" className="input" defaultValue={s?.zatcaCity ?? ""} /></div>
                <div><label className="label">Postal code</label><input name="zatcaPostcode" className="input" inputMode="numeric" defaultValue={s?.zatcaPostcode ?? ""} /></div>
              </div>
              {owner && (
                <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="zatcaEnabled" defaultChecked={s?.zatcaEnabled} className="mt-1" disabled={!device} />
                  <span><b>E-invoice HQ documents.</b> Standard (B2B) invoices and credit notes are cleared by ZATCA before they go out; simplified ones are reported straight after.{!device && " Register below first."}</span>
                </label>
              )}
            </ActionForm>
          ) : <p className="text-sm">{s?.zatcaEnabled ? "E-invoicing is on." : "E-invoicing is off."}</p>}
        </div>
        <div className="card">
          <h2 className="mb-3 font-semibold">Registration</h2>
          {device
            ? <p className="mb-3 text-sm">Registered{device.env !== "PRODUCTION" ? ` for testing (${device.env.toLowerCase()})` : ""}{device.activatedAt ? ` on ${fmtDateTime(device.activatedAt)}` : ""}. {device.icv} document{device.icv === 1 ? "" : "s"} signed so far. {s?.zatcaEnabled ? <span className="font-semibold text-emerald-700">E-invoicing is on.</span> : <span className="font-semibold text-amber-700">E-invoicing is off.</span>}</p>
            : <p className="mb-3 text-sm text-slate-600">Not registered yet.</p>}
          {expires && (
            <p className={`mb-3 text-sm ${daysLeft! <= 30 ? "rounded-lg bg-red-50 p-2 font-semibold text-red-800" : "text-slate-600"}`}>
              ZATCA certificate valid until {fmtDate(expires)}{daysLeft! <= 30 ? `: ${daysLeft! <= 0 ? "it has expired" : `${daysLeft} days left`}. Register again with a new OTP to renew it; the invoice chain carries on.` : "."}
            </p>
          )}
          {problems.length > 0 ? (
            <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900"><p className="font-semibold">Before registering:</p><ul className="ms-5 list-disc">{problems.map((p) => <li key={p}>{p}</li>)}</ul></div>
          ) : owner ? (
            <>
              <p className="mb-3 text-xs text-slate-500">Get an OTP on the Fatoora portal (fatoora.zatca.gov.sa → Onboard new solution unit). Registering again {device ? "replaces the certificate and keeps the invoice chain going" : "is fine"}. The sandbox needs no real OTP.</p>
              <HqZatcaOnboard action={onboardHqZatca} />
            </>
          ) : <p className="text-sm text-slate-500">The owner can register.</p>}
        </div>
      </div>
      <div className="card overflow-x-auto p-0">
        <div className="flex flex-wrap items-center justify-between gap-2 p-4 pb-0">
          <h2 className="font-semibold">E-invoices</h2>
          <div className="flex flex-wrap gap-2 text-xs">{counts.map((c) => <span key={c.status} className={`badge ${STATUS[c.status] ?? ""}`}>{c.status.toLowerCase()} {c._count}</span>)}</div>
        </div>
        <table className="table">
          <thead><tr><th>#</th><th>Document</th><th>Type</th><th>Status</th><th>Sent</th><th /></tr></thead>
          <tbody>
            {docs.map((d) => (
              <tr key={d.id}>
                <td className="tabular-nums">{d.icv}</td>
                <td>{d.docKind === "POS_INVOICE" ? d.number : <Link href={`${LINK[d.docKind]}${d.docId}`} className="text-violet-700">{d.number}</Link>}{d.docKind === "CREDIT_NOTE" ? " (credit note)" : d.docKind === "POS_INVOICE" ? " (MatrixPOS)" : ""}</td>
                <td>{d.profile === "STANDARD" ? "Standard (cleared)" : "Simplified (reported)"}</td>
                <td><span className={`badge ${STATUS[d.status] ?? ""}`}>{d.status.toLowerCase()}</span>{zatcaMessages(d).length > 0 && <div className="mt-1 max-w-md text-xs text-slate-500">{zatcaMessages(d).join(" · ")}</div>}</td>
                <td className="text-xs">{d.sentAt ? fmtDateTime(d.sentAt) : ""}</td>
                <td className="text-end">{edit && ["PENDING", "FAILED"].includes(d.status) && <form action={retryHqZatca}><input type="hidden" name="id" value={d.id} /><input type="hidden" name="back" value="/platform/accounts/zatca" /><button className="text-violet-700">Send now</button></form>}</td>
              </tr>
            ))}
            {!docs.length && <tr><td colSpan={6} className="text-slate-500">None yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
