// Throwaway voice test: Piper (VITS) Italian and Chinese voices, run with onnxruntime-web.
// Italian phonemes come from piper_phonemize (eSpeak NG) compiled to WASM. Chinese voices
// (phoneme_type "pinyin") get pinyin from pinyin-pro, split the way Piper's g2pW frontend does.
// Classic worker on purpose: these libraries are plain scripts that expect importScripts.
const ORT = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.18.0/dist/";
const PHON = "https://cdn.jsdelivr.net/npm/@diffusionstudio/piper-wasm@1.0.0/build/piper_phonemize";
const PINYIN = "https://cdn.jsdelivr.net/npm/pinyin-pro@3.29.5/dist/index.js";
const HF = "https://huggingface.co/rhasspy/piper-voices/resolve/main/";
const VOICES = {
  paola: "it/it_IT/paola/medium/it_IT-paola-medium",
  serena: "it/it_IT/serena/medium/it_IT-serena-medium",
  riccardo: "it/it_IT/riccardo/x_low/it_IT-riccardo-x_low",
  xiaoya: "zh/zh_CN/xiao_ya/medium/zh_CN-xiao_ya-medium",
  chaowen: "zh/zh_CN/chaowen/medium/zh_CN-chaowen-medium",
};
importScripts(ORT + "ort.min.js", PHON + ".js");
ort.env.wasm.wasmPaths = ORT;
// Set at load time (default 4): low-end ARM Chromebooks have 4 fast + 4 slow cores, and mixing them tends to slow ONNX down.
ort.env.wasm.numThreads = 1;

let session = null, cfg = null, phonModule = null, phonData = null;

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
    // Compiled once at load; each call only instantiates it (the build is CLI-style, one run per instance).
    instantiateWasm(imports, done) {
      WebAssembly.instantiate(phonModule, imports).then((inst) => done(inst, phonModule));
      return {};
    },
    getPreloadedPackage: () => phonData,
    locateFile: (f) => (f.endsWith(".wasm") ? PHON + ".wasm" : f.endsWith(".data") ? PHON + ".data" : f),
  });
  mod.callMain(["-l", cfg.espeak.voice, "--input", JSON.stringify([{ text }]), "--espeak_data", "/espeak-ng-data"]);
  return { ids, phonemes };
}

// ---- Chinese (pinyin) front end, mirroring piper_tts/phonemize_chinese.py ----
const INITIALS = ["zh", "ch", "sh", "b", "p", "m", "f", "d", "t", "n", "l", "g", "k", "h", "j", "q", "x", "r", "z", "c", "s", "y", "w"];
const GROUP_END = new Set(["1", "2", "3", "4", "5", "。", "？", "！", ".", "?", "!", "—", "…", "、", "，", "：", "；", ",", ":", ";", " "]);
const ZH_DIGITS = "零一二三四五六七八九";
function zhInt(n) { // 0 … 99999999
  n = Number(n);
  if (n === 0) return "零";
  const four = (x) => {
    let out = "", zero = false;
    [[1000, "千"], [100, "百"], [10, "十"], [1, ""]].forEach(([u, name]) => {
      const d = Math.floor(x / u) % 10;
      if (d) { if (zero) out += "零"; out += ZH_DIGITS[d] + name; zero = false; } else if (out) zero = true;
    });
    return out;
  };
  const hi = Math.floor(n / 10000), lo = n % 10000;
  let s = (hi ? four(hi) + "万" + (lo && lo < 1000 ? "零" : "") : "") + (lo ? four(lo) : "");
  return s.replace(/^一十/, "十");
}
const zhNumber = (str) => {
  const [a, b] = str.split(".");
  return (a.length > 8 ? [...a].map((d) => ZH_DIGITS[d]).join("") : zhInt(a)) + (b ? "点" + [...b].map((d) => ZH_DIGITS[d]).join("") : "");
};

