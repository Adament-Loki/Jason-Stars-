import { mkdirSync, readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { withGamesLock } from "./games-lock";

const ARTIFACTS = "/opt/cursor/artifacts";
mkdirSync(ARTIFACTS, { recursive: true });

const WIDE_WIDTH = 1440;
const WIDE_HEIGHT = 900;
const NARROW_WIDTH = 1024;
const NARROW_HEIGHT = 768;

test("race editor, launcher open, and New Game review stay readable", async ({ page, request }) => {
  test.setTimeout(120_000);
  await withGamesLock(async () => {
    const listed = await request.get("/api/games");
    for (const game of await listed.json() as { id: string }[]) {
      await request.delete(`/api/games/${game.id}?confirm=1`);
    }

    await page.setViewportSize({ width: WIDE_WIDTH, height: WIDE_HEIGHT });
    await page.goto("/admin");
    await page.getByRole("button", { name: "Custom race" }).click();
    await page.getByRole("button", { name: "2. Lesser traits" }).click();
    await expect(page.getByText("Hover or focus a trait to see its cost and effect.")).toBeVisible();
    await page.getByText("Improved Fuel Efficiency").hover();
    const note = page.locator(".lrt-note");
    await expect(note.getByRole("heading", { name: "Improved Fuel Efficiency" })).toBeVisible();
    await expect(note.getByText("Costs 100 points.")).toBeVisible();
    await expect(page.locator(".lrt-list").getByText("Costs 100 points.")).toHaveCount(0);
    await page.screenshot({ path: `${ARTIFACTS}/ui-friendly-uf11-traits-1440.png` });

    await page.getByRole("button", { name: "4. Economy" }).click();
    const factory = page.locator(".wizard-field", { hasText: "Resources per factory" });
    await expect(factory.getByText("Now 0 · + costs 40 · − refunds 40")).toBeVisible();
    await expect(page.locator(".race-points strong")).toHaveText("300");
    await factory.getByRole("button", { name: "Increase Resources per factory" }).click();
    await expect(page.locator(".race-points strong")).toHaveText("260");
    await expect(factory.getByText("Now -40 · + costs 80 · − refunds 40")).toBeVisible();
    await page.screenshot({ path: `${ARTIFACTS}/ui-friendly-uf11-economy-1440.png` });
    await page.setViewportSize({ width: NARROW_WIDTH, height: NARROW_HEIGHT });
    await page.screenshot({ path: `${ARTIFACTS}/ui-friendly-uf11-economy-1024.png` });
    await page.getByRole("button", { name: "2. Lesser traits" }).click();
    await page.getByText("Improved Fuel Efficiency").hover();
    await page.screenshot({ path: `${ARTIFACTS}/ui-friendly-uf11-traits-1024.png` });

    const fixture = JSON.parse(readFileSync(new URL("./fixtures/imported-light.game.json", import.meta.url), "utf8")) as {
      settings: { name: string };
    };
    fixture.settings.name = "UI friendly open";
    const created = await request.post("/api/games/import", { data: fixture });
    expect(created.ok()).toBeTruthy();

    await page.setViewportSize({ width: WIDE_WIDTH, height: WIDE_HEIGHT });
    await page.goto("/");
    await page.getByRole("button", { name: "Open..." }).click();
    const dialog = page.getByRole("dialog", { name: "Open a game" });
    await expect(dialog.getByText("UI friendly open")).toBeVisible();
    await expect(dialog.getByText("Year 2400")).toBeVisible();
    await expect(dialog.getByText("In progress")).toBeVisible();
    await page.screenshot({ path: `${ARTIFACTS}/ui-friendly-uf11-open-1440.png` });
    await page.setViewportSize({ width: NARROW_WIDTH, height: NARROW_HEIGHT });
    await page.screenshot({ path: `${ARTIFACTS}/ui-friendly-uf11-open-1024.png` });

    await page.setViewportSize({ width: WIDE_WIDTH, height: WIDE_HEIGHT });
    await page.goto("/new/editor");
    await expect(page.getByText("Escape cancels. Back and Next move between steps. Create game starts the match.")).toBeVisible();
    await page.getByLabel("Game name").fill("UI friendly review");
    await page.getByRole("button", { name: "Next" }).click();
    await page.getByRole("button", { name: "Next" }).click();
    await page.getByRole("button", { name: "Next" }).click();
    const review = page.getByRole("region", { name: "Review" });
    await expect(review.getByRole("heading", { name: "Universe" })).toBeVisible();
    await expect(review.getByRole("heading", { name: "Players" })).toBeVisible();
    await expect(review.getByRole("heading", { name: "Victory" })).toBeVisible();
    await expect(review.getByText("Last team standing is always on")).toBeVisible();
    await review.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${ARTIFACTS}/ui-friendly-uf11-review-1440.png` });
    await page.setViewportSize({ width: NARROW_WIDTH, height: NARROW_HEIGHT });
    await review.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${ARTIFACTS}/ui-friendly-uf11-review-1024.png` });

    const games = await (await request.get("/api/games")).json() as { id: string }[];
    for (const game of games) await request.delete(`/api/games/${game.id}?confirm=1`);
  });
});
