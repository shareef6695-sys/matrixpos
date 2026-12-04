import { describe, it, expect } from "vitest";
import {
  gosiRates, gosiFor, eosbFull, eosbDue, serviceYears, payslip, saudiPayrollJournal, parseUkPayroll, ukPayrollJournal,
  expenseClaimJournal, validIban, wpsCsv, wpsProblems, workingDays, weekendFor, leaveThisYear, annualEntitlement, expiryAlerts, periodDates,
} from "@/lib/hq/hr";
import { isBalanced } from "@/lib/hq/books";

const SAR = (n: number) => Math.round(n * 100);

describe("GOSI", () => {
  it("keeps the old rates for Saudis registered before 3 July 2024", () => {
    expect(gosiRates({ saudi: true, registeredOn: "2020-01-01", period: "2026-12" })).toMatchObject({ employee: 9.75, employer: 11.75 });
  });
  it("steps the annuity up each July for those registered since", () => {
    const r = (period: string) => gosiRates({ saudi: true, registeredOn: "2024-08-01", period });
    expect(r("2025-06")).toMatchObject({ employee: 9.75, employer: 11.75 });
    expect(r("2025-07")).toMatchObject({ employee: 10.25, employer: 12.25 });
    expect(r("2026-06")).toMatchObject({ employee: 10.25 });
    expect(r("2026-12")).toMatchObject({ employee: 10.75, employer: 12.75 });
    expect(r("2028-07")).toMatchObject({ employee: 11.75, employer: 13.75 });
    expect(r("2031-01")).toMatchObject({ employee: 11.75, employer: 13.75 });
  });
  it("charges only the employer's 2% hazards for non-Saudis", () => {
    const g = gosiFor({ saudi: false, registeredOn: "2026-01-01", period: "2026-12", basicMinor: SAR(4000), housingMinor: SAR(1000) });
    expect(g).toMatchObject({ employee: 0, employer: SAR(100) });
  });
  it("caps the wage at SAR 45,000", () => {
    const g = gosiFor({ saudi: true, registeredOn: "2020-01-01", period: "2026-12", basicMinor: SAR(50000), housingMinor: SAR(12500) });
    expect(g.wage).toBe(SAR(45000));
    expect(g.employee).toBe(SAR(4387.5));
  });
});

describe("end of service", () => {
  it("is half a month a year for five years, then a month a year", () => {
    expect(eosbFull(3, SAR(10000))).toBe(SAR(15000));
    expect(eosbFull(8, SAR(10000))).toBe(SAR(55000));
  });
  it("gives resigners a share by length of service", () => {
    expect(eosbDue(1.9, SAR(10000), "RESIGNED")).toBe(0);
    expect(eosbDue(3, SAR(10000), "RESIGNED")).toBe(SAR(5000));
    expect(eosbDue(6, SAR(10000), "RESIGNED")).toBe(Math.round((SAR(35000) * 2) / 3));
    expect(eosbDue(12, SAR(10000), "RESIGNED")).toBe(SAR(95000));
    expect(eosbDue(3, SAR(10000), "TERMINATED")).toBe(SAR(15000));
  });
  it("counts service in days", () => {
    expect(serviceYears("2025-01-01", "2025-12-31")).toBeCloseTo(1, 5);
  });
});

