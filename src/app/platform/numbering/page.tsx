import { requireHq } from "@/lib/server/hq";
import { db } from "@/lib/server/db";
import { allSeries } from "@/lib/server/hq-numbers";
import { hqTz } from "@/lib/hq/base";
import { DOC_KINDS, DOC_LABEL, isGapFree, periodKey, yearMonth } from "@/lib/hq/numbering";
import { PageHeader } from "@/components/admin";
import { NumberRangeForm } from "@/components/hq/NumberRangeForm";
import { saveNumberSeries } from "@/lib/server/actions/hq-numbers";

export const metadata = { title: "Number ranges" };

export default async function NumberRanges() {
  const h = await requireHq("accounts.view");
  const series = await allSeries();
  const ym = yearMonth(new Date(), hqTz());
  const counters = await db.hqNumberCounter.findMany();
  const counterOf = (kind: string, period: string) => counters.find((c) => c.kind === kind && c.period === period);
  const edit = h.can("accounts.edit");
  return (
    <div>
      <PageHeader title="Number ranges" sub="How each kind of document is numbered. Changes apply to new documents; ones already made keep their numbers." />
      <div className="card mb-6 max-w-3xl space-y-2 text-sm text-slate-600">
        <p>Invoices and credit notes run in order with no gaps, as ZATCA and HMRC expect. A draft invoice gets its number only when it&apos;s sent or marked as sent, and from then on it can be voided but not deleted.</p>
        <p>The next number can never go below one already used. For invoices and credit notes you can set where the numbers start, but only before the first one of the period is issued.</p>
        <p>MatrixPOS subscription invoices share the invoice range. Payslips are numbered when the pay run is put in the books.</p>
      </div>
      <div className="space-y-4">
        {DOC_KINDS.map((k) => (
          <NumberRangeForm key={k} kind={k} label={DOC_LABEL[k]} series={series[k]} next={counterOf(k, periodKey(series[k], ym))?.next ?? 1} issued={counterOf(k, periodKey(series[k], ym))?.issued ?? 0} ym={ym}
            gapFree={isGapFree(k)} edit={edit} action={saveNumberSeries} />
        ))}
      </div>
      {!edit && <p className="mt-4 text-sm text-slate-500">Ask someone with Accounts access to change these.</p>}
    </div>
  );
}
