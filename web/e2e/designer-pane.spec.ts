import { expect, test } from "@playwright/test";
import { openDesigner } from "./designer-helpers";

test("the design view holds the schematic and the stats", async ({ page }) => {
  await openDesigner(page);
  const view = page.getByRole("region", { name: "Design" });
  await expect(view.getByLabel("Design name")).toBeVisible();
  await expect(view.getByRole("button", { name: "Save" })).toBeVisible();
  await expect(view.getByRole("button", { name: "Cancel" })).toBeVisible();
  await expect(view.getByRole("heading", { name: "Stats" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Undo" })).toHaveCount(0);
  await page.setViewportSize({ width: 1024, height: 800 });
  const display = await page.locator(".view-body").evaluate((node) => getComputedStyle(node).display);
  expect(display).toBe("grid");
  await page.screenshot({ path: "/opt/cursor/artifacts/designer-pane-1024.png", fullPage: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: "/opt/cursor/artifacts/designer-pane-1440.png", fullPage: true });
});
