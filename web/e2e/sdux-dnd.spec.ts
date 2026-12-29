import { mkdirSync } from "node:fs";
import { expect, test, type Locator, type Page } from "@playwright/test";

const ARTIFACTS = "/opt/cursor/artifacts";
mkdirSync(ARTIFACTS, { recursive: true });

async function openHost(page: Page, host: "Ship Editor" | "Ship Designer") {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/admin");
  await page.getByRole("button", { name: host, exact: true }).click();
  await expect(page.getByLabel("Design name")).toBeVisible({ timeout: 15_000 });
  await expect(page.locator("button.part-row").first()).toBeVisible();
}

async function newHull(page: Page, name: string, starbase = false) {
  if (starbase) await page.getByRole("button", { name: "Starbases" }).click();
  await page.locator(".designer-toolbar").getByRole("button", { name: "New design..." }).click();
  await page.getByLabel("Search hulls").fill(name);
  await page.getByRole("dialog", { name: "Available hull types" }).getByRole("button", { name: new RegExp(`^${name}`) }).click();
  await expect(page.getByLabel("Design name")).toHaveValue(new RegExp(name));
  await expect(page.locator("button.part-row").first()).toBeVisible();
}

async function dragTo(page: Page, from: Locator, to: Locator, modifier?: "Shift" | "Control") {
  await from.scrollIntoViewIfNeeded();
  await to.scrollIntoViewIfNeeded();
  const start = await from.boundingBox();
  const end = await to.boundingBox();
  if (!start || !end) throw new Error("drag target missing");
  if (modifier) await page.keyboard.down(modifier);
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(end.x + end.width / 2, end.y + end.height / 2, { steps: 12 });
  return page.locator(".ghost-badge");
}

async function drop(page: Page, modifier?: "Shift" | "Control") {
  await page.mouse.up();
  if (modifier) await page.keyboard.up(modifier);
}

for (const host of ["Ship Editor", "Ship Designer"] as const) {
  test(`drag and keyboard placement follow the placement rule in ${host}`, async ({ page }) => {
    await openHost(page, host);
    const weaponHull = host === "Ship Editor" ? "Battleship" : "Space Station";
    const weaponCapacity = host === "Ship Editor" ? 6 : 16;
    await newHull(page, weaponHull, host === "Ship Designer");

    const laser = page.locator("button.part-row[data-part-id='laser']");
    const weapon = page.getByRole("gridcell", { name: /Weapon slot/ }).first();
    const badge = await dragTo(page, laser, weapon);
    await expect(badge).toHaveText("+1");
    await expect(weapon).toHaveClass(/compatible/);
    await expect(page.getByRole("gridcell", { name: /Engine slot|Shield slot/ }).first()).toHaveClass(/incompatible/);
    await drop(page);
    await expect(weapon).toContainText(`1 of ${weaponCapacity}`);
    await page.keyboard.press("Control+z");
    await expect(weapon).toContainText(`up to ${weaponCapacity}`);

    await dragTo(page, laser, weapon, "Shift");
    await expect(page.locator(".ghost-badge")).toHaveText("+4");
    await drop(page, "Shift");
    await expect(weapon).toContainText(`4 of ${weaponCapacity}`);
    await page.keyboard.press("Control+z");

    await dragTo(page, laser, weapon, "Control");
    await expect(page.locator(".ghost-badge")).toHaveText(`fill ${weaponCapacity}`);
    await drop(page, "Control");
    await expect(weapon).toContainText(`${weaponCapacity} of ${weaponCapacity}`);
    await page.keyboard.press("Control+z");

    await dragTo(page, laser, weapon);
    await page.keyboard.press("Escape");
    await drop(page);
    await expect(weapon).toContainText(`up to ${weaponCapacity}`);

    await dragTo(page, laser, weapon);
    await drop(page);
    await expect(weapon).toContainText(`1 of ${weaponCapacity}`);
    const second = page.getByRole("gridcell", { name: /Weapon slot/ }).nth(1);
    await dragTo(page, weapon, second);
    await drop(page);
    await expect(second).toContainText(`1 of ${weaponCapacity}`);
    await expect(weapon).toContainText(`up to ${weaponCapacity}`);
    await page.keyboard.press("Control+z");
    await expect(weapon).toContainText(`1 of ${weaponCapacity}`);

    await dragTo(page, weapon, page.locator(".part-list"));
    await expect(page.locator(".ghost-badge")).toHaveText("remove");
    await drop(page);
    await expect(weapon).toContainText(`up to ${weaponCapacity}`);
    await page.keyboard.press("Control+z");
    await expect(weapon).toContainText(`1 of ${weaponCapacity}`);
    await page.keyboard.press("Control+z");

    await laser.focus();
    await page.keyboard.press("g");
    await expect(page.locator("[aria-live='polite']")).toContainText(/Laser over Weapon slot/);
    await page.keyboard.press("Enter");
    await expect(weapon).toContainText(`1 of ${weaponCapacity}`);

    if (host === "Ship Editor") {
      await page.keyboard.press("Control+z");
      const engine = page.getByRole("gridcell", { name: /Engine slot/ }).first();
      await page.getByRole("button", { name: "Fits selected slot" }).click();
      await page.getByLabel("Search parts").fill("Alpha Drive 8");
      const drive = page.locator("button.part-row[data-part-id='alpha-drive-8']");
      await dragTo(page, drive, engine);
      await expect(page.locator(".ghost-badge")).toHaveText("fill 3");
      await drop(page);
      await expect(engine).toContainText("3 of 3");
      await page.keyboard.press("Control+z");

      const maneuver = page.getByRole("gridcell", { name: /ManeuverEngine slot/ }).first();
      await page.getByLabel("Search parts").fill("Gravimetric Vector Drive");
      const battle = page.locator("button.part-row[data-part-id='gravimetric-vector-drive']");
      await dragTo(page, battle, maneuver);
      await drop(page);
      await expect(maneuver).toContainText("1 of 1");
    } else {
      await openHost(page, host);
      const engine = page.getByRole("gridcell", { name: /Engine slot/ }).first();
      await engine.click();
      await page.keyboard.press("Delete");
      await expect(engine).toContainText(/needs 1|up to 1/);
      await expect(page.getByRole("button", { name: "Save" })).toBeDisabled();
      await page.getByRole("button", { name: "Fits selected slot" }).click();
      await page.getByLabel("Search parts").fill("Cinder Drive");
      const drive = page.locator("button.part-row[data-part-id='cinder-drive']");
      await dragTo(page, drive, engine);
      await expect(page.locator(".ghost-badge")).toHaveText("fill 1");
      await drop(page);
      await expect(engine).toContainText("1 of 1");
      await expect(page.getByRole("button", { name: "Save" })).toBeEnabled();
    }

    const slug = host === "Ship Editor" ? "editor" : "designer";
    await page.screenshot({ path: `${ARTIFACTS}/sdux-dnd-${slug}-1280.png` });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.screenshot({ path: `${ARTIFACTS}/sdux-dnd-${slug}-1440.png` });
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.screenshot({ path: `${ARTIFACTS}/sdux-dnd-${slug}-1024.png` });
  });
}
