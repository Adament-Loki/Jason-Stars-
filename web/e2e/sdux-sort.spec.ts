import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";

const ARTIFACTS = "/opt/cursor/artifacts";
mkdirSync(ARTIFACTS, { recursive: true });

test("palette headers sort both ways and the fits chip follows the slot", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/admin");
  await page.evaluate(() => window.localStorage.removeItem("designer.components"));
  await page.getByRole("button", { name: "Ship Editor", exact: true }).click();
  await expect(page.getByLabel("Design name")).toHaveValue("Scout", { timeout: 15_000 });
  await expect(page.locator("button.part-row").first()).toBeVisible();

  await page.getByRole("button", { name: "Sort by Mass" }).click();
  const masses = await page.locator("button.part-row .part-value").evaluateAll((nodes) => nodes.slice(0, 6).map((node) => Number.parseFloat(node.textContent ?? "")));
  expect(masses).toEqual([...masses].sort((left, right) => left - right));
  await page.getByRole("button", { name: "Sort by Mass" }).click();
  const reversed = await page.locator("button.part-row .part-value").evaluateAll((nodes) => nodes.slice(0, 6).map((node) => Number.parseFloat(node.textContent ?? "")));
  expect(reversed).toEqual([...reversed].sort((left, right) => right - left));

  const engine = page.getByRole("button", { name: "Engine", exact: true });
  if (await engine.isVisible()) await engine.click();
  else {
    await page.getByRole("button", { name: "More categories" }).click();
    await page.getByRole("menuitem", { name: "Engine" }).click();
  }
  await page.getByRole("button", { name: "Sort by Key stat" }).click();
  const warps = await page.locator("button.part-row .part-value").evaluateAll((nodes) => nodes.slice(0, 5).map((node) => Number(node.textContent)));
  expect(warps.every((value) => Number.isFinite(value))).toBeTruthy();
  expect(warps).toEqual([...warps].sort((left, right) => left - right));
  await expect(page.locator("button.part-row").first()).toContainText("Vector Thruster");

  await page.getByRole("button", { name: "All", exact: true }).click();
  const before = await page.locator("button.part-row").count();
  await page.getByRole("gridcell", { name: /Engine slot/ }).first().click();
  const fits = page.getByRole("button", { name: "Fits selected slot" });
  await expect(fits).toHaveAttribute("aria-pressed", "true");
  await expect.poll(async () => page.locator("button.part-row").count()).toBeLessThan(before);
  await fits.click();
  await expect(fits).toHaveAttribute("aria-pressed", "false");
  await expect.poll(async () => page.locator("button.part-row").count()).toBe(before);

  await page.reload();
  await page.getByRole("button", { name: "Ship Editor", exact: true }).click();
  await expect(page.getByLabel("Design name")).toHaveValue("Scout", { timeout: 15_000 });
  await page.getByRole("gridcell", { name: /Engine slot/ }).first().click();
  await expect(page.getByRole("button", { name: "Fits selected slot" })).toHaveAttribute("aria-pressed", "false");

  await page.screenshot({ path: `${ARTIFACTS}/sdux-sort-editor-1280.png` });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: `${ARTIFACTS}/sdux-sort-editor-1440.png` });
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.screenshot({ path: `${ARTIFACTS}/sdux-sort-editor-1024.png` });
});
