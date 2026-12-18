// Copies the WASM runtimes the speech workers load at run time from node_modules into
// public/vendor/, so the app serves them itself and keeps working offline.
import { copyFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { runtimeDirs } from "./runtime-dirs.mjs";

const out = "public/vendor";
const nm = "node_modules";
const dirs = runtimeDirs();
const pub = (d) => join("public", d);

function copyAll(fromDir, toDir, filter) {
  mkdirSync(toDir, { recursive: true });
  for (const f of readdirSync(fromDir)) if (filter(f)) copyFileSync(join(fromDir, f), join(toDir, f));
}

// onnxruntime-web WASM binaries (the JS comes from the npm import, bundled by Vite).
copyAll(join(nm, "onnxruntime-web/dist"), pub(dirs.ort), (f) => /^ort-wasm.*\.wasm$/.test(f));

// piper_phonemize is a classic Emscripten script; append an ES export so module workers can import it.
const piperBuild = join(nm, "@diffusionstudio/piper-wasm/build");
mkdirSync(pub(dirs.piper), { recursive: true });
copyFileSync(join(piperBuild, "piper_phonemize.wasm"), join(pub(dirs.piper), "piper_phonemize.wasm"));
copyFileSync(join(piperBuild, "piper_phonemize.data"), join(pub(dirs.piper), "piper_phonemize.data"));
const piperJs = readFileSync(join(piperBuild, "piper_phonemize.js"), "utf8");
writeFileSync(join(pub(dirs.piper), "piper_phonemize.mjs"), piperJs + "\nexport default createPiperPhonemize;\n");

// eSpeak NG (already an ES module) for Kokoro's Italian phonemes.
copyAll(join(nm, "espeak-ng/dist"), pub(dirs.espeak), (f) => /^espeak-ng\.(js|wasm)$/.test(f));

// PDF.js character maps (CJK PDFs need them to map glyphs to text) and the 14 standard fonts.
copyAll(join(nm, "pdfjs-dist/cmaps"), join(out, "pdfjs/cmaps"), () => true);
copyAll(join(nm, "pdfjs-dist/standard_fonts"), join(out, "pdfjs/standard_fonts"), () => true);

console.log("vendor: runtimes copied to", out);
