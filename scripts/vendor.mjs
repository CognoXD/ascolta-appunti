// Copies the WASM runtimes the speech workers load at run time from node_modules into
// public/vendor/, so the app serves them itself and keeps working offline.
import { copyFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const out = "public/vendor";
const nm = "node_modules";

function copyAll(fromDir, toDir, filter) {
  mkdirSync(toDir, { recursive: true });
  for (const f of readdirSync(fromDir)) if (filter(f)) copyFileSync(join(fromDir, f), join(toDir, f));
}

// onnxruntime-web WASM binaries (the JS comes from the npm import, bundled by Vite).
copyAll(join(nm, "onnxruntime-web/dist"), join(out, "ort"), (f) => /^ort-wasm.*\.wasm$/.test(f));

// piper_phonemize is a classic Emscripten script; append an ES export so module workers can import it.
const piperBuild = join(nm, "@diffusionstudio/piper-wasm/build");
mkdirSync(join(out, "piper"), { recursive: true });
copyFileSync(join(piperBuild, "piper_phonemize.wasm"), join(out, "piper/piper_phonemize.wasm"));
copyFileSync(join(piperBuild, "piper_phonemize.data"), join(out, "piper/piper_phonemize.data"));
const piperJs = readFileSync(join(piperBuild, "piper_phonemize.js"), "utf8");
writeFileSync(join(out, "piper/piper_phonemize.mjs"), piperJs + "\nexport default createPiperPhonemize;\n");

// eSpeak NG (already an ES module) for Kokoro's Italian phonemes.
copyAll(join(nm, "espeak-ng/dist"), join(out, "espeak"), (f) => /^espeak-ng\.(js|wasm)$/.test(f));

console.log("vendor: runtimes copied to", out);
