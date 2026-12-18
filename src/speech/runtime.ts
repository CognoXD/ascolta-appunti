// Versioned runtime folders, injected at build time by vite.config.ts (see scripts/runtime-dirs.mjs).
declare const __RUNTIME_DIRS__: { ort: string; piper: string; espeak: string };

export const RUNTIME_DIRS = __RUNTIME_DIRS__;
