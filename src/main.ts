// App entry point. Later tasks add the router and the screens.
import { makeEngine, VoiceManager } from "./speech/manager";
import { DEFAULT_SETTINGS } from "./speech/voices";
import { setupServiceWorker } from "./pwa";

const voice = new VoiceManager(DEFAULT_SETTINGS, makeEngine);

const root = document.getElementById("app")!;
root.textContent = "Ascolta";

// Hooks for end-to-end tests only.
if (location.search.includes("test-hooks")) {
  (window as unknown as { __ascolta: object }).__ascolta = { voice };
}

void setupServiceWorker().catch((e) => console.warn("service worker:", e));
