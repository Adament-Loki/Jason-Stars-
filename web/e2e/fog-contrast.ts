import { expect, type Page } from "@playwright/test";

type Point = { x: number; y: number };
type Sensor = { x: number; y: number; range: number; penRange: number };

export async function fogContrast(
  page: Page,
  home: Point,
  sensors: Sensor[],
): Promise<{ scanned: number; fogged: number }> {
  return page.evaluate(({ home, sensors }) => {
    const canvas = document.querySelector("canvas");
    if (!(canvas instanceof HTMLCanvasElement)) return { scanned: 0, fogged: 0 };
    const context = canvas.getContext("2d");
    if (!context) return { scanned: 0, fogged: 0 };
    const scale = Number(canvas.dataset.viewScale);
    const offsetX = Number(canvas.dataset.viewOffsetX);
    const offsetY = Number(canvas.dataset.viewOffsetY);
    const label = canvas.getAttribute("aria-label") ?? "";
    const match = label.match(/by (\d+) light years/);
    const size = match ? Number(match[1]) : 0;
    const dpr = window.devicePixelRatio || 1;

    const wrapDelta = (delta: number) => {
      if (size <= 0) return delta;
      const wrapped = ((delta % size) + size) % size;
      return wrapped > size / 2 ? wrapped - size : wrapped;
    };
    const wrapDistance = (ax: number, ay: number, bx: number, by: number) =>
      Math.hypot(wrapDelta(ax - bx), wrapDelta(ay - by));
    const reachOf = (sensor: Sensor) => Math.max(sensor.range, sensor.penRange);
    const covered = (x: number, y: number) =>
      sensors.some((sensor) => wrapDistance(x, y, sensor.x, sensor.y) <= reachOf(sensor));
    const farFromSensors = (x: number, y: number) =>
      sensors.every((sensor) => wrapDistance(x, y, sensor.x, sensor.y) > reachOf(sensor) + 24);
    const onBoard = (x: number, y: number) => x >= 0 && y >= 0 && x <= size && y <= size;

    const sampleLy = (x: number, y: number) => {
      if (!onBoard(x, y) || scale <= 0) return null;
      const sx = Math.round((offsetX + x * scale) * dpr);
      const sy = Math.round((offsetY + (size - y) * scale) * dpr);
      if (sx < 0 || sy < 0 || sx >= canvas.width || sy >= canvas.height) return null;
      const pixel = context.getImageData(sx, sy, 1, 1).data;
      return (pixel[0] ?? 0) + (pixel[1] ?? 0) + (pixel[2] ?? 0);
    };

    const scannedOffsets = [8, -8, 12, -12, 16, -16, 4, -4];
    let scanned: number | null = null;
    for (const delta of scannedOffsets) {
      for (const point of [{ x: home.x + delta, y: home.y }, { x: home.x, y: home.y + delta }]) {
        if (!covered(point.x, point.y)) continue;
        const value = sampleLy(point.x, point.y);
        if (value == null) continue;
        scanned = value;
        break;
      }
      if (scanned != null) break;
    }
    if (scanned == null) scanned = sampleLy(home.x, home.y) ?? 0;

    let fogged: number | null = null;
    for (let sy = 4; sy < canvas.height && fogged == null; sy += 8) {
      for (let sx = 4; sx < canvas.width; sx += 8) {
        const x = (sx / dpr - offsetX) / scale;
        const y = size - (sy / dpr - offsetY) / scale;
        if (!onBoard(x, y) || !farFromSensors(x, y)) continue;
        const pixel = context.getImageData(sx, sy, 1, 1).data;
        fogged = (pixel[0] ?? 0) + (pixel[1] ?? 0) + (pixel[2] ?? 0);
        break;
      }
    }

    return { scanned, fogged: fogged ?? scanned };
  }, { home, sensors });
}

export function wrapDistance(ax: number, ay: number, bx: number, by: number, size = 1000): number {
  const wrapDelta = (delta: number) => {
    const wrapped = ((delta % size) + size) % size;
    return wrapped > size / 2 ? wrapped - size : wrapped;
  };
  return Math.hypot(wrapDelta(ax - bx), wrapDelta(ay - by));
}

export async function fogContrastInView(
  page: Page,
  home: Point,
  sensors: Sensor[],
): Promise<{ scanned: number; fogged: number }> {
  const canvas = page.locator("canvas");
  let sample = await fogContrast(page, home, sensors);
  let zoomOuts = 0;
  for (let step = 0; step < 12 && sample.scanned <= sample.fogged; step += 1) {
    const before = Number(await canvas.getAttribute("data-view-scale"));
    await page.getByRole("button", { name: "Zoom out" }).click();
    try {
      await expect.poll(async () => Number(await canvas.getAttribute("data-view-scale"))).toBeLessThan(before - 1e-6);
      zoomOuts += 1;
    } catch {
      break;
    }
    sample = await fogContrast(page, home, sensors);
  }
  for (let step = 0; step < zoomOuts; step += 1) {
    const before = Number(await canvas.getAttribute("data-view-scale"));
    await page.getByRole("button", { name: "Zoom in" }).click();
    await expect.poll(async () => Number(await canvas.getAttribute("data-view-scale"))).toBeGreaterThan(before + 1e-6);
  }
  return sample;
}
