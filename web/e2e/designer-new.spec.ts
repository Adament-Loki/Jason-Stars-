import { expect, test } from "@playwright/test";
import { openDesigner } from "./designer-helpers";

test("new design asks for a hull and a free name", async ({ page }) => {
  await openDesigner(page);
  const button = page.locator(".designer-toolbar").getByRole("button", { name: "New design..." });
  await expect(button).toHaveAttribute("title", "Start a design from a hull");
  await button.click();
  await page.getByLabel("Search hulls").fill("Scout");
  await page.getByRole("dialog", { name: "Available hull types" }).getByRole("button", { name: /^Scout/ }).click();
  await expect(page.getByLabel("Design name")).toHaveValue("Scout 2");
  await page.screenshot({ path: "/opt/cursor/artifacts/designer-new-1440.png", fullPage: true });
});
