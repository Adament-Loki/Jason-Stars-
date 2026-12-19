import { writeFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { openDesigner } from "./designer-helpers";

test("hull art is cropped after an attestation", async ({ page }) => {
  writeFileSync("/tmp/hull-art.png", Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64"));
  await openDesigner(page);
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("menuitem", { name: "Hull Builder" }).click();
  await page.getByLabel("Pack name").fill("Art pack");
  await page.getByRole("button", { name: "Create pack" }).click();
  await page.getByRole("button", { name: "Art pack" }).click();
  await page.getByLabel("Hull art").setInputFiles("/tmp/hull-art.png");
  await expect(page.getByText("Attest the art and choose a pack before uploading.")).toBeVisible();
  await page.getByRole("checkbox", { name: /attest/i }).check();
  await page.getByLabel("Hull art").setInputFiles([]);
  await page.getByLabel("Hull art").setInputFiles("/tmp/hull-art.png");
  await expect(page.getByLabel("Hull JSON")).toContainText("images/hull-packs/", { timeout: 15_000 });
  await page.screenshot({ path: "/opt/cursor/artifacts/hull-art-1440.png", fullPage: true });
});
