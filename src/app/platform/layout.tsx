import { cookies } from "next/headers";
import { hqName } from "@/lib/legal";
import { PoweredBy } from "@/components/PoweredBy";
import { requireHq } from "@/lib/server/hq";
import { ROLE_LABEL, type HqPermission } from "@/lib/hq/roles";
import { HqShell, type IconName, type NavGroup } from "./HqShell";
import { HQ_ACTIONS } from "@/lib/hq/commands";
import { HQ_SCOPE_HINTS, type Command } from "@/lib/search";
import { searchableKinds } from "@/lib/server/hq-search";
import { baseCurrency } from "@/lib/hq/base";
import { companyDetails } from "@/lib/server/company";

export const generateMetadata = () => ({ title: hqName(), robots: { index: false } });

// Modules and their sub-modules. A module with a title folds open in the sidebar; one without is a single link.
const NAV: { title: string | null; icon: IconName; items: [string, string, IconName, HqPermission][] }[] = [
  { title: null, icon: "home", items: [["/platform/home", "Dashboard", "home", "dashboard.view"]] },
  { title: null, icon: "contracts", items: [["/platform/approvals", "Approvals", "contracts", "self.service"]] },
  { title: null, icon: "reports", items: [["/platform/management", "Management reports", "reports", "reports.management"]] },
  { title: "Sales", icon: "leads", items: [
    ["/platform/leads", "Leads", "leads", "leads.view"],
    ["/platform/leads/follow-ups", "Follow-ups", "time", "leads.view"],
    ["/platform/leads/report", "Win rate", "reports", "leads.view"],
    ["/platform/market", "Project tracker", "projects", "market.view"],
    ["/platform/clients", "Clients", "clients", "clients.view"],
    ["/platform/quotes", "Quotes", "quotes", "quotes.view"],
    ["/platform/orders", "Sales orders", "quotes", "orders.view"],
    ["/platform/deliveries", "Delivery notes", "suppliers", "orders.view"],
    ["/platform/contracts", "Contracts", "contracts", "contracts.view"],
  ] },
  { title: "Buying", icon: "suppliers", items: [
    ["/platform/purchasing/requests", "Purchase requests", "bills", "purchasing.view"],
    ["/platform/purchasing/orders", "Purchase orders", "bills", "purchasing.view"],
    ["/platform/suppliers", "Suppliers", "suppliers", "accounts.view"],
  ] },
  { title: "Stock", icon: "catalogue", items: [
    ["/platform/stock", "Stock on hand", "catalogue", "stock.view"],
    ["/platform/catalogue", "Items and services", "catalogue", "catalogue.view"],
    ["/platform/stock/receipts", "Goods received", "catalogue", "stock.view"],
    ["/platform/stock/transfers", "Transfers", "catalogue", "stock.view"],
    ["/platform/stock/warehouses", "Warehouses and vans", "catalogue", "stock.view"],
  ] },
  { title: "Work", icon: "projects", items: [
    ["/platform/projects", "Projects", "projects", "projects.view"],
    ["/platform/time", "Time", "time", "time.log"],
  ] },
  { title: "People", icon: "team", items: [
    ["/platform/people", "Staff", "team", "hr.view"],
    ["/platform/people/leave", "Leave", "time", "self.service"],
    ["/platform/people/expenses", "Expense claims", "bills", "self.service"],
    ["/platform/people/payroll", "Payroll", "invoices", "payroll.edit"],
  ] },
  { title: "Money", icon: "invoices", items: [
    ["/platform/invoices", "Invoices", "invoices", "invoices.view"],
    ["/platform/recurring", "Repeating invoices", "recurring", "invoices.view"],
    ["/platform/bills", "Bills & expenses", "bills", "accounts.view"],
    ["/platform/bank", "Bank", "bank", "accounts.view"],
    ["/platform/bank/rules", "Bank rules", "books", "accounts.view"],
  ] },
  { title: "Accounts", icon: "books", items: [
    ["/platform/accounts", "Overview", "books", "accounts.view"],
    ["/platform/accounts/reports", "Reports", "reports", "accounts.view"],
    ["/platform/accounts/chart", "Chart of accounts", "books", "accounts.view"],
    ["/platform/accounts/mapping", "Account mapping", "books", "accounts.view"],
    ["/platform/accounts/journals", "Journals", "books", "accounts.view"],
    ["/platform/accounts/assets", "Fixed assets", "catalogue", "accounts.view"],
    ["/platform/accounts/budgets", "Budgets", "reports", "accounts.view"],
    ["/platform/accounts/vat", "VAT", "reports", "accounts.view"],
    ["/platform/accounts/year-end", "Year end", "reports", "accounts.view"],
    ["/platform/accounts/settings", "Lock date", "books", "accounts.view"],
  ] },
  { title: "Setup", icon: "catalogue", items: [
    ["/platform/company", "Company details", "catalogue", "invoices.view"],
    ["/platform/numbering", "Number ranges", "books", "accounts.view"],
    ["/platform/currencies", "Currencies", "currencies", "invoices.view"],
    ["/platform/team", "HQ staff", "team", "team.manage"],
    ["/platform/audit", "Audit log", "books", "audit.view"],
  ] },
  { title: null, icon: "shops", items: [["/platform", "POS customers", "shops", "shops.manage"]] },
];

export default async function PlatformLayout({ children }: { children: React.ReactNode }) {
  // Every page and action checks again: Next.js can render a page without re-running its layout.
  const h = await requireHq(undefined, { setup: true });
  // Links are only shown for what the role allows; the pages themselves enforce it on the server.
  const groups: NavGroup[] = NAV
    .map((g) => ({ title: g.title, icon: g.icon, items: g.items.filter(([, , , p]) => h.can(p)).map(([href, label, icon]) => ({ href, label, icon })) }))
    .filter((g) => g.items.length);
  const collapsed = (await cookies()).get("hq_nav")?.value === "collapsed";
  // What the search offers besides records: every page in the sidebar, then the actions and views the role allows.
  const commands: Command[] = [
    ...groups.flatMap((g) => g.items.map((i) => ({ section: "Pages" as const, label: i.label, href: i.href, keywords: g.title ?? undefined }))),
    ...HQ_ACTIONS.filter((a) => h.can(a.perm)).map(({ perm: _, ...c }) => c),
  ];
  return (
    <HqShell brand={hqName()} logoUrl={(await companyDetails()).logoUrl} groups={groups} who={`${h.name} · ${ROLE_LABEL[h.role].name}`} isOwner={h.role === "OWNER"} initialCollapsed={collapsed}
      search={{
        commands, kinds: searchableKinds(h), userKey: h.userId, endpoint: "/api/hq/search", tone: "violet",
        placeholder: "Search clients, invoices, amounts, pages…", scopeHints: HQ_SCOPE_HINTS,
        examples: <>Type a name, email, postcode or phone; a number like <code className="rounded bg-slate-100 px-1">INV-2026</code>; or an amount like <code className="rounded bg-slate-100 px-1">{baseCurrency() === "GBP" ? "£1,250" : "1,250"}</code>. Small typos are fine.</>,
      }}>
      {children}
      <footer className="pt-10 text-center print:hidden"><PoweredBy /></footer>
    </HqShell>
  );
}
