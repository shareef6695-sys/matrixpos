import { PortalFrame } from "@/components/hq/PortalShell";
import { requirePortal } from "@/lib/server/hq-portal";
import { companyDetails } from "@/lib/server/company";
import { signOutPortal } from "@/lib/server/actions/hq-portal";

export const metadata = { robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const [v, co] = await Promise.all([requirePortal(), companyDetails()]);
  return <PortalFrame co={co} clientName={v.client.name} contactName={v.contact.name} signOut={signOutPortal}>{children}</PortalFrame>;
}
