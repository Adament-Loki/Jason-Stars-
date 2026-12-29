import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

const ARTIFACTS = "/opt/cursor/artifacts";
mkdirSync(ARTIFACTS, { recursive: true });

async function openBattleship(page: Page) {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/admin");
  await page.getByRole("button", { name: "Ship Editor", exact: true }).click();
  await expect(page.getByLabel("Design name")).toHaveValue("Scout", { timeout: 15_000 });
  await page.locator(".designer-toolbar").getByRole("button", { name: "New design..." }).click();
  await page.getByLabel("Search hulls").fill("Battleship");
  await page.getByRole("dialog", { name: "Available hull types" }).getByRole("button", { name: /^Battleship/ }).click();
  await expect(page.getByLabel("Design name")).toHaveValue(/Battleship/);
}

async function arm(page: Page, name: string) {
  await page.keyboard.press("Escape");
  await page.locator("button.part-row", { hasText: name }).first().click();
}

test("slot bar, wheel, clicks, and the context menu edit quantities", async ({ page }) => {
  await openBattleship(page);
  const weapon = page.getByRole("gridcell", { name: /Weapon slot/ }).first();
  const engine = page.getByRole("gridcell", { name: /Engine slot/ }).first();

  await arm(page, "Laser ·");
  await weapon.click();
  await expect(weapon).toContainText("1 of 6");
  await page.keyboard.press("Control+z");
  await expect(weapon).toContainText("up to 6");

  await arm(page, "Laser ·");
  await weapon.click({ modifiers: ["Shift"] });
  await expect(weapon).toContainText("4 of 6");
  await page.keyboard.press("Control+z");
  await expect(weapon).toContainText("up to 6");

  await arm(page, "Alpha Drive 8");
  await engine.click();
  await expect(engine).toContainText("3 of 3");
  await page.keyboard.press("Control+z");
  await expect(engine).toContainText("needs 3");

  await arm(page, "Laser ·");
  await weapon.click();
  await expect(weapon).toContainText("1 of 6");
  await page.keyboard.press("Escape");
  await weapon.click({ modifiers: ["Shift"] });
  await expect(weapon).toContainText("6 of 6");
  await page.keyboard.press("Control+z");
  await expect(weapon).toContainText("1 of 6");
  await page.keyboard.press("Escape");
  await weapon.click({ modifiers: ["Control"] });
  await expect(weapon).toContainText("up to 6");
  await page.keyboard.press("Control+z");
  await expect(weapon).toContainText("1 of 6");

  await weapon.click();
  const bar = page.getByLabel("Slot bar");
  await bar.getByRole("button", { name: "Increase quantity" }).click();
  await expect(weapon).toContainText("2 of 6");
  await bar.getByRole("button", { name: "Decrease quantity" }).click();
  await expect(weapon).toContainText("1 of 6");
  await bar.getByRole("textbox", { name: "Quantity" }).fill("3");
  await expect(weapon).toContainText("3 of 6");
  await page.keyboard.press("Control+z");
  await expect(weapon).toContainText("1 of 6");

  await engine.click();
  await weapon.hover();
  await page.mouse.wheel(0, -40);
  await expect(weapon).toContainText("2 of 6");
  await page.keyboard.press("Control+z");
  await expect(weapon).toContainText("1 of 6");

  await weapon.click({ button: "right" });
  const menu = page.getByRole("menu");
  await expect(menu).toBeVisible();
  await menu.getByRole("menuitem", { name: "Move to…" }).click();
  await menu.getByRole("menuitem", { name: "Weapon slot 6" }).click();
  await expect(page.getByRole("gridcell", { name: /Weapon slot/ }).nth(1)).toContainText("1 of 6");
  await expect(weapon).toContainText("up to 6");
  await page.keyboard.press("Control+z");
  await expect(weapon).toContainText("1 of 6");

  await weapon.click({ button: "right" });
  await expect(page.getByRole("menu")).toBeVisible();
  await page.getByLabel("Design name").click();
  await expect(page.getByRole("menu")).toHaveCount(0);

  await page.setViewportSize({ width: 1280, height: 720 });
  const overflow = await page.evaluate(() => document.documentElement.scrollHeight - document.documentElement.clientHeight);
  expect(overflow).toBeLessThanOrEqual(1);
  await expect(page.getByLabel("Slot bar")).toBeVisible();

  await page.screenshot({ path: `${ARTIFACTS}/sdux-slots-editor-1280.png` });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: `${ARTIFACTS}/sdux-slots-editor-1440.png` });
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.screenshot({ path: `${ARTIFACTS}/sdux-slots-editor-1024.png` });

  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/admin");
  await page.getByRole("button", { name: "Ship Designer", exact: true }).click();
  await expect(page.getByLabel("Design name")).toBeVisible({ timeout: 15_000 });
  await expect(page.locator("button.part-row").first()).toBeVisible();
  await expect(page.getByLabel("Slot bar")).toBeVisible();
  await page.screenshot({ path: `${ARTIFACTS}/sdux-slots-designer-1280.png` });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: `${ARTIFACTS}/sdux-slots-designer-1440.png` });
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.screenshot({ path: `${ARTIFACTS}/sdux-slots-designer-1024.png` });
});
