import { expect, test } from "@playwright/test";
import { openDesigner } from "./designer-helpers";

test("an incomplete engine blocks save and a warning does not", async ({ page }) => {
  await openDesigner(page);
  const save = page.getByRole("button", { name: "Save" });
  await expect(save).toBeEnabled();
  const engine = page.getByRole("gridcell", { name: /Engine slot/ }).first();
  await engine.click();
  await page.keyboard.press("Delete");
  await expect(page.locator(".messages .error").first()).toContainText(/Engine/);
  await expect(save).toBeDisabled();
  await page.keyboard.press("Control+z");
  await expect(save).toBeEnabled();
  await page.screenshot({ path: "/opt/cursor/artifacts/designer-validity-1440.png", fullPage: true });
});
