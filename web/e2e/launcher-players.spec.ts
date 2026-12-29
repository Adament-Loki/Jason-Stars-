import { expect, test, type Page } from "@playwright/test";
import { withGamesLock } from "./games-lock";

const PLAIN = {
  name: "File folk",
  plural: "File folks",
  icon: 4,
  prt: "JoAT",
  lrts: ["AdvancedMinefields"],
  lo: [40, 40, 40],
  hi: [160, 160, 160],
  imm: [false, false, false],
  growth: 15,
  col: 10,
  fout: 10,
  fcost: 10,
  fop: 10,
  ge: false,
  mout: 10,
  mcost: 5,
  mop: 10,
  ar_res: 10,
  tech: [3, 3, 5, 5, 3, 3],
  rates: [1, 1, 1, 1, 1, 1],
  exp_tech3: false,
  handicap_use: "SurfaceMinerals",
};

async function openPlayers(page: Page) {
  await page.goto("/new/editor");
  await page.getByLabel("Number of players").fill("4");
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page).toHaveURL(/\/new\/events$/);
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page).toHaveURL(/\/new\/players$/);
  await expect(page.getByRole("heading", { name: "Players" })).toBeVisible();
}

async function chooseBuiltin(page: Page, seat: number, name: string) {
  await page.getByLabel(`Race for seat ${seat}`).selectOption({ label: name });
}

