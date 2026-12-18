import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("vendored runtimes", () => {
  it("exposes piper_phonemize as an ES module", () => {
    const src = readFileSync("public/vendor/piper/piper_phonemize.mjs", "utf8");
    expect(src.trimEnd().endsWith("export default createPiperPhonemize;")).toBe(true);
  });
  it("ships the threaded onnxruntime WASM", () => {
    expect(existsSync("public/vendor/ort/ort-wasm-simd-threaded.wasm")).toBe(true);
  });
});
