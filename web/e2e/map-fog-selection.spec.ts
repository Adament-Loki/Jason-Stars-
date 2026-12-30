import { expect, test, type Page } from "@playwright/test";
import { withGamesLock } from "./games-lock";

type ViewPlanet = {
  id: string;
  name: string;
  x: number;
  y: number;
  owned: boolean;
  homeworld?: boolean;
  intel: unknown;
};

type ViewFleet = {
  id: string;
  name: string;
  owned: boolean;
  orbiting: string | null;
  x: number;
  y: number;
};

type PlayerView = {
  planets: ViewPlanet[];
  fleets: ViewFleet[];
  sensors: { x: number; y: number; range: number; penRange: number }[];
};

test("new game map centers on the homeworld, hides fog, and cycles fleets", async ({ page, request }) => {
  test.setTimeout(180_000);
  await withGamesLock(async () => {
    const listed = await request.get("/api/games");
    for (const game of await listed.json() as { id: string }[]) {
      await request.delete(`/api/games/${game.id}?confirm=1`);
    }

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await page.getByRole("button", { name: "New Game" }).click();
    await expect(page).toHaveURL(/\/new\/editor$/);
    await page.getByLabel("Game name").fill("Map fog");
    await page.getByRole("button", { name: "Next" }).click();
    await expect(page).toHaveURL(/\/new\/events$/);
    await page.getByRole("button", { name: "Next" }).click();
    await expect(page).toHaveURL(/\/new\/players$/);
    const races = ["Hyper Expansion", "Alternate Reality", "Jack of All Trades", "Inner Love"];
    for (const [index, race] of races.entries()) {
      await page.getByLabel(`Race for seat ${index + 1}`).selectOption({ label: race });
    }
    await page.getByRole("button", { name: "Next" }).click();
    await expect(page).toHaveURL(/\/new\/parameters$/);
    await page.getByRole("button", { name: "Create game" }).click();
    await expect(page).toHaveURL(/\/game\/.+/);
    await expect(page.getByRole("heading", { name: "Map fog" })).toBeVisible();

    const gameId = page.url().split("/game/")[1] ?? "";
    const view = await (await request.get(`/api/games/${gameId}/view?draft=1`)).json() as PlayerView;
    const home = view.planets.find((planet) => planet.owned && planet.homeworld) ?? view.planets.find((planet) => planet.owned);
    expect(home).toBeTruthy();
    expect(view.sensors.length).toBeGreaterThan(0);

    const canvas = page.locator("canvas");
    await expect(canvas).toHaveAttribute("data-fog", "1");
    await expect(canvas).toHaveAttribute("data-map-centered", "1");
    await expect.poll(async () => homeOffset(page, home!)).toBeLessThan(48);

    await page.screenshot({ path: "/opt/cursor/artifacts/map-fog-homeworld-1440.png" });
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect.poll(async () => homeOffset(page, home!)).toBeLessThan(48);
    await page.screenshot({ path: "/opt/cursor/artifacts/map-fog-homeworld-1280.png" });
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect.poll(async () => homeOffset(page, home!)).toBeLessThan(48);

    const hidden = view.planets.find((planet) => !planet.owned && planet.intel == null && farFromSensors(planet, view));
    expect(hidden).toBeTruthy();
    const hiddenPoint = await screenPoint(page, hidden!);
    if (hiddenPoint) {
      await page.mouse.click(hiddenPoint.x, hiddenPoint.y);
      await expect(page.getByRole("region", { name: "Selection" })).not.toContainText(hidden!.name);
    }
    const fogSample = await fogContrast(page, home!, hidden!);
    expect(fogSample.scanned).toBeGreaterThan(fogSample.fogged);

    const scaleBefore = Number(await canvas.getAttribute("data-view-scale"));
    await canvas.hover();
    await page.mouse.wheel(0, -480);
    await expect(canvas).toHaveAttribute("data-view-scale", String(scaleBefore));
    await page.getByRole("button", { name: "Zoom in" }).click();
    const scaleIn = Number(await canvas.getAttribute("data-view-scale"));
    expect(scaleIn).toBeGreaterThan(scaleBefore);
    await page.getByRole("button", { name: "Zoom out" }).click();
    const scaleOut = Number(await canvas.getAttribute("data-view-scale"));
    expect(scaleOut).toBeLessThan(scaleIn);

    const homeFleets = view.fleets.filter((fleet) => fleet.owned && (fleet.orbiting === home!.id || (fleet.x === home!.x && fleet.y === home!.y)));
    expect(homeFleets.length).toBeGreaterThan(0);
    const homePoint = await screenPoint(page, home!);
    expect(homePoint).toBeTruthy();
    await page.mouse.click(homePoint!.x, homePoint!.y);
    await expect(page.getByRole("region", { name: "Planet", exact: true })).toBeVisible();
    await page.mouse.click(homePoint!.x, homePoint!.y);
    await expect(page.getByRole("region", { name: "Fleet", exact: true })).toBeVisible();
    for (let step = 1; step < homeFleets.length; step += 1) {
      await page.mouse.click(homePoint!.x, homePoint!.y);
      await expect(page.getByRole("region", { name: "Fleet", exact: true })).toBeVisible();
    }
    await page.mouse.click(homePoint!.x, homePoint!.y);
    await expect(page.getByRole("region", { name: "Planet", exact: true })).toBeVisible();

    await request.delete(`/api/games/${gameId}?confirm=1`);
  });
});

async function homeOffset(page: Page, home: ViewPlanet): Promise<number> {
  const point = await screenPoint(page, home);
  const canvas = page.locator("canvas");
  const box = await canvas.boundingBox();
  if (!point || !box) return Number.POSITIVE_INFINITY;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  return Math.hypot(point.x - cx, point.y - cy);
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

function farFromSensors(planet: ViewPlanet, view: PlayerView): boolean {
  return view.sensors.every((sensor) => {
    const reach = Math.max(sensor.range, sensor.penRange);
    return Math.hypot(planet.x - sensor.x, planet.y - sensor.y) > reach + 40;
  });
}

async function fogContrast(page: Page, home: ViewPlanet, hidden: ViewPlanet): Promise<{ scanned: number; fogged: number }> {
  return page.evaluate(({ home, hidden }) => {
    const canvas = document.querySelector("canvas");
    if (!(canvas instanceof HTMLCanvasElement)) return { scanned: 0, fogged: 0 };
    const context = canvas.getContext("2d");
    if (!context) return { scanned: 0, fogged: 0 };
    const scale = Number(canvas.dataset.viewScale);
    const offsetX = Number(canvas.dataset.viewOffsetX);
    const offsetY = Number(canvas.dataset.viewOffsetY);
    const label = canvas.getAttribute("aria-label") ?? "";
    const match = label.match(/by (\d+) light years/);
    const sizeY = match ? Number(match[1]) : 0;
    const dpr = window.devicePixelRatio || 1;
    const sample = (x: number, y: number) => {
      const sx = Math.round((offsetX + x * scale) * dpr);
      const sy = Math.round((offsetY + (sizeY - y) * scale) * dpr);
      const pixel = context.getImageData(Math.max(0, sx), Math.max(0, sy), 1, 1).data;
      return (pixel[0] ?? 0) + (pixel[1] ?? 0) + (pixel[2] ?? 0);
    };
    return {
      scanned: sample(home.x + 8, home.y),
      fogged: sample(hidden.x, hidden.y),
    };
  }, { home, hidden });
}
