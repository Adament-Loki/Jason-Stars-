import { mkdirSync, readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { withGamesLock } from "./games-lock";

const ARTIFACTS = "/opt/cursor/artifacts";
mkdirSync(ARTIFACTS, { recursive: true });

const RESEARCH_WIDE_WIDTH = 1440;
const RESEARCH_WIDE_HEIGHT = 900;
const RESEARCH_NARROW_WIDTH = 1024;
const RESEARCH_NARROW_HEIGHT = 768;

test("research keeps one allocation editor and saves the field rows", async ({ page, request }) => {
  test.setTimeout(120_000);
  await withGamesLock(async () => {
    const listed = await request.get("/api/games");
    for (const game of await listed.json() as { id: string }[]) {
      await request.delete(`/api/games/${game.id}?confirm=1`);
    }

    const fixture = JSON.parse(readFileSync(new URL("./fixtures/imported-light.game.json", import.meta.url), "utf8")) as {
      settings: { name: string };
    };
    fixture.settings.name = "UI friendly research";
    const created = await request.post("/api/games/import", { data: fixture });
    expect(created.ok()).toBeTruthy();
    const game = await created.json() as { id: string };

    await page.setViewportSize({ width: RESEARCH_WIDE_WIDTH, height: RESEARCH_WIDE_HEIGHT });
    await page.goto(`/game/${game.id}`);
    await expect(page.getByRole("heading", { name: "UI friendly research" })).toBeVisible();
    await page.getByRole("button", { name: "Research" }).click();
    const screen = page.getByRole("region", { name: "Research" });
    await expect(screen).toBeVisible();
    await expect(screen.getByText("F5 opens Research. F2 opens the tech tree.")).toBeVisible();
    await expect(screen.getByLabel("Energy percent")).toBeVisible();
    await expect(screen.getByLabel("Energy allocation", { exact: true })).toHaveCount(0);
    await expect(screen.getByLabel("Energy allocation slider")).toHaveCount(1);
    await expect(screen.getByLabel("Energy allocation percent")).toHaveCount(1);
    await screen.getByLabel("Energy allocation percent").fill("40");
    await expect(screen.getByLabel("Energy percent")).toHaveText("40%");
    await expect(screen.getByLabel("Energy allocation percent")).toHaveValue("40");
    await expect.poll(async () => {
      const state = await (await request.get(`/api/games/${game.id}/research`)).json() as {
        fields: { field: string; allocation: number }[];
      };
      return state.fields.find((row) => row.field === "energy")?.allocation ?? -1;
    }).toBe(40);

    await page.reload();
    await page.getByRole("button", { name: "Research" }).click();
    await expect(page.getByLabel("Energy allocation percent")).toHaveValue("40");
    await expect(page.getByLabel("Energy percent")).toHaveText("40%");

    await page.screenshot({ path: `${ARTIFACTS}/ui-friendly-research-1440.png` });
    await page.setViewportSize({ width: RESEARCH_NARROW_WIDTH, height: RESEARCH_NARROW_HEIGHT });
    await page.screenshot({ path: `${ARTIFACTS}/ui-friendly-research-1024.png` });

    await request.delete(`/api/games/${game.id}?confirm=1`);
  });
});
