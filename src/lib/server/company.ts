import "server-only";
import { db } from "./db";
import { seller } from "@/lib/legal";

const lines = (v: string) => v.split(/\r?\n|\s*\|\s*/).map((l) => l.trim()).filter(Boolean);

/**
 * Who quotes, invoices and credit notes are from: the company details saved in HQ (Accounts → Company details),
 * falling back to the environment settings for anything left blank.
 */
export async function companyDetails() {
  const s = seller();
  const c = await db.hqSettings
    .findUnique({ where: { id: "hq" }, select: { companyName: true, companyAddress: true, companyEmail: true, companyPhone: true, companyWebsite: true, companyNumber: true, bankDetails: true } })
    .catch(() => null);
  return {
    ...s,
    name: c?.companyName?.trim() || s.name,
    address: c?.companyAddress?.trim() ? lines(c.companyAddress) : s.address,
    email: c?.companyEmail?.trim() || s.email,
    phone: c?.companyPhone?.trim() || "",
    website: c?.companyWebsite?.trim() || "",
    companyNumber: c?.companyNumber?.trim() || s.companyNumber,
    bank: c?.bankDetails?.trim() ? lines(c.bankDetails) : s.bank,
  };
}

export type Company = Awaited<ReturnType<typeof companyDetails>>;
