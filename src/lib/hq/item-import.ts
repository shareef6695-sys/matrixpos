// Bulk upload of items and opening stock from a spreadsheet: the columns, and the checks on each row. Pure and unit
// tested; the server action reads the file, looks up the items already there and writes the result.
import { minorToInput, parseMoney } from "./money";
import { fmtQty, milli, parseSerials, serialProblem } from "./stock";

export type ItemKind = "SERVICE" | "SUBSCRIPTION" | "PRODUCT" | "THIRD_PARTY";

export const IMPORT_COLUMNS = [
  { key: "code", en: "Code", ar: "الرمز", help: "Your item code. An item with this code already is updated; a new code adds an item.", aliases: ["sku", "item code", "itemcode", "كود"] },
  { key: "name", en: "Name", ar: "الاسم", help: "Required for a new item.", aliases: ["item name", "item", "english name", "name en", "description en"] },
  { key: "nameAr", en: "Arabic name", ar: "الاسم بالعربية", help: "Optional.", aliases: ["name ar", "name arabic", "arabic", "الاسم العربي"] },
  { key: "type", en: "Type", ar: "النوع", help: "product, service, subscription or third-party. Blank: product.", aliases: ["kind", "item type"] },
  { key: "unit", en: "Unit", ar: "الوحدة", help: "each, box, metre, hour… Blank: each.", aliases: ["uom", "unit of measure"] },
  { key: "price", en: "Sale price", ar: "سعر البيع", help: "Before VAT. Blank: 0 (quoted each time).", aliases: ["price", "selling price", "sales price", "السعر"] },
  { key: "cost", en: "Cost", ar: "التكلفة", help: "What one costs you, before VAT. Optional.", aliases: ["cost price", "purchase price", "سعر الشراء"] },
  { key: "keepStock", en: "Keep stock", ar: "تتبع المخزون", help: "yes or no. Blank: yes for products, no for the rest.", aliases: ["stock item", "track stock", "stock"] },
  { key: "serialized", en: "Serial numbers", ar: "أرقام تسلسلية", help: "yes if each unit has a serial number. Blank: no.", aliases: ["serialized", "serialised", "has serials", "serial"] },
  { key: "reorderLevel", en: "Reorder level", ar: "حد إعادة الطلب", help: "Warn when free stock falls to this. Optional.", aliases: ["reorder", "reorder at", "min stock", "minimum stock"] },
  { key: "openingQty", en: "Opening quantity", ar: "الكمية الافتتاحية", help: "Stock on hand now. Only for an item with none in stock yet.", aliases: ["opening stock", "opening qty", "qty", "quantity", "on hand", "الكمية"] },
  { key: "openingCost", en: "Opening unit cost", ar: "تكلفة الوحدة الافتتاحية", help: "What one unit of the opening stock cost. Blank: the Cost column.", aliases: ["opening cost", "unit cost"] },
  { key: "openingSerials", en: "Opening serial numbers", ar: "الأرقام التسلسلية الافتتاحية", help: "One for each unit of opening stock, separated by commas.", aliases: ["serials", "serial nos", "serial list"] },
  { key: "description", en: "Description", ar: "الوصف", help: "Goes on quotes and invoices. Optional.", aliases: ["details", "notes"] },
  { key: "active", en: "For sale", ar: "متاح للبيع", help: "yes or no. Blank: yes for a new item.", aliases: ["active", "enabled"] },
] as const;

export type ColumnKey = (typeof IMPORT_COLUMNS)[number]["key"];
export const MAX_IMPORT_ROWS = 2000;

/** The header as it goes in the template: "Code / الرمز". */
export const headerLabel = (c: (typeof IMPORT_COLUMNS)[number]) => `${c.en} / ${c.ar}`;

const norm = (s: string) => s.normalize("NFKC").toLowerCase().replace(/[\s_\-.:()*]+/g, "");
const HEADER_LOOKUP = new Map<string, ColumnKey>();
for (const c of IMPORT_COLUMNS) for (const n of [c.key, c.en, c.ar, ...c.aliases]) HEADER_LOOKUP.set(norm(n), c.key);

/** Which column a header cell is, in English, Arabic or both ("Code / الرمز"). */
export function columnFor(header: string): ColumnKey | null {
  const whole = HEADER_LOOKUP.get(norm(header));
  if (whole) return whole;
  for (const part of header.split(/[/|]/)) {
    const k = HEADER_LOOKUP.get(norm(part));
    if (k) return k;
  }
  return null;
}

