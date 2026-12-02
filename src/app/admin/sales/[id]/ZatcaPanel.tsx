import { resendZatca } from "@/lib/server/actions/zatca";
import { getT } from "@/lib/i18n/server";

const TONE: Record<string, string> = {
  REPORTED: "bg-emerald-50 text-emerald-800", CLEARED: "bg-emerald-50 text-emerald-800", WARNING: "bg-amber-50 text-amber-900",
  PENDING: "bg-slate-100 text-slate-700", FAILED: "bg-amber-50 text-amber-900", REJECTED: "bg-red-50 text-red-700",
};
const LABEL: Record<string, string> = {
  REPORTED: "Reported to ZATCA", CLEARED: "Cleared by ZATCA", WARNING: "Reported to ZATCA, with warnings",
  PENDING: "Waiting to be sent to ZATCA", FAILED: "Not sent to ZATCA yet, will retry", REJECTED: "Rejected by ZATCA. Fix the cause below, then refund and ring up the sale again.",
};

type Msg = { code: string; message: string };

/** Where a Saudi sale's e-invoice is with ZATCA, its XML, and a button to send it again. */
export async function ZatcaPanel({ saleId, z, when }: { saleId: string; z: { status: string; icv: number; attempts: number; messages: unknown }; when: string | null }) {
  const t = await getT();
  const m = (z.messages ?? {}) as { warnings?: Msg[]; errors?: Msg[]; error?: string };
  const notes = [...(m.errors ?? []), ...(m.warnings ?? [])];
  return (
    <div className={`mb-4 max-w-2xl rounded-lg p-3 text-sm ${TONE[z.status] ?? TONE.PENDING}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="font-semibold">{t(LABEL[z.status] ?? z.status)}</span>
          <span className="ms-2 text-xs opacity-80">{t("Invoice counter {n}", { n: z.icv })}{when && ` · ${when}`}</span>
        </div>
        <div className="flex gap-2">
          <a className="btn-secondary text-xs" href={`/api/admin/zatca/xml?sale=${saleId}`}>{t("Download XML")}</a>
          {["FAILED", "PENDING"].includes(z.status) && (
            <form action={resendZatca}><input type="hidden" name="saleId" value={saleId} /><button className="btn-secondary text-xs">{t("Send again")}</button></form>
          )}
        </div>
      </div>
      {m.error && <p className="mt-1 text-xs">{m.error}</p>}
      {notes.length > 0 && <ul className="mt-2 list-disc ps-5 text-xs">{notes.slice(0, 8).map((n, i) => <li key={i}><code>{n.code}</code> {n.message}</li>)}</ul>}
    </div>
  );
}
