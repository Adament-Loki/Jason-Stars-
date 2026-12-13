import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";

const LOADED = {
  name: "Loaded folk",
  plural: "Loaded folks",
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
  note: "unknown field",
};

async function openIdentity(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Custom race" }).click();
  await expect(page.getByRole("heading", { name: "Identity and PRT", level: 2 })).toBeVisible();
}

test("identity page limits names and opens race files", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openIdentity(page);
  await expect(page.locator(".wizard-race-name")).toHaveText("New race");
  await expect(page.getByRole("textbox", { name: "Name", exact: true })).toHaveValue("New race");
  await page.screenshot({ path: "/opt/cursor/artifacts/race-identity-after-1280.png" });

  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.screenshot({ path: "/opt/cursor/artifacts/race-identity-after-1920.png" });
  await page.setViewportSize({ width: 1280, height: 800 });

  await page.getByRole("textbox", { name: "Name", exact: true }).fill("A".repeat(40));
  await page.getByRole("textbox", { name: "Plural name", exact: true }).fill("B".repeat(40));
  await expect(page.getByRole("textbox", { name: "Name", exact: true })).toHaveValue("A".repeat(32));
  await expect(page.getByRole("textbox", { name: "Plural name", exact: true })).toHaveValue("B".repeat(32));
  await expect(page.locator(".wizard-race-name")).toHaveText("A".repeat(32));

  await page.getByRole("radio", { name: "Portrait 3" }).click();
  await expect(page.getByRole("radio", { name: "Portrait 3" })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByRole("radio", { name: "Sigil 3" })).toHaveAttribute("aria-checked", "true");
  await page.getByRole("radio", { name: "Sigil 7" }).click();
  await expect(page.getByRole("radio", { name: "Portrait 7" })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByRole("radio", { name: "Sigil 7" })).toHaveAttribute("aria-checked", "true");

  await page.getByRole("textbox", { name: "Name", exact: true }).fill("Cipher race");
  await page.getByLabel("Race file password").fill("correct horse");
  await page.getByRole("button", { name: "6. Review and Handicap" }).click();
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Finish" }).click();
  const download = await downloadPromise;
  const savedPath = await download.path();
  if (!savedPath) throw new Error("Missing downloaded race file");
  const saved = await readFile(savedPath, "utf8");
  expect(saved).toContain('"encrypted": true');
  expect(saved).not.toContain("Cipher race");
  await expect(page.getByRole("heading", { name: "Identity and PRT" })).toHaveCount(0);

  await openIdentity(page);
  await page.getByLabel("Race file password").fill("nope");
  await page.getByLabel("Open a race file").setInputFiles(savedPath);
  await expect(page.getByRole("alert").filter({ hasText: "Wrong password or damaged race file." })).toBeVisible();
  await expect(page.locator(".wizard-race-name")).toHaveText("New race");

  await page.getByLabel("Race file password").fill("correct horse");
  await page.getByLabel("Open a race file").setInputFiles(savedPath);
  await expect(page.getByRole("textbox", { name: "Name", exact: true })).toHaveValue("Cipher race");
  await expect(page.locator(".wizard-race-name")).toHaveText("Cipher race");

  await page.getByLabel("Open a race file").setInputFiles({
    name: "loaded.race.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(LOADED)),
  });
  await expect(page.getByRole("textbox", { name: "Name", exact: true })).toHaveValue("Loaded folk");
  await expect(page.getByRole("textbox", { name: "Plural name", exact: true })).toHaveValue("Loaded folks");
  await expect(page.locator(".wizard-race-name")).toHaveText("Loaded folk");
  await expect(page.getByRole("radio", { name: "Portrait 5" })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByRole("radio", { name: "Sigil 5" })).toHaveAttribute("aria-checked", "true");
});
