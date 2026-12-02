import Link from "next/link";
import { requireAdmin } from "@/lib/server/auth";
import { orgFormat } from "@/lib/server/region";
import { balances, profitAndLoss, balanceSheet, vatReturn, catchUpSales, type AccountBalance } from "@/lib/server/accounting";
import { PageHeader } from "@/components/admin";

import { addDays, londonDayStart } from "@/lib/dates";
import { AccountsTabs } from "../Tabs";
import { PrintButton } from "../../sales/[id]/PrintButton";
import { getT } from "@/lib/i18n/server";

export const metadata = { title: "Financial reports" };

const TYPES = [["pl", "Profit and loss"], ["bs", "Balance sheet"], ["tb", "Trial balance"], ["vat", "VAT return"]] as const;

function quarter(today: string) {
  const [y, m] = today.split("-").map(Number);
  const qs = Math.floor((m - 1) / 3) * 3 + 1;
  const start = `${y}-${String(qs).padStart(2, "0")}-01`;
  const endMonth = qs + 3 > 12 ? `${y + 1}-01-01` : `${y}-${String(qs + 3).padStart(2, "0")}-01`;
  return [start, addDays(endMonth, -1)] as const;
}

export default async function FinancialReports({ searchParams }: { searchParams: Promise<{ type?: string; from?: string; to?: string }> }) {
  const t = await getT();
  const s = await requireAdmin();
  const f = await orgFormat(s.orgId);
  const sp = await searchParams;
  await catchUpSales(s.orgId);
  const type = TYPES.some(([t]) => t === sp.type) ? sp.type! : "pl";
  const today = f.today();
  const [qFrom, qTo] = quarter(today);
  const from = sp.from || (type === "vat" ? qFrom : today.slice(0, 8) + "01");
  const to = sp.to || (type === "vat" ? qTo : today);
  const range = f.range(from, to);
  const link = (t: string) => `/admin/accounts/reports?type=${t}&from=${from}&to=${to}`;

  return (
    <div>
      <PageHeader title={TYPES.find(([t]) => t === type)![1]} sub={type === "bs" || type === "tb" ? `As at ${to}` : `${from} to ${to}`} actions={<PrintButton />} />
      <AccountsTabs current="/admin/accounts/reports" />
      <div className="no-print mb-4 flex flex-wrap items-end gap-2">
        {TYPES.map(([t, l]) => <Link key={t} href={link(t)} className={t === type ? "btn-primary" : "btn-secondary"}>{l}</Link>)}
        <form className="ms-auto flex items-end gap-2">
          <input type="hidden" name="type" value={type} />
          {type !== "bs" && type !== "tb" && <div><label className="label">{t("From")}</label><input type="date" name="from" defaultValue={from} className="input" /></div>}
          <div><label className="label">{type === "bs" || type === "tb" ? "As at" : "To"}</label><input type="date" name="to" defaultValue={to} className="input" /></div>
          <button className="btn-secondary">{t("Run")}</button>
        </form>
      </div>
      <div className="print-area card max-w-3xl">
        {type === "pl" && <PL orgId={s.orgId} range={range} />}
        {type === "bs" && <BS orgId={s.orgId} asAt={londonDayStart(addDays(to, 1), f.tz)} />}
        {type === "tb" && <TB orgId={s.orgId} asAt={londonDayStart(addDays(to, 1), f.tz)} />}
        {type === "vat" && <VAT orgId={s.orgId} range={range} />}
      </div>
    </div>
  );
}

type Money = (minor: number) => string;
const Row = ({ l, v, m, bold, indent, href }: { l: string; v: number; m: Money; bold?: boolean; indent?: boolean; href?: string }) => (
  <tr className={bold ? "font-semibold" : ""}><td className={indent ? "ps-6" : ""}>{href ? <Link className="text-brand-700" href={href}>{l}</Link> : l}</td><td className="text-end tabular-nums">{m(v)}</td></tr>
);
const acctRows = (list: AccountBalance[], m: Money) => list.map((a) => <Row key={a.id} l={`${a.code} ${a.name}`} v={a.balance} m={m} indent href={`/admin/accounts/journals?account=${a.id}`} />);

async function PL({ orgId, range }: { orgId: string; range: { gte: Date; lt: Date } }) {
  const t = await getT();
  const f = await orgFormat(orgId);
  const p = await profitAndLoss(orgId, range);
  return (
    <table className="table"><tbody>
      <tr><td colSpan={2} className="font-bold">{t("Income")}</td></tr>{acctRows(p.income, f.money)}<Row m={f.money} l="Total income" v={p.totalIncome} bold />
      <tr><td colSpan={2} className="pt-4 font-bold">{t("Cost of sales")}</td></tr>{acctRows(p.cos, f.money)}<Row m={f.money} l="Total cost of sales" v={p.totalCos} bold />
      <Row m={f.money} l={`Gross profit${p.totalIncome ? ` (${((p.grossProfit / p.totalIncome) * 100).toFixed(1)}% margin)` : ""}`} v={p.grossProfit} bold />
      <tr><td colSpan={2} className="pt-4 font-bold">{t("Overheads")}</td></tr>{acctRows(p.overheads, f.money)}<Row m={f.money} l="Total overheads" v={p.totalOverheads} bold />
      <tr className="text-lg font-bold"><td>{t("Net profit")}</td><td className={`text-end ${p.netProfit < 0 ? "text-red-600" : "text-emerald-700"}`}>{f.money(p.netProfit)}</td></tr>
    </tbody></table>
  );
}