describe("Saudi payslip", () => {
  const base = { saudi: true, period: "2026-12", startDate: "2023-01-01", registeredOn: "2023-01-01", basicMinor: SAR(8000), housingMinor: SAR(2000), transportMinor: SAR(800), otherAllowMinor: 0 };
  it("pays a full month with GOSI and the end-of-service top-up", () => {
    const p = payslip(base);
    expect(p.days).toBe(30);
    expect(p.grossMinor).toBe(SAR(10800));
    expect(p.gosiEmployeeMinor).toBe(SAR(975));
    expect(p.gosiEmployerMinor).toBe(SAR(1175));
    expect(p.netMinor).toBe(SAR(9825));
    // 4 years to 31 Dec 2026 (1461 days / 365) at half a month of 10,800
    expect(p.eosbAccrualMinor).toBe(Math.round(SAR(10800) * 0.5 * (1461 / 365)));
  });
  it("only tops up the provision by what isn't there yet", () => {
    const full = payslip(base).eosbAccrualMinor;
    expect(payslip({ ...base, eosbAccruedMinor: full - SAR(450) }).eosbAccrualMinor).toBe(SAR(450));
  });
  it("takes unpaid leave and recovered advances off", () => {
    const p = payslip({ ...base, unpaidDays: 3, otherDeductMinor: SAR(500), additionsMinor: SAR(250) });
    expect(p.absenceMinor).toBe(SAR(1080));
    expect(p.grossMinor).toBe(SAR(10800 + 250 - 1080));
    expect(p.netMinor).toBe(p.grossMinor - p.gosiEmployeeMinor - SAR(500));
    expect(p.gosiEmployeeMinor).toBe(Math.round(SAR(9000) * 0.0975)); // basic+housing 10,000 x 27/30
  });
  it("pays a joiner for the days worked", () => {
    const p = payslip({ ...base, startDate: "2026-12-17", registeredOn: "2026-12-17" });
    expect(p.days).toBe(15);
    expect(p.basicMinor).toBe(SAR(4000));
    expect(p.gosiEmployeeMinor).toBe(Math.round(SAR(5000) * 0.1075));
  });
  it("pays a leaver their end of service and releases the rest of the provision", () => {
    const p = payslip({ ...base, endDate: "2026-12-15", leaving: "RESIGNED", eosbAccruedMinor: SAR(20000) });
    expect(p.days).toBe(15);
    const years = serviceYears("2023-01-01", "2026-12-15");
    expect(p.eosbPaidMinor).toBe(Math.round(eosbFull(years, SAR(10800)) / 3));
    expect(p.eosbAccrualMinor).toBe(p.eosbPaidMinor - SAR(20000));
    expect(p.netMinor).toBe(p.grossMinor - p.gosiEmployeeMinor + p.eosbPaidMinor);
  });
  it("makes a balanced journal", () => {
    const slips = [payslip(base), payslip({ ...base, saudi: false, unpaidDays: 2, otherDeductMinor: SAR(300) }), payslip({ ...base, endDate: "2026-12-10", leaving: "TERMINATED", eosbAccruedMinor: SAR(30000) })];
    const j = saudiPayrollJournal(slips);
    expect(isBalanced(j)).toBe(true);
    const net = j.find((l) => "key" in l.account && l.account.key === "NET_PAY")!;
    expect(net.credit).toBe(slips.reduce((n, s) => n + s.netMinor, 0));
  });
});

describe("UK payroll import", () => {
  const csv = `Employee,NI Number,Gross Pay,PAYE,Employee NI,Employer NI,Employee Pension,Employer Pension,Student Loan,Net Pay
"Smith, Jane",AB123456C,"3,000.00",386.40,148.32,326.25,120.00,90.00,0,2345.28
Tom Jones,CD654321A,2000.00,186.40,68.32,176.25,80.00,60.00,45.00,1620.28
Total,,5000.00,,,,,,,`;
  it("reads the provider's columns and makes a balanced journal", () => {
    const r = parseUkPayroll(csv);
    expect("rows" in r).toBe(true);
    if (!("rows" in r)) return;
    expect(r.rows).toHaveLength(2);
    expect(r.rows[0]).toMatchObject({ name: "Smith, Jane", grossMinor: 300000, netMinor: 234528, erNiMinor: 32625 });
    const j = ukPayrollJournal(r.rows);
    expect(isBalanced(j)).toBe(true);
    expect(j.find((l) => "key" in l.account && l.account.key === "PAYROLL_TAX")!.credit).toBe(38640 + 14832 + 32625 + 18640 + 6832 + 17625 + 4500);
  });
  it("refuses a row that doesn't add up", () => {
    const r = parseUkPayroll("Name,Gross,Tax,Net\nA,1000,100,850");
    expect(r).toMatchObject({ error: expect.stringContaining("doesn't match") });
  });
  it("works out net when there's no net column", () => {
    const r = parseUkPayroll("Name,Gross,Tax\nA,1000,100");
    expect(r).toMatchObject({ rows: [{ netMinor: 90000 }] });
  });
});

