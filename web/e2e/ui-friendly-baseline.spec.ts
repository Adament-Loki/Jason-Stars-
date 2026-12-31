import { mkdirSync, readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { withGamesLock } from "./games-lock";

const ARTIFACTS = "/opt/cursor/artifacts";
mkdirSync(ARTIFACTS, { recursive: true });

type ViewPlanet = {
  id: string;
  name: string;
  x: number;
  y: number;
  owned: boolean;
  homeworld?: boolean;
  intel: { env?: unknown } | null;
};

test("baseline screenshots of the homeworld and one scanned unowned planet", async ({ page, request }) => {
  test.setTimeout(120_000);
  await withGamesLock(async () => {
    const listed = await request.get("/api/games");
    for (const game of await listed.json() as { id: string }[]) {
      await request.delete(`/api/games/${game.id}?confirm=1`);
    }

    const fixture = JSON.parse(readFileSync(new URL("./fixtures/imported-light.game.json", import.meta.url), "utf8")) as {
      settings: { name: string };
    };
    fixture.settings.name = "UI friendly baseline";
    const created = await request.post("/api/games/import", { data: fixture });
    expect(created.ok()).toBeTruthy();
    const game = await created.json() as { id: string };

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/game/${game.id}`);
    await expect(page.getByRole("heading", { name: "UI friendly baseline" })).toBeVisible();

    const view = await (await request.get(`/api/games/${game.id}/view?draft=1`)).json() as { planets: ViewPlanet[] };
    const home = view.planets.find((planet) => planet.owned && planet.homeworld) ?? view.planets.find((planet) => planet.owned);
    const scanned = view.planets.find((planet) => !planet.owned && planet.intel?.env);
    expect(home).toBeTruthy();
    expect(scanned).toBeTruthy();

    await page.getByRole("region", { name: "Planets" }).getByRole("button", { name: home!.name }).click();
    await expect(page.getByRole("region", { name: "Planet summary" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Planet summary" })).toContainText(home!.name);
    await expect(page.getByRole("region", { name: "Planet", exact: true })).toBeVisible();
    await page.screenshot({ path: `${ARTIFACTS}/ui-friendly-baseline-homeworld-1440.png`, fullPage: true });
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.screenshot({ path: `${ARTIFACTS}/ui-friendly-baseline-homeworld-1024.png`, fullPage: true });

    await page.setViewportSize({ width: 1440, height: 900 });
    const scannedPoint = await screenPoint(page, scanned!);
    expect(scannedPoint).toBeTruthy();
    await page.mouse.click(scannedPoint!.x, scannedPoint!.y);
    await expect(page.getByRole("region", { name: "Selection" })).toContainText(scanned!.name);
    await page.screenshot({ path: `${ARTIFACTS}/ui-friendly-baseline-scanned-1440.png`, fullPage: true });
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.screenshot({ path: `${ARTIFACTS}/ui-friendly-baseline-scanned-1024.png`, fullPage: true });

    await request.delete(`/api/games/${game.id}?confirm=1`);
  });
});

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
