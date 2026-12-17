// Throwaway voice test: Kokoro (kokoro-js) + Italian phonemes from eSpeak NG (espeak-ng WASM build).
import { KokoroTTS } from "https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/dist/kokoro.web.js";
// This Emscripten build only recognises classic workers (importScripts); module workers have none.
if (typeof importScripts !== "function") self.importScripts = () => { throw new Error("importScripts unavailable"); };
const espeakImport = import("https://cdn.jsdelivr.net/npm/espeak-ng@1.0.2/dist/espeak-ng.js").then((m) => m.default);

const ESPEAK_WASM = "https://cdn.jsdelivr.net/npm/espeak-ng@1.0.2/dist/espeak-ng.wasm";
// Same post-processing Kokoro's Python pipeline (misaki EspeakG2P) applies to eSpeak output.
const E2M = [["t^ʃ", "ʧ"], ["d^ʒ", "ʤ"], ["t^s", "ʦ"], ["d^z", "ʣ"], ["a^ɪ", "I"], ["a^ʊ", "W"],
  ["e^ɪ", "A"], ["o^ʊ", "O"], ["ə^ʊ", "Q"], ["s^s", "S"], ["ɔ^ɪ", "Y"]];

let tts = null;
let espeakModule = null; // compiled once, instantiated per call (the build is CLI-style)

async function phonemizeIt(sentence) {
  const end = (sentence.match(/[.!?…]+\s*$/) || ["."])[0].trim();
  const ESpeakNg = await espeakImport;
  const es = await ESpeakNg({
    arguments: ["--phonout", "out", "-q", "-b", "1", "--ipa", "--tie=^", "-v", "it", sentence],
    print() {}, printErr() {},
    instantiateWasm(imports, done) {
      WebAssembly.instantiate(espeakModule, imports).then((inst) => done(inst, espeakModule));
      return {};
    },
  });
  let ps = es.FS.readFile("out", { encoding: "utf8" })
    .split(/\n+/).map((s) => s.trim()).filter(Boolean).join(", ");
  for (const [a, b] of E2M) ps = ps.replaceAll(a, b);
  return ps.replaceAll("^", "").replaceAll("-", "") + end;
}

self.onmessage = async ({ data }) => {
  try {
    if (data.type === "load") {
      const t0 = performance.now();
      const [mod] = await Promise.all([
        WebAssembly.compileStreaming(fetch(ESPEAK_WASM)),
        KokoroTTS.from_pretrained("onnx-community/Kokoro-82M-v1.0-ONNX", {
          dtype: data.dtype, device: data.device,
          progress_callback: (p) => self.postMessage({ type: "progress", p }),
        }).then((m) => (tts = m)),
      ]);
      espeakModule = mod;
      self.postMessage({ type: "ready", ms: performance.now() - t0 });
    } else if (data.type === "gen") {
      const t0 = performance.now();
      const phonemes = await phonemizeIt(data.text);
      const t1 = performance.now();
      const { input_ids } = tts.tokenizer(phonemes, { truncation: true });
      const audio = await tts.generate_from_ids(input_ids, { voice: data.voice, speed: data.speed });
      const t2 = performance.now();
      const pcm = audio.audio;
      self.postMessage({ type: "audio", id: data.id, run: data.run, phonemes, pcm, rate: audio.sampling_rate,
        phonMs: t1 - t0, genMs: t2 - t1 }, [pcm.buffer]);
    }
  } catch (e) {
    self.postMessage({ type: "error", message: String(e && e.stack || e) });
  }
};
