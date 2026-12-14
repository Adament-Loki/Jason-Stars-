import { expect, test } from "@playwright/test";
import { openDesigner } from "./designer-helpers";

test("slot tiles show markers, cargo, and a grey canvas", async ({ page }) => {
  await openDesigner(page);
  const engine = page.getByRole("gridcell", { name: /Engine slot/ }).first();
  await expect(engine).toHaveAttribute("data-marker", "Eng");
  await expect(engine.locator(".marker")).toHaveText("Eng");
  const canvas = await page.locator(".schematic").evaluate((node) => getComputedStyle(node).backgroundColor);
  expect(canvas).toBe("rgb(166, 166, 166)");
  await page.getByRole("button", { name: "Small Freighter" }).click();
  await expect(page.locator("[data-area='cargo']")).toContainText("kT");
  await page.getByRole("button", { name: "Starbases" }).click();
  await expect(page.getByLabel("Design name")).toHaveValue("Starbase", { timeout: 15_000 });
  await expect(page.locator("[data-area='dock']")).toBeVisible();
  await page.screenshot({ path: "/opt/cursor/artifacts/designer-tiles-1440.png", fullPage: true });
  await page.setViewportSize({ width: 1024, height: 800 });
  await page.screenshot({ path: "/opt/cursor/artifacts/designer-tiles-1024.png", fullPage: true });
});
