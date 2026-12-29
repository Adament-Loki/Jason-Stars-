import { expect, test } from "@playwright/test";
import { openDesigner } from "./designer-helpers";

test("engine advice shows battle speed and travel-only movement", async ({ page }) => {
  await openDesigner(page);
  const engines = page.getByRole("region", { name: "Engines" });
  await expect(engines.getByText("Battle speed")).toBeVisible();
  await expect(engines.getByText("Travel only")).toBeVisible();
  await expect(engines).toContainText(/\d+ mq/);
  await expect(engines).not.toContainText("undefined");
  await page.screenshot({ path: "/opt/cursor/artifacts/engine-designer-advice-1440.png", fullPage: true });
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(engines.getByText("Travel only")).toBeVisible();
  await page.screenshot({ path: "/opt/cursor/artifacts/engine-designer-advice-1280.png", fullPage: true });
});
