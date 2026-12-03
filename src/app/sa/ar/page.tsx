import { GccLanding, gccMetadata } from "@/components/GccLanding";

export const metadata = gccMetadata("SA", "ar");

export default function Page() {
  return <GccLanding market="SA" lang="ar" />;
}
