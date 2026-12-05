"use client";
import { usePathname, useRouter } from "next/navigation";

export interface PlaceOption { id: string; name: string }

/**
 * Which warehouse, branch or van stock comes from or goes to. Hidden when there's only one place.
 * With `reload`, choosing a place reloads the page with ?w=<id> so it can show what's there.
 */
export function PlaceSelect({ places, value, label = "Warehouse", reload = false, name = "warehouseId" }: { places: PlaceOption[]; value?: string; label?: string; reload?: boolean; name?: string }) {
  const router = useRouter();
  const path = usePathname();
  if (places.length < 2) return places[0] ? <input type="hidden" name={name} value={places[0].id} /> : null;
  return (
    <div>
      <label className="label" htmlFor={`place-${name}`}>{label}</label>
      <select id={`place-${name}`} name={name} className="input" defaultValue={value ?? places[0].id}
        onChange={reload ? (e) => router.replace(`${path}?w=${e.target.value}`, { scroll: false }) : undefined}>
        {places.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
    </div>
  );
}
