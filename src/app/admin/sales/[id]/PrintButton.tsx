"use client";
import { useT } from "@/components/I18n";

export function PrintButton() {
  const t = useT();
  return <button className="btn-secondary" onClick={() => window.print()}>{t("Print")}</button>;
}
