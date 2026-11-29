// Which HQ search results each role may see. The pages enforce the same permissions; this keeps search from showing more.
import { can, type HqPermission, type HqRoleName } from "./roles";
import type { HqKind } from "@/lib/search";

export const KIND_PERMISSION: Record<HqKind, HqPermission> = {
  client: "clients.view", contact: "clients.view", lead: "leads.view", quote: "quotes.view", invoice: "invoices.view",
  credit: "invoices.view", payment: "invoices.view", recurring: "invoices.view", bill: "accounts.view",
  supplier: "accounts.view", account: "accounts.view", bank: "accounts.view", project: "projects.view",
  task: "projects.view", contract: "contracts.view", item: "catalogue.view", shop: "shops.manage",
};

export const kindsFor = (role: HqRoleName): HqKind[] => (Object.keys(KIND_PERMISSION) as HqKind[]).filter((k) => can(role, KIND_PERMISSION[k]));

/** Prices and amounts only go to roles that can see quotes, invoices or the books (not project staff). */
export const roleSeesMoney = (role: HqRoleName) => can(role, "quotes.view") || can(role, "invoices.view") || can(role, "accounts.view");
