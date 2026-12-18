import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { openApp } from "./helpers";

const PDF = [...readFileSync("tests/fixtures/appunti.pdf")];

/** Writes appunti.pdf into the origin private file system and adds it like the file picker would. */
async function addFixturePdf(page: Page) {
  await page.evaluate(async (bytes) => {
    const dir = await navigator.storage.getDirectory();
    const fh = await dir.getFileHandle("appunti.pdf", { create: true });
    const w = await fh.createWritable();
    await w.write(new Uint8Array(bytes));
    await w.close();
    await (window as any).__ascolta.openHandle(fh);
  }, PDF);
}

const allFiles = (page: Page) => page.getByRole("region", { name: "Tutti i file" });

test.describe("library", () => {
  test("adds a PDF and a pasted text", async ({ page }) => {
    await openApp(page, "./?test-hooks&fake-voice");
    await expect(page.getByText("ASCOLTA")).toBeVisible();
    await addFixturePdf(page);
    await expect(allFiles(page).getByRole("button", { name: "appunti", exact: true })).toBeVisible();

    await page.getByRole("button", { name: "✎ Incolla testo" }).click();
    await page.getByLabel("Testo", { exact: true }).fill("Prima riga\n\nTesto di prova.");
    await page.getByRole("button", { name: "Salva" }).click();
    await expect(allFiles(page).getByRole("button", { name: "Prima riga", exact: true })).toBeVisible();
  });

  test("a missing file can be removed", async ({ page }) => {
    await openApp(page, "./?test-hooks&fake-voice");
    await addFixturePdf(page);
    await page.evaluate(async () => (await navigator.storage.getDirectory()).removeEntry("appunti.pdf"));
    await allFiles(page).getByRole("button", { name: "appunti", exact: true }).click();
    await expect(page.getByText("File non trovato")).toBeVisible();
    await page.getByRole("button", { name: "Rimuovi", exact: true }).click();
    await expect(allFiles(page).getByRole("button", { name: "appunti", exact: true })).toHaveCount(0);
  });

  test("the chosen voice is remembered", async ({ page }) => {
    await openApp(page, "./?test-hooks&fake-voice");
    await page.getByRole("button", { name: "Impostazioni" }).click();
    await page.getByLabel(/Paola/).check();
    await page.getByRole("button", { name: "Fatto" }).click();
    await page.reload();
    await page.getByRole("button", { name: "Impostazioni" }).click();
    await expect(page.getByLabel(/Paola/)).toBeChecked();
  });

  test("asks before Chrome's permission prompt", async ({ page }) => {
    await page.addInitScript(() => {
      (FileSystemHandle.prototype as any).queryPermission = async () => "prompt";
    });
    await openApp(page, "./?test-hooks&fake-voice");
    await addFixturePdf(page);
    await allFiles(page).getByRole("button", { name: "appunti", exact: true }).click();
    await expect(page.getByText("Per leggere questo file Chrome ti chiederà il permesso")).toBeVisible();
  });
});
