import { expect, test, type Page } from "@playwright/test";
import { addFixturePdf, openApp } from "./helpers";

const storedSelectionMode = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<string | undefined>((resolve) => {
        const open = indexedDB.open("ascolta");
        open.onsuccess = () => {
          const req = open.result.transaction("items").objectStore("items").getAll();
          req.onsuccess = () => resolve(req.result.find((i: { kind: string }) => i.kind === "pdf")?.selection?.mode);
        };
      }),
  );

test.describe("picker", () => {
  test("chooses pages or sections and remembers the choice", async ({ page }) => {
    await openApp(page, "./?test-hooks&fake-voice");
    await addFixturePdf(page);
    await page.getByRole("button", { name: "appunti", exact: true }).click();
    await expect(page.getByText("Cosa vuoi ascoltare?")).toBeVisible();
    await expect(page.getByText(/3 pagine/)).toBeVisible();

    await page.getByRole("button", { name: "Sezioni" }).click();
    await expect(page.getByLabel(/Capitolo uno/)).toBeVisible();
    await expect(page.getByLabel(/La crescita 1848-1873/)).toBeVisible();

    const estimate = page.getByTestId("estimate");
    const seconds = async () => {
      const t = (await estimate.textContent()) ?? "";
      const m = t.match(/~(\d+) (s|min)/);
      return m ? Number(m[1]) * (m[2] === "min" ? 60 : 1) : NaN;
    };
    await page.getByRole("button", { name: "Tutto", exact: true }).click();
    const all = await seconds();
    await page.getByRole("button", { name: "Pagine…" }).click();
    await page.getByLabel("da pagina", { exact: true }).fill("2");
    await page.getByLabel("a pagina", { exact: true }).fill("3");
    await expect.poll(seconds).toBeLessThan(all);

    // The selection is saved asynchronously: wait until IndexedDB has it before reloading.
    await expect.poll(() => storedSelectionMode(page)).toBe("pages");
    await page.reload();
    await expect(page.getByRole("button", { name: "Pagine…" })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByLabel("da pagina", { exact: true })).toHaveValue("2");
    await expect(page.getByLabel("a pagina", { exact: true })).toHaveValue("3");
  });

  test("text without headings has no Sezioni choice", async ({ page }) => {
    await openApp(page, "./?test-hooks&fake-voice");
    await page.getByRole("button", { name: "✎ Incolla testo" }).click();
    await page.getByLabel("Titolo").fill("Nota");
    await page.getByLabel("Testo", { exact: true }).fill("Testo di prova. Seconda frase del testo.");
    await page.getByRole("button", { name: "Salva" }).click();
    await page.getByRole("button", { name: "Nota", exact: true }).click();
    await expect(page.getByText("Cosa vuoi ascoltare?")).toBeVisible();
    await expect(page.getByRole("button", { name: "Tutto", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Sezioni" })).toHaveCount(0);
  });

  test("going back while a file is still opening stays on the library", async ({ page }) => {
    await openApp(page, "./?test-hooks&fake-voice");
    await addFixturePdf(page);
    await page.getByRole("button", { name: "appunti", exact: true }).click();
    await expect(page.getByText("Cosa vuoi ascoltare?")).toBeVisible();
    const itemHash = await page.evaluate(() => location.hash);
    await page.evaluate(() => (location.hash = "#/"));
    // From the next load on, reading a file takes 1.5 s (a big PDF on the Chromebook).
    await page.addInitScript(() => {
      const getFile = FileSystemFileHandle.prototype.getFile;
      FileSystemFileHandle.prototype.getFile = async function () {
        await new Promise((r) => setTimeout(r, 1500));
        return getFile.call(this);
      };
    });
    await page.reload();
    await expect(page.getByText("ASCOLTA")).toBeVisible();
    await page.evaluate((h) => {
      location.hash = h;
      setTimeout(() => (location.hash = "#/"), 100);
    }, itemHash);
    await page.waitForTimeout(2500);
    await expect(page.getByText("Cosa vuoi ascoltare?")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "+ Aggiungi PDF" })).toBeVisible();
  });
});

