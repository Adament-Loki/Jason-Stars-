import { expect, test } from "@playwright/test";

test("a generic sigil can be chosen and is still shown after reload", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/admin");
  await page.getByRole("button", { name: "Custom race" }).click();
  await expect(page.getByRole("heading", { name: "Identity and PRT", level: 2 })).toBeVisible();

  await page.getByRole("button", { name: "Select race portrait" }).click();
  const portraits = page.getByRole("dialog", { name: "Select race portrait" });
  await expect(portraits.locator("img[src*='generic-']")).toHaveCount(0);
  await portraits.getByRole("button", { name: "Cancel" }).click();
  await expect(portraits).toHaveCount(0);

  await page.getByRole("button", { name: "Choose sigil" }).click();
  const dialog = page.getByRole("dialog", { name: "Choose sigil" });
  const generic = dialog.getByRole("heading", { name: "Generic sigils" });
  await generic.scrollIntoViewIfNeeded();
  await expect(dialog.getByRole("radio", { name: "Sigil 26", exact: true })).toBeVisible();
  await expect(dialog.getByRole("radio", { name: "Sigil 45", exact: true })).toBeVisible();
  await page.screenshot({ path: "/opt/cursor/artifacts/generic-sigils-picker-1280.png" });

  await page.setViewportSize({ width: 1920, height: 1080 });
  await generic.scrollIntoViewIfNeeded();
  await page.screenshot({ path: "/opt/cursor/artifacts/generic-sigils-picker-1920.png" });
  await page.setViewportSize({ width: 1280, height: 800 });

  await dialog.getByRole("radio", { name: "Sigil 26", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText("Portrait 1", { exact: true })).toBeVisible();
  await expect(page.getByText("Sigil 26", { exact: true })).toBeVisible();
  const shown = page.locator(".identity-sigil");
  await expect(shown).toHaveAttribute("src", /\/sigils\/128\/generic-01\.png/);
  await expect.poll(() => shown.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  expect((await page.request.get("/images/races/sigils/generic-01.png")).status()).toBe(200);
  expect((await page.request.get("/images/races/sigils/128/generic-20.png")).status()).toBe(200);
  expect((await page.request.get("/images/races/sigils/generic-21.png")).status()).toBe(404);
  expect((await page.request.get("/images/races/portraits/generic-01.png")).status()).toBe(404);

  await page.getByRole("button", { name: "6. Review and Handicap" }).click();
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Finish" }).click();
  await downloadPromise;
  await expect(page.getByRole("heading", { name: "Identity and PRT" })).toHaveCount(0);

  await page.reload();
  await page.getByRole("button", { name: "Custom race" }).click();
  await page.getByRole("button", { name: "Load last saved" }).click();
  await expect(page.locator(".identity-sigil")).toHaveAttribute("src", /\/sigils\/128\/generic-01\.png/);
  await expect(page.getByText("Sigil 26", { exact: true })).toBeVisible();
  await expect(page.getByText("Portrait 1", { exact: true })).toBeVisible();
});
