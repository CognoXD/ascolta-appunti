// Voice preparation: the first time a voice is needed it is downloaded (30–90 MB) while a small
// panel shows the progress. The library stays usable underneath.
import { state } from "../app/state";
import type { Lang } from "../model/types";
import { isVoiceCached } from "../speech/cache";
import { PIPER_BASE, VOICES } from "../speech/voices";
import { h } from "./dom";

const MSG_FAIL = "Non riesco a scaricare la voce. Controlla la connessione.";
const loading = new Map<Lang, Promise<void>>();

const mb = (bytes: number) => Math.round(bytes / 1e6);

/** Makes sure the voice for `lang` is loaded, showing the download panel if it is not cached. */
export function prepareVoice(lang: Lang): Promise<void> {
  if (state.voice.isReady(lang)) return Promise.resolve();
  const voiceId = state.voice.voiceFor(lang);
  const key = lang;
  const running = loading.get(key);
  if (running) return running;
  const job = (async () => {
    const info = VOICES[voiceId];
    const cached = await isVoiceCached(info.path ? `${PIPER_BASE}${info.path}.onnx` : null);
    if (cached) return state.voice.ensure(lang);
    return withPanel(lang, info.sizeMB, info.engine === "kokoro");
  })().finally(() => loading.delete(key));
  loading.set(key, job);
  return job;
}

function withPanel(lang: Lang, sizeMB: number, kokoro: boolean): Promise<void> {
  const bar = h("progress", { max: 100, value: 0 });
  const detail = h("div", { class: "s" }, `0 / ${sizeMB} MB`);
  const text = h("div", {}, kokoro ? "Preparo la voce… (Kokoro è lenta su questo Chromebook)" : `Preparo la voce… (solo la prima volta, circa ${sizeMB} MB)`);
  const panel = h("div", { class: "voice-panel", role: "status", "aria-label": "Preparazione voce" }, text, bar, detail);
  document.body.append(panel);
  return new Promise<void>((resolve, reject) => {
    const attempt = () => {
      text.textContent = kokoro ? "Preparo la voce… (Kokoro è lenta su questo Chromebook)" : `Preparo la voce… (solo la prima volta, circa ${sizeMB} MB)`;
      panel.replaceChildren(text, bar, detail);
      state.voice
        .ensure(lang, (loaded, total) => {
          bar.value = total ? (loaded / total) * 100 : 0;
          detail.textContent = `${mb(loaded)} / ${total ? mb(total) : sizeMB} MB`;
          if (total && loaded >= total) detail.textContent = "Ci siamo quasi…";
        })
        .then(() => {
          panel.remove();
          resolve();
        })
        .catch((e) => {
          console.warn("voice download failed", e);
          text.textContent = MSG_FAIL;
          panel.replaceChildren(text,
            h("div", { class: "voice-panel-buttons" },
              h("button", { class: "btn", onclick: attempt }, "Riprova"),
              h("button", { class: "btn2", onclick: () => (panel.remove(), reject(e)) }, "Chiudi")));
        });
    };
    attempt();
  });
}
