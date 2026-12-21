import { expect, test } from "@playwright/test";

const sizes = {
  schema: "universeCatalog",
  schemaVersion: 1,
  sizes: [{ name: "small", x: 1000, y: 1000, wrapX: true, wrapY: true, maxPlayers: 10 }],
};

test("random event rates round-trip into the generate request", async ({ page }) => {
  let posted: { events?: { rates?: Record<string, string> } } | null = null;
  await page.route("**/api/sizes", (route) => route.fulfill({ json: sizes }));
  await page.route("**/api/universe", async (route) => {
    if (route.request().method() === "GET") {
      await route.fulfill({ json: { schema: "universeSnapshot", schemaVersion: 1, universe: null } });
      return;
    }
    posted = route.request().postDataJSON() as { events?: { rates?: Record<string, string> } };
    await route.fulfill({
      status: 400,
      json: { schema: "error", schemaVersion: 1, code: "invalidMessage", reason: "bodyInvalid" },
    });
  });
  await page.route("**/api/battle/meta", (route) => route.fulfill({ status: 404, body: "" }));
  await page.route("**/api/sandbox/sets", (route) => route.fulfill({ status: 404, body: "" }));

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/admin");
  await page.getByRole("button", { name: "Random events" }).click();
  const dialog = page.getByRole("dialog", { name: "Random events" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "All high" }).click();
  const asteroids = dialog.getByRole("group", { name: "Asteroid fields" });
  await asteroids.getByRole("radio", { name: "High" }).focus();
  await page.keyboard.press("ArrowLeft");
  await expect(asteroids.getByRole("radio", { name: "Medium" })).toBeChecked();
  await asteroids.getByText("Off", { exact: true }).click();
  await expect(asteroids.getByRole("radio", { name: "Off" })).toBeChecked();
  await page.screenshot({ path: "/opt/cursor/artifacts/events-panel-1280.png" });
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.screenshot({ path: "/opt/cursor/artifacts/events-panel-1920.png" });
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();

  await page.getByLabel("Seed").fill("1");
  await page.getByRole("button", { name: "Generate" }).click();
  await expect.poll(() => posted).not.toBeNull();
  const rates = posted?.events?.rates ?? {};
  expect(rates.asteroidField).toBe("off");
  expect(rates.ionicNebula).toBe("high");
  expect(rates.mysteryTrader).toBe("high");
  expect(rates.planetaryChange).toBe("high");
});
