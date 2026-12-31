import { mkdirSync, readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { withGamesLock } from "./games-lock";

const ARTIFACTS = "/opt/cursor/artifacts";
mkdirSync(ARTIFACTS, { recursive: true });

const PLANS_WIDE_WIDTH = 1440;
const PLANS_WIDE_HEIGHT = 900;
const PLANS_NARROW_WIDTH = 1024;
const PLANS_NARROW_HEIGHT = 768;

test("battle plans list on the left and save target edits", async ({ page, request }) => {
  test.setTimeout(120_000);
  await withGamesLock(async () => {
    const listed = await request.get("/api/games");
    for (const game of await listed.json() as { id: string }[]) {
      await request.delete(`/api/games/${game.id}?confirm=1`);
    }

    const fixture = JSON.parse(readFileSync(new URL("./fixtures/imported-light.game.json", import.meta.url), "utf8")) as {
      settings: { name: string };
    };
    fixture.settings.name = "UI friendly plans";
    const created = await request.post("/api/games/import", { data: fixture });
    expect(created.ok()).toBeTruthy();
    const game = await created.json() as { id: string };

    await page.setViewportSize({ width: PLANS_WIDE_WIDTH, height: PLANS_WIDE_HEIGHT });
    await page.goto(`/game/${game.id}`);
    await expect(page.getByRole("heading", { name: "UI friendly plans" })).toBeVisible();
    await page.getByRole("button", { name: "Battle plans" }).click();
    const screen = page.getByRole("region", { name: "Battle plans" });
    await expect(screen).toBeVisible();
    await expect(screen.getByRole("list", { name: "Plan list" })).toBeVisible();
    await screen.getByRole("button", { name: /Default/ }).click();
    await expect(screen.getByText("Built-in · read-only")).toBeVisible();
    await expect(screen.getByLabel("Primary target")).toBeDisabled();
    await expect(screen.getByRole("button", { name: "Save plan" })).toBeDisabled();

    await screen.getByRole("button", { name: "Copy plan" }).click();
    await expect(screen.getByRole("button", { name: /Default copy/ })).toBeVisible();
    await screen.getByRole("button", { name: /Default copy/ }).click();
    await expect(screen.getByLabel("Primary target")).toBeEnabled();
    await screen.getByLabel("Name").fill("Escort line");
    await screen.getByLabel("Primary target").selectOption("starbase");
    await screen.getByLabel("Secondary target").selectOption("unarmed");
    await screen.getByLabel("Attack who").selectOption("enemiesAndNeutrals");
    await screen.getByLabel("Tactic").selectOption("maximizeDamage");
    await screen.getByRole("button", { name: "Save plan" }).click();
    await expect(screen.getByRole("button", { name: /Escort line/ })).toBeVisible();

    const view = await (await request.get(`/api/games/${game.id}/view?draft=1`)).json() as {
      me: { battlePlans: { name: string; tactic: string; attackWho: string; targets: { class?: string }[] }[] };
    };
    const saved = view.me.battlePlans.find((plan) => plan.name === "Escort line");
    expect(saved?.tactic).toBe("maximizeDamage");
    expect(saved?.attackWho).toBe("enemiesAndNeutrals");
    expect(saved?.targets[0]?.class).toBe("starbase");
    expect(saved?.targets[1]?.class).toBe("unarmed");

    await page.screenshot({ path: `${ARTIFACTS}/ui-friendly-plans-1440.png` });
    await page.setViewportSize({ width: PLANS_NARROW_WIDTH, height: PLANS_NARROW_HEIGHT });
    await page.screenshot({ path: `${ARTIFACTS}/ui-friendly-plans-1024.png` });

    await request.delete(`/api/games/${game.id}?confirm=1`);
  });
});
