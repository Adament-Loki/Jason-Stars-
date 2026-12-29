import { expect, test } from "@playwright/test";

test("the homeworld graph shows population and does not change race points", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/admin");
  await page.getByRole("button", { name: "Custom race" }).click();
  await page.getByRole("button", { name: "3. Habitability and growth" }).click();
  const graph = page.getByRole("heading", { name: "Homeworld population" });
  await expect(graph).toBeVisible();
  await page.locator(".pop-graph").evaluate((node) => node.scrollIntoView({ block: "start" }));
  await expect(page.getByText("For situational awareness only. This graph does not change race points.")).toBeVisible();
  await expect(page.getByText("Jack of All Trades: Maximum population × 6/5.")).toBeVisible();
  await expect(page.locator("[data-pop='0']")).toHaveText("45,000");
  await expect(page.locator("[data-max='0']")).toHaveText("1,200,000");
  await expect(page.locator("[data-pop='50']")).toHaveText("1,198,524");
  await expect(page.locator("[data-readout='ninety']")).toHaveText("year 30");
  await expect(page.locator(".race-points strong")).toHaveText("300");
  await page.screenshot({ path: "/opt/cursor/artifacts/race-hab-graph-1280.png" });

  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.locator(".pop-graph").evaluate((node) => node.scrollIntoView({ block: "start" }));
  await page.screenshot({ path: "/opt/cursor/artifacts/race-hab-graph-1920.png" });
  await page.setViewportSize({ width: 1280, height: 800 });

  await page.getByRole("spinbutton", { name: "Preview habitability" }).fill("-10");
  await expect(page.getByText("Showing -10% habitability.")).toBeVisible();
  await expect(page.locator("[data-max='0']")).toHaveText("0");
  await expect(page.locator("[data-pop='50']")).not.toHaveText("1,198,524");
  await expect(page.locator(".race-points strong")).toHaveText("300");

  await page.getByRole("radio", { name: "Homeworld (100%)" }).check();
  await expect(page.locator("[data-max='0']")).toHaveText("1,200,000");
  await expect(page.locator(".race-points strong")).toHaveText("300");

  await page.getByRole("radio", { name: "Edge of your grav range" }).check();
  await expect(page.locator("[data-max='0']")).toHaveText("0");
  await expect(page.locator("[data-pop='50']")).toHaveText("45,000");
  await expect(page.locator(".race-points strong")).toHaveText("300");
  await page.getByRole("radio", { name: "Homeworld (100%)" }).check();

  const growth = page.locator(".wizard-field", { hasText: "Maximum colonist growth rate per year" }).locator("input");
  await growth.fill("1");
  await growth.blur();
  await expect(page.locator("[data-readout='ninety']")).toHaveText("not within 50 years");
  await growth.fill("15");
  await growth.blur();
  await expect(page.locator("[data-pop='50']")).toHaveText("1,198,524");

  await page.getByRole("button", { name: "2. Lesser traits" }).click();
  await page.getByRole("checkbox", { name: "Only Basic Remote Mining" }).check();
  await page.getByRole("button", { name: "3. Habitability and growth" }).click();
  await expect(page.getByText("Only Basic Remote Mining: Maximum population × 11/10.")).toBeVisible();
  await expect(page.locator("[data-max='0']")).toHaveText("1,320,000");
  await expect(page.locator(".race-points strong")).toHaveText("300");

  await page.getByRole("button", { name: "1. Identity and PRT" }).click();
  await page.getByRole("radio", { name: "Hyper Expansion (HE)" }).check();
  await page.getByRole("button", { name: "3. Habitability and growth" }).click();
  await expect(page.getByText("Hyper Expansion: Growth × 2 and maximum population × 3/5.")).toBeVisible();
  await expect(page.locator("[data-max='0']")).toHaveText("600,000");
  await expect(page.getByText("Jack of All Trades: Maximum population × 6/5.")).toHaveCount(0);
});
