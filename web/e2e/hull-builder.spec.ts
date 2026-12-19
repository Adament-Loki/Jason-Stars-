import { expect, test } from "@playwright/test";
import { openDesigner } from "./designer-helpers";

test("a palette drag snaps a slot onto the hull canvas", async ({ page }) => {
  await openDesigner(page);
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("menuitem", { name: "Hull Builder" }).click();
  await expect(page.getByRole("region", { name: "Hull Builder" })).toBeVisible();
  await expect(page.getByText("Hull needs at least one slot.")).toBeVisible();
  const canvas = page.locator("[data-builder-canvas]");
  await page.getByRole("button", { name: "Engine", exact: true }).dragTo(canvas);
  await expect(canvas.getByRole("button", { name: "Engine" })).toBeVisible();
  await expect(page.getByText("Hull needs at least one slot.")).toHaveCount(0);
  await page.keyboard.press("Control+z");
  await expect(canvas.getByRole("button", { name: "Engine" })).toHaveCount(0);
  await page.keyboard.press("Control+y");
  await expect(canvas.getByRole("button", { name: "Engine" })).toBeVisible();
  await canvas.hover();
  await page.keyboard.down("Control");
  await page.mouse.wheel(0, -120);
  await page.keyboard.up("Control");
  await expect(canvas).not.toHaveAttribute("data-zoom", "1");
  await page.getByRole("button", { name: "Open in Design mode" }).click();
  await expect(page.getByLabel("Design name")).toBeVisible();
  await page.screenshot({ path: "/opt/cursor/artifacts/hull-builder-1440.png", fullPage: true });
});
