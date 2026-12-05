import { requireHq } from "@/lib/server/hq";
import { db } from "@/lib/server/db";
import { seller } from "@/lib/legal";
import { isSaudiHq } from "@/lib/hq/base";
import { PageHeader } from "@/components/admin";
import { ActionForm } from "@/components/FormMessage";
import { removeCompanyLogo, saveCompanyDetails, saveCompanyLogo } from "@/lib/server/actions/hq-company";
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
    </div>
  );
}
