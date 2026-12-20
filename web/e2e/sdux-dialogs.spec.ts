import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

const ARTIFACTS = "/opt/cursor/artifacts";
mkdirSync(ARTIFACTS, { recursive: true });

async function openHost(page: Page, host: "Ship Editor" | "Ship Designer", size: { width: number; height: number }) {
  await page.setViewportSize(size);
  await page.goto("/admin");
  await page.getByRole("button", { name: host, exact: true }).click();
  await expect(page.getByLabel("Design name")).toHaveValue("Scout", { timeout: 15_000 });
}

async function expectInside(page: Page, selector: string) {
  const box = await page.locator(selector).boundingBox();
  const view = page.viewportSize();
  expect(box).not.toBeNull();
  expect(box?.x ?? -1).toBeGreaterThanOrEqual(0);
  expect(box?.y ?? -1).toBeGreaterThanOrEqual(0);
  expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual((view?.width ?? 0) + 1);
  expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual((view?.height ?? 0) + 1);
  const metrics = await page.evaluate(() => ({
    scrollHeight: document.documentElement.scrollHeight,
    clientHeight: document.documentElement.clientHeight,
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(metrics.scrollHeight).toBeLessThanOrEqual(metrics.clientHeight);
  expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth);
}

for (const host of ["Ship Editor", "Ship Designer"] as const) {
  test(`hull picker dialog stays inside the window in ${host}`, async ({ page }) => {
    for (const size of [{ width: 1280, height: 720 }, { width: 1024, height: 768 }] as const) {
      await openHost(page, host, size);
      const opener = page.locator(".designer-toolbar").getByRole("button", { name: "New design..." });
      await opener.click();
      const dialog = page.getByRole("dialog", { name: "Available hull types" });
      await expect(dialog).toBeVisible();
      await expect(page.locator(".dialog.picker")).toHaveCount(1);
      const box = await dialog.boundingBox();
      expect(box?.width ?? 9999).toBeLessThanOrEqual(Math.min(960, size.width - 48) + 1);
      expect(box?.height ?? 9999).toBeLessThanOrEqual(Math.min(640, size.height - 48) + 1);
      await expectInside(page, "[role='dialog'][aria-label='Available hull types']");
      await expect(page.locator(".designer-grid")).toBeVisible();
      const grid = await page.locator(".designer-grid").boundingBox();
      expect((grid?.y ?? 0) + (grid?.height ?? 0)).toBeLessThanOrEqual(size.height + 1);
      await page.screenshot({ path: `${ARTIFACTS}/sdux-dialogs-${host === "Ship Designer" ? "designer" : "editor"}-${size.width}.png` });
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
      await expect(opener).toBeFocused();
    }
  });
}

test("hull picker traps tab, arrow keys move, and enter picks", async ({ page }) => {
  await openHost(page, "Ship Editor", { width: 1280, height: 720 });
  await page.locator(".designer-toolbar").getByRole("button", { name: "New design..." }).click();
  const dialog = page.getByRole("dialog", { name: "Available hull types" });
  await expect(page.getByLabel("Search hulls")).toBeFocused();
  await page.getByLabel("Search hulls").fill("Scout");
  for (let step = 0; step < 8; step += 1) await page.keyboard.press("Tab");
  const trapped = await dialog.evaluate((node) => node.contains(document.activeElement));
  expect(trapped).toBe(true);
  await page.getByLabel("Search hulls").focus();
  await page.keyboard.press("ArrowDown");
  await expect(dialog.locator(".hull-card").first()).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Design name")).toHaveValue("Scout 2");
  await expect(dialog).toHaveCount(0);
});

test("delete confirm keeps the ships-destroyed text", async ({ page }) => {
  await page.route("**/api/designs?*", async (route) => {
    if (route.request().method() !== "GET") {
      await route.continue();
      return;
    }
    const response = await route.fetch();
    const body = await response.json() as { designs: { name: string; existing: number; built: number }[] };
    body.designs = body.designs.map((design) => design.name === "Scout" ? { ...design, existing: 3, built: 3 } : design);
    await route.fulfill({ response, json: body });
  });
  await openHost(page, "Ship Editor", { width: 1280, height: 720 });
  await page.locator(".designer-toolbar").getByRole("button", { name: "Delete" }).click();
  const dialog = page.getByRole("dialog", { name: "Delete design" });
  await expect(dialog).toContainText("Delete Scout? This destroys 3 ships and recovers no minerals.");
  await expectInside(page, "[role='dialog'][aria-label='Delete design']");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByLabel("Design name")).toHaveValue("Scout");
});

test("help is a side sheet and save notices stay in the status bar", async ({ page }) => {
  await openHost(page, "Ship Editor", { width: 1440, height: 900 });
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("menuitem", { name: "Help" }).click();
  const help = page.getByRole("complementary", { name: "Designer help" });
  await expect(help).toBeVisible();
  await expect(help).toContainText("Drop or click: +1 (engine slots: fill). Shift: +4. Ctrl: fill. Engine slots always fill.");
  await page.getByRole("gridcell").first().click();
  await expect(help).toBeVisible();
  await page.locator(".designer-toolbar").getByRole("button", { name: "Save" }).click();
  await expect(page.locator(".status-bar")).toContainText("Saved Scout");
  await expect(page.locator(".banner")).toHaveCount(0);
  await page.screenshot({ path: `${ARTIFACTS}/sdux-dialogs-editor-1440.png` });
  await help.getByRole("button", { name: "Close" }).click();
  await expect(help).toHaveCount(0);

  await openHost(page, "Ship Designer", { width: 1440, height: 900 });
  await page.locator(".designer-toolbar").getByRole("button", { name: "New design..." }).click();
  await expect(page.getByRole("dialog", { name: "Available hull types" })).toBeVisible();
  await page.screenshot({ path: `${ARTIFACTS}/sdux-dialogs-designer-1440.png` });
});
