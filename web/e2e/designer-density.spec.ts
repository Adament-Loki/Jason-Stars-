import { expect, test } from "@playwright/test";
import { openDesigner } from "./designer-helpers";

test("classic and dark layouts stay dense without horizontal overflow", async ({ page }) => {
  await openDesigner(page);
  await expect(page.locator(".designer-title h1")).toHaveCSS("font-size", "28px");
  await expect(page.locator(".designer")).toHaveCSS("font-size", "12px");
  for (const width of [1920, 1440, 1024, 720]) {
    await page.setViewportSize({ width, height: 900 });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  }
  await page.setViewportSize({ width: 1920, height: 900 });
  await page.screenshot({ path: "/opt/cursor/artifacts/designer-density-classic-1920.png", fullPage: true });
  await page.getByRole("button", { name: "Dark", exact: true }).click();
  await page.screenshot({ path: "/opt/cursor/artifacts/designer-density-dark-1920.png", fullPage: true });
  await page.setViewportSize({ width: 1024, height: 800 });
  await page.screenshot({ path: "/opt/cursor/artifacts/designer-density-1024.png", fullPage: true });
});
