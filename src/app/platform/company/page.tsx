import { requireHq } from "@/lib/server/hq";
import { db } from "@/lib/server/db";
import { seller } from "@/lib/legal";
import { isSaudiHq } from "@/lib/hq/base";
import { PageHeader } from "@/components/admin";
import { ActionForm } from "@/components/FormMessage";
import { removeCompanyLogo, saveCompanyDetails, saveCompanyLogo, saveOnlinePayments, bookCardFees } from "@/lib/server/actions/hq-company";
import { payGateway } from "@/lib/server/pay-gateway";
import { companyDetails } from "@/lib/server/company";
import { LogoUpload } from "./LogoUpload";

export const metadata = { title: "Company details" };

export default async function CompanyDetails() {
  const h = await requireHq("invoices.view");
  const c = await db.hqSettings.findUnique({ where: { id: "hq" } });
  const env = seller();
  const edit = h.can("accounts.edit");
  const saudi = isSaudiHq();
  const { logoUrl } = await companyDetails();
  const gateway = payGateway();
  const field = (name: string, label: string, value: string | null | undefined, placeholder: string, type = "text") => (
    <div>
      <label className="label" htmlFor={name}>{label}</label>
      <input id={name} name={name} type={type} className="input" defaultValue={value ?? ""} placeholder={placeholder} disabled={!edit} />
    </div>
  );
  const Form = ({ children }: { children: React.ReactNode }) => edit
    ? <ActionForm action={saveCompanyDetails} className="space-y-4" submit="Save company details">{children}</ActionForm>
    : <div className="space-y-4">{children}</div>;
  return (
    <div>
      <PageHeader title="Company details" sub="Who your quotes, invoices and other documents are from. These show at the top of every document, its PDF and the email it goes in." />
      <div className="card mb-6 max-w-2xl">
        <h2 className="font-semibold">Logo</h2>
        <p className="mb-3 mt-1 text-sm text-slate-500">Printed at the top of quotes, invoices, credit notes, sales orders, delivery notes, purchase orders and payslips, on the page and in the PDF, and shown in the HQ menu.</p>
        <LogoUpload current={logoUrl} save={saveCompanyLogo} remove={removeCompanyLogo} edit={edit} />
        {!edit && <p className="mt-2 text-sm text-slate-500">Ask someone with Accounts access to change the logo.</p>}
      </div>
      <div className="card max-w-2xl">
        <Form>
          {field("companyName", "Company name", c?.companyName, env.name)}
          <div>
            <label className="label" htmlFor="companyAddress">Address</label>
            <textarea id="companyAddress" name="companyAddress" rows={4} className="input" defaultValue={c?.companyAddress ?? ""} placeholder={env.address.join("\n")} disabled={!edit} />
            <p className="mt-1 text-xs text-slate-500">One line per row.</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {field("companyEmail", "Contact email", c?.companyEmail, env.email || "info@yourcompany.co.uk", "email")}
            {field("companyPhone", "Phone", c?.companyPhone, "020 1234 5678", "tel")}
            {field("companyWebsite", "Website", c?.companyWebsite, "www.yourcompany.co.uk")}
            {field("companyNumber", saudi ? "CR number" : "Company number", c?.companyNumber, env.companyNumber)}
          </div>
          <div>
            <label className="label" htmlFor="bankDetails">Bank details for quotes and invoices</label>
            <textarea id="bankDetails" name="bankDetails" rows={4} className="input" defaultValue={c?.bankDetails ?? ""} placeholder={env.bank.length ? env.bank.join("\n") : (saudi ? "Bank name\nAccount name\nIBAN SA00 0000 0000 0000 0000 0000" : "Account name\nSort code 00-00-00\nAccount 12345678")} disabled={!edit} />
            <p className="mt-1 text-xs text-slate-500">One line per row. Shown on quotes, on unpaid invoices and in invoice emails.</p>
          </div>
          <p className="text-xs text-slate-500">A field left blank keeps the current value shown in grey. The contact email here is only what customers see: it doesn&apos;t change anyone&apos;s login. The VAT number is set with your VAT settings.{saudi && " The CR number is not printed on documents: it is only sent to ZATCA with e-invoices."}</p>
          {!edit && <p className="text-sm text-slate-500">Ask someone with Accounts access to change these.</p>}
        </Form>
      </div>
      <div className="card mt-6 max-w-2xl">
        <h2 className="font-semibold">Online payments</h2>
        <p className="mb-3 mt-1 text-sm text-slate-500">Unpaid invoices get a payment link: a &quot;Pay now&quot; button on the invoice page and in the client portal, and the link on the PDF, in the invoice email and in WhatsApp messages. The client pays by card on {gateway?.name ?? "the gateway"}&apos;s secure page, and the payment is recorded on the invoice and posted to the books (into &quot;Card and payment gateway balance&quot; under Account mapping) by itself. {gateway?.name ?? "The gateway"}&apos;s fee on each payment is booked too, to &quot;Bank and payment fees&quot;, at the amount {gateway?.name ?? "the gateway"} actually kept, so the gateway balance matches what is paid out to the bank.</p>
        <p className={`mb-3 text-sm ${gateway ? "text-emerald-700" : "text-amber-700"}`}>
          {gateway ? `Gateway: ${gateway.name}, ${gateway.mode === "test" ? "test mode (no real money is taken)" : "live"}.` : "No payment gateway is set up yet. Add the Stripe keys to the server's settings (see docs/HQ.md, Online payments), then switch this on."}
        </p>
        {edit ? (
          <ActionForm action={saveOnlinePayments} className="space-y-3" submit="Save online payments">
            <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="payOnline" defaultChecked={c?.payOnline ?? false} className="mt-1" /> <span>Let clients pay invoices online by card</span></label>
            <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="payOnlinePart" defaultChecked={c?.payOnlinePart ?? false} className="mt-1" /> <span>Let them pay part of an invoice (they type the amount; the link then charges the rest next time)</span></label>
          </ActionForm>
        ) : <p className="text-sm text-slate-500">{c?.payOnline ? "On." : "Off."} Ask someone with Accounts access to change this.</p>}
        {edit && gateway && (
          <ActionForm action={bookCardFees} className="mt-4 border-t border-slate-100 pt-4" submit="Book missing card fees" pendingLabel="Booking…">
            <p className="text-sm text-slate-500">Fees are booked as each payment comes in. This books any that are missing, such as payments taken before this was added.</p>
          </ActionForm>
        )}
      </div>
    </div>
  );
}
