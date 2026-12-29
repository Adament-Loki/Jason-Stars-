import { expect, test } from "@playwright/test";

test("game editor keeps the draft and has no map", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/new/editor");
  await expect(page.getByRole("heading", { name: "Game Editor" })).toBeVisible();
  await expect(page.locator("canvas")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Next" })).toBeEnabled();
  await expect(page.getByLabel("Game name")).not.toHaveValue("");
  await expect(page.getByLabel("Seed")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Random" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Copy" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Random events" })).toHaveCount(0);
  await expect(page.getByRole("radio", { name: "Small · 1,000 ly · up to 10" })).toBeVisible();

  await page.getByLabel("Game name").fill("");
  await expect(page.getByRole("button", { name: "Next" })).toBeDisabled();
  await page.getByLabel("Game name").fill("Rim war");
  await page.getByRole("radio", { name: "Medium · 1,500 ly · up to 16" }).check();
  await expect(page.getByText("Medium, 1,500 ly, about 338–675 star clusters, up to 16 players")).toBeVisible();
  await page.getByLabel("Number of players").fill("6");
  await page.getByRole("radio", { name: "Packed" }).check();
  await page.screenshot({ path: "/opt/cursor/artifacts/launcher-editor-1440.png", fullPage: true });

  await page.getByRole("button", { name: "Next" }).click();
  await expect(page).toHaveURL(/\/new\/events$/);
  await expect(page.getByRole("heading", { name: "Random events" })).toBeVisible();
  await page.getByRole("button", { name: "All high" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page).toHaveURL(/\/new\/players$/);
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page).toHaveURL(/\/new\/events$/);
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page.getByLabel("Game name")).toHaveValue("Rim war");
  await expect(page.getByRole("radio", { name: "Medium · 1,500 ly · up to 16" })).toBeChecked();
  await expect(page.getByLabel("Number of players")).toHaveValue("6");
  await expect(page.getByLabel("Seed")).toHaveCount(0);

  await page.reload();
  await expect(page.getByLabel("Game name")).toHaveValue("Rim war");
  await expect(page.getByLabel("Seed")).toHaveCount(0);
  await expect(page.locator("canvas")).toHaveCount(0);

  await page.setViewportSize({ width: 1024, height: 768 });
  await page.screenshot({ path: "/opt/cursor/artifacts/launcher-editor-1024.png", fullPage: true });

  await page.goto("/admin");
  await page.getByRole("button", { name: "Random events" }).click();
  await expect(page.getByRole("dialog", { name: "Random events" })).toBeVisible();
  await page.getByRole("dialog", { name: "Random events" }).getByRole("button", { name: "Close" }).click();
});
