// Folders (under public/) of the WASM runtimes, named after their package versions. The service
// worker caches these files forever, so a new version must get a new path.
import { readFileSync } from "node:fs";

const version = (pkg) => JSON.parse(readFileSync(`node_modules/${pkg}/package.json`, "utf8")).version;

export function runtimeDirs() {
  return {
    ort: `vendor/ort-${version("onnxruntime-web")}/`,
    piper: `vendor/piper-${version("@diffusionstudio/piper-wasm")}/`,
    espeak: `vendor/espeak-${version("espeak-ng")}/`,
  };
}
