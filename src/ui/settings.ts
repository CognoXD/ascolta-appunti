// Settings: voices, speed and (under "Avanzate") the number of CPU threads.
import { state, updateSettings } from "../app/state";
import type { Lang, Settings, VoiceId } from "../model/types";
import { KOKORO_SLOW_LABEL, VOICES } from "../speech/voices";
import { showDialog } from "./dialog";
import { h } from "./dom";

const THREADS = [1, 2, 4, 6, 8];
const speedLabel = (v: number) => `${v.toFixed(2).replace(".", ",")}×`;

function voiceChoices(lang: Lang, legend: string, key: "voiceIt" | "voiceZh"): HTMLElement {
  const ids = (Object.keys(VOICES) as VoiceId[]).filter((id) => VOICES[id].lang === lang);
  return h("fieldset", {}, h("legend", {}, legend),
    ...ids.map((id) => {
      const v = VOICES[id];
      const input = h("input", {
        type: "radio",
        name: key,
        value: id,
        checked: state.settings[key] === id,
        onchange: () => void save({ [key]: id }),
      });
      return h("label", { class: "choice" }, input,
        h("span", {}, `${v.label} `, h("small", {}, `${v.sizeMB} MB${v.engine === "kokoro" ? ` · ${KOKORO_SLOW_LABEL}` : ""}`)));
    }),
  );
}

// Saves run in order; closing the panel waits for the last one.
let pending: Promise<void> = Promise.resolve();
const save = (change: Partial<Settings>) => (pending = pending.then(() => updateSettings({ ...state.settings, ...change })));

export async function openSettings(): Promise<void> {
  const out = h("output", {}, speedLabel(state.settings.speed));
  const speed = h("input", {
    type: "range", min: "0.75", max: "1.5", step: "0.05", value: String(state.settings.speed),
    oninput: () => (out.textContent = speedLabel(Number(speed.value))),
    onchange: () => void save({ speed: Number(speed.value) }),
  });
  const threads = h("select", { onchange: () => void save({ threads: Number(threads.value) }) },
    ...THREADS.map((n) => h("option", { value: String(n), selected: state.settings.threads === n }, String(n))));
  const body = h("div", {},
    voiceChoices("it", "Voce italiana", "voiceIt"),
    voiceChoices("zh", "Voce cinese", "voiceZh"),
    h("label", { class: "field" }, "Velocità ", out, speed),
    h("details", {}, h("summary", {}, "Avanzate"),
      h("label", { class: "field" }, "Thread CPU", threads)),
  );
  await showDialog({ title: "Impostazioni", body, buttons: [{ id: "done", label: "Fatto", primary: true }], onChoose: () => pending.then(() => true) });
}
