import Link from "next/link";
import { requireHq } from "@/lib/server/hq";
import { PageHeader } from "@/components/admin";
import { baseCurrency } from "@/lib/hq/base";
import { londonDate } from "@/lib/dates";
import { ItemImport } from "./ItemImport";

export const metadata = { title: "Bulk upload items" };

export default async function ImportItems() {
  const h = await requireHq("catalogue.edit");
  return (
    <div>
      <Link href="/platform/stock" className="text-sm text-slate-500">← Stock</Link>
      <PageHeader title="Bulk upload items" sub={`Add or update many items at once from Excel or CSV, with their opening stock. Prices in ${baseCurrency()}, before VAT.`} />
      <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
        <ItemImport date={londonDate()} canStock={h.can("stock.edit")} />
        <div className="card h-fit space-y-3 text-sm">
          <h2 className="font-semibold">How it works</h2>
          <ol className="list-decimal space-y-1 ps-5 text-slate-600">
            <li>Download the template, or your items as they are now to change them.</li>
            <li>Fill one item per row. Headers can be in English or Arabic.</li>
            <li>Upload it and check the preview. Nothing changes yet.</li>
            <li>Import. Rows with a problem are skipped: download them, fix and upload again.</li>
          </ol>
          <p className="text-slate-600">An item is matched by its <b>code</b>; a row without a code is matched by its exact name. Blank cells leave what&apos;s there.</p>
          <div className="flex flex-wrap gap-2">
            <a href="/api/hq/items/template" className="btn-primary">Download template</a>
            <a href="/api/hq/items/template?current=1" className="btn-secondary">Download current items</a>
          </div>
        </div>
      </div>
    </div>
  );
}
