export const LEAD_STAGES = ["NEW", "CONTACTED", "QUALIFIED", "PROPOSAL", "WON", "LOST"] as const;
export const LEAD_STAGE_LABEL: Record<(typeof LEAD_STAGES)[number], string> = {
  NEW: "New", CONTACTED: "Contacted", QUALIFIED: "Qualified", PROPOSAL: "Proposal sent", WON: "Won", LOST: "Lost",
};

export const ITEM_KIND_LABEL = { SERVICE: "Service", SUBSCRIPTION: "Subscription", PRODUCT: "Product", THIRD_PARTY: "Third-party app" } as const;

export const PAYMENT_METHODS = ["BANK", "CARD", "STRIPE", "PAYPAL", "CASH", "CHEQUE", "OTHER"] as const;
export const PAYMENT_METHOD_LABEL: Record<(typeof PAYMENT_METHODS)[number], string> = {
  BANK: "Bank transfer", CARD: "Card", STRIPE: "Stripe", PAYPAL: "PayPal", CASH: "Cash", CHEQUE: "Cheque", OTHER: "Other",
};

export const QUOTE_STATUS: Record<string, { label: string; cls: string }> = {
  DRAFT: { label: "Draft", cls: "bg-slate-100 text-slate-700" },
  SENT: { label: "Sent", cls: "bg-sky-100 text-sky-800" },
  ACCEPTED: { label: "Accepted", cls: "bg-emerald-100 text-emerald-800" },
  DECLINED: { label: "Declined", cls: "bg-red-100 text-red-800" },
  INVOICED: { label: "Invoiced", cls: "bg-violet-100 text-violet-800" },
  ORDERED: { label: "Ordered", cls: "bg-violet-100 text-violet-800" },
};

export const ORDER_STATUS: Record<string, { label: string; cls: string }> = {
  DRAFT: { label: "Draft", cls: "bg-slate-100 text-slate-700" },
  CONFIRMED: { label: "Confirmed", cls: "bg-sky-100 text-sky-800" },
  PARTLY_DELIVERED: { label: "Part delivered", cls: "bg-amber-100 text-amber-800" },
  DELIVERED: { label: "Delivered", cls: "bg-emerald-100 text-emerald-800" },
  CLOSED: { label: "Closed", cls: "bg-violet-100 text-violet-800" },
  CANCELLED: { label: "Cancelled", cls: "bg-slate-200 text-slate-600" },
};

export const DELIVERY_STATUS: Record<string, { label: string; cls: string }> = {
  DRAFT: { label: "Not sent yet", cls: "bg-slate-100 text-slate-700" },
  DELIVERED: { label: "Delivered", cls: "bg-emerald-100 text-emerald-800" },
  CANCELLED: { label: "Cancelled", cls: "bg-slate-200 text-slate-600" },
};

export const REQUEST_STATUS: Record<string, { label: string; cls: string }> = {
  DRAFT: { label: "Draft", cls: "bg-slate-100 text-slate-700" },
  SUBMITTED: { label: "Waiting for approval", cls: "bg-amber-100 text-amber-800" },
  APPROVED: { label: "Approved", cls: "bg-emerald-100 text-emerald-800" },
  REJECTED: { label: "Rejected", cls: "bg-red-100 text-red-800" },
  ORDERED: { label: "Ordered", cls: "bg-violet-100 text-violet-800" },
  CANCELLED: { label: "Cancelled", cls: "bg-slate-200 text-slate-600" },
};

export const PO_STATUS: Record<string, { label: string; cls: string }> = {
  DRAFT: { label: "Draft", cls: "bg-slate-100 text-slate-700" },
  AWAITING_APPROVAL: { label: "Waiting for approval", cls: "bg-amber-100 text-amber-800" },
  APPROVED: { label: "Approved, not sent", cls: "bg-sky-100 text-sky-800" },
  SENT: { label: "Sent to supplier", cls: "bg-sky-100 text-sky-800" },
  PARTLY_RECEIVED: { label: "Part received", cls: "bg-amber-100 text-amber-800" },
  RECEIVED: { label: "Received", cls: "bg-emerald-100 text-emerald-800" },
  CLOSED: { label: "Closed", cls: "bg-violet-100 text-violet-800" },
  CANCELLED: { label: "Cancelled", cls: "bg-slate-200 text-slate-600" },
};

export const MATCH_STATUS: Record<string, { label: string; cls: string }> = {
  MATCHED: { label: "Matches the order", cls: "bg-emerald-100 text-emerald-800" },
  HELD: { label: "On hold: doesn't match", cls: "bg-red-100 text-red-800" },
  APPROVAL: { label: "Waiting for the owner's approval", cls: "bg-amber-100 text-amber-800" },
  RELEASED: { label: "Released by the owner", cls: "bg-sky-100 text-sky-800" },
};