describe("expense claims", () => {
  it("posts expenses and VAT against what's owed", () => {
    const j = expenseClaimJournal([{ accountId: "a", netMinor: 10000, taxMinor: 1500 }, { accountId: "b", netMinor: 2000, taxMinor: 0 }]);
    expect(isBalanced(j)).toBe(true);
    expect(j.at(-1)).toMatchObject({ account: { key: "EXPENSES_OWED" }, credit: 13500 });
  });
});

describe("WPS", () => {
  it("checks Saudi IBANs", () => {
    expect(validIban("SA03 8000 0000 6080 1016 7519")).toBe(true);
    expect(validIban("SA03 8000 0000 6080 1016 7518")).toBe(false);
    expect(validIban("GB82WEST12345698765432")).toBe(false);
  });
  it("writes one row per employee and flags missing details", () => {
    const slip = { name: "Ali", idNumber: "1012345678", iban: "SA0380000000608010167519", basicMinor: SAR(8000), housingMinor: SAR(2000), transportMinor: SAR(800), otherAllowMinor: 0, additionsMinor: 0, eosbPaidMinor: 0, absenceMinor: 0, gosiEmployeeMinor: SAR(975), otherDeductMinor: 0, netMinor: SAR(9825) };
    const f = wpsCsv({ establishment: { name: "Horizon" }, payDate: "2026-12-27", period: "2026-12", slips: [slip] });
    expect(f.split("\r\n")[1]).toBe("1012345678,Ali,SA0380000000608010167519,8000.00,2000.00,800.00,975.00,9825.00,2026-12-27,2026-12");
    expect(wpsProblems([{ ...slip, iban: "SA00", idNumber: "123" }])).toHaveLength(2);
  });
});

describe("leave and alerts", () => {
  it("counts working days with each country's weekend", () => {
    expect(workingDays("2026-12-03", "2026-12-09", weekendFor(true))).toBe(5); // Thu..Wed, without Fri and Sat
    expect(workingDays("2026-12-03", "2026-12-09", weekendFor(false))).toBe(5); // without Sat and Sun
  });
  it("gives 21 days, then 30 after five years in Saudi Arabia, 28 in the UK", () => {
    expect(annualEntitlement({ saudi: true, startDate: "2024-01-01", asOf: "2026-12-01" })).toBe(21);
    expect(annualEntitlement({ saudi: true, startDate: "2020-01-01", asOf: "2026-12-01" })).toBe(30);
    expect(annualEntitlement({ saudi: false, startDate: "2020-01-01", asOf: "2026-12-01" })).toBe(28);
    expect(leaveThisYear({ saudi: false, startDate: "2026-07-02", asOf: "2026-12-01" })).toBe(14);
  });
  it("lists Iqamas and passports expiring soon", () => {
    const a = expiryAlerts([{ id: "1", name: "A", idExpiry: "2027-01-10", passportExpiry: "2030-01-01" }, { id: "2", name: "B", idExpiry: "2026-11-30", passportExpiry: null }], "2026-12-04", true);
    expect(a.map((x) => [x.name, x.what, x.days])).toEqual([["B", "Iqama", -4], ["A", "Iqama", 37]]);
  });
  it("knows the month's dates", () => {
    expect(periodDates("2028-02")).toEqual({ start: "2028-02-01", end: "2028-02-29" });
  });
});
