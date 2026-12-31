import { expect, type Page } from "@playwright/test";

type MapViewAttrs = { scale: string | null; offsetX: string | null; offsetY: string | null };

export async function mapViewAttrs(page: Page): Promise<MapViewAttrs> {
  const canvas = page.locator("canvas");
  return {
    scale: await canvas.getAttribute("data-view-scale"),
    offsetX: await canvas.getAttribute("data-view-offset-x"),
    offsetY: await canvas.getAttribute("data-view-offset-y"),
  };
}

export async function canvasBox(page: Page): Promise<{ width: number; height: number } | null> {
  const box = await page.locator("canvas").boundingBox();
  return box ? { width: box.width, height: box.height } : null;
}

/** Wait until the canvas has a real size and finite view attributes after load or resize. */
export async function waitForMapSettled(page: Page): Promise<void> {
  const canvas = page.locator("canvas");
  await expect(canvas).toBeVisible();
  await expect.poll(async () => canvas.evaluate((node) => {
    const scale = Number(node.getAttribute("data-view-scale"));
    const offsetX = Number(node.getAttribute("data-view-offset-x"));
    const offsetY = Number(node.getAttribute("data-view-offset-y"));
    return node.clientWidth > 2
      && node.clientHeight > 2
      && Number.isFinite(scale)
      && scale > 0
      && Number.isFinite(offsetX)
      && Number.isFinite(offsetY);
  })).toBeTruthy();
}

/** After a viewport change, wait until the canvas box and view attributes catch up. */
export async function waitForCanvasResize(
  page: Page,
  previous: { width: number; height: number } | null,
  previousView?: MapViewAttrs,
): Promise<void> {
  const canvas = page.locator("canvas");
  await expect.poll(async () => {
    const box = await canvas.boundingBox();
    if (!box || box.width < 2 || box.height < 2) return false;
    if (!previous) return true;
    return Math.abs(box.width - previous.width) > 1 || Math.abs(box.height - previous.height) > 1;
  }).toBeTruthy();
  if (previousView) {
    await expect.poll(async () => {
      const next = await mapViewAttrs(page);
      return next.scale !== previousView.scale || next.offsetX !== previousView.offsetX || next.offsetY !== previousView.offsetY;
    }).toBeTruthy();
  }
  await waitForMapSettled(page);
}

/** Click Zoom out and wait until the drawn scale actually drops, or stop at the fit scale. */
export async function zoomOutAndWait(page: Page): Promise<boolean> {
  const canvas = page.locator("canvas");
  const before = Number(await canvas.getAttribute("data-view-scale"));
  await page.getByRole("button", { name: "Zoom out" }).click();
  try {
    await expect.poll(async () => Number(await canvas.getAttribute("data-view-scale"))).toBeLessThan(before - 1e-6);
    return true;
  } catch {
    return false;
  }
}

/** Fit the whole board and wait until the drawn scale matches that fit. */
export async function fitMapAndWait(page: Page): Promise<void> {
  const canvas = page.locator("canvas");
  await page.getByRole("button", { name: "Fit" }).click();
  await expect.poll(async () => canvas.evaluate((node) => {
    const label = node.getAttribute("aria-label") ?? "";
    const match = label.match(/(\d+) by (\d+) light years/);
    const sizeX = match ? Number(match[1]) : 0;
    const sizeY = match ? Number(match[2]) : 0;
    if (sizeX <= 0 || sizeY <= 0 || node.clientWidth < 2 || node.clientHeight < 2) return false;
    const fitScale = Math.min((node.clientWidth - 72) / sizeX, (node.clientHeight - 72) / sizeY);
    const scale = Number(node.getAttribute("data-view-scale"));
    return Number.isFinite(scale) && Math.abs(scale - fitScale) < 1e-6;
  })).toBeTruthy();
}
