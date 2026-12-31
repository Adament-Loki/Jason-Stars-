import { mkdirSync, readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { withGamesLock } from "./games-lock";
import { waitForCanvasResize, waitForMapSettled } from "./map-view";

const ARTIFACTS = "/opt/cursor/artifacts";
mkdirSync(ARTIFACTS, { recursive: true });

type ViewPlanet = {
  id: string;
  name: string;
  owned: boolean;
  homeworld?: boolean;
  starbase?: { designId: string } | null;
};

type ViewFleet = {
  id: string;
  name: string;
  owned: boolean;
  num: number;
  waypoints: { warp: number | "stargate" }[];
};

test("game hotkeys open screens, move the map, and ignore typing", async ({ page, request }) => {
  test.setTimeout(180_000);
  await withGamesLock(async () => {
    const listed = await request.get("/api/games");
    for (const game of await listed.json() as { id: string }[]) {
      await request.delete(`/api/games/${game.id}?confirm=1`);
    }

    const fixture = JSON.parse(readFileSync(new URL("./fixtures/imported-light.game.json", import.meta.url), "utf8")) as {
      settings: { name: string };
    };
    fixture.settings.name = "UI friendly hotkeys";
    const created = await request.post("/api/games/import", { data: fixture });
    expect(created.ok()).toBeTruthy();
    const game = await created.json() as { id: string };

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/game/${game.id}`);
    await expect(page.getByRole("heading", { name: "UI friendly hotkeys" })).toBeVisible();
    await waitForMapSettled(page);
    await page.locator("canvas").click({ position: { x: 8, y: 8 } });

    const view = await (await request.get(`/api/games/${game.id}/view?draft=1`)).json() as {
      planets: ViewPlanet[];
      fleets: ViewFleet[];
      me: { race: { prt?: string; growth?: number } };
    };
    const home = view.planets.find((planet) => planet.owned && planet.homeworld) ?? view.planets.find((planet) => planet.owned);
    const ownedFleet = view.fleets.filter((fleet) => fleet.owned).sort((left, right) => left.num - right.num)[0];
    const seenFleet = view.fleets.find((fleet) => !fleet.owned);
    const starbase = view.planets.find((planet) => planet.owned && planet.starbase);
    expect(home && ownedFleet).toBeTruthy();

    await expect(page.getByRole("button", { name: "Research" })).toHaveAttribute("title", "Research (F5)");
    await expect(page.getByRole("button", { name: "Normal" })).toHaveAttribute("title", "Normal (1)");

    await page.keyboard.press("F1");
    const help = page.getByRole("dialog", { name: "Shortcut help" });
    await expect(help).toBeVisible();
    await expect(help).toContainText("F1 or ?");
    await expect(help).toContainText("Shift+0");
    await expect(help).toContainText("Ctrl+F");
    await expect(help).toContainText("[ / ]");
    await page.screenshot({ path: `${ARTIFACTS}/ui-friendly-hotkeys-help-1440.png`, fullPage: true });
    await resizeAndWait(page, 1024, 768);
    await expect(help).toBeVisible();
    await page.screenshot({ path: `${ARTIFACTS}/ui-friendly-hotkeys-help-1024.png`, fullPage: true });
    await resizeAndWait(page, 1440, 900);
    await page.keyboard.press("Escape");
    await expect(help).toHaveCount(0);

    await page.keyboard.press("?");
    await expect(page.getByRole("dialog", { name: "Shortcut help" })).toBeVisible();
    await page.keyboard.press("Escape");

    const popupPromise = page.waitForEvent("popup", { timeout: 5_000 }).catch(() => null);
    await page.keyboard.press("F2");
    await expect(page.getByRole("button", { name: "Tech tree" })).toBeVisible();
    const popup = await popupPromise;
    if (popup) await popup.close();
    await page.keyboard.press("Escape");
    await expect(page.locator("canvas")).toBeVisible();

    await page.keyboard.press("F3");
    await expect(page.getByRole("heading", { name: "Planets" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Fleets" })).toHaveCount(0);
    await page.keyboard.press("F3");
    await expect(page.getByRole("heading", { name: "Fleets" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Planets" })).toHaveCount(0);
    await page.keyboard.press("F3");
    await expect(page.getByRole("heading", { name: "Battles" })).toBeVisible();
    await page.keyboard.press("F3");
    await expect(page.locator("canvas")).toBeVisible();

    await page.keyboard.press("F5");
    await expect(page.getByRole("button", { name: "Tech tree" })).toBeVisible();
    await page.keyboard.press("Escape");

    await page.keyboard.press("F6");
    await expect(page.getByRole("region", { name: "Battle plans" })).toBeVisible();
    await page.keyboard.press("Escape");

    await page.keyboard.press("F7");
    await expect(page.getByRole("heading", { name: "Diplomacy" })).toBeVisible();
    await page.keyboard.press("Escape");

    await page.keyboard.press("F8");
    const race = page.getByRole("dialog", { name: "Race summary" });
    await expect(race).toBeVisible();
    await expect(race).toContainText("Primary trait");
    await expect(race).toContainText("Habitable range");
    await expect(race).toContainText("Growth");
    await expect(race).toContainText("Economy");
    if (view.me.race.prt) await expect(race).toContainText(view.me.race.prt);
    await page.screenshot({ path: `${ARTIFACTS}/ui-friendly-hotkeys-race-1440.png`, fullPage: true });
    await resizeAndWait(page, 1024, 768);
    await expect(race).toBeVisible();
    await page.screenshot({ path: `${ARTIFACTS}/ui-friendly-hotkeys-race-1024.png`, fullPage: true });
    await resizeAndWait(page, 1440, 900);
    await page.keyboard.press("Escape");

    await page.keyboard.press("F10");
    await expect(page.getByRole("heading", { name: "Scores" })).toBeVisible();
    await page.keyboard.press("Escape");

    const canvas = page.locator("canvas");
    await page.keyboard.press("2");
    await expect(canvas).toHaveAttribute("data-map-view", "surface");
    await page.keyboard.press("3");
    await expect(canvas).toHaveAttribute("data-map-view", "concentration");
    await page.keyboard.press("4");
    await expect(canvas).toHaveAttribute("data-map-view", "value");
    await page.keyboard.press("5");
    await expect(canvas).toHaveAttribute("data-map-view", "population");
    await page.keyboard.press("6");
    await expect(canvas).toHaveAttribute("data-map-view", "noinfo");
    await page.keyboard.press("1");
    await expect(canvas).toHaveAttribute("data-map-view", "normal");

    const scannerBefore = await canvas.getAttribute("data-scanner-range");
    await page.keyboard.press("7");
    await expect(canvas).toHaveAttribute("data-scanner-range", scannerBefore === "1" ? "0" : "1");
    await page.keyboard.press("8");
    await expect(canvas).toHaveAttribute("data-minefields", "0");
    await page.keyboard.press("8");
    await expect(canvas).toHaveAttribute("data-minefields", "1");
    await page.keyboard.press("9");
    await expect(canvas).toHaveAttribute("data-fleet-paths", "0");
    await page.keyboard.press("9");
    await expect(canvas).toHaveAttribute("data-fleet-paths", "1");
    await page.keyboard.press("0");
    const namesAfter = await canvas.getAttribute("data-planet-names");
    await page.keyboard.press("0");
    await expect(canvas).toHaveAttribute("data-planet-names", namesAfter === "1" ? "0" : "1");
    await page.keyboard.press("Shift+0");
    await expect(canvas).toHaveAttribute("data-ship-counts", "1");
    await page.keyboard.press("Shift+0");
    await expect(canvas).toHaveAttribute("data-ship-counts", "0");

    const scaleBefore = Number(await canvas.getAttribute("data-view-scale"));
    await page.keyboard.press("+");
    await expect.poll(async () => Number(await canvas.getAttribute("data-view-scale"))).toBeGreaterThan(scaleBefore);
    await page.keyboard.press("-");
    await expect.poll(async () => Number(await canvas.getAttribute("data-view-scale"))).toBeLessThanOrEqual(scaleBefore + 1e-6);

    await page.getByRole("button", { name: home!.name }).click();
    await expect(page.getByRole("region", { name: "Selection" })).toContainText(home!.name);
    await page.keyboard.press("n");
    await expect(page.getByRole("region", { name: "Selection" })).not.toContainText("Click a planet or a point on the map.");
    await page.keyboard.press("p");
    await page.keyboard.press("f");
    await expect(page.getByRole("region", { name: "Fleet", exact: true })).toBeVisible();
    await page.keyboard.press("f");
    await expect(page.getByRole("region", { name: "Planet", exact: true })).toBeVisible();

    if (starbase) {
      await page.keyboard.press("N");
      await expect(page.getByRole("region", { name: "Selection" })).toContainText(starbase.name);
      await page.keyboard.press("P");
    }

    await page.getByRole("button", { name: home!.name }).click();
    await page.keyboard.press("q");
    await expect(page.getByRole("dialog", { name: "Production" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: "Production" })).toHaveCount(0);

    await page.keyboard.press("v");
    await expect(canvas).toHaveAttribute("data-map-centered", "1");

    await page.keyboard.press("Control+f");
    const find = page.getByRole("dialog", { name: "Find" });
    await expect(find).toBeVisible();
    await find.getByRole("textbox").fill(home!.name);
    await page.keyboard.press("Enter");
    await expect(find).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Selection" })).toContainText(home!.name);

    await page.getByRole("button", { name: ownedFleet!.name }).click();
    const nameBox = page.getByRole("region", { name: "Fleet", exact: true }).getByLabel("Name");
    await nameBox.click();
    await nameBox.fill(`${ownedFleet!.name}n`);
    await expect(page.getByRole("region", { name: "Fleet", exact: true })).toBeVisible();
    await nameBox.fill(ownedFleet!.name);
    await nameBox.blur();

    await page.getByRole("region", { name: "Fleet", exact: true }).getByLabel("Destination").selectOption({ index: 1 });
    await page.getByRole("button", { name: "Add destination" }).click();
    const leg = page.locator(".fleet-panel .planet-queue span").filter({ hasText: "Leg 1:" });
    await expect(leg).toBeVisible();
    await expect(leg).toContainText(" ly");
    const warpBefore = (await leg.textContent())?.match(/warp (\d+)/)?.[1];
    expect(warpBefore).toBeTruthy();
    await page.keyboard.press(".");
    await expect(leg).toContainText(`warp ${Number(warpBefore) + 1}`);
    await page.keyboard.press(",");
    await expect(leg).toContainText(`warp ${warpBefore}`);
    await page.keyboard.press("Delete");
    await expect(leg).toHaveCount(0);

    if (seenFleet) {
      await page.keyboard.press("]");
      await expect(page.getByText("Seen fleet")).toBeVisible();
      await page.keyboard.press("[");
    }

    const messages = page.getByRole("region", { name: "Messages" }).locator("li");
    if (await messages.count() > 0) {
      await page.keyboard.press("Home");
      await expect(messages.first()).toHaveAttribute("aria-current", "true");
      await page.keyboard.press("End");
      await expect(messages.last()).toHaveAttribute("aria-current", "true");
      await page.keyboard.press("ArrowUp");
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("Enter");
    }

    await page.keyboard.press("Escape");
    await expect(page.getByText("Click a planet or a point on the map.")).toBeVisible();

    await page.getByRole("button", { name: home!.name }).click();
    await page.keyboard.press("F4");
    await expect(page.getByRole("button", { name: "More" })).toBeVisible();
    await page.keyboard.press("n");
    await page.keyboard.press("F5");
    await page.getByRole("button", { name: "More" }).click();
    await page.getByRole("menuitem", { name: "Close" }).click();
    await expect(page.locator("canvas")).toBeVisible();
    await expect(page.getByRole("region", { name: "Selection" })).toContainText(home!.name);

    await page.keyboard.press("F9");
    const confirm = page.getByRole("dialog", { name: "Submit turn" });
    await expect(confirm).toBeVisible();
    await confirm.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByText("Year 2400")).toBeVisible();
    await page.keyboard.press("F9");
    await page.getByRole("dialog", { name: "Submit turn" }).getByRole("button", { name: "Submit turn" }).click();
    await expect(page.getByText("Year 2401")).toBeVisible();
  });
});

async function resizeAndWait(page: Page, width: number, height: number): Promise<void> {
  const previous = await page.locator("canvas").boundingBox();
  await page.setViewportSize({ width, height });
  await waitForCanvasResize(page, previous ? { width: previous.width, height: previous.height } : null);
}
