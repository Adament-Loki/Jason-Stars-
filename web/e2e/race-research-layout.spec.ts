import { expect, test, type Page } from "@playwright/test";

const FIELDS = ["Energy", "Weapons", "Propulsion", "Construction", "Electronics", "Biotechnology"] as const;

/** One Cheap field costs tri(1) = 150. One level above baseline costs TECH_BASE = 50. */
const CHEAP_PLUS_ONE_LEVEL = 200;

async function openResearch(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Custom race" }).click();
  await page.getByRole("button", { name: "5. Research" }).click();
  await expect(page.getByRole("heading", { name: "Research", level: 2 })).toBeVisible();
}

function fieldRow(page: Page, field: string) {
  return page.getByRole("row").filter({ has: page.getByRole("rowheader", { name: field, exact: true }) });
}

test("research page is one compact column and keeps the same costs", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openResearch(page);

  await expect(page.getByText("Cheap −50% cost, Expensive +75% cost. Start level stays within 3 of the baseline.")).toBeVisible();
  await expect(
    page.getByText("Miniaturization and Planetary/Orbital start at 0 with the Normal cost factor. They are not priced on this step."),
  ).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Field" })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Research cost" })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Start level" })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Allowed" })).toBeVisible();
  await expect(page.getByRole("rowheader")).toHaveCount(6);

  await expect(fieldRow(page, "Weapons").locator(".wizard-research-range")).toHaveText("0–6");
  await expect(fieldRow(page, "Propulsion").locator(".wizard-research-range")).toHaveText("2–6");

  const heights = await page.locator(".wizard-research-row").evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height));
  expect(heights).toHaveLength(6);
  for (const height of heights) {
    expect(height).toBeGreaterThanOrEqual(36);
    expect(height).toBeLessThanOrEqual(40);
  }
  await expectNoScroll(page, "vertical");
  await page.screenshot({ path: "/opt/cursor/artifacts/race-research-after-1280.png" });

  await page.setViewportSize({ width: 1920, height: 1080 });
  await expectNoScroll(page, "vertical");
  await page.screenshot({ path: "/opt/cursor/artifacts/race-research-after-1920.png" });

  await page.setViewportSize({ width: 720, height: 800 });
  await expectNoScroll(page, "horizontal");
  await page.screenshot({ path: "/opt/cursor/artifacts/race-research-after-720.png" });

  await page.setViewportSize({ width: 1280, height: 800 });
  const energyCheap = page.getByRole("radiogroup", { name: "Energy research rate" }).getByRole("button", { name: "Cheap" });
  await energyCheap.focus();
  for (const field of FIELDS) {
    await expect(page.locator(":focus")).toHaveText("Cheap");
    await page.keyboard.press("Tab");
    await expect(page.locator(":focus")).toHaveText("Normal");
    await page.keyboard.press("Tab");
    await expect(page.locator(":focus")).toHaveText("Expensive");
    await page.keyboard.press("Tab");
    await expect(page.locator(":focus")).toHaveAccessibleName(`Decrease ${field} starting tech level`);
    await page.keyboard.press("Tab");
    await expect(page.locator(":focus")).toHaveAccessibleName(`${field} starting tech level`);
    await page.keyboard.press("Tab");
    await expect(page.locator(":focus")).toHaveAccessibleName(`Increase ${field} starting tech level`);
    if (field !== "Biotechnology") await page.keyboard.press("Tab");
  }

  const points = page.locator(".race-points strong");
  await expect(points).toHaveText(/^-?\d+$/);
  const before = Number(await points.textContent());
  const weapons = fieldRow(page, "Weapons");
  await weapons.getByRole("button", { name: "Cheap" }).click();
  await weapons.getByRole("button", { name: "Increase Weapons starting tech level" }).click();
  await expect(weapons.getByRole("button", { name: "Cheap" })).toHaveAttribute("aria-pressed", "true");
  await expect(weapons.getByRole("textbox", { name: "Weapons starting tech level" })).toHaveValue("4");
  await expect(points).toHaveText(String(before - CHEAP_PLUS_ONE_LEVEL));
});

async function expectNoScroll(page: Page, axis: "vertical" | "horizontal") {
  const overflow = await page.evaluate(() => {
    const wizard = document.querySelector(".wizard-page");
    const dialog = document.querySelector("dialog.race-wizard");
    const doc = document.documentElement;
    return {
      wizardY: wizard ? wizard.scrollHeight - wizard.clientHeight : 999,
      wizardX: wizard ? wizard.scrollWidth - wizard.clientWidth : 999,
      dialogX: dialog ? dialog.scrollWidth - dialog.clientWidth : 999,
      docX: doc.scrollWidth - doc.clientWidth,
    };
  });
  if (axis === "vertical") expect(overflow.wizardY).toBeLessThanOrEqual(1);
  if (axis === "horizontal") {
    expect(overflow.wizardX).toBeLessThanOrEqual(1);
    expect(overflow.dialogX).toBeLessThanOrEqual(1);
    expect(overflow.docX).toBeLessThanOrEqual(1);
  }
}
