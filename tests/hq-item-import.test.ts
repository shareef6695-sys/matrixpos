import { describe, expect, it } from "vitest";
import { checkItemSheet, columnFor, headerLabel, IMPORT_COLUMNS, itemToCells, type ExistingItem } from "../src/lib/hq/item-import";
import { readXlsx, writeXlsx, unzip, zip } from "../src/lib/xlsx";
import { parseCsv } from "../src/lib/csv";

const HEAD = IMPORT_COLUMNS.map(headerLabel);
const row = (v: Partial<Record<(typeof IMPORT_COLUMNS)[number]["key"], string>>) => IMPORT_COLUMNS.map((c) => v[c.key] ?? "");
const item = (o: Partial<ExistingItem> = {}): ExistingItem => ({
  id: "i1", name: "Dome camera", nameAr: null, sku: "CAM-1", kind: "PRODUCT", unit: "each", currency: "SAR", priceMinor: 45_000, costMinor: 30_000,
  trackStock: true, serialized: false, reorderLevel: null, description: null, active: true, onHand: 0, ...o,
});
const check = (rows: string[][], existing: ExistingItem[] = []) => checkItemSheet(rows, { currency: "SAR", existing });

describe("item import columns", () => {
  it("knows headers in English, Arabic, both, and common aliases", () => {
    expect(columnFor("Code / الرمز")).toBe("code");
    expect(columnFor("الاسم بالعربية")).toBe("nameAr");
    expect(columnFor("SKU")).toBe("code");
    expect(columnFor("Selling price")).toBe("price");
    expect(columnFor("opening_qty")).toBe("openingQty");
    expect(columnFor("Something else")).toBeNull();
  });
  it("needs a Name or Code column", () => {
    expect(check([["Price"], ["1"]]).error).toMatch(/Name or Code/);
  });
});

