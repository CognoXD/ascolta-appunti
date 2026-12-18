// Language tagging: a run of text is Chinese when Han characters make up more than 25 % of its
// non-whitespace characters, otherwise Italian.
import type { Lang } from "../model/types";

const HAN = /[\u3400-\u9fff]/g;
const HAN_ONE = /[\u3400-\u9fff]/;

export function detectLang(text: string): Lang {
  const visible = text.replace(/\s+/g, "");
  if (!visible) return "it";
  const han = (visible.match(HAN) || []).length;
  return han / visible.length > 0.25 ? "zh" : "it";
}

// A Latin label ending in a colon right before Chinese text ("domande: 根据…").
const LABEL_BEFORE_HAN = /^([^\u3400-\u9fff]*?[:：])\s*(?=[\u3400-\u9fff])/;

/** Splits a paragraph into consecutive runs of one language, at sentence boundaries. */
export function splitByLang(text: string): { text: string; lang: Lang }[] {
  const pieces: string[] = [];
  const segmenter = new Intl.Segmenter("it", { granularity: "sentence" });
  for (const { segment } of segmenter.segment(text)) {
    let s = segment.trim();
    if (!s) continue;
    const m = LABEL_BEFORE_HAN.exec(s);
    if (m && m[1].trim()) {
      pieces.push(m[1].trim());
      s = s.slice(m[0].length).trim();
    }
    if (s) pieces.push(s);
  }
  const runs: { text: string; lang: Lang }[] = [];
  for (const p of pieces) {
    const lang = HAN_ONE.test(p) ? detectLang(p) : "it";
    const last = runs[runs.length - 1];
    if (last && last.lang === lang) last.text += (lang === "zh" ? "" : " ") + p;
    else runs.push({ text: p, lang });
  }
  return runs;
}
