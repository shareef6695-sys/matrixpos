import { describe, expect, it } from "vitest";
import { parseMt940, parseStatement, parseStatementDate, parseStatementRows, statementAmount, normalizeDigits } from "@/lib/hq/bank-csv";
import { reconcile, refIn, ruleFor, suggestDoc, uniqueEntry, type BankRule } from "@/lib/hq/bank-match";

describe("Saudi bank exports", () => {
  it("reads an Arabic Al Rajhi style export with debit and credit columns and Arabic digits", () => {
    const csv = [
      "كشف حساب",
      "التاريخ,البيان,مدين,دائن,الرصيد",
      "٠١/١٢/٢٠٢٦,حوالة واردة شركة النور INV-2026-00012,,١٢٬٥٠٠٫٠٠,٤٥٬٠٠٠٫٠٠",
      "02/12/2026,STC فاتورة,230.00,,44770.00",
    ].join("\n");
    const r = parseStatement(csv, "SAR");
    if ("error" in r) throw new Error(r.error);
    expect(r.lines).toEqual([
      { date: "2026-12-01", description: "حوالة واردة شركة النور INV-2026-00012", amountMinor: 1250000, balanceMinor: 4500000 },
      { date: "2026-12-02", description: "STC فاتورة", amountMinor: -23000, balanceMinor: 4477000 },
    ]);
    expect(r.closing).toEqual({ date: "2026-12-02", balanceMinor: 4477000 });
  });

  it("reads an SNB style English export with semicolons, Excel dates and SAR suffixes", () => {
    const r = parseStatementRows([["Posting Date", "Narrative", "Reference", "Withdrawals", "Deposits", "Balance"], ["46357", "SADAD MOI", "FT123", "SAR 1,000.00", "", "9,000.00"]], "SAR");
    if ("error" in r) throw new Error(r.error);
    expect(r.lines[0]).toEqual({ date: "2026-12-01", description: "SADAD MOI · FT123", amountMinor: -100000, reference: "FT123", balanceMinor: 900000 });
    const semi = parseStatement("Date;Description;Amount\n01.12.2026;Fees;-15,00\n02.12.2026;Rent;-1.234,50\n", "SAR");
    if ("error" in semi) throw new Error(semi.error);
    expect(semi.lines.map((l) => l.amountMinor)).toEqual([-1500, -123450]);
  });

  it("reads awkward amounts", () => {
    expect(statementAmount("12.50-", "SAR")).toBe(-1250);
    expect(statementAmount("1٬234٫50 ر.س", "SAR")).toBe(123450);
    expect(statementAmount("(5.00)", "GBP")).toBe(-500);
    expect(statementAmount("", "GBP")).toBe(0);
    expect(statementAmount("1,234", "GBP")).toBe(123400);
    expect(normalizeDigits("٢٠٢٦")).toBe("2026");
  });

  it("reads dates in other orders", () => {
    expect(parseStatementDate("12/01/2026", "MDY")).toBe("2026-12-01");
    expect(parseStatementDate("20261201")).toBe("2026-12-01");
    expect(parseStatementDate("Dec 1, 2026")).toBe("2026-12-01");
    expect(parseStatementDate("2026/12/01 10:15:00")).toBe("2026-12-01");
  });

  it("uses the columns the person picks when the file isn't recognised, and lists the headers when it can't", () => {
    const rows = [["Value", "Text", "Sum"], ["01/12/2026", "Bank charge", "-15.00"]];
    const fail = parseStatementRows(rows, "SAR");
    expect(fail).toMatchObject({ headers: ["Value", "Text", "Sum"] });
    const ok = parseStatementRows(rows, "SAR", { date: "Value", description: "2", amount: "Sum" });
    if ("error" in ok) throw new Error(ok.error);
    expect(ok.lines).toEqual([{ date: "2026-12-01", description: "Bank charge", amountMinor: -1500 }]);
  });
});

describe("MT940", () => {
  const mt = [
    ":20:STMT2026120",
    ":25:SA0380000000608010167519",
    ":28C:00123/001",
    ":60F:C261130SAR10000,00",
    ":61:2612011201C12500,00NTRFINV-2026-00012//FT26335A",
    ":86:/NAME/AL NOOR TRADING/REMI/INV-2026-00012",
    ":61:261202D230,NCHGNONREF",
    ":86:STC BILL",
    "PAYMENT",
    ":61:261203RC50,00NTRFNONREF//X1",
    ":62F:C261203SAR22220,00",
    "-",
  ].join("\n");
  it("reads lines, references, descriptions and the closing balance", () => {
    const r = parseMt940(mt, "SAR");
    if ("error" in r) throw new Error(r.error);
    expect(r.account).toBe("SA0380000000608010167519");
    expect(r.lines).toEqual([
      { date: "2026-12-01", description: "AL NOOR TRADING INV-2026-00012", amountMinor: 1250000, reference: "INV-2026-00012" },
      { date: "2026-12-02", description: "STC BILLPAYMENT", amountMinor: -23000 },
      { date: "2026-12-03", description: "X1", amountMinor: -5000, reference: "X1" },
    ]);
    expect(r.closing).toEqual({ date: "2026-12-03", balanceMinor: 2222000 });
  });
  it("says so when there are no transactions", () => expect("error" in parseMt940(":20:X\n:62F:C261203SAR1,00", "SAR")).toBe(true));
});

