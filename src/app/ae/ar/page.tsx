import { GccLanding, gccMetadata } from "@/components/GccLanding";

export const metadata = gccMetadata("AE", "ar");

export default function Page() {
  return <GccLanding market="AE" lang="ar" />;
}
