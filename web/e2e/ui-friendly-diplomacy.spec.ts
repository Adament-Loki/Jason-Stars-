import { mkdirSync, readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { withGamesLock } from "./games-lock";

const ARTIFACTS = "/opt/cursor/artifacts";
mkdirSync(ARTIFACTS, { recursive: true });

const DIPLOMACY_WIDE_WIDTH = 1440;
const DIPLOMACY_WIDE_HEIGHT = 900;
const DIPLOMACY_NARROW_WIDTH = 1024;
const DIPLOMACY_NARROW_HEIGHT = 768;

test("diplomacy shows sigils, relation chips, and locked team relations", async ({ page, request }) => {
  test.setTimeout(180_000);
  await withGamesLock(async () => {
    const listed = await request.get("/api/games");
    for (const game of await listed.json() as { id: string }[]) {
      await request.delete(`/api/games/${game.id}?confirm=1`);
    }

    const fixture = JSON.parse(readFileSync(new URL("./fixtures/imported-light.game.json", import.meta.url), "utf8")) as {
      settings: { name: string };
    };
    fixture.settings.name = "UI friendly diplomacy";
    const created = await request.post("/api/games/import", { data: fixture });
    expect(created.ok()).toBeTruthy();
    const game = await created.json() as { id: string };
    const view = await (await request.get(`/api/games/${game.id}/view?draft=1`)).json() as {
      me: { num: number };
      players: { num: number; name: string }[];
    };
    const other = view.players.find((player) => player.num !== view.me.num);
    expect(other).toBeTruthy();

    await page.setViewportSize({ width: DIPLOMACY_WIDE_WIDTH, height: DIPLOMACY_WIDE_HEIGHT });
    await page.goto(`/game/${game.id}`);
    await expect(page.getByRole("heading", { name: "UI friendly diplomacy" })).toBeVisible();
    await page.getByRole("button", { name: "Diplomacy" }).click();
    const screen = page.getByRole("region", { name: "Diplomacy" });
    await expect(screen).toBeVisible();
    await expect(screen.locator(".diplomacy-mark img")).toHaveCount(1);
    const chips = screen.getByRole("group", { name: `Relation with ${other!.name}` });
    await expect(chips.getByRole("button", { name: "Friend" })).toBeVisible();
    await expect(chips.getByRole("button", { name: "Neutral" })).toBeVisible();
    await expect(chips.getByRole("button", { name: "Enemy" })).toBeVisible();
    await chips.getByRole("button", { name: "Friend" }).click();
    await expect(chips.getByRole("button", { name: "Friend" })).toHaveAttribute("aria-pressed", "true");

    const saved = await (await request.get(`/api/games/${game.id}/view?draft=1`)).json() as {
      me: { relations: Record<string, string> };
    };
    expect(saved.me.relations[String(other!.num)]).toBe("friend");

    await page.screenshot({ path: `${ARTIFACTS}/ui-friendly-diplomacy-1440.png` });
    await page.setViewportSize({ width: DIPLOMACY_NARROW_WIDTH, height: DIPLOMACY_NARROW_HEIGHT });
    await page.screenshot({ path: `${ARTIFACTS}/ui-friendly-diplomacy-1024.png` });
    await request.delete(`/api/games/${game.id}?confirm=1`);

    const teamGame = await createTeamGame(page);
    await page.getByRole("button", { name: "Diplomacy" }).click();
    const teamScreen = page.getByRole("region", { name: "Diplomacy" });
    const lockedRow = teamScreen.locator(".diplomacy-row").filter({ hasText: "Locked" });
    await expect(lockedRow).toHaveCount(1);
    await expect(lockedRow.getByText("Friend · Locked")).toBeVisible();
    await expect(lockedRow.getByRole("group", { name: /Relation with/ })).toHaveCount(0);
    await expect(teamScreen.getByRole("group", { name: /Relation with/ }).first()).toBeVisible();
    await request.delete(`/api/games/${teamGame}?confirm=1`);
  });
});

async function createTeamGame(page: Page): Promise<string> {
  await page.setViewportSize({ width: DIPLOMACY_WIDE_WIDTH, height: DIPLOMACY_WIDE_HEIGHT });
  await page.goto("/");
  await page.getByRole("button", { name: "New Game" }).click();
  await expect(page).toHaveURL(/\/new\/editor$/);
  await page.getByLabel("Game name").fill("UI friendly teams");
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page).toHaveURL(/\/new\/events$/);
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page).toHaveURL(/\/new\/players$/);
  await page.getByLabel("Team for seat 1").selectOption("A");
  await page.getByLabel("Team for seat 2").selectOption("A");
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page).toHaveURL(/\/new\/parameters$/);
  await page.getByRole("button", { name: "Create game" }).click();
  await expect(page).toHaveURL(/\/game\/.+/);
  await expect(page.getByRole("heading", { name: "UI friendly teams" })).toBeVisible();
  return page.url().split("/game/")[1] ?? "";
}
