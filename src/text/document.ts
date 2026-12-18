// Blocks → the document model the player uses: sentences (with language), sections, selections.
import type { Block, DocModel, Lang, Section, Selection, Sentence } from "../model/types";
import { detectLang, splitByLang } from "./lang";
import { normalizeItalian } from "./normalize";
import { joinLines } from "./structure";

const HAS_LETTER = /\p{L}/u;

// About 15 s of speech: longer sentences are split at clause boundaries, so the first audio
// comes sooner on a slow device and the highlight moves more often.
const MAX_CHARS: Record<Lang, number> = { it: 220, zh: 70 };
const CLAUSE_END: Record<Lang, RegExp> = { it: /[,;:)](?=\s)|\s[–—-](?=\s)/g, zh: /[，；：、]/g };

function splitLong(text: string, lang: Lang): string[] {
  const max = MAX_CHARS[lang];
  if (text.length <= max) return [text];
  let cut = -1;
  for (const m of text.matchAll(CLAUSE_END[lang])) {
    const end = m.index + m[0].length;
    if (end > max) break;
    if (end >= max * 0.3) cut = end;
  }
  if (cut < 0 && lang === "it") cut = text.lastIndexOf(" ", max); // no clause break: split between words
  if (cut <= 0) return [text];
  const head = text.slice(0, cut).trim();
  return [head, ...splitLong(text.slice(cut).trim(), lang)];
}

function sentencesOf(text: string, lang: Lang): string[] {
  const seg = new Intl.Segmenter(lang === "zh" ? "zh" : "it", { granularity: "sentence" });
  return [...seg.segment(text)].map((s) => s.segment.trim()).filter(Boolean).flatMap((s) => splitLong(s, lang));
}

export function buildDocModel(blocks: Block[], pageCount: number, outline: { title: string; page: number }[] = []): DocModel {
  const sentences: Sentence[] = [];
  const headingSentence = new Map<number, number>();
  const add = (b: Block, text: string, lang: Lang, notice = false) => {
    const clean = lang === "it" && !notice ? normalizeItalian(text) : text;
    if (!HAS_LETTER.test(clean)) return;
    sentences.push({ index: sentences.length, blockId: b.id, page: b.page, text: clean, lang, notice });
  };
  for (const b of blocks) {
    if (b.kind === "table" || b.kind === "formula") add(b, b.kind === "table" ? "tabella" : "formula", "it", true);
    else if (b.kind === "heading") {
      headingSentence.set(b.id, sentences.length);
      add(b, b.text, detectLang(b.text));
    } else for (const run of splitByLang(b.text)) for (const s of sentencesOf(run.text, run.lang)) add(b, s, run.lang);
  }
  let sections: Section[];
  if (outline.length) {
    sections = outline
      .map((o) => ({ title: o.title, startPage: o.page, firstSentence: sentences.findIndex((s) => s.page >= o.page) }))
      .filter((s) => s.firstSentence >= 0);
  } else {
    sections = blocks
      .filter((b) => b.kind === "heading" && sentences[headingSentence.get(b.id) ?? -1]?.blockId === b.id)
      .map((b) => ({ title: b.text, startPage: b.page, firstSentence: headingSentence.get(b.id)! }));
  }
  return { pageCount, blocks, sentences, sections };
}

/** The sentence indices to play, in order. */
export function resolveSelection(doc: DocModel, sel: Selection): number[] {
  const all = doc.sentences.map((s) => s.index);
  if (sel.mode === "all") return all;
  if (sel.mode === "pages") {
    const clamp = (n: number) => Math.min(Math.max(1, Math.round(n)), doc.pageCount);
    const [from, to] = [clamp(sel.from), clamp(sel.to)].sort((a, b) => a - b);
    return doc.sentences.filter((s) => s.page >= from && s.page <= to).map((s) => s.index);
  }
  const picked = new Set<number>();
  for (const i of sel.indices) {
    const sec = doc.sections[i];
    if (!sec) continue;
    const end = doc.sections[i + 1]?.firstSentence ?? doc.sentences.length;
    for (let k = sec.firstSentence; k < end; k++) picked.add(k);
  }
  return [...picked].sort((a, b) => a - b);
}

/** Italian is read at about 15 characters/s, Chinese at about 4.5 characters/s (at speed 1). */
export function estimateSeconds(sentences: Sentence[], speed: number): number {
  return sentences.reduce((t, s) => t + s.text.length / (s.lang === "zh" ? 4.5 : 15), 0) / speed;
}

/** Pasted text: paragraphs split on blank lines; a short line without final punctuation followed by a blank line is a heading. */
export function textToBlocks(text: string): Block[] {
  const chunks = text.split(/\n\s*\n/).map((c) => c.trim()).filter(Boolean);
  return chunks.map((chunk, i) => {
    const lines = chunk.split("\n").map((l) => l.trim()).filter(Boolean);
    const heading = lines.length === 1 && lines[0].length < 80 && !/[.!?。！？:;…]$/.test(lines[0]) && i < chunks.length - 1;
    return { id: i, page: 1, kind: heading ? "heading" : "paragraph", text: lines.reduce(joinLines, "") };
  });
}
