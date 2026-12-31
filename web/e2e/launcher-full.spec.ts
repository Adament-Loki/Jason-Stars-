import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { withGamesLock } from "./games-lock";

test("full launcher flow from an empty database through Continue", async ({ page, request }) => {
  test.setTimeout(180_000);
  await withGamesLock(async () => {
    const games = await request.get("/api/games");
    for (const game of await games.json() as { id: string }[]) {
      await request.delete(`/api/games/${game.id}?confirm=1`);
    }
    const races = await request.get("/api/races");
    for (const race of await races.json() as { id: string }[]) {
      await request.delete(`/api/races/${race.id}`);
    }

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled();
    await shot(page, "launcher");

    await page.goto("/races");
    await page.getByRole("button", { name: "New race" }).click();
    await page.getByRole("textbox", { name: "Name", exact: true }).fill("Locked folk");
    await page.getByRole("textbox", { name: "Password", exact: true }).fill("correct horse");
    await page.getByRole("textbox", { name: "Confirm password", exact: true }).fill("correct horse");
    await page.getByRole("button", { name: "Set password" }).click();
    await page.getByRole("button", { name: "6. Review and Handicap" }).click();
    const lockedDownload = page.waitForEvent("download");
    await page.getByRole("button", { name: "Finish" }).click();
    const lockedPath = await (await lockedDownload).path();
    if (!lockedPath) throw new Error("Missing locked race file");
    const lockedFile = await readFile(lockedPath);
    await expect(page.getByText("Locked folk")).toBeVisible();
    await shot(page, "races");

    await page.goto("/");
    await page.getByRole("button", { name: "New Game" }).click();
    await expect(page).toHaveURL(/\/new\/editor$/);
    await page.getByLabel("Game name").fill("Full flow");
    await page.getByLabel("Number of players").fill("4");
    await shot(page, "editor");
    await page.getByRole("button", { name: "Next" }).click();
    await expect(page).toHaveURL(/\/new\/events$/);
    await shot(page, "events");
    await page.getByRole("button", { name: "Next" }).click();
    await expect(page).toHaveURL(/\/new\/players$/);

    await page.locator(".seat-row").nth(0).getByRole("button", { name: "New race..." }).click();
    await page.getByRole("textbox", { name: "Name", exact: true }).fill("Wizard folk");
    await page.getByRole("button", { name: "6. Review and Handicap" }).click();
    const wizardDownload = page.waitForEvent("download");
    await page.getByRole("button", { name: "Finish" }).click();
    await wizardDownload;
    await expect(page.locator(".seat-row").nth(0).locator(".seat-race-summary")).toContainText("Wizard folk");

    await page.getByLabel("Load race file for seat 2").setInputFiles({
      name: "locked.race.json",
      mimeType: "application/json",
      buffer: lockedFile,
    });
    await expect(page.getByRole("button", { name: "Unlock" })).toBeVisible();
    await page.getByLabel("Password").fill("correct horse");
    await page.getByRole("button", { name: "Unlock" }).click();
    await expect(page.locator(".seat-row").nth(1).locator(".seat-race-summary")).toContainText("Locked folk");

    await page.getByLabel("Race for seat 3").selectOption({ label: "Hyper Expansion" });
    await page.getByLabel("Race for seat 4").selectOption({ label: "Alternate Reality" });
    await page.getByLabel("Team for seat 3").selectOption("A");
    await page.getByLabel("Team for seat 4").selectOption("A");
    await page.getByLabel("Alliance for seat 1").selectOption("1");
    await page.getByLabel("Alliance for seat 2").selectOption("1");
    await expect(page.getByRole("button", { name: "Next" })).toBeEnabled();
    await shot(page, "players");
    await page.getByRole("button", { name: "Next" }).click();
    await expect(page).toHaveURL(/\/new\/parameters$/);
    await expect(page.getByText("Team A: seats 3, 4")).toBeVisible();
    await expect(page.getByText("Alliance 1: seats 1, 2")).toBeVisible();
    await expect(page.getByLabel("Review").getByText("Team-mates win together.")).toBeVisible();
    await shot(page, "parameters");

    await page.getByRole("button", { name: "Create game" }).click();
    await expect(page).toHaveURL(/\/game\/.+/);
    await expect(page.getByRole("heading", { name: "Full flow" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Submit turn" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Messages" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Selection" })).toBeVisible();
    await shot(page, "game-window");

    await page.getByRole("button", { name: "Menu" }).click();
    await page.getByRole("button", { name: "Back to launcher" }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByText("Full flow · year 2400")).toBeVisible();
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page).toHaveURL(/\/game\/.+/);
    await expect(page.getByRole("heading", { name: "Full flow" })).toBeVisible();
  });
});

async function shot(page: Page, name: string) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: `/opt/cursor/artifacts/launcher-full-${name}-1440.png`, fullPage: true });
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.screenshot({ path: `/opt/cursor/artifacts/launcher-full-${name}-1024.png`, fullPage: true });
  await page.setViewportSize({ width: 1440, height: 900 });
}
