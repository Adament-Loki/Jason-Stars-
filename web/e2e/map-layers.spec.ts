import { expect, test } from "@playwright/test";

const sizes = {
  schema: "universeCatalog",
  schemaVersion: 1,
  sizes: [{ name: "small", x: 1000, y: 1000, wrapX: true, wrapY: true, maxPlayers: 10 }],
};

const universe = {
  schemaVersion: 1,
  seed: 7,
  size: { name: "small", x: 1000, y: 1000, wrapX: true, wrapY: true, maxPlayers: 10 },
  planets: [{ id: "p1", name: "Home", x: 500, y: 500, homeworld: true }],
  hazards: [
    { id: "hazard-1", kind: "asteroidField", x: 400, y: 700, radius: 70, createdYear: 2400, activeFromYear: 2400, expiresYear: null },
    { id: "hazard-2", kind: "ionicNebula", x: 700, y: 300, radius: 50, createdYear: 2400, activeFromYear: 2400, expiresYear: 2430 },
    { id: "hazard-3", kind: "methaneCloud", x: 300, y: 800, radius: 45, createdYear: 2400, activeFromYear: 2400, expiresYear: 2420 },
  ],
  wormholePairs: [
    { id: "wormhole-1", a: { x: 20, y: 400 }, b: { x: 980, y: 400 }, stability: "stable", yearsAtPosition: 0 },
  ],
};

test("map layers draw hazards and remember a hidden layer", async ({ page }) => {
  await page.route("**/api/sizes", (route) => route.fulfill({ json: sizes }));
  await page.route("**/api/universe", (route) =>
    route.fulfill({ json: { schema: "universeSnapshot", schemaVersion: 1, universe } }),
  );
  await page.route("**/api/battle/meta", (route) => route.fulfill({ status: 404, body: "" }));
  await page.route("**/api/sandbox/sets", (route) => route.fulfill({ status: 404, body: "" }));

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/admin");
  await expect(page.getByText("1 asteroid fields")).toBeVisible();
  const layers = page.getByRole("group", { name: "Map layers" });
  await expect(layers.getByRole("checkbox", { name: "Asteroid fields" })).toBeChecked();
  await expect.poll(async () => page.evaluate(() => {
    const canvas = document.querySelector("canvas");
    if (!(canvas instanceof HTMLCanvasElement)) return 0;
    const context = canvas.getContext("2d");
    if (!context) return 0;
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    let light = 0;
    for (let index = 0; index < data.length; index += 16) {
      const red = data[index] ?? 0;
      const green = data[index + 1] ?? 0;
      const blue = data[index + 2] ?? 0;
      if (red > 180 && green > 160 && blue > 130) light += 1;
    }
    return light;
  })).toBeGreaterThan(8);
  await page.screenshot({ path: "/opt/cursor/artifacts/map-layers-1280.png" });
  await layers.getByRole("checkbox", { name: "Asteroid fields" }).uncheck();
  await expect.poll(() => page.evaluate(() => localStorage.getItem("js.map.layers.v1"))).toContain('"asteroidField":false');
  await page.screenshot({ path: "/opt/cursor/artifacts/map-layers-1280.png" });
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.screenshot({ path: "/opt/cursor/artifacts/map-layers-1920.png" });
});
