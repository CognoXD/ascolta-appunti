import { describe, expect, it } from "vitest";
import { detectLang, splitByLang } from "../../src/text/lang";

describe("detectLang", () => {
  it("tags Chinese text as zh", () => {
    expect(detectLang("新的一年快到了，您辛苦地工作了一年以后。")).toBe("zh");
  });
  it("tags Italian labels as it", () => {
    expect(detectLang("UNITÀ 7")).toBe("it");
  });
  it("keeps mostly-Latin text with a few Han characters as it (3 of 16 = 19%)", () => {
    expect(detectLang("Ferrero e Lindt 巧克力")).toBe("it");
  });
});

describe("splitByLang", () => {
  it("splits an Italian label from the Chinese question after the colon", () => {
    expect(splitByLang("domande: 根据课文,学生在什么时候会有休息的时间?")).toEqual([
      { text: "domande:", lang: "it" },
      { text: "根据课文,学生在什么时候会有休息的时间?", lang: "zh" },
    ]);
  });
  it("keeps consecutive same-language sentences together", () => {
    expect(splitByLang("Prima frase. Seconda frase.")).toEqual([{ text: "Prima frase. Seconda frase.", lang: "it" }]);
  });
  it("splits a Latin heading prefix off Chinese text", () => {
    expect(splitByLang("UNITÀ 8 - 智能手机")).toEqual([
      { text: "UNITÀ 8", lang: "it" },
      { text: "智能手机", lang: "zh" },
    ]);
  });
  it("reads Latin words inside Chinese with the Italian voice instead of dropping them", () => {
    expect(splitByLang("我喜欢iPhone手机。")).toEqual([
      { text: "我喜欢", lang: "zh" },
      { text: "iPhone", lang: "it" },
      { text: "手机。", lang: "zh" },
    ]);
  });
  it("reads a Han character quoted in Italian with the Chinese voice", () => {
    expect(splitByLang("Il carattere 好 significa buono.")).toEqual([
      { text: "Il carattere", lang: "it" },
      { text: "好", lang: "zh" },
      { text: "significa buono.", lang: "it" },
    ]);
  });
});
