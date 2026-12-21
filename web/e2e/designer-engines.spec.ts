import { expect, test } from "@playwright/test";
import { openDesigner } from "./designer-helpers";

test("ships show engine advice and starbases do not", async ({ page }) => {
  await openDesigner(page);
  const engines = page.getByRole("region", { name: "Engines" });
  await expect(engines).toContainText("Battle speed");
  await expect(engines).toContainText("Travel only");
  await expect(engines).toContainText("mq");
  await page.getByRole("button", { name: "Starbases" }).click();
  await expect(page.getByLabel("Design name")).toHaveValue("Starbase", { timeout: 15_000 });
  await expect(page.getByRole("region", { name: "Engines" })).toHaveCount(0);
  await page.screenshot({ path: "/opt/cursor/artifacts/designer-engines-1440.png", fullPage: true });
});
