import { readFileSync } from "node:fs";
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

const PDF = [...readFileSync("tests/fixtures/appunti.pdf")];

/** Writes appunti.pdf into the origin private file system and adds it like the file picker would. */
export async function addFixturePdf(page: Page) {
  await page.evaluate(async (bytes) => {
    const dir = await navigator.storage.getDirectory();
    const fh = await dir.getFileHandle("appunti.pdf", { create: true });
    const w = await fh.createWritable();
    await w.write(new Uint8Array(bytes));
    await w.close();
    await (window as any).__ascolta.openHandle(fh);
  }, PDF);
}
