import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { withGamesLock } from "./games-lock";

test("a human plays three turns against AI and moves a fleet", async ({ page, request }) => {
  test.setTimeout(180_000);
  await withGamesLock(async () => {
    const listed = await request.get("/api/games");
    for (const game of await listed.json() as { id: string }[]) {
      await request.delete(`/api/games/${game.id}?confirm=1`);
    }

    const fixture = JSON.parse(readFileSync(new URL("./fixtures/imported-light.game.json", import.meta.url), "utf8")) as {
      settings: { name: string };
    };
    fixture.settings.name = "Engine fleet";
    const created = await request.post("/api/games/import", { data: fixture });
    expect(created.ok()).toBeTruthy();
    const game = await created.json() as { id: string };
    const view = await (await request.get(`/api/games/${game.id}/view?draft=1`)).json() as {
      planets: { id: string; name: string; owned: boolean }[];
      fleets: { id: string; name: string; owned: boolean; orbiting: string | null; x: number; y: number }[];
    };
    const home = view.planets.find((planet) => planet.owned);
    const scout = view.fleets.find((fleet) => fleet.owned && fleet.name === "Scout");
    const dest = view.planets.find((planet) => planet.id !== scout?.orbiting);
    expect(home && scout && dest).toBeTruthy();

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/game/${game.id}`);
    await expect(page.getByRole("heading", { name: "Engine fleet" })).toBeVisible();
    await page.getByRole("region", { name: "Fleets" }).getByRole("button", { name: "Scout" }).click();
    const fleet = page.getByRole("region", { name: "Fleet", exact: true });
    await expect(fleet).toBeVisible();
    await expect(fleet.getByLabel("Cargo and fuel").getByText("Fuel")).toBeVisible();
    await fleet.getByLabel("Destination").selectOption(dest!.id);
    await fleet.getByRole("spinbutton", { name: "Warp" }).fill("6");
    await fleet.getByRole("button", { name: "Add destination" }).click();
    await expect(fleet.getByText(`Leg 1: ${dest!.name}`)).toBeVisible();
    await expect(fleet.getByText(/years,/)).toBeVisible();
    await page.locator(".fleet-panel").scrollIntoViewIfNeeded();
    await page.screenshot({ path: "/opt/cursor/artifacts/engine-fleet-1440.png", fullPage: true });
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.locator(".fleet-panel").scrollIntoViewIfNeeded();
    await page.screenshot({ path: "/opt/cursor/artifacts/engine-fleet-1280.png", fullPage: true });
    await page.setViewportSize({ width: 1440, height: 900 });

    await page.getByRole("button", { name: "Battle plans" }).click();
    await expect(page.getByRole("region", { name: "Battle plans" })).toBeVisible();
    await page.getByRole("button", { name: "Diplomacy" }).click();
    await expect(page.getByRole("region", { name: "Diplomacy" })).toBeVisible();
    await page.getByRole("button", { name: "Reports" }).click();
    await expect(page.getByRole("region", { name: "Reports" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Scores" })).toBeVisible();
    await page.getByRole("button", { name: "Map" }).click();

    await page.getByRole("button", { name: "Submit turn" }).click();
    await expect(page.getByText("Year 2401")).toBeVisible();
    await page.getByRole("button", { name: "Submit turn" }).click();
    await expect(page.getByText("Year 2402")).toBeVisible();
    await page.getByRole("button", { name: "Submit turn" }).click();
    await expect(page.getByText("Year 2403")).toBeVisible();

    const after = await (await request.get(`/api/games/${game.id}/view?draft=1`)).json() as {
      year: number;
      fleets: { id: string; x: number; y: number; orbiting: string | null }[];
    };
    const moved = after.fleets.find((item) => item.id === scout!.id);
    expect(after.year).toBe(2403);
    expect(moved).toBeTruthy();
    expect(moved!.x !== scout!.x || moved!.y !== scout!.y || moved!.orbiting !== scout!.orbiting).toBeTruthy();

    await page.getByLabel("History year").selectOption("2400");
    await expect(page.getByText("Year 2400 · history")).toBeVisible();
    await expect(page.getByText("History", { exact: true })).toBeVisible();
    await page.getByRole("region", { name: "Fleets" }).getByRole("button", { name: "Scout" }).click();
    await expect(page.getByRole("button", { name: "Add destination" })).toBeDisabled();

    await request.delete(`/api/games/${game.id}?confirm=1`);
  });
});
