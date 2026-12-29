import { expect, test } from "@playwright/test";

test("ship designer is the empire host and ship editor is standalone", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/admin");
  await page.getByRole("button", { name: "Ship Designer", exact: true }).click();
  await expect(page.getByLabel("Design name")).toHaveValue("Scout", { timeout: 15_000 });
  await expect(page.locator(".designer")).toHaveAttribute("data-host", "empire");
  const empireCap = await page.locator(".designer").getAttribute("data-ship-cap");
  expect(Number(empireCap)).toBeGreaterThan(0);
  expect(Number(empireCap)).toBeLessThan(100);
  await page.getByRole("button", { name: "More", exact: true }).click();
  await expect(page.getByRole("menuitem", { name: "Hull Builder" })).toHaveCount(0);
  await expect(page.getByText("Preview as")).toHaveCount(0);
  await page.getByRole("menuitem", { name: "Close" }).click();
  await page.getByRole("button", { name: "Ship Editor", exact: true }).click();
  await expect(page.locator(".designer")).toHaveAttribute("data-host", "standalone");
  await expect(page.locator(".designer")).toHaveAttribute("data-ship-cap", "100");
  await page.getByRole("button", { name: "More", exact: true }).click();
  await expect(page.getByRole("menuitem", { name: "Hull Builder" })).toBeVisible();
  await expect(page.getByText("Preview as")).toBeVisible();
  await page.screenshot({ path: "/opt/cursor/artifacts/designer-hosts-1440.png", fullPage: true });
});
