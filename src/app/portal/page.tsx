import { redirect } from "next/navigation";
import { SimpleForm } from "@/components/SimpleForm";
import { PortalCard } from "@/components/hq/PortalShell";
import { requestPortalLink } from "@/lib/server/actions/hq-portal";
import { portalVisitor } from "@/lib/server/hq-portal";
import { companyDetails } from "@/lib/server/company";

export const metadata = { title: "Customer portal", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function PortalSignIn({ searchParams }: { searchParams: Promise<{ expired?: string }> }) {
  if (await portalVisitor()) redirect("/portal/home");
  const [co, { expired }] = await Promise.all([companyDetails(), searchParams]);
  return (
    <PortalCard co={co} title="Customer portal">
      {expired && <p className="mb-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">That link has been used or has expired. Ask for a new one below.</p>}
      <p className="mb-4 text-sm text-slate-600">See your quotes, invoices, statement and warranties. Type the email address we have for you and we&apos;ll email you a link to sign in. There&apos;s no password.</p>
      <SimpleForm action={requestPortalLink} submit="Email me a sign-in link" hideOnOk>
        <div><label className="label" htmlFor="email">Email</label><input className="input" id="email" name="email" type="email" autoComplete="email" required /></div>
      </SimpleForm>
    </PortalCard>
  );
}
