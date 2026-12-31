import { mkdirSync, readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { withGamesLock } from "./games-lock";
import { canvasBox, waitForCanvasResize, waitForMapSettled } from "./map-view";

const ARTIFACTS = "/opt/cursor/artifacts";
mkdirSync(ARTIFACTS, { recursive: true });

const VIEWS = [
  "Normal",
  "Surface minerals",
  "Mineral concentration",
  "Planet value",
  "Population",
  "No player info",
] as const;

type ViewPlanet = {
  id: string;
  name: string;
  x: number;
  y: number;
  owned: boolean;
  homeworld?: boolean;
  intel: { env?: unknown } | null;
};

test("map views change planet drawing, hide unscanned values, and remember the mode", async ({ page, request }) => {
  test.setTimeout(120_000);
  await withGamesLock(async () => {
    const listed = await request.get("/api/games");
    for (const game of await listed.json() as { id: string }[]) {
      await request.delete(`/api/games/${game.id}?confirm=1`);
    }

    const fixture = JSON.parse(readFileSync(new URL("./fixtures/imported-light.game.json", import.meta.url), "utf8")) as {
      settings: { name: string };
    };
    fixture.settings.name = "UI friendly map views";
    const created = await request.post("/api/games/import", { data: fixture });
    expect(created.ok()).toBeTruthy();
    const game = await created.json() as { id: string };

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/game/${game.id}`);
    await expect(page.getByRole("heading", { name: "UI friendly map views" })).toBeVisible();
    await waitForMapSettled(page);

    const view = await (await request.get(`/api/games/${game.id}/view?draft=1`)).json() as {
      planets: ViewPlanet[];
      players: { num: number; color: string }[];
      me: { num: number };
      derived?: { habForMe?: Record<string, number> };
    };
    const home = view.planets.find((planet) => planet.owned && planet.homeworld) ?? view.planets.find((planet) => planet.owned);
    const scanned = view.planets.find((planet) => !planet.owned && planet.intel?.env);
    const contact = view.planets.find((planet) => !planet.owned && planet.intel && !planet.intel.env);
    expect(home).toBeTruthy();
    expect(scanned).toBeTruthy();

    const canvas = page.locator("canvas");
    const views = page.getByRole("group", { name: "Map view" });
    await expect(views).toBeVisible();
    await expect(canvas).toHaveAttribute("data-map-view", "normal");
    await expect(canvas).toHaveAttribute("data-planet-names", "1");
    expect(Number(await canvas.getAttribute("data-name-count"))).toBeGreaterThan(0);

    const ownColor = view.players.find((player) => player.num === view.me.num)?.color ?? "#8eb6ff";
    const homePixel = await samplePlanet(page, home!);
    expect(nearColor(homePixel, ownColor)).toBeTruthy();

    await views.getByRole("button", { name: "Planet value" }).click();
    await expect(canvas).toHaveAttribute("data-map-view", "value");
    const homeHab = view.derived?.habForMe?.[home!.id] ?? 0;
    const valuePixel = await samplePlanet(page, home!);
    expect(nearColor(valuePixel, homeHab >= 0 ? "#3dcc6a" : "#e05555")).toBeTruthy();
    if (contact) {
      const contactPixel = await samplePlanet(page, contact);
      expect(nearColor(contactPixel, "#3dcc6a")).toBeFalsy();
      expect(nearColor(contactPixel, "#e05555")).toBeFalsy();
    }

    await views.getByRole("button", { name: "Surface minerals" }).click();
    await expect(canvas).toHaveAttribute("data-map-view", "surface");
    expect(await nearbyHasColor(page, home!, "#4c6fff")).toBeTruthy();

    await views.getByRole("button", { name: "Mineral concentration" }).click();
    expect(await nearbyHasColor(page, scanned!, "#2f9e3a")).toBeTruthy();

    await views.getByRole("button", { name: "Population" }).click();
    const popPixel = await samplePlanet(page, home!);
    expect(nearColor(popPixel, ownColor)).toBeTruthy();

    await views.getByRole("button", { name: "No player info" }).click();
    await expect(canvas).toHaveAttribute("data-map-view", "noinfo");
    const dimPixel = await samplePlanet(page, home!);
    expect(nearColor(dimPixel, "#5c677a")).toBeTruthy();
    expect(nearColor(dimPixel, ownColor)).toBeFalsy();
    expect(nearColor(dimPixel, "#3dcc6a")).toBeFalsy();

    for (const label of VIEWS) {
      await views.getByRole("button", { name: label }).click();
      await expect(page.getByRole("group", { name: "Map legend" })).toBeVisible();
      const slug = label.toLowerCase().replaceAll(" ", "-");
      await page.screenshot({ path: `${ARTIFACTS}/ui-friendly-map-${slug}-1440.png`, fullPage: true });
      await resizeAndWait(page, 1024, 768);
      await page.screenshot({ path: `${ARTIFACTS}/ui-friendly-map-${slug}-1024.png`, fullPage: true });
      await resizeAndWait(page, 1440, 900);
    }

    await views.getByRole("button", { name: "Population" }).click();
    await page.reload();
    await expect(page.getByRole("heading", { name: "UI friendly map views" })).toBeVisible();
    await waitForMapSettled(page);
    await expect(page.locator("canvas")).toHaveAttribute("data-map-view", "population");
    await expect(page.getByRole("group", { name: "Map view" }).getByRole("button", { name: "Population" })).toHaveAttribute("aria-pressed", "true");

    await page.getByRole("button", { name: "Fit" }).click();
    await expect(page.locator("canvas")).toHaveAttribute("data-planet-names", "0");

    await request.delete(`/api/games/${game.id}?confirm=1`);
  });
});

async function resizeAndWait(page: Page, width: number, height: number): Promise<void> {
  const previous = await canvasBox(page);
  await page.setViewportSize({ width, height });
  await waitForCanvasResize(page, previous);
}

async function samplePlanet(page: Page, planet: { x: number; y: number }): Promise<{ r: number; g: number; b: number }> {
  return page.evaluate(({ x, y }) => {
    const canvas = document.querySelector("canvas");
    if (!(canvas instanceof HTMLCanvasElement)) return { r: 0, g: 0, b: 0 };
    const context = canvas.getContext("2d");
    if (!context) return { r: 0, g: 0, b: 0 };
    const scale = Number(canvas.dataset.viewScale);
    const offsetX = Number(canvas.dataset.viewOffsetX);
    const offsetY = Number(canvas.dataset.viewOffsetY);
    const label = canvas.getAttribute("aria-label") ?? "";
    const match = label.match(/by (\d+) light years/);
    const sizeY = match ? Number(match[1]) : 0;
    const dpr = window.devicePixelRatio || 1;
    const sx = Math.round((offsetX + x * scale) * dpr);
    const sy = Math.round((offsetY + (sizeY - y) * scale) * dpr);
    const pixel = context.getImageData(sx, sy, 1, 1).data;
    return { r: pixel[0] ?? 0, g: pixel[1] ?? 0, b: pixel[2] ?? 0 };
  }, planet);
}

async function nearbyHasColor(page: Page, planet: { x: number; y: number }, hex: string): Promise<boolean> {
  return page.evaluate(({ x, y, hex }) => {
    const canvas = document.querySelector("canvas");
    if (!(canvas instanceof HTMLCanvasElement)) return false;
    const context = canvas.getContext("2d");
    if (!context) return false;
    const scale = Number(canvas.dataset.viewScale);
    const offsetX = Number(canvas.dataset.viewOffsetX);
    const offsetY = Number(canvas.dataset.viewOffsetY);
    const label = canvas.getAttribute("aria-label") ?? "";
    const match = label.match(/by (\d+) light years/);
    const sizeY = match ? Number(match[1]) : 0;
    const dpr = window.devicePixelRatio || 1;
    const sx = Math.round((offsetX + x * scale) * dpr);
    const sy = Math.round((offsetY + (sizeY - y) * scale) * dpr);
    const value = hex.replace("#", "");
    const target = {
      r: Number.parseInt(value.slice(0, 2), 16),
      g: Number.parseInt(value.slice(2, 4), 16),
      b: Number.parseInt(value.slice(4, 6), 16),
    };
    const span = Math.round(18 * dpr);
    const image = context.getImageData(sx - 2, sy - span, span + 4, span * 2).data;
    for (let index = 0; index < image.length; index += 4) {
      const dr = Math.abs((image[index] ?? 0) - target.r);
      const dg = Math.abs((image[index + 1] ?? 0) - target.g);
      const db = Math.abs((image[index + 2] ?? 0) - target.b);
      if (dr + dg + db < 80) return true;
    }
    return false;
  }, { ...planet, hex });
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const value = hex.replace("#", "");
  return {
    r: Number.parseInt(value.slice(0, 2), 16),
    g: Number.parseInt(value.slice(2, 4), 16),
    b: Number.parseInt(value.slice(4, 6), 16),
  };
}

function nearColor(pixel: { r: number; g: number; b: number }, hex: string): boolean {
  return colorDistance(pixel, hexToRgb(hex)) < 90;
}

function colorDistance(
  left: { r: number; g: number; b: number },
  right: { r: number; g: number; b: number },
): number {
  return Math.abs(left.r - right.r) + Math.abs(left.g - right.g) + Math.abs(left.b - right.b);
}