test("players seats, races, teams, and locked files", async ({ page, request }) => {
  test.setTimeout(180_000);
  await withGamesLock(async () => {
  const existing = await request.get("/api/races");
  for (const race of await existing.json() as { id: string }[]) await request.delete(`/api/races/${race.id}`);

  await page.setViewportSize({ width: 1440, height: 900 });
  await openPlayers(page);
  await expect(page.getByText("1 human, 3 AI")).toBeVisible();
  await expect(page.getByLabel("Player for seat 1")).toHaveValue("human");
  await expect(page.getByLabel("Race for seat 1")).not.toHaveValue("");
  await expect(page.getByRole("button", { name: "Next" })).toBeEnabled();

  await page.goto("/races");
  await page.getByRole("button", { name: "New race" }).click();
  await page.getByRole("textbox", { name: "Name", exact: true }).fill("Library folk");
  await page.getByRole("button", { name: "6. Review and Handicap" }).click();
  const libraryDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Finish" }).click();
  await libraryDownload;
  await expect(page.getByText("Library folk")).toBeVisible();

  await openPlayers(page);
  await page.getByLabel("Race for seat 1").selectOption({ label: "Library folk" });
  await expect(page.locator(".seat-row").nth(0).locator(".seat-race-summary")).toContainText("Library folk");

  await page.getByLabel("Load race file for seat 2").setInputFiles({
    name: "file.race.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(PLAIN)),
  });
  await expect(page.locator(".seat-row").nth(1).locator(".seat-race-summary")).toContainText("File folk");
  await expect(page.locator(".seat-row").nth(1).locator(".seat-file-name")).toHaveText("file.race.json");
  await expect(page.locator(".seat-row").nth(1).getByRole("button", { name: "Choose file" })).toHaveCount(0);
  await page.getByLabel("Load race file for seat 2").setInputFiles({
    name: "file-again.race.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ ...PLAIN, name: "File folk two", plural: "File folk twos" })),
  });
  await expect(page.locator(".seat-row").nth(1).locator(".seat-race-summary")).toContainText("File folk two");
  await expect(page.locator(".seat-row").nth(1).locator(".seat-file-name")).toHaveText("file-again.race.json");

  await page.locator(".seat-row").nth(2).getByRole("button", { name: "New race..." }).click();
  await page.getByRole("textbox", { name: "Name", exact: true }).fill("Wizard folk");
  await page.getByRole("button", { name: "6. Review and Handicap" }).click();
  const wizardDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Finish" }).click();
  await wizardDownload;
  await expect(page.locator(".seat-row").nth(2).locator(".seat-race-summary")).toContainText("Wizard folk");

  await chooseBuiltin(page, 4, "Hyper Expansion");
  await expect(page.locator(".seat-row").nth(3).locator(".seat-race-summary")).toContainText("Hyper Expansion");

  await page.getByLabel("Persona for seat 2").selectOption("technologist");
  await page.getByLabel("Persona for seat 3").selectOption("expansionist");
  await page.getByLabel("Persona for seat 4").selectOption("militarist");
  await expect(page.getByLabel("Persona for seat 2")).toHaveValue("technologist");

  await page.getByLabel("Player for seat 1").selectOption("ai");
  await expect(page.getByLabel("Player for seat 1")).toHaveValue("human");
  await page.getByLabel("Player for seat 3").selectOption("human");
  await expect(page.getByLabel("Player for seat 3")).toHaveValue("human");
  await expect(page.getByLabel("Player for seat 1")).toHaveValue("ai");
  await expect(page.getByText("1 human, 3 AI")).toBeVisible();

  await page.getByLabel("Team for seat 1").selectOption("A");
  await page.getByLabel("Team for seat 2").selectOption("A");
  await page.getByLabel("Alliance for seat 3").selectOption("1");
  await page.getByLabel("Alliance for seat 4").selectOption("1");
  await expect(page.getByText("Friends 2")).toBeVisible();

  await page.getByLabel("Alliance for seat 1").selectOption("1");
  await page.getByLabel("Alliance for seat 2").selectOption("2");
  await expect(page.locator(".banner").filter({ hasText: "Team A cannot name two different alliance groups." })).toBeVisible();
  await expect(page.getByRole("button", { name: "Next" })).toBeDisabled();
  await page.getByLabel("Alliance for seat 2").selectOption("1");
  await expect(page.getByRole("button", { name: "Next" })).toBeEnabled();

  await page.locator(".seat-row").nth(0).getByRole("button", { name: "Down" }).click();
  await expect(page.locator(".seat-row").nth(1).locator(".seat-race-summary")).toContainText("Library folk");

  await page.screenshot({ path: "/opt/cursor/artifacts/launcher-players-1440.png", fullPage: true });
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page).toHaveURL(/\/new\/parameters$/);
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page.locator(".seat-race-summary").filter({ hasText: "Library folk" })).toBeVisible();
  await expect(page.locator(".seat-race-summary").filter({ hasText: "Wizard folk" })).toBeVisible();
  await expect(page.getByLabel("Persona for seat 1")).toHaveValue("technologist");
  await expect(page.getByLabel("Persona for seat 4")).toHaveValue("militarist");

  await page.locator(".seat-row").nth(3).getByRole("button", { name: "New race..." }).click();
  await page.getByRole("textbox", { name: "Name", exact: true }).fill("Locked folk");
  await page.getByRole("textbox", { name: "Password", exact: true }).fill("correct horse");
  await page.getByRole("textbox", { name: "Confirm password", exact: true }).fill("correct horse");
  await page.getByRole("button", { name: "Set password" }).click();
  await expect(page.getByRole("button", { name: "Change" })).toBeVisible();
  await page.getByRole("button", { name: "6. Review and Handicap" }).click();
  const lockedDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Finish" }).click();
  await lockedDownload;
  await expect(page.getByRole("button", { name: "Unlock" })).toBeVisible();
  await expect(page.locator(".seat-row").nth(3).locator(".seat-race-summary")).not.toContainText("Locked folk");
  await page.locator("form.race-unlock").getByRole("button", { name: "Cancel" }).click();
  await page.getByLabel("Race for seat 4").selectOption({ label: "Locked folk (locked)" });
  await expect(page.getByRole("button", { name: "Unlock" })).toBeVisible();
  await expect(page.locator(".seat-row").nth(3).locator(".seat-race-summary")).not.toContainText("Locked folk");
  await page.getByLabel("Password").fill("correct horse");
  await page.getByRole("button", { name: "Unlock" }).click();
  await expect(page.locator(".seat-row").nth(3).locator(".seat-race-summary")).toContainText("Locked folk");
  await expect(page.getByRole("button", { name: "Next" })).toBeEnabled();

  await page.setViewportSize({ width: 1024, height: 768 });
  await page.screenshot({ path: "/opt/cursor/artifacts/launcher-players-1024.png", fullPage: true });
  });
});
