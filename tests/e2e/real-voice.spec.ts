import { expect, test } from "@playwright/test";
import { openApp } from "./helpers";

// Downloads the real Riccardo and Xiao Ya voices (about 90 MB) on the first run.
test.describe("@slow real voices end to end", () => {
  test.setTimeout(300_000);

  test("first run downloads the voice, reads Italian and Chinese, then works offline", async ({ page, context }) => {
    await openApp(page);
    const overlay = page.getByRole("status", { name: "Preparazione voce" });
    await expect(overlay).toContainText("solo la prima volta");
    await expect(overlay).toContainText(/MB/);
    await expect(overlay).toBeHidden({ timeout: 180_000 });

    const text = "Oggi parliamo dei requisiti del contratto. 新的一年快到了。";
    await page.getByRole("button", { name: "✎ Incolla testo" }).click();
    await page.getByLabel("Titolo").fill("Prova");
    await page.getByLabel("Testo", { exact: true }).fill(text);
    await page.getByRole("button", { name: "Salva" }).click();
    await page.getByRole("button", { name: "Prova", exact: true }).click();
    await page.getByRole("button", { name: "▶ Ascolta tutto" }).click();
    const spans = page.locator("[data-s]");
    await expect(spans).toHaveCount(2);
    await expect(spans.nth(0)).toHaveClass(/now/, { timeout: 60_000 });
    await expect(spans.nth(1)).toHaveClass(/now/, { timeout: 180_000 });
    await expect(page.getByText("Fine della selezione")).toBeVisible({ timeout: 60_000 });

    await context.setOffline(true);
    await page.goto("./");
    await page.getByRole("button", { name: "Prova", exact: true }).click();
    await page.getByRole("button", { name: "▶ Ascolta tutto" }).click();
    await expect(spans.nth(1)).toHaveClass(/now/, { timeout: 60_000 });
  });
});
