import Link from "next/link";
import { PortalCard } from "@/components/hq/PortalShell";
import { signInWithPortalLink } from "@/lib/server/actions/hq-portal";
import { peekPortalLink } from "@/lib/server/hq-portal";
import { companyDetails } from "@/lib/server/company";

// The link's secret is in the address, so the page is never indexed and never passes its address on.
export const metadata = { title: "Sign in", robots: { index: false, follow: false }, referrer: "no-referrer" as const };
export const dynamic = "force-dynamic";

/** The page a sign-in link opens. Signing in takes a button press, so a mail scanner opening the link doesn't use it up. */
export default async function PortalLink({ searchParams }: { searchParams: Promise<{ t?: string }> }) {
  const { t = "" } = await searchParams;
  const [co, link] = await Promise.all([companyDetails(), peekPortalLink(t)]);
  if (!link) {
    return (
      <PortalCard co={co} title="This link has expired">
        <p className="text-sm text-slate-600">Sign-in links work once and only for a short time. <Link href="/portal" className="font-semibold text-teal-700">Ask for a new one</Link>.</p>
      </PortalCard>
    );
  }
  return (
    <PortalCard co={co} title="Sign in">
      <p className="mb-4 text-sm text-slate-600">Signing in as <b>{link.contact.name}</b> for <b>{link.contact.client.name}</b>.</p>
      <form action={signInWithPortalLink}><input type="hidden" name="t" value={t} /><button className="btn-primary w-full">Continue to the portal</button></form>
    </PortalCard>
  );
}
