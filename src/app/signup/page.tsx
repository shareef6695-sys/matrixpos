import Link from "next/link";
import { AuthCard } from "@/components/AuthCard";
import { SignupForm } from "./SignupForm";
import { seller } from "@/lib/legal";
import { getT } from "@/lib/i18n/server";

export const metadata = {
  title: "Start your free trial",
  description: "Create your MatrixPOS shop in minutes. 14-day free trial, no card needed. POS from £12 a month for UK shops and supermarkets.",
  alternates: { canonical: "/signup" },
};

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ plan?: string; country?: string }> }) {
  const t = await getT();
  const { plan, country } = await searchParams;
  return (
    <AuthCard title={t("Create your shop")} footer={<>{t("Already have an account?")} <Link className="font-semibold text-brand-700" href="/login">{t("Sign in")}</Link></>}>
      <SignupForm plan={["STARTER", "BUSINESS", "ENTERPRISE"].includes(plan ?? "") ? plan : "BUSINESS"} vat={seller().chargeVat} initialCountry={country?.toUpperCase()} />
    </AuthCard>
  );
}
