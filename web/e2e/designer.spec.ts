import { expect, test } from "@playwright/test";

test("drag, undo, and keyboard edit a design", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/admin");
  await page.getByRole("button", { name: "Ship Editor", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Ship & Starbase Designer" })).toBeVisible();
  const name = page.getByLabel("Design name");
  await expect(name).toHaveValue("Scout", { timeout: 10_000 });

  await name.fill("Scout X");
  await page.keyboard.press("Control+z");
  await expect(name).toHaveValue("Scout");

  const laser = page.locator("button.part-row", { hasText: "Laser ·" }).first();
  const general = page.getByRole("gridcell", { name: /General slot/ });
  await laser.scrollIntoViewIfNeeded();
  await laser.dragTo(general);
  await expect(general).toContainText("1 of 1");
  await expect(general).toHaveAttribute("aria-label", /Laser/);

  await page.keyboard.press("Control+z");
  await expect(general).toContainText("up to 1");

  await laser.click();
  await general.focus();
  await page.keyboard.press("Space");
  await expect(general).toContainText("1 of 1");
  await page.keyboard.press("Delete");
  await expect(general).toContainText("up to 1");

  await page.screenshot({ path: "/opt/cursor/artifacts/designer-dnd-1440.png", fullPage: true });
  await page.setViewportSize({ width: 1024, height: 800 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  await page.screenshot({ path: "/opt/cursor/artifacts/designer-dnd-1024.png", fullPage: true });
});
