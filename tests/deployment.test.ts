import { describe, expect, it } from "vitest";
import { deployment, hostedCountries, hostsCountry, otherRegion, remoteSignupUrl } from "../src/lib/deployment";
import { checkEnv } from "../src/lib/env";

const codes = (env: Record<string, string>) => hostedCountries(env).map((c) => c.code);

describe("regional sites", () => {
  it("keeps today's behaviour until the Riyadh site is set up", () => {
    expect(deployment({})).toBe("UK");
    expect(codes({})).toEqual(["GB", "SA", "AE"]);
    expect(otherRegion({})).toBeNull();
    expect(remoteSignupUrl("SA", {}, {})).toBeNull();
  });

  it("sends Gulf shops from the UK site to the Riyadh site once it exists", () => {
    const uk = { GCC_APP_URL: "https://gcc.example.com/" };
    expect(codes(uk)).toEqual(["GB"]);
    expect(hostsCountry("SA", uk)).toBe(false);
    expect(remoteSignupUrl("SA", { plan: "BUSINESS", lang: "ar" }, uk)).toBe("https://gcc.example.com/signup?plan=BUSINESS&lang=ar&country=SA");
    expect(remoteSignupUrl("GB", {}, uk)).toBeNull();
    expect(otherRegion(uk)?.countries.map((c) => c.code)).toEqual(["SA", "AE"]);
  });

  it("hosts only Gulf countries on the Riyadh site", () => {
    const gcc = { MATRIXPOS_REGION: "GCC", UK_APP_URL: "https://pos.example.co.uk" };
    expect(deployment(gcc)).toBe("GCC");
    expect(codes(gcc)).toEqual(["SA", "AE"]);
    expect(remoteSignupUrl("GB", {}, gcc)).toBe("https://pos.example.co.uk/signup?country=GB");
    // Never falls back to hosting UK shops, even before UK_APP_URL is set.
    expect(codes({ MATRIXPOS_REGION: "gcc" })).toEqual(["SA", "AE"]);
  });

  it("checks the regional settings", () => {
    expect(checkEnv({ MATRIXPOS_REGION: "EU" }).errors).toContain('MATRIXPOS_REGION must be "UK" or "GCC".');
    expect(checkEnv({ GCC_APP_URL: "gcc.example.com" }).errors.some((e) => e.startsWith("GCC_APP_URL"))).toBe(true);
    expect(checkEnv({ MATRIXPOS_REGION: "GCC", GCC_APP_URL: "https://x.example" }).errors.some((e) => e.startsWith("GCC_APP_URL"))).toBe(true);
    expect(checkEnv({ MATRIXPOS_REGION: "GCC" }).warnings.some((w) => w.startsWith("UK_APP_URL"))).toBe(true);
  });
});
