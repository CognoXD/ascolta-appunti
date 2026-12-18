// Adding material to the library: a PDF (kept as a file handle, not a copy) or pasted text.
import { readHandle } from "../files/access";
import type { DocModel, LibraryItem } from "../model/types";
import { extractPdf, renderThumbnail } from "../pdf/extract";
import { getItem, listItems, putItem } from "../store/db";
import { buildDocModel, textToBlocks } from "../text/document";
import { buildBlocks } from "../text/structure";

export type AddResult = { ok: true; item: LibraryItem } | { ok: false; message: string };

export const MSG_SCANNED = "Questo PDF è un'immagine: non contiene testo da leggere.";
export const MSG_EMPTY = "Non ho trovato testo da leggere.";
export const MSG_MISSING = "File non trovato";
export const MSG_DENIED = "Chrome non ha dato il permesso di leggere il file.";
export const MSG_BROKEN = "Non riesco ad aprire questo PDF.";

/** File bytes read while opening an item, handed to the next screen so it need not read twice. */
export const openedData = new Map<string, ArrayBuffer>();

const newId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

export async function pdfDocument(data: ArrayBuffer): Promise<{ doc: DocModel; scanned: boolean }> {
  const pdf = await extractPdf(data);
  return { doc: buildDocModel(buildBlocks(pdf.pages), pdf.pageCount, pdf.outline), scanned: pdf.scanned };
}

export const textDocument = (text: string): DocModel => buildDocModel(textToBlocks(text), 1);

/** The library item already pointing at this file, if any (adding it twice keeps one cover). */
async function findSameFile(handle: FileSystemFileHandle): Promise<LibraryItem | undefined> {
  for (const item of await listItems()) {
    try {
      if (item.handle && (await item.handle.isSameEntry(handle))) return item;
    } catch {
      /* a stale handle cannot be compared: not the same */
    }
  }
  return undefined;
}

export async function addPdf(handle: FileSystemFileHandle): Promise<AddResult> {
  const read = await readHandle(handle);
  if (!read.ok) return { ok: false, message: read.reason === "missing" ? MSG_MISSING : MSG_DENIED };
  let parsed: { doc: DocModel; scanned: boolean };
  try {
    parsed = await pdfDocument(read.data);
  } catch (e) {
    console.warn("PDF parse failed", e);
    return { ok: false, message: MSG_BROKEN };
  }
  if (parsed.scanned) return { ok: false, message: MSG_SCANNED };
  if (!parsed.doc.sentences.length) return { ok: false, message: MSG_EMPTY };

  const existing = typeof handle.isSameEntry === "function" ? await findSameFile(handle) : undefined;
  let thumbnail: Blob | undefined = existing?.thumbnail;
  if (!thumbnail && typeof OffscreenCanvas !== "undefined") {
    thumbnail = await renderThumbnail(read.data, 260).catch((e) => (console.warn("thumbnail failed", e), undefined));
  }
  const item: LibraryItem = {
    ...existing,
    id: existing?.id ?? newId(),
    kind: "pdf",
    title: existing?.title ?? read.name.replace(/\.pdf$/i, ""),
    handle,
    thumbnail,
    pageCount: parsed.doc.pageCount,
    sentenceCount: parsed.doc.sentences.length,
    addedAt: existing?.addedAt ?? Date.now(),
  };
  await putItem(item);
  openedData.set(item.id, read.data);
  return { ok: true, item };
}

export async function addText(title: string, text: string): Promise<AddResult> {
  const doc = textDocument(text);
  if (!doc.sentences.length) return { ok: false, message: MSG_EMPTY };
  const firstLine = text.trim().split("\n")[0].trim();
  const item: LibraryItem = {
    id: newId(),
    kind: "text",
    title: (title.trim() || firstLine).slice(0, 80),
    text,
    pageCount: 1,
    sentenceCount: doc.sentences.length,
    addedAt: Date.now(),
  };
  await putItem(item);
  return { ok: true, item };
}

/** Points an existing item at a newly picked file, keeping its progress and selection. */
export async function relinkPdf(id: string, handle: FileSystemFileHandle): Promise<AddResult> {
  const item = await getItem(id);
  if (!item) return { ok: false, message: MSG_MISSING };
  const read = await readHandle(handle);
  if (!read.ok) return { ok: false, message: read.reason === "missing" ? MSG_MISSING : MSG_DENIED };
  const next = { ...item, handle };
  await putItem(next);
  openedData.set(id, read.data);
  return { ok: true, item: next };
}
