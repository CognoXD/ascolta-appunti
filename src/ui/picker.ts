// Screen A, "Cosa vuoi ascoltare?": everything, a page range, or ticked sections; then ▶.
import { applySelection, resumeIndex, sink, type Session } from "../app/session";
import { state } from "../app/state";
import type { Selection } from "../model/types";
import { estimateSeconds } from "../text/document";
import { h } from "./dom";

export function formatDuration(seconds: number): string {
  if (seconds < 90) return `~${Math.max(1, Math.round(seconds))} s`;
  const min = Math.round(seconds / 60);
  return min < 60 ? `~${min} min` : `~${Math.floor(min / 60)} h ${min % 60} min`;
}

const pagesLabel = (n: number) => (n === 1 ? "1 pagina" : `${n} pagine`);

export function renderPicker(root: HTMLElement, session: Session): void {
  const { doc } = session;
  let selection: Selection = session.item.selection ?? { mode: "all" };
  if (selection.mode === "sections" && !doc.sections.length) selection = { mode: "all" };
  let pageFrom = selection.mode === "pages" ? selection.from : 1;
  let pageTo = selection.mode === "pages" ? selection.to : doc.pageCount;
  let ticked = new Set(selection.mode === "sections" ? selection.indices : []);

  const estimate = h("span", { "data-testid": "estimate", "aria-live": "polite" });
  const panel = h("div", { class: "picker-panel" });
  const actions = h("div", { class: "picker-actions" });
  const chips: Record<string, HTMLButtonElement> = {};

  const chip = (mode: Selection["mode"], label: string) =>
    (chips[mode] = h("button", { class: "chip", "aria-pressed": "false", onclick: () => choose(mode) }, label));

  function choose(mode: Selection["mode"]): void {
    if (mode === "all") selection = { mode };
    else if (mode === "pages") selection = { mode, from: pageFrom, to: pageTo };
    else selection = { mode, indices: [...ticked].sort((a, b) => a - b) };
    update();
  }

  function pagesPanel(): HTMLElement {
    const num = (label: string, value: number, set: (n: number) => void) =>
      h("label", { class: "page-input" }, label,
        h("input", {
          type: "number", min: "1", max: String(doc.pageCount), value: String(value), inputmode: "numeric",
          oninput: (e: Event) => {
            const n = Number((e.target as HTMLInputElement).value);
            if (n >= 1 && n <= doc.pageCount) {
              set(n);
              choose("pages");
            }
          },
        }));
    return h("div", { class: "pages" },
      num("da pagina", pageFrom, (n) => (pageFrom = n)),
      num("a pagina", pageTo, (n) => (pageTo = n)),
      h("span", { class: "s" }, `di ${doc.pageCount}`));
  }

  function sectionsPanel(): HTMLElement {
    return h("div", { class: "sections" },
      ...doc.sections.map((sec, i) => {
        const end = Math.max(sec.startPage, (doc.sections[i + 1]?.startPage ?? doc.pageCount + 1) - 1);
        const range = end > sec.startPage ? `pag. ${sec.startPage}–${end}` : `pag. ${sec.startPage}`;
        return h("label", { class: "sec" },
          h("input", {
            type: "checkbox", checked: ticked.has(i),
            onchange: (e: Event) => {
              if ((e.target as HTMLInputElement).checked) ticked.add(i);
              else ticked.delete(i);
              choose("sections");
            },
          }),
          h("span", {}, sec.title), h("span", { class: "s range" }, range));
      }));
  }

  function play(from: number): void {
    sink.unlock(); // inside the click, so Chrome lets the audio start
    session.startIndex = from;
    session.autoplay = true;
    location.hash = `#/play/${session.item.id}`;
  }

  function update(): void {
    applySelection(session, selection);
    for (const [mode, el] of Object.entries(chips)) el.setAttribute("aria-pressed", String(mode === selection.mode));
    const sentences = session.playlist.map((i) => doc.sentences[i]);
    estimate.textContent = formatDuration(estimateSeconds(sentences, state.settings.speed));
    if (selection.mode === "pages" && !panel.querySelector(".pages")) panel.replaceChildren(pagesPanel());
    else if (selection.mode === "sections" && !panel.querySelector(".sections")) panel.replaceChildren(sectionsPanel());
    else if (selection.mode === "all") panel.replaceChildren();

    const resume = resumeIndex(session);
    const label = selection.mode === "all" ? "▶ Ascolta tutto" : "▶ Ascolta selezione";
    const empty = !session.playlist.length;
    const startBtn = h("button", { class: resume !== null ? "btn2" : "btn", disabled: empty, onclick: () => play(session.playlist[0]) },
      resume !== null ? "▶ Dall'inizio" : label);
    actions.replaceChildren(
      resume !== null
        ? h("button", { class: "btn", onclick: () => play(resume) }, `▶ Riprendi da pag. ${doc.sentences[resume].page}`)
        : "",
      startBtn,
      empty ? h("span", { class: "s" }, selection.mode === "sections" ? "Scegli almeno una sezione." : "Nessun testo in queste pagine.") : "",
    );
  }

  root.replaceChildren(
    h("button", { class: "back", onclick: () => (location.hash = "#/") }, "← Libreria"),
    h("h1", { class: "picker-title" }, session.item.title),
    h("div", { class: "s meta" }, `${pagesLabel(doc.pageCount)} · `, estimate),
    h("h2", { class: "picker-q" }, "Cosa vuoi ascoltare?"),
    h("div", { class: "chips" },
      chip("all", "Tutto"),
      chip("pages", "Pagine…"),
      doc.sections.length ? chip("sections", "Sezioni") : "",
    ),
    panel,
    actions,
  );
  update();
}
