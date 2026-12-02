import { GccLanding, gccMetadata } from "@/components/GccLanding";

export const metadata = gccMetadata("SA", "en");

export default function Page() {
  return <GccLanding market="SA" lang="en" />;
}
