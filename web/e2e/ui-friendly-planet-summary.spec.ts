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
  population?: number;
  mines?: number;
  factories?: number;
  defenses?: number;
  env?: { grav: number; temp: number; rad: number };
  surface?: { ironium: number; boranium: number; germanium: number };
  intel: {
    env?: { grav: number; temp: number; rad: number };
    surface?: { i: number; b: number; g: number };
    owner?: number | null;
    ownerKnown?: boolean;
    habForMe?: number;
  } | null;
};

type View = {
  year: number;
  planets: ViewPlanet[];
  derived?: { habForMe?: Record<string, number>; planets?: Record<string, { resources: number; maxPop: number }> };
};

test("planet summary shows scanned data and hides unscanned data", async ({ page, request }) => {
  test.setTimeout(120_000);
  await withGamesLock(async () => {
    const listed = await request.get("/api/games");
    for (const game of await listed.json() as { id: string }[]) {
      await request.delete(`/api/games/${game.id}?confirm=1`);
    }

    const fixture = JSON.parse(readFileSync(new URL("./fixtures/imported-light.game.json", import.meta.url), "utf8")) as {
      settings: { name: string };
    };
    fixture.settings.name = "UI friendly planet summary";
    const created = await request.post("/api/games/import", { data: fixture });
    expect(created.ok()).toBeTruthy();
    const game = await created.json() as { id: string };

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/game/${game.id}`);
    await expect(page.getByRole("heading", { name: "UI friendly planet summary" })).toBeVisible();
    await waitForMapSettled(page);

    const view = await (await request.get(`/api/games/${game.id}/view?draft=1`)).json() as View;
    const home = view.planets.find((planet) => planet.owned && planet.homeworld) ?? view.planets.find((planet) => planet.owned);
    const bumgu = view.planets.find((planet) => planet.name === "Bumgu")
      ?? view.planets.find((planet) => !planet.owned && planet.intel?.env);
    const contact = view.planets.find((planet) => !planet.owned && planet.intel && !planet.intel.env);
    const unexplored = view.planets.find((planet) => !planet.owned && planet.intel === null);
    expect(home).toBeTruthy();
    expect(bumgu).toBeTruthy();
    expect(contact).toBeTruthy();

    const summary = page.getByRole("region", { name: "Planet summary" });

    await page.getByRole("region", { name: "Planets" }).getByRole("button", { name: home!.name }).click();
    await expect(summary).toContainText(home!.name);
    await expect(summary.getByText("Owned", { exact: true })).toBeVisible();
    const homeHab = view.derived?.habForMe?.[home!.id];
    expect(homeHab).toEqual(expect.any(Number));
    await expect(summary).toContainText(habitabilityText(homeHab!));
    await expect(summary).toContainText(home!.population!.toLocaleString());
    await expect(summary).toContainText(String(home!.mines));
    await expect(summary).toContainText(String(home!.factories));
    await expect(summary).toContainText(String(home!.defenses));
    await expect(summary).toContainText(`${home!.env!.grav}`);
    await expect(summary).toContainText(`${home!.surface!.ironium} kT`);
    await expect(page.getByRole("region", { name: "Planet", exact: true })).toBeVisible();
    await expect(page.getByRole("region", { name: "Planet", exact: true }).locator("dl.planet-stats")).toHaveCount(0);
    await page.screenshot({ path: `${ARTIFACTS}/ui-friendly-planet-summary-homeworld-1440.png`, fullPage: true });
    await resizeAndWait(page, 1024, 768);
    await page.screenshot({ path: `${ARTIFACTS}/ui-friendly-planet-summary-homeworld-1024.png`, fullPage: true });

    await resizeAndWait(page, 1440, 900);
    await selectPlanet(page, bumgu!);
    await expect(summary).toContainText(bumgu!.name);
    await expect(summary.getByText("Scanned", { exact: true })).toBeVisible();
    const bumguHab = view.derived?.habForMe?.[bumgu!.id] ?? bumgu!.intel?.habForMe;
    expect(bumguHab).toEqual(expect.any(Number));
    await expect(summary).toContainText(habitabilityText(bumguHab!));
    if (bumgu!.intel?.ownerKnown && bumgu!.intel.owner === null) {
      await expect(summary).toContainText("Uninhabited");
    }
    await expect(summary.getByText("Gravity", { exact: true })).toBeVisible();
    await expect(summary.getByText("Ironium", { exact: true })).toBeVisible();
    await expect(summary).toContainText(String(bumgu!.intel!.env!.grav));
    await page.screenshot({ path: `${ARTIFACTS}/ui-friendly-planet-summary-scanned-1440.png`, fullPage: true });
    await resizeAndWait(page, 1024, 768);
    await page.screenshot({ path: `${ARTIFACTS}/ui-friendly-planet-summary-scanned-1024.png`, fullPage: true });

    await resizeAndWait(page, 1440, 900);
    await selectPlanet(page, contact!);
    await expect(summary).toContainText(contact!.name);
    await expect(summary.getByText("Not scanned yet")).toHaveCount(2);
    await expect(summary.getByText("Gravity", { exact: true })).toHaveCount(0);
    await expect(summary.getByText("Ironium", { exact: true })).toHaveCount(0);
    await expect(summary.getByText("Habitable")).toHaveCount(0);
    await expect(summary.getByText("Hostile")).toHaveCount(0);
    await page.screenshot({ path: `${ARTIFACTS}/ui-friendly-planet-summary-contact-1440.png`, fullPage: true });
    await resizeAndWait(page, 1024, 768);
    await page.screenshot({ path: `${ARTIFACTS}/ui-friendly-planet-summary-contact-1024.png`, fullPage: true });

    if (unexplored) {
      await resizeAndWait(page, 1440, 900);
      const point = await screenPoint(page, unexplored);
      if (point && !(await overMapLayers(page, point))) {
        await page.mouse.click(point.x, point.y);
      }
      const selection = page.getByRole("region", { name: "Selection" });
      await expect(selection.getByText("Gravity", { exact: true })).toHaveCount(0);
      await expect(selection.getByText("Ironium", { exact: true })).toHaveCount(0);
      await expect(selection.getByText("Habitable")).toHaveCount(0);
      await expect(selection.getByText("Hostile")).toHaveCount(0);
    }

    await request.delete(`/api/games/${game.id}?confirm=1`);
  });
});

function habitabilityText(hab: number): string {
  if (hab >= 0) return `Habitable +${hab}%`;
  return `Hostile −${Math.abs(hab)}%`;
}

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
  const point = await screenPoint(page, planet);
  expect(point).toBeTruthy();
  await page.mouse.click(point!.x, point!.y);
  await expect(page.getByRole("region", { name: "Planet summary" })).toContainText(planet.name);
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
