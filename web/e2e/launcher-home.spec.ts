import { expect, test } from "@playwright/test";
import { withGamesLock } from "./games-lock";

test("launcher continue, open, delete, and import", async ({ page, request }) => {
  await withGamesLock(async () => {
  const existing = await request.get("/api/games");
  const games = await existing.json() as { id: string }[];
  for (const game of games) {
    await request.delete(`/api/games/${game.id}?confirm=1`);
  }

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled();
  await expect(page.getByText("No saved game yet")).toBeVisible();
  await expect(page.getByRole("button", { name: "Open..." })).toBeEnabled();
  await expect(page.getByRole("button", { name: "New Game" })).toBeEnabled();
  await page.screenshot({ path: "/opt/cursor/artifacts/launcher-home-empty-1440.png", fullPage: true });

  const created = await request.post("/api/games", { data: await importFixture() });
  expect(created.ok()).toBeTruthy();
  const body = await created.json() as { id: string };
  await request.post(`/api/games/${body.id}/open`);
  await page.reload();
  await expect(page.getByText(/Imported light · year 2400/)).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/game/${body.id}$`));
  await page.goto("/");

  await page.getByRole("button", { name: "Open..." }).click();
  const dialog = page.getByRole("dialog", { name: "Open a game" });
  await expect(dialog.getByText("Imported light")).toBeVisible();
  await expect(dialog.getByText("Year 2400")).toBeVisible();
  page.once("dialog", (prompt) => void prompt.accept());
  await dialog.getByRole("button", { name: "Delete" }).click();
  await expect(dialog.getByText("No saved games.")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled();
  await expect(page.getByText("No saved game yet")).toBeVisible();

  await page.getByRole("button", { name: "Open..." }).click();
  await expect(dialog).toBeVisible();
  const imported = page.waitForResponse((response) => response.url().includes("/api/games/import"));
  await page.locator('input[type="file"]').setInputFiles("e2e/fixtures/imported-light.game.json");
  expect((await imported).ok()).toBeTruthy();
  await expect(dialog.getByText("Imported light")).toBeVisible();
  const listed = await request.get("/api/games");
  const importedGames = await listed.json() as { id: string }[];
  expect(importedGames).toHaveLength(1);
  await dialog.getByRole("button", { name: "Open" }).click();
  await expect(page).toHaveURL(new RegExp(`/game/${importedGames[0]?.id}$`));

  await page.goto("/");
  await expect(page.getByText(/Imported light · year 2400/)).toBeVisible();
  await page.getByRole("button", { name: "Open..." }).click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  await page.setViewportSize({ width: 1024, height: 768 });
  await page.screenshot({ path: "/opt/cursor/artifacts/launcher-home-1024.png", fullPage: true });
  await page.getByRole("button", { name: "New Game" }).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/new\/editor$/);
  });
});

async function importFixture(): Promise<unknown> {
  const { readFileSync } = await import("node:fs");
  return JSON.parse(readFileSync(new URL("./fixtures/imported-light.game.json", import.meta.url), "utf8")) as unknown;
}
