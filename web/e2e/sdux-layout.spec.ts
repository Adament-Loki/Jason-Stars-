import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

const ARTIFACTS = "/opt/cursor/artifacts";
mkdirSync(ARTIFACTS, { recursive: true });

test("compact frame fits 1280x720 and 1024x768 in both hosts", async ({ page }) => {
  for (const host of ["Ship Designer", "Ship Editor"] as const) {
    for (const size of [{ width: 1280, height: 720 }, { width: 1024, height: 768 }] as const) {
      await openHost(page, host, size);
      await expectFits(page);
      const designs = page.getByRole("region", { name: "Designs" });
      const designBox = await designs.boundingBox();
      expect(designBox?.height ?? 999).toBeLessThanOrEqual(114);
      expect(await designs.locator("li").count()).toBeGreaterThan(0);
      const visibleRows = await designs.locator("li").evaluateAll((rows) => {
        const list = rows[0]?.parentElement?.getBoundingClientRect();
        if (!list) return 0;
        return rows.filter((row) => {
          const box = row.getBoundingClientRect();
          return box.bottom > list.top + 1 && box.top < list.bottom - 1;
        }).length;
      });
      expect(visibleRows).toBeLessThanOrEqual(3);
      if (size.width === 1280) {
        const palette = await page.locator(".part-list").boundingBox();
        expect(palette?.height ?? 0).toBeGreaterThanOrEqual(500);
      }
      await page.screenshot({ path: `${ARTIFACTS}/sdux-layout-${host === "Ship Designer" ? "designer" : "editor"}-${size.width}.png` });
    }
  }

  await openHost(page, "Ship Editor", { width: 1440, height: 900 });
  await page.screenshot({ path: `${ARTIFACTS}/sdux-layout-editor-1440.png` });
});

test("palette resize, stats collapse, and designs hide survive reload", async ({ page }) => {
  await openHost(page, "Ship Editor", { width: 1280, height: 720 });
  const side = page.locator(".designer-side");
  const before = await side.boundingBox();
  const splitter = page.getByRole("separator", { name: "Resize palette" });
  const box = await splitter.boundingBox();
  if (!box || !before) throw new Error("palette splitter missing");
  await page.mouse.move(box.x + box.width / 2, box.y + 40);
  await page.mouse.down();
  await page.mouse.move(box.x + 48, box.y + 40);
  await page.mouse.up();
  const resized = await side.boundingBox();
  expect(resized?.width ?? 0).toBeGreaterThan((before.width ?? 0) + 20);

  await page.getByRole("button", { name: "Collapse stats" }).click();
  await expect(page.getByRole("button", { name: "Show stats" })).toBeVisible();
  await page.getByRole("button", { name: "Hide", exact: true }).click();
  await expect(page.getByRole("region", { name: "Designs" }).locator("li")).toHaveCount(0);

  await page.reload();
  await page.getByRole("button", { name: "Ship Editor", exact: true }).click();
  await expect(page.getByLabel("Design name")).toHaveValue("Scout", { timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Show stats" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Show", exact: true })).toBeVisible();
  const kept = await page.locator(".designer-side").boundingBox();
  expect(kept?.width ?? 0).toBeGreaterThan((before.width ?? 0) + 20);
});

test("design search, flat style, and design switching stay available", async ({ page }) => {
  await openHost(page, "Ship Editor", { width: 1280, height: 720 });
  await expect(page.getByRole("button", { name: "Dark", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Classic", exact: true })).toHaveCount(0);
  const bevel = await page.locator(".designer button").first().evaluate((node) => {
    const style = getComputedStyle(node);
    return { width: style.borderTopWidth, shadow: style.boxShadow };
  });
  expect(bevel.width).toBe("1px");
  expect(bevel.shadow).toBe("none");

  await page.getByRole("button", { name: "Search designs toggle" }).click();
  const designs = page.getByRole("region", { name: "Designs" });
  const searchBox = await designs.boundingBox();
  expect(searchBox?.height ?? 999).toBeLessThanOrEqual(138);
  await page.getByRole("textbox", { name: "Search designs" }).fill("Colony");
  await expect(designs.getByRole("button", { name: /Colony Ship/ })).toBeVisible();

  await page.getByLabel("Design name").fill("Scout edited");
  await designs.getByRole("button", { name: /Colony Ship/ }).click();
  await page.getByRole("dialog", { name: "Discard changes" }).getByRole("button", { name: "Discard" }).click();
  await expect(page.getByLabel("Design name")).toHaveValue("Colony Ship");
});

async function openHost(page: Page, host: "Ship Designer" | "Ship Editor", size: { width: number; height: number }) {
  await page.setViewportSize(size);
  await page.goto("/admin");
  await page.getByRole("button", { name: host, exact: true }).click();
  await expect(page.getByLabel("Design name")).toHaveValue("Scout", { timeout: 15_000 });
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
  for (const locator of [
    page.locator(".designer-toolbar"),
    page.getByRole("region", { name: "Designs" }),
    page.locator(".part-list"),
    page.getByRole("region", { name: "Design", exact: true }),
    page.locator(".stats-pane"),
    page.locator(".status-bar"),
  ]) {
    await expect(locator).toBeVisible();
    const box = await locator.boundingBox();
    const view = page.viewportSize();
    expect(box).not.toBeNull();
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual((view?.height ?? 0) + 1);
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual((view?.width ?? 0) + 1);
  }
}
