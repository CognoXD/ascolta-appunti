// Chinese text → Piper phoneme ids for voices with phoneme_type "pinyin".
// Mirrors piper_tts/phonemize_chinese.py: each syllable becomes initial (or "Ø"), final and tone;
// a pad id follows every tone or punctuation group; BOS and EOS wrap the sentence.
import { pinyin } from "pinyin-pro";
import { zhNumber } from "./zhNumbers";

const INITIALS = ["zh", "ch", "sh", "b", "p", "m", "f", "d", "t", "n", "l", "g", "k", "h", "j", "q", "x", "r", "z", "c", "s", "y", "w"];
const GROUP_END = new Set(["1", "2", "3", "4", "5", "。", "？", "！", ".", "?", "!", "—", "…", "、", "，", "：", "；", ",", ":", ";", " "]);

export function pinyinToIds(text: string, idMap: Record<string, number[]>): { ids: number[]; phonemes: string } {
  const prepared = text
    .replace(/[“”"「」『』《》]/g, "")
    .replace(/(\d+(?:\.\d+)?)\s*[%％]/g, (_, n: string) => "百分之" + zhNumber(n))
    .replace(/\d+(?:\.\d+)?/g, (m) => zhNumber(m));
  const syllables = pinyin(prepared, { toneType: "num", type: "array", v: true, toneSandhi: false, nonZh: "spaced" });
  const phonemes: string[] = [];
  for (const item of syllables) {
    const m = /^([a-zv]+?)([0-5])$/.exec(item);
    if (m) {
      const base = m[1];
      const tone = m[2] === "0" ? "5" : m[2];
      const initial = INITIALS.find((c) => base.startsWith(c)) ?? "";
      const final = base.slice(initial.length);
      if (idMap[final]) {
        phonemes.push(initial || "Ø", final, tone);
        continue;
      }
    }
    // Not a syllable: keep only punctuation the voice knows; Latin words are dropped.
    for (const ch of item) if (idMap[ch] && ch !== " " && !/[a-z]/i.test(ch)) phonemes.push(ch);
  }
  const ids = [...idMap["^"]];
  for (const p of phonemes) {
    ids.push(...idMap[p]);
    if (GROUP_END.has(p)) ids.push(...idMap["_"]);
  }
  ids.push(...idMap["$"]);
  return { ids, phonemes: phonemes.join(" ").replace(/ ([1-5])(?= |$)/g, "$1") };
}
