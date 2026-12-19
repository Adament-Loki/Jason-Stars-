import { expect, test } from "@playwright/test";
import { openDesigner } from "./designer-helpers";

test("requirements chips write into the hull JSON", async ({ page }) => {
  await openDesigner(page);
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("menuitem", { name: "Hull Builder" }).click();
  await page.getByRole("tab", { name: "Requirements" }).click();
  await expect(page.getByRole("group", { name: "Requirements" })).toBeVisible();
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("checkbox", { name: "Preview as" }).check();
  await expect(page.getByRole("group", { name: "Requirements" })).toBeVisible();
  await page.getByRole("button", { name: "HE", exact: true }).click();
  await page.getByRole("button", { name: "IFE", exact: true }).click();
  await page.getByRole("tab", { name: "Advanced (JSON)" }).click();
  await expect(page.getByLabel("Requirements JSON")).toContainText("HE");
  await expect(page.getByLabel("Requirements JSON")).toContainText("IFE");
  await page.getByRole("tab", { name: "Hull" }).click();
  await page.getByLabel("Class name").fill("Ab");
  await expect(page.getByText("Class name must be 3 to 32 characters.")).toBeVisible();
  await page.getByRole("tab", { name: "Advanced (JSON)" }).click();
  const json = page.getByLabel("Hull JSON");
  const current = await json.inputValue();
  await json.fill(current.replace('"origin": "custom"', '"origin": "invented"'));
  await expect(json).toContainText('"origin": "custom"');
  await page.screenshot({ path: "/opt/cursor/artifacts/hull-requirements-1440.png", fullPage: true });
});
