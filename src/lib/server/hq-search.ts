import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import type { HqSession } from "./hq";
import { KIND_PERMISSION, kindsFor, roleSeesMoney } from "@/lib/hq/search-access";
import { formatMoney } from "@/lib/hq/money";
import { fmtDate } from "@/lib/dates";
import { BILL_STATUS, CONTRACT_KIND_LABEL, CONTRACT_STATUS, INVOICE_STATUS, LEAD_STAGE_LABEL, PROJECT_STATUS, QUOTE_STATUS, TASK_STATUS_LABEL } from "@/lib/hq/labels";
import { bestScore, digits, parseQuery, rankHits, type HqKind as SearchKind, type SearchHit } from "@/lib/search";

export const searchableKinds = (h: HqSession) => kindsFor(h.role);
const seesMoney = (h: HqSession) => roleSeesMoney(h.role);
const KIND_OK = (h: HqSession, k: SearchKind) => h.can(KIND_PERMISSION[k]);

// Small lists (clients, suppliers, projects...) are read whole and matched in memory, so typos and initials work.
// Large ones (invoices, bills, bank lines, tasks) are searched in the database by text, number, amount or client.
const SMALL = 3000;
const BIG = 12;
const ins = (s: string): Prisma.StringFilter => ({ contains: s, mode: "insensitive" });

