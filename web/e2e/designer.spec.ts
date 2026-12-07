import { expect, test } from "@playwright/test";

test("drag, undo, and keyboard edit a design", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.getByRole("button", { name: "Ship Designer" }).click();
  await expect(page.getByRole("heading", { name: "Ship & Starbase Designer" })).toBeVisible();
  const name = page.getByLabel("Design name");
  await expect(name).toHaveValue("Scout", { timeout: 10_000 });

  await name.fill("Scout X");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(name).toHaveValue("Scout");

  const laser = page.getByRole("button", { name: /Laser/ }).first();
  const general = page.getByRole("gridcell", { name: /General slot/ });
  await laser.scrollIntoViewIfNeeded();
  const source = await laser.boundingBox();
  const target = await general.boundingBox();
  if (!source || !target) throw new Error("Missing drag handles");
  await page.mouse.move(source.x + source.width / 2, source.y + source.height / 2);
  await page.mouse.down();
  await page.mouse.move(source.x + source.width / 2 + 12, source.y + source.height / 2 + 12);
  await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(general).toContainText("1 of 1");
  await expect(general).toContainText("Laser");

  await page.getByRole("button", { name: "Undo" }).click();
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
