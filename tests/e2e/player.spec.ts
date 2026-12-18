import { expect, test, type Page } from "@playwright/test";
import { addFixturePdf, openApp } from "./helpers";

const nowIndex = (page: Page) => page.locator("[data-s].now").getAttribute("data-s").then(Number);

async function openFixture(page: Page) {
  await openApp(page, "./?test-hooks&fake-voice");
  await addFixturePdf(page);
  await page.getByRole("button", { name: "appunti", exact: true }).click();
  await expect(page.getByText("Cosa vuoi ascoltare?")).toBeVisible();
}

test.describe("player", () => {
  test("reads along, jumps to a paragraph and resumes later", async ({ page }) => {
    await openFixture(page);
    await page.getByRole("button", { name: "▶ Ascolta tutto" }).click();
    await expect(page.locator("[data-s].now")).toHaveCount(1, { timeout: 2000 });

    const third = page.locator("[data-block]").nth(2);
    const firstSpan = Number(await third.locator("[data-s]").first().getAttribute("data-s"));
    await third.click();
    await expect.poll(() => nowIndex(page)).toBe(firstSpan);
    const saved = firstSpan;

    await page.getByRole("button", { name: "← Indietro" }).click();
    await page.getByRole("button", { name: "← Libreria" }).click();
    const continuing = page.getByRole("region", { name: "Continua ad ascoltare" });
    await expect(continuing.getByRole("button", { name: "appunti", exact: true })).toBeVisible();
    await expect(continuing.locator(".bar")).toBeVisible();

    // "Continua ad ascoltare" resumes straight into the player (spec §5).
    await continuing.getByRole("button", { name: "appunti", exact: true }).click();
    await expect(page.locator("[data-s].now")).toHaveCount(1);
    await expect(page.getByText("Cosa vuoi ascoltare?")).toHaveCount(0);
    await expect.poll(() => nowIndex(page)).toBeGreaterThanOrEqual(saved);

    // "Tutti i file" goes to screen A, which offers to resume.
    await page.getByRole("button", { name: "← Indietro" }).click();
    await page.getByRole("button", { name: "← Libreria" }).click();
    await page.getByRole("region", { name: "Tutti i file" }).getByRole("button", { name: "appunti", exact: true }).click();
    await page.getByRole("button", { name: /▶ Riprendi da pag\./ }).click();
    await expect.poll(() => nowIndex(page)).toBeGreaterThanOrEqual(saved);
  });

  test("a page selection ends with Fine della selezione", async ({ page }) => {
    await openFixture(page);
    await page.getByRole("button", { name: "Pagine…" }).click();
    await page.getByLabel("da pagina", { exact: true }).fill("3");
    await page.getByLabel("a pagina", { exact: true }).fill("3");
    await page.getByRole("button", { name: "▶ Ascolta selezione" }).click();
    await expect(page.getByText("Fine della selezione")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole("button", { name: "Torna alla libreria" })).toBeVisible();
  });

  test("mixed Italian and Chinese text is read in both languages", async ({ page }) => {
    await openApp(page, "./?test-hooks&fake-voice");
    await page.getByRole("button", { name: "✎ Incolla testo" }).click();
    await page.getByLabel("Testo", { exact: true }).fill("UNITÀ 7\n\n新的一年快到了。");
    await page.getByRole("button", { name: "Salva" }).click();
    await page.getByRole("button", { name: "UNITÀ 7", exact: true }).click();
    await page.getByRole("button", { name: "▶ Ascolta tutto" }).click();
    const spans = page.locator("[data-s]");
    await expect(spans).toHaveCount(2);
    await expect(spans.nth(1)).toHaveAttribute("data-lang", "zh");
    await expect(spans.nth(1)).toHaveClass(/now/, { timeout: 10_000 });
  });
});
