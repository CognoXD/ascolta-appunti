import { defineConfig, devices } from "@playwright/test";

// E2E tests run against the production build served by `vite preview`, which (like GitHub Pages)
// sends no cross-origin isolation headers of its own.
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 120_000,
  use: { baseURL: "http://localhost:4173/ascolta-appunti/", ...devices["Desktop Chrome"] },
  webServer: { command: "pnpm build && pnpm preview --port 4173 --strictPort", url: "http://localhost:4173/ascolta-appunti/", reuseExistingServer: true, timeout: 180_000 },
});
