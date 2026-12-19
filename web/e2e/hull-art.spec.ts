import { writeFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { openDesigner } from "./designer-helpers";

test("hull art is cropped after an attestation", async ({ page }) => {
  writeFileSync("/tmp/hull-art.png", Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64"));
  await openDesigner(page);
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("menuitem", { name: "Hull Builder" }).click();
  await page.getByRole("button", { name: "Pack actions" }).click();
  await page.getByLabel("Pack name").fill("Art pack");
  await page.getByRole("menuitem", { name: "Create pack" }).click();
  await expect(page.getByLabel("Hull pack").locator("option", { hasText: "Art pack" })).toHaveCount(1);
  await page.getByLabel("Hull pack").selectOption({ label: "Art pack" });
  await page.getByLabel("Hull art").setInputFiles("/tmp/hull-art.png");
  await expect(page.getByText("Attest the art and choose a pack before uploading.")).toBeVisible();
  await page.getByRole("checkbox", { name: /attest/i }).check();
  await page.getByLabel("Hull art").setInputFiles([]);
  await page.getByLabel("Hull art").setInputFiles("/tmp/hull-art.png");
  await page.getByRole("tab", { name: "Advanced (JSON)" }).click();
  await expect(page.getByLabel("Hull JSON")).toContainText("images/hull-packs/", { timeout: 15_000 });
  await page.screenshot({ path: "/opt/cursor/artifacts/hull-art-1440.png", fullPage: true });
});
