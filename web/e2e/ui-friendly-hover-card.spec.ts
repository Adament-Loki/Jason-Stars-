import { mkdirSync, readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { withGamesLock } from "./games-lock";
import { canvasBox, waitForCanvasResize, waitForMapSettled, zoomOutAndWait } from "./map-view";

const ARTIFACTS = "/opt/cursor/artifacts";
mkdirSync(ARTIFACTS, { recursive: true });

const HOVER_WAIT_MS = 450;

type ViewPlanet = {
  id: string;
  name: string;
  x: number;
  y: number;
  owned: boolean;
  homeworld?: boolean;
  intel: { env?: unknown } | null;
};

type ViewFleet = {
  id: string;
  name: string;
  owned: boolean;
  orbiting: string | null;
  x: number;
  y: number;
  tokens?: { quantity: number }[];
};

test("hover card shows known planet and fleet data and hides unscanned data", async ({ page, request }) => {
  test.setTimeout(180_000);
  await withGamesLock(async () => {
    const listed = await request.get("/api/games");
    for (const game of await listed.json() as { id: string }[]) {
      await request.delete(`/api/games/${game.id}?confirm=1`);
    }

    const fixture = JSON.parse(readFileSync(new URL("./fixtures/imported-light.game.json", import.meta.url), "utf8")) as {
      settings: { name: string };
    };
    fixture.settings.name = "UI friendly hover";
    const created = await request.post("/api/games/import", { data: fixture });
    expect(created.ok()).toBeTruthy();
    const game = await created.json() as { id: string };

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/game/${game.id}`);
    await expect(page.getByRole("heading", { name: "UI friendly hover" })).toBeVisible();
    await waitForMapSettled(page);

    const view = await (await request.get(`/api/games/${game.id}/view?draft=1`)).json() as {
      planets: ViewPlanet[];
      fleets: ViewFleet[];
      derived?: { habForMe?: Record<string, number> };
    };
    const home = view.planets.find((planet) => planet.owned && planet.homeworld) ?? view.planets.find((planet) => planet.owned);
    const scanned = view.planets.find((planet) => !planet.owned && planet.intel?.env);
    const contact = view.planets.find((planet) => !planet.owned && planet.intel && !planet.intel.env);
    expect(home && scanned).toBeTruthy();

    await hoverPlace(page, home!);
    const homeCard = page.getByRole("tooltip", { name: "Map hover" });
    await expect(homeCard).toBeVisible();
    await expect(homeCard).toContainText(home!.name);
    await expect(homeCard).toContainText("Owned");
    await expect(homeCard).toContainText("Ironium");
    await expect(homeCard).toContainText("Population");
    await expect(homeCard).toContainText("Current");
    const homeHab = view.derived?.habForMe?.[home!.id];
    if (homeHab !== undefined) await expect(homeCard).toContainText(`${Math.abs(homeHab)}%`);
    await expectCardClearOfCursor(page, home!);
    await page.screenshot({ path: `${ARTIFACTS}/ui-friendly-hover-homeworld-1440.png`, fullPage: true });
    await resizeAndWait(page, 1024, 768);
    await hoverPlace(page, home!);
    await expect(page.getByRole("tooltip", { name: "Map hover" })).toContainText(home!.name);
    await page.screenshot({ path: `${ARTIFACTS}/ui-friendly-hover-homeworld-1024.png`, fullPage: true });
    await resizeAndWait(page, 1440, 900);

    await hoverPlace(page, scanned!);
    const scannedCard = page.getByRole("tooltip", { name: "Map hover" });
    await expect(scannedCard).toContainText(scanned!.name);
    await expect(scannedCard).toContainText("Scanned");
    await expect(scannedCard).toContainText("Ironium");

    if (contact) {
      await revealPlace(page, contact);
      await hoverPlace(page, contact);
      const contactCard = page.getByRole("tooltip", { name: "Map hover" });
      await expect(contactCard).toContainText(contact.name);
      await expect(contactCard).toContainText("Not scanned yet");
      await expect(contactCard).not.toContainText("Ironium");
      await expect(contactCard).not.toContainText("Population");
      await expect(contactCard).not.toContainText("Habitable");
      await expect(contactCard).not.toContainText("Hostile");
      await page.screenshot({ path: `${ARTIFACTS}/ui-friendly-hover-contact-1440.png`, fullPage: true });
      await resizeAndWait(page, 1024, 768);
      await revealPlace(page, contact);
      await hoverPlace(page, contact);
      await expect(page.getByRole("tooltip", { name: "Map hover" })).toContainText("Not scanned yet");
      await page.screenshot({ path: `${ARTIFACTS}/ui-friendly-hover-contact-1024.png`, fullPage: true });
      await resizeAndWait(page, 1440, 900);
    }

    await leaveMap(page);
    await expect(page.getByRole("tooltip", { name: "Map hover" })).toHaveCount(0);

    const scout = view.fleets.find((fleet) => fleet.owned && fleet.name === "Scout");
    const dest = view.planets.find((planet) => planet.id !== home!.id);
    expect(scout && dest).toBeTruthy();
    await page.getByRole("region", { name: "Fleets" }).getByRole("button", { name: "Scout" }).click();
    const fleetPanel = page.getByRole("region", { name: "Fleet", exact: true });
    await fleetPanel.getByLabel("Destination").selectOption(dest!.id);
    await fleetPanel.getByRole("spinbutton", { name: "Warp" }).fill("6");
    await fleetPanel.getByRole("button", { name: "Add destination" }).click();
    await page.getByRole("button", { name: "Submit turn" }).click();
    await expect(page.getByText("Year 2401")).toBeVisible();
    await waitForMapSettled(page);

    const after = await (await request.get(`/api/games/${game.id}/view?draft=1`)).json() as { fleets: ViewFleet[] };
    const moved = after.fleets.find((fleet) => fleet.id === scout!.id);
    expect(moved).toBeTruthy();
    expect(moved!.orbiting).toBeNull();
    await revealPlace(page, moved!);
    await hoverPlace(page, moved!);
    const fleetCard = page.getByRole("tooltip", { name: "Map hover" });
    await expect(fleetCard).toContainText("Scout");
    const ships = (scout!.tokens ?? []).reduce((sum, token) => sum + token.quantity, 0);
    if (ships > 0) await expect(fleetCard).toContainText(ships === 1 ? "1 ship" : `${ships} ships`);
    await page.screenshot({ path: `${ARTIFACTS}/ui-friendly-hover-fleet-1440.png`, fullPage: true });
    await leaveMap(page);
    await expect(page.getByRole("tooltip", { name: "Map hover" })).toHaveCount(0);

    await request.delete(`/api/games/${game.id}?confirm=1`);
  });
});

async function resizeAndWait(page: Page, width: number, height: number): Promise<void> {
  const previous = await canvasBox(page);
  await page.setViewportSize({ width, height });
  await waitForCanvasResize(page, previous);
}

async function hoverPlace(page: Page, place: { x: number; y: number }): Promise<void> {
  await revealPlace(page, place);
  const point = await screenPoint(page, place);
  expect(point).toBeTruthy();
  await page.mouse.move(point!.x, point!.y);
  await expect(page.getByRole("tooltip", { name: "Map hover" })).toBeVisible({ timeout: HOVER_WAIT_MS + 1500 });
}

async function revealPlace(page: Page, place: { x: number; y: number }): Promise<void> {
  for (let step = 0; step < 16; step += 1) {
    const point = await screenPoint(page, place);
    if (point && !(await overMapLayers(page, point))) return;
    if (!(await zoomOutAndWait(page))) break;
  }
  const point = await screenPoint(page, place);
  expect(point).toBeTruthy();
  expect(await overMapLayers(page, point!)).toBeFalsy();
}

async function leaveMap(page: Page): Promise<void> {
  const box = await page.locator("canvas").boundingBox();
  expect(box).toBeTruthy();
  await page.mouse.move(box!.x + box!.width / 2, box!.y + 8);
  await page.mouse.move(box!.x + box!.width + 24, box!.y + 24);
}

async function expectCardClearOfCursor(page: Page, place: { x: number; y: number }): Promise<void> {
  const card = await page.getByRole("tooltip", { name: "Map hover" }).boundingBox();
  const point = await screenPoint(page, place);
  expect(card).toBeTruthy();
  expect(point).toBeTruthy();
  const inside = point!.x >= card!.x && point!.x <= card!.x + card!.width
    && point!.y >= card!.y && point!.y <= card!.y + card!.height;
  expect(inside).toBeFalsy();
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
