// Library home screen: rows of covers, "+ Aggiungi PDF", "✎ Incolla testo" and the settings gear.
import { addPdf, openedData, relinkPdf } from "../app/addItem";
import { resumeRequests, sink } from "../app/session";
import { canPickFiles, checkAccess, pickPdf, readHandle, requestAccess } from "../files/access";
import type { LibraryItem } from "../model/types";
import { deleteItem, listItems } from "../store/db";
import { showDialog, showMessage } from "./dialog";
import { h } from "./dom";
import { openPasteDialog } from "./paste";
import { openSettings } from "./settings";

const MSG_PERMISSION = "Per leggere questo file Chrome ti chiederà il permesso: premi «Consenti».";
let coverUrls: string[] = [];
let mounted: HTMLElement | null = null;

const rerender = () => (mounted && mounted.isConnected ? renderLibrary(mounted) : Promise.resolve());

/** Adds a picked file (also the e2e hook's entry point) and shows the result in the library. */
export async function addFromHandle(handle: FileSystemFileHandle): Promise<void> {
  const r = await addPdf(handle);
  if (!r.ok) await showMessage("Impossibile aggiungere il file", r.message);
  await rerender();
}

async function onAddPdf(): Promise<void> {
  if (!canPickFiles()) {
    await showMessage("Non disponibile", "Questo browser non permette di scegliere file: usa Chrome.");
    return;
  }
  const handle = await pickPdf();
  if (handle) await addFromHandle(handle);
}

async function confirmRemove(item: LibraryItem): Promise<void> {
  const choice = await showDialog({
    title: "Rimuovere dalla libreria?",
    message: `«${item.title}» sparirà dalla libreria. ${item.kind === "pdf" ? "Il file sul computer non viene cancellato." : ""}`,
    buttons: [{ id: "cancel", label: "Annulla" }, { id: "remove", label: "Rimuovi", primary: true }],
  });
  if (choice === "remove") {
    await deleteItem(item.id);
    await rerender();
  }
}

/**
 * Opens an item: makes sure its file can be read, then goes to "Cosa vuoi ascoltare?", or with
 * `resume` (a "Continua ad ascoltare" cover) straight into the player at the saved sentence.
 */
export async function openItem(item: LibraryItem, resume = false): Promise<void> {
  if (resume) sink.unlock(); // inside the click, so Chrome lets the audio start
  if (item.kind === "pdf" && item.handle) {
    if ((await checkAccess(item.handle).catch(() => "prompt")) !== "granted") {
      const choice = await showDialog({
        title: "Permesso necessario",
        message: MSG_PERMISSION,
        buttons: [{ id: "cancel", label: "Annulla" }, { id: "go", label: "Continua", primary: true }],
      });
      if (choice !== "go" || !(await requestAccess(item.handle))) return;
    }
    const read = await readHandle(item.handle);
    if (!read.ok && read.reason === "missing") return fileMissing(item);
    if (!read.ok) return void showMessage("Permesso negato", "Chrome non ha dato il permesso di leggere il file.");
    openedData.set(item.id, read.data);
  }
  if (resume) resumeRequests.add(item.id);
  location.hash = resume ? `#/play/${item.id}` : `#/item/${item.id}`;
}

async function fileMissing(item: LibraryItem): Promise<void> {
  const choice = await showDialog({
    title: "File non trovato",
    message: `Non trovo più «${item.title}»: forse è stato spostato, rinominato o cancellato.`,
    buttons: [{ id: "remove", label: "Rimuovi" }, { id: "find", label: "Cercalo di nuovo", primary: true }],
  });
  if (choice === "remove") {
    await deleteItem(item.id);
    await rerender();
  } else if (choice === "find") {
    const handle = await pickPdf();
    if (!handle) return;
    const r = await relinkPdf(item.id, handle);
    if (!r.ok) return void showMessage("File non trovato", r.message);
    location.hash = `#/item/${item.id}`;
  }
}

function cover(item: LibraryItem, resume: boolean): HTMLElement {
  const progress = item.position && item.sentenceCount ? Math.min(1, item.position.sentence / item.sentenceCount) : 0;
  let inner: Node;
  if (item.kind === "text") {
    inner = document.createTextNode((item.text ?? "").slice(0, 120));
  } else if (item.thumbnail) {
    const url = URL.createObjectURL(item.thumbnail);
    coverUrls.push(url);
    inner = h("img", { src: url, alt: "" });
  } else {
    inner = h("div", { class: "fallback" }, item.title);
  }
  const subtitle = item.kind === "text" ? "Testo incollato" : item.pageCount === 1 ? "1 pagina" : `${item.pageCount} pagine`;
  return h("div", { class: "tile" },
    h("button", { class: `cover${item.kind === "text" ? " txt" : ""}`, "aria-label": item.title, onclick: () => openItem(item, resume) },
      inner, progress > 0 ? h("div", { class: "bar", style: { width: `${progress * 100}%` } }) : null),
    h("button", { class: "remove", "aria-label": `Rimuovi ${item.title}`, title: "Rimuovi", onclick: () => confirmRemove(item) }, "✕"),
    h("div", { class: "t", title: item.title }, item.title),
    h("div", { class: "s" }, subtitle),
  );
}

function row(title: string, items: LibraryItem[], resume = false): HTMLElement {
  const id = `row-${title.replace(/\W+/g, "-")}`;
  return h("section", { "aria-labelledby": id },
    h("h2", { class: "row-title", id }, title),
    h("div", { class: "row" }, ...items.map((i) => cover(i, resume))),
  );
}

export async function renderLibrary(
  root: HTMLElement,
  stillWanted: () => boolean = () => !/^#\/(item|play)\//.test(location.hash),
): Promise<void> {
  mounted = root;
  const items = await listItems();
  if (!stillWanted()) return; // another screen was opened meanwhile
  coverUrls.forEach((u) => URL.revokeObjectURL(u));
  coverUrls = [];
  const started = items.filter((i) => i.position && i.position.sentence > 0);
  const header = h("header", { class: "top" },
    h("div", { class: "logo" }, "ASCOLTA"),
    h("div", { class: "actions" },
      h("button", { class: "btn", onclick: onAddPdf }, "+ Aggiungi PDF"),
      h("button", { class: "btn2", onclick: async () => (await openPasteDialog()) && rerender() }, "✎ Incolla testo"),
      h("button", { class: "icon-btn", "aria-label": "Impostazioni", title: "Impostazioni", onclick: openSettings }, "⚙"),
    ),
  );
  root.replaceChildren(
    header,
    items.length
      ? h("main", {}, started.length ? row("Continua ad ascoltare", started, true) : null, row("Tutti i file", items))
      : h("p", { class: "empty" }, "La libreria è vuota.", h("br"), "Premi «+ Aggiungi PDF» per scegliere un file dal computer, oppure «✎ Incolla testo»."),
  );
}
