import { expect, test, type Locator, type Page } from "@playwright/test";
import { withGamesLock } from "./games-lock";

type PlayExport = {
  year: number;
  status: string;
  states: { year: number; state: { year: number; status: string; winners: number[]; players: { num: number; status: string }[]; battles: unknown[] } }[];
  orders: { year: number }[];
  views: { year: number; seat: number; view: { battles: { id: string; location: string }[] } }[];
  battles: { year: number; battleId: string; battle: unknown }[];
};

test("full game from an empty database through victory and Continue", async ({ page, request }) => {
  test.setTimeout(300_000);
  await withGamesLock(async () => {
    const listed = await request.get("/api/games");
    for (const game of await listed.json() as { id: string }[]) {
      await request.delete(`/api/games/${game.id}?confirm=1`);
    }
    const races = await request.get("/api/races");
    for (const race of await races.json() as { id: string }[]) {
      await request.delete(`/api/races/${race.id}`);
    }

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled();
    await page.getByRole("button", { name: "New Game" }).click();
    await expect(page).toHaveURL(/\/new\/editor$/);
    await page.getByLabel("Game name").fill("Engine full");
    await page.getByLabel("Number of players").fill("4");
    await page.getByRole("radio", { name: "Close" }).check();
    await shot(page, "editor");
    await page.getByRole("button", { name: "Next" }).click();
    await expect(page).toHaveURL(/\/new\/events$/);
    await page.getByRole("button", { name: "All high" }).click();
    await page.getByRole("button", { name: "Next" }).click();
    await expect(page).toHaveURL(/\/new\/players$/);

    await page.getByLabel("Race for seat 1").selectOption({ label: "Hyper Expansion" });
    await page.getByLabel("Race for seat 2").selectOption({ label: "Jack of All Trades" });
    await page.getByLabel("Race for seat 3").selectOption({ label: "Inner Love" });
    await page.getByLabel("Race for seat 4").selectOption({ label: "War Monger" });
    await page.getByLabel("Persona for seat 2").selectOption("technologist");
    await page.getByLabel("Persona for seat 3").selectOption("expansionist");
    await page.getByLabel("Persona for seat 4").selectOption("militarist");
    await page.getByLabel("Team for seat 1").selectOption("A");
    await page.getByLabel("Team for seat 2").selectOption("A");
    await page.getByLabel("Alliance for seat 3").selectOption("1");
    await page.getByLabel("Alliance for seat 4").selectOption("1");
    await expect(page.getByRole("button", { name: "Next" })).toBeEnabled();
    await shot(page, "players");
    await page.getByRole("button", { name: "Next" }).click();
    await expect(page).toHaveURL(/\/new\/parameters$/);
    await expect(page.getByText("Team A: seats 1, 2")).toBeVisible();
    await expect(page.getByText("Alliance 1: seats 3, 4")).toBeVisible();
    await shot(page, "parameters");
    await page.getByRole("button", { name: "Create game" }).click();
    await expect(page).toHaveURL(/\/game\/.+/);
    const gameId = page.url().split("/game/")[1] ?? "";
    expect(gameId.length).toBeGreaterThan(0);
    await expect(page.getByRole("heading", { name: "Engine full" })).toBeVisible();
    await expect(page.getByText("Year 2400")).toBeVisible();

    const view = await (await request.get(`/api/games/${gameId}/view?draft=1`)).json() as {
      planets: { id: string; name: string; owned: boolean }[];
      fleets: { id: string; name: string; owned: boolean; orbiting: string | null }[];
    };
    const home = view.planets.find((planet) => planet.owned);
    const scout = view.fleets.find((fleet) => fleet.owned);
    const dest = view.planets.find((planet) => planet.id !== scout?.orbiting);
    expect(home && scout && dest).toBeTruthy();

    await page.getByRole("region", { name: "Planets" }).getByRole("button", { name: home!.name }).click();
    await expect(page.getByRole("region", { name: "Planet", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Change production" }).click();
    const production = page.getByRole("dialog", { name: "Production" });
    await production.getByRole("button", { name: "Mines", exact: true }).click();
    await expect(production.getByText("Mines × 1")).toBeVisible();
    await production.getByLabel("Leftover to research").check();
    await page.keyboard.press("Escape");
    await expect(production).toHaveCount(0);
    await shot(page, "map");

    await page.getByRole("region", { name: "Fleets" }).getByRole("button", { name: scout!.name }).click();
    const fleet = page.getByRole("region", { name: "Fleet", exact: true });
    await expect(fleet).toBeVisible();
    await fleet.getByLabel("Destination").selectOption(dest!.id);
    await fleet.getByRole("spinbutton", { name: "Warp" }).fill("6");
    await fleet.getByRole("button", { name: "Add destination" }).click();
    await expect(fleet.getByText(`Leg 1: ${dest!.name}`)).toBeVisible();

    await page.getByRole("button", { name: "Research" }).click();
    await expect(page.getByRole("region", { name: "Research" })).toBeVisible();
    await page.locator("#research-budget").fill("40");
    await expect(page.getByText("Research budget 40%")).toBeVisible();
    await shot(page, "research");

    await page.getByRole("button", { name: "Ship Designer" }).click();
    await expect(page.locator(".designer")).toBeVisible();
    await expect(page.getByLabel("Design name")).toHaveValue("Scout", { timeout: 15_000 });
    await page.locator(".designer-toolbar").getByRole("button", { name: "New design..." }).click();
    await page.getByLabel("Search hulls").fill("Scout");
    await page.getByRole("dialog", { name: "Available hull types" }).getByRole("button", { name: /^Scout/ }).click();
    await expect(page.getByLabel("Design name")).toBeEnabled();
    await page.getByLabel("Design name").fill("Acceptance scout");
    await dragPart(page, "cinder-drive", page.getByRole("gridcell", { name: /Engine slot/ }).first());
    await expect(page.getByRole("gridcell", { name: /Engine slot/ }).first()).toContainText("1 of 1");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.locator(".status-notice")).toHaveText("Saved Acceptance scout");
    await shot(page, "designer");
    await page.getByRole("button", { name: "More", exact: true }).click();
    await page.getByRole("menuitem", { name: "Close" }).click();
    await expect(page.getByRole("heading", { name: "Engine full" })).toBeVisible();

    await page.getByRole("button", { name: "Battle plans" }).click();
    await expect(page.getByRole("region", { name: "Battle plans" })).toBeVisible();
    await shot(page, "plans");
    await page.getByRole("button", { name: "Diplomacy" }).click();
    await expect(page.getByRole("region", { name: "Diplomacy" })).toBeVisible();
    await shot(page, "diplomacy");
    await page.getByRole("button", { name: "Map" }).click();

    let sawEvent = false;
    let sawBattle = false;
    for (let year = 2400; year < 2412; year += 1) {
      await page.getByRole("button", { name: "Submit turn" }).click();
      await expect(page.getByText(`Year ${year + 1}`)).toBeVisible({ timeout: 60_000 });
      const yearMessages = await (await request.get(`/api/games/${gameId}/messages`)).json() as unknown[];
      if (yearMessages.length > 0) sawEvent = true;
      const live = await (await request.get(`/api/games/${gameId}/view`)).json() as { battles: { id: string }[] };
      await page.getByRole("button", { name: "Reports" }).click();
      const reports = page.getByRole("region", { name: "Reports" });
      await expect(reports.getByRole("heading", { name: "Battles" })).toBeVisible();
      if (live.battles.length > 0) {
        sawBattle = true;
        await reports.getByRole("button", { name: live.battles[0]!.id }).click();
        await expect(page.locator(".battle-screen")).toBeVisible();
        await shot(page, "battle");
        await page.getByRole("button", { name: "Close battle" }).click();
      }
      await page.getByRole("button", { name: "Map" }).click();
      if (sawEvent && sawBattle) break;
    }
    expect(sawEvent).toBeTruthy();
    if (!sawBattle) {
      const played = await (await request.get(`/api/games/${gameId}/export`)).json() as {
        settings: { name: string };
        play: PlayExport;
      };
      const demo = await (await request.get("/api/battles/demo")).json() as { record: unknown };
      seedBattle(played.play, demo.record, home!.name);
      played.settings.name = "Engine full battle";
      const battleGame = await request.post("/api/games/import", { data: played });
      expect(battleGame.ok()).toBeTruthy();
      const battleId = (await battleGame.json() as { id: string }).id;
      await page.goto(`/game/${battleId}`);
      await expect(page.getByRole("heading", { name: "Engine full battle" })).toBeVisible();
      await page.getByRole("button", { name: "Reports" }).click();
      await page.getByRole("region", { name: "Reports" }).getByRole("button", { name: "battle-accept" }).click();
      await expect(page.locator(".battle-screen")).toBeVisible();
      await shot(page, "battle");
      await page.getByRole("button", { name: "Close battle" }).click();
      sawBattle = true;
      await request.delete(`/api/games/${battleId}?confirm=1`);
      await page.goto(`/game/${gameId}`);
      await expect(page.getByRole("heading", { name: "Engine full" })).toBeVisible();
    }
    expect(sawBattle).toBeTruthy();
    await page.getByRole("button", { name: "Map" }).click();
    const messages = page.getByRole("region", { name: "Messages" });
    await expect(messages).toBeVisible();
    await expect(messages.locator("li").first()).toBeVisible();
    await messages.scrollIntoViewIfNeeded();
    await shot(page, "messages");
    await page.getByRole("button", { name: "Reports" }).click();
    const reports = page.getByRole("region", { name: "Reports" });
    await expect(reports.getByRole("heading", { name: "Battles" })).toBeVisible();
    await reports.getByRole("heading", { name: "Battles" }).scrollIntoViewIfNeeded();
    await shot(page, "reports");
    await page.getByRole("button", { name: "Map" }).click();

    const status = await (await request.get(`/api/games/${gameId}/status`)).json() as { year: number };
    await page.getByLabel("History year").selectOption(String(status.year - 1));
    await expect(page.getByText(`Year ${status.year - 1} · history`)).toBeVisible();
    await shot(page, "history");
    await page.getByLabel("History year").selectOption(String(status.year));

    const exported = await (await request.get(`/api/games/${gameId}/export`)).json() as {
      settings: { name: string };
      play: PlayExport;
    };
    seedVictory(exported.play);
    exported.settings.name = "Engine full finish";
    const imported = await request.post("/api/games/import", { data: exported });
    expect(imported.ok()).toBeTruthy();
    const finished = await imported.json() as { id: string };

    await page.goto(`/game/${finished.id}`);
    await expect(page.getByRole("heading", { name: "Engine full finish" })).toBeVisible();
    await expect(page.getByText("Year 2450")).toBeVisible();
    await page.getByRole("button", { name: "Submit turn" }).click();
    await expect(page.getByText("Finished")).toBeVisible({ timeout: 60_000 });
    await expect(page.getByRole("status")).toContainText("won.");
    await shot(page, "victory");

    await page.getByRole("button", { name: "Menu" }).click();
    await page.getByRole("button", { name: "Back to launcher" }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByText(/Engine full finish · year 245/)).toBeVisible();
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page).toHaveURL(new RegExp(`/game/${finished.id}`));
    await expect(page.getByText("Finished")).toBeVisible();
    await expect(page.getByRole("status")).toContainText("won.");

    await request.delete(`/api/games/${gameId}?confirm=1`);
    await request.delete(`/api/games/${finished.id}?confirm=1`);
  });
});

function seedBattle(play: PlayExport, record: unknown, location: string): void {
  const latest = play.states[play.states.length - 1]!;
  const battle = {
    id: "battle-accept",
    year: latest.year,
    locationId: location,
    audiences: [1],
    record,
  };
  latest.state.battles = [...(latest.state.battles ?? []), battle];
  play.battles = [...(play.battles ?? []), { year: latest.year, battleId: battle.id, battle }];
  const view = play.views.find((row) => row.year === latest.year && row.seat === 1);
  if (view) view.view.battles = [...(view.view.battles ?? []), { id: battle.id, location }];
}

function seedVictory(play: PlayExport): void {
  const latest = play.states[play.states.length - 1]!;
  latest.year = 2450;
  latest.state.year = 2450;
  latest.state.status = "active";
  latest.state.winners = [];
  for (const player of latest.state.players) {
    if (player.num !== 1 && player.num !== 2) player.status = "dead";
  }
  play.year = 2450;
  play.status = "active";
  play.views = play.views.filter((view) => view.year !== 2450);
  play.orders = play.orders.filter((order) => order.year !== 2450);
}

async function dragPart(page: Page, partId: string, slot: Locator) {
  await page.keyboard.press("Escape");
  const part = page.locator(`button.part-row[data-part-id='${partId}']`);
  await expect(part).toBeVisible();
  await part.scrollIntoViewIfNeeded();
  await slot.scrollIntoViewIfNeeded();
  const from = await part.boundingBox();
  const to = await slot.boundingBox();
  if (!from || !to) throw new Error(`${partId} or slot missing`);
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 12 });
  await page.mouse.up();
}

async function shot(page: Page, name: string) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: `/opt/cursor/artifacts/engine-full-${name}-1440.png`, fullPage: true });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.screenshot({ path: `/opt/cursor/artifacts/engine-full-${name}-1280.png`, fullPage: true });
  await page.setViewportSize({ width: 1440, height: 900 });
}
