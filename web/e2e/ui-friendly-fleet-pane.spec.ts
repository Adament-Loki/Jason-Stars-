import { mkdirSync, readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { withGamesLock } from "./games-lock";

const ARTIFACTS = "/opt/cursor/artifacts";
mkdirSync(ARTIFACTS, { recursive: true });

test("fleet pane shows names, cargo, route estimates, and deletes the selected waypoint", async ({ page, request }) => {
  test.setTimeout(120_000);
  await withGamesLock(async () => {
    const listed = await request.get("/api/games");
    for (const game of await listed.json() as { id: string }[]) {
      await request.delete(`/api/games/${game.id}?confirm=1`);
    }

    const fixture = JSON.parse(readFileSync(new URL("./fixtures/imported-light.game.json", import.meta.url), "utf8")) as {
      settings: { name: string };
    };
    fixture.settings.name = "UI friendly fleet";
    const created = await request.post("/api/games/import", { data: fixture });
    expect(created.ok()).toBeTruthy();
    const game = await created.json() as { id: string };
    const view = await (await request.get(`/api/games/${game.id}/view?draft=1`)).json() as {
      planets: { id: string; name: string }[];
      fleets: { id: string; name: string; owned: boolean; orbiting: string | null }[];
    };
    const scout = view.fleets.find((fleet) => fleet.owned && fleet.name === "Scout");
    const home = view.planets.find((planet) => planet.id === scout?.orbiting);
    const others = view.planets.filter((planet) => planet.id !== scout?.orbiting);
    expect(scout && home && others.length >= 2).toBeTruthy();

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/game/${game.id}`);
    await expect(page.getByRole("heading", { name: "UI friendly fleet" })).toBeVisible();
    await page.getByRole("region", { name: "Fleets" }).getByRole("button", { name: "Scout" }).click();
    const fleet = page.getByRole("region", { name: "Fleet", exact: true });
    await expect(fleet).toContainText(`Orbiting ${home!.name}`);
    await expect(fleet).not.toContainText(scout!.orbiting!);
    const cargo = fleet.getByLabel("Cargo and fuel");
    await expect(cargo.getByText("Ironium")).toBeVisible();
    await expect(cargo.getByText("Fuel")).toBeVisible();
    await expect(fleet.getByLabel("Split design")).toBeVisible();

    await fleet.getByLabel("Task").selectOption({ label: "Remote mining" });
    await fleet.getByLabel("Destination").selectOption(others[0]!.id);
    await fleet.getByRole("button", { name: "Add destination" }).click();
    await expect(fleet.getByText(`Leg 1: ${others[0]!.name}`)).toContainText("Remote mining");
    await expect(fleet.getByText(/ly ·/)).toBeVisible();

    await fleet.getByLabel("Task").selectOption({ label: "Lay mines" });
    await fleet.getByLabel("Destination").selectOption(others[1]!.id);
    await fleet.getByRole("button", { name: "Add destination" }).click();
    await expect(fleet.getByText(`Leg 2: ${others[1]!.name}`)).toContainText("Lay mines");

    await fleet.getByRole("button", { name: new RegExp(`Leg 1: ${others[0]!.name}`) }).click();
    await page.keyboard.press("Delete");
    await expect(fleet.getByText(`Leg 1: ${others[0]!.name}`)).toHaveCount(0);
    await expect(fleet.getByText(`Leg 1: ${others[1]!.name}`)).toBeVisible();

    const drafted = await (await request.get(`/api/games/${game.id}/view?draft=1`)).json() as {
      fleets: { id: string; waypoints: { target: { kind: string; id?: string } }[] }[];
    };
    const queued = drafted.fleets.find((item) => item.id === scout!.id);
    expect(queued?.waypoints.map((waypoint) => waypoint.target.id)).toEqual([home!.id, others[1]!.id]);

    await page.screenshot({ path: `${ARTIFACTS}/ui-friendly-fleet-1440.png`, fullPage: true });
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.screenshot({ path: `${ARTIFACTS}/ui-friendly-fleet-1024.png`, fullPage: true });

    await request.delete(`/api/games/${game.id}?confirm=1`);
  });
});
