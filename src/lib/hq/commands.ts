// Shortcuts the HQ search offers besides records: things to do and saved views. Pages come from the sidebar.
import type { HqPermission } from "./roles";
import type { Command } from "@/lib/search";

export const HQ_ACTIONS: (Command & { perm: HqPermission })[] = [
  { section: "Actions", label: "New invoice", href: "/platform/invoices/new", perm: "invoices.edit", keywords: "create invoice charge bill a client" },
  { section: "Actions", label: "New quote", href: "/platform/quotes/new", perm: "quotes.edit", keywords: "create estimate proposal price" },
  { section: "Actions", label: "New repeating invoice", href: "/platform/recurring/new", perm: "invoices.edit", keywords: "recurring subscription monthly retainer" },
  { section: "Actions", label: "Add a client", href: "/platform/clients#new", perm: "clients.edit", keywords: "new client customer company" },
  { section: "Actions", label: "Add a lead", href: "/platform/leads#new", perm: "leads.edit", keywords: "new lead enquiry prospect opportunity" },
  { section: "Actions", label: "New contract", href: "/platform/contracts/new", perm: "contracts.edit", keywords: "support hosting licence renewal agreement" },
  { section: "Actions", label: "New project", href: "/platform/projects#new", perm: "projects.edit", keywords: "create project job build" },
  { section: "Actions", label: "Log time or start a timer", href: "/platform/time", perm: "time.log", keywords: "timer timesheet hours track clock" },
  { section: "Actions", label: "Record a bill", href: "/platform/bills/new", perm: "accounts.edit", keywords: "new bill supplier invoice purchase cost" },
  { section: "Actions", label: "Record an expense", href: "/platform/bills/new?expense=1", perm: "accounts.edit", keywords: "new expense receipt spend paid card" },
  { section: "Actions", label: "Add a supplier", href: "/platform/suppliers#new", perm: "accounts.edit", keywords: "new supplier vendor" },
  { section: "Actions", label: "Import a bank statement", href: "/platform/bank", perm: "accounts.edit", keywords: "upload csv lloyds reconcile bank feed" },
  { section: "Actions", label: "Post a manual journal", href: "/platform/accounts/journals", perm: "accounts.edit", keywords: "journal opening balances adjustment depreciation directors loan" },
  { section: "Actions", label: "Work out a VAT return", href: "/platform/accounts/vat", perm: "accounts.view", keywords: "vat return mtd making tax digital hmrc quarter" },
  { section: "Actions", label: "Invite HQ staff", href: "/platform/team", perm: "team.manage", keywords: "add user team member role" },
  { section: "Pages", label: "Overdue invoices", href: "/platform/invoices?f=overdue", perm: "invoices.view", keywords: "late chase owed unpaid" },
  { section: "Pages", label: "Unpaid invoices", href: "/platform/invoices?f=unpaid", perm: "invoices.view", keywords: "owed outstanding debtors" },
  { section: "Pages", label: "Draft invoices", href: "/platform/invoices?f=DRAFT", perm: "invoices.view", keywords: "not sent" },
  { section: "Pages", label: "Quotes waiting for an answer", href: "/platform/quotes?f=SENT", perm: "quotes.view", keywords: "sent pending open quotes" },
  { section: "Pages", label: "Unpaid bills", href: "/platform/bills?f=unpaid", perm: "accounts.view", keywords: "owe suppliers creditors due" },
  { section: "Pages", label: "Contracts up for renewal", href: "/platform/contracts", perm: "contracts.view", keywords: "renewals ending expiring" },
  { section: "Pages", label: "My projects", href: "/platform/projects?f=mine", perm: "projects.view", keywords: "assigned to me" },
  { section: "Pages", label: "Profit and loss", href: "/platform/accounts/reports?r=pl", perm: "accounts.view", keywords: "p&l income statement profit loss report" },
  { section: "Pages", label: "Balance sheet", href: "/platform/accounts/reports?r=bs", perm: "accounts.view", keywords: "assets liabilities report" },
  { section: "Pages", label: "Cash flow", href: "/platform/accounts/reports?r=cf", perm: "accounts.view", keywords: "cash report" },
  { section: "Pages", label: "Trial balance", href: "/platform/accounts/reports?r=tb", perm: "accounts.view", keywords: "tb report accountant" },
  { section: "Pages", label: "Aged debtors (who owes us)", href: "/platform/accounts/reports?r=debtors", perm: "accounts.view", keywords: "owed receivables report" },
  { section: "Pages", label: "Aged creditors (who we owe)", href: "/platform/accounts/reports?r=creditors", perm: "accounts.view", keywords: "payables report" },
];
