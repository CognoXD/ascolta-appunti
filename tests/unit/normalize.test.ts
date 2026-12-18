import { describe, expect, it } from "vitest";
import { normalizeItalian } from "../../src/text/normalize";

describe("normalizeItalian", () => {
  it("reads a year range as two years", () => {
    expect(normalizeItalian("La depressione 1873-1896")).toBe("La depressione 1873, 1896");
    expect(normalizeItalian("La depressione 1873 – 1896")).toBe("La depressione 1873, 1896");
  });
  it("turns arrows into a pause", () => {
    expect(normalizeItalian("4P → prodotto")).toBe("4P, prodotto");
  });
  it("keeps parentheses", () => {
    expect(normalizeItalian("costi (e non) di trasporto")).toBe("costi (e non) di trasporto");
  });
  it("keeps a lone number with an apostrophe", () => {
    expect(normalizeItalian("nel 900’ affermarsi")).toContain("900");
  });
});
