import { mkdirSync, readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { withGamesLock } from "./games-lock";
import { waitForMapSettled } from "./map-view";

const ARTIFACTS = "/opt/cursor/artifacts";
mkdirSync(ARTIFACTS, { recursive: true });

const REPORT_WIDE_WIDTH = 1440;
const REPORT_WIDE_HEIGHT = 900;
const REPORT_NARROW_WIDTH = 1024;
const REPORT_NARROW_HEIGHT = 768;

type ViewPlanet = {
  id: string;
  name: string;
  owned: boolean;
  homeworld?: boolean;
  intel: { env?: unknown } | null;
};

type ViewFleet = {
  id: string;
  name: string;
  owned: boolean;
};

test("reports show known planets, sort, and keep messages readable", async ({ page, request }) => {
  test.setTimeout(120_000);
  await withGamesLock(async () => {
    const listed = await request.get("/api/games");
    for (const game of await listed.json() as { id: string }[]) {
      await request.delete(`/api/games/${game.id}?confirm=1`);
    }

    const fixture = JSON.parse(readFileSync(new URL("./fixtures/imported-light.game.json", import.meta.url), "utf8")) as {
      settings: { name: string };
    };
    fixture.settings.name = "UI friendly reports";
    const created = await request.post("/api/games/import", { data: fixture });
    expect(created.ok()).toBeTruthy();
    const game = await created.json() as { id: string };

    await page.setViewportSize({ width: REPORT_WIDE_WIDTH, height: REPORT_WIDE_HEIGHT });
    await page.goto(`/game/${game.id}`);
    await expect(page.getByRole("heading", { name: "UI friendly reports" })).toBeVisible();
    await waitForMapSettled(page);

    const view = await (await request.get(`/api/games/${game.id}/view?draft=1`)).json() as {
      planets: ViewPlanet[];
      fleets: ViewFleet[];
    };
    const home = view.planets.find((planet) => planet.owned && planet.homeworld) ?? view.planets.find((planet) => planet.owned);
    const scanned = view.planets.find((planet) => !planet.owned && planet.intel?.env);
    const hidden = view.planets.find((planet) => !planet.owned && planet.intel == null);
    const contact = view.planets.find((planet) => !planet.owned && planet.intel && planet.intel.env == null);
    expect(home).toBeTruthy();
    expect(hidden).toBeTruthy();

    await page.getByRole("button", { name: "Reports" }).click();
    const reports = page.getByRole("region", { name: "Reports" });
    await expect(reports.getByRole("heading", { name: "Planets" })).toBeVisible();
    await expect(reports.getByRole("button", { name: home!.name })).toBeVisible();
    await expect(reports.getByRole("cell", { name: "Current" }).first()).toBeVisible();
    if (scanned) {
      await expect(reports.getByRole("button", { name: scanned.name })).toBeVisible();
    }
    await expect(reports.getByRole("button", { name: hidden!.name })).toHaveCount(0);
    if (contact) {
      await reports.getByRole("tab", { name: "Other known planets" }).click();
      await expect(reports.getByRole("button", { name: contact.name })).toBeVisible();
      await expect(reports.getByText("Not scanned yet").first()).toBeVisible();
    }

    await reports.getByRole("tab", { name: "All known" }).click();
    await expect(reports.getByRole("columnheader", { name: "Hab" })).toHaveAttribute("aria-sort", "none");
    await reports.getByRole("button", { name: "Hab" }).click();
    await expect(reports.getByRole("columnheader", { name: "Hab" })).toHaveAttribute("aria-sort", "ascending");
    await reports.getByRole("button", { name: "Hab" }).click();
    await expect(reports.getByRole("columnheader", { name: "Hab" })).toHaveAttribute("aria-sort", "descending");

    await expect(reports.getByRole("heading", { name: "Fleets" })).toBeVisible();
    const ownedFleet = view.fleets.find((fleet) => fleet.owned);
    if (ownedFleet) {
      await expect(reports.getByRole("button", { name: ownedFleet.name })).toBeVisible();
      await expect(reports.getByText(/Orbiting |In space at /).first()).toBeVisible();
    }

    await page.screenshot({ path: `${ARTIFACTS}/ui-friendly-reports-1440.png`, fullPage: true });
    await page.setViewportSize({ width: REPORT_NARROW_WIDTH, height: REPORT_NARROW_HEIGHT });
    await page.screenshot({ path: `${ARTIFACTS}/ui-friendly-reports-1024.png`, fullPage: true });
    await page.setViewportSize({ width: REPORT_WIDE_WIDTH, height: REPORT_WIDE_HEIGHT });

    await reports.getByRole("button", { name: home!.name }).click();
    await expect(page.getByRole("region", { name: "Selection" })).toContainText(home!.name);
    await expect(page.locator("canvas")).toBeVisible();
    const messages = page.getByRole("region", { name: "Messages" });
    if (await messages.locator("li").count()) {
      const messageText = await messages.innerText();
      for (const type of ["fleetArrived", "orderSkipped", "productionBlocked", "techLevel", "planetLost"]) {
        expect(messageText.includes(type)).toBeFalsy();
      }
    }

    await request.delete(`/api/games/${game.id}?confirm=1`);
  });
});
