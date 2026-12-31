import { mkdirSync, readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { withGamesLock } from "./games-lock";
import { canvasBox, waitForCanvasResize, waitForMapSettled, zoomOutAndWait } from "./map-view";

const ARTIFACTS = "/opt/cursor/artifacts";
mkdirSync(ARTIFACTS, { recursive: true });

type ViewPlanet = {
  id: string;
  name: string;
  x: number;
  y: number;
  owned: boolean;
  homeworld?: boolean;
  env?: { grav: number; temp: number; rad: number };
  surface?: { ironium: number; boranium: number; germanium: number };
  conc?: { ironium: number; boranium: number; germanium: number };
  intel: {
    env?: { grav: number; temp: number; rad: number };
    surface?: { i: number; b: number; g: number };
    conc?: { i: number; b: number; g: number };
  } | null;
};

test("habitability and mineral graphics match owned and scanned planets", async ({ page, request }) => {
  test.setTimeout(120_000);
  await withGamesLock(async () => {
    const listed = await request.get("/api/games");
    for (const game of await listed.json() as { id: string }[]) {
      await request.delete(`/api/games/${game.id}?confirm=1`);
    }

    const fixture = JSON.parse(readFileSync(new URL("./fixtures/imported-light.game.json", import.meta.url), "utf8")) as {
      settings: { name: string };
    };
    fixture.settings.name = "UI friendly hab minerals";
    const created = await request.post("/api/games/import", { data: fixture });
    expect(created.ok()).toBeTruthy();
    const game = await created.json() as { id: string };

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/game/${game.id}`);
    await expect(page.getByRole("heading", { name: "UI friendly hab minerals" })).toBeVisible();
    await waitForMapSettled(page);

    const view = await (await request.get(`/api/games/${game.id}/view?draft=1`)).json() as {
      planets: ViewPlanet[];
      me: { raceSpec: { habLo: number[]; habHi: number[]; immune: boolean[] } };
      derived?: { habForMe?: Record<string, number> };
    };
    const home = view.planets.find((planet) => planet.owned && planet.homeworld) ?? view.planets.find((planet) => planet.owned);
    const bumgu = view.planets.find((planet) => planet.name === "Bumgu")
      ?? view.planets.find((planet) => !planet.owned && planet.intel?.env);
    expect(home).toBeTruthy();
    expect(bumgu).toBeTruthy();

    const summary = page.getByRole("region", { name: "Planet summary" });
    await page.getByRole("region", { name: "Planets" }).getByRole("button", { name: home!.name }).click();
    await expect(summary.getByLabel("Habitability bars")).toBeVisible();
    await expect(summary.locator(".hab-bar-outside")).toHaveCount(0);
    await expect(summary.getByLabel("Mineral bars")).toBeVisible();
    await expect(summary).toContainText(`${home!.surface!.ironium.toLocaleString("en-US")} kT · ${home!.conc!.ironium}%`);

    const gravity = summary.getByLabel(/Gravity /);
    await gravity.hover();
    await expect(gravity.getByRole("tooltip")).toContainText(`Gravity ${home!.env!.grav}`);
    await expect(gravity.getByRole("tooltip")).toContainText(`your range ${view.me.raceSpec.habLo[0]} to ${view.me.raceSpec.habHi[0]}`);
    await gravity.focus();
    await expect(gravity.getByRole("tooltip")).toBeVisible();
    await page.getByRole("heading", { name: "UI friendly hab minerals" }).click();

    await page.screenshot({ path: `${ARTIFACTS}/ui-friendly-hab-mineral-homeworld-1440.png`, fullPage: true });
    await resizeAndWait(page, 1024, 768);
    await page.screenshot({ path: `${ARTIFACTS}/ui-friendly-hab-mineral-homeworld-1024.png`, fullPage: true });

    await resizeAndWait(page, 1440, 900);
    await selectPlanet(page, bumgu!);
    await expect(summary).toContainText(bumgu!.name);
    await expect(summary).toContainText("Hostile");
    const outside = summary.locator(".hab-bar-outside");
    expect(await outside.count()).toBeGreaterThan(0);
    const ironium = Math.round(bumgu!.intel!.surface!.i);
    await expect(summary).toContainText(`${ironium.toLocaleString("en-US")} kT · ${bumgu!.intel!.conc!.i}%`);

    const radiation = summary.getByLabel(/Radiation /);
    await radiation.focus();
    await expect(radiation.getByRole("tooltip")).toContainText(`Radiation ${bumgu!.intel!.env!.rad}`);
    await page.getByRole("heading", { name: "UI friendly hab minerals" }).click();

    await page.getByRole("button", { name: /Scale / }).click();
    await expect(page.getByRole("button", { name: "Scale 5,000 kT" })).toBeVisible();
    await page.getByRole("button", { name: "Scale 5,000 kT" }).click();
    await page.getByRole("button", { name: "Scale 500 kT" }).click();
    await expect(page.getByRole("button", { name: "Scale 1,500 kT" })).toBeVisible();

    await page.screenshot({ path: `${ARTIFACTS}/ui-friendly-hab-mineral-scanned-1440.png`, fullPage: true });
    await resizeAndWait(page, 1024, 768);
    await page.screenshot({ path: `${ARTIFACTS}/ui-friendly-hab-mineral-scanned-1024.png`, fullPage: true });

    await request.delete(`/api/games/${game.id}?confirm=1`);
  });
});

async function resizeAndWait(page: Page, width: number, height: number): Promise<void> {
  const previous = await canvasBox(page);
  await page.setViewportSize({ width, height });
  await waitForCanvasResize(page, previous);
}

async function selectPlanet(page: Page, planet: ViewPlanet): Promise<void> {
  for (let step = 0; step < 16; step += 1) {
    const point = await screenPoint(page, planet);
    if (point && !(await overMapLayers(page, point))) {
      await page.mouse.click(point.x, point.y);
      await expect(page.getByRole("region", { name: "Planet summary" })).toContainText(planet.name);
      return;
    }
    if (!(await zoomOutAndWait(page))) break;
  }
  throw new Error(`Could not click ${planet.name}`);
}

async function overMapLayers(page: Page, point: { x: number; y: number }): Promise<boolean> {
  const box = await page.locator(".map-layers").boundingBox();
  if (!box) return false;
  return point.x >= box.x && point.x <= box.x + box.width && point.y >= box.y && point.y <= box.y + box.height;
}

async function screenPoint(page: Page, place: { x: number; y: number }): Promise<{ x: number; y: number } | null> {
  const canvas = page.locator("canvas");
  const box = await canvas.boundingBox();
  if (!box) return null;
  const scale = Number(await canvas.getAttribute("data-view-scale"));
  const offsetX = Number(await canvas.getAttribute("data-view-offset-x"));
  const offsetY = Number(await canvas.getAttribute("data-view-offset-y"));
  const sizeY = await page.evaluate(() => {
    const label = document.querySelector("canvas")?.getAttribute("aria-label") ?? "";
    const match = label.match(/by (\d+) light years/);
    return match ? Number(match[1]) : 0;
  });
  const x = box.x + offsetX + place.x * scale;
  const y = box.y + offsetY + (sizeY - place.y) * scale;
  if (x < box.x || y < box.y || x > box.x + box.width || y > box.y + box.height) return null;
  return { x, y };
}
