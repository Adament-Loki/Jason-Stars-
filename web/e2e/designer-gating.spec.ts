import { expect, test } from "@playwright/test";

test("the empire designer never offers packs or the hull builder", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/admin");
  await page.getByRole("button", { name: "Ship Designer", exact: true }).click();
  await expect(page.getByLabel("Design name")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Hull Builder" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Save pack to file..." })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Load pack from file..." })).toHaveCount(0);
});
