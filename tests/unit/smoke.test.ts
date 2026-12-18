import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { RUNTIME_DIRS } from "../../src/speech/runtime";

describe("vendored runtimes", () => {
  it("exposes piper_phonemize as an ES module", () => {
    const src = readFileSync(`public/${RUNTIME_DIRS.piper}piper_phonemize.mjs`, "utf8");
    expect(src.trimEnd().endsWith("export default createPiperPhonemize;")).toBe(true);
  });
  it("ships the threaded onnxruntime WASM", () => {
    expect(existsSync(`public/${RUNTIME_DIRS.ort}ort-wasm-simd-threaded.wasm`)).toBe(true);
  });
});