function pinyinPhonemize(text) {
  if (!self.pinyinPro) importScripts(PINYIN);
  text = text.replace(/[“”"「」『』《》]/g, "")
    .replace(/(\d+(?:\.\d+)?)\s*[%％]/g, (m, n) => "百分之" + zhNumber(n))
    .replace(/\d+(?:\.\d+)?/g, (m) => zhNumber(m));
  const items = pinyinPro.pinyin(text, { toneType: "num", type: "array", v: true, toneSandhi: false, nonZh: "spaced" });
  const map = cfg.phoneme_id_map, out = [];
  for (const it of items) {
    const m = /^([a-zv]+?)([0-5])$/.exec(it);
    if (m) {
      const base = m[1], tone = m[2] === "0" ? "5" : m[2];
      const ini = INITIALS.find((c) => base.startsWith(c)) || "";
      const fin = base.slice(ini.length);
      if (map[fin]) { out.push(ini || "Ø", fin, tone); continue; }
    }
    for (const ch of it) if (map[ch] && ch !== " ") out.push(ch); // punctuation only; skip Latin words
  }
  const ids = [...map["^"]];
  for (const p of out) { if (!map[p]) continue; ids.push(...map[p]); if (GROUP_END.has(p)) ids.push(...map["_"]); }
  ids.push(...map["$"]);
  return { ids, phonemes: out.join(" ").replace(/ ([1-5])/g, "$1") };
}

async function synth(text, speed) {
  const t0 = performance.now();
  const { ids, phonemes } = cfg.phoneme_type === "pinyin" ? pinyinPhonemize(text) : await phonemize(text);
  const t1 = performance.now();
  const inf = cfg.inference;
  const feeds = {
    input: new ort.Tensor("int64", BigInt64Array.from(ids, BigInt), [1, ids.length]),
    input_lengths: new ort.Tensor("int64", BigInt64Array.from([BigInt(ids.length)]), [1]),
    scales: new ort.Tensor("float32", Float32Array.from([inf.noise_scale, inf.length_scale / speed, inf.noise_w]), [3]),
  };
  if (cfg.num_speakers > 1) feeds.sid = new ort.Tensor("int64", BigInt64Array.from([0n]), [1]);
  const out = await session.run(feeds);
  const pcm = new Float32Array(out.output.data);
  return { pcm, phonemes, phonMs: t1 - t0, genMs: performance.now() - t1 };
}

self.onmessage = async ({ data }) => {
  try {
    if (data.type === "load") {
      const t0 = performance.now(), path = HF + VOICES[data.voice];
      if (!VOICES[data.voice]) throw new Error(`Voce sconosciuta "${data.voice}": ricarica la pagina con Ctrl+Shift+R.`);
      const res = await fetch(path + ".onnx.json");
      if (!res.ok) throw new Error(`Non riesco a scaricare la voce (errore ${res.status}). Controlla la connessione e ricarica la pagina.`);
      cfg = await res.json();
      const pinyin = cfg.phoneme_type === "pinyin";
      const [model, w, d] = await Promise.all([
        fetchCached(path + ".onnx", "voce"),
        pinyin ? null : fetchCached(PHON + ".wasm", "pronuncia (wasm)"),
        pinyin ? null : fetchCached(PHON + ".data", "pronuncia (dati)"),
      ]);
      if (pinyin) importScripts(PINYIN);
      else { phonData = d; phonModule = await WebAssembly.compile(w); }
      ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(data.threads || 4, navigator.hardwareConcurrency || 4) : 1;
      session = await ort.InferenceSession.create(model, { executionProviders: ["wasm"] });
      const t1 = performance.now();
      self.postMessage({ type: "progress", p: { status: "warmup" } });
      await synth(pinyin ? "好的。" : "Pronto.", 1); // warm-up: the first run of a session is always the slowest
      self.postMessage({ type: "ready", ms: performance.now() - t0, warmMs: performance.now() - t1, threads: ort.env.wasm.numThreads });
    } else if (data.type === "gen") {
      const r = await synth(data.text, data.speed);
      self.postMessage({ type: "audio", id: data.id, run: data.run, rate: cfg.audio.sample_rate, ...r }, [r.pcm.buffer]);
    }
  } catch (e) {
    self.postMessage({ type: "error", message: String((e && e.stack) || e) });
  }
};
