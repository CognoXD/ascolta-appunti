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

// Inside text that contains Han characters, a run of Latin words (with the numbers and a final
// colon that belong to it: "UNITÀ 8", "domande:", "iPhone") is read by the Italian voice, since
// the Chinese phonemizer drops Latin letters.
const LATIN_RUN = /[A-Za-zÀ-ÿ]{2,}(?:[^\u3400-\u9fff\u3000-\u303f\uff00-\uffef“”]*[A-Za-zÀ-ÿ0-9])?[.!?:]?/g;
const EDGE_PUNCT = /^[\s\-–—,，:：]+/;

function splitMixed(segment: string): string[] {
  if (!HAN_ONE.test(segment)) return [segment];
  const out: string[] = [];
  let last = 0;
  for (const m of segment.matchAll(LATIN_RUN)) {
    out.push(segment.slice(last, m.index), m[0]);
    last = m.index + m[0].length;
  }
  out.push(segment.slice(last));
  return out.map((p) => p.replace(EDGE_PUNCT, "").trim()).filter((p) => /[\p{L}\p{N}]/u.test(p));
}

/** Splits a paragraph into consecutive runs of one language, at sentence boundaries. */
export function splitByLang(text: string): { text: string; lang: Lang }[] {
  const pieces: string[] = [];
  const segmenter = new Intl.Segmenter("it", { granularity: "sentence" });
  for (const { segment } of segmenter.segment(text)) {
    const s = segment.trim();
    if (s) pieces.push(...splitMixed(s));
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
