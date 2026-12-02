import { requireAdmin } from "@/lib/server/auth";
import { orgFormat } from "@/lib/server/region";
import { db } from "@/lib/server/db";
import { salesReport } from "@/lib/server/reports";
import { PageHeader, Stat, StoreTabs } from "@/components/admin";

import { addDays } from "@/lib/dates";
import { PrintButton } from "../sales/[id]/PrintButton";
import { getLang, getT } from "@/lib/i18n/server";
import { vatLabel, vatLabelAr } from "@/lib/region";
import type { VatCode } from "@/lib/pos/vat";

export const metadata = { title: "Reports" };

const METHOD: Record<string, string> = { CASH: "Cash", CARD_MANUAL: "Card (keyed)", STRIPE_TERMINAL: "Stripe Terminal", SUMUP: "SumUp", DOJO: "Dojo", VOUCHER: "Voucher" };

function quarterStart(ymd: string) {
  const [y, m] = ymd.split("-").map(Number);
  return `${y}-${String(Math.floor((m - 1) / 3) * 3 + 1).padStart(2, "0")}-01`;
}

export default async function Reports({ searchParams }: { searchParams: Promise<{ from?: string; to?: string; store?: string }> }) {
  const t = await getT();
  const lang = await getLang();
  const s = await requireAdmin();
  const f = await orgFormat(s.orgId);
  const sp = await searchParams;
  const today = f.today();
  const from = sp.from || addDays(today, -29);
  const to = sp.to || today;
  const stores = await db.store.findMany({ where: { organizationId: s.orgId }, orderBy: { name: "asc" } });
  const [r, zs] = await Promise.all([
    salesReport(s.orgId, from, to, sp.store),
    db.shift.findMany({ where: { store: { organizationId: s.orgId }, ...(sp.store ? { storeId: sp.store } : {}), closedAt: f.range(from, to) }, include: { register: { include: { store: true } }, user: true }, orderBy: { closedAt: "desc" }, take: 50 }),
  ]);
  const maxDay = Math.max(1, ...r.byDay.map((d) => d.gross));
  const maxHour = Math.max(1, ...r.byHour);
  const presets: [string, string, string][] = [
    ["Today", today, today], ["Last 7 days", addDays(today, -6), today], ["Last 30 days", addDays(today, -29), today],
    ["This VAT quarter", quarterStart(today), today], ["This month", today.slice(0, 8) + "01", today],
  ];
  const q = (f: string, t: string) => `?from=${f}&to=${t}${sp.store ? `&store=${sp.store}` : ""}`;

  return (
    <div>
      <PageHeader title={t("Reports")} sub={t("{from} to {to}", { from, to })} actions={<><PrintButton /><a className="btn-secondary" href={`/api/admin/export?type=sales&from=${from}&to=${to}`}>{t("Export sales CSV")}</a></>} />
      <StoreTabs stores={stores} current={sp.store} base="/admin/reports" extra={`from=${from}&to=${to}`} />
      <div className="no-print mb-4 flex flex-wrap items-end gap-2">
        {presets.map(([l, f, to2]) => <a key={l} href={q(f, to2)} className="btn-secondary">{t(l)}</a>)}
        <form className="flex items-end gap-2">
          {sp.store && <input type="hidden" name="store" value={sp.store} />}
          <input type="date" name="from" defaultValue={from} className="input" /><input type="date" name="to" defaultValue={to} className="input" /><button className="btn-primary">{t("Run")}</button>
        </form>
      </div>

      <div className="print-area space-y-6">
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
          <Stat label={t("Gross sales")} value={f.money(r.gross)} sub={t("{n} transactions", { n: r.count })} />
          <Stat label={t("Refunds")} value={f.money(r.refunds)} />
          <Stat label={t("Net takings")} value={f.money(r.net)} />
          <Stat label={t("Average basket")} value={f.money(r.avgBasket)} />
          <Stat label={t("Promotions given")} value={f.money(r.discounts)} />
        </div>

        <div className="card">
          <h2 className="mb-3 font-semibold">{t("VAT summary")} <span className="text-sm font-normal text-slate-500">{t("(for your VAT return, box 1 is output VAT)")}</span></h2>
          <table className="table">
            <thead><tr><th>{t("Rate")}</th><th className="text-end">{t("Sales inc. VAT")}</th><th className="text-end">{t("Net")}</th><th className="text-end">{t("VAT")}</th></tr></thead>
            <tbody>
              {r.vatBands.map((v) => <tr key={v.code}><td>{lang === "ar" ? vatLabelAr(v.code as VatCode, { [v.code]: v.rate } as Record<VatCode, number>) : vatLabel(v.code as VatCode, { [v.code]: v.rate } as Record<VatCode, number>)}</td><td className="text-end">{f.money(v.gross)}</td><td className="text-end">{f.money(v.net)}</td><td className="text-end">{f.money(v.vat)}</td></tr>)}
              <tr className="font-bold"><td>{t("Total")}</td><td className="text-end">{f.money(r.vatBands.reduce((a, v) => a + v.gross, 0))}</td><td className="text-end">{f.money(r.vatBands.reduce((a, v) => a + v.net, 0))}</td><td className="text-end">{f.money(r.vat)}</td></tr>
            </tbody>
          </table>
          <p className="mt-2 text-xs text-slate-500">{t("If you use a VAT retail scheme or the Flat Rate Scheme, your accountant may calculate the return differently.")}</p>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <div className="card">
            <h2 className="mb-3 font-semibold">{t("Takings by day")}</h2>
            <div className="flex h-40 items-end gap-[2px]">{r.byDay.map((d) => <div key={d.day} title={`${d.day}: ${f.money(d.gross)}`} className="flex-1 rounded-t bg-brand-600" style={{ height: `${(d.gross / maxDay) * 100}%`, minHeight: 1 }} />)}</div>
            <div className="mt-1 flex justify-between text-xs text-slate-400"><span>{from}</span><span>{to}</span></div>
          </div>
          <div className="card">
            <h2 className="mb-3 font-semibold">{t("Busiest hours")}</h2>
            <div className="flex h-40 items-end gap-[2px]">{r.byHour.map((v, h) => <div key={h} title={`${h}:00 ${f.money(v)}`} className="flex-1 rounded-t bg-sky-500" style={{ height: `${(v / maxHour) * 100}%`, minHeight: 1 }} />)}</div>
            <div className="mt-1 flex justify-between text-xs text-slate-400"><span>00:00</span><span>12:00</span><span>23:00</span></div>
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-3">
          <div className="card">
            <h2 className="mb-3 font-semibold">{t("Payment methods")}</h2>
            <table className="table"><tbody>{Object.entries(r.byMethod).map(([m, v]) => <tr key={m}><td>{METHOD[m] ?? m}</td><td className="text-end font-semibold">{f.money(v)}</td></tr>)}</tbody></table>
          </div>
          <div className="card">
            <h2 className="mb-3 font-semibold">{t("By store")}</h2>
            <table className="table"><tbody>{Object.entries(r.byStore).map(([m, v]) => <tr key={m}><td>{m}</td><td className="text-end font-semibold">{f.money(v)}</td></tr>)}</tbody></table>
          </div>
          <div className="card">
            <h2 className="mb-3 font-semibold">{t("Best sellers")}</h2>
            <table className="table"><tbody>{r.topProducts.map((p) => <tr key={p.name}><td className="truncate">{p.name}</td><td className="text-end text-slate-500">{p.weighed ? `${(p.qty / 1000).toFixed(1)}kg` : p.qty}</td><td className="text-end font-semibold">{f.money(p.revenue)}</td></tr>)}</tbody></table>
          </div>
        </div>

        <div className="card overflow-x-auto">
          <h2 className="mb-3 font-semibold">{t("Till closes (Z reports)")}</h2>
          <table className="table">
            <thead><tr><th>Z#</th><th>{t("Closed")}</th><th>{t("Till")}</th><th>{t("By")}</th><th className="text-end">{t("Expected cash")}</th><th className="text-end">{t("Counted")}</th><th className="text-end">{t("Over / short")}</th></tr></thead>
            <tbody>{zs.map((z) => {
              const diff = (z.countedCashPence ?? 0) - (z.expectedCashPence ?? 0);
              return <tr key={z.id}><td>{z.zNumber}</td><td>{z.closedAt && f.dateTime(z.closedAt)}</td><td>{z.register.store.name} · {z.register.name}</td><td>{z.user.name}</td><td className="text-end">{f.money(z.expectedCashPence ?? 0)}</td><td className="text-end">{f.money(z.countedCashPence ?? 0)}</td><td className={`text-end font-semibold ${diff < 0 ? "text-red-600" : diff > 0 ? "text-amber-600" : "text-emerald-700"}`}>{f.money(diff)}</td></tr>;
            })}</tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
