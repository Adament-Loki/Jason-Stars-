import { expect, test, type Page } from "@playwright/test";
import { withGamesLock } from "./games-lock";

type ViewPlanet = {
  id: string;
  name: string;
  x: number;
  y: number;
  owned: boolean;
  homeworld?: boolean;
};

type PlayerView = {
  planets: ViewPlanet[];
  sensors: { x: number; y: number; range: number; penRange: number }[];
};

test("scanner range overlay draws red rings and cloak detection steps by 10%", async ({ page, request }) => {
  test.setTimeout(180_000);
  await withGamesLock(async () => {
    const listed = await request.get("/api/games");
    for (const game of await listed.json() as { id: string }[]) {
      await request.delete(`/api/games/${game.id}?confirm=1`);
    }

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await page.evaluate(() => localStorage.removeItem("js.map.layers.v1"));
    await page.getByRole("button", { name: "New Game" }).click();
    await expect(page).toHaveURL(/\/new\/editor$/);
    await page.getByLabel("Game name").fill("Scanner overlay");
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
    await expect(page.getByRole("heading", { name: "Scanner overlay" })).toBeVisible();

    const gameId = page.url().split("/game/")[1] ?? "";
    const view = await (await request.get(`/api/games/${gameId}/view?draft=1`)).json() as PlayerView;
    const home = view.planets.find((planet) => planet.owned && planet.homeworld) ?? view.planets.find((planet) => planet.owned);
    expect(home).toBeTruthy();
    const sensor = view.sensors.find((item) => item.x === home!.x && item.y === home!.y && item.range > 0);
    expect(sensor).toBeTruthy();

    const layers = page.getByRole("group", { name: "Map layers" });
    const overlay = layers.getByRole("checkbox", { name: "Scanner range" });
    const cloak = layers.getByLabel("Cloak detection percent");
    await expect(overlay).not.toBeChecked();
    await expect(cloak).toHaveValue("0");
    await expect(layers.getByRole("checkbox", { name: "Asteroid fields" })).toBeVisible();
    await expect(layers.getByRole("checkbox", { name: "Ionic nebulae" })).toBeVisible();
    await expect(layers.getByRole("checkbox", { name: "Methane clouds" })).toBeVisible();
    await expect(layers.getByRole("checkbox", { name: "Wormholes" })).toBeVisible();

    const options = await cloak.locator("option").evaluateAll((nodes) => nodes.map((node) => (node as HTMLOptionElement).value));
    expect(options).toEqual(["0", "10", "20", "30", "40", "50", "60", "70", "80", "90"]);
    expect(options.includes("15")).toBeFalsy();
    const typed = await cloak.evaluate((node) => {
      const select = node as HTMLSelectElement;
      select.value = "15";
      return select.value;
    });
    expect(typed).not.toBe("15");
    await cloak.selectOption("0");
    await expect(cloak).toHaveValue("0");

    const canvas = page.locator("canvas");
    await expect(canvas).toHaveAttribute("data-scanner-range", "0");
    const redOff = await redRingScore(page, home!, sensor!.range);

    await overlay.check();
    await expect(canvas).toHaveAttribute("data-scanner-range", "1");
    await expect.poll(async () => redRingScore(page, home!, sensor!.range)).toBeGreaterThan(redOff + 8);
    await page.screenshot({ path: "/opt/cursor/artifacts/scanner-range-0-1440.png" });
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect.poll(async () => canvas.evaluate((node) => node.clientWidth)).toBeGreaterThan(700);
    await page.screenshot({ path: "/opt/cursor/artifacts/scanner-range-0-1280.png" });
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect.poll(async () => canvas.evaluate((node) => node.clientWidth)).toBeGreaterThan(900);
    const radius0 = await ringRadiusPx(page, sensor!.range);

    await cloak.selectOption("50");
    await expect(cloak).toHaveValue("50");
    await expect(canvas).toHaveAttribute("data-cloak-percent", "50");
    const halfRange = sensor!.range * 0.5;
    await expect.poll(async () => redRingScore(page, home!, halfRange)).toBeGreaterThan(8);
    const radius50 = await ringRadiusPx(page, halfRange);
    expect(radius50).toBeLessThan(radius0 * 0.7);
    await expect.poll(async () => redRingScore(page, home!, sensor!.range)).toBeLessThan(await redRingScore(page, home!, halfRange));
    await page.screenshot({ path: "/opt/cursor/artifacts/scanner-range-50-1440.png" });
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect.poll(async () => canvas.evaluate((node) => node.clientWidth)).toBeGreaterThan(700);
    await page.screenshot({ path: "/opt/cursor/artifacts/scanner-range-50-1280.png" });

    await overlay.uncheck();
    await expect(canvas).toHaveAttribute("data-scanner-range", "0");
    await expect.poll(() => page.evaluate(() => localStorage.getItem("js.map.layers.v1"))).toContain('"scannerRange":false');
    await expect.poll(() => page.evaluate(() => localStorage.getItem("js.map.layers.v1"))).toContain('"cloakDetectPercent":50');

    await request.delete(`/api/games/${gameId}?confirm=1`);
  });
});

async function ringRadiusPx(page: Page, rangeLy: number): Promise<number> {
  const canvas = page.locator("canvas");
  const scale = Number(await canvas.getAttribute("data-view-scale"));
  return rangeLy * scale;
}

async function redRingScore(page: Page, home: ViewPlanet, rangeLy: number): Promise<number> {
  return page.evaluate(({ home, rangeLy }) => {
    const canvas = document.querySelector("canvas");
    if (!(canvas instanceof HTMLCanvasElement)) return 0;
    const context = canvas.getContext("2d");
    if (!context) return 0;
    const scale = Number(canvas.dataset.viewScale);
    const offsetX = Number(canvas.dataset.viewOffsetX);
    const offsetY = Number(canvas.dataset.viewOffsetY);
    const label = canvas.getAttribute("aria-label") ?? "";
    const match = label.match(/by (\d+) light years/);
    const sizeY = match ? Number(match[1]) : 0;
    const dpr = window.devicePixelRatio || 1;
    const cx = offsetX + home.x * scale;
    const cy = offsetY + (sizeY - home.y) * scale;
    const radius = rangeLy * scale;
    let hits = 0;
    for (let step = 0; step < 48; step += 1) {
      const angle = (Math.PI * 2 * step) / 48;
      const sx = Math.round((cx + Math.cos(angle) * radius) * dpr);
      const sy = Math.round((cy + Math.sin(angle) * radius) * dpr);
      if (sx < 0 || sy < 0 || sx >= canvas.width || sy >= canvas.height) continue;
      const pixel = context.getImageData(sx, sy, 1, 1).data;
      const red = pixel[0] ?? 0;
      const green = pixel[1] ?? 0;
      const blue = pixel[2] ?? 0;
      if (red > 140 && red > green + 30 && red > blue + 30) hits += 1;
    }
    return hits;
  }, { home, rangeLy });
}
