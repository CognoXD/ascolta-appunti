// Turns PDF text lines into blocks: headings, paragraphs, and table/formula runs (never read aloud).
import type { Block, PageLines, TextLine } from "../model/types";

const BULLET = /^[\u2043\u2022\u25AA\u25CF\u25E6\u2023\u2219\uF0A7\uF0B7\uF0D8\uF076•·-]\s*/;
const INLINE_BULLET = /\s*\u2043\s*/g;
const COLON_BULLET = /([:：])\s*\u2043\s*/g;
// An isolated line ending like this is the tail of a sentence or a lead-in, not a title.
const SENTENCE_END = /[.:;,!?…。：；，！？]$/;
const TITLE_START = /^[\p{Lu}\p{N}(“"«\u3400-\u9fff]/u;
const PAGE_NUMBER = /^\s*(pag\.?\s*)?\d{1,4}\s*$/i;
const MATH_CHARS = /[=+\-−×÷∑∫√≤≥≠∞π^_/()\d\s.,]/;
const MATH_MARKERS = /[=∑∫√≤≥≠^]/;
const HAN_END = /[\u3400-\u9fff，。、；：！？]$/;
const HAN_START = /^[\u3400-\u9fff]/;

/** Joins two lines: removes end-of-line hyphenation, no space between Chinese characters. */
export function joinLines(a: string, b: string): string {
  if (!a) return b;
  if (/[A-Za-zÀ-ÿ]-$/.test(a) && /^[a-zà-ÿ]/.test(b)) return a.slice(0, -1) + b;
  if (HAN_END.test(a) && HAN_START.test(b)) return a + b;
  return a + " " + b;
}

function median(values: number[]): number {
  if (!values.length) return 0;
  const s = [...values].sort((x, y) => x - y);
  return s[Math.floor((s.length - 1) / 2)]; // lower median: the common line spacing wins ties
}

/** Character-weighted median font size of a page: the body text size. */
function bodySize(lines: TextLine[]): number {
  const weighted = lines.map((l) => [l.fontSize, l.text.length] as const).sort((a, b) => a[0] - b[0]);
  const half = weighted.reduce((n, [, c]) => n + c, 0) / 2;
  let acc = 0;
  for (const [size, chars] of weighted) if ((acc += chars) >= half) return size;
  return 11;
}

function isFormula(text: string): boolean {
  const chars = [...text.trim()];
  if (!chars.length || !MATH_MARKERS.test(text)) return false;
  return chars.filter((c) => MATH_CHARS.test(c)).length / chars.length >= 0.6;
}

/** Start x of each column cell: items separated by gaps wider than 12 pt start a new cell. */
function cellStarts(line: TextLine): number[] {
  const items = line.items.filter((i) => i.text.trim()).sort((a, b) => a.x - b.x);
  const starts: number[] = [];
  let end = -Infinity;
  for (const it of items) {
    if (it.x - end > 12) starts.push(it.x);
    end = Math.max(end, it.x + it.width);
  }
  return starts;
}

const aligned = (a: number[], b: number[]) => a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) <= 4);

type Tag = "heading" | "formula" | "table" | "text";
interface Entry { line: TextLine; tag: Tag; gapBefore: boolean; }

/** True when line b does not continue line a's paragraph: a large gap or a change of font size. */
function breakBetween(a: TextLine, b: TextLine, spacing: number): boolean {
  const ratio = Math.max(a.fontSize, b.fontSize) / Math.min(a.fontSize, b.fontSize);
  return a.y - b.y > spacing * 1.3 || ratio > 1.15;
}

/** A short line set apart above and below, starting like a title and not ending like a sentence. */
function isIsolatedTitle(text: string, before: boolean, after: boolean): boolean {
  return before && after && text.length <= 80 && TITLE_START.test(text) && !SENTENCE_END.test(text) && !BULLET.test(text) && !text.includes("\u2043");
}

function dropHeadersAndFooters(pages: PageLines[]): PageLines[] {
  const key = (l: TextLine) => l.text.replace(/\d+/g, "").trim().toLowerCase();
  const inBand = (l: TextLine, h: number) => l.y > h * 0.92 || l.y < h * 0.08;
  const counts = new Map<string, number>();
  for (const p of pages) {
    const seen = new Set(p.lines.filter((l) => inBand(l, p.height) && key(l)).map(key));
    seen.forEach((k) => counts.set(k, (counts.get(k) ?? 0) + 1));
  }
  const min = Math.max(3, Math.ceil(pages.length * 0.6));
  return pages.map((p) => ({
    ...p,
    lines: p.lines.filter((l) => !PAGE_NUMBER.test(l.text) && !(inBand(l, p.height) && (counts.get(key(l)) ?? 0) >= min)),
  }));
}

function classify(pages: PageLines[]): Entry[] {
  const entries: Entry[] = [];
  for (const p of pages) {
    const lines = p.lines.filter((l) => l.text.trim());
    const body = bodySize(lines);
    const spacing = median(lines.slice(1).map((l, i) => lines[i].y - l.y).filter((d) => d > 0)) || body * 1.3;
    const cells = lines.map(cellStarts);
    const tableLike = lines.map((_, i) => cells[i].length >= 3);
    // A table needs at least 3 consecutive aligned table-like lines.
    const inTable = lines.map(() => false);
    for (let i = 0; i < lines.length; ) {
      let j = i;
      while (j < lines.length && tableLike[j] && (j === i || aligned(cells[j], cells[j - 1]))) j++;
      if (j - i >= 3) for (let k = i; k < j; k++) inTable[k] = true;
      i = Math.max(j, i + 1);
    }
    lines.forEach((line, i) => {
      const text = line.text.trim();
      const gapBefore = i > 0 && breakBetween(lines[i - 1], line, spacing);
      const gapAfter = i === lines.length - 1 || breakBetween(line, lines[i + 1], spacing);
      let tag: Tag = "text";
      if (inTable[i]) tag = "table";
      else if (isFormula(text)) tag = "formula";
      else if (line.fontSize >= body * 1.15 || (line.bold && text.length <= 120 && !/\.\s*$/.test(text))) tag = "heading";
      else if (isIsolatedTitle(text, i === 0 || gapBefore, gapAfter)) tag = "heading";
      entries.push({ line: { ...line, text }, tag, gapBefore });
    });
  }
  return entries;
}

export function buildBlocks(pages: PageLines[]): Block[] {
  const blocks: Block[] = [];
  let para: Block | null = null;
  let prevTag: Tag | null = null;
  const flush = () => {
    if (para && para.text.trim()) blocks.push({ ...para, text: para.text.replace(COLON_BULLET, "$1 ").replace(INLINE_BULLET, "; ").trim() });
    para = null;
  };
  for (const { line, tag, gapBefore } of classify(dropHeadersAndFooters(pages))) {
    if (tag === "heading") {
      flush();
      blocks.push({ id: blocks.length, page: line.page, kind: "heading", text: line.text });
    } else if (tag === "table" || tag === "formula") {
      flush();
      if (prevTag !== tag) blocks.push({ id: blocks.length, page: line.page, kind: tag, text: "" });
    } else {
      const bullet = BULLET.test(line.text);
      const text = line.text.replace(BULLET, "");
      if (bullet || gapBefore || prevTag !== "text") flush();
      if (!para) para = { id: blocks.length, page: line.page, kind: "paragraph", text: "" };
      para.text = joinLines(para.text, text);
    }
    prevTag = tag;
  }
  flush();
  return blocks.map((b, i) => ({ ...b, id: i }));
}