const KIND_WORDS: Record<string, ItemKind> = {
  product: "PRODUCT", products: "PRODUCT", goods: "PRODUCT", hardware: "PRODUCT", material: "PRODUCT", منتج: "PRODUCT", بضاعة: "PRODUCT",
  service: "SERVICE", services: "SERVICE", خدمة: "SERVICE",
  subscription: "SUBSCRIPTION", اشتراك: "SUBSCRIPTION",
  thirdparty: "THIRD_PARTY", thirdpartyapp: "THIRD_PARTY", resale: "THIRD_PARTY", طرفثالث: "THIRD_PARTY",
};
export const KIND_WORD: Record<ItemKind, string> = { PRODUCT: "product", SERVICE: "service", SUBSCRIPTION: "subscription", THIRD_PARTY: "third-party" };

const YES = new Set(["yes", "y", "true", "1", "نعم", "x", "✓"]);
const NO = new Set(["no", "n", "false", "0", "لا"]);
const yesNo = (s: string): boolean | null | undefined => {
  if (!s) return undefined;
  const v = norm(s);
  return YES.has(v) ? true : NO.has(v) ? false : null;
};

const qtyNumber = (s: string) => {
  const n = Number(s.replace(/,/g, ""));
  return Number.isFinite(n) && Math.abs(n * 1000 - Math.round(n * 1000)) < 1e-6 ? n : null;
};

/** An item already in the catalogue, as far as the import needs to know it. */
export interface ExistingItem {
  id: string; name: string; nameAr: string | null; sku: string | null; kind: ItemKind; unit: string; currency: string; priceMinor: number;
  costMinor: number | null; trackStock: boolean; serialized: boolean; reorderLevel: number | null; description: string | null; active: boolean;
  onHand: number; // quantity on hand
}

export interface ItemFields {
  name: string; nameAr: string | null; sku: string | null; kind: ItemKind; unit: string; priceMinor: number; costMinor: number | null;
  trackStock: boolean; serialized: boolean; reorderLevel: number | null; description: string | null; active: boolean;
}

export interface ImportRow {
  line: number; // the row number in the spreadsheet
  cells: Record<ColumnKey, string>;
  action: "create" | "update" | "unchanged" | "error";
  errors: string[];
  name: string;
  code: string | null;
  itemId?: string;
  fields?: ItemFields;
  changes?: string[]; // what an update changes, in words
  opening?: { qtyMilli: number; unitCostMinor: number; serials: string[] };
}

export interface ImportResult {
  rows: ImportRow[];
  columns: ColumnKey[]; // the columns the file has
  ignored: string[]; // headers that aren't ours
  error?: string; // the whole file can't be used
}

const CHANGE_LABEL: Record<keyof ItemFields, string> = {
  name: "name", nameAr: "Arabic name", sku: "code", kind: "type", unit: "unit", priceMinor: "price", costMinor: "cost", trackStock: "keep stock",
  serialized: "serial numbers", reorderLevel: "reorder level", description: "description", active: "for sale",
};

/**
 * Checks every row of the sheet against the items already there. Rows with a problem are reported and not
 * imported; the others are a new item, an update, or unchanged.
 */
