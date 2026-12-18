import { describe, expect, it } from "vitest";
import type { Block, Sentence } from "../../src/model/types";
import { buildDocModel, estimateSeconds, resolveSelection, textToBlocks } from "../../src/text/document";

const blocks: Block[] = [
  { id: 0, page: 1, kind: "heading", text: "Capitolo uno" },
  { id: 1, page: 1, kind: "paragraph", text: "Prima frase. Seconda frase." },
  { id: 2, page: 2, kind: "heading", text: "La crescita 1848-1873" },
  { id: 3, page: 2, kind: "formula", text: "" },
  { id: 4, page: 3, kind: "paragraph", text: "Terza pagina. 新的一年快到了。" },
];

describe("buildDocModel", () => {
  const doc = buildDocModel(blocks, 3);
  it("makes sentences with language, page and notices", () => {
    expect(doc.sentences.map((s) => [s.text, s.lang, s.page, s.notice])).toEqual([
      ["Capitolo uno", "it", 1, false],
      ["Prima frase.", "it", 1, false],
      ["Seconda frase.", "it", 1, false],
      ["La crescita 1848, 1873", "it", 2, false],
      ["formula", "it", 2, true],
      ["Terza pagina.", "it", 3, false],
      ["新的一年快到了。", "zh", 3, false],
    ]);
  });
  it("derives sections from headings", () => {
    expect(doc.sections).toEqual([
      { title: "Capitolo uno", startPage: 1, firstSentence: 0 },
      { title: "La crescita 1848-1873", startPage: 2, firstSentence: 3 },
    ]);
  });
  it("prefers the PDF outline when present", () => {
    expect(buildDocModel(blocks, 3, [{ title: "Indice A", page: 3 }]).sections).toEqual([{ title: "Indice A", startPage: 3, firstSentence: 5 }]);
  });
});

describe("resolveSelection (playlist of sentence indices)", () => {
  const doc = buildDocModel(blocks, 3);
  it("all", () => expect(resolveSelection(doc, { mode: "all" })).toEqual([0, 1, 2, 3, 4, 5, 6]));
  it("pages 2–3", () => expect(resolveSelection(doc, { mode: "pages", from: 2, to: 3 })).toEqual([3, 4, 5, 6]));
  it("clamps out-of-range pages", () => expect(resolveSelection(doc, { mode: "pages", from: 3, to: 99 })).toEqual([5, 6]));
  it("one section", () => expect(resolveSelection(doc, { mode: "sections", indices: [1] })).toEqual([3, 4, 5, 6]));
  it("first section only", () => expect(resolveSelection(doc, { mode: "sections", indices: [0] })).toEqual([0, 1, 2]));
});

describe("estimateSeconds", () => {
  const s = (text: string, lang: "it" | "zh"): Sentence => ({ index: 0, blockId: 0, page: 1, text, lang, notice: false });
  it("uses 15 chars/s for Italian and 4.5 chars/s for Chinese", () => {
    expect(estimateSeconds([s("a".repeat(150), "it")], 1)).toBe(10);
    expect(estimateSeconds([s("a".repeat(150), "it")], 1.5)).toBeCloseTo(6.67, 2);
    expect(estimateSeconds([s("字".repeat(45), "zh")], 1)).toBe(10);
  });
});

describe("textToBlocks", () => {
  it("returns nothing for blank text", () => expect(textToBlocks("   \n\n  ")).toEqual([]));
  it("finds a heading followed by a blank line", () => {
    expect(textToBlocks("Prima riga\n\nTesto di prova.\nSeconda riga.").map((b) => [b.kind, b.text])).toEqual([
      ["heading", "Prima riga"],
      ["paragraph", "Testo di prova. Seconda riga."],
    ]);
  });
});

describe("long sentences", () => {
  const clause = "la produzione industriale crebbe in modo costante nei paesi europei";
  it("splits an Italian sentence longer than 220 characters at clause boundaries", () => {
    const long = Array.from({ length: 6 }, () => clause).join(", ") + ".";
    const doc = buildDocModel([{ id: 0, page: 1, kind: "paragraph", text: long }], 1);
    expect(doc.sentences.length).toBeGreaterThan(1);
    expect(doc.sentences.every((s) => s.text.length <= 220)).toBe(true);
    expect(doc.sentences.map((s) => s.text).join(" ")).toBe(long);
  });
  it("splits a long Chinese sentence at Chinese commas", () => {
    const part = "我们带您去三亚的热带公园看看喜欢文化的人我们也安排了参加海南岛的特色节日活动";
    const long = Array.from({ length: 4 }, () => part).join("，") + "。";
    const doc = buildDocModel([{ id: 0, page: 1, kind: "paragraph", text: long }], 1);
    expect(doc.sentences.length).toBeGreaterThan(1);
    expect(doc.sentences.every((s) => s.text.length <= 80 && s.lang === "zh")).toBe(true);
    expect(doc.sentences.map((s) => s.text).join("")).toBe(long);
  });
});