export async function searchHq(h: HqSession, raw: string): Promise<SearchHit[]> {
  const q = parseQuery(raw);
  const text = q.text;
  if (!text) return [];
  const want = (k: SearchKind) => KIND_OK(h, k) && (!q.scope || q.scope.includes(k));
  const money = seesMoney(h);
  const amt = money ? q.amountMinor : null;
  const amounts = amt === null ? [] : [Math.abs(amt)];
  const num = q.docNumber;
  const typedDigits = digits(text);
  const phoneLike = typedDigits.length >= 5 && /^[+\d\s()-]+$/.test(text);
  const fm = (minor: number, cur: string) => (money ? formatMoney(minor, cur) : undefined);
  const hits: SearchHit[] = [];

  // Clients and suppliers first: other kinds also match on the client's or supplier's name.
  const [clients, suppliers] = await Promise.all([
    want("client") || want("quote") || want("invoice") || want("recurring") || want("project") || want("contract")
      ? db.hqClient.findMany({ select: { id: true, name: true, email: true, phone: true, town: true, postcode: true, companyNo: true, vatNumber: true, archived: true }, take: SMALL, orderBy: { updatedAt: "desc" } })
      : [],
    want("supplier") || want("bill")
      ? db.hqSupplier.findMany({ select: { id: true, name: true, email: true, phone: true, vatNumber: true, archived: true }, take: SMALL, orderBy: { createdAt: "desc" } })
      : [],
  ]);
  const clientScore = new Map<string, number>();
  for (const c of clients) {
    const s = Math.max(
      bestScore(text, [[c.name, 1], [c.email, 0.8], [c.postcode, 0.7], [c.town, 0.5], [c.companyNo, 0.8], [c.vatNumber, 0.8]]),
      phoneLike && c.phone && digits(c.phone).includes(typedDigits) ? 0.8 : 0,
    ) * (c.archived ? 0.8 : 1);
    if (s >= 0.3) clientScore.set(c.id, s);
  }
  const clientName = new Map(clients.map((c) => [c.id, c.name]));
  const matchedClients = [...clientScore.entries()].sort((a, b) => b[1] - a[1]).slice(0, 20).map(([id]) => id);
  const supplierScore = new Map<string, number>();
  for (const s of suppliers) {
    const sc = Math.max(
      bestScore(text, [[s.name, 1], [s.email, 0.8], [s.vatNumber, 0.8]]),
      phoneLike && s.phone && digits(s.phone).includes(typedDigits) ? 0.8 : 0,
    ) * (s.archived ? 0.8 : 1);
    if (sc >= 0.3) supplierScore.set(s.id, sc);
  }
  const matchedSuppliers = [...supplierScore.entries()].sort((a, b) => b[1] - a[1]).slice(0, 20).map(([id]) => id);

  if (want("client")) {
    for (const c of clients) {
      const s = clientScore.get(c.id);
      if (!s) continue;
      const actions = [
        ...(h.can("invoices.edit") ? [{ label: "New invoice", href: `/platform/invoices/new?client=${c.id}` }] : []),
        ...(h.can("quotes.edit") ? [{ label: "New quote", href: `/platform/quotes/new?client=${c.id}` }] : []),
      ];
      hits.push({ kind: "client", id: c.id, title: c.name, subtitle: [c.email, c.town, c.archived ? "Archived" : null].filter(Boolean).join(" · ") || undefined, href: `/platform/clients/${c.id}`, score: s, actions });
    }
  }
  if (want("supplier")) {
    for (const s of suppliers) {
      const sc = supplierScore.get(s.id);
      if (!sc) continue;
      hits.push({ kind: "supplier", id: s.id, title: s.name, subtitle: [s.email, s.archived ? "Archived" : null].filter(Boolean).join(" · ") || undefined, href: `/platform/suppliers#${s.id}`, score: sc,
        actions: h.can("accounts.edit") ? [{ label: "New bill", href: `/platform/bills/new?supplier=${s.id}` }] : [] });
    }
  }

  const jobs: Promise<void>[] = [];
  const job = (k: SearchKind, run: () => Promise<void>) => { if (want(k)) jobs.push(run()); };

  job("contact", async () => {
    const rows = await db.hqContact.findMany({
      where: { OR: [{ name: ins(text) }, { email: ins(text) }, { jobTitle: ins(text) }, ...(phoneLike ? [{ phone: { contains: typedDigits.slice(-6) } }] : [])] },
      take: BIG, include: { client: { select: { name: true } } },
    });
    for (const c of rows) {
      hits.push({ kind: "contact", id: c.id, title: c.name, subtitle: [c.jobTitle, c.client.name, c.email].filter(Boolean).join(" · "), href: `/platform/clients/${c.clientId}`,
        score: 0.95 * bestScore(text, [[c.name, 1], [c.email, 0.8], [c.jobTitle, 0.6], [c.phone, 0.7]]) || 0.5 });
    }
  });

  job("lead", async () => {
    const rows = await db.hqLead.findMany({ select: { id: true, title: true, company: true, contactName: true, email: true, stage: true, valueMinor: true, currency: true }, take: SMALL, orderBy: { updatedAt: "desc" } });
    for (const l of rows) {
      let s = bestScore(text, [[l.title, 1], [l.company, 1], [l.contactName, 0.9], [l.email, 0.8]]);
      if (amt !== null && l.valueMinor === Math.abs(amt)) s = Math.max(s, 0.8);
      if (s < 0.3) continue;
      if (l.stage === "WON" || l.stage === "LOST") s *= 0.85;
      hits.push({ kind: "lead", id: l.id, title: l.title, subtitle: [l.company ?? l.contactName, LEAD_STAGE_LABEL[l.stage]].filter(Boolean).join(" · "), meta: l.valueMinor ? fm(l.valueMinor, l.currency) : undefined, href: `/platform/leads/${l.id}`, score: s });
    }
  });

  // A document matches on its number, its title, its client, or its total.
  const docOr = (extra: object[] = []) => [
    ...(num ? [{ number: ins(num) }] : []),
    { title: ins(text) },
    ...(matchedClients.length ? [{ clientId: { in: matchedClients } }] : []),
    ...(amounts.length ? [{ totalMinor: { in: amounts } }] : []),
    ...extra,
  ];
  const docScore = (d: { number: string; title: string | null; clientId: string; totalMinor: number }) => Math.max(
    num && d.number.toUpperCase().replace(/[-/]/g, "").includes(num.replace(/[-/]/g, "")) ? (d.number.toUpperCase() === num ? 1 : 0.9) : 0,
    d.title ? bestScore(text, [[d.title, 0.9]]) : 0,
    (clientScore.get(d.clientId) ?? 0) * 0.75,
    amt !== null && d.totalMinor === Math.abs(amt) ? 0.88 : 0,
  );

  job("quote", async () => {
    const rows = await db.hqQuote.findMany({ where: { OR: docOr() }, take: BIG, orderBy: { issueDate: "desc" }, select: { id: true, number: true, title: true, clientId: true, totalMinor: true, currency: true, status: true, issueDate: true } });
    for (const d of rows) hits.push({ kind: "quote", id: d.id, title: d.number, subtitle: [clientName.get(d.clientId), d.title, QUOTE_STATUS[d.status]?.label, fmtDate(d.issueDate)].filter(Boolean).join(" · "), meta: fm(d.totalMinor, d.currency), href: `/platform/quotes/${d.id}`, score: docScore(d) });
  });

  job("invoice", async () => {
    const rows = await db.hqInvoice.findMany({ where: { OR: docOr([{ billToName: ins(text) }]) }, take: BIG, orderBy: { issueDate: "desc" }, select: { id: true, number: true, title: true, clientId: true, totalMinor: true, paidMinor: true, currency: true, status: true, issueDate: true, dueDate: true, billToName: true } });
    for (const d of rows) {
      const owed = d.totalMinor - d.paidMinor;
      const outstanding = amt !== null && owed === Math.abs(amt) && d.status !== "PAID" && d.status !== "VOID";
      const overdue = (d.status === "SENT" || d.status === "PARTIAL") && d.dueDate < new Date();
      hits.push({ kind: "invoice", id: d.id, title: d.number,
        subtitle: [clientName.get(d.clientId) ?? d.billToName, d.title, overdue ? "Overdue" : INVOICE_STATUS[d.status]?.label, fmtDate(d.issueDate)].filter(Boolean).join(" · "),
        meta: fm(d.totalMinor, d.currency), href: `/platform/invoices/${d.id}`,
        score: Math.max(docScore(d), outstanding ? 0.86 : 0, d.billToName ? bestScore(text, [[d.billToName, 0.7]]) : 0) * (d.status === "VOID" ? 0.85 : 1) });
    }
  });

  job("credit", async () => {
    const rows = await db.hqCreditNote.findMany({
      where: { OR: [...(num ? [{ number: ins(num) }] : []), { reason: ins(text) }, ...(amounts.length ? [{ totalMinor: { in: amounts } }] : []), ...(matchedClients.length ? [{ invoice: { clientId: { in: matchedClients } } }] : [])] },
      take: BIG, orderBy: { date: "desc" }, include: { invoice: { select: { number: true, clientId: true } } },
    });
    for (const c of rows) {
      hits.push({ kind: "credit", id: c.id, title: c.number, subtitle: [clientName.get(c.invoice.clientId), `against ${c.invoice.number}`, c.status === "VOID" ? "Void" : null, fmtDate(c.date)].filter(Boolean).join(" · "), meta: fm(c.totalMinor, c.currency), href: `/platform/credit-notes/${c.id}`,
        score: Math.max(docScore({ number: c.number, title: c.reason, clientId: c.invoice.clientId, totalMinor: c.totalMinor }) * 0.95) });
    }
  });

  // Payments only by amount or reference: "who paid me £450?"
  job("payment", async () => {
    if (!amounts.length && text.length < 3) return;
    const rows = await db.hqPayment.findMany({
      where: { creditNoteId: null, OR: [...(amounts.length ? [{ amountMinor: { in: amounts } }] : []), { reference: ins(text) }] },
      take: BIG, orderBy: { date: "desc" }, include: { invoice: { select: { number: true, currency: true, clientId: true } } },
    });
    for (const p of rows) {
      hits.push({ kind: "payment", id: p.id, title: `${fm(p.amountMinor, p.invoice.currency) ?? "Payment"} received`, subtitle: [clientName.get(p.invoice.clientId), p.invoice.number, p.reference, fmtDate(p.date)].filter(Boolean).join(" · "), href: `/platform/invoices/${p.invoiceId}`,
        score: amt !== null && p.amountMinor === Math.abs(amt) ? 0.8 : bestScore(text, [[p.reference, 0.7]]) });
    }
  });

  job("recurring", async () => {
    const rows = await db.hqRecurring.findMany({ where: { OR: [{ title: ins(text) }, ...(matchedClients.length ? [{ clientId: { in: matchedClients } }] : [])] }, take: BIG, orderBy: { nextDate: "asc" }, select: { id: true, title: true, clientId: true, nextDate: true, active: true } });
    for (const r of rows) {
      hits.push({ kind: "recurring", id: r.id, title: r.title || `Repeating invoice for ${clientName.get(r.clientId) ?? "client"}`, subtitle: [clientName.get(r.clientId), r.active ? `next ${fmtDate(r.nextDate)}` : "Stopped"].filter(Boolean).join(" · "), href: `/platform/recurring/${r.id}`,
        score: Math.max(r.title ? bestScore(text, [[r.title, 0.85]]) : 0, (clientScore.get(r.clientId) ?? 0) * 0.6) });
    }
  });

  job("bill", async () => {
    const rows = await db.hqBill.findMany({
      where: { OR: [{ payee: ins(text) }, { reference: ins(text) }, { notes: ins(text) }, ...(matchedSuppliers.length ? [{ supplierId: { in: matchedSuppliers } }] : []), ...(amounts.length ? [{ totalMinor: { in: amounts } }] : [])] },
      take: BIG, orderBy: { date: "desc" }, select: { id: true, payee: true, reference: true, supplierId: true, totalMinor: true, currency: true, status: true, date: true, isExpense: true },
    });
    for (const b of rows) {
      hits.push({ kind: "bill", id: b.id, title: b.payee + (b.reference ? ` · ${b.reference}` : ""), subtitle: [b.isExpense ? "Expense" : "Bill", BILL_STATUS[b.status]?.label, fmtDate(b.date)].filter(Boolean).join(" · "), meta: fm(b.totalMinor, b.currency), href: `/platform/bills/${b.id}`,
        score: Math.max(bestScore(text, [[b.payee, 0.9], [b.reference, 0.9]]), b.supplierId ? (supplierScore.get(b.supplierId) ?? 0) * 0.75 : 0, amt !== null && b.totalMinor === Math.abs(amt) ? 0.88 : 0) * (b.status === "VOID" ? 0.85 : 1) });
    }
  });

  job("account", async () => {
    const rows = await db.hqAccount.findMany({ select: { id: true, code: true, name: true, type: true, isBank: true, archived: true }, take: SMALL, orderBy: { code: "asc" } });
    for (const a of rows) {
      let s = bestScore(text, [[a.name, 1], [`${a.code} ${a.name}`, 0.9]]);
      if (/^\d+$/.test(text) && a.code.startsWith(text)) s = Math.max(s, a.code === text ? 1 : 0.8);
      if (s < 0.35) continue;
      const type = a.type.charAt(0) + a.type.slice(1).toLowerCase();
      hits.push({ kind: "account", id: a.id, title: `${a.code} ${a.name}`, subtitle: [type, a.isBank ? "Bank account" : null, a.archived ? "Archived" : null].filter(Boolean).join(" · "), href: a.isBank ? `/platform/bank/${a.id}` : `/platform/accounts/ledger/${a.id}`, score: s * (a.archived ? 0.8 : 1),
        actions: a.isBank ? [{ label: "Ledger", href: `/platform/accounts/ledger/${a.id}` }] : [] });
    }
  });

  job("bank", async () => {
    const signed = amt === null ? [] : [Math.abs(amt), -Math.abs(amt)];
    if (!signed.length && text.length < 3) return;
    const rows = await db.hqBankTxn.findMany({ where: { OR: [{ description: ins(text) }, ...(signed.length ? [{ amountMinor: { in: signed } }] : [])] }, take: BIG, orderBy: { date: "desc" }, include: { account: { select: { name: true, currency: true } } } });
    for (const t of rows) {
      const tab = t.status === "UNMATCHED" ? "" : `?f=${t.status}`;
      hits.push({ kind: "bank", id: t.id, title: t.description, subtitle: [t.account.name, fmtDate(t.date), t.status === "UNMATCHED" ? "To reconcile" : t.status === "MATCHED" ? "Reconciled" : "Ignored"].join(" · "), meta: fm(t.amountMinor, t.account.currency), href: `/platform/bank/${t.accountId}${tab}`,
        score: Math.max(bestScore(text, [[t.description, 0.85]]), signed.includes(t.amountMinor) ? 0.84 : 0) });
    }
  });

  job("project", async () => {
    const rows = await db.hqProject.findMany({ select: { id: true, name: true, clientId: true, status: true, description: true }, take: SMALL, orderBy: { createdAt: "desc" } });
    for (const p of rows) {
      let s = Math.max(bestScore(text, [[p.name, 1], [p.description, 0.5]]), p.clientId ? (clientScore.get(p.clientId) ?? 0) * 0.7 : 0);
      if (s < 0.3) continue;
      if (p.status === "DONE" || p.status === "CANCELLED") s *= 0.85;
      hits.push({ kind: "project", id: p.id, title: p.name, subtitle: [p.clientId ? clientName.get(p.clientId) : "Internal", PROJECT_STATUS[p.status]?.label].filter(Boolean).join(" · "), href: `/platform/projects/${p.id}`, score: s });
    }
  });

  job("task", async () => {
    if (text.length < 2) return;
    const rows = await db.hqTask.findMany({ where: { OR: [{ title: ins(text) }, { description: ins(text) }] }, take: BIG, orderBy: { createdAt: "desc" }, include: { project: { select: { name: true } } } });
    for (const t of rows) {
      hits.push({ kind: "task", id: t.id, title: t.title, subtitle: [t.project.name, TASK_STATUS_LABEL[t.status], t.dueDate ? `due ${fmtDate(t.dueDate)}` : null].filter(Boolean).join(" · "), href: `/platform/projects/${t.projectId}`,
        score: (bestScore(text, [[t.title, 0.9], [t.description, 0.5]]) || 0.4) * (t.status === "DONE" ? 0.85 : 1) });
    }
  });

  job("contract", async () => {
    const rows = await db.hqContract.findMany({ select: { id: true, title: true, reference: true, vendor: true, clientId: true, kind: true, status: true, endDate: true, valueMinor: true, currency: true }, take: SMALL, orderBy: { createdAt: "desc" } });
    for (const c of rows) {
      let s = Math.max(bestScore(text, [[c.title, 1], [c.reference, 0.9], [c.vendor, 0.8]]), (clientScore.get(c.clientId) ?? 0) * 0.7, amt !== null && c.valueMinor === Math.abs(amt) ? 0.8 : 0);
      if (s < 0.3) continue;
      if (c.status === "ENDED" || c.status === "CANCELLED") s *= 0.85;
      hits.push({ kind: "contract", id: c.id, title: c.title, subtitle: [clientName.get(c.clientId), CONTRACT_KIND_LABEL[c.kind], CONTRACT_STATUS[c.status]?.label, c.endDate ? `ends ${fmtDate(c.endDate)}` : null].filter(Boolean).join(" · "), meta: c.valueMinor ? fm(c.valueMinor, c.currency) : undefined, href: `/platform/contracts/${c.id}`, score: s });
    }
  });

  job("item", async () => {
    const rows = await db.hqItem.findMany({ select: { id: true, name: true, sku: true, vendor: true, description: true, priceMinor: true, currency: true, unit: true, active: true }, take: SMALL, orderBy: { name: "asc" } });
    for (const i of rows) {
      let s = Math.max(bestScore(text, [[i.name, 1], [i.sku, 0.9], [i.vendor, 0.7], [i.description, 0.45]]), amt !== null && i.priceMinor === Math.abs(amt) ? 0.75 : 0);
      if (s < 0.3) continue;
      if (!i.active) s *= 0.8;
      hits.push({ kind: "item", id: i.id, title: i.name, subtitle: [i.sku, i.vendor, i.active ? null : "Not on sale"].filter(Boolean).join(" · ") || undefined, meta: money ? `${formatMoney(i.priceMinor, i.currency)} / ${i.unit}` : undefined, href: `/platform/catalogue#${i.id}`, score: s });
    }
  });

  job("shop", async () => {
    const rows = await db.organization.findMany({ where: { OR: [{ name: ins(text) }, { slug: ins(text) }] }, take: BIG, select: { id: true, name: true, slug: true, plan: true, billingStatus: true } });
    for (const o of rows) {
      hits.push({ kind: "shop", id: o.id, title: o.name, subtitle: [o.plan, o.billingStatus].map((x) => x.charAt(0) + x.slice(1).toLowerCase()).join(" · "), href: `/platform/${o.id}`, score: bestScore(text, [[o.name, 0.95], [o.slug, 0.8]]) || 0.4 });
    }
  });

  await Promise.all(jobs);
  return rankHits(hits);
}
