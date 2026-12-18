import { describe, expect, it } from "vitest";
import idMap from "../fixtures/xiao_ya.phoneme_id_map.json";
import { pinyinToIds } from "../../src/speech/pinyin";
import { zhNumber } from "../../src/speech/zhNumbers";

const map = idMap as Record<string, number[]>;

describe("pinyinToIds", () => {
  it("matches Piper's own reference ids", () => {
    expect(pinyinToIds("卡尔普陪外孙玩滑梯。", map).ids).toEqual([
      1, 13, 27, 66, 0, 3, 62, 66, 0, 5, 49, 66, 0, 5, 31, 65, 0, 26, 30, 67, 0, 24, 55, 64, 0, 26, 34, 65, 0, 14,
      50, 65, 0, 9, 39, 64, 0, 69, 0, 2,
    ]);
  });
  it("turns digits into Chinese words before pinyin", () => {
    expect(pinyinToIds("在1985年", map).phonemes).toContain("j iu3");
  });
  it("drops Latin words without throwing", () => {
    expect(() => pinyinToIds("费列罗(Ferrero)巧克力", map)).not.toThrow();
    expect(pinyinToIds("费列罗(Ferrero)巧克力", map).phonemes).not.toMatch(/[A-Z]/);
  });
  it("gives the neutral tone 5", () => {
    expect(pinyinToIds("我们", map).phonemes).toContain("m en5");
  });
});

describe("zhNumber", () => {
  it("writes integers and decimals in Chinese", () => {
    expect(zhNumber("123")).toBe("一百二十三");
    expect(zhNumber("45")).toBe("四十五");
    expect(zhNumber("1985")).toBe("一千九百八十五");
    expect(zhNumber("10")).toBe("十");
    expect(zhNumber("3.14")).toBe("三点一四");
  });
});
