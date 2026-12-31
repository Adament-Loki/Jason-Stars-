import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { fogContrastInView, wrapDistance } from "./fog-contrast";
import { withGamesLock } from "./games-lock";
import { zoomOutAndWait } from "./map-view";

type ViewPlanet = {
  id: string;
  name: string;
  x: number;
  y: number;
  owned: boolean;
  homeworld?: boolean;
  intel: { population?: number } | null;
};

type PlayerView = {
  planets: ViewPlanet[];
  fleets: { id: string; name: string; owned: boolean; orbiting: string | null; waypoints: unknown[] }[];
  sensors: { x: number; y: number; range: number; penRange: number }[];
};

const CONTACT_GAME_ATTEMPTS = 8;

test("fog reveals scanner contacts, routes draw, zoom grows markers, research accepts slider and typed percents", async ({ page, request }) => {
  test.setTimeout(180_000);
  await withGamesLock(async () => {
    await page.setViewportSize({ width: 1440, height: 900 });

    let gameId = "";
    let view: PlayerView | null = null;
    let home: ViewPlanet | undefined;
    let contact: ViewPlanet | undefined;
    for (let attempt = 0; attempt < CONTACT_GAME_ATTEMPTS; attempt += 1) {
      const opened = await openFogGame(page, request);
      gameId = opened.gameId;
      view = opened.view;
      home = opened.home;
      contact = opened.contact;
      if (contact) break;
      await request.delete(`/api/games/${gameId}?confirm=1`);
    }
    expect(contact).toBeTruthy();
    expect(home && view).toBeTruthy();
    if (!contact || !home || !view) return;

    const canvas = page.locator("canvas");
    await expect(canvas).toHaveAttribute("data-fog", "1");
    await expect(canvas).toHaveAttribute("data-map-centered", "1");
    const fogSample = await fogContrastInView(page, home, view.sensors);
    expect(fogSample.scanned).toBeGreaterThan(fogSample.fogged);

    await selectContact(page, contact);
    await expect(page.getByRole("region", { name: "Selection" })).toContainText(contact.name);
    await expect(page.getByRole("region", { name: "Selection" })).toContainText(/Scanned|Not scanned yet/);
    await page.screenshot({ path: "/opt/cursor/artifacts/fog-scanner-1440.png" });
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.screenshot({ path: "/opt/cursor/artifacts/fog-scanner-1280.png" });
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect.poll(async () => canvas.evaluate((node) => node.clientWidth)).toBeGreaterThan(900);

    const radiusBefore = Number(await canvas.getAttribute("data-planet-radius"));
    await page.getByRole("button", { name: "Zoom in" }).click();
    await page.getByRole("button", { name: "Zoom in" }).click();
    const radiusAfter = Number(await canvas.getAttribute("data-planet-radius"));
    expect(radiusAfter).toBeGreaterThan(radiusBefore);
    expect(radiusAfter).toBeLessThan(6.5);
    await page.screenshot({ path: "/opt/cursor/artifacts/fog-zoom-1440.png" });
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.screenshot({ path: "/opt/cursor/artifacts/fog-zoom-1280.png" });
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect.poll(async () => canvas.evaluate((node) => node.clientWidth)).toBeGreaterThan(900);
    await page.getByRole("button", { name: "Fit" }).click();
    const radiusFit = Number(await canvas.getAttribute("data-planet-radius"));
    await page.getByRole("button", { name: "Zoom in" }).click();
    await page.getByRole("button", { name: "Zoom in" }).click();
    const radiusFromFit = Number(await canvas.getAttribute("data-planet-radius"));
    expect(radiusFromFit).toBeGreaterThan(radiusFit);
    expect(radiusFromFit).toBeLessThan(6.5);

    const scout = view.fleets.find((fleet) => fleet.owned && fleet.name === "Scout");
    const dest = view.planets.find((planet) => planet.id !== home!.id);
    expect(scout && dest).toBeTruthy();
    await page.getByRole("region", { name: "Fleets" }).getByRole("button", { name: "Scout" }).click();
    const fleet = page.getByRole("region", { name: "Fleet", exact: true });
    await fleet.getByLabel("Destination").selectOption(dest!.id);
    await fleet.getByRole("button", { name: "Add destination" }).click();
    await expect(fleet.getByText(`Leg 1: ${dest!.name}`)).toBeVisible();
    await expect(canvas).toHaveAttribute("data-route-count", "1");
    await page.screenshot({ path: "/opt/cursor/artifacts/fog-route-1440.png" });
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.screenshot({ path: "/opt/cursor/artifacts/fog-route-1280.png" });
    await page.setViewportSize({ width: 1440, height: 900 });

    await page.getByRole("button", { name: "Research" }).click();
    await expect(page.getByRole("region", { name: "Research" })).toBeVisible();
    const energy = page.getByLabel("Energy allocation slider");
    await energy.fill("40");
    await expect(page.getByLabel("Energy allocation percent")).toHaveValue("40");
    await page.getByLabel("Weapons allocation percent").fill("25");
    await expect(page.getByLabel("Weapons allocation percent")).toHaveValue("25");
    await expect(page.getByLabel("Energy percent")).toBeVisible();
    await page.screenshot({ path: "/opt/cursor/artifacts/fog-research-1440.png" });
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.screenshot({ path: "/opt/cursor/artifacts/fog-research-1280.png" });

    await request.delete(`/api/games/${gameId}?confirm=1`);
  });
});

