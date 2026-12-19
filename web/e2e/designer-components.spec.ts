import { expect, test } from "@playwright/test";
import { openDesigner } from "./designer-helpers";

test("the components pane filters and shows a detail tooltip", async ({ page }) => {
  await openDesigner(page);
  const laser = page.locator("button.part-row", { hasText: "Laser" }).first();
  await laser.scrollIntoViewIfNeeded();
  await expect(laser.locator(".marker-chip")).toBeVisible();
  await laser.hover();
  await expect(page.getByRole("article", { name: "Part details" })).toContainText("Laser");
  const beam = page.getByRole("button", { name: "BeamWeapon", exact: true });
  if (await beam.count() === 0 || !(await beam.isVisible())) {
    await page.getByRole("button", { name: "More categories" }).click();
    await page.getByRole("menuitem", { name: "BeamWeapon" }).click();
  } else {
    await beam.click();
  }
  await expect(page.locator("button.part-row", { hasText: "Cinder Drive" })).toHaveCount(0);
  await page.screenshot({ path: "/opt/cursor/artifacts/designer-components-1440.png", fullPage: true });
});
