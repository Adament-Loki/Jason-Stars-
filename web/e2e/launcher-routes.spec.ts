import { expect, test } from "@playwright/test";

test("launcher and admin routes reload, go back, and keep the tech editor query", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Jason Stars" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Admin tools" })).toBeVisible();
  await page.screenshot({ path: "/opt/cursor/artifacts/launcher-routes-home-1440.png", fullPage: true });

  await page.getByRole("link", { name: "Admin tools" }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole("heading", { name: "Universe", exact: true })).toBeVisible();
  await expect(page.getByText("Admin", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Universe", exact: true })).toBeVisible();
  await page.screenshot({ path: "/opt/cursor/artifacts/launcher-routes-admin-1440.png", fullPage: true });

  await page.getByRole("link", { name: "Back to launcher" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { name: "Jason Stars" })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole("heading", { name: "Universe", exact: true })).toBeVisible();

  await page.goto("/?tech-editor=1&part=scout");
  await expect(page).toHaveURL(/\/admin\?tech-editor=1&part=scout$/);
  await expect(page.getByLabel("Tech editor").or(page.getByText("Loading the tech editor."))).toBeVisible();

  await page.goto("/new/editor");
  await page.reload();
  await expect(page.getByRole("heading", { name: "Game Editor" })).toBeVisible();

  await page.goto("/game/demo");
  await page.reload();
  await expect(page.getByRole("heading", { name: "Game not found" })).toBeVisible();

  await page.goto("/missing");
  await expect(page.getByRole("heading", { name: "Not found" })).toBeVisible();
  await page.getByRole("link", { name: "Back to the launcher" }).click();
  await expect(page.getByRole("heading", { name: "Jason Stars" })).toBeVisible();

  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto("/");
  await page.screenshot({ path: "/opt/cursor/artifacts/launcher-routes-home-1024.png", fullPage: true });
  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: "Universe", exact: true })).toBeVisible();
  await page.screenshot({ path: "/opt/cursor/artifacts/launcher-routes-admin-1024.png", fullPage: true });
});
