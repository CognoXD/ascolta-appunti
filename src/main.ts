// App entry point: loads settings, then routes by hash.
//   #/            library
//   #/item/<id>   "Cosa vuoi ascoltare?" (screen A)
//   #/play/<id>   read-along player (screen B)
import "./ui/styles.css";
import { initState, state } from "./app/state";
import { setupServiceWorker } from "./pwa";
import { getSession, SessionError } from "./app/session";
import { showMessage } from "./ui/dialog";
import { h } from "./ui/dom";
import { addFromHandle, renderLibrary } from "./ui/library";
import { renderPicker } from "./ui/picker";

const root = document.getElementById("app")!;

async function route(): Promise<void> {
  const m = location.hash.match(/^#\/(item|play)\/(.+)$/);
  if (!m) return renderLibrary(root);
  const [, screen, id] = m;
  root.replaceChildren(h("p", { class: "s loading" }, "Apro il file…"));
  let session;
  try {
    session = await getSession(id);
  } catch (e) {
    // e.g. after a restart Chrome needs a click to allow the file again: the library asks for it.
    location.hash = "#/";
    if (e instanceof SessionError && !/permesso/.test(e.message)) await showMessage("Impossibile aprire il file", e.message);
    return;
  }
  if (!session) return void (location.hash = "#/");
  if (screen === "item") renderPicker(root, session);
  else root.replaceChildren(h("button", { class: "back", onclick: () => history.back() }, "← Indietro")); // screen B: Task 11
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
