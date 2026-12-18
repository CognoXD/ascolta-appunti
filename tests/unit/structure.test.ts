import { describe, expect, it } from "vitest";
import type { PageLines, TextLine } from "../../src/model/types";
import { buildBlocks } from "../../src/text/structure";

const H = 842;
function line(text: string, y: number, o: Partial<TextLine> = {}): TextLine {
  const items = o.items ?? [{ x: o.x ?? 72, width: text.length * 5, text }];
  return { page: 1, text, x: 72, y, width: text.length * 5, fontSize: 11, bold: false, items, ...o };
}
const pages = (...ls: TextLine[][]): PageLines[] =>
  ls.map((lines, i) => ({ page: i + 1, height: H, lines: lines.map((l) => ({ ...l, page: i + 1 })) }));
const body = (y: number) => line("Testo normale del paragrafo qui.", y);

describe("buildBlocks", () => {
  it("detects a heading by size", () => {
    const b = buildBlocks(pages([line("Capitolo uno", 780, { fontSize: 20 }), body(750), body(736)]));
    expect(b[0]).toMatchObject({ kind: "heading", text: "Capitolo uno" });
    expect(b[1].kind).toBe("paragraph");
  });
  it("detects a bold heading without a final period", () => {
    const b = buildBlocks(pages([line("La crescita 1848-1873", 780, { bold: true }), body(760)]));
    expect(b[0]).toMatchObject({ kind: "heading", text: "La crescita 1848-1873" });
  });
  it("does not take a bold sentence ending in a period as a heading", () => {
    const b = buildBlocks(pages([line("Questa frase è in grassetto.", 780, { bold: true }), body(766)]));
    expect(b[0].kind).toBe("paragraph");
  });
  it("drops a footer repeated on most pages and bare page numbers", () => {
    const p = (n: number) => [body(700), line("Appunti di storia", 30), line(String(n), 30, { x: 520 })];
    const text = buildBlocks(pages(p(1), p(2), p(3))).map((b) => b.text).join(" ");
    expect(text).not.toContain("Appunti di storia");
    expect(text).not.toMatch(/\b[123]\b/);
  });
  it("joins a hyphenated line break", () => {
    const b = buildBlocks(pages([line("una forte pro-", 700), line("duzione di beni.", 686)]));
    expect(b[0].text).toBe("una forte produzione di beni.");
  });
  it("joins Chinese lines without a space", () => {
    const b = buildBlocks(pages([line("新的一年快到了，您辛苦地工作了一年以后，终于可以休假了。或者", 700), line("您是学生，努力地学习了一个学期。", 686)]));
    expect(b[0].text).toBe("新的一年快到了，您辛苦地工作了一年以后，终于可以休假了。或者您是学生，努力地学习了一个学期。");
  });
  it("strips leading bullets and starts a new paragraph for each", () => {
    const b = buildBlocks(pages([line("Crebbero:", 700), line("• Produttività del settore.", 686), line("\uF0B7 Fonti di energia.", 672)]));
    expect(b.map((x) => x.text)).toEqual(["Crebbero:", "Produttività del settore.", "Fonti di energia."]);
  });
  it("turns an inline ⁃ into a pause", () => {
    const b = buildBlocks(pages([line("Crebbero: ⁃ Produttività del settore ⁃ Disponibilità di fonti", 700)]));
    expect(b[0].text).toBe("Crebbero: Produttività del settore; Disponibilità di fonti");
  });
  it("collapses formula lines into one formula block", () => {
    const b = buildBlocks(pages([body(760), line("E = m × c^2", 730), line("a^2 + b^2 = c^2", 716), body(690)]));
    expect(b.map((x) => x.kind)).toEqual(["paragraph", "formula", "paragraph"]);
  });
  it("collapses aligned columns into one table block", () => {
    const row = (y: number, a: string, b: string, c: string) =>
      line(`${a} ${b} ${c}`, y, { items: [{ x: 72, width: 30, text: a }, { x: 200, width: 30, text: b }, { x: 330, width: 30, text: c }] });
    const b = buildBlocks(pages([row(780, "Anno", "Produzione", "Prezzi"), row(766, "1850", "120", "100"), row(752, "1870", "180", "95"), body(720)]));
    expect(b.map((x) => x.kind)).toEqual(["table", "paragraph"]);
  });
  it("starts a new paragraph after a large vertical gap", () => {
    const b = buildBlocks(pages([body(760), body(746), body(700), body(686)]));
    expect(b).toHaveLength(2);
  });
  it("takes an isolated short line without final punctuation as a heading", () => {
    const b = buildBlocks(pages([body(760), body(746), line("L’espansione di metà secolo 1848-1873", 700), body(674), body(660)]));
    expect(b.map((x) => x.kind)).toEqual(["paragraph", "heading", "paragraph"]);
    expect(b[1].text).toBe("L’espansione di metà secolo 1848-1873");
  });
  it("does not take an isolated line ending in a colon or period as a heading", () => {
    const b = buildBlocks(pages([body(760), line("Nel periodo vi fu un rapido sviluppo dovuto a vari fattori:", 720), body(694), line("Fino al 1914 le fasi furono due.", 654), body(628)]));
    expect(b.every((x) => x.kind === "paragraph")).toBe(true);
  });
  it("does not take a lowercase isolated line as a heading", () => {
    const b = buildBlocks(pages([body(760), line("identificazione dei clienti", 720), body(694)]));
    expect(b.every((x) => x.kind === "paragraph")).toBe(true);
  });
  it("separates a smaller label from the title under it", () => {
    const zh = (t: string, y: number) => line(t, y, { fontSize: 16 });
    const b = buildBlocks(pages([
      line("UNITÀ 7", 710, { fontSize: 11 }),
      zh("中国国际旅行社：三亚旅游广告", 690),
      zh("新的一年快到了，您辛苦地工作了一年以后，终于可以休假了。或者", 648),
      zh("您是学生，努力地学习了一个学期。", 627),
    ]));
    expect(b.map((x) => [x.kind, x.text])).toEqual([
      ["heading", "UNITÀ 7"],
      ["heading", "中国国际旅行社：三亚旅游广告"],
      ["paragraph", "新的一年快到了，您辛苦地工作了一年以后，终于可以休假了。或者您是学生，努力地学习了一个学期。"],
    ]);
  });
});
