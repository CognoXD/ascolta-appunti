import { describe, expect, it } from "vitest";
import { normalizeItalian, speakableItalian } from "../../src/text/normalize";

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

describe("speakableItalian", () => {
  it("lowercases headings in capitals so the voice does not spell them", () => {
    expect(speakableItalian("ANALISI DEL MERCATO identificazione")).toBe("analisi del mercato identificazione");
    expect(speakableItalian("L’ANALISI DELLA CONCORRENZA Chi sono")).toBe("l’analisi della concorrenza Chi sono");
    expect(speakableItalian("1850-1914 I DATI DELLA CRESCITA")).toBe("1850-1914 i dati della crescita");
  });
  it("lowercases a lone long word in capitals", () => {
    expect(speakableItalian("Il MARKETING oggi")).toBe("Il marketing oggi");
  });
  it("keeps short abbreviations spelled", () => {
    expect(speakableItalian("La UE e il PIL")).toBe("La UE e il PIL");
    expect(speakableItalian("Analisi SWOT dell’impresa")).toBe("Analisi SWOT dell’impresa");
    expect(speakableItalian("Vado A Roma")).toBe("Vado A Roma");
  });
  it("keeps Roman numerals", () => {
    expect(speakableItalian("LA II RIVOLUZIONE INDUSTRIALE nel XIX secolo")).toBe("la II rivoluzione industriale nel XIX secolo");
  });
  it("keeps accented capitals", () => {
    expect(speakableItalian("LA CITTÀ E LA SOCIETÀ")).toBe("la città e la società");
  });
});
