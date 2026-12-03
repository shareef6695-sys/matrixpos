import { GccLanding, gccMetadata } from "@/components/GccLanding";

export const metadata = gccMetadata("AE", "en");

export default function Page() {
  return <GccLanding market="AE" lang="en" />;
}
