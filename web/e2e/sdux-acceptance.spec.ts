import { mkdirSync } from "node:fs";
import { expect, test, type Locator, type Page } from "@playwright/test";

const ARTIFACTS = "/opt/cursor/artifacts";
mkdirSync(ARTIFACTS, { recursive: true });

const SIZES = [
  { width: 1280, height: 720 },
  { width: 1024, height: 768 },
] as const;

test("designer and Hull Builder fit 1280x720 and 1024x768", async ({ page }) => {
  for (const host of ["Ship Designer", "Ship Editor"] as const) {
    for (const size of SIZES) {
      await openHost(page, host, size);
      await expectDesignerFits(page);
      await expectDesignsBound(page);
      await expectFlatStyle(page);
      await page.screenshot({ path: `${ARTIFACTS}/sdux-acceptance-${host === "Ship Designer" ? "designer" : "editor"}-${size.width}.png` });
    }
  }

  for (const size of SIZES) {
    await openBuilder(page, size);
    await expectBuilderFits(page);
    await page.getByRole("tab", { name: "Hull" }).click();
    await expect(page.getByLabel("Hull art")).toBeVisible();
    await expect(page.getByRole("checkbox", { name: /attest/i })).toBeVisible();
    await page.screenshot({ path: `${ARTIFACTS}/sdux-acceptance-builder-${size.width}.png` });
  }

  await openHost(page, "Ship Designer", { width: 1440, height: 900 });
  await page.screenshot({ path: `${ARTIFACTS}/sdux-acceptance-designer-1440.png` });
  await openHost(page, "Ship Editor", { width: 1440, height: 900 });
  await page.screenshot({ path: `${ARTIFACTS}/sdux-acceptance-editor-1440.png` });
  await openBuilder(page, { width: 1440, height: 900 });
  await page.screenshot({ path: `${ARTIFACTS}/sdux-acceptance-builder-1440.png` });
});

for (const host of ["Ship Editor", "Ship Designer"] as const) {
  test(`a new ${host} design fills an engine, adds a weapon, and saves`, async ({ page }) => {
    await openHost(page, host, { width: 1280, height: 720 });
    const hull = host === "Ship Editor" ? "Battleship" : "Destroyer";
    const weaponCapacity = host === "Ship Editor" ? 6 : 1;
    const designName = `Accept ${host === "Ship Editor" ? "Editor" : "Empire"} ${Date.now()}`;

    await page.locator(".designer-toolbar").getByRole("button", { name: "New design..." }).click();
    await page.getByLabel("Search hulls").fill(hull);
    await page.getByRole("dialog", { name: "Available hull types" }).getByRole("button", { name: new RegExp(`^${hull}`) }).click();
    await expect(page.getByLabel("Design name")).toHaveValue(new RegExp(hull));
    await page.getByLabel("Design name").fill(designName);

    const engine = page.getByRole("gridcell", { name: /Engine slot/ }).first();
    const engineCount = host === "Ship Editor" ? 3 : 1;
    await dragPart(page, "cinder-drive", engine);
    await expect(engine).toContainText(`${engineCount} of ${engineCount}`);

    const weapon = page.getByRole("gridcell", { name: /Weapon slot/ }).first();
    await dragPart(page, "laser", weapon);
    await expect(weapon).toContainText(`1 of ${weaponCapacity}`);

    const bar = page.getByLabel("Slot bar");
    if (weaponCapacity > 1) {
      await weapon.click();
      await bar.getByRole("button", { name: "Increase quantity" }).click();
      await expect(weapon).toContainText(`2 of ${weaponCapacity}`);
    } else {
      const armor = page.getByRole("gridcell", { name: /Armor slot/ }).first();
      await dragPart(page, "tritanium", armor);
      await expect(armor).toContainText("1 of 2");
      await armor.click();
      await bar.getByRole("button", { name: "Increase quantity" }).click();
      await expect(armor).toContainText("2 of 2");
    }

    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.locator(".status-notice")).toHaveText(`Saved ${designName}`);
    await page.screenshot({ path: `${ARTIFACTS}/sdux-acceptance-edit-${host === "Ship Designer" ? "designer" : "editor"}-1280.png` });
  });
}

async function openHost(page: Page, host: "Ship Designer" | "Ship Editor", size: { width: number; height: number }) {
  await page.setViewportSize(size);
  await page.goto("/admin");
  await page.getByRole("button", { name: host, exact: true }).click();
  await expect(page.getByLabel("Design name")).toHaveValue("Scout", { timeout: 15_000 });
}

