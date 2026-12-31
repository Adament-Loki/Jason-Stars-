import { expect, test, type Page } from "@playwright/test";
import { fogContrastInView, wrapDistance } from "./fog-contrast";
import { withGamesLock } from "./games-lock";
import { canvasBox, mapViewAttrs, waitForCanvasResize, zoomOutAndWait } from "./map-view";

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
    await expect.poll(async () => homeCenterSlack(page, home!)).toBeLessThan(3);

    await page.screenshot({ path: "/opt/cursor/artifacts/map-fog-homeworld-1440.png" });
    const beforeNarrow = await canvasBox(page);
    const viewBeforeNarrow = await mapViewAttrs(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await waitForCanvasResize(page, beforeNarrow, viewBeforeNarrow);
    await expect.poll(async () => homeCenterSlack(page, home!)).toBeLessThan(3);
    await page.screenshot({ path: "/opt/cursor/artifacts/map-fog-homeworld-1280.png" });
    const beforeWide = await canvasBox(page);
    const viewBeforeWide = await mapViewAttrs(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await waitForCanvasResize(page, beforeWide, viewBeforeWide);
    await expect.poll(async () => homeCenterSlack(page, home!)).toBeLessThan(3);

    const hidden = view.planets.find((planet) => !planet.owned && planet.intel == null && farFromSensors(planet, view));
    expect(hidden).toBeTruthy();
    const hiddenPoint = await screenPoint(page, hidden!);
    if (hiddenPoint) {
      await page.mouse.click(hiddenPoint.x, hiddenPoint.y);
      await expect(page.getByRole("region", { name: "Selection" })).not.toContainText(hidden!.name);
    }
    const fogSample = await fogContrastInView(page, home!, view.sensors);
    expect(fogSample.scanned).toBeGreaterThan(fogSample.fogged);

    const scaleBefore = Number(await canvas.getAttribute("data-view-scale"));
    await canvas.hover();
    await page.mouse.wheel(0, -480);
    await expect(canvas).toHaveAttribute("data-view-scale", String(scaleBefore));
    const zoomCap = await canvas.evaluate((node) => {
      const label = node.getAttribute("aria-label") ?? "";
      const match = label.match(/(\d+) by (\d+) light years/);
      const sizeX = match ? Number(match[1]) : 0;
      const sizeY = match ? Number(match[2]) : 0;
      const fitScale = Math.min((node.clientWidth - 72) / sizeX, (node.clientHeight - 72) / sizeY);
      return fitScale * 48;
    });
    await page.getByRole("button", { name: "Zoom in" }).click();
    if (scaleBefore < zoomCap - 1e-6) {
      await expect.poll(async () => Number(await canvas.getAttribute("data-view-scale"))).toBeGreaterThan(scaleBefore);
    } else {
      await expect.poll(async () => Number(await canvas.getAttribute("data-view-scale"))).toBeCloseTo(scaleBefore, 5);
    }
    const scaleIn = Number(await canvas.getAttribute("data-view-scale"));
    expect(await zoomOutAndWait(page)).toBeTruthy();
    const scaleOut = Number(await canvas.getAttribute("data-view-scale"));
    expect(scaleOut).toBeLessThan(scaleIn);

    const homeFleets = view.fleets.filter((fleet) => fleet.owned && (fleet.orbiting === home!.id || (fleet.x === home!.x && fleet.y === home!.y)));
    expect(homeFleets.length).toBeGreaterThan(0);
    const homePoint = await clickPoint(page, home!);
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

/** How much farther the homeworld sits from the canvas center than clamp and the zoom cap allow. */
async function homeCenterSlack(page: Page, home: ViewPlanet): Promise<number> {
  const point = await screenPoint(page, home);
  const canvas = page.locator("canvas");
  const box = await canvas.boundingBox();
  if (!point || !box) return Number.POSITIVE_INFINITY;
  const view = await canvas.evaluate((node) => {
    const label = node.getAttribute("aria-label") ?? "";
    const match = label.match(/(\d+) by (\d+) light years/);
    return {
      width: node.clientWidth,
      height: node.clientHeight,
      sizeX: match ? Number(match[1]) : 0,
      sizeY: match ? Number(match[2]) : 0,
    };
  });
  if (view.width < 2 || view.height < 2 || view.sizeX <= 0 || view.sizeY <= 0) return Number.POSITIVE_INFINITY;
  const actual = Math.hypot(point.x - (box.x + box.width / 2), point.y - (box.y + box.height / 2));
  return actual - closestClampedOffset(view.width, view.height, home, view.sizeX, view.sizeY);
}

/** Nearest the homeworld can sit to the canvas center while the board still covers the canvas. */
function closestClampedOffset(
  width: number,
  height: number,
  home: { x: number; y: number },
  sizeX: number,
  sizeY: number,
): number {
  const fitScale = Math.min((width - 72) / sizeX, (height - 72) / sizeY);
  const scale = fitScale * 48;
  let offsetX = width / 2 - home.x * scale;
  let offsetY = height / 2 - (sizeY - home.y) * scale;
  const mapWidth = sizeX * scale;
  const mapHeight = sizeY * scale;
  if (mapWidth <= width) offsetX = (width - mapWidth) / 2;
  else offsetX = Math.min(0, Math.max(width - mapWidth, offsetX));
  if (mapHeight <= height) offsetY = (height - mapHeight) / 2;
  else offsetY = Math.min(0, Math.max(height - mapHeight, offsetY));
  const sx = offsetX + home.x * scale;
  const sy = offsetY + (sizeY - home.y) * scale;
  return Math.hypot(sx - width / 2, sy - height / 2);
}

/** Click inside the canvas when the homeworld sits on the rim after the board clamp. */
async function clickPoint(page: Page, place: { x: number; y: number }): Promise<{ x: number; y: number } | null> {
  const point = await screenPoint(page, place);
  const box = await page.locator("canvas").boundingBox();
  if (!point || !box) return null;
  const inset = 4;
  return {
    x: Math.min(box.x + box.width - inset, Math.max(box.x + inset, point.x)),
    y: Math.min(box.y + box.height - inset, Math.max(box.y + inset, point.y)),
  };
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
    return wrapDistance(planet.x, planet.y, sensor.x, sensor.y) > reach + 40;
  });
}
