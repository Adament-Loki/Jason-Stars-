import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";

async function openWizard(page: Page) {
  await page.goto("/admin");
  await page.getByRole("button", { name: "Custom race" }).click();
  await expect(page.getByRole("heading", { name: "Identity and PRT", level: 2 })).toBeVisible();
}

test("leftover advantage points are shown and saved without the 50 point cap", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openWizard(page);
  await expect(page.locator(".wizard-handicap")).toHaveText("Handicap 300");

  await page.getByRole("radio", { name: "War Monger (WM)" }).click();
  await page.getByRole("button", { name: "5. Research" }).click();
  const weapons = page.getByRole("row").filter({ has: page.getByRole("rowheader", { name: "Weapons", exact: true }) });
  const level = weapons.getByRole("textbox", { name: "Weapons starting tech level" });
  await level.fill("0");
  await level.blur();
  await expect(page.locator(".race-points strong")).toHaveText("3450");
  await expect(page.locator(".wizard-handicap")).toHaveText("Handicap 3450");

  await page.getByRole("button", { name: "6. Review and Handicap" }).click();
  await expect(
    page.getByText("Handicap points: 3450 (bragging rights: leftover advantage points carried with this race)"),
  ).toBeVisible();
  await expect(page.getByText("50 points on SurfaceMinerals: 500 kT surface minerals")).toBeVisible();
  await page.screenshot({ path: "/opt/cursor/artifacts/race-handicap-1280.png" });
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.screenshot({ path: "/opt/cursor/artifacts/race-handicap-1920.png" });
  await page.setViewportSize({ width: 1280, height: 800 });

  await page.getByRole("button", { name: "1. Identity and PRT" }).click();
  await page.getByRole("textbox", { name: "Password", exact: true }).fill("correct horse");
  await page.getByRole("textbox", { name: "Confirm password", exact: true }).fill("correct horse");
  await page.getByRole("button", { name: "Set password" }).click();

  await page.getByRole("button", { name: "6. Review and Handicap" }).click();
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Finish" }).click();
  const download = await downloadPromise;
  const savedPath = await download.path();
  if (!savedPath) throw new Error("Missing downloaded race file");
  const savedText = await readFile(savedPath, "utf8");
  const saved = JSON.parse(savedText) as {
    schema: string;
    meta: { handicapPoints: number; locked: boolean; formatVersion: number; sigil: number };
    payload: string;
    race?: unknown;
  };
  expect(saved.schema).toBe("raceFile");
  expect(saved.meta.formatVersion).toBe(2);
  expect(saved.meta.locked).toBe(true);
  expect(saved.meta.handicapPoints).toBe(3450);
  expect(saved.meta.sigil).toBe(0);
  expect(saved.race).toBeUndefined();
  expect(savedText).not.toContain("correct horse");
  expect(savedText).not.toContain("handicap_use");

  await openWizard(page);
  await page.getByRole("button", { name: "Load last saved" }).click();
  const locked = page.getByRole("dialog", { name: "Unlock race file" });
  await expect(locked.getByText("3450", { exact: true })).toBeVisible();
  await locked.getByRole("textbox", { name: "Password", exact: true }).fill("correct horse");
  await locked.getByRole("button", { name: "Unlock" }).click();
  await expect(locked).toHaveCount(0, { timeout: 60_000 });
  await expect(page.locator(".wizard-handicap")).toHaveText("Handicap 3450");
});