describe("matching", () => {
  it("finds document numbers whatever the spacing", () => {
    expect(refIn("TRF AL NOOR inv 2026 00012", "INV-2026-00012")).toBe(true);
    expect(refIn("anything", "12")).toBe(false);
  });

  it("picks the most specific rule for the direction and account", () => {
    const rules: BankRule[] = [
      { id: "a", contains: "STC", direction: "OUT", bankAccountId: null, active: true },
      { id: "b", contains: "STC PAY", direction: "ANY", bankAccountId: null, active: true },
      { id: "c", contains: "stc", direction: "IN", bankAccountId: null, active: true },
      { id: "d", contains: "STC", direction: "OUT", bankAccountId: "other", active: true },
    ];
    expect(ruleFor(rules, { accountId: "bank", description: "STC bill 05", amountMinor: -100 })?.id).toBe("a");
    expect(ruleFor(rules, { accountId: "bank", description: "STC Pay top-up", amountMinor: -100 })?.id).toBe("b");
    expect(ruleFor(rules, { accountId: "bank", description: "refund stc", amountMinor: 100 })?.id).toBe("c");
    expect(ruleFor(rules, { accountId: "bank", description: "Mobily", amountMinor: -100 })).toBeNull();
  });

  it("matches an entry only when it's clearly the one", () => {
    const entries = [{ id: "1", date: "2026-12-01", amountMinor: -500 }, { id: "2", date: "2026-12-03", amountMinor: -500 }, { id: "3", date: "2026-12-01", amountMinor: 900 }];
    expect(uniqueEntry({ date: "2026-12-01", amountMinor: 900 }, entries, new Set())).toBe("3");
    expect(uniqueEntry({ date: "2026-12-01", amountMinor: -500 }, entries, new Set())).toBe("1"); // same day wins
    expect(uniqueEntry({ date: "2026-12-02", amountMinor: -500 }, entries, new Set())).toBeNull(); // two equally close
    expect(uniqueEntry({ date: "2026-12-02", amountMinor: -500 }, entries, new Set(["1"]))).toBe("2");
    expect(uniqueEntry({ date: "2026-12-20", amountMinor: 900 }, entries, new Set())).toBeNull();
  });

  it("suggests the invoice a payment is for", () => {
    const docs = [
      { id: "i1", refs: ["INV-2026-00012"], name: "Al Noor Trading", leftMinor: 1250000, currency: "SAR" },
      { id: "i2", refs: ["INV-2026-00013"], name: "Gulf MEP", leftMinor: 50000, currency: "SAR" },
      { id: "i3", refs: ["INV-2026-00014"], name: "Gulf MEP", leftMinor: 70000, currency: "SAR" },
    ];
    expect(suggestDoc({ description: "TRF INV-2026-00012", amountMinor: 1250000 }, docs, "SAR")).toEqual({ id: "i1", confident: true });
    expect(suggestDoc({ description: "TRF INV-2026-00012", amountMinor: 1000000 }, docs, "SAR")).toEqual({ id: "i1", confident: false });
    expect(suggestDoc({ description: "GULF MEP CO transfer", amountMinor: 70000 }, docs, "SAR")).toEqual({ id: "i3", confident: true });
    expect(suggestDoc({ description: "cash deposit", amountMinor: 50000 }, docs, "SAR")).toEqual({ id: "i2", confident: false });
    expect(suggestDoc({ description: "cash deposit", amountMinor: 1 }, docs, "SAR")).toBeNull();
  });

  it("reconciles the statement with the books", () => {
    // Statement 10,000; a 200 fee on the statement isn't in the books; a 500 cheque in the books hasn't cleared.
    expect(reconcile({ statementMinor: 10_000, notInBooksMinor: -200, notOnStatementMinor: -500, booksMinor: 9_700 })).toEqual({ expected: 9_700, difference: 0 });
    expect(reconcile({ statementMinor: 10_000, notInBooksMinor: 0, notOnStatementMinor: 0, booksMinor: 9_990 }).difference).toBe(-10);
  });
});
