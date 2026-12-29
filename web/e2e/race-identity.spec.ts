import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";

const PLAIN = {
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

const LONG = {
  ...PLAIN,
  name: "N".repeat(33),
  plural: "P".repeat(33),
  icon: 0,
};

async function openIdentity(page: Page) {
  await page.goto("/admin");
  await page.getByRole("button", { name: "Custom race" }).click();
  await expect(page.getByRole("heading", { name: "Identity and PRT", level: 2 })).toBeVisible();
}

test("portrait and sigil are separate and the portrait grid stays closed", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openIdentity(page);
  await expect(page.locator(".wizard-kicker")).toContainText("Custom Race Wizard");
  await expect(page.locator(".wizard-race-name")).toHaveText("New race");
  await expect(page.getByRole("radiogroup", { name: "Portrait" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Select race portrait" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Choose sigil" })).toBeVisible();
  await expect(page.getByText("Portrait 1", { exact: true })).toBeVisible();
  await expect(page.getByText("Sigil: matches portrait", { exact: true })).toBeVisible();
  await expect(page.locator(".identity-portrait")).toHaveAttribute("width", "96");
  await expect(page.locator(".identity-sigil")).toHaveAttribute("width", "64");
  await expect(page.getByText("Locked race files are encrypted. Without the password they cannot be opened or edited. A forgotten password cannot be recovered.")).toBeVisible();
  await page.screenshot({ path: "/opt/cursor/artifacts/race-identity-1280.png" });

  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.screenshot({ path: "/opt/cursor/artifacts/race-identity-1920.png" });
  await page.setViewportSize({ width: 1280, height: 800 });

  await page.getByRole("textbox", { name: "Name", exact: true }).fill("A".repeat(40));
  await page.getByRole("textbox", { name: "Plural name", exact: true }).fill("B".repeat(40));
  await expect(page.getByRole("textbox", { name: "Name", exact: true })).toHaveValue("A".repeat(32));
  await expect(page.getByRole("textbox", { name: "Plural name", exact: true })).toHaveValue("B".repeat(32));
  await expect(page.locator(".wizard-race-name")).toHaveText("A".repeat(32));

  await page.getByRole("button", { name: "Select race portrait" }).click();
  const portraits = page.getByRole("dialog", { name: "Select race portrait" });
  await expect(portraits.getByRole("radio", { name: "Portrait 1", exact: true })).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await expect(portraits).toHaveCount(0);
  await expect(page.getByRole("radiogroup", { name: "Portrait" })).toHaveCount(0);
  await expect(page.getByText("Portrait 3", { exact: true })).toBeVisible();
  await expect(page.getByText("Sigil: matches portrait", { exact: true })).toBeVisible();
  await expect(page.locator(".identity-sigil")).toHaveAttribute("src", /race-03\.png/);

  await page.getByRole("button", { name: "Select race portrait" }).click();
  await expect(page.getByRole("dialog", { name: "Select race portrait" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Select race portrait" })).toHaveCount(0);
  await expect(page.getByText("Portrait 3", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Identity and PRT", level: 2 })).toBeVisible();

  await page.getByRole("button", { name: "Choose sigil" }).click();
  const sigils = page.getByRole("dialog", { name: "Choose sigil" });
  await expect(sigils.getByRole("radio", { name: "Match portrait (default)" })).toBeVisible();
  await sigils.getByRole("radio", { name: "Sigil 7" }).click();
  await expect(page.getByText("Sigil 7", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Reset to portrait" })).toBeVisible();
  await expect(page.locator(".identity-sigil")).toHaveAttribute("src", /race-07\.png/);

  await page.getByRole("button", { name: "Select race portrait" }).click();
  await page.getByRole("dialog", { name: "Select race portrait" }).getByRole("radio", { name: "Portrait 4", exact: true }).click();
  await expect(page.getByText("Portrait 4", { exact: true })).toBeVisible();
  await expect(page.getByText("Sigil 7", { exact: true })).toBeVisible();
  await expect(page.locator(".identity-portrait")).toHaveAttribute("src", /race-04\.png/);
  await expect(page.locator(".identity-sigil")).toHaveAttribute("src", /race-07\.png/);

  await page.getByRole("button", { name: "Choose sigil" }).click();
  await page.getByRole("dialog", { name: "Choose sigil" }).getByRole("radio", { name: "Match portrait (default)" }).click();
  await expect(page.getByText("Sigil: matches portrait", { exact: true })).toBeVisible();
  await expect(page.locator(".identity-sigil")).toHaveAttribute("src", /race-04\.png/);
  await expect(page.getByRole("button", { name: "Reset to portrait" })).toHaveCount(0);

  await page.getByRole("button", { name: "Choose sigil" }).click();
  await page.getByRole("dialog", { name: "Choose sigil" }).getByRole("radio", { name: "Sigil 7" }).click();
  await page.getByRole("radio", { name: "Hyper Expansion (HE)" }).click();
  await expect(page.getByRole("heading", { name: "Hyper Expansion" })).toBeVisible();
  await expect(page.getByText("Portrait 4", { exact: true })).toBeVisible();
  await expect(page.getByText("Sigil 7", { exact: true })).toBeVisible();

  await page.getByLabel("Open race file").setInputFiles({
    name: "long.race.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(LONG)),
  });
  await expect(page.getByRole("textbox", { name: "Name", exact: true })).toHaveValue("N".repeat(33));
  await expect(page.getByRole("textbox", { name: "Plural name", exact: true })).toHaveValue("P".repeat(33));
  await expect(page.getByRole("alert").filter({ hasText: "name longer than 32" })).toBeVisible();
  await expect(page.getByRole("alert").filter({ hasText: "plural longer than 32" })).toBeVisible();
  await page.getByRole("button", { name: "6. Review and Handicap" }).click();
  await expect(page.getByRole("button", { name: "Finish" })).toBeDisabled();
});

test("password, locked files, and old race files", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  await openIdentity(page);
  await page.getByRole("textbox", { name: "Name", exact: true }).fill("Cipher race");
  await page.getByRole("button", { name: "Select race portrait" }).click();
  await page.getByRole("dialog", { name: "Select race portrait" }).getByRole("radio", { name: "Portrait 3", exact: true }).click();

  await page.getByRole("button", { name: "Set password" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Enter a password." })).toBeVisible();
  await page.getByRole("textbox", { name: "Password", exact: true }).fill("alpha");
  await page.getByRole("textbox", { name: "Confirm password", exact: true }).fill("beta");
  await page.getByRole("button", { name: "Set password" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Passwords do not match." })).toBeVisible();
  await page.getByRole("textbox", { name: "Password", exact: true }).fill("temporary");
  await page.getByRole("textbox", { name: "Confirm password", exact: true }).fill("temporary");
  await page.getByRole("button", { name: "Set password" }).click();
  await expect(page.getByRole("button", { name: "Change" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Remove" })).toBeVisible();

  await page.getByRole("button", { name: "Change" }).click();
  await page.getByRole("textbox", { name: "Password", exact: true }).fill("correct horse");
  await page.getByRole("textbox", { name: "Confirm password", exact: true }).fill("correct horse");
  await page.getByRole("button", { name: "Change" }).click();
  await page.getByRole("button", { name: "Remove" }).click();
  await expect(page.getByRole("button", { name: "Set password" })).toBeVisible();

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
    meta: { name: string; portrait: number; sigil: number; locked: boolean; kdf: { iterations: number } };
    payload: string;
    icon?: unknown;
  };
  expect(saved.schema).toBe("raceFile");
  expect(saved.meta.name).toBe("Cipher race");
  expect(saved.meta.locked).toBe(true);
  expect(saved.meta.portrait).toBe(2);
  expect(saved.meta.sigil).toBe(2);
  expect(saved.meta.kdf.iterations).toBe(600000);
  expect(saved.icon).toBeUndefined();
  expect(savedText).not.toContain("correct horse");
  expect(savedText).not.toContain("AdvancedMinefields");
  const stored = await page.evaluate(() => localStorage.getItem("jason-stars.race"));
  expect(stored).toContain('"schema": "raceFile"');
  expect(stored).not.toContain("AdvancedMinefields");
  await expect(page.getByRole("heading", { name: "Identity and PRT" })).toHaveCount(0);

  await openIdentity(page);
  await page.getByRole("button", { name: "Load last saved" }).click();
  const locked = page.getByRole("dialog", { name: "Unlock race file" });
  await expect(locked.getByText("Cipher race")).toBeVisible();
  await expect(locked.getByText("Portrait", { exact: true })).toBeVisible();
  for (let attempt = 0; attempt < 5; attempt += 1) {
    await expect(locked.getByRole("button", { name: "Unlock" })).toBeEnabled({ timeout: 60_000 });
    await locked.getByRole("textbox", { name: "Password", exact: true }).fill("nope");
    await locked.getByRole("button", { name: "Unlock" }).click();
  }
  await expect(locked).toHaveCount(0, { timeout: 60_000 });
  await expect(page.getByRole("alert").filter({ hasText: "Wrong password, or the file was changed" })).toBeVisible();
  await expect(page.locator(".wizard-race-name")).toHaveText("New race");

  await page.getByRole("button", { name: "Load last saved" }).click();
  const again = page.getByRole("dialog", { name: "Unlock race file" });
  await again.getByRole("textbox", { name: "Password", exact: true }).fill("correct horse");
  await again.getByRole("button", { name: "Unlock" }).click();
  await expect(again).toHaveCount(0, { timeout: 60_000 });
  await expect(page.getByRole("textbox", { name: "Name", exact: true })).toHaveValue("Cipher race");
  await expect(page.getByText("Portrait 3", { exact: true })).toBeVisible();
  await expect(page.getByText("Sigil: matches portrait", { exact: true })).toBeVisible();

  const tampered = JSON.parse(savedText) as { meta: { name: string } };
  tampered.meta.name = "Tampered";
  await page.getByLabel("Open race file").setInputFiles({
    name: "tampered.race.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(tampered)),
  });
  const damaged = page.getByRole("dialog", { name: "Unlock race file" });
  await expect(damaged.getByText("Tampered")).toBeVisible();
  await damaged.getByRole("textbox", { name: "Password", exact: true }).fill("correct horse");
  await damaged.getByRole("button", { name: "Unlock" }).click();
  await expect(damaged.getByRole("alert")).toHaveText("This race file is damaged or was changed", { timeout: 60_000 });
  await damaged.getByRole("button", { name: "Cancel" }).click();

  await page.getByRole("button", { name: "Remove" }).click();
  await page.getByLabel("Open race file").setInputFiles({
    name: "loaded.race.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(PLAIN)),
  });
  await expect(page.getByRole("textbox", { name: "Name", exact: true })).toHaveValue("Loaded folk");
  await expect(page.getByText("Portrait 5", { exact: true })).toBeVisible();
  await expect(page.getByText("Sigil: matches portrait", { exact: true })).toBeVisible();
  await expect(page.locator(".identity-sigil")).toHaveAttribute("src", /race-05\.png/);

  await page.getByRole("button", { name: "6. Review and Handicap" }).click();
  const plainDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Finish" }).click();
  const plainFile = await plainDownload;
  const plainPath = await plainFile.path();
  if (!plainPath) throw new Error("Missing downloaded race file");
  const plain = JSON.parse(await readFile(plainPath, "utf8")) as {
    schema: string;
    meta: { locked: boolean; handicapPoints: number };
    race: { icon: number; portrait: number; sigil: number | null; handicap_use: string };
  };
  expect(plain.schema).toBe("raceFile");
  expect(plain.meta.locked).toBe(false);
  expect(plain.meta.handicapPoints).toBe(300);
  expect(plain.race.icon).toBe(4);
  expect(plain.race.portrait).toBe(4);
  expect(plain.race.sigil).toBeNull();
  expect(plain.race.handicap_use).toBe("SurfaceMinerals");
});
