import { describe, expect, it } from "vitest";
import { hasArabic, visualRuns } from "@/lib/hq/bidi";

describe("Arabic in PDFs", () => {
  it("leaves English alone", () => {
    expect(hasArabic("Invoice MPI-2026")).toBe(false);
    expect(visualRuns("Invoice MPI-2026")).toEqual([{ text: "Invoice MPI-2026", arabic: false }]);
    expect(visualRuns("")).toEqual([]);
  });
  it("keeps an Arabic line in one run for the font to shape", () => {
    expect(visualRuns("فاتورة ضريبية مبسطة")).toEqual([{ text: "فاتورة ضريبية مبسطة", arabic: true }]);
  });
  it("orders runs right to left on an Arabic line, numbers staying left to right", () => {
    const r = visualRuns("المبلغ 100 ريال");
    expect(r.map((x) => x.text)).toEqual([" ريال", "100", "المبلغ "]);
    expect(r.map((x) => x.arabic)).toEqual([true, false, true]);
  });
  it("keeps an Arabic name inside an English line where it is", () => {
    expect(visualRuns("Client: شركة الأفق Ltd").map((x) => [x.text, x.arabic])).toEqual([["Client: ", false], ["شركة الأفق", true], [" Ltd", false]]);
  });
});
