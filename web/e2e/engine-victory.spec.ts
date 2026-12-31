import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { withGamesLock } from "./games-lock";

test("resign finishes the game and Keep playing continues", async ({ page, request }) => {
  test.setTimeout(120_000);
  await withGamesLock(async () => {
    const listed = await request.get("/api/games");
    for (const game of await listed.json() as { id: string }[]) {
      await request.delete(`/api/games/${game.id}?confirm=1`);
    }

    const fixture = JSON.parse(readFileSync(new URL("./fixtures/imported-light.game.json", import.meta.url), "utf8")) as {
      settings: { name: string };
    };
    fixture.settings.name = "Engine victory";
    const created = await request.post("/api/games/import", { data: fixture });
    expect(created.ok()).toBeTruthy();
    const game = await created.json() as { id: string };

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/game/${game.id}`);
    await expect(page.getByRole("heading", { name: "Engine victory" })).toBeVisible();
    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: "Menu" }).click();
    await page.getByRole("button", { name: "Resign" }).click();
    await expect(page.getByText("Finished")).toBeVisible({ timeout: 60_000 });
    await expect(page.getByRole("status")).toContainText("won.");
    await expect(page.getByRole("button", { name: "Keep playing" })).toBeVisible();
    await page.screenshot({ path: "/opt/cursor/artifacts/engine-victory-1440.png", fullPage: true });
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.screenshot({ path: "/opt/cursor/artifacts/engine-victory-1280.png", fullPage: true });
    await page.setViewportSize({ width: 1440, height: 900 });

    await page.getByRole("button", { name: "Keep playing" }).click();
    await expect(page.getByText("Resigned")).toBeVisible();
    await expect(page.getByRole("button", { name: "Keep playing" })).toHaveCount(0);

    await request.delete(`/api/games/${game.id}?confirm=1`);
  });
});
