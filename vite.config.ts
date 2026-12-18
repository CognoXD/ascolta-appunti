/// <reference types="vitest/config" />
import { defineConfig } from "vite";

// Cross-origin isolation lets onnxruntime-web use several threads. Only the dev server sends
// these headers: `vite preview` mirrors GitHub Pages (no custom headers), where the service
// worker adds them instead.
const isolation = {
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Embedder-Policy": "credentialless",
};

export default defineConfig({
  base: "/ascolta-appunti/",
  worker: { format: "es" },
  server: { headers: isolation },
  test: { include: ["tests/unit/**/*.test.ts"], environment: "node" },
});
