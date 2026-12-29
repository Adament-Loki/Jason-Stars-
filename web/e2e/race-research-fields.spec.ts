import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";

async function openResearch(page: Page) {
  await page.goto("/admin");
  await page.getByRole("button", { name: "Custom race" }).click();
  await page.getByRole("button", { name: "5. Research" }).click();
  await expect(page.getByRole("heading", { name: "Research", level: 2 })).toBeVisible();
}

function fieldRow(page: Page, field: string) {
  return page.getByRole("row").filter({ has: page.getByRole("rowheader", { name: field, exact: true }) });
}

async function setLevel(page: Page, field: string, level: string) {
  const input = fieldRow(page, field).getByRole("textbox", { name: `${field} starting tech level` });
  await input.fill(level);
  await input.blur();
}

test("starting levels 0 to 6 are priced and saved on all eight fields", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openResearch(page);
  await expect(fieldRow(page, "Miniaturization").getByRole("textbox", { name: "Miniaturization starting tech level" })).toHaveValue("0");
  await expect(fieldRow(page, "Planetary/Orbital").getByRole("textbox", { name: "Planetary/Orbital starting tech level" })).toHaveValue("0");
  await expect(fieldRow(page, "Miniaturization").getByRole("button", { name: "Normal" })).toHaveAttribute("aria-pressed", "true");

  await page.getByRole("button", { name: "1. Identity and PRT" }).click();
  await page.getByRole("radio", { name: "Hyper Expansion (HE)" }).click();
  await page.getByRole("button", { name: "5. Research" }).click();
  await setLevel(page, "Energy", "6");
  await expect(page.locator(".race-points strong")).toHaveText("-350");

  await page.getByRole("button", { name: "1. Identity and PRT" }).click();
  await page.getByRole("radio", { name: "War Monger (WM)" }).click();
  await page.getByRole("button", { name: "5. Research" }).click();
  await setLevel(page, "Weapons", "0");
  await expect(page.locator(".race-points strong")).toHaveText("3450");

  await fieldRow(page, "Miniaturization").getByRole("button", { name: "Cheap" }).click();
  await expect(page.locator(".race-points strong")).toHaveText("3300");
  await setLevel(page, "Planetary/Orbital", "6");
  await expect(page.locator(".race-points strong")).toHaveText("150");
  await page.screenshot({ path: "/opt/cursor/artifacts/race-research-fields-1280.png" });

  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.screenshot({ path: "/opt/cursor/artifacts/race-research-fields-1920.png" });

  await page.getByRole("button", { name: "6. Review and Handicap" }).click();
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Finish" }).click();
  const download = await downloadPromise;
  const savedPath = await download.path();
  if (!savedPath) throw new Error("Missing downloaded race file");
  const saved = JSON.parse(await readFile(savedPath, "utf8")) as {
    meta: { handicapPoints: number; locked: boolean };
    race: {
      rates: number[];
      tech: number[];
      rates8: Record<string, number>;
      tech8: Record<string, number>;
    };
  };
  expect(saved.meta.locked).toBe(false);
  expect(saved.meta.handicapPoints).toBe(150);
  expect(saved.race.tech).toEqual([4, 0, 1, 1, 1, 1]);
  expect(saved.race.rates).toEqual([1, 1, 1, 1, 1, 1]);
  expect(saved.race.tech8.Weapons).toBe(0);
  expect(saved.race.tech8.Miniaturization).toBe(0);
  expect(saved.race.tech8["Planetary/Orbital"]).toBe(6);
  expect(saved.race.rates8.Miniaturization).toBe(0);
  expect(saved.race.rates8["Planetary/Orbital"]).toBe(1);
  expect(saved.race.rates8.Energy).toBe(1);
});
