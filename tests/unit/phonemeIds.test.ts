import { describe, expect, it } from "vitest";
import idMap from "../fixtures/riccardo.phoneme_id_map.json";
import { keepKnownIds } from "../../src/speech/phonemeIds";

const map = idMap as Record<string, number[]>;

describe("keepKnownIds", () => {
  it("leaves ids unchanged when the voice knows every phoneme", () => {
    // "Tanto, dente. Tanto." as piper_phonemize encodes it: one BOS…EOS run per sentence.
    const ids = [1, 0, 32, 0, 120, 0, 14, 0, 26, 0, 32, 0, 27, 0, 8, 0, 3, 0, 17, 0, 120, 0, 61, 0, 26, 0, 32, 0, 18, 0, 10, 0, 2, 1, 0, 32, 0, 2];
    expect(keepKnownIds(ids, map)).toEqual(ids);
  });
  it("drops phonemes outside a small voice's table with their pad, like Piper does", () => {
    // eSpeak spells all-caps "DEL" as letters; the dental "̪" (id 142 in the full table) is not in Riccardo's 130.
    const ids = [1, 0, 17, 0, 142, 0, 121, 0, 21, 0, 122, 0, 2];
    expect(keepKnownIds(ids, map)).toEqual([1, 0, 17, 0, 121, 0, 21, 0, 122, 0, 2]);
  });
});
