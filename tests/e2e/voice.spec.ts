import { expect, test } from "@playwright/test";
import { openApp } from "./helpers";

test.describe("@slow real voice", () => {
  test("Riccardo speaks an Italian sentence", async ({ page }) => {
    await openApp(page, "./?test-hooks");
    const seconds = await page.evaluate(async () => {
      const { voice } = (window as any).__ascolta;
      const chunk = await voice.synth({ index: 0, blockId: 0, page: 1, text: "Ciao a tutti.", lang: "it", notice: false }, 1);
      return chunk.pcm.length / chunk.sampleRate;
    });
    expect(seconds).toBeGreaterThan(0.5);
  });

  test("Xiao Ya speaks a Chinese sentence", async ({ page }) => {
    await openApp(page, "./?test-hooks");
    const seconds = await page.evaluate(async () => {
      const { voice } = (window as any).__ascolta;
      const chunk = await voice.synth({ index: 0, blockId: 0, page: 1, text: "新的一年快到了。", lang: "zh", notice: false }, 1);
      return chunk.pcm.length / chunk.sampleRate;
    });
    expect(seconds).toBeGreaterThan(0.5);
  });

  test("an interrupted model download fails cleanly and caches nothing", async ({ page }) => {
    await page.route(/paola-medium\.onnx$/, (route) => route.abort());
    await openApp(page, "./?test-hooks");
    const result = await page.evaluate(async () => {
      const { voice } = (window as any).__ascolta;
      voice.setSettings({ voiceIt: "paola", voiceZh: "xiaoya", speed: 1, threads: 4 });
      let failed = false;
      try {
        await voice.ensure("it");
      } catch {
        failed = true;
      }
      const cache = await caches.open("ascolta-voices-v1");
      const keys = (await cache.keys()).map((r) => r.url).filter((u) => u.endsWith("paola-medium.onnx"));
      return { failed, cached: keys.length, ready: voice.isReady("it") };
    });
    expect(result).toEqual({ failed: true, cached: 0, ready: false });
  });
});
