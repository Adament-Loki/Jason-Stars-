import { expect, test, type Page } from "@playwright/test";
import { fogContrastInView, wrapDistance } from "./fog-contrast";
import { withGamesLock } from "./games-lock";
import { canvasBox, mapViewAttrs, waitForCanvasResize, zoomOutAndWait } from "./map-view";

const HOME_CLICK_INSET_PX = 4;
const HOME_REVEAL_ATTEMPTS = 16;
const HOME_PAN_MARGIN_PX = 28;
const HOME_PAN_STEPS = 8;
const HOME_PAN_MIN_PX = 8;
const HOME_HIT_REACH_PX = 10;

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
    const homePoint = await revealHomeClickPoint(page, home!);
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
  return {
    x: Math.min(box.x + box.width - HOME_CLICK_INSET_PX, Math.max(box.x + HOME_CLICK_INSET_PX, point.x)),
    y: Math.min(box.y + box.height - HOME_CLICK_INSET_PX, Math.max(box.y + HOME_CLICK_INSET_PX, point.y)),
  };
}

/**
 * Zoom and fog sampling can leave a rim homeworld off the canvas.
 * Pan it back into a clear click without selecting anything first.
 */
async function revealHomeClickPoint(page: Page, home: { x: number; y: number }): Promise<{ x: number; y: number } | null> {
  for (let attempt = 0; attempt < HOME_REVEAL_ATTEMPTS; attempt += 1) {
    const point = await clearHomeClickPoint(page, home);
    if (point) return point;
    const panned = await panHomeworldIntoClearCanvas(page, home);
    if (!panned && !(await zoomOutAndWait(page))) break;
  }
  return clearHomeClickPoint(page, home);
}

async function clearHomeClickPoint(page: Page, home: { x: number; y: number }): Promise<{ x: number; y: number } | null> {
  const raw = await rawScreenPoint(page, home);
  const box = await page.locator("canvas").boundingBox();
  if (!raw || !box) return null;
  if (raw.x < box.x || raw.y < box.y || raw.x > box.x + box.width || raw.y > box.y + box.height) return null;
  const candidate = await clickPoint(page, home);
  if (candidate && !(await overBlockingOverlay(page, candidate))) return candidate;
  const clear = await nearestClearHit(page, raw, box);
  return clear;
}

async function nearestClearHit(
  page: Page,
  raw: { x: number; y: number },
  box: { x: number; y: number; width: number; height: number },
): Promise<{ x: number; y: number } | null> {
  const offsets = [0, -4, 4, -8, 8, -HOME_HIT_REACH_PX, HOME_HIT_REACH_PX];
  for (const dy of offsets) {
    for (const dx of offsets) {
      if (dx * dx + dy * dy > HOME_HIT_REACH_PX * HOME_HIT_REACH_PX) continue;
      const point = {
        x: Math.min(box.x + box.width - HOME_CLICK_INSET_PX, Math.max(box.x + HOME_CLICK_INSET_PX, raw.x + dx)),
        y: Math.min(box.y + box.height - HOME_CLICK_INSET_PX, Math.max(box.y + HOME_CLICK_INSET_PX, raw.y + dy)),
      };
      if (!(await overBlockingOverlay(page, point))) return point;
    }
  }
  return null;
}

async function panHomeworldIntoClearCanvas(page: Page, home: { x: number; y: number }): Promise<boolean> {
  const canvas = page.locator("canvas");
  const box = await canvas.boundingBox();
  const raw = await rawScreenPoint(page, home);
  if (!box || !raw) return false;
  const target = await clearCanvasTarget(page, box);
  let dx = target.x - raw.x;
  let dy = target.y - raw.y;
  const start = {
    x: clamp(box.x + box.width / 2, box.x + HOME_PAN_MARGIN_PX, box.x + box.width - HOME_PAN_MARGIN_PX),
    y: clamp(box.y + box.height / 2, box.y + HOME_PAN_MARGIN_PX, box.y + box.height - HOME_PAN_MARGIN_PX),
  };
  dx = clamp(dx, box.x + HOME_PAN_MARGIN_PX - start.x, box.x + box.width - HOME_PAN_MARGIN_PX - start.x);
  dy = clamp(dy, box.y + HOME_PAN_MARGIN_PX - start.y, box.y + box.height - HOME_PAN_MARGIN_PX - start.y);
  if (Math.hypot(dx, dy) < HOME_PAN_MIN_PX) return false;
  const before = await mapViewAttrs(page);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + dx, start.y + dy, { steps: HOME_PAN_STEPS });
  await page.mouse.up();
  try {
    await expect.poll(async () => {
      const next = await mapViewAttrs(page);
      return next.offsetX !== before.offsetX || next.offsetY !== before.offsetY;
    }).toBeTruthy();
    return true;
  } catch {
    return false;
  }
}

async function clearCanvasTarget(
  page: Page,
  box: { x: number; y: number; width: number; height: number },
): Promise<{ x: number; y: number }> {
  const layers = await page.locator(".map-layers").boundingBox();
  const zoom = await page.locator(".zoom").boundingBox();
  let y = box.y + box.height / 2;
  if (layers) y = Math.min(y, layers.y - HOME_PAN_MARGIN_PX);
  if (zoom) y = Math.max(y, zoom.y + zoom.height + HOME_PAN_MARGIN_PX);
  return { x: box.x + box.width / 2, y };
}

async function overBlockingOverlay(page: Page, point: { x: number; y: number }): Promise<boolean> {
  for (const selector of [".map-layers", ".zoom"]) {
    const box = await page.locator(selector).boundingBox();
    if (!box) continue;
    if (point.x >= box.x && point.x <= box.x + box.width && point.y >= box.y && point.y <= box.y + box.height) {
      return true;
    }
  }
  return false;
}

async function rawScreenPoint(page: Page, place: { x: number; y: number }): Promise<{ x: number; y: number } | null> {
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
  if (!(scale > 0) || sizeY <= 0) return null;
  return {
    x: box.x + offsetX + place.x * scale,
    y: box.y + offsetY + (sizeY - place.y) * scale,
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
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
