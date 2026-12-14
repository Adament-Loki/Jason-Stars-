import { expect, test } from "@playwright/test";
import { openDesigner } from "./designer-helpers";

test("the components pane filters and shows a detail card", async ({ page }) => {
  await openDesigner(page);
  const laser = page.locator("button.part-row", { hasText: "Laser" }).first();
  await laser.scrollIntoViewIfNeeded();
  await expect(laser.locator(".marker-chip")).toBeVisible();
  await laser.hover();
  await expect(page.getByRole("article", { name: "Part details" })).toContainText("Laser");
  await page.getByRole("button", { name: "BeamWeapon", exact: true }).click();
  await expect(page.locator("button.part-row", { hasText: "Cinder Drive" })).toHaveCount(0);
  await page.screenshot({ path: "/opt/cursor/artifacts/designer-components-1440.png", fullPage: true });
});
