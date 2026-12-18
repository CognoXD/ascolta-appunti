// Small rewrites that make Italian notes read naturally aloud.

const YEAR_RANGE = /\b(1\d{3}|20\d{2})\s*[-–]\s*(1\d{3}|20\d{2})\b/g;
const ARROW = /\s*[→⇒]\s*/g;

export function normalizeItalian(text: string): string {
  return text.replace(YEAR_RANGE, "$1, $2").replace(ARROW, ", ");
}

// eSpeak may spell words written in capitals letter by letter ("DEL" → "d, e, elle").
const WORD = /[\p{L}\p{N}’']+/gu;
const ROMAN = /^[IVX]{2,}$/;
const isCaps = (w: string) => /\p{Lu}/u.test(w) && !/\p{Ll}/u.test(w);
const letters = (w: string) => (w.match(/\p{L}/gu) ?? []).length;

/**
 * Lowercases headings in capitals for the voice only: runs of two or more capitalised words,
 * or a lone capitalised word of five letters or more. Short abbreviations and Roman numerals stay.
 */
export function speakableItalian(text: string): string {
  const words = [...text.matchAll(WORD)];
  const lower = new Set<number>();
  let run: number[] = [];
  const close = () => {
    const capsWords = run.filter((i) => isCaps(words[i][0]));
    if (capsWords.length >= 2 || (capsWords.length === 1 && letters(words[capsWords[0]][0]) >= 5)) {
      for (const i of capsWords) if (!ROMAN.test(words[i][0])) lower.add(i);
    }
    run = [];
  };
  words.forEach((m, i) => {
    if (/\p{Ll}/u.test(m[0])) close();
    else run.push(i); // capitals, or numbers that do not break a heading
  });
  close();
  let out = "";
  let at = 0;
  for (const i of lower) {
    const m = words[i];
    out += text.slice(at, m.index) + m[0].toLowerCase();
    at = m.index! + m[0].length;
  }
  return out + text.slice(at);
}
