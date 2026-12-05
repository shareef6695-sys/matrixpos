import type { HqFollowUp } from "@prisma/client";
import { ActionForm } from "@/components/FormMessage";
import { completeFollowUp, followUpAction, saveFollowUp } from "@/lib/server/actions/hq-crm";
import { dueState, FOLLOW_UP_KINDS, FOLLOW_UP_LABEL } from "@/lib/hq/crm";
import { addDays, fmtDate, londonDate } from "@/lib/dates";

export const DUE_CLASS = { overdue: "font-semibold text-red-700", today: "font-semibold text-amber-700", soon: "text-slate-700", later: "text-slate-500" } as const;

/** The date a follow-up is due, coloured by how close it is. */
export function DueDate({ at, today }: { at: Date; today: string }) {
  const s = dueState(londonDate(at), today);
  return <span className={DUE_CLASS[s]}>{s === "today" ? "Today" : s === "overdue" ? `Overdue, ${fmtDate(at)}` : fmtDate(at)}</span>;
}

/** Marks a follow-up done (with what happened and an optional next one), moves it, or deletes it. */
export function FollowUpDone({ f, today }: { f: HqFollowUp; today: string }) {
  return (
    <details className="mt-1">
      <summary className="cursor-pointer text-xs font-semibold text-violet-700">Done, move or delete</summary>
      <ActionForm action={completeFollowUp} className="mt-2 space-y-2" submit="Mark as done">
        <input type="hidden" name="id" value={f.id} />
        <textarea name="outcome" className="input min-h-12 text-sm" placeholder="What happened? e.g. Spoke to Ahmed, sending a revised quote" />
        <div className="grid gap-2 sm:grid-cols-2">
          <input name="nextOn" type="date" className="input text-sm" aria-label="Next follow-up on" title="Next follow-up on (optional)" />
          <input name="nextSubject" className="input text-sm" placeholder="Next step (optional)" />
        </div>
      </ActionForm>
      <div className="mt-2 flex flex-wrap gap-2">
        <form action={followUpAction} className="flex gap-1">
          <input type="hidden" name="id" value={f.id} /><input type="hidden" name="op" value="move" />
          <input name="dueOn" type="date" className="input py-1 text-xs" defaultValue={addDays(today, 1)} aria-label="Move to" required />
          <button className="btn-secondary px-2 py-1 text-xs">Move</button>
        </form>
        <form action={followUpAction}><input type="hidden" name="id" value={f.id} /><input type="hidden" name="op" value="delete" /><button className="px-2 py-1 text-xs text-red-600">Delete</button></form>
      </div>
    </details>
  );
}

/** Open follow-ups on a lead or a client, with a form to book the next one. */
export function FollowUps({ items, leadId, clientId, canEdit, staff, names, meId }: {
  items: HqFollowUp[]; leadId?: string; clientId?: string; canEdit: boolean; staff: { id: string; name: string }[]; names: Record<string, string>; meId: string;
}) {
  const today = londonDate();
  const open = items.filter((f) => !f.doneAt).sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime());
  return (
    <div className="card">
      <h2 className="mb-3 font-semibold">Next steps</h2>
      <ul className="mb-3 space-y-3 text-sm">
        {open.map((f) => (
          <li key={f.id} className="border-s-2 border-violet-200 ps-3">
            <div className="flex flex-wrap justify-between gap-2">
              <span><b>{FOLLOW_UP_LABEL[f.kind]}</b>: {f.subject}</span>
              <DueDate at={f.dueAt} today={today} />
            </div>
            {f.assignedToId && names[f.assignedToId] && <div className="text-xs text-slate-500">{f.assignedToId === meId ? "You" : names[f.assignedToId]}</div>}
            {canEdit && <FollowUpDone f={f} today={today} />}
          </li>
        ))}
        {!open.length && <li className="text-amber-700">No next step booked.</li>}
      </ul>
      {canEdit && (
        <ActionForm action={saveFollowUp} className="space-y-2 border-t border-slate-100 pt-3" submit="Book follow-up" reset>
          {leadId && <input type="hidden" name="leadId" value={leadId} />}
          {clientId && <input type="hidden" name="clientId" value={clientId} />}
          <input name="subject" className="input" placeholder="e.g. Call to go through the quote" required />
          <div className="grid gap-2 sm:grid-cols-3">
            <select name="kind" className="input" defaultValue="CALL" aria-label="Kind">{FOLLOW_UP_KINDS.map((k) => <option key={k} value={k}>{FOLLOW_UP_LABEL[k]}</option>)}</select>
            <input name="dueOn" type="date" className="input" defaultValue={addDays(today, 2)} aria-label="Due on" required />
            <select name="assignedToId" className="input" defaultValue={meId} aria-label="Who">{staff.map((s) => <option key={s.id} value={s.id}>{s.id === meId ? "Me" : s.name}</option>)}</select>
          </div>
        </ActionForm>
      )}
    </div>
  );
}