async function openBuilder(page: Page, size: { width: number; height: number }) {
  await openHost(page, "Ship Editor", size);
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("menuitem", { name: "Hull Builder" }).click();
  await expect(page.getByRole("region", { name: "Hull Builder" })).toBeVisible();
}

async function expectDesignerFits(page: Page) {
  await expectNoPageScroll(page);
  for (const name of ["Ships", "Starbases", "Save", "Cancel", "Copy", "Delete", "New design...", "More"]) {
    await expectVisibleInWindow(page, page.getByRole("toolbar", { name: "Designer" }).getByRole("button", { name, exact: true }));
  }
  await expectVisibleInWindow(page, page.getByLabel("Design name"));
  for (const locator of [
    page.locator(".designer-toolbar"),
    page.getByRole("region", { name: "Designs" }),
    page.locator(".part-list"),
    page.getByRole("region", { name: "Design", exact: true }),
    page.locator(".stats-pane"),
    page.locator(".status-bar"),
  ]) {
    await expectVisibleInWindow(page, locator);
  }
}

async function expectBuilderFits(page: Page) {
  await expectNoPageScroll(page);
  for (const locator of [
    page.locator(".designer-toolbar"),
    page.getByRole("toolbar", { name: "Hull Builder" }),
    page.locator(".builder .palette"),
    page.locator("[data-builder-canvas]"),
    page.locator(".builder .inspector"),
    page.getByRole("button", { name: "Save hull" }),
    page.getByRole("button", { name: "Open in Design mode" }),
  ]) {
    await expectVisibleInWindow(page, locator);
  }
}

async function expectDesignsBound(page: Page) {
  const designs = page.getByRole("region", { name: "Designs" });
  const box = await designs.boundingBox();
  expect(box?.height ?? 999).toBeLessThanOrEqual(114);
  const visibleRows = await designs.locator("li").evaluateAll((rows) => {
    const list = rows[0]?.parentElement?.getBoundingClientRect();
    if (!list) return 0;
    return rows.filter((row) => {
      const item = row.getBoundingClientRect();
      return item.bottom > list.top + 1 && item.top < list.bottom - 1;
    }).length;
  });
  expect(visibleRows).toBeLessThanOrEqual(3);
}

async function expectFlatStyle(page: Page) {
  await expect(page.getByRole("button", { name: "Dark", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Classic", exact: true })).toHaveCount(0);
  const style = await page.locator(".designer").evaluate((node) => {
    const computed = getComputedStyle(node);
    return { background: computed.backgroundColor, font: computed.fontFamily };
  });
  expect(style.background).toBe("rgb(243, 245, 248)");
  expect(style.font).toContain("system-ui");
  const button = await page.locator(".designer-toolbar button").first().evaluate((node) => {
    const computed = getComputedStyle(node);
    return { border: computed.borderTopWidth, shadow: computed.boxShadow };
  });
  expect(button.border).toBe("1px");
  expect(button.shadow).toBe("none");
}

async function expectNoPageScroll(page: Page) {
  const metrics = await page.evaluate(() => ({
    scrollHeight: document.documentElement.scrollHeight,
    clientHeight: document.documentElement.clientHeight,
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(metrics.scrollHeight).toBeLessThanOrEqual(metrics.clientHeight);
  expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth);
}

async function expectVisibleInWindow(page: Page, locator: Locator) {
  await expect(locator).toBeVisible();
  const box = await locator.boundingBox();
  const view = page.viewportSize();
  expect(box).not.toBeNull();
  expect(box?.x ?? -1).toBeGreaterThanOrEqual(0);
  expect(box?.y ?? -1).toBeGreaterThanOrEqual(0);
  expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual((view?.width ?? 0) + 1);
  expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual((view?.height ?? 0) + 1);
}

async function dragPart(page: Page, partId: string, slot: Locator) {
  await page.keyboard.press("Escape");
  const part = page.locator(`button.part-row[data-part-id='${partId}']`);
  await expect(part).toBeVisible();
  await part.scrollIntoViewIfNeeded();
  await slot.scrollIntoViewIfNeeded();
  const from = await part.boundingBox();
  const to = await slot.boundingBox();
  if (!from || !to) throw new Error(`${partId} or slot missing`);
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 12 });
  await page.mouse.up();
}
