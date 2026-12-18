// App entry point: loads settings, then routes by hash.
//   #/            library
//   #/item/<id>   "Cosa vuoi ascoltare?" (screen A)
//   #/play/<id>   read-along player (screen B)
import "./ui/styles.css";
import { initState, state } from "./app/state";
import { setupServiceWorker } from "./pwa";
import { h } from "./ui/dom";
import { addFromHandle, renderLibrary } from "./ui/library";

const root = document.getElementById("app")!;

async function route(): Promise<void> {
  const m = location.hash.match(/^#\/(item|play)\/(.+)$/);
  if (!m) return renderLibrary(root);
  // Screens A and B arrive in later tasks.
  root.replaceChildren(h("button", { class: "back", onclick: () => (location.hash = "#/") }, "← Libreria"));
}

async function start(): Promise<void> {
  await initState();
  window.addEventListener("hashchange", () => void route());
  await route();
}

// Hooks for end-to-end tests only.
if (location.search.includes("test-hooks")) {
  (window as unknown as { __ascolta: object }).__ascolta = { voice: state.voice, openHandle: addFromHandle };
}

void start();
void setupServiceWorker().catch((e) => console.warn("service worker:", e));