async function openFogGame(page: Page, request: APIRequestContext): Promise<{
  gameId: string;
  view: PlayerView;
  home: ViewPlanet | undefined;
  contact: ViewPlanet | undefined;
}> {
  const listed = await request.get("/api/games");
  for (const game of await listed.json() as { id: string }[]) {
    await request.delete(`/api/games/${game.id}?confirm=1`);
  }

  await page.goto("/");
  await page.getByRole("button", { name: "New Game" }).click();
  await expect(page).toHaveURL(/\/new\/editor$/);
  await page.getByLabel("Game name").fill("Fog routes");
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page).toHaveURL(/\/new\/events$/);
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page).toHaveURL(/\/new\/players$/);
  const races = ["Jack of All Trades", "Hyper Expansion", "Inner Love", "Alternate Reality"];
  for (const [index, race] of races.entries()) {
    await page.getByLabel(`Race for seat ${index + 1}`).selectOption({ label: race });
  }
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page).toHaveURL(/\/new\/parameters$/);
  await page.getByRole("button", { name: "Create game" }).click();
  await expect(page).toHaveURL(/\/game\/.+/);
  await expect(page.getByRole("heading", { name: "Fog routes" })).toBeVisible();

  const gameId = page.url().split("/game/")[1] ?? "";
  const view = await (await request.get(`/api/games/${gameId}/view?draft=1`)).json() as PlayerView;
  expect(view.sensors.some((sensor) => sensor.range > 0)).toBeTruthy();
  const home = view.planets.find((planet) => planet.owned && planet.homeworld) ?? view.planets.find((planet) => planet.owned);
  const contact = view.planets.find((planet) => !planet.owned && planet.intel && inSensorRange(planet, view));
  return { gameId, view, home, contact };
}

async function selectContact(page: Page, contact: ViewPlanet): Promise<void> {
  let zoomOuts = 0;
  for (let step = 0; step < 16; step += 1) {
    const point = await screenPoint(page, contact);
    if (point && !(await overMapLayers(page, point))) {
      await page.mouse.click(point.x, point.y);
      await restoreZoom(page, zoomOuts);
      return;
    }
    if (!(await zoomOutAndWait(page))) break;
    zoomOuts += 1;
  }
  const point = await screenPoint(page, contact);
  expect(point).toBeTruthy();
  expect(await overMapLayers(page, point!)).toBeFalsy();
  await page.mouse.click(point!.x, point!.y);
  await restoreZoom(page, zoomOuts);
}

async function restoreZoom(page: Page, zoomOuts: number): Promise<void> {
  const canvas = page.locator("canvas");
  for (let step = 0; step < zoomOuts; step += 1) {
    const before = Number(await canvas.getAttribute("data-view-scale"));
    await page.getByRole("button", { name: "Zoom in" }).click();
    await expect.poll(async () => Number(await canvas.getAttribute("data-view-scale"))).toBeGreaterThan(before + 1e-6);
  }
}

async function overMapLayers(page: Page, point: { x: number; y: number }): Promise<boolean> {
  const box = await page.locator(".map-layers").boundingBox();
  if (!box) return false;
  return point.x >= box.x && point.x <= box.x + box.width && point.y >= box.y && point.y <= box.y + box.height;
}

function inSensorRange(planet: ViewPlanet, view: PlayerView): boolean {
  return view.sensors.some((sensor) => {
    const reach = Math.max(sensor.range, sensor.penRange);
    return wrapDistance(planet.x, planet.y, sensor.x, sensor.y) <= reach;
  });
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

