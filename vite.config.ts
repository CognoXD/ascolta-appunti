/// <reference types="vitest/config" />
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { defineConfig, type Plugin } from "vite";
import { runtimeDirs } from "./scripts/runtime-dirs.mjs";

// Cross-origin isolation lets onnxruntime-web use several threads. Only the dev server sends
// these headers: `vite preview` mirrors GitHub Pages (no custom headers), where the service
// worker adds them instead.
const isolation = {
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Embedder-Policy": "credentialless",
};

// Not precached: the voice-test spike, and the large runtimes the service worker caches on
// first use (vendor/ort-*, vendor/piper-*, vendor/espeak-*, any .wasm). PDF.js assets are small and precached.
const LAZY = /^vendor\/(ort|piper|espeak)-[^/]+\/|\.wasm$/;
const NOT_PRECACHED = /^(prova-voce\/|sw\.js$|precache\.json$)/;

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

/** Writes dist/precache.json and inlines it into dist/sw.js, so any content change updates the worker. */
function precache(): Plugin {
  let outDir = "dist";
  return {
    name: "ascolta-precache",
    apply: "build",
    configResolved(c) {
      outDir = c.build.outDir;
    },
    closeBundle() {
      const swPath = join(outDir, "sw.js");
      if (!existsSync(swPath)) return;
      const all = walk(outDir)
        .map((p) => relative(outDir, p).split("\\").join("/"))
        .filter((f) => !NOT_PRECACHED.test(f))
        .sort();
      const files = all.filter((f) => !LAZY.test(f));
      const lazy = all.filter((f) => LAZY.test(f)); // the SW drops cached runtime files not in this list
      const hash = createHash("sha256");
      for (const f of files) hash.update(f).update(readFileSync(join(outDir, f)));
      for (const f of lazy) hash.update(f);
      const manifest = { hash: hash.digest("hex").slice(0, 12), files, lazy };
      writeFileSync(join(outDir, "precache.json"), JSON.stringify(manifest, null, 1));
      const sw = readFileSync(swPath, "utf8");
      const placeholder = /(["'`])__PRECACHE_MANIFEST__\1/;
      if (!placeholder.test(sw)) throw new Error("sw.js: precache placeholder not found");
      writeFileSync(swPath, sw.replace(placeholder, () => JSON.stringify(JSON.stringify(manifest))));
    },
  };
}

export default defineConfig({
  base: "/ascolta-appunti/",
  worker: { format: "es" },
  define: { __RUNTIME_DIRS__: JSON.stringify(runtimeDirs()) },
  server: { headers: isolation },
  preview: { headers: {} }, // `preview` would otherwise inherit server.headers
  build: {
    rolldownOptions: {
      input: { main: "index.html", sw: "src/sw.ts" },
      output: { entryFileNames: (chunk) => (chunk.name === "sw" ? "sw.js" : "assets/[name]-[hash].js") },
    },
  },
  plugins: [precache()],
  test: { include: ["tests/unit/**/*.test.ts"], environment: "node" },
});
