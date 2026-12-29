import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

const ARTIFACTS = "/opt/cursor/artifacts";
mkdirSync(ARTIFACTS, { recursive: true });

async function openBuilder(page: Page) {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/admin");
  await page.getByRole("button", { name: "Ship Editor", exact: true }).click();
  await expect(page.getByLabel("Design name")).toHaveValue("Scout", { timeout: 15_000 });
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("menuitem", { name: "Hull Builder" }).click();
  await expect(page.getByRole("region", { name: "Hull Builder" })).toBeVisible();
}

async function dragType(page: Page, type: string, x: number, y: number) {
  const palette = page.locator(".builder .palette").getByRole("button", { name: type, exact: true });
  await palette.scrollIntoViewIfNeeded();
  const from = await palette.boundingBox();
  if (!from) throw new Error(`${type} missing`);
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(x, y, { steps: 8 });
  await expect(page.locator("[data-builder-preview]")).toBeVisible();
  await page.mouse.up();
}

test("hull builder canvas places, moves, paints, and restores slots", async ({ page }) => {
  await openBuilder(page);
  const canvas = page.locator("[data-builder-canvas]");
  const box = await canvas.boundingBox();
  if (!box) throw new Error("canvas missing");

  await dragType(page, "Engine", box.x + 180, box.y + 160);
  const engine = canvas.getByRole("button", { name: "Engine" });
  await expect(engine).toBeVisible();
  await expect(engine).toContainText("needs 1");

  await page.getByRole("button", { name: "Zoom in" }).click();
  await page.getByRole("button", { name: "Zoom in" }).click();
  await expect(canvas).toHaveAttribute("data-zoom", "1.5");
  await canvas.hover();
  await page.mouse.down({ button: "middle" });
  await page.mouse.move(box.x + box.width / 2 + 40, box.y + box.height / 2 + 24);
  await page.mouse.up({ button: "middle" });

  const drop = { x: box.x + 620, y: box.y + 180 };
  await dragType(page, "Weapon", drop.x, drop.y);
  const weapon = canvas.getByRole("button", { name: "Weapon" });
  await expect(weapon).toBeVisible();
  const zoom = Number(await canvas.getAttribute("data-zoom"));
  const panX = Number(await canvas.getAttribute("data-pan-x"));
  const panY = Number(await canvas.getAttribute("data-pan-y"));
  const expectedX = Math.round((((drop.x - box.x - panX) / zoom) / 32 - 4) * 4) / 4;
  const expectedY = Math.round((((drop.y - box.y - panY) / zoom) / 32 - 4) * 4) / 4;
  await expect(weapon).toHaveAttribute("data-slot-x", String(expectedX));
  await expect(weapon).toHaveAttribute("data-slot-y", String(expectedY));

  const before = await engine.boundingBox();
  if (!before) throw new Error("engine missing");
  await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2);
  await page.mouse.down();
  await page.mouse.move(before.x + before.width / 2 - 48, before.y + before.height / 2 + 64, { steps: 6 });
  await page.mouse.up();
  const moved = await engine.boundingBox();
  expect(moved?.y ?? 0).toBeGreaterThan((before.y ?? 0) + 8);

  await dragType(page, "Cargo", box.x + 160, box.y + box.height - 70);
  const cargo = canvas.getByRole("button", { name: "Cargo" });
  await expect(cargo).toBeVisible();
  const cargoBefore = await cargo.getAttribute("data-w");
  const handle = page.getByLabel("Resize cargo");
  const handleBox = await handle.boundingBox();
  if (!handleBox) throw new Error("cargo handle missing");
  await page.mouse.move(handleBox.x + 4, handleBox.y + 4);
  await page.mouse.down();
  await page.mouse.move(handleBox.x + 40, handleBox.y + 28, { steps: 4 });
  await page.mouse.up();
  await expect(cargo).not.toHaveAttribute("data-w", cargoBefore ?? "");

  await dragType(page, "SpaceDock", box.x + 420, box.y + box.height - 70);
  await expect(canvas.getByRole("button", { name: "Space dock" })).toBeVisible();

  await page.getByRole("button", { name: "Paint" }).click();
  await page.getByRole("button", { name: "Shield", exact: true }).click();
  await weapon.click();
  await expect(canvas.getByRole("button", { name: "Shield" })).toBeVisible();
  await expect(canvas.getByRole("button", { name: "Weapon" })).toHaveCount(0);
  await page.getByRole("button", { name: "Paint" }).click();

  await canvas.getByRole("button", { name: "Engine" }).click();
  await canvas.getByRole("button", { name: "Shield" }).click({ modifiers: ["Shift"] });
  await page.keyboard.press("Delete");
  await expect(canvas.getByRole("button", { name: "Engine" })).toHaveCount(0);
  await expect(canvas.getByRole("button", { name: "Shield" })).toHaveCount(0);
  await page.keyboard.press("Control+z");
  await expect(canvas.getByRole("button", { name: "Engine" })).toBeVisible();
  await expect(canvas.getByRole("button", { name: "Shield" })).toBeVisible();

  await page.screenshot({ path: `${ARTIFACTS}/sdux-builder-canvas-1280.png` });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: `${ARTIFACTS}/sdux-builder-canvas-1440.png` });
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.screenshot({ path: `${ARTIFACTS}/sdux-builder-canvas-1024.png` });
});

