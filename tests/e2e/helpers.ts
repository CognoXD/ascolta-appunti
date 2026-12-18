import { expect, type Page } from "@playwright/test";

/** Waits until the page is cross-origin isolated (the first visit reloads once by itself). */
export async function waitIsolated(page: Page): Promise<void> {
  await expect
    .poll(async () => page.evaluate(() => self.crossOriginIsolated).catch(() => false), { timeout: 30_000 })
    .toBe(true);
}

/** Opens the app at `path` (relative to the base URL) and waits for the isolation reload. */
export async function openApp(page: Page, path = "./"): Promise<void> {
  await page.goto(path);
  await waitIsolated(page);
  await page.waitForLoadState("load");
}
