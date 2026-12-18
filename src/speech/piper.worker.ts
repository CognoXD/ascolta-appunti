// Piper speech worker. Italian voices take eSpeak NG phonemes from piper_phonemize (WASM);
// Chinese voices (phoneme_type "pinyin") use the pinyin front end.
import * as ort from "onnxruntime-web";
import type { VoiceId } from "../model/types";
import { fetchCached } from "./cache";
import { RUNTIME_DIRS } from "./runtime";
import { keepKnownIds } from "./phonemeIds";
import { pinyinToIds } from "./pinyin";
import { PIPER_BASE, VOICES, type WorkerIn, type WorkerOut } from "./voices";

const BASE = import.meta.env.BASE_URL;
const PHON = `${BASE}${RUNTIME_DIRS.piper}piper_phonemize`;

interface PiperConfig {
  phoneme_type?: string;
  espeak: { voice: string };
  audio: { sample_rate: number };
  inference: { noise_scale: number; length_scale: number; noise_w: number };
  num_speakers: number;
  phoneme_id_map: Record<string, number[]>;
}

// This Emscripten build only recognises classic workers (importScripts); module workers may lack it.
const scope = self as unknown as { importScripts?: unknown };
if (typeof scope.importScripts !== "function") scope.importScripts = () => { throw new Error("importScripts unavailable"); };

let cfg: PiperConfig;
let session: ort.InferenceSession;
let phonModule: WebAssembly.Module | null = null;
let phonData: ArrayBuffer | null = null;
let createPhonemizer: ((opts: object) => Promise<{ callMain(args: string[]): void }>) | null = null;

const post = (msg: WorkerOut, transfer: Transferable[] = []) => self.postMessage(msg, { transfer });

async function espeakIds(text: string): Promise<number[]> {
  let ids: number[] = [];
  const mod = await createPhonemizer!({
    print: (line: string) => {
      try {
        ids = ids.concat(keepKnownIds(JSON.parse(line).phoneme_ids ?? [], cfg.phoneme_id_map));
      } catch {
        /* not a JSON line */
      }
    },
    printErr: () => {},
    // Compiled once at load; each call only instantiates it (the build runs main() once per instance).
    instantiateWasm(imports: WebAssembly.Imports, done: (i: WebAssembly.Instance, m: WebAssembly.Module) => void) {
      WebAssembly.instantiate(phonModule!, imports).then((inst) => done(inst, phonModule!));
      return {};
    },
    getPreloadedPackage: () => phonData,
    locateFile: (f: string) => (f.endsWith(".data") ? `${PHON}.data` : f.endsWith(".wasm") ? `${PHON}.wasm` : f),
  });
  mod.callMain(["-l", cfg.espeak.voice, "--input", JSON.stringify([{ text }]), "--espeak_data", "/espeak-ng-data"]);
  return ids;
}

async function synth(text: string, speed: number) {
  const ids = cfg.phoneme_type === "pinyin" ? pinyinToIds(text, cfg.phoneme_id_map).ids : await espeakIds(text);
  const inf = cfg.inference;
  const feeds: Record<string, ort.Tensor> = {
    input: new ort.Tensor("int64", BigInt64Array.from(ids, (n) => BigInt(n)), [1, ids.length]),
    input_lengths: new ort.Tensor("int64", BigInt64Array.from([BigInt(ids.length)]), [1]),
    scales: new ort.Tensor("float32", Float32Array.from([inf.noise_scale, inf.length_scale / speed, inf.noise_w]), [3]),
  };
  if (cfg.num_speakers > 1) feeds.sid = new ort.Tensor("int64", BigInt64Array.from([0n]), [1]);
  const out = await session.run(feeds);
  return new Float32Array(out.output.data as Float32Array);
}

async function load(voice: VoiceId, threads: number) {
  const info = VOICES[voice];
  const url = PIPER_BASE + info.path;
  cfg = JSON.parse(new TextDecoder().decode(await fetchCached(url + ".onnx.json")));
  const pinyin = cfg.phoneme_type === "pinyin";
  const [model, wasm, data] = await Promise.all([
    fetchCached(url + ".onnx", (loaded, total) => post({ type: "progress", loaded, total })),
    pinyin ? null : fetch(`${PHON}.wasm`).then((r) => r.arrayBuffer()),
    pinyin ? null : fetch(`${PHON}.data`).then((r) => r.arrayBuffer()),
  ]);
  if (!pinyin) {
    createPhonemizer = (await import(/* @vite-ignore */ `${PHON}.mjs`)).default;
    phonModule = await WebAssembly.compile(wasm!);
    phonData = data;
  }
  ort.env.wasm.wasmPaths = `${BASE}${RUNTIME_DIRS.ort}`;
  ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.max(1, Math.min(threads, navigator.hardwareConcurrency || threads)) : 1;
  session = await ort.InferenceSession.create(model, { executionProviders: ["wasm"] });
  await synth(pinyin ? "好的。" : "Pronto.", 1); // warm-up: a session's first run is the slowest
}

self.onmessage = async (e: MessageEvent<WorkerIn>) => {
  const msg = e.data;
  if (msg.type === "load") {
    try {
      await load(msg.voice, msg.threads);
      post({ type: "ready" });
    } catch (err) {
      post({ type: "error", message: String((err as Error)?.message ?? err) });
    }
  } else {
    try {
      const pcm = await synth(msg.text, msg.speed);
      post({ type: "audio", id: msg.id, pcm, sampleRate: cfg.audio.sample_rate }, [pcm.buffer]);
    } catch (err) {
      post({ type: "error", id: msg.id, message: String((err as Error)?.message ?? err) });
    }
  }
};
