import "fake-indexeddb/auto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { addPdf, addText } from "../../src/app/addItem";
import { getItem } from "../../src/store/db";

// A class, so the stored copy (IndexedDB structured clone) keeps only plain data.
class FakeHandle {
  kind = "file";
  constructor(private bytes: Uint8Array<ArrayBuffer>, public name: string) {}
  async getFile() {
    return new File([this.bytes], this.name, { type: "application/pdf" });
  }
}
const fileHandle = (path: string, name: string) => new FakeHandle(new Uint8Array(readFileSync(path)), name) as unknown as FileSystemFileHandle;

describe("addText", () => {
  it("refuses text with nothing to read", async () => {
    expect(await addText("Vuoto", "  \n ")).toEqual({ ok: false, message: "Non ho trovato testo da leggere." });
  });
  it("saves pasted text, titled by its first line when no title is given", async () => {
    const r = await addText("", "Prima riga\n\nTesto di prova.");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.item).toMatchObject({ kind: "text", title: "Prima riga", sentenceCount: 2, pageCount: 1 });
    expect(await getItem(r.item.id)).toMatchObject({ title: "Prima riga", text: "Prima riga\n\nTesto di prova." });
  });
});

describe("addPdf", () => {
  it("refuses a scanned PDF", async () => {
    expect(await addPdf(fileHandle("tests/fixtures/scansione.pdf", "scansione.pdf"))).toEqual({
      ok: false,
      message: "Questo PDF è un'immagine: non contiene testo da leggere.",
    });
  });
  it("adds a PDF titled by its file name", async () => {
    const r = await addPdf(fileHandle("tests/fixtures/appunti.pdf", "appunti.pdf"));
    expect(r.ok && r.item).toMatchObject({ kind: "pdf", title: "appunti", pageCount: 3 });
  });
});
