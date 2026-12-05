import { afterEach, describe, expect, it, vi } from "vitest";
import { hqName, LEGAL, printedRegistration, registrationLine, seller, sellerCountry, subscriptionVatBps } from "../src/lib/legal";

afterEach(() => vi.unstubAllEnvs());

describe("who sells MatrixPOS on each site", () => {
  it("is Matrix Infotech in the UK by default, with no VAT until registered", () => {
    expect(sellerCountry()).toBe("GB");
    expect(LEGAL.company).toBe("Matrix Infotech Ltd.");
    expect(LEGAL.registration).toBe("Registered in England and Wales, company no. 15056659");
    expect(hqName()).toBe("Matrix HQ");
    expect(subscriptionVatBps("GB")).toBe(0);
  });

  it("charges UK VAT only to UK businesses", () => {
    vi.stubEnv("CHARGE_VAT", "true");
    expect(subscriptionVatBps("GB")).toBe(2000);
    expect(subscriptionVatBps("SA")).toBe(0);
  });

  it("is the Saudi company on the GCC site, charging 15% VAT to Saudi businesses only", () => {
    vi.stubEnv("MATRIXPOS_REGION", "GCC");
    vi.stubEnv("INVOICE_COMPANY_NAME", "Horizon Business Solutions Est.");
    vi.stubEnv("HQ_NAME", "Horizon HQ");
    vi.stubEnv("CHARGE_VAT", "true");
    expect(sellerCountry()).toBe("SA");
    expect(seller().name).toBe("Horizon Business Solutions Est.");
    expect(hqName()).toBe("Horizon HQ");
    // No UK company number leaks onto the Saudi site.
    expect(LEGAL.companyNumber).toBe("");
    expect(registrationLine("1010123456", "SA")).toBe("Commercial registration (CR) no. 1010123456");
    // The CR number is left off printed documents; a UK company number stays on them.
    expect(printedRegistration("1010123456", "SA")).toBe("");
    expect(printedRegistration("15056659", "GB")).toBe("Registered in England and Wales, company no. 15056659");
    expect(subscriptionVatBps("SA")).toBe(1500);
    expect(subscriptionVatBps("AE")).toBe(0);
    expect(subscriptionVatBps("GB")).toBe(0);
  });
});
