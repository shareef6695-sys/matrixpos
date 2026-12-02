import { describe, expect, it } from "vitest";
import { readZatcaQr, zatcaQr, zatcaTime } from "../src/lib/zatca/qr";

describe("ZATCA Phase 1 QR", () => {
  it("matches the worked example in ZATCA's QR guidance", () => {
    expect(zatcaQr({ sellerName: "Salla", vatNumber: "1234567891", timestamp: "2021-07-12T14:25:09Z", total: "100.00", vat: "15.00" }))
      .toBe("AQVTYWxsYQIKMTIzNDU2Nzg5MQMUMjAyMS0wNy0xMlQxNDoyNTowOVoEBjEwMC4wMAUFMTUuMDA=");
  });

  it("encodes an Arabic seller name as UTF-8 and reads back", () => {
    const qr = zatcaQr({ sellerName: "سوق النور", vatNumber: "300000000000003", timestamp: new Date("2026-12-02T08:52:31.456Z"), total: "2.70", vat: "0.35" });
    expect(readZatcaQr(qr)).toEqual({ 1: "سوق النور", 2: "300000000000003", 3: "2026-12-02T08:52:31Z", 4: "2.70", 5: "0.35" });
  });

  it("writes UTC time stamps without milliseconds", () => {
    expect(zatcaTime("2026-12-02T08:52:31.456Z")).toBe("2026-12-02T08:52:31Z");
  });
});