describe("checking rows", () => {
  it("adds a new stock item with opening stock at the cost", () => {
    const r = check([HEAD, row({ code: "cbl-6", name: "Cat6 cable", nameAr: "كابل", unit: "Box", price: "520", cost: "380.50", openingQty: "10", reorderLevel: "3" })]);
    expect(r.error).toBeUndefined();
    const x = r.rows[0];
    expect(x.action).toBe("create");
    expect(x.fields).toMatchObject({ sku: "CBL-6", name: "Cat6 cable", nameAr: "كابل", kind: "PRODUCT", unit: "box", priceMinor: 52_000, costMinor: 38_050, trackStock: true, reorderLevel: 3, active: true });
    expect(x.opening).toEqual({ qtyMilli: 10_000, unitCostMinor: 38_050, serials: [] });
  });
  it("defaults a service to no stock", () => {
    const x = check([HEAD, row({ name: "Installation", type: "خدمة", unit: "hour", price: "150" })]).rows[0];
    expect(x.fields).toMatchObject({ kind: "SERVICE", trackStock: false, serialized: false });
  });
  it("updates by code, leaving blank cells as they are, and lists the changes", () => {
    const x = check([HEAD, row({ code: "cam-1", price: "499.99" })], [item()]).rows[0];
    expect(x.action).toBe("update");
    expect(x.itemId).toBe("i1");
    expect(x.fields).toMatchObject({ name: "Dome camera", priceMinor: 49_999, costMinor: 30_000 });
    expect(x.changes).toEqual(["price"]);
  });
  it("says when nothing changes", () => {
    expect(check([HEAD, row({ code: "CAM-1", name: "Dome camera", price: "450" })], [item()]).rows[0].action).toBe("unchanged");
  });
  it("matches by name when there's no code", () => {
    expect(check([HEAD, row({ name: "dome camera", cost: "290" })], [item()]).rows[0]).toMatchObject({ action: "update", itemId: "i1" });
  });
  it("needs serial numbers for each unit of a serialised item's opening stock", () => {
    const bad = check([HEAD, row({ code: "C2", name: "Cam", serialized: "yes", openingQty: "2", cost: "10", openingSerials: "SN1" })]).rows[0];
    expect(bad.action).toBe("error");
    expect(bad.errors.join()).toMatch(/2 serial numbers/);
    const good = check([HEAD, row({ code: "C2", name: "Cam", serialized: "نعم", openingQty: "2", cost: "10", openingSerials: "SN1, SN2" })]).rows[0];
    expect(good.opening?.serials).toEqual(["SN1", "SN2"]);
  });
  it("reports bad values, duplicates and missing names row by row", () => {
    const r = check([
      ["Title row is not here"].slice(0, 0), // blank rows before the header are skipped
      HEAD,
      row({ code: "A1", name: "One", price: "abc" }),
      row({ code: "a1", name: "Two" }),
      row({ code: "NEW" }),
      row({ name: "Svc", type: "service", openingQty: "3", cost: "1" }),
      row({ name: "Stock", keepStock: "maybe" }),
      row({ name: "Has stock", code: "CAM-1", openingQty: "1", cost: "1" }),
    ], [item({ onHand: 4 })]);
    const errs = r.rows.map((x) => [x.line, x.action, x.errors.join(" | ")]);
    expect(errs[0]).toEqual([3, "error", "Sale price “abc” isn't an amount"]);
    expect(errs[1][2]).toMatch(/also on row 3/);
    expect(errs[2][2]).toMatch(/Enter a name/);
    expect(errs[3][2]).toMatch(/only for stock items/);
    expect(errs[4][2]).toMatch(/yes or no/);
    expect(errs[5][2]).toMatch(/already in stock/);
  });
  it("won't change how stock is kept while some is on hand", () => {
    expect(check([HEAD, row({ code: "CAM-1", serialized: "yes" })], [item({ onHand: 2 })]).rows[0].errors.join()).toMatch(/can't change/);
  });
  it("needs an opening cost", () => {
    expect(check([HEAD, row({ code: "X", name: "X", openingQty: "1" })]).rows[0].errors.join()).toMatch(/opening unit cost/);
    expect(check([HEAD, row({ code: "CAM-1", openingQty: "1" })], [item()]).rows[0].opening?.unitCostMinor).toBe(30_000);
  });
  it("round-trips an item through the template row", () => {
    const i = item({ nameAr: "كاميرا", reorderLevel: 2.5 });
    const r = check([HEAD, itemToCells(i)], [i]);
    expect(r.rows[0].action).toBe("unchanged");
  });
});

describe("xlsx and csv", () => {
  it("writes an Excel file and reads it back, Arabic and numbers included", () => {
    const file = writeXlsx([{ name: "Items", rows: [["Code", "Name", "Price"], ["A&1", "كاميرا <4MP>", 1.1], ["B", "", 2]] }, { name: "Help", rows: [["x"]] }]);
    expect(readXlsx(file)).toEqual([["Code", "Name", "Price"], ["A&1", "كاميرا <4MP>", "1.1"], ["B", "", "2"]]);
  });
  it("reads shared strings and gaps as Excel saves them", () => {
    const files = unzip(writeXlsx([{ name: "S", rows: [["a"]] }]));
    files.set("xl/sharedStrings.xml", Buffer.from('<sst><si><t>Code</t></si><si><r><t>Na</t></r><r><t xml:space="preserve">me</t></r></si></sst>'));
    files.set("xl/worksheets/sheet1.xml", Buffer.from('<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row><row r="3"><c r="B3"><v>0.30000000000000004</v></c><c r="C3" t="b"><v>1</v></c></row></sheetData></worksheet>'));
    const rebuilt = zip([...files].map(([name, data]) => ({ name, data })));
    expect(readXlsx(rebuilt)).toEqual([["Code", "", "Name"], [], ["", "0.3", "TRUE"]]);
  });
  it("reads CSV with quotes, a BOM and semicolons", () => {
    expect(parseCsv('﻿code;name\r\nA;"x; ""y"""\n')).toEqual([["code", "name"], ["A", 'x; "y"']]);
    expect(parseCsv("a,b\n1,2")).toEqual([["a", "b"], ["1", "2"]]);
  });
});
