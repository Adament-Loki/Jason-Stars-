import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

const ARTIFACTS = "/opt/cursor/artifacts";
mkdirSync(ARTIFACTS, { recursive: true });

test("baseline screenshots of both designer hosts and the Hull Builder at 1280x720", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/admin");

  await page.getByRole("button", { name: "Ship Designer", exact: true }).click();
  await expect(page.getByLabel("Design name")).toHaveValue("Scout", { timeout: 15_000 });
  await expect(page.locator(".designer")).toHaveAttribute("data-host", "empire");
  await expect(page.locator(".part-row").first()).toBeVisible();
  const designer = await recordLayout(page, "Ship Designer");
  await page.screenshot({ path: `${ARTIFACTS}/sdux-baseline-designer-1280.png` });

  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("menuitem", { name: "Close" }).click();
  await page.getByRole("button", { name: "Ship Editor", exact: true }).click();
  await expect(page.locator(".designer")).toHaveAttribute("data-host", "standalone");
  await expect(page.getByLabel("Design name")).toHaveValue("Scout", { timeout: 15_000 });
  await expect(page.locator(".part-row").first()).toBeVisible();
  const editor = await recordLayout(page, "Ship Editor");
  await page.screenshot({ path: `${ARTIFACTS}/sdux-baseline-editor-1280.png` });

  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("menuitem", { name: "Hull Builder" }).click();
  await expect(page.getByRole("region", { name: "Hull Builder" })).toBeVisible();
  const builder = await page.evaluate(() => ({
    scrollHeight: document.documentElement.scrollHeight,
    clientHeight: document.documentElement.clientHeight,
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  console.log(`Hull Builder baseline ${JSON.stringify(builder)}`);
  await page.screenshot({ path: `${ARTIFACTS}/sdux-baseline-builder-1280.png` });

  test.info().annotations.push(
    { type: "baseline", description: `Ship Designer ${JSON.stringify(designer)}` },
    { type: "baseline", description: `Ship Editor ${JSON.stringify(editor)}` },
    { type: "baseline", description: `Hull Builder ${JSON.stringify(builder)}` },
  );
});

async function recordLayout(page: Page, label: string): Promise<{
  scrollHeight: number;
  clientHeight: number;
  scrollWidth: number;
  clientWidth: number;
  visiblePartRows: number;
}> {
  const layout = await page.evaluate(() => {
    const list = document.querySelector(".part-list");
    const bounds = list?.getBoundingClientRect();
    const rows = [...document.querySelectorAll(".part-row")];
    const visiblePartRows = bounds
      ? rows.filter((row) => {
          const box = row.getBoundingClientRect();
          return box.bottom > bounds.top && box.top < bounds.bottom && box.height > 0;
        }).length
      : 0;
    return {
      scrollHeight: document.documentElement.scrollHeight,
      clientHeight: document.documentElement.clientHeight,
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
      visiblePartRows,
    };
  });
  console.log(`${label} baseline ${JSON.stringify(layout)}`);
  return layout;
}