export const STOCK_MOVE_LABEL: Record<string, string> = {
  RECEIPT: "Goods received", OPENING: "Opening stock", DELIVERY: "Delivered", ADJUST: "Adjustment", CANCEL: "Cancelled", TRANSFER: "Transfer",
};

export const INVOICE_STATUS: Record<string, { label: string; cls: string }> = {
  DRAFT: { label: "Draft", cls: "bg-slate-100 text-slate-700" },
  SENT: { label: "Unpaid", cls: "bg-amber-100 text-amber-800" },
  PARTIAL: { label: "Part paid", cls: "bg-sky-100 text-sky-800" },
  PAID: { label: "Paid", cls: "bg-emerald-100 text-emerald-800" },
  VOID: { label: "Void", cls: "bg-slate-200 text-slate-600" },
};

// ---------------- The books ----------------

export const EMPLOYEE_STATUS: Record<string, { label: string; cls: string }> = {
  ACTIVE: { label: "Working", cls: "bg-emerald-100 text-emerald-800" },
  LEFT: { label: "Left", cls: "bg-slate-200 text-slate-600" },
};

export const LEAVE_TYPE: Record<string, string> = {
  ANNUAL: "Annual leave", SICK: "Sick leave", UNPAID: "Unpaid leave", COMPASSIONATE: "Compassionate leave",
  PARENTAL: "Maternity, paternity or adoption", HAJJ: "Hajj leave", OTHER: "Other",
};

export const LEAVE_STATUS: Record<string, { label: string; cls: string }> = {
  REQUESTED: { label: "Waiting for approval", cls: "bg-amber-100 text-amber-800" },
  APPROVED: { label: "Approved", cls: "bg-emerald-100 text-emerald-800" },
  REJECTED: { label: "Rejected", cls: "bg-red-100 text-red-800" },
  CANCELLED: { label: "Cancelled", cls: "bg-slate-200 text-slate-600" },
};

export const CLAIM_STATUS: Record<string, { label: string; cls: string }> = {
  DRAFT: { label: "Draft", cls: "bg-slate-100 text-slate-700" },
  SUBMITTED: { label: "Waiting for approval", cls: "bg-amber-100 text-amber-800" },
  APPROVED: { label: "Approved, to pay", cls: "bg-sky-100 text-sky-800" },
  REJECTED: { label: "Rejected", cls: "bg-red-100 text-red-800" },
  PAID: { label: "Paid", cls: "bg-emerald-100 text-emerald-800" },
};

export const PAYRUN_STATUS: Record<string, { label: string; cls: string }> = {
  DRAFT: { label: "Draft", cls: "bg-slate-100 text-slate-700" },
  POSTED: { label: "In the books, to pay", cls: "bg-sky-100 text-sky-800" },
  PAID: { label: "Paid", cls: "bg-emerald-100 text-emerald-800" },
};

export const ASSET_STATUS: Record<string, { label: string; cls: string }> = {
  ACTIVE: { label: "In use", cls: "bg-emerald-100 text-emerald-800" },
  DISPOSED: { label: "Sold or scrapped", cls: "bg-slate-200 text-slate-600" },
};

export const SOURCE_LABEL: Record<string, string> = {
  INVOICE: "Invoice", INVOICE_VOID: "Invoice voided", PAYMENT: "Payment received", PAYMENT_FEE: "Card fee", CREDIT_NOTE: "Credit note", BILL: "Bill",
  BILL_VOID: "Bill voided", BILL_PAYMENT: "Bill paid", BANK: "Bank line", MANUAL: "Journal", MANUAL_REVERSAL: "Journal reversed",
  POS_INVOICE: "MatrixPOS invoice", POS_INVOICE_VOID: "MatrixPOS invoice cancelled", POS_PAYMENT: "MatrixPOS payment",
  VAT_RETURN: "VAT return", CT_ACCRUAL: "Corporation Tax", YEAR_END: "Year end",
  BILL_PPV: "Price difference", BILL_PPV_VOID: "Price difference reversed",
  RECEIPT: "Goods received", RECEIPT_VOID: "Goods received cancelled", DELIVERY: "Delivery note", DELIVERY_VOID: "Delivery cancelled", STOCK_ADJ: "Stock adjustment",
  PAYRUN: "Payroll", PAYRUN_PAID: "Salaries paid", CLAIM: "Expense claim", CLAIM_PAID: "Expense claim paid",
  DEPRECIATION: "Depreciation", ASSET_DISPOSAL: "Asset sold or scrapped",
};

