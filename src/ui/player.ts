// Screen B, read-along player: the selected text with the current sentence lit up, sections and
// page jumps on the side, and ⏮ ⏯ ⏭ / speed / voice at the bottom.
import { sink, type Session } from "../app/session";
import { state, updateSettings } from "../app/state";
import type { Block, Sentence } from "../model/types";
import { VOICES } from "../speech/voices";
import { savePosition } from "../store/db";
import { h } from "./dom";

const SPEEDS = [0.75, 0.9, 1, 1.1, 1.25, 1.5];
const MSG_WAIT = "Preparo la voce…";
const MSG_WAIT_KOKORO = "Sto preparando l'audio… (Kokoro è lenta su questo Chromebook)";

type PlayState = "idle" | "playing" | "paused" | "ended";

/** Renders screen B and returns a cleanup function that stops playback. */
export function renderPlayer(root: HTMLElement, session: Session, autoplay: boolean): () => void {
  const { doc, playlist, queue } = session;
  const inPlaylist = new Set(playlist);
  const spans = new Map<number, HTMLElement>();
  let current = session.startIndex;
  let mode: PlayState = "idle";
  let waiting = false;

  // --- text -------------------------------------------------------------------------------
  const byBlock = new Map<number, Sentence[]>();
  for (const i of playlist) {
    const s = doc.sentences[i];
    byBlock.set(s.blockId, [...(byBlock.get(s.blockId) ?? []), s]);
  }
  const blockEl = (block: Block, sentences: Sentence[]) => {
    const parts = sentences.map((s) => {
      const span = s.notice
        ? h("span", { class: "pill", "data-s": s.index, "data-lang": s.lang }, block.kind === "formula" ? "∑ Formula" : "📊 Tabella")
        : h("span", { "data-s": s.index, "data-lang": s.lang, lang: s.lang === "zh" ? "zh" : "it" }, s.text);
      spans.set(s.index, span);
      return [span, " "];
    });
    return h(block.kind === "heading" ? "h3" : "p", {
      class: `para${block.kind === "heading" ? " heading" : ""}`,
      "data-block": block.id,
      onclick: () => go(sentences[0].index),
    }, ...parts.flat());
  };
  const text = h("div", { class: "read" },
    ...doc.blocks.filter((b) => byBlock.has(b.id)).map((b) => blockEl(b, byBlock.get(b.id)!)));

  // --- side panel: sections and page jumps -------------------------------------------------
  const firstAtOrAfter = (index: number) => playlist.find((i) => i >= index);
  const sections = doc.sections
    .map((sec, i) => ({ sec, start: firstAtOrAfter(sec.firstSentence), end: doc.sections[i + 1]?.firstSentence ?? Infinity }))
    .filter((x) => x.start !== undefined && x.start < x.end);
  const sectionBtns = sections.map((x) => h("button", { class: "side-item", onclick: () => go(x.start!) }, x.sec.title));
  const pageLabel = h("span", {});
  const pageOf = () => doc.sentences[current]?.page ?? 1;
  const jumpPage = (dir: -1 | 1) => {
    const p = pageOf();
    const target = dir > 0
      ? playlist.find((i) => doc.sentences[i].page > p)
      : (() => {
          const before = playlist.filter((i) => doc.sentences[i].page < p);
          const prevPage = before.length ? doc.sentences[before[before.length - 1]].page : null;
          return prevPage === null ? undefined : before.find((i) => doc.sentences[i].page === prevPage);
        })();
    if (target !== undefined) go(target);
  };
  const side = h("aside", { class: "side" },
    sections.length ? h("div", { class: "side-label" }, "SEZIONI") : "",
    ...sectionBtns,
    h("div", { class: "side-label" }, "PAGINA"),
    h("div", { class: "page-nav" },
      h("button", { "aria-label": "Pagina precedente", onclick: () => jumpPage(-1) }, "◂"),
      pageLabel,
      h("button", { "aria-label": "Pagina successiva", onclick: () => jumpPage(1) }, "▸")),
  );

  // --- bottom bar ---------------------------------------------------------------------------
  const playBtn = h("button", { class: "play", onclick: () => toggle() });
  const progress = h("div", { class: "progress-fill" });
  const status = h("div", { class: "status", role: "status" });
  const speed = h("select", {
    "aria-label": "Velocità",
    onchange: () => {
      const v = Number(speed.value);
      void updateSettings({ ...state.settings, speed: v });
      queue?.setSpeed(v);
    },
  }, ...SPEEDS.map((v) => h("option", { value: String(v), selected: v === state.settings.speed }, `${String(v).replace(".", ",")}×`)));
  const hasZh = playlist.some((i) => doc.sentences[i].lang === "zh");
  const hasIt = playlist.some((i) => doc.sentences[i].lang === "it");
  const voices = [hasIt ? VOICES[state.settings.voiceIt].label : "", hasZh ? VOICES[state.settings.voiceZh].label : ""].filter(Boolean).join(" · ");
  const usesKokoro = hasIt && VOICES[state.settings.voiceIt].engine === "kokoro";
  const bar = h("div", { class: "player-bar" },
    h("button", { "aria-label": "Frase precedente", onclick: () => step(-1) }, "⏮"),
    playBtn,
    h("button", { "aria-label": "Frase successiva", onclick: () => step(1) }, "⏭"),
    h("div", { class: "progress" }, progress),
    speed,
    h("span", { class: "s voice" }, voices),
  );
  const endBox = h("div", { class: "end", hidden: true },
    h("p", {}, "Fine della selezione"),
    h("button", { class: "btn", onclick: () => (location.hash = "#/") }, "Torna alla libreria"));

  // --- behaviour ----------------------------------------------------------------------------
  function paintButton(): void {
    if (waiting && mode === "playing") {
      playBtn.textContent = usesKokoro ? MSG_WAIT_KOKORO : MSG_WAIT;
      playBtn.setAttribute("aria-label", "Pausa");
    } else {
      playBtn.textContent = mode === "playing" ? "⏸" : "▶";
      playBtn.setAttribute("aria-label", mode === "playing" ? "Pausa" : "Riproduci");
    }
    playBtn.classList.toggle("waiting", waiting && mode === "playing");
  }

  function highlight(index: number): void {
    spans.forEach((el) => el.classList.remove("now"));
    const el = spans.get(index);
    if (el) {
      el.classList.add("now");
      el.scrollIntoView({ block: "center", behavior: "smooth" });
    }
    pageLabel.textContent = `pag. ${pageOf()} / ${doc.pageCount}`;
    const p = playlist.indexOf(index);
    progress.style.width = `${playlist.length ? ((p + 1) / playlist.length) * 100 : 0}%`;
    sections.forEach((x, k) => sectionBtns[k].classList.toggle("cur", index >= x.start! && index < x.end));
  }

  const save = () => void savePosition(session.item.id, { sentence: current });

  /** Starts (or restarts) playback at a sentence; called from clicks, so audio may start. */
  function go(index: number): void {
    sink.unlock();
    current = index;
    highlight(index);
    endBox.hidden = true;
    if (mode === "paused") queue?.resume();
    mode = "playing";
    paintButton();
    queue?.play(index, state.settings.speed);
  }

  function toggle(): void {
    if (mode === "playing") {
      queue?.pause();
      mode = "paused";
      save();
    } else if (mode === "paused") {
      sink.unlock();
      queue?.resume();
      mode = "playing";
    } else {
      go(mode === "ended" ? playlist[0] : current);
      return;
    }
    paintButton();
  }

  function step(dir: -1 | 1): void {
    const p = playlist.indexOf(current) + dir;
    if (p >= 0 && p < playlist.length) go(playlist[p]);
  }

  session.listener = {
    onSentence(index) {
      current = index;
      session.item = { ...session.item, position: { sentence: index } };
      highlight(index);
      save();
    },
    onWaiting(w) {
      waiting = w;
      status.textContent = w ? (usesKokoro ? MSG_WAIT_KOKORO : MSG_WAIT) : "";
      paintButton();
    },
    onEnd() {
      mode = "ended";
      waiting = false;
      paintButton();
      endBox.hidden = false;
      // Finished: the next open starts from the beginning and the item leaves "Continua ad ascoltare".
      session.item = { ...session.item, position: { sentence: 0 } };
      void savePosition(session.item.id, { sentence: 0 });
    },
    onError(message) {
      mode = "idle";
      waiting = false;
      paintButton();
      status.replaceChildren(`Errore della voce: ${message} `, h("button", { class: "btn2", onclick: () => go(current) }, "Riprova"));
    },
  };

  window.addEventListener("pagehide", save);
  root.replaceChildren(
    h("div", { class: "player-top" },
      h("button", { class: "back", onclick: () => (location.hash = `#/item/${session.item.id}`) }, "← Indietro"),
      h("h1", { class: "player-title" }, session.item.title)),
    h("div", { class: "player-main" }, side, h("div", {}, text, endBox)),
    h("div", { class: "player-dock" }, status, bar),
  );
  highlight(current);
  paintButton();
  if (autoplay && inPlaylist.has(current)) go(current);

  return () => {
    window.removeEventListener("pagehide", save);
    if (mode === "playing" || mode === "paused") save();
    queue?.stop();
    session.listener = { onSentence() {}, onWaiting() {}, onEnd() {}, onError() {} };
  };
}
