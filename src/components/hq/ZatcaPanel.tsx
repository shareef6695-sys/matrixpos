import { hqDocProblems, hqZatcaOn, latestHqZatca, zatcaMessages, type HqZatcaKind } from "@/lib/server/hq-zatca";
import { retryHqZatca } from "@/lib/server/actions/hq-saudi";
import { isSaudiHq } from "@/lib/hq/base";
import { fmtDateTime } from "@/lib/dates";

const LABEL: Record<string, [string, string]> = {
  CLEARED: ["Cleared by ZATCA", "bg-emerald-50 text-emerald-900"], REPORTED: ["Reported to ZATCA", "bg-emerald-50 text-emerald-900"],
  WARNING: ["Accepted by ZATCA with warnings", "bg-amber-50 text-amber-900"], PENDING: ["Waiting to go to ZATCA", "bg-slate-50 text-slate-700"],
  FAILED: ["Couldn't reach ZATCA yet: it will be tried again", "bg-amber-50 text-amber-900"], REJECTED: ["Rejected by ZATCA", "bg-red-50 text-red-800"],
};

/** Horizon HQ: where a document stands with ZATCA, and what's missing before a draft can be cleared. */
export async function ZatcaPanel({ kind, id, draft, back, canEdit }: { kind: HqZatcaKind; id: string; draft: boolean; back: string; canEdit: boolean }) {
  if (!isSaudiHq() || !(await hqZatcaOn())) return null;
  const doc = await latestHqZatca(kind, id);
  if (!doc) {
    if (!draft) return null;
    const problems = await hqDocProblems(kind, id);
    return problems.length ? (
      <div className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900 print:hidden">
        <b>ZATCA e-invoicing is on.</b> Before this goes out: {problems.join("; ")}.
      </div>
    ) : null;
  }
  const [label, cls] = LABEL[doc.status] ?? [doc.status, "bg-slate-50"];
  const msgs = zatcaMessages(doc);
  return (
    <div className={`mb-4 rounded-lg p-3 text-sm print:hidden ${cls}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span><b>{label}</b> · {doc.profile === "STANDARD" ? "standard tax invoice" : "simplified tax invoice"} no. {doc.icv}{doc.sentAt ? ` · ${fmtDateTime(doc.sentAt)}` : ""}</span>
        {canEdit && ["PENDING", "FAILED"].includes(doc.status) && <form action={retryHqZatca}><input type="hidden" name="id" value={doc.id} /><input type="hidden" name="back" value={back} /><button className="text-violet-700">Send now</button></form>}
      </div>
      {msgs.length > 0 && <ul className="mt-1 list-disc ps-5 text-xs">{msgs.map((m) => <li key={m}>{m}</li>)}</ul>}
    </div>
  );
}
