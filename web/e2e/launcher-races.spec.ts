import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { withGamesLock } from "./games-lock";

const PLAIN = {
  name: "Imported folk",
  plural: "Imported folks",
  icon: 4,
  prt: "JoAT",
  lrts: ["AdvancedMinefields"],
  lo: [40, 40, 40],
  hi: [160, 160, 160],
  imm: [false, false, false],
  growth: 15,
  col: 10,
  fout: 10,
  fcost: 10,
  fop: 10,
  ge: false,
  mout: 10,
  mcost: 5,
  mop: 10,
  ar_res: 10,
  tech: [3, 3, 5, 5, 3, 3],
  rates: [1, 1, 1, 1, 1, 1],
  exp_tech3: false,
  handicap_use: "SurfaceMinerals",
};

async function clearLibrary(request: { get: (url: string) => Promise<{ json: () => Promise<unknown> }>; delete: (url: string) => Promise<unknown> }) {
  const existing = await request.get("/api/races");
  const races = await existing.json() as { id: string }[];
  for (const race of races) await request.delete(`/api/races/${race.id}`);
}

async function finishWizard(page: Page) {
  await page.getByRole("button", { name: "6. Review and Handicap" }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Finish" }).click();
  return download;
}

test("race library new, import, locked edit, and delete", async ({ page, request }) => {
  test.setTimeout(180_000);
  await withGamesLock(async () => {
  await clearLibrary(request);
  await page.addInitScript(() => {
    localStorage.removeItem("jason-stars.race");
    localStorage.setItem("jason-stars.race.imported", "1");
  });

  const puts: unknown[] = [];
  page.on("request", (req) => {
    if (req.method() === "PUT" && req.url().includes("/api/races")) {
      puts.push(req.postDataJSON());
    }
  });

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/races");
  await expect(page.getByRole("heading", { name: "Race library" })).toBeVisible();
  await expect(page.getByText("No races in the library.")).toBeVisible();

  await page.getByRole("button", { name: "New race" }).click();
  await page.getByRole("textbox", { name: "Name", exact: true }).fill("Library race");
  await finishWizard(page);
  const libraryRow = page.locator(".race-library-list li").filter({ hasText: "Library race" });
  await expect(libraryRow).toBeVisible();
  await expect(libraryRow.getByText("Handicap")).toBeVisible();
  await page.screenshot({ path: "/opt/cursor/artifacts/launcher-races-1440.png", fullPage: true });

  await page.locator('input[type="file"]').setInputFiles({
    name: "plain.race.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(PLAIN)),
  });
  await expect(page.getByText("Imported folk")).toBeVisible();

  await page.getByRole("button", { name: "New race" }).click();
  await page.getByRole("textbox", { name: "Name", exact: true }).fill("Cipher library");
  await page.getByRole("textbox", { name: "Password", exact: true }).fill("correct horse");
  await page.getByRole("textbox", { name: "Confirm password", exact: true }).fill("correct horse");
  await page.getByRole("button", { name: "Set password" }).click();
  await expect(page.getByRole("button", { name: "Change" })).toBeVisible();
  const lockedDownload = await finishWizard(page);
  const lockedPath = await lockedDownload.path();
  if (!lockedPath) throw new Error("Missing locked race file");
  const lockedText = await readFile(lockedPath, "utf8");
  const locked = JSON.parse(lockedText) as { meta: { locked: boolean; name: string }; race?: unknown; payload?: string };
  expect(locked.meta.locked).toBe(true);
  expect(locked.race).toBeUndefined();
  expect(typeof locked.payload).toBe("string");
  expect(lockedText).not.toContain("correct horse");

  const lockedPut = puts.find((body) => {
    const record = body as { meta?: { name?: string; locked?: boolean }; race?: unknown; payload?: unknown };
    return record.meta?.name === "Cipher library";
  }) as { meta: { locked: boolean }; race?: unknown; payload?: string } | undefined;
  expect(lockedPut?.meta.locked).toBe(true);
  expect(lockedPut?.race).toBeUndefined();
  expect(typeof lockedPut?.payload).toBe("string");

  await page.locator('input[type="file"]').setInputFiles({
    name: "locked.race.json",
    mimeType: "application/json",
    buffer: Buffer.from(lockedText),
  });
  await expect(page.getByText("Cipher library")).toHaveCount(2);
  const lockedRow = page.locator(".race-library-list li").filter({ hasText: "Cipher library" }).first();
  await expect(lockedRow.getByLabel("Locked")).toBeVisible();
  await expect(lockedRow.getByText("Handicap")).toBeVisible();
  await expect(lockedRow.locator("img").first()).toBeVisible();

  const listed = await request.get("/api/races");
  const saved = await listed.json() as { id: string; locked: boolean; name: string }[];
  for (const row of saved.filter((race) => race.locked)) {
    const detail = await request.get(`/api/races/${row.id}`);
    const envelope = (await detail.json() as { envelope: { race?: unknown; payload?: string } }).envelope;
    expect(envelope.race).toBeUndefined();
    expect(typeof envelope.payload).toBe("string");
  }

  await lockedRow.getByRole("button", { name: "Edit" }).click();
  const unlock = page.getByRole("dialog", { name: "Unlock race file" });
  await expect(unlock.getByText("Cipher library")).toBeVisible();
  await expect(unlock.getByRole("button", { name: "Unlock" })).toBeEnabled({ timeout: 60_000 });
  await unlock.getByRole("textbox", { name: "Password", exact: true }).fill("correct horse");
  await unlock.getByRole("button", { name: "Unlock" }).click();
  await expect(unlock).toHaveCount(0, { timeout: 60_000 });
  await expect(page.getByRole("textbox", { name: "Name", exact: true })).toHaveValue("Cipher library");
  await finishWizard(page);
  await expect(page.getByRole("heading", { name: "Identity and PRT" })).toHaveCount(0);

  const after = await request.get("/api/races");
  const afterRows = await after.json() as { id: string; name: string; locked: boolean }[];
  const edited = afterRows.find((race) => race.name === "Cipher library" && race.locked);
  expect(edited).toBeTruthy();
  const editedDetail = await request.get(`/api/races/${edited?.id}`);
  const editedEnvelope = (await editedDetail.json() as { envelope: { race?: unknown; meta: { locked: boolean } } }).envelope;
  expect(editedEnvelope.meta.locked).toBe(true);
  expect(editedEnvelope.race).toBeUndefined();

  page.once("dialog", (prompt) => void prompt.accept());
  await page.locator(".race-library-list li").filter({ hasText: "Library race" }).getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText("Library race")).toHaveCount(0);

  await page.setViewportSize({ width: 1024, height: 768 });
  await page.screenshot({ path: "/opt/cursor/artifacts/launcher-races-1024.png", fullPage: true });
  });
});
