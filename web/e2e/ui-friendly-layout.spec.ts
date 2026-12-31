import { mkdirSync, readFileSync } from "node:fs";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { withGamesLock } from "./games-lock";
import { waitForMapSettled } from "./map-view";

const ARTIFACTS = "/opt/cursor/artifacts";
mkdirSync(ARTIFACTS, { recursive: true });

const LAYOUT_WIDE_WIDTH = 1440;
const LAYOUT_WIDE_HEIGHT = 900;
const LAYOUT_MID_WIDTH = 1280;
const LAYOUT_MID_HEIGHT = 800;
const LAYOUT_NARROW_WIDTH = 1024;
const LAYOUT_NARROW_HEIGHT = 768;
const LAYOUT_STACK_WIDTH = 800;
const LAYOUT_STACK_HEIGHT = 900;

type ViewPlanet = {
  id: string;
  name: string;
  owned: boolean;
  homeworld?: boolean;
};

test("selected planet summary and queue stay visible in the four-area layout", async ({ page, request }) => {
  test.setTimeout(120_000);
  await withGamesLock(async () => {
    const listed = await request.get("/api/games");
    for (const game of await listed.json() as { id: string }[]) {
      await request.delete(`/api/games/${game.id}?confirm=1`);
    }

    const fixture = JSON.parse(readFileSync(new URL("./fixtures/imported-light.game.json", import.meta.url), "utf8")) as {
      settings: { name: string };
    };
    fixture.settings.name = "UI friendly layout";
    const created = await request.post("/api/games/import", { data: fixture });
    expect(created.ok()).toBeTruthy();
    const game = await created.json() as { id: string };

    await page.setViewportSize({ width: LAYOUT_WIDE_WIDTH, height: LAYOUT_WIDE_HEIGHT });
    await page.goto(`/game/${game.id}`);
    await expect(page.getByRole("heading", { name: "UI friendly layout" })).toBeVisible();
    await waitForMapSettled(page);

    const view = await (await request.get(`/api/games/${game.id}/view?draft=1`)).json() as { planets: ViewPlanet[] };
    const home = view.planets.find((planet) => planet.owned && planet.homeworld) ?? view.planets.find((planet) => planet.owned);
    expect(home).toBeTruthy();

    await page.getByRole("region", { name: "Planets" }).getByRole("button", { name: home!.name }).click();
    await expect(page.getByRole("region", { name: "Planet summary" })).toContainText(home!.name);

    await expectLayoutVisible(page);
    await page.screenshot({ path: `${ARTIFACTS}/ui-friendly-layout-1440.png`, fullPage: true });

    await page.setViewportSize({ width: LAYOUT_MID_WIDTH, height: LAYOUT_MID_HEIGHT });
    await waitForMapSettled(page);
    await expectLayoutVisible(page);

    await page.setViewportSize({ width: LAYOUT_NARROW_WIDTH, height: LAYOUT_NARROW_HEIGHT });
    await waitForMapSettled(page);
    await page.screenshot({ path: `${ARTIFACTS}/ui-friendly-layout-1024.png`, fullPage: true });

    await page.setViewportSize({ width: LAYOUT_STACK_WIDTH, height: LAYOUT_STACK_HEIGHT });
    await waitForMapSettled(page);
    const command = await page.getByRole("complementary", { name: "Command" }).boundingBox();
    const map = await page.getByRole("region", { name: "Universe map" }).boundingBox();
    expect(command && map).toBeTruthy();
    expect(command!.y + command!.height).toBeLessThanOrEqual(map!.y + 1);

    await page.setViewportSize({ width: LAYOUT_WIDE_WIDTH, height: LAYOUT_WIDE_HEIGHT });
    await waitForMapSettled(page);
    await page.keyboard.press("n");
    await expect(page.getByRole("region", { name: "Selection" })).not.toContainText("Click a planet or a point on the map.");
    await page.getByRole("region", { name: "Planets" }).getByRole("button", { name: home!.name }).click();
    await page.keyboard.press("q");
    await expect(page.getByRole("dialog", { name: "Production" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: "Production" })).toHaveCount(0);
    await page.keyboard.press("F5");
    await expect(page.getByRole("region", { name: "Research" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator("canvas")).toBeVisible();

    await request.delete(`/api/games/${game.id}?confirm=1`);
  });
});

async function expectLayoutVisible(page: Page): Promise<void> {
  const summary = page.getByRole("region", { name: "Planet summary" });
  const queue = page.locator("#production-queue");
  const messages = page.getByRole("region", { name: "Messages" });
  const messagesHeading = messages.getByRole("heading", { name: "Messages" });
  const strip = page.locator(".game-window-messages");
  const canvas = page.locator("canvas");
  await expect(summary).toBeVisible();
  await expect(queue).toBeVisible();
  await expect(messagesHeading).toBeVisible();
  await expectInViewport(page, summary);
  await expectInViewport(page, queue);
  await expectInViewport(page, messagesHeading);
  await expectInViewport(page, strip);
  const canvasBox = await canvas.boundingBox();
  const stripBox = await strip.boundingBox();
  expect(canvasBox && stripBox).toBeTruthy();
  expect(stripBox!.y).toBeGreaterThanOrEqual(canvasBox!.y + canvasBox!.height - 1);
}

async function expectInViewport(page: Page, locator: Locator): Promise<void> {
  const box = await locator.boundingBox();
  const viewport = page.viewportSize();
  expect(box && viewport).toBeTruthy();
  expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.y + box!.height).toBeLessThanOrEqual(viewport!.height + 1);
  expect(box!.x + Math.min(box!.width, 8)).toBeLessThanOrEqual(viewport!.width + 1);
}
