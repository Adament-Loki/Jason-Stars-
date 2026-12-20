import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { withGamesLock } from "./games-lock";

test("game window shows the stored universe and handles a missing id", async ({ page, request }) => {
  test.setTimeout(120_000);
  await withGamesLock(async () => {
  const listed = await request.get("/api/games");
  for (const game of await listed.json() as { id: string }[]) {
    await request.delete(`/api/games/${game.id}?confirm=1`);
  }

  const fixture = JSON.parse(readFileSync(new URL("./fixtures/imported-light.game.json", import.meta.url), "utf8")) as {
    settings: { name: string };
    universe: { size: { name: string; x: number; y: number }; planets: unknown[] };
    seats: { raceMeta: { name: string } }[];
  };
  fixture.settings.name = "Window light";
  const created = await request.post("/api/games/import", { data: fixture });
  expect(created.ok()).toBeTruthy();
  const first = await created.json() as { id: string };
  const secondBody = structuredClone(fixture);
  secondBody.settings.name = "Other light";
  const secondCreated = await request.post("/api/games/import", { data: secondBody });
  expect(secondCreated.ok()).toBeTruthy();
  const second = await secondCreated.json() as { id: string };
  await request.post(`/api/games/${second.id}/open`);

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/game/${first.id}`);
  await expect(page.getByRole("heading", { name: "Window light" })).toBeVisible();
  await expect(page.getByText("Year 2400")).toBeVisible();
  await expect(page.getByText("Turn generation is not available yet")).toBeVisible();
  await expect(page.getByRole("button", { name: "Back to launcher" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Research" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Ship Designer" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Battle" })).toBeVisible();

  const detail = await request.get(`/api/games/${first.id}`);
  const stored = await detail.json() as {
    universe: { size: { name: string; x: number; y: number }; planets: unknown[] };
    seats: { raceMeta: { name: string; handicapPoints: number }; kind: string }[];
    initialDiplomacy: { relations: { relation: string }[] };
  };
  expect(stored.universe.planets).toHaveLength(fixture.universe.planets.length);
  expect(stored.universe.size).toEqual(fixture.universe.size);
  await expect(page.getByLabel(
    `${stored.universe.size.name} universe, ${stored.universe.size.x} by ${stored.universe.size.y} light years, ${stored.universe.planets.length} planets. Click a point to read its coordinates.`,
  )).toBeVisible();
  await expect(page.getByRole("region", { name: "Players" }).getByText(stored.seats[0]?.raceMeta.name ?? "").first()).toBeVisible();
  await expect(page.getByRole("region", { name: "Players" }).getByText("Human")).toBeVisible();
  await expect(page.getByRole("region", { name: "Starting relations" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Starting relations" }).getByText("enemy").first()).toBeVisible();

  await page.screenshot({ path: "/opt/cursor/artifacts/launcher-game-window-1440.png", fullPage: true });
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.screenshot({ path: "/opt/cursor/artifacts/launcher-game-window-1024.png", fullPage: true });
  await page.setViewportSize({ width: 1440, height: 900 });

  await page.reload();
  await expect(page.getByRole("heading", { name: "Window light" })).toBeVisible();
  await expect(page.getByLabel(
    `${stored.universe.size.name} universe, ${stored.universe.size.x} by ${stored.universe.size.y} light years, ${stored.universe.planets.length} planets. Click a point to read its coordinates.`,
  )).toBeVisible();

  await page.getByRole("link", { name: "Research" }).click();
  await expect(page).toHaveURL(/\/admin\?view=research$/);
  await expect(page.getByRole("heading", { name: "Research", exact: true, level: 1 })).toBeVisible();

  await page.goto("/");
  await expect(page.getByText("Window light · year 2400")).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(new RegExp(`/game/${first.id}$`));

  await page.goto("/game/missing-game");
  await expect(page.getByRole("heading", { name: "Game not found" })).toBeVisible();
  await page.getByRole("link", { name: "Back to the launcher" }).click();
  await expect(page).toHaveURL(/\/$/);

  await request.delete(`/api/games/${first.id}?confirm=1`);
  await request.delete(`/api/games/${second.id}?confirm=1`);
  });
});
