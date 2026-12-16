// Who can do what in Matrix HQ. The platform owner (PLATFORM_ADMIN_EMAILS) is OWNER; staff get one HqRole.
// Every page and server action checks these on the server: hiding a link is never the protection.

export type HqRoleName = "OWNER" | "MANAGER" | "SALES" | "ACCOUNTS" | "PROJECTS" | "TRACKER" | "VIEWER";

export const PERMISSIONS = [
  "clients.view", "clients.edit",
  "leads.view", "leads.edit",
  "market.view", "market.edit", // the project tracker: construction projects in the market and their public contacts
  "catalogue.view", "catalogue.edit",
  "quotes.view", "quotes.edit",
  "invoices.view", "invoices.edit", "payments.edit",
  "orders.view", "orders.edit", // sales orders and delivery notes
  "stock.view", "stock.edit", // stock on hand, goods received, adjustments
  "purchasing.view", // purchase requests and orders
  "purchasing.request", // ask to buy something
  "purchasing.edit", // raise purchase orders, receive against them, match bills (approval over the limit is the owner's)
  "hr.view", // staff records, leave, expense claims and payroll (personal data: kept to the few who need it)
  "hr.edit", // add and change staff, approve leave and expense claims
  "payroll.edit", // run payroll, import the UK payroll journal, pay salaries and expense claims
  "self.service", // ask for your own leave and claim your own expenses
  "fx.edit",
  "accounts.view", // the books: ledger, bank, bills, reports
  "accounts.edit", // post journals, bills, bank matching, lock dates
  "projects.view", // projects, tasks and everyone's time
  "projects.edit", // create projects, manage tasks, change anyone's time
  "time.log", // log and change your own time
  "contracts.view", "contracts.edit", // client contracts and renewals
  "dashboard.view",
  "credit.manage", // set client credit limits and approve an order or invoice over one (owner and managers)
  "reports.management", // profit by client, item and salesperson, and the cash-flow forecast
  "audit.view", // the audit log: who did what and when (owner and managers)
  "team.manage", // add and remove HQ staff
  "shops.manage", // the MatrixPOS shop customers and their billing
] as const;
export type HqPermission = (typeof PERMISSIONS)[number];

const VIEW: HqPermission[] = ["clients.view", "leads.view", "market.view", "catalogue.view", "quotes.view", "invoices.view", "orders.view", "stock.view", "purchasing.view", "accounts.view", "projects.view", "contracts.view", "dashboard.view"];

export const ROLE_PERMISSIONS: Record<HqRoleName, readonly HqPermission[]> = {
  OWNER: PERMISSIONS,
  MANAGER: PERMISSIONS.filter((p) => p !== "team.manage" && p !== "shops.manage"),
  SALES: ["clients.view", "clients.edit", "leads.view", "leads.edit", "market.view", "market.edit", "catalogue.view", "quotes.view", "quotes.edit", "orders.view", "orders.edit", "stock.view", "purchasing.view", "purchasing.request", "invoices.view", "projects.view", "contracts.view", "contracts.edit", "dashboard.view", "self.service"],
  ACCOUNTS: ["clients.view", "clients.edit", "catalogue.view", "catalogue.edit", "quotes.view", "orders.view", "orders.edit", "stock.view", "stock.edit", "purchasing.view", "purchasing.request", "purchasing.edit", "invoices.view", "invoices.edit", "payments.edit", "fx.edit", "accounts.view", "accounts.edit", "projects.view", "contracts.view", "contracts.edit", "dashboard.view", "reports.management", "hr.view", "payroll.edit", "self.service"],
  PROJECTS: ["clients.view", "catalogue.view", "projects.view", "projects.edit", "time.log", "contracts.view", "purchasing.view", "purchasing.request", "self.service"],
  TRACKER: ["market.view", "market.edit", "self.service"],
  VIEWER: [...VIEW, "self.service"],
};

export const ROLE_LABEL: Record<HqRoleName, { name: string; about: string }> = {
  OWNER: { name: "Owner", about: "Everything, including HQ staff and the POS shop customers" },
  MANAGER: { name: "Manager", about: "Every business module, including credit limits and approving orders over them, but not HQ staff or POS shop customers" },
  SALES: { name: "Sales", about: "Clients, leads, quotes, sales orders, delivery notes, contracts and renewals. Can see stock, invoices and projects, and ask to buy things" },
  ACCOUNTS: { name: "Accounts", about: "Clients, sales orders, stock, purchasing, invoices, payments, bills, bank, the books and reports, management reports, contracts, catalogue, exchange rates and payroll. Can see quotes, projects and staff records" },
  PROJECTS: { name: "Project staff", about: "Projects, tasks and time tracking, and asking to buy things. Can see clients, contracts and the catalogue" },
  TRACKER: { name: "Project tracker", about: "Only the project tracker: find projects, update them and add notes and contacts, plus their own leave and expenses. Making a lead from a project is left to sales, managers and the owner" },
  VIEWER: { name: "Read only", about: "Can see the business modules, but can't change anything" },
};

/** The roles an owner can give to staff (OWNER comes only from PLATFORM_ADMIN_EMAILS). */
export const STAFF_ROLES = ["MANAGER", "SALES", "ACCOUNTS", "PROJECTS", "TRACKER", "VIEWER"] as const;

export const can = (role: HqRoleName, p: HqPermission) => ROLE_PERMISSIONS[role]?.includes(p) ?? false;
