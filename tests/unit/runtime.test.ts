import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { RUNTIME_DIRS } from "../../src/speech/runtime";

const version = (pkg: string) => JSON.parse(readFileSync(`node_modules/${pkg}/package.json`, "utf8")).version as string;

// The service worker caches these files forever, so their folders must change whenever the
// package version does (otherwise new glue code would meet old WASM after an update).
describe("versioned runtime folders", () => {
  it("names each runtime folder after its package version", () => {
    expect(RUNTIME_DIRS.ort).toBe(`vendor/ort-${version("onnxruntime-web")}/`);
    expect(RUNTIME_DIRS.piper).toBe(`vendor/piper-${version("@diffusionstudio/piper-wasm")}/`);
    expect(RUNTIME_DIRS.espeak).toBe(`vendor/espeak-${version("espeak-ng")}/`);
  });
  it("is where the vendor script puts the files", () => {
    expect(existsSync(`public/${RUNTIME_DIRS.ort}ort-wasm-simd-threaded.wasm`)).toBe(true);
    expect(existsSync(`public/${RUNTIME_DIRS.piper}piper_phonemize.mjs`)).toBe(true);
    expect(existsSync(`public/${RUNTIME_DIRS.espeak}espeak-ng.wasm`)).toBe(true);
  });
});
