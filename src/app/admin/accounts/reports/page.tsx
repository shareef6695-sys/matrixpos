import Link from "next/link";
import { requireAdmin } from "@/lib/server/auth";
import { orgFormat } from "@/lib/server/region";
import { balances, profitAndLoss, balanceSheet, vatReturn, catchUpSales, type AccountBalance } from "@/lib/server/accounting";
import { saudiVatReturn, uaeVat201, type Box } from "@/lib/server/gcc-vat";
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
  if (f.country.code === "SA") return <SaudiVat orgId={orgId} range={range} />;
  if (f.country.code === "AE") return <UaeVat orgId={orgId} range={range} />;
  if (f.country.code !== "GB") {
    // Other GCC countries: VAT due, until their own return forms are added.
    const gcc: [string, string][] = [
      ["Sales excluding VAT", f.money(v.salesNet)],
      ["VAT on sales (output VAT)", f.money(v.box1)],
      ["Purchases and expenses excluding VAT", f.money(v.purchasesNet)],
      ["VAT on purchases (input VAT)", f.money(v.box4)],
      [v.box5 >= 0 ? `Net VAT to pay to ${f.country.authority}` : `Net VAT to reclaim from ${f.country.authority}`, f.money(Math.abs(v.box5))],
    ];
    return <table className="table"><tbody>{gcc.map(([d, a], i) => <tr key={d} className={i === gcc.length - 1 ? "font-bold" : ""}><td>{t(d)}</td><td className="text-end tabular-nums">{a}</td></tr>)}</tbody></table>;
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

/** ZATCA VAT return, laid out like the form on the ZATCA portal. */
async function SaudiVat({ orgId, range }: { orgId: string; range: { gte: Date; lt: Date } }) {
  const t = await getT();
  const f = await orgFormat(orgId);
  const r = await saudiVatReturn(orgId, range);
  const rows: [string, string, Box | null, boolean?][] = [
    ["1", "Standard rated sales", r.b1],
    ["2", "Private healthcare / private education sales to citizens", r.b2],
    ["3", "Zero rated domestic sales", r.b3],
    ["4", "Exports", r.b4],
    ["5", "Exempt sales", r.b5],
    ["6", "Total sales", r.b6, true],
    ["7", "Standard rated domestic purchases", r.b7],
    ["8", "Imports subject to VAT paid at customs", r.b8],
    ["9", "Imports subject to VAT accounted for through reverse charge", r.b9],
    ["10", "Zero rated purchases", r.b10],
    ["11", "Exempt purchases", r.b11],
    ["12", "Total purchases", r.b12, true],
  ];
  const cell = (n: number) => <td className="text-end tabular-nums">{f.money(n)}</td>;
  return (
    <>
      <table className="table">
        <thead><tr><th>#</th><th>{t("Description")}</th><th className="text-end">{t("Amount (SAR)")}</th><th className="text-end">{t("Adjustment (SAR)")}</th><th className="text-end">{t("VAT amount (SAR)")}</th></tr></thead>
        <tbody>
          {rows.map(([n, d, b, bold]) => <tr key={n} className={bold ? "font-semibold" : ""}><td>{n}</td><td>{t(d)}</td>{cell(b!.amount)}{cell(b!.adjustment)}{cell(b!.vat)}</tr>)}
          <tr><td>13</td><td colSpan={3}>{t("Total VAT due for current period")}</td>{cell(r.b13)}</tr>
          <tr><td>14</td><td colSpan={3}>{t("Corrections from previous period (between SAR ±5,000)")}</td>{cell(r.b14)}</tr>
          <tr><td>15</td><td colSpan={3}>{t("VAT credit carried forward from previous period(s)")}</td>{cell(r.b15)}</tr>
          <tr className="font-bold"><td>16</td><td colSpan={3}>{t("Net VAT due (or claimed)")}</td>{cell(r.b16)}</tr>
        </tbody>
      </table>
      <p className="mt-4 text-xs text-slate-500">{t("From your till sales (refunds are in the adjustment column) and the bills entered under Accounts. Exports, imports, reverse charge purchases and corrections aren't tracked in MatrixPOS: add them on the ZATCA portal. File it at zatca.gov.sa, or give these figures to your accountant.")}</p>
    </>
  );
}

/** FTA VAT201 return, laid out like the form on EmaraTax. */
async function UaeVat({ orgId, range }: { orgId: string; range: { gte: Date; lt: Date } }) {
  const t = await getT();
  const f = await orgFormat(orgId);
  const r = await uaeVat201(orgId, range);
  const cell = (n: number) => <td className="text-end tabular-nums">{f.money(n)}</td>;
  const letters = "abcdefg";
  return (
    <>
      <h3 className="mb-2 font-semibold">{t("VAT on sales and all other outputs")}</h3>
      <table className="table">
        <thead><tr><th>#</th><th>{t("Description")}</th><th className="text-end">{t("Amount (AED)")}</th><th className="text-end">{t("VAT amount (AED)")}</th></tr></thead>
        <tbody>
          {r.byEmirate.map((e, i) => <tr key={e.emirate}><td>1{letters[i]}</td><td>{t("Standard rated supplies in {emirate}", { emirate: t(e.emirate) })}</td>{cell(e.amount)}{cell(e.vat)}</tr>)}
          <tr><td>2</td><td>{t("Tax refunds provided to tourists under the Tax Refunds for Tourists Scheme")}</td>{cell(0)}{cell(0)}</tr>
          <tr><td>3</td><td>{t("Supplies subject to the reverse charge provisions")}</td>{cell(0)}{cell(0)}</tr>
          <tr><td>4</td><td>{t("Zero rated supplies")}</td>{cell(r.box4)}<td /></tr>
          <tr><td>5</td><td>{t("Exempt supplies")}</td>{cell(r.box5)}<td /></tr>
          <tr><td>6</td><td>{t("Goods imported into the UAE")}</td>{cell(0)}{cell(0)}</tr>
          <tr><td>7</td><td>{t("Adjustments to goods imported into the UAE")}</td>{cell(0)}{cell(0)}</tr>
          <tr className="font-semibold"><td>8</td><td>{t("Totals")}</td>{cell(r.box8.amount)}{cell(r.box8.vat)}</tr>
        </tbody>
      </table>
      <h3 className="mb-2 mt-6 font-semibold">{t("VAT on expenses and all other inputs")}</h3>
      <table className="table">
        <thead><tr><th>#</th><th>{t("Description")}</th><th className="text-end">{t("Amount (AED)")}</th><th className="text-end">{t("Recoverable VAT (AED)")}</th></tr></thead>
        <tbody>
          <tr><td>9</td><td>{t("Standard rated expenses")}</td>{cell(r.box9.amount)}{cell(r.box9.vat)}</tr>
          <tr><td>10</td><td>{t("Supplies subject to the reverse charge provisions")}</td>{cell(0)}{cell(0)}</tr>
          <tr className="font-semibold"><td>11</td><td>{t("Totals")}</td>{cell(r.box11.amount)}{cell(r.box11.vat)}</tr>
        </tbody>
      </table>
      <h3 className="mb-2 mt-6 font-semibold">{t("Net VAT due")}</h3>
      <table className="table">
        <tbody>
          <tr><td>12</td><td>{t("Total value of due tax for the period")}</td>{cell(r.box12)}</tr>
          <tr><td>13</td><td>{t("Total value of recoverable tax for the period")}</td>{cell(r.box13)}</tr>
          <tr className="font-bold"><td>14</td><td>{t(r.box14 >= 0 ? "Payable tax for the period" : "Repayable tax for the period")}</td>{cell(Math.abs(r.box14))}</tr>
        </tbody>
      </table>
      {r.unassigned && <p className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{t("Some stores have no emirate set, so their sales are shown under Dubai. Set each store's emirate under Stores & tills.")}</p>}
      <p className="mt-4 text-xs text-slate-500">{t("From your till sales and the bills entered under Accounts. Tourist refunds, reverse charge supplies and imports aren't tracked in MatrixPOS: add them on EmaraTax. File it at tax.gov.ae, or give these figures to your accountant.")}</p>
    </>
  );
}