async function BS({ orgId, asAt }: { orgId: string; asAt: Date }) {
  const t = await getT();
  const f = await orgFormat(orgId);
  const b = await balanceSheet(orgId, asAt);
  return (
    <table className="table"><tbody>
      <tr><td colSpan={2} className="font-bold">{t("Assets")}</td></tr>{acctRows(b.assets, f.money)}<Row m={f.money} l="Total assets" v={b.totalAssets} bold />
      <tr><td colSpan={2} className="pt-4 font-bold">{t("Liabilities")}</td></tr>{acctRows(b.liabilities, f.money)}<Row m={f.money} l="Total liabilities" v={b.totalLiabilities} bold />
      <Row m={f.money} l="Net assets" v={b.netAssets} bold />
      <tr><td colSpan={2} className="pt-4 font-bold">{t("Capital and reserves")}</td></tr>{acctRows(b.equity, f.money)}<Row m={f.money} l="Profit to date" v={b.profit} indent />
      <Row m={f.money} l="Total capital" v={b.totalEquity} bold />
      {b.netAssets !== b.totalEquity && <tr><td colSpan={2} className="text-red-600">Out of balance by {f.money(b.netAssets - b.totalEquity)}</td></tr>}
    </tbody></table>
  );
}

async function TB({ orgId, asAt }: { orgId: string; asAt: Date }) {
  const t = await getT();
  const f = await orgFormat(orgId);
  const b = (await balances(orgId, { lt: asAt })).filter((a) => a.debit || a.credit);
  const net = b.map((a) => ({ ...a, dr: Math.max(0, a.debit - a.credit), cr: Math.max(0, a.credit - a.debit) }));
  const d = net.reduce((x, a) => x + a.dr, 0), c = net.reduce((x, a) => x + a.cr, 0);
  return (
    <table className="table">
      <thead><tr><th>{t("Account")}</th><th className="text-end">{t("Debit")}</th><th className="text-end">{t("Credit")}</th></tr></thead>
      <tbody>
        {net.map((a) => <tr key={a.id}><td><Link className="text-brand-700" href={`/admin/accounts/journals?account=${a.id}`}>{a.code} {a.name}</Link></td><td className="text-end">{a.dr ? f.money(a.dr) : ""}</td><td className="text-end">{a.cr ? f.money(a.cr) : ""}</td></tr>)}
        <tr className="font-bold"><td>{t("Totals")}</td><td className="text-end">{f.money(d)}</td><td className={`text-end ${d !== c ? "text-red-600" : ""}`}>{f.money(c)}</td></tr>
      </tbody>
    </table>
  );
}

async function VAT({ orgId, range }: { orgId: string; range: { gte: Date; lt: Date } }) {
  const t = await getT();
  const f = await orgFormat(orgId);
  const v = await vatReturn(orgId, range);
  if (f.country.code !== "GB") {
    // A GCC business: VAT due to ZATCA or the FTA. The full Saudi and UAE return forms come in a later release.
    const gcc: [string, string][] = [
      ["Sales excluding VAT", f.money(v.salesNet)],
      ["VAT on sales (output VAT)", f.money(v.box1)],
      ["Purchases and expenses excluding VAT", f.money(v.purchasesNet)],
      ["VAT on purchases (input VAT)", f.money(v.box4)],
      [v.box5 >= 0 ? `Net VAT to pay to ${f.country.authority}` : `Net VAT to reclaim from ${f.country.authority}`, f.money(Math.abs(v.box5))],
    ];
    return (
      <>
        <table className="table"><tbody>{gcc.map(([d, a], i) => <tr key={d} className={i === gcc.length - 1 ? "font-bold" : ""}><td>{d}</td><td className="text-end tabular-nums">{a}</td></tr>)}</tbody></table>
        <p className="mt-4 text-xs text-slate-500">Worked out from your MatrixPOS ledger. Use these figures for your {f.country.authority} VAT return, or give them to your accountant.</p>
      </>
    );
  }
  const rows: [string, string, string][] = [
    ["1", "VAT due on sales and other outputs", f.money(v.box1)],
    ["2", "VAT due on acquisitions from the EU (Northern Ireland only)", f.money(v.box2)],
    ["3", "Total VAT due (box 1 + box 2)", f.money(v.box3)],
    ["4", "VAT reclaimed on purchases and other inputs", f.money(v.box4)],
    ["5", v.box5 >= 0 ? "Net VAT to pay to HMRC" : "Net VAT to reclaim from HMRC", f.money(Math.abs(v.box5))],
    ["6", "Total value of sales excluding VAT (whole £)", `£${v.box6.toLocaleString("en-GB")}`],
    ["7", "Total value of purchases excluding VAT (whole £)", `£${v.box7.toLocaleString("en-GB")}`],
    ["8", "Supplies of goods to the EU (Northern Ireland only)", "£0"],
    ["9", "Acquisitions of goods from the EU (Northern Ireland only)", "£0"],
  ];
  return (
    <>
      <table className="table">
        <thead><tr><th>{t("Box")}</th><th>{t("Description")}</th><th className="text-end">{t("Amount")}</th></tr></thead>
        <tbody>{rows.map(([b, d, a]) => <tr key={b} className={b === "5" ? "font-bold" : ""}><td>{b}</td><td>{d}</td><td className="text-end tabular-nums">{a}</td></tr>)}</tbody>
      </table>
      <p className="mt-4 text-xs text-slate-500">
        Worked out from your MatrixPOS ledger on standard VAT accounting. Box 7 counts bills and expenses entered under Accounts. Submit through
        HMRC-recognised Making Tax Digital software or bridging software, or give these figures to your accountant. If you use the Flat Rate Scheme, cash accounting or a retail scheme, your return will be calculated differently.
      </p>
    </>
  );
}
