import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";

const ARTIFACTS = "/opt/cursor/artifacts";
mkdirSync(ARTIFACTS, { recursive: true });

test("compact palette shows at least 16 rows and a stable tooltip", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/admin");
  await page.evaluate(() => window.localStorage.removeItem("designer.components"));
  await page.getByRole("button", { name: "Ship Editor", exact: true }).click();
  await expect(page.getByLabel("Design name")).toHaveValue("Scout", { timeout: 15_000 });
  await expect(page.locator("button.part-row").first()).toBeVisible();
  await page.getByRole("button", { name: "Rows" }).click();
  await expect(page.getByRole("button", { name: "More categories" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Fits selected slot" })).toBeVisible();
  await expect(page.getByLabel("Show locked")).toBeVisible();

  const visible = await page.locator(".part-list ul").evaluate((list) => {
    const bounds = list.getBoundingClientRect();
    return [...list.querySelectorAll("button.part-row")].filter((row) => {
      const box = row.getBoundingClientRect();
      return box.bottom > bounds.top && box.top < bounds.bottom && box.height > 0;
    }).length;
  });
  expect(visible).toBeGreaterThanOrEqual(16);

  const row = page.locator("button.part-row").nth(2);
  const before = await page.locator("button.part-row").evaluateAll((rows) => rows.slice(0, 8).map((item) => item.getBoundingClientRect().top));
  await row.hover();
  const tooltip = page.getByRole("article", { name: "Part details" });
  await expect(tooltip).toBeVisible();
  const after = await page.locator("button.part-row").evaluateAll((rows) => rows.slice(0, 8).map((item) => item.getBoundingClientRect().top));
  expect(after).toEqual(before);
  const tipBox = await tooltip.boundingBox();
  expect(tipBox).not.toBeNull();
  expect(tipBox!.x).toBeGreaterThanOrEqual(0);
  expect(tipBox!.y).toBeGreaterThanOrEqual(0);
  expect(tipBox!.x + tipBox!.width).toBeLessThanOrEqual(1280);
  expect(tipBox!.y + tipBox!.height).toBeLessThanOrEqual(720);
  await expect(tooltip).toContainText("Drop or click: +1 (engine slots: fill). Shift: +4. Ctrl: fill.");

  await page.locator("button.part-row").nth(3).focus();
  await expect(tooltip).toBeVisible();

  await page.screenshot({ path: `${ARTIFACTS}/sdux-palette-editor-1280.png` });
  await page.getByRole("button", { name: "Grid" }).click();
  await expect(page.locator(".part-grid button.part-row").first()).toBeVisible();
  await expect(page.locator(".part-grid .part-name").first()).toBeVisible();
  const gridName = page.locator(".part-grid .part-name").first();
  const gridBox = await gridName.boundingBox();
  const tileBox = await page.locator(".part-grid button.part-row").first().boundingBox();
  expect(gridBox).not.toBeNull();
  expect(tileBox).not.toBeNull();
  expect(gridBox!.x + gridBox!.width).toBeLessThanOrEqual(tileBox!.x + tileBox!.width + 1);
  await page.screenshot({ path: `${ARTIFACTS}/sdux-palette-grid-1280.png` });
  await page.getByRole("button", { name: "Rows" }).click();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: `${ARTIFACTS}/sdux-palette-editor-1440.png` });
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.screenshot({ path: `${ARTIFACTS}/sdux-palette-editor-1024.png` });
});
