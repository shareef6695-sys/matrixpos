import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { orgFormat } from "@/lib/server/region";
import { productProblems, sellerProblems } from "@/lib/server/zatca";
import { PageHeader } from "@/components/admin";
import { getT } from "@/lib/i18n/server";
import { RegisterForm } from "./RegisterForm";

export const metadata = { title: "ZATCA e-invoicing" };

export default async function ZatcaTill({ params }: { params: Promise<{ registerId: string }> }) {
  const t = await getT();
  const s = await requireAdmin("OWNER");
  const f = await orgFormat(s.orgId);
  const { registerId } = await params;
  const register = await db.register.findFirst({
    where: { id: registerId, store: { organizationId: s.orgId } },
    include: { store: { include: { organization: true } }, zatca: { select: { env: true, icv: true, activatedAt: true, serial: true } } },
  });
  if (!register) notFound();
  const org = register.store.organization;
  const problems = [...sellerProblems(org, register.store), ...await productProblems(s.orgId)];
  const counts = register.zatca
    ? Object.fromEntries((await db.zatcaInvoice.groupBy({ by: ["status"], where: { device: { registerId }, env: register.zatca.env }, _count: true })).map((g) => [g.status, g._count]))
    : {};

  return (
    <div className="max-w-3xl">
      <PageHeader title={t("ZATCA e-invoicing")} sub={`${register.store.name} · ${register.name}`} actions={<Link href="/admin/stores" className="btn-secondary">{t("Back")}</Link>} />

      {register.zatca && (
        <div className="card mb-6">
          <h2 className="mb-2 font-semibold">{t("Registered")}</h2>
          <p className="text-sm text-slate-600">
            {t("Environment")}: <b>{register.zatca.env.toLowerCase()}</b> · {t("Invoices signed")}: <b>{register.zatca.icv}</b>
            {register.zatca.activatedAt && <> · {t("Since")} {f.dateTime(register.zatca.activatedAt)}</>}
          </p>
          <div className="mt-3 flex flex-wrap gap-2 text-xs">
            {Object.entries(counts).map(([k, v]) => <span key={k} className="rounded-full bg-slate-100 px-2 py-1">{k.toLowerCase()}: {v}</span>)}
          </div>
          <p className="mt-3 text-xs text-slate-500">{t("Registering again gives the till a new certificate. Moving from testing to production starts a new invoice counter, and test invoices are never sent to production.")}</p>
        </div>
      )}

      <div className="card">
        <h2 className="mb-2 font-semibold">{register.zatca ? t("Register again") : t("Register this till")}</h2>
        <ol className="mb-4 list-decimal space-y-1 ps-5 text-sm text-slate-600">
          <li>{t("Sign in to the Fatoora portal (fatoora.zatca.gov.sa) with your business's ZATCA account.")}</li>
          <li>{t("Choose \"Onboard new solution unit/device\" and generate an OTP. It is valid for one hour.")}</li>
          <li>{t("Enter the OTP below. MatrixPOS creates this till's key, gets its certificate and passes ZATCA's checks.")}</li>
        </ol>
        {problems.length > 0 ? (
          <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
            <p className="mb-1 font-semibold">{t("Before you can register:")}</p>
            <ul className="list-disc ps-5">{problems.map((p) => <li key={p}>{t(p)}</li>)}</ul>
            <p className="mt-2"><Link href="/admin/settings" className="font-semibold underline">{t("Settings")}</Link> · <Link href="/admin/stores" className="font-semibold underline">{t("Stores & tills")}</Link></p>
          </div>
        ) : <RegisterForm registerId={register.id} />}
      </div>
    </div>
  );
}
