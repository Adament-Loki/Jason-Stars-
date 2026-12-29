import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { withGamesLock } from "./games-lock";

test("new game with Ancient Protectors opens the game window", async ({ page, request }) => {
  test.setTimeout(120_000);
  await withGamesLock(async () => {
    const games = await request.get("/api/games");
    for (const game of await games.json() as { id: string }[]) {
      await request.delete(`/api/games/${game.id}?confirm=1`);
    }

    const raceFile = readFileSync(new URL("./fixtures/ancient-protectors.race.json", import.meta.url));
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await page.getByRole("button", { name: "New Game" }).click();
    await expect(page).toHaveURL(/\/new\/editor$/);
    await page.getByLabel("Game name").fill("Ancient launch");
    await page.getByRole("button", { name: "Next" }).click();
    await expect(page).toHaveURL(/\/new\/events$/);
    await page.getByRole("button", { name: "Next" }).click();
    await expect(page).toHaveURL(/\/new\/players$/);

    await page.getByLabel("Load race file for seat 1").setInputFiles({
      name: "Ancient-Protectors.race.json",
      mimeType: "application/json",
      buffer: raceFile,
    });
    await expect(page.locator(".seat-row").nth(0).locator(".seat-race-summary")).toContainText("Ancient Protectors");
    await expect(page.locator(".seat-row").nth(0).locator(".seat-file-name")).toHaveText("Ancient-Protectors.race.json");
    await expect(page.getByRole("button", { name: "Next" })).toBeEnabled();
    await page.getByRole("button", { name: "Next" }).click();
    await expect(page).toHaveURL(/\/new\/parameters$/);
    await expect(page.getByRole("button", { name: "Create game" })).toBeEnabled();
    await page.getByRole("button", { name: "Create game" }).click();
    await expect(page).toHaveURL(/\/game\/.+/);
    await expect(page.getByRole("heading", { name: "Ancient launch" })).toBeVisible();
    await expect(page.getByText("Could not load that game.")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Submit turn" })).toBeVisible();
  });
});
