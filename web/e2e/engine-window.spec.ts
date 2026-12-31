import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { withGamesLock } from "./games-lock";

test("game window submits three turns and Continue reopens the new year", async ({ page, request }) => {
  test.setTimeout(120_000);
  await withGamesLock(async () => {
    const listed = await request.get("/api/games");
    for (const game of await listed.json() as { id: string }[]) {
      await request.delete(`/api/games/${game.id}?confirm=1`);
    }

    const fixture = JSON.parse(readFileSync(new URL("./fixtures/imported-light.game.json", import.meta.url), "utf8")) as {
      settings: { name: string };
    };
    fixture.settings.name = "Engine window";
    const created = await request.post("/api/games/import", { data: fixture });
    expect(created.ok()).toBeTruthy();
    const game = await created.json() as { id: string };

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/game/${game.id}`);
    await expect(page.getByRole("heading", { name: "Engine window" })).toBeVisible();
    await expect(page.getByText("Year 2400")).toBeVisible();
    await expect(page.getByRole("button", { name: "Submit turn" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Messages" })).toBeVisible();
    await page.screenshot({ path: "/opt/cursor/artifacts/engine-window-1440.png", fullPage: true });
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.screenshot({ path: "/opt/cursor/artifacts/engine-window-1280.png", fullPage: true });
    await page.setViewportSize({ width: 1440, height: 900 });

    await page.getByRole("button", { name: "Submit turn" }).click();
    await expect(page.getByText("Year 2401")).toBeVisible();
    await page.getByRole("button", { name: "Submit turn" }).click();
    await expect(page.getByText("Year 2402")).toBeVisible();
    await page.getByRole("button", { name: "Submit turn" }).click();
    await expect(page.getByText("Year 2403")).toBeVisible();

    await page.reload();
    await expect(page.getByText("Year 2403")).toBeVisible();

    await page.getByRole("button", { name: "Menu" }).click();
    await page.getByRole("button", { name: "Back to launcher" }).click();
    await expect(page.getByText("Engine window · year 2403")).toBeVisible();
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page).toHaveURL(new RegExp(`/game/${game.id}$`));
    await expect(page.getByText("Year 2403")).toBeVisible();

    await request.delete(`/api/games/${game.id}?confirm=1`);
  });
});
