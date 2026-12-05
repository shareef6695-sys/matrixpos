"use client";

/**
 * The VAT rate on a line, chosen from this HQ's rates (Saudi: 15% or 0%; UK: 20%, 5% or 0%). A rate saved on an
 * older document that isn't in the list stays selectable, so editing it doesn't change it by accident.
 */
export function VatSelect({ value, rates, onChange }: { value: string; rates: number[]; onChange: (v: string) => void }) {
  const current = Number(value) || 0;
  const list = rates.includes(current) ? rates : [...rates, current];
  return (
    <select className="input text-end" value={String(current)} onChange={(e) => onChange(e.target.value)} aria-label="VAT percent">
      {list.map((r) => <option key={r} value={String(r)}>{r}%</option>)}
    </select>
  );
}