test("a saved hull keeps its slot positions in Design mode", async ({ page }) => {
  await openBuilder(page);
  await page.getByRole("button", { name: "Pack actions" }).click();
  const packName = `Canvas pack ${Date.now()}`;
  await page.getByLabel("Pack name").fill(packName);
  await page.getByRole("menuitem", { name: "Create pack" }).click();
  await expect(page.getByLabel("Hull pack").locator("option", { hasText: packName })).toHaveCount(1);
  const canvas = page.locator("[data-builder-canvas]");
  const box = await canvas.boundingBox();
  if (!box) throw new Error("canvas missing");
  const hullName = `Canvas Courier ${Date.now()}`;
  const hullId = hullName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 32);
  await page.getByLabel("Class name").fill(hullName);
  await dragType(page, "Engine", box.x + 180, box.y + 150);
  await dragType(page, "Weapon", box.x + 340, box.y + 230);
  const engineX = Number(await canvas.getByRole("button", { name: "Engine" }).getAttribute("data-slot-x"));
  const engineY = Number(await canvas.getByRole("button", { name: "Engine" }).getAttribute("data-slot-y"));
  const weaponX = Number(await canvas.getByRole("button", { name: "Weapon" }).getAttribute("data-slot-x"));
  const weaponY = Number(await canvas.getByRole("button", { name: "Weapon" }).getAttribute("data-slot-y"));
  await expect(page.getByRole("button", { name: "Save hull" })).toBeEnabled();
  await page.getByRole("button", { name: "Save hull" }).click();
  await expect(page.getByRole("toolbar", { name: "Hull Builder" }).getByLabel("Hull", { exact: true })).not.toHaveValue("");
  await page.getByRole("button", { name: "Open in Design mode" }).click();
  await page.locator(".designer-toolbar").getByRole("button", { name: "New design..." }).click();
  await page.getByLabel("Search hulls").fill(hullName);
  await page.getByRole("dialog", { name: "Available hull types" }).getByRole("button", { name: new RegExp(`^${hullName}`) }).click();
  await expect(page.getByLabel("Design name")).toHaveValue(new RegExp(hullName));
  const saved = await page.evaluate(async (id) => {
    const response = await fetch("/api/designs/hulls", { cache: "no-store" });
    const body = await response.json() as { hulls: { id: string; layout: { slotPositions: { x: number; y: number }[] } | null }[] };
    return body.hulls.find((hull) => hull.id === id)?.layout?.slotPositions ?? [];
  }, hullId);
  expect(saved).toEqual([{ x: engineX, y: engineY }, { x: weaponX, y: weaponY }]);
  await expect(page.locator("[data-slot-index]")).toHaveCount(2);
  await page.screenshot({ path: `${ARTIFACTS}/sdux-builder-canvas-design-1280.png` });
});
