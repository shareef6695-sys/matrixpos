"use server";
// Bulk upload of items and opening stock from an Excel or CSV file: a preview first, then the import.
import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/server/db";
import { requireHq, hqAudit } from "@/lib/server/hq";
import { HqLockedError } from "@/lib/server/hq-books";
import { StockError, nextStockNumber, postReceipt } from "@/lib/server/hq-stock";
import { ymd } from "@/lib/server/hq-doc-form";
import { londonDate, londonDayStart } from "@/lib/dates";
import { baseCurrency } from "@/lib/hq/base";
import { fromMilli } from "@/lib/hq/stock";
import { checkItemSheet, IMPORT_COLUMNS, type ColumnKey, type ExistingItem, type ImportRow } from "@/lib/hq/item-import";
import { readXlsx } from "@/lib/xlsx";
import { parseCsv } from "@/lib/csv";

const MAX_BYTES = 5 * 1024 * 1024;

export interface PreviewRow {
  line: number; action: ImportRow["action"]; name: string; code: string | null; errors: string[]; changes: string[];
  opening: number | null; cells: string[]; // in template column order, for the error report
}
export type ImportState = {
  error?: string; ok?: string; done?: boolean;
  rows?: PreviewRow[]; ignored?: string[]; counts?: { create: number; update: number; unchanged: number; error: number; opening: number };
} | undefined;

async function readTable(f: FormData): Promise<string[][] | { error: string }> {
  const file = f.get("file");
  if (!(file instanceof File) || !file.size) return { error: "Choose the Excel or CSV file" };
  if (file.size > MAX_BYTES) return { error: "The file is over 5 MB. Split it and upload each part." };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b;
  if (isZip) {
    try { return readXlsx(bytes); } catch { return { error: "The Excel file couldn't be read. Save it as .xlsx (Excel Workbook) or CSV UTF-8 and try again." }; }
  }
  if (/\.xls$/i.test(file.name) || (bytes[0] === 0xd0 && bytes[1] === 0xcf)) return { error: "That's an old Excel file (.xls). Save it as .xlsx (Excel Workbook) and upload that." };
  return parseCsv(new TextDecoder("utf-8").decode(bytes));
}

async function existingItems(): Promise<ExistingItem[]> {
  const items = await db.hqItem.findMany();
  return items.map((i) => ({
    id: i.id, name: i.name, nameAr: i.nameAr, sku: i.sku, kind: i.kind, unit: i.unit, currency: i.currency, priceMinor: i.priceMinor, costMinor: i.costMinor,
    trackStock: i.trackStock, serialized: i.serialized, reorderLevel: i.reorderLevel != null ? Number(i.reorderLevel) : null, description: i.description,
    active: i.active, onHand: Number(i.onHand),
  }));
}

async function check(f: FormData) {
  const table = await readTable(f);
  if ("error" in table) return table;
  const result = checkItemSheet(table, { currency: baseCurrency(), existing: await existingItems() });
  if (result.error) return { error: result.error };
  return result;
}

const toPreview = (rows: ImportRow[]): PreviewRow[] => rows.map((r) => ({
  line: r.line, action: r.action, name: r.name, code: r.code, errors: r.errors, changes: r.changes ?? [],
  opening: r.opening ? fromMilli(r.opening.qtyMilli) : null, cells: IMPORT_COLUMNS.map((c) => r.cells[c.key as ColumnKey]),
}));

const countOf = (rows: ImportRow[]) => ({
  create: rows.filter((r) => r.action === "create").length,
  update: rows.filter((r) => r.action === "update").length,
  unchanged: rows.filter((r) => r.action === "unchanged").length,
  error: rows.filter((r) => r.action === "error").length,
  opening: rows.filter((r) => r.opening && r.action !== "error").length,
});

async function allowed(rows: ImportRow[]) {
  const h = await requireHq("catalogue.edit");
  if (rows.some((r) => r.opening && r.action !== "error") && !h.can("stock.edit")) return { h, error: "You can add items, but not stock. Ask the owner, or leave Opening quantity blank." };
  return { h };
}

/** Reads the file and says what would happen to each row, without changing anything. */
export async function previewItemImport(_: ImportState, f: FormData): Promise<ImportState> {
  await requireHq("catalogue.edit");
  const r = await check(f);
  if ("error" in r) return { error: r.error };
  const { error } = await allowed(r.rows);
  return { error, rows: toPreview(r.rows), ignored: r.ignored, counts: countOf(r.rows) };
}

/** Reads the file again and adds or updates every row without a problem, with opening stock on one goods-received note. */
export async function runItemImport(_: ImportState, f: FormData): Promise<ImportState> {
  await requireHq("catalogue.edit");
  const r = await check(f);
  if ("error" in r) return { error: r.error };
  const { h, error } = await allowed(r.rows);
  if (error) return { error };
  const todo = r.rows.filter((x) => x.action === "create" || x.action === "update");
  const counts = countOf(r.rows);
  if (!todo.length) return { error: counts.error ? "Every row has a problem. Fix them and upload again." : "Nothing to change: every item is already as in the file.", rows: toPreview(r.rows), counts };
  const date = ymd(String(f.get("openingDate") ?? "")) ?? londonDayStart(londonDate());
  const currency = baseCurrency();
  const number = counts.opening ? await nextStockNumber("MPR", date) : null;
  let receiptId: string | null = null;
  try {
    await db.$transaction(async (tx) => {
      const opening: { itemId: string; position: number; quantity: number; unitCostMinor: number; serials: string[] }[] = [];
      for (const row of todo) {
        const fd = row.fields!;
        const item = row.itemId ? await tx.hqItem.update({ where: { id: row.itemId }, data: fd }) : await tx.hqItem.create({ data: { ...fd, currency } });
        if (row.opening) opening.push({ itemId: item.id, position: opening.length, quantity: fromMilli(row.opening.qtyMilli), unitCostMinor: row.opening.unitCostMinor, serials: row.opening.serials });
      }
      if (opening.length && number) {
        const total = opening.reduce((n, l) => n + Math.round(l.quantity * l.unitCostMinor), 0);
        const rec = await tx.hqReceipt.create({
          data: { number, kind: "OPENING", date, currency, perGbp: 1, totalMinor: total, notes: "Opening stock from bulk upload", createdById: h.userId, lines: { create: opening } },
        });
        await postReceipt(tx, rec.id, h.userId);
        receiptId = rec.id;
      }
    }, { timeout: 120_000, maxWait: 10_000 });
  } catch (e) {
    if (e instanceof HqLockedError || e instanceof StockError) return { error: e.message, rows: toPreview(r.rows), counts };
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return { error: "Someone added an item with one of these codes just now. Check the preview again.", rows: toPreview(r.rows), counts };
    throw e;
  }
  await hqAudit(h, "item.import", { created: counts.create, updated: counts.update, opening: counts.opening, receiptId, skipped: counts.error });
  revalidatePath("/platform/catalogue");
  revalidatePath("/platform/stock");
  const parts = [counts.create && `${counts.create} added`, counts.update && `${counts.update} updated`, counts.opening && `opening stock for ${counts.opening} on ${number}`].filter(Boolean);
  return {
    done: true,
    ok: `Done: ${parts.join(", ")}.${counts.error ? ` ${counts.error} row${counts.error === 1 ? "" : "s"} with problems ${counts.error === 1 ? "was" : "were"} skipped: download them, fix and upload again.` : ""}`,
    rows: toPreview(r.rows), counts,
  };
}
