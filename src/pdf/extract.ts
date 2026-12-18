// PDF.js wrapper: text lines with position, size and weight per page; outline; first-page thumbnail.
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import workerUrl from "pdfjs-dist/legacy/build/pdf.worker.mjs?url";
import type { PageLines, TextLine } from "../model/types";

const inBrowser = typeof window !== "undefined";
if (inBrowser) {
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
}
// Character maps and standard fonts: served from public/vendor in the browser, read from node_modules in tests.
const assets = inBrowser ? `${import.meta.env.BASE_URL}vendor/pdfjs/` : "node_modules/pdfjs-dist/";

const BOLD = /bold|black|heavy|semibold|demi/i;

interface RawItem { str: string; transform: number[]; width: number; fontName: string; }

// PDF.js detaches the buffer it is given, so always hand it a copy.
function open(data: ArrayBuffer) {
  const task = pdfjs.getDocument({
    data: new Uint8Array(data.slice(0)),
    fontExtraProperties: true, // keeps the font's real name ("Arial-BoldMT"), used for bold headings
    cMapUrl: `${assets}cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${assets}standard_fonts/`,
  });
  return { task, pdf: task.promise };
}

async function pageLines(pdf: pdfjs.PDFDocumentProxy, n: number): Promise<PageLines> {
  const page = await pdf.getPage(n);
  const height = page.getViewport({ scale: 1 }).height;
  await page.getOperatorList(); // loads fonts into commonObjs so their real names are known
  const content = await page.getTextContent();
  // Bold from the font name (needs fontExtraProperties) or, failing that, the font's own flags.
  const isBold = (id: string): boolean => {
    try {
      if (!page.commonObjs.has(id)) return false;
      const f = page.commonObjs.get(id) as { bold?: boolean; black?: boolean; name?: string; fallbackName?: string };
      return !!(f.bold || f.black) || BOLD.test(f.name ?? "");
    } catch {
      return false;
    }
  };
  const items = (content.items as RawItem[])
    .filter((i) => typeof i.str === "string" && i.str.trim())
    .map((i) => ({
      text: i.str,
      x: i.transform[4],
      y: i.transform[5],
      width: i.width,
      size: Math.hypot(i.transform[2], i.transform[3]) || Math.abs(i.transform[0]),
      bold: isBold(i.fontName),
    }))
    .sort((a, b) => b.y - a.y || a.x - b.x);
  const lines: TextLine[] = [];
  for (const it of items) {
    const line = lines.find((l) => Math.abs(l.y - it.y) <= 2);
    if (line) {
      line.items.push({ x: it.x, width: it.width, text: it.text });
      line.fontSize = Math.max(line.fontSize, it.size);
      line.bold &&= it.bold;
    } else {
      lines.push({ page: n, text: "", x: it.x, y: it.y, width: 0, fontSize: it.size, bold: it.bold, items: [{ x: it.x, width: it.width, text: it.text }] });
    }
  }
  for (const line of lines) {
    line.items.sort((a, b) => a.x - b.x);
    let text = "";
    let end = -Infinity;
    for (const it of line.items) {
      const gap = it.x - end;
      if (text && gap > line.fontSize * 0.15 && !text.endsWith(" ") && !it.text.startsWith(" ")) text += " ";
      text += it.text;
      end = it.x + it.width;
    }
    line.text = text.replace(/\s+/g, " ").trim();
    line.x = line.items[0].x;
    line.width = end - line.x;
  }
  lines.sort((a, b) => b.y - a.y);
  return { page: n, height, lines };
}

async function readOutline(pdf: pdfjs.PDFDocumentProxy): Promise<{ title: string; page: number }[]> {
  const outline = (await pdf.getOutline()) ?? [];
  const out: { title: string; page: number }[] = [];
  for (const item of outline) {
    try {
      const dest = typeof item.dest === "string" ? await pdf.getDestination(item.dest) : item.dest;
      if (!dest?.[0]) continue;
      const ref = dest[0];
      const index = typeof ref === "number" ? ref : await pdf.getPageIndex(ref);
      out.push({ title: item.title.trim(), page: index + 1 });
    } catch {
      /* unresolvable entry: skip */
    }
  }
  return out;
}

export async function extractPdf(data: ArrayBuffer): Promise<{ pageCount: number; pages: PageLines[]; outline: { title: string; page: number }[]; scanned: boolean }> {
  const { task, pdf: loading } = open(data);
  try {
    const pdf = await loading;
    const pages: PageLines[] = [];
    for (let n = 1; n <= pdf.numPages; n++) pages.push(await pageLines(pdf, n));
    const chars = pages.reduce((t, p) => t + p.lines.reduce((u, l) => u + l.text.replace(/\s/g, "").length, 0), 0);
    return { pageCount: pdf.numPages, pages, outline: await readOutline(pdf), scanned: chars < 20 };
  } finally {
    await task.destroy();
  }
}

/** Renders page 1 as an image `width` pixels wide (browser only). */
export async function renderThumbnail(data: ArrayBuffer, width: number): Promise<Blob> {
  const { task, pdf: loading } = open(data);
  try {
    const pdf = await loading;
    const page = await pdf.getPage(1);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: width / base.width });
    const canvas = new OffscreenCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
    await page.render({ canvas: canvas as unknown as HTMLCanvasElement, viewport }).promise;
    return await canvas.convertToBlob({ type: "image/webp", quality: 0.8 });
  } finally {
    await task.destroy();
  }
}