export function checkItemSheet(table: string[][], ctx: { currency: string; existing: ExistingItem[] }): ImportResult {
  const headerAt = table.findIndex((r) => r.some((c) => String(c ?? "").trim()));
  if (headerAt < 0) return { rows: [], columns: [], ignored: [], error: "The file is empty" };
  const header = table[headerAt].map((c) => String(c ?? "").trim());
  const colOf: (ColumnKey | null)[] = header.map((h) => (h ? columnFor(h) : null));
  const columns = [...new Set(colOf.filter((c): c is ColumnKey => !!c))];
  const ignored = header.filter((h, i) => h && !colOf[i]);
  if (!columns.includes("name") && !columns.includes("code"))
    return { rows: [], columns, ignored, error: "The first row must be the column names, with at least Name or Code. Download the template to see them." };
  const twice = columns.find((c) => colOf.filter((x) => x === c).length > 1);
  if (twice) return { rows: [], columns, ignored, error: `The column ${IMPORT_COLUMNS.find((c) => c.key === twice)!.en} is in the file twice` };
  const body = table.slice(headerAt + 1);
  const filled = body.filter((r) => r.some((c) => String(c ?? "").trim())).length;
  if (filled > MAX_IMPORT_ROWS) return { rows: [], columns, ignored, error: `Up to ${MAX_IMPORT_ROWS.toLocaleString("en-GB")} items at a time. Split the file and upload each part.` };

  const byCode = new Map(ctx.existing.filter((i) => i.sku).map((i) => [i.sku!.toUpperCase(), i]));
  const byName = new Map<string, ExistingItem[]>();
  for (const i of ctx.existing) byName.set(i.name.trim().toLowerCase(), [...(byName.get(i.name.trim().toLowerCase()) ?? []), i]);
  const codesSeen = new Map<string, number>(), namesSeen = new Map<string, number>(), itemsSeen = new Map<string, number>();
  const serialsSeen = new Map<string, number>();

  const rows: ImportRow[] = [];
  body.forEach((raw, idx) => {
    if (!raw.some((c) => String(c ?? "").trim())) return;
    const cells = Object.fromEntries(IMPORT_COLUMNS.map((c) => [c.key, ""])) as Record<ColumnKey, string>;
    raw.forEach((v, i) => { const k = colOf[i]; if (k) cells[k] = String(v ?? "").trim(); });
    const line = headerAt + idx + 2;
    const errors: string[] = [];
    const err = (m: string) => errors.push(m);

    // Which item: by code, or by name when there's no code.
    const code = cells.code ? cells.code.toUpperCase() : null;
    if (code && code.length > 40) err("The code is over 40 characters");
    if (code && !/^[\p{L}\p{N}._/#+-]+$/u.test(code)) err("Use only letters, digits, dashes, dots or slashes in the code (no spaces)");
    let match: ExistingItem | undefined;
    if (code) match = byCode.get(code);
    else if (cells.name) {
      const same = byName.get(cells.name.toLowerCase()) ?? [];
      if (same.length > 1) err(`${same.length} items are called “${cells.name}”. Add the code of the one to update`);
      else match = same[0];
    }
    if (!match && !cells.name) err("Enter a name for a new item");
    if (cells.name.length > 160) err("The name is over 160 characters");
    if (cells.nameAr.length > 160) err("The Arabic name is over 160 characters");
    if (code) {
      if (codesSeen.has(code)) err(`Code ${code} is also on row ${codesSeen.get(code)}`);
      else codesSeen.set(code, line);
    } else if (cells.name && !match) {
      const k = cells.name.toLowerCase();
      if (namesSeen.has(k)) err(`“${cells.name}” is also on row ${namesSeen.get(k)}. Give each a code`);
      else namesSeen.set(k, line);
    }
    if (match) {
      if (itemsSeen.has(match.id)) err(`This item is also on row ${itemsSeen.get(match.id)}`);
      else itemsSeen.set(match.id, line);
    }

    const currency = match?.currency ?? ctx.currency;
    let kind: ItemKind = match?.kind ?? "PRODUCT";
    if (cells.type) {
      const k = KIND_WORDS[norm(cells.type)];
      if (k) kind = k;
      else err(`Type “${cells.type}” isn't one of product, service, subscription or third-party`);
    }
    const unit = cells.unit ? cells.unit.toLowerCase() : match?.unit ?? "each";
    if (unit.length > 20) err("The unit is over 20 characters");
    const money = (key: "price" | "cost" | "openingCost", label: string) => {
      if (!cells[key]) return undefined;
      const v = parseMoney(cells[key], currency);
      if (v === null || v < 0 || v > 1e11) { err(`${label} “${cells[key]}” isn't an amount`); return null; }
      return v;
    };
    const price = money("price", "Sale price");
    const cost = money("cost", "Cost");
    const openingCost = money("openingCost", "Opening unit cost");

    const flag = (key: "keepStock" | "serialized" | "active", label: string) => {
      const v = yesNo(cells[key]);
      if (v === null) err(`${label} must be yes or no`);
      return v ?? undefined;
    };
    const keepTyped = flag("keepStock", "Keep stock"), serialTyped = flag("serialized", "Serial numbers"), activeTyped = flag("active", "For sale");
    const trackStock = keepTyped ?? match?.trackStock ?? kind === "PRODUCT";
    const serialized = trackStock && (serialTyped ?? match?.serialized ?? false);
    if (serialTyped && !trackStock) err("Only a stock item can have serial numbers. Set Keep stock to yes");

    let reorderLevel = match?.trackStock ? match.reorderLevel : null;
    if (cells.reorderLevel) {
      const r = qtyNumber(cells.reorderLevel);
      if (r === null || r < 0 || r > 1_000_000) err("The reorder level must be a number, with up to 3 decimals");
      else if (!trackStock) err("Only a stock item has a reorder level. Set Keep stock to yes");
      else reorderLevel = r;
    }
    if (!trackStock) reorderLevel = null;

    if (match && match.onHand !== 0 && (match.trackStock !== trackStock || match.serialized !== serialized))
      err(`There are ${fmtQty(match.onHand)} on hand, so Keep stock and Serial numbers can't change. Bring the stock to 0 first (Stock → adjust)`);

    // Opening stock.
    let opening: ImportRow["opening"];
    const serialsText = cells.openingSerials;
    if (cells.openingQty) {
      const q = qtyNumber(cells.openingQty);
      if (q === null || q < 0 || q > 1_000_000) err("The opening quantity must be a number, with up to 3 decimals");
      else if (q > 0) {
        if (!trackStock) err("Opening stock is only for stock items. Set Keep stock to yes");
        else if (match && match.onHand !== 0) err(`${fmtQty(match.onHand)} already in stock. Change it with a stock count (Stock → adjust), or leave Opening quantity blank`);
        else {
          const unitCost = openingCost ?? cost ?? (cells.openingCost || cells.cost ? null : match?.costMinor ?? null);
          if (unitCost === null || unitCost === undefined) err("Enter the opening unit cost (or the Cost)");
          const s = parseSerials(serialsText);
          if ("error" in s) err(s.error);
          else {
            const p = serialProblem(cells.name || match?.name || "This item", serialized, milli(q), s.serials);
            if (p) err(p);
            for (const sn of s.serials) {
              const k = `${(code ?? cells.name).toUpperCase()}|${sn.toUpperCase()}`;
              if (serialsSeen.has(k)) err(`Serial number ${sn} is also on row ${serialsSeen.get(k)}`);
              else serialsSeen.set(k, line);
            }
            if (unitCost !== null && unitCost !== undefined) opening = { qtyMilli: milli(q), unitCostMinor: unitCost, serials: s.serials };
          }
        }
      }
    } else if (serialsText) err("Enter the opening quantity for these serial numbers");
    if (cells.description.length > 2000) err("The description is over 2,000 characters");

    const fields: ItemFields = {
      name: cells.name || match?.name || "",
      nameAr: cells.nameAr || match?.nameAr || null,
      sku: code ?? match?.sku ?? null,
      kind, unit,
      priceMinor: price ?? match?.priceMinor ?? 0,
      costMinor: cost !== undefined ? cost : match?.costMinor ?? null,
      trackStock, serialized, reorderLevel,
      description: cells.description || match?.description || null,
      active: activeTyped ?? match?.active ?? true,
    };
    const name = fields.name;
    if (errors.length) { rows.push({ line, cells, action: "error", errors, name, code, itemId: match?.id }); return; }
    if (!match) { rows.push({ line, cells, action: "create", errors, name, code, fields, opening }); return; }
    const changes = (Object.keys(CHANGE_LABEL) as (keyof ItemFields)[]).filter((k) => (fields[k] ?? null) !== (match[k as keyof ExistingItem] ?? null)).map((k) => CHANGE_LABEL[k]);
    rows.push({ line, cells, action: changes.length || opening ? "update" : "unchanged", errors, name, code, itemId: match.id, fields, changes, opening });
  });
  if (!rows.length) return { rows, columns, ignored, error: "There are no items under the column names" };
  return { rows, columns, ignored };
}

/** One item as a row of the template, to download, change and upload again. */
export function itemToCells(i: ExistingItem): string[] {
  const v: Record<ColumnKey, string> = {
    code: i.sku ?? "", name: i.name, nameAr: i.nameAr ?? "", type: KIND_WORD[i.kind], unit: i.unit, price: minorToInput(i.priceMinor, i.currency),
    cost: i.costMinor != null ? minorToInput(i.costMinor, i.currency) : "", keepStock: i.trackStock ? "yes" : "no", serialized: i.serialized ? "yes" : "no",
    reorderLevel: i.reorderLevel != null ? fmtQty(i.reorderLevel) : "", openingQty: "", openingCost: "", openingSerials: "", description: i.description ?? "",
    active: i.active ? "yes" : "no",
  };
  return IMPORT_COLUMNS.map((c) => v[c.key]);
}
