import { FIELD_FITS, type AccountField } from "@/lib/hq/mapping";

export interface PickAccount { id: string; code: string; name: string; type: string; isBank: boolean }

/**
 * A ledger account picker for Account mapping overrides. Blank means "use the default", and says which account
 * that is, so every item, client or supplier shows exactly where it posts.
 */
export function AccountPick({ name, label, kind, accounts, value, defaultLabel, className }: {
  name: string; label: string; kind: AccountField; accounts: PickAccount[]; value?: string | null; defaultLabel: string; className?: string;
}) {
  const fits = accounts.filter((a) => FIELD_FITS[kind](a));
  return (
    <label className={`block ${className ?? ""}`}>
      <span className="label">{label}</span>
      <select name={name} className="input" defaultValue={value ?? ""}>
        <option value="">Default: {defaultLabel}</option>
        {fits.map((a) => <option key={a.id} value={a.id}>{a.code} {a.name}</option>)}
      </select>
    </label>
  );
}
