import { expect, test } from "@playwright/test";
import { openApp } from "./helpers";

test.describe("offline", () => {
  test("the service worker isolates the page and the app opens offline", async ({ page, context }) => {
    await openApp(page);
    await page.evaluate(() => navigator.serviceWorker.ready);
    await context.setOffline(true);
    await page.reload();
    await expect(page.getByText("Ascolta").first()).toBeVisible();
    expect(await page.evaluate(() => self.crossOriginIsolated)).toBe(true);
  });
});

test.describe("@slow offline", () => {
  test("Piper runs multi-threaded once isolated", async ({ page, context }) => {
    const wasm: string[] = [];
    context.on("request", (r) => {
      if (/\/vendor\/ort-[^/]+\//.test(r.url())) wasm.push(r.url().split("/").pop()!);
    });
    await openApp(page, "./?test-hooks");
    const seconds = await page.evaluate(async () => {
      const { voice } = (window as any).__ascolta;
      const chunk = await voice.synth({ index: 0, blockId: 0, page: 1, text: "Ciao a tutti.", lang: "it", notice: false }, 1);
      return chunk.pcm.length / chunk.sampleRate;
    });
    expect(seconds).toBeGreaterThan(0.5);
    expect(wasm).toContain("ort-wasm-simd-threaded.wasm");
  });
});
