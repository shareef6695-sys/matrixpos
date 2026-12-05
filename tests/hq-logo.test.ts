import { describe, expect, it } from "vitest";
import { fitLogo, parseLogo, sniffLogo, LOGO_MAX_BYTES } from "@/lib/hq/logo";

const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16]);

describe("HQ company logo", () => {
  it("recognises PNG and JPEG by their first bytes", () => {
    expect(sniffLogo(png)).toBe("image/png");
    expect(sniffLogo(jpeg)).toBe("image/jpeg");
    expect(sniffLogo(Buffer.from("<svg></svg>"))).toBeNull();
  });

  it("accepts PNG and JPEG data URLs", () => {
    const r = parseLogo(`data:image/png;base64,${png.toString("base64")}`);
    expect("bytes" in r && r.type).toBe("image/png");
    expect("bytes" in parseLogo(`data:image/jpeg;base64,${jpeg.toString("base64")}`)).toBe(true);
  });

  it("refuses other types, mislabelled files and oversized ones", () => {
    expect(parseLogo(`data:image/svg+xml;base64,${Buffer.from("<svg/>").toString("base64")}`)).toHaveProperty("error");
    expect(parseLogo(`data:image/png;base64,${jpeg.toString("base64")}`)).toHaveProperty("error");
    expect(parseLogo(`data:image/png;base64,${Buffer.from("hello world").toString("base64")}`)).toHaveProperty("error");
    const big = Buffer.concat([png, Buffer.alloc(LOGO_MAX_BYTES + 10)]);
    expect(parseLogo(`data:image/png;base64,${big.toString("base64")}`)).toHaveProperty("error");
  });

  it("fits a logo in its box without enlarging it", () => {
    expect(fitLogo(800, 200, 180, 50)).toEqual({ width: 180, height: 45 });
    expect(fitLogo(200, 400, 180, 50)).toEqual({ width: 25, height: 50 });
    expect(fitLogo(100, 40, 180, 50)).toEqual({ width: 100, height: 40 });
  });
});
