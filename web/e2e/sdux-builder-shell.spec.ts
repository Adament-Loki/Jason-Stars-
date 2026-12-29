import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

const ARTIFACTS = "/opt/cursor/artifacts";
mkdirSync(ARTIFACTS, { recursive: true });

async function openBuilder(page: Page, size: { width: number; height: number }) {
  await page.setViewportSize(size);
  await page.goto("/admin");
  await page.getByRole("button", { name: "Ship Editor", exact: true }).click();
  await expect(page.getByLabel("Design name")).toHaveValue("Scout", { timeout: 15_000 });
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("menuitem", { name: "Hull Builder" }).click();
  await expect(page.getByRole("region", { name: "Hull Builder" })).toBeVisible();
  await expect(page.getByText("Hull needs at least one slot.")).toBeVisible();
}

async function expectFits(page: Page) {
  const metrics = await page.evaluate(() => ({
    scrollHeight: document.documentElement.scrollHeight,
    clientHeight: document.documentElement.clientHeight,
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(metrics.scrollHeight).toBeLessThanOrEqual(metrics.clientHeight);
  expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth);
  for (const selector of [".builder-toolbar", ".builder .palette", "[data-builder-canvas]", ".builder .inspector", "[aria-label='Class name']"]) {
    const box = await page.locator(selector).boundingBox();
    const view = page.viewportSize();
    expect(box).not.toBeNull();
    expect(box?.x ?? -1).toBeGreaterThanOrEqual(0);
    expect(box?.y ?? -1).toBeGreaterThanOrEqual(0);
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual((view?.width ?? 0) + 1);
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual((view?.height ?? 0) + 1);
  }
}

test("hull builder shell fits the window and keeps the earlier fields", async ({ page }) => {
  await openBuilder(page, { width: 1280, height: 720 });
  await expectFits(page);
  await expect(page.getByRole("toolbar", { name: "Hull Builder" })).toBeVisible();
  await expect(page.getByLabel("Hull pack")).toBeVisible();
  await expect(page.getByRole("toolbar", { name: "Hull Builder" }).getByLabel("Hull", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Save hull" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Open in Design mode" })).toBeVisible();
  await page.screenshot({ path: `${ARTIFACTS}/sdux-builder-shell-1280.png` });

  await expect(page.getByLabel("Class name")).toBeVisible();
  await expect(page.getByLabel("Hull mass")).toBeVisible();
  await expect(page.getByLabel("Hull armor")).toBeVisible();
  await expect(page.getByLabel("Hull art")).toBeVisible();
  await expect(page.getByRole("checkbox", { name: /attest/i })).toBeVisible();
  await page.getByLabel("Hull mass").fill("24");
  await page.getByLabel("Hull armor").fill("30");
  await page.keyboard.press("Control+z");
  await expect(page.getByLabel("Hull armor")).toHaveValue("20");
  await page.keyboard.press("Control+z");
  await expect(page.getByLabel("Hull mass")).toHaveValue("20");

  const canvas = page.locator("[data-builder-canvas]");
  await page.getByRole("button", { name: "Engine", exact: true }).dragTo(canvas);
  await canvas.getByRole("button", { name: "Engine" }).click();
  await page.getByRole("tab", { name: "Slot" }).click();
  await expect(page.getByLabel("Slot count")).toBeVisible();
  await page.getByLabel("Slot count").fill("2");
  await expect(page.getByLabel("Slot count")).toHaveValue("2");

  await page.getByRole("tab", { name: "Requirements" }).click();
  await expect(page.getByRole("group", { name: "Requirements" })).toBeVisible();
  await page.getByRole("button", { name: "HE", exact: true }).click();

  await page.getByRole("tab", { name: "Advanced (JSON)" }).click();
  await expect(page.getByLabel("Requirements JSON")).toContainText("HE");
  const json = page.getByLabel("Hull JSON");
  await json.fill("{");
  await expect(page.getByText("Hull JSON is not valid.")).toBeVisible();

  await openBuilder(page, { width: 1440, height: 900 });
  await page.screenshot({ path: `${ARTIFACTS}/sdux-builder-shell-1440.png` });
  await openBuilder(page, { width: 1024, height: 768 });
  await expectFits(page);
  await page.screenshot({ path: `${ARTIFACTS}/sdux-builder-shell-1024.png` });
});