export function sourceLink(source: string, sourceId: string | null, ref?: { invoiceId?: string; billId?: string; accountId?: string }) {
  if (!sourceId) return null;
  if (source === "INVOICE" || source === "INVOICE_VOID") return `/platform/invoices/${sourceId}`;
  if (source === "CREDIT_NOTE") return `/platform/credit-notes/${sourceId}`;
  if (source === "RECEIPT" || source === "RECEIPT_VOID") return `/platform/stock/receipts/${sourceId}`;
  if (source === "DELIVERY" || source === "DELIVERY_VOID") return `/platform/deliveries/${sourceId}`;
  if (source === "BILL" || source === "BILL_VOID" || source === "BILL_PPV" || source === "BILL_PPV_VOID") return `/platform/bills/${sourceId}`;
  if (source === "DEPRECIATION") return "/platform/accounts/assets";
  if (source === "ASSET_DISPOSAL") return `/platform/accounts/assets/${sourceId}`;
  if (source === "PAYRUN" || source === "PAYRUN_PAID") return `/platform/people/payroll/${sourceId}`;
  if (source === "CLAIM" || source === "CLAIM_PAID") return `/platform/people/expenses/${sourceId}`;
  if ((source === "PAYMENT" || source === "PAYMENT_FEE") && ref?.invoiceId) return `/platform/invoices/${ref.invoiceId}`;
  if (source === "BILL_PAYMENT" && ref?.billId) return `/platform/bills/${ref.billId}`;
  if (source === "BANK" && ref?.accountId) return `/platform/bank/${ref.accountId}`;
  return null;
}

export const BILL_STATUS: Record<string, { label: string; cls: string }> = {
  OPEN: { label: "Unpaid", cls: "bg-amber-100 text-amber-800" },
  PARTIAL: { label: "Part paid", cls: "bg-sky-100 text-sky-800" },
  PAID: { label: "Paid", cls: "bg-emerald-100 text-emerald-800" },
  VOID: { label: "Void", cls: "bg-slate-200 text-slate-600" },
};

export const FREQUENCY_LABEL = { WEEKLY: "Every week", MONTHLY: "Every month", QUARTERLY: "Every 3 months", YEARLY: "Every year" } as const;

// ---------------- Projects and contracts ----------------

export const PROJECT_STATUS: Record<string, { label: string; cls: string }> = {
  PLANNED: { label: "Planned", cls: "bg-slate-100 text-slate-700" },
  ACTIVE: { label: "Active", cls: "bg-sky-100 text-sky-800" },
  ON_HOLD: { label: "On hold", cls: "bg-amber-100 text-amber-800" },
  DONE: { label: "Done", cls: "bg-emerald-100 text-emerald-800" },
  CANCELLED: { label: "Cancelled", cls: "bg-slate-200 text-slate-600" },
};
export const BILLING_LABEL = { FIXED: "Fixed price", HOURLY: "Hourly", NONE: "Not billed" } as const;
export const TASK_STATUS_LABEL = { TODO: "To do", DOING: "In progress", REVIEW: "Review", DONE: "Done" } as const;
export const PRIORITY: Record<string, { label: string; cls: string }> = {
  LOW: { label: "Low", cls: "bg-slate-100 text-slate-600" },
  NORMAL: { label: "Normal", cls: "bg-slate-100 text-slate-700" },
  HIGH: { label: "High", cls: "bg-amber-100 text-amber-800" },
  URGENT: { label: "Urgent", cls: "bg-red-100 text-red-800" },
};
export const CONTRACT_KIND_LABEL = {
  SUPPORT: "Support", HOSTING: "Hosting", MAINTENANCE: "Maintenance / care plan", LICENCE: "Third-party licence", DEVELOPMENT: "Development", SERVICE: "Service", OTHER: "Other",
} as const;
export const CONTRACT_STATUS: Record<string, { label: string; cls: string }> = {
  DRAFT: { label: "Draft", cls: "bg-slate-100 text-slate-700" },
  ACTIVE: { label: "Active", cls: "bg-emerald-100 text-emerald-800" },
  ENDED: { label: "Ended", cls: "bg-slate-200 text-slate-600" },
  CANCELLED: { label: "Cancelled", cls: "bg-slate-200 text-slate-600" },
};
export const RENEWAL: Record<string, { label: string; cls: string }> = {
  upcoming: { label: "Renews soon", cls: "bg-sky-100 text-sky-800" },
  due: { label: "Renewal due", cls: "bg-amber-100 text-amber-800" },
  overdue: { label: "Ended, not renewed", cls: "bg-red-100 text-red-800" },
};

// ---------------- VAT and year end ----------------

/** The nine boxes of a VAT return, as HMRC words them. */
export const VAT_BOXES = [
  "VAT due on sales and other outputs",
  "VAT due on acquisitions from the EU (Northern Ireland only)",
  "Total VAT due (box 1 plus box 2)",
  "VAT reclaimed on purchases and other inputs",
  "Net VAT to pay to HMRC or reclaim (box 3 minus box 4)",
  "Total value of sales and other outputs, before VAT",
  "Total value of purchases and other inputs, before VAT",
  "Total value of goods supplied to the EU (Northern Ireland only)",
  "Total value of acquisitions of goods from the EU (Northern Ireland only)",
] as const;

export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"] as const;
