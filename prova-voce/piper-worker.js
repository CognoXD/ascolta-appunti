// Throwaway voice test: Piper (VITS) Italian voices, run with onnxruntime-web.
// Phonemes come from piper_phonemize (eSpeak NG) compiled to WASM. Classic worker on purpose:
// both libraries are plain scripts that expect importScripts.
const ORT = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.18.0/dist/";
const PHON = "https://cdn.jsdelivr.net/npm/@diffusionstudio/piper-wasm@1.0.0/build/piper_phonemize";
const HF = "https://huggingface.co/rhasspy/piper-voices/resolve/main/it/it_IT/";
const VOICES = {
  paola: "paola/medium/it_IT-paola-medium",
  serena: "serena/medium/it_IT-serena-medium",
  riccardo: "riccardo/x_low/it_IT-riccardo-x_low",
};
importScripts(ORT + "ort.min.js", PHON + ".js");
ort.env.wasm.wasmPaths = ORT;
ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(navigator.hardwareConcurrency || 4, 8) : 1;

let session = null, cfg = null, phonWasm = null, phonData = null;

// Download with progress, kept in the Cache API so the second visit is offline and instant.
async function fetchCached(url, label) {
  const cache = await caches.open("prova-voce-piper").catch(() => null);
  const hit = cache && (await cache.match(url));
  if (hit) return hit.arrayBuffer();
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Download fallito (${res.status}): ${label}`);
  const total = +res.headers.get("content-length") || 0;
  const reader = res.body.getReader(), parts = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value); loaded += value.length;
    self.postMessage({ type: "progress", p: { status: "progress", file: label, loaded, total: total || loaded } });
  }
  const buf = new Uint8Array(loaded); let o = 0;
  for (const p of parts) { buf.set(p, o); o += p.length; }
  if (cache) await cache.put(url, new Response(buf)).catch(() => {});
  return buf.buffer;
}

async function phonemize(text) {
  let ids = [], phonemes = "";
  const mod = await createPiperPhonemize({
    print: (line) => {
      try { const j = JSON.parse(line); ids = ids.concat(j.phoneme_ids || []); if (j.phonemes) phonemes += [].concat(j.phonemes).join(""); } catch {}
    },
    printErr: () => {},
    wasmBinary: phonWasm,
    getPreloadedPackage: () => phonData,
    locateFile: (f) => (f.endsWith(".wasm") ? PHON + ".wasm" : f.endsWith(".data") ? PHON + ".data" : f),
  });
  mod.callMain(["-l", cfg.espeak.voice, "--input", JSON.stringify([{ text }]), "--espeak_data", "/espeak-ng-data"]);
  return { ids, phonemes };
}

self.onmessage = async ({ data }) => {
  try {
    if (data.type === "load") {
      const t0 = performance.now(), path = HF + VOICES[data.voice];
      const [json, model, w, d] = await Promise.all([
        fetch(path + ".onnx.json").then((r) => r.json()),
        fetchCached(path + ".onnx", "voce"),
        fetchCached(PHON + ".wasm", "pronuncia (wasm)"),
        fetchCached(PHON + ".data", "pronuncia (dati)"),
      ]);
      cfg = json; phonWasm = w; phonData = d;
      session = await ort.InferenceSession.create(model, { executionProviders: ["wasm"] });
      self.postMessage({ type: "ready", ms: performance.now() - t0, threads: ort.env.wasm.numThreads });
    } else if (data.type === "gen") {
      const t0 = performance.now();
      const { ids, phonemes } = await phonemize(data.text);
      const t1 = performance.now();
      const inf = cfg.inference;
      const feeds = {
        input: new ort.Tensor("int64", BigInt64Array.from(ids, BigInt), [1, ids.length]),
        input_lengths: new ort.Tensor("int64", BigInt64Array.from([BigInt(ids.length)]), [1]),
        scales: new ort.Tensor("float32", Float32Array.from([inf.noise_scale, inf.length_scale / data.speed, inf.noise_w]), [3]),
      };
      if (cfg.num_speakers > 1) feeds.sid = new ort.Tensor("int64", BigInt64Array.from([0n]), [1]);
      const out = await session.run(feeds);
      const pcm = new Float32Array(out.output.data);
      const t2 = performance.now();
      self.postMessage({ type: "audio", id: data.id, run: data.run, phonemes, pcm, rate: cfg.audio.sample_rate,
        phonMs: t1 - t0, genMs: t2 - t1 }, [pcm.buffer]);
    }
  } catch (e) {
    self.postMessage({ type: "error", message: String((e && e.stack) || e) });
  }
};
