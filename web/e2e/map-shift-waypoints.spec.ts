import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { wrapDistance } from "./fog-contrast";
import { withGamesLock } from "./games-lock";
import { canvasBox, fitMapAndWait, mapViewAttrs, waitForCanvasResize, waitForMapSettled, zoomOutAndWait } from "./map-view";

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
  waypoints: { target: { kind: string; id?: string; x?: number; y?: number }; warp: number; task: { kind: string } }[];
};

type PlayerView = {
  planets: ViewPlanet[];
  fleets: ViewFleet[];
  sensors: { x: number; y: number; range: number; penRange: number }[];
};

const DEST_GAME_ATTEMPTS = 8;

test("shift-click adds fleet waypoints and a plain click still selects", async ({ page, request }) => {
  test.setTimeout(180_000);
  await withGamesLock(async () => {
    await page.setViewportSize({ width: 1440, height: 900 });

    let gameId = "";
    let view: PlayerView | null = null;
    let home: ViewPlanet | undefined;
    let fleet: ViewFleet | undefined;
    let destPlanet: ViewPlanet | null = null;
    for (let attempt = 0; attempt < DEST_GAME_ATTEMPTS; attempt += 1) {
      const opened = await openShiftGame(page, request);
      gameId = opened.gameId;
      view = opened.view;
      home = opened.home;
      fleet = opened.fleet;
      destPlanet = await nearestVisiblePlanet(view, home, page);
      if (destPlanet) break;
      await request.delete(`/api/games/${gameId}?confirm=1`);
    }
    expect(destPlanet).toBeTruthy();
    expect(home && fleet && view).toBeTruthy();
    if (!destPlanet || !home || !fleet || !view) return;

    const canvas = page.locator("canvas");

    await shiftClick(page, (await screenPoint(page, destPlanet))!);
    const afterGuess = await (await request.get(`/api/games/${gameId}/view?draft=1`)).json() as PlayerView;
    expect(afterGuess.fleets.find((item) => item.id === fleet.id)?.waypoints ?? []).toEqual([]);

    await page.getByRole("region", { name: "Fleets" }).getByRole("button", { name: fleet.name }).click();
    await expect(page.getByRole("region", { name: "Fleet", exact: true })).toBeVisible();

    const destPoint = await screenPoint(page, destPlanet);
    expect(destPoint).toBeTruthy();
    await shiftClick(page, destPoint!);
    await expect(page.getByRole("region", { name: "Fleet", exact: true })).toBeVisible();
    await expect(page.getByRole("region", { name: "Fleet", exact: true }).getByText(`Leg 1: ${destPlanet.name}`)).toBeVisible();
    await expect(canvas).toHaveAttribute("data-route-count", "1");

    const afterPlanet = await (await request.get(`/api/games/${gameId}/view?draft=1`)).json() as PlayerView;
    const planetOrders = afterPlanet.fleets.find((item) => item.id === fleet.id)?.waypoints ?? [];
    expect(planetOrders).toHaveLength(2);
    expect(planetOrders[1]?.target).toEqual({ kind: "planet", id: destPlanet.id });
    expect(planetOrders[1]?.warp).toBe(6);
    expect(planetOrders[1]?.task.kind).toBe("none");

    const space = await emptySpacePoint(page, home, view.planets);
    expect(space).toBeTruthy();
    const spaceClick = await screenPoint(page, space!.place);
    expect(spaceClick).toBeTruthy();
    await shiftClick(page, spaceClick!);
    await expect(page.locator(".fleet-panel .planet-queue")).toContainText("Leg 2:");
    await expect(canvas).toHaveAttribute("data-route-count", "1");

    const afterSpace = await (await request.get(`/api/games/${gameId}/view?draft=1`)).json() as PlayerView;
    const spaceOrders = afterSpace.fleets.find((item) => item.id === fleet.id)?.waypoints ?? [];
    expect(spaceOrders).toHaveLength(3);
    expect(spaceOrders[2]?.target.kind).toBe("space");

    await page.locator(".fleet-panel").scrollIntoViewIfNeeded();
    await page.screenshot({ path: "/opt/cursor/artifacts/map-shift-waypoints-1440.png" });
    const beforeNarrow = await canvasBox(page);
    const viewBeforeNarrow = await mapViewAttrs(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await waitForCanvasResize(page, beforeNarrow, viewBeforeNarrow);
    await expect(page.getByRole("region", { name: "Fleet", exact: true })).toBeVisible();
    await page.locator(".fleet-panel").scrollIntoViewIfNeeded();
    await page.screenshot({ path: "/opt/cursor/artifacts/map-shift-waypoints-1280.png" });
    const beforeWide = await canvasBox(page);
    const viewBeforeWide = await mapViewAttrs(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await waitForCanvasResize(page, beforeWide, viewBeforeWide);

    let plainPoint = await screenPoint(page, destPlanet);
    if (!plainPoint) {
      await fitMapAndWait(page);
      plainPoint = await screenPoint(page, destPlanet);
    }
    expect(plainPoint).toBeTruthy();
    await page.mouse.click(plainPoint!.x, plainPoint!.y);
    await expect(page.getByRole("region", { name: "Selection" })).toContainText(destPlanet.name);
    await expect(page.getByRole("region", { name: "Fleet", exact: true })).toHaveCount(0);
    const afterPlain = await (await request.get(`/api/games/${gameId}/view?draft=1`)).json() as PlayerView;
    expect(afterPlain.fleets.find((item) => item.id === fleet.id)?.waypoints ?? []).toHaveLength(3);

    await request.delete(`/api/games/${gameId}?confirm=1`);
  });
});

async function openShiftGame(
  page: Page,
  request: APIRequestContext,
): Promise<{ gameId: string; view: PlayerView; home: ViewPlanet; fleet: ViewFleet }> {
  const listed = await request.get("/api/games");
  for (const game of await listed.json() as { id: string }[]) {
    await request.delete(`/api/games/${game.id}?confirm=1`);
  }

  await page.goto("/");
  await page.getByRole("button", { name: "New Game" }).click();
  await expect(page).toHaveURL(/\/new\/editor$/);
  await page.getByLabel("Game name").fill("Shift waypoints");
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
  await expect(page.getByRole("heading", { name: "Shift waypoints" })).toBeVisible();

  const gameId = page.url().split("/game/")[1] ?? "";
  const view = await (await request.get(`/api/games/${gameId}/view?draft=1`)).json() as PlayerView;
  const home = view.planets.find((planet) => planet.owned && planet.homeworld) ?? view.planets.find((planet) => planet.owned);
  const fleet = view.fleets.find((item) => item.owned);
  expect(home && fleet).toBeTruthy();

  const canvas = page.locator("canvas");
  await expect(canvas).toHaveAttribute("data-map-centered", "1");
  await expect(canvas).toHaveAttribute("data-view-scale", /[0-9]/);
  await expect(canvas).toHaveAttribute("data-route-count", "0");
  await waitForMapSettled(page);
  return { gameId, view, home: home!, fleet: fleet! };
}

async function shiftClick(page: Page, point: { x: number; y: number }): Promise<void> {
  await page.keyboard.down("Shift");
  await page.mouse.click(point.x, point.y);
  await page.keyboard.up("Shift");
}

async function nearestVisiblePlanet(view: PlayerView, home: ViewPlanet, page: Page): Promise<ViewPlanet | null> {
  const candidates = view.planets
    .filter((planet) => planet.id !== home.id && (planet.owned || planet.intel != null || inSensors(planet, view)))
    .slice()
    .sort((left, right) => wrapDistance(left.x, left.y, home.x, home.y) - wrapDistance(right.x, right.y, home.x, home.y));
  for (let step = 0; step < 16; step += 1) {
    for (const planet of candidates) {
      if (await screenPoint(page, planet)) return planet;
    }
    if (!(await zoomOutAndWait(page))) break;
  }
  await fitMapAndWait(page);
  for (const planet of candidates) {
    if (await screenPoint(page, planet)) return planet;
  }
  return null;
}

function inSensors(planet: ViewPlanet, view: PlayerView): boolean {
  return view.sensors.some((sensor) => {
    const reach = Math.max(sensor.range, sensor.penRange);
    return wrapDistance(planet.x, planet.y, sensor.x, sensor.y) <= reach;
  });
}

async function emptySpacePoint(
  page: Page,
  home: ViewPlanet,
  planets: ViewPlanet[],
): Promise<{ click: { x: number; y: number }; place: { x: number; y: number } } | null> {
  for (let step = 0; step < 16; step += 1) {
    for (const delta of [{ x: 18, y: 12 }, { x: -16, y: 14 }, { x: 22, y: -10 }, { x: -20, y: -18 }]) {
      const place = { x: home.x + delta.x, y: home.y + delta.y };
      const click = await screenPoint(page, place);
      if (click && !(await hitsPlanet(page, click, planets))) return { click, place };
    }
    if (!(await zoomOutAndWait(page))) break;
  }
  await fitMapAndWait(page);
  for (const delta of [{ x: 18, y: 12 }, { x: -16, y: 14 }, { x: 22, y: -10 }, { x: -20, y: -18 }, { x: 30, y: 8 }, { x: -28, y: -6 }]) {
    const place = { x: home.x + delta.x, y: home.y + delta.y };
    const click = await screenPoint(page, place);
    if (click && !(await hitsPlanet(page, click, planets))) return { click, place };
  }
  return null;
}

const PLANET_HIT_MIN_PX = 8;
const PLANET_HIT_PAD_PX = 4;

async function hitsPlanet(page: Page, click: { x: number; y: number }, planets: ViewPlanet[]): Promise<boolean> {
  const canvas = page.locator("canvas");
  const radius = Number(await canvas.getAttribute("data-planet-radius"));
  const reach = Math.max(PLANET_HIT_MIN_PX, (Number.isFinite(radius) ? radius : 0) + PLANET_HIT_PAD_PX);
  for (const planet of planets) {
    const point = await screenPoint(page, planet);
    if (point && Math.hypot(point.x - click.x, point.y - click.y) <= reach) return true;
  }
  return false;
}

async function screenPoint(page: Page, place: { x: number; y: number }): Promise<{ x: number; y: number } | null> {
  const canvas = page.locator("canvas");
  const box = await canvas.boundingBox();
  if (!box) return null;
  const scale = Number(await canvas.getAttribute("data-view-scale"));
  const offsetX = Number(await canvas.getAttribute("data-view-offset-x"));
  const offsetY = Number(await canvas.getAttribute("data-view-offset-y"));
  if (!Number.isFinite(scale) || scale <= 0 || !Number.isFinite(offsetX) || !Number.isFinite(offsetY)) return null;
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
