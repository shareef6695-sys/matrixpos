import type { HqMarketProject } from "@prisma/client";
import { LIVE_STAGES, MARKET_PRODUCTS, MARKET_REGIONS, MARKET_SECTORS, MARKET_STAGES, MARKET_STAGE_LABEL, MARKET_STATUS, MARKET_STATUSES } from "@/lib/hq/market";
import { londonDate } from "@/lib/dates";

/** The fields of a project in the tracker, for adding one or editing it. */
export function MarketFields({ p, staff }: { p?: HqMarketProject; staff: { id: string; name: string }[] }) {
  const products = [...MARKET_PRODUCTS, ...(p?.products ?? []).filter((x) => !MARKET_PRODUCTS.includes(x))];
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {p && <input type="hidden" name="id" value={p.id} />}
      <div className="sm:col-span-2"><label className="label">Project</label><input name="name" className="input" defaultValue={p?.name} placeholder="e.g. King Salman Park, Royal Arts Complex" required /></div>
      <div><label className="label">City</label><input name="city" className="input" defaultValue={p?.city ?? ""} /></div>
      <div><label className="label">Region</label><input name="region" className="input" list="market-regions" defaultValue={p?.region ?? ""} />
        <datalist id="market-regions">{MARKET_REGIONS.map((r) => <option key={r} value={r} />)}</datalist></div>
      <div><label className="label">Sector</label><input name="sector" className="input" list="market-sectors" defaultValue={p?.sector ?? ""} />
        <datalist id="market-sectors">{MARKET_SECTORS.map((s) => <option key={s} value={s} />)}</datalist></div>
      <div><label className="label">Stage</label><select name="stage" className="input" defaultValue={p?.stage ?? "CONSTRUCTION"}>{MARKET_STAGES.map((s) => <option key={s} value={s}>{MARKET_STAGE_LABEL[s]}{(LIVE_STAGES as readonly string[]).includes(s) ? "" : " (not live)"}</option>)}</select></div>
      <div><label className="label">Owner or developer</label><input name="owner" className="input" defaultValue={p?.owner ?? ""} /></div>
      <div><label className="label">Consultant</label><input name="consultant" className="input" defaultValue={p?.consultant ?? ""} /></div>
      <div><label className="label">Main contractor</label><input name="mainContractor" className="input" defaultValue={p?.mainContractor ?? ""} /></div>
      <div><label className="label">MEP contractor</label><input name="mepContractor" className="input" defaultValue={p?.mepContractor ?? ""} /></div>
      <div><label className="label">Value as published</label><input name="valueText" className="input" defaultValue={p?.valueText ?? ""} placeholder="e.g. SR2.7bn or $94m" /></div>
      <div><label className="label">Key date</label><input name="keyDate" className="input" defaultValue={p?.keyDate ?? ""} placeholder="e.g. Bids due 6 Jan 2027" /></div>
      <div className="sm:col-span-2"><label className="label">Source (web link)</label><input name="sourceUrl" type="url" className="input" defaultValue={p?.sourceUrl ?? ""} placeholder="https://" /></div>
      <fieldset className="sm:col-span-2"><legend className="label">What it may buy from us</legend>
        <div className="flex flex-wrap gap-3 text-sm">{products.map((x) => <label key={x} className="flex items-center gap-1"><input type="checkbox" name="products" value={x} defaultChecked={p?.products.includes(x)} />{x}</label>)}</div>
      </fieldset>
      <div><label className="label">Our status</label><select name="status" className="input" defaultValue={p?.status ?? "NOT_STARTED"}>{MARKET_STATUSES.map((s) => <option key={s} value={s}>{MARKET_STATUS[s].label}</option>)}</select></div>
      <div><label className="label">Looked after by</label><select name="assignedToId" className="input" defaultValue={p?.assignedToId ?? ""}><option value="">Nobody yet</option>{staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
      <div><label className="label">Next action</label><input name="nextAction" className="input" defaultValue={p?.nextAction ?? ""} placeholder="e.g. Call the MEP buyer for the vendor form" /></div>
      <div><label className="label">Next action on</label><input name="nextActionAt" type="date" className="input" defaultValue={p?.nextActionAt ? londonDate(p.nextActionAt) : ""} /></div>
      <div className="sm:col-span-2"><label className="label">Scope and notes</label><textarea name="scope" className="input min-h-20" defaultValue={p?.scope ?? ""} /></div>
    </div>
  );
}
