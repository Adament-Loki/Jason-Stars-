import { mkdirSync, readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { withGamesLock } from "./games-lock";

const ARTIFACTS = "/opt/cursor/artifacts";
mkdirSync(ARTIFACTS, { recursive: true });

test("production dialog adds, reorders, changes quantity, and removes queue items", async ({ page, request }) => {
  test.setTimeout(120_000);
  await withGamesLock(async () => {
    const listed = await request.get("/api/games");
    for (const game of await listed.json() as { id: string }[]) {
      await request.delete(`/api/games/${game.id}?confirm=1`);
    }

    const fixture = JSON.parse(readFileSync(new URL("./fixtures/imported-light.game.json", import.meta.url), "utf8")) as {
      settings: { name: string };
    };
    fixture.settings.name = "UI friendly production";
    const created = await request.post("/api/games/import", { data: fixture });
    expect(created.ok()).toBeTruthy();
    const game = await created.json() as { id: string };
    const view = await (await request.get(`/api/games/${game.id}/view?draft=1`)).json() as {
      planets: { id: string; name: string; owned: boolean; homeworld?: boolean }[];
    };
    const home = view.planets.find((planet) => planet.owned && planet.homeworld) ?? view.planets.find((planet) => planet.owned);
    expect(home).toBeTruthy();

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/game/${game.id}`);
    await expect(page.getByRole("heading", { name: "UI friendly production" })).toBeVisible();
    await page.getByRole("region", { name: "Planets" }).getByRole("button", { name: home!.name }).click();
    await expect(page.getByRole("region", { name: "Planet", exact: true }).getByText("Nothing queued").first()).toBeVisible();
    await expect(page.getByRole("region", { name: "Planet summary" })).toContainText("undamaged");

    await page.keyboard.press("q");
    const dialog = page.getByRole("dialog", { name: "Production" });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Mines", exact: true }).click();
    await expect(dialog.getByText("Mines × 1")).toBeVisible();
    await dialog.getByRole("button", { name: "Increase Mines × 1" }).click();
    await expect(dialog.getByText("Mines × 2")).toBeVisible();
    await dialog.getByRole("button", { name: "Factories", exact: true }).click();
    await expect(dialog.getByText("Factories × 1")).toBeVisible();
    await dialog.getByRole("button", { name: "Up" }).nth(1).click();
    await expect(dialog.locator(".planet-queue li").first()).toContainText("Factories × 1");
    await dialog.getByRole("button", { name: "Remove" }).first().click();
    await expect(dialog.getByText("Factories × 1")).toHaveCount(0);
    await expect(dialog.getByText("Mines × 2")).toBeVisible();
    await page.screenshot({ path: `${ARTIFACTS}/ui-friendly-production-1440.png`, fullPage: true });
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.screenshot({ path: `${ARTIFACTS}/ui-friendly-production-1024.png`, fullPage: true });
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Planet", exact: true })).toContainText("Mines × 2");

    const drafted = await (await request.get(`/api/games/${game.id}/view?draft=1`)).json() as {
      planets: { id: string; queue: { kind: string; quantity: number }[] }[];
    };
    const queued = drafted.planets.find((planet) => planet.id === home!.id);
    expect(queued?.queue).toEqual([{ kind: "mines", quantity: 2 }]);

    await request.delete(`/api/games/${game.id}?confirm=1`);
  });
});
