import { expect, type Page } from "@playwright/test";

export async function openDesigner(page: Page, which: "Ship Designer" | "Ship Editor" = "Ship Editor"): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/admin");
  await page.getByRole("button", { name: which, exact: true }).click();
  await expect(page.getByLabel("Design name")).toHaveValue("Scout", { timeout: 15_000 });
}
