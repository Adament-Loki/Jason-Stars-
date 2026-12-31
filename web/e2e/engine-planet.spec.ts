import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { withGamesLock } from "./games-lock";

test("planet queue, research, and designer bind to the game draft", async ({ page, request }) => {
  test.setTimeout(120_000);
  await withGamesLock(async () => {
    const listed = await request.get("/api/games");
    for (const game of await listed.json() as { id: string }[]) {
      await request.delete(`/api/games/${game.id}?confirm=1`);
    }

    const fixture = JSON.parse(readFileSync(new URL("./fixtures/imported-light.game.json", import.meta.url), "utf8")) as {
      settings: { name: string };
    };
    fixture.settings.name = "Engine planet";
    const created = await request.post("/api/games/import", { data: fixture });
    expect(created.ok()).toBeTruthy();
    const game = await created.json() as { id: string };
    const view = await (await request.get(`/api/games/${game.id}/view?draft=1`)).json() as {
      planets: { id: string; name: string; owned: boolean }[];
    };
    const home = view.planets.find((planet) => planet.owned);
    expect(home).toBeTruthy();

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/game/${game.id}`);
    await expect(page.getByRole("heading", { name: "Engine planet" })).toBeVisible();
    await page.getByRole("region", { name: "Planets" }).getByRole("button", { name: home!.name }).click();
    const planet = page.getByRole("region", { name: "Planet", exact: true });
    const summary = page.getByRole("region", { name: "Planet summary" });
    await expect(planet).toBeVisible();
    await expect(summary.getByText("Habitability", { exact: true })).toBeVisible();
    await expect(summary.getByText("Population", { exact: true })).toBeVisible();
    await expect(summary.getByRole("term").filter({ hasText: "Starbase" })).toBeVisible();
    await page.getByRole("button", { name: "Change production" }).click();
    const production = page.getByRole("dialog", { name: "Production" });
    await expect(production).toBeVisible();
    await production.getByRole("button", { name: "Mines", exact: true }).click();
    await expect(production.getByText("Mines × 1")).toBeVisible();
    await expect(production.getByText(/Queue ETA:/)).toBeVisible();
    await production.getByLabel("Leftover to research").check();
    await production.getByLabel("Template name").fill("Home mines");
    await production.getByRole("button", { name: "Save template" }).click();
    await expect(production.getByRole("option", { name: "Home mines" })).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(production).toHaveCount(0);
    await page.locator(".game-window-side").evaluate((node) => { node.scrollTop = 0; });
    await page.screenshot({ path: "/opt/cursor/artifacts/engine-planet-1440.png", fullPage: true });
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.locator(".game-window-side").evaluate((node) => { node.scrollTop = 0; });
    await page.screenshot({ path: "/opt/cursor/artifacts/engine-planet-1280.png", fullPage: true });
    await page.setViewportSize({ width: 1440, height: 900 });

    await page.getByRole("button", { name: "Research" }).click();
    await expect(page.getByRole("region", { name: "Research" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Apply research turn" })).toHaveCount(0);
    await page.locator("#research-budget").fill("40");
    await expect(page.getByText("Research budget 40%")).toBeVisible();
    await page.getByRole("button", { name: "Map" }).click();

    await page.getByRole("button", { name: "Ship Designer" }).click();
    await expect(page.locator(".designer")).toBeVisible();
    await expect(page.getByText(/12 ship designs/)).toBeVisible();
    await expect(page.getByText(/next \+2\/\+2 at Construction 10/)).toBeVisible();
    await page.getByRole("button", { name: "More", exact: true }).click();
    await page.getByRole("menuitem", { name: "Close" }).click();
    await expect(page.getByRole("heading", { name: "Engine planet" })).toBeVisible();

    await request.delete(`/api/games/${game.id}?confirm=1`);
  });
});
