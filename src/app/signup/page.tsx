import Link from "next/link";
import { AuthCard } from "@/components/AuthCard";
import { SignupForm } from "./SignupForm";
import { seller } from "@/lib/legal";
import { getT } from "@/lib/i18n/server";
import { redirect } from "next/navigation";
import { hostedCountries, otherRegion, remoteSignupUrl } from "@/lib/deployment";

export const metadata = {
  title: "Start your free trial",
  description: "Create your MatrixPOS shop in minutes. 14-day free trial, no card needed. POS from £12 a month for UK shops and supermarkets.",
  alternates: { canonical: "/signup" },
};

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ plan?: string; country?: string; lang?: string }> }) {
  const t = await getT();
  const { plan, country, lang } = await searchParams;
  // Gulf shops sign up on the Riyadh site, so their data is stored in Saudi Arabia (and UK shops on the UK site).
  const remote = country ? remoteSignupUrl(country.toUpperCase(), { plan, lang }) : null;
  if (remote) redirect(remote);
  const countries = hostedCountries().map((c) => c.code);
  return (
    <AuthCard title={t("Create your shop")} footer={<>{t("Already have an account?")} <Link className="font-semibold text-brand-700" href="/login">{t("Sign in")}</Link></>}>
      <SignupForm plan={["STARTER", "BUSINESS", "ENTERPRISE"].includes(plan ?? "") ? plan : "BUSINESS"} vat={seller().chargeVat} initialCountry={country?.toUpperCase() ?? countries[0]} countries={countries} other={otherRegion()} />
    </AuthCard>
  );
}
