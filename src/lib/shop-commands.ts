// Pages and actions the back office search offers besides records. Owner-only ones match the menu.
import type { Command } from "@/lib/search";

type ShopCommand = Command & { ownerOnly?: boolean };

export const SHOP_COMMANDS: ShopCommand[] = [
  { section: "Pages", label: "Dashboard", href: "/admin", keywords: "home today takings" },
  { section: "Pages", label: "Products", href: "/admin/products", keywords: "items catalogue prices" },
  { section: "Pages", label: "Stock", href: "/admin/stock", keywords: "levels inventory count" },
  { section: "Pages", label: "Offers", href: "/admin/promotions", keywords: "promotions deals multibuy meal deal" },
  { section: "Pages", label: "Suppliers & orders", href: "/admin/purchasing", keywords: "purchase orders deliveries" },
  { section: "Pages", label: "Sales", href: "/admin/sales", keywords: "receipts transactions refunds" },
  { section: "Pages", label: "Reports", href: "/admin/reports", keywords: "takings best sellers busiest hours payment methods" },
  { section: "Pages", label: "Accounts", href: "/admin/accounts", keywords: "books bookkeeping" },
  { section: "Pages", label: "Customers", href: "/admin/customers", keywords: "loyalty points" },
  { section: "Pages", label: "Staff", href: "/admin/staff", keywords: "users pins roles cashiers" },
  { section: "Pages", label: "Stores & tills", href: "/admin/stores", keywords: "branches registers card machines", ownerOnly: true },
  { section: "Pages", label: "Settings", href: "/admin/settings", keywords: "features receipt vat", ownerOnly: true },
  { section: "Pages", label: "Plan & billing", href: "/admin/billing", keywords: "subscription payment invoice", ownerOnly: true },
  { section: "Pages", label: "My account", href: "/admin/account", keywords: "password two-step email" },
  { section: "Pages", label: "Print labels", href: "/admin/labels", keywords: "barcode qr shelf edge sticker price label printer" },
  { section: "Pages", label: "Transfer stock", href: "/admin/stock/transfer", keywords: "move send branch store transfer note" },
  { section: "Pages", label: "Low stock", href: "/admin/stock?low=1", keywords: "reorder running out" },
  { section: "Pages", label: "Bank & cash", href: "/admin/accounts/money", keywords: "banking transfer" },
  { section: "Pages", label: "VAT return", href: "/admin/accounts/reports?type=vat", keywords: "vat hmrc 9 box tax" },
  { section: "Pages", label: "Profit and loss", href: "/admin/accounts/reports?type=pl", keywords: "p&l income report" },
  { section: "Pages", label: "Balance sheet", href: "/admin/accounts/reports?type=bs", keywords: "assets report" },
  { section: "Pages", label: "Trial balance", href: "/admin/accounts/reports?type=tb", keywords: "tb report accountant" },
  { section: "Pages", label: "Ledger", href: "/admin/accounts/journals", keywords: "journal general ledger" },
  { section: "Pages", label: "Chart of accounts", href: "/admin/accounts/chart", keywords: "nominal codes" },
  { section: "Actions", label: "Open the till", href: "/till", keywords: "sell pos checkout register" },
  { section: "Actions", label: "Add a product", href: "/admin/products/new", keywords: "new product item barcode" },
  { section: "Actions", label: "Import products from CSV", href: "/admin/products/import", keywords: "upload spreadsheet bulk" },
  { section: "Actions", label: "New offer", href: "/admin/promotions/new", keywords: "promotion deal multibuy" },
  { section: "Actions", label: "Create a purchase order", href: "/admin/purchasing#new-order", keywords: "order stock supplier delivery" },
  { section: "Actions", label: "Add a supplier", href: "/admin/purchasing#new-supplier", keywords: "new supplier vendor" },
  { section: "Actions", label: "Adjust stock", href: "/admin/stock", keywords: "waste write off count transfer" },
  { section: "Actions", label: "Record a bill or expense", href: "/admin/accounts/bills#new", keywords: "new bill expense receipt rent electricity" },
  { section: "Actions", label: "Add a customer", href: "/admin/customers#new", keywords: "new loyalty customer" },
  { section: "Actions", label: "Add staff", href: "/admin/staff#new", keywords: "new cashier manager pin" },
];

export const shopCommands = (role: string): Command[] =>
  SHOP_COMMANDS.filter((c) => role === "OWNER" || !c.ownerOnly).map(({ ownerOnly: _, ...c }) => c);
