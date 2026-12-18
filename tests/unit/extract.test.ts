import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { extractPdf } from "../../src/pdf/extract";
import { buildDocModel } from "../../src/text/document";
import { buildBlocks } from "../../src/text/structure";

const load = (f: string) => {
  const b = readFileSync(`tests/fixtures/${f}`);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
};

describe("extractPdf on the synthetic notes", () => {
  it("reads pages, sections, notices and drops the footer", async () => {
    const pdf = await extractPdf(load("appunti.pdf"));
    expect(pdf.pageCount).toBe(3);
    expect(pdf.scanned).toBe(false);
    const doc = buildDocModel(buildBlocks(pdf.pages), pdf.pageCount, pdf.outline);
    expect(doc.sections.map((s) => s.title)).toEqual(["Capitolo uno", "La crescita 1848-1873"]);
    const texts = doc.sentences.map((s) => s.text);
    expect(texts.join(" ")).not.toContain("Appunti di storia");
    expect(texts.join(" ")).not.toContain("pro- ");
    expect(texts.join(" ")).toContain("produzione");
    expect(texts.filter((t) => t === "formula")).toHaveLength(1);
    expect(texts.filter((t) => t === "tabella")).toHaveLength(1);
  });
  it("flags an image-only PDF as scanned", async () => {
    expect((await extractPdf(load("scansione.pdf"))).scanned).toBe(true);
  });
});
