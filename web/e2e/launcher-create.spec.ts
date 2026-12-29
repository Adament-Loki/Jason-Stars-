import { expect, test } from "@playwright/test";
import { withGamesLock } from "./games-lock";

test("create a game from the launcher and reject extra criteria", async ({ page, request }) => {
  test.setTimeout(120_000);
  await withGamesLock(async () => {
  const games = await request.get("/api/games");
  for (const game of await games.json() as { id: string }[]) {
    await request.delete(`/api/games/${game.id}?confirm=1`);
  }

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.getByRole("button", { name: "New Game" }).click();
  await expect(page).toHaveURL(/\/new\/editor$/);
  await page.getByLabel("Game name").fill("First light");
  await expect(page.getByLabel("Seed")).toHaveCount(0);
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page).toHaveURL(/\/new\/events$/);
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page).toHaveURL(/\/new\/players$/);

  const races = ["Hyper Expansion", "Alternate Reality", "Jack of All Trades", "Inner Love"];
  for (const [index, race] of races.entries()) {
    await page.getByLabel(`Race for seat ${index + 1}`).selectOption({ label: race });
  }
  await expect(page.getByRole("button", { name: "Next" })).toBeEnabled();
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page).toHaveURL(/\/new\/parameters$/);

  await expect(page.getByRole("spinbutton", { name: "Owns % of planets" })).toHaveValue("60");
  await expect(page.getByRole("spinbutton", { name: "Tech level" })).toHaveValue("35");
  await expect(page.getByRole("spinbutton", { name: "Tech fields" })).toHaveValue("4");
  await expect(page.getByRole("spinbutton", { name: "Criteria required" })).toHaveValue("1");
  await expect(page.getByRole("spinbutton", { name: "Minimum years before a winner" })).toHaveValue("50");
  await expect(page.getByText("Last team standing is always on.")).toBeVisible();
  await expect(page.getByText("10 of 10 events on, 0 high")).toBeVisible();
  await expect(page.getByRole("button", { name: "Create game" })).toBeEnabled();
  await expect(page.getByRole("button", { name: "Next" })).toHaveCount(0);
  await expect(page.getByText("Loading game defaults.")).toHaveCount(0);

  await page.getByRole("spinbutton", { name: "Criteria required" }).fill("2");
  for (const name of [
    "Tech level in fields",
    "Exceeds score",
    "Exceeds second place by %",
    "Production capacity, thousands",
    "Capital ships",
    "Highest score after years",
  ]) {
    await page.getByRole("checkbox", { name }).uncheck();
  }
  await expect(page.getByRole("alert")).toHaveText("Criteria required cannot exceed the conditions that are on.");
  await expect(page.getByRole("button", { name: "Create game" })).toBeDisabled();
  for (const name of [
    "Tech level in fields",
    "Exceeds score",
    "Exceeds second place by %",
    "Production capacity, thousands",
    "Capital ships",
    "Highest score after years",
  ]) {
    await page.getByRole("checkbox", { name }).check();
  }
  await page.getByRole("spinbutton", { name: "Criteria required" }).fill("1");
  await expect(page.getByRole("button", { name: "Create game" })).toBeEnabled();

  await page.screenshot({ path: "/opt/cursor/artifacts/launcher-create-1440.png", fullPage: true });
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.screenshot({ path: "/opt/cursor/artifacts/launcher-create-1024.png", fullPage: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole("button", { name: "Create game" }).click();
  await expect(page).toHaveURL(/\/game\/.+/);
  await expect(page.getByRole("heading", { name: "First light" })).toBeVisible();

  const listed = await request.get("/api/games");
  const saved = await listed.json() as { id: string; name: string }[];
  expect(saved.some((game) => game.name === "First light")).toBe(true);
  const detail = await request.get(`/api/games/${saved.find((game) => game.name === "First light")?.id}`);
  const settings = (await detail.json() as { settings: { name: string; victory: { criteriaRequired: number; minYears: number; enabled: { ownPlanetsPct: number } } } }).settings;
  expect(settings.name).toBe("First light");
  expect(settings.victory.criteriaRequired).toBe(1);
  expect(settings.victory.minYears).toBe(50);
  expect(settings.victory.enabled.ownPlanetsPct).toBe(60);

  await page.goto("/");
  await expect(page.getByRole("button", { name: "Continue" })).toBeEnabled();
  await expect(page.getByText("First light · year 2400")).toBeVisible();
  await page.getByRole("button", { name: "Open..." }).click();
  await expect(page.getByRole("dialog").getByText("First light")).toBeVisible();
  });
});
