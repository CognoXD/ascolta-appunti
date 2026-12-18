// Kokoro speech worker (optional, Italian only). kokoro-js only accepts English voices in
// generate(), so Italian phonemes come from eSpeak NG and go through generate_from_ids().
import { KokoroTTS } from "kokoro-js";
import type { VoiceId } from "../model/types";
import { RUNTIME_DIRS } from "./runtime";
import { KOKORO_MODEL, VOICES, type WorkerIn, type WorkerOut } from "./voices";

const BASE = import.meta.env.BASE_URL;
const ESPEAK = `${BASE}${RUNTIME_DIRS.espeak}espeak-ng`;
// Same substitutions Kokoro's Python pipeline (misaki EspeakG2P) applies to eSpeak output.
const E2M: [string, string][] = [["t^ʃ", "ʧ"], ["d^ʒ", "ʤ"], ["t^s", "ʦ"], ["d^z", "ʣ"], ["a^ɪ", "I"], ["a^ʊ", "W"], ["e^ɪ", "A"], ["o^ʊ", "O"], ["ə^ʊ", "Q"], ["s^s", "S"], ["ɔ^ɪ", "Y"]];

const scope = self as unknown as { importScripts?: unknown };
if (typeof scope.importScripts !== "function") scope.importScripts = () => { throw new Error("importScripts unavailable"); };

let tts: KokoroTTS;
let voiceId = "if_sara";
let espeakModule: WebAssembly.Module;
let ESpeakNg: (opts: object) => Promise<{ FS: { readFile(p: string, o: { encoding: "utf8" }): string } }>;

const post = (msg: WorkerOut, transfer: Transferable[] = []) => self.postMessage(msg, { transfer });

async function phonemize(sentence: string): Promise<string> {
  const end = (sentence.match(/[.!?…]+\s*$/) ?? ["."])[0].trim();
  const es = await ESpeakNg({
    arguments: ["--phonout", "out", "-q", "-b", "1", "--ipa", "--tie=^", "-v", "it", sentence],
    print() {},
    printErr() {},
    instantiateWasm(imports: WebAssembly.Imports, done: (i: WebAssembly.Instance, m: WebAssembly.Module) => void) {
      WebAssembly.instantiate(espeakModule, imports).then((inst) => done(inst, espeakModule));
      return {};
    },
  });
  let ps = es.FS.readFile("out", { encoding: "utf8" }).split(/\n+/).map((s) => s.trim()).filter(Boolean).join(", ");
  for (const [a, b] of E2M) ps = ps.replaceAll(a, b);
  return ps.replaceAll("^", "").replaceAll("-", "") + end;
}

async function load(voice: VoiceId) {
  voiceId = VOICES[voice].kokoroId!;
  const files = new Map<string, [number, number]>();
  const [mod, model, wasm] = await Promise.all([
    import(/* @vite-ignore */ `${ESPEAK}.js`),
    KokoroTTS.from_pretrained(KOKORO_MODEL, {
      dtype: "q8",
      device: "wasm",
      progress_callback: (p: { status: string; file?: string; loaded?: number; total?: number }) => {
        if (p.status !== "progress" || !p.file || !p.total) return;
        files.set(p.file, [p.loaded ?? 0, p.total]);
        let loaded = 0;
        let total = 0;
        files.forEach(([l, t]) => ((loaded += l), (total += t)));
        post({ type: "progress", loaded, total });
      },
    }),
    fetch(`${ESPEAK}.wasm`).then((r) => r.arrayBuffer()),
  ]);
  ESpeakNg = mod.default;
  tts = model;
  espeakModule = await WebAssembly.compile(wasm);
  await synth("Pronto.", 1);
}

async function synth(text: string, speed: number) {
  const { input_ids } = tts.tokenizer(await phonemize(text), { truncation: true });
  const audio = await tts.generate_from_ids(input_ids, { voice: voiceId as never, speed });
  return { pcm: new Float32Array(audio.audio), sampleRate: audio.sampling_rate };
}

self.onmessage = async (e: MessageEvent<WorkerIn>) => {
  const msg = e.data;
  if (msg.type === "load") {
    try {
      await load(msg.voice);
      post({ type: "ready" });
    } catch (err) {
      post({ type: "error", message: String((err as Error)?.message ?? err) });
    }
  } else {
    try {
      const { pcm, sampleRate } = await synth(msg.text, msg.speed);
      post({ type: "audio", id: msg.id, pcm, sampleRate }, [pcm.buffer]);
    } catch (err) {
      post({ type: "error", id: msg.id, message: String((err as Error)?.message ?? err) });
    }
  }
};
