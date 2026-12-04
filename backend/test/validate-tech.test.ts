import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { once } from "node:events";
import { cpSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { createUniverseServer } from "../src/server.js";
import { openTechLibrary } from "../src/tech-library.js";

const repo = join(dirname(fileURLToPath(import.meta.url)), "../..");
const seed = join(repo, "tech-tree/scale42");

describe("validate-tech cli", () => {
  it("exits 0 on the seed data", () => {
    const result = runCli();
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /OK: scale42 library valid/);
  });

  it("exits non-zero for a level of 43, a ram scoop, a capital hull, a missing constituent, and a duplicate id", () => {
    const level = copySeed();
    const drive = join(level, "components/engine/cinder-drive.json");
    const driveDoc = JSON.parse(readFileSync(drive, "utf8")) as { techLevel: { weapons: number } };
    driveDoc.techLevel.weapons = 43;
    writeFileSync(drive, JSON.stringify(driveDoc));
    assert.notEqual(runCli(level).status, 0);

    const scoop = copySeed();
    const scoopPath = join(scoop, "components/engine/cinder-drive.json");
    const scoopDoc = JSON.parse(readFileSync(scoopPath, "utf8")) as { stats: { ramScoop: boolean }; allowedHulls?: string[] };
    scoopDoc.stats.ramScoop = true;
    scoopDoc.allowedHulls = [];
    writeFileSync(scoopPath, JSON.stringify(scoopDoc));
    const scoopRun = runCli(scoop);
    assert.notEqual(scoopRun.status, 0);
    assert.match(scoopRun.stderr, /ram scoop/);

    const hull = copySeed();
    const hullPath = join(hull, "hulls/battle-cruiser.json");
    const hullDoc = JSON.parse(readFileSync(hullPath, "utf8")) as {
      maneuverEngineSlot: boolean;
      slots: { type: string; count: number }[];
    };
    hullDoc.maneuverEngineSlot = false;
    hullDoc.slots = hullDoc.slots.filter((slot) => slot.type !== "ManeuverEngine");
    writeFileSync(hullPath, JSON.stringify(hullDoc));
    assert.match(runCli(hull).stderr, /ManeuverEngine|maneuverEngineSlot/);

    const missing = copySeed();
    const suite = join(missing, "components/combined/scout-suite.json");
    const suiteDoc = JSON.parse(readFileSync(suite, "utf8")) as { constituents: string[] };
    suiteDoc.constituents.push("not-a-part");
    writeFileSync(suite, JSON.stringify(suiteDoc));
    assert.match(runCli(missing).stderr, /unknown constituent/);

    const duplicate = copySeed();
    const original = readFileSync(join(duplicate, "components/engine/cinder-drive.json"), "utf8");
    writeFileSync(join(duplicate, "components/engine/extra-drive.json"), original);
    assert.match(runCli(duplicate).stderr, /duplicate id|file name != id/);
  });

  it("passes a non-engine PRT gate when the policy is off", () => {
    const dir = copySeed();
    const armor = join(dir, "components/armor");
    const name = readdirSync(armor).find((file) => file.endsWith(".json"));
    assert.ok(name);
    const path = join(armor, name);
    const document = JSON.parse(readFileSync(path, "utf8")) as { requiresPRT: string[] };
    document.requiresPRT = ["HE"];
    writeFileSync(path, JSON.stringify(document));
    assert.match(runCli(dir).stderr, /PRT gate on a non-engine/);

    const configPath = join(dir, "research.config.json");
    const config = JSON.parse(readFileSync(configPath, "utf8")) as { policy: { prtGatesOnlyOnEngines: boolean } };
    config.policy.prtGatesOnlyOnEngines = false;
    writeFileSync(configPath, JSON.stringify(config));
    assert.equal(runCli(dir).status, 0);
  });
});

describe("tech library reload", () => {
  it("swaps in a new part and keeps the previous registry when validation fails", () => {
    const dir = copySeed();
    const library = openTechLibrary(dir, { cache: false });
    assert.equal(library.state().registry?.componentCount, 250);
    const source = JSON.parse(readFileSync(join(dir, "components/engine/cinder-drive.json"), "utf8")) as {
      id: string;
      image: string;
    };
    source.id = "ember-drive";
    source.image = "images/components/ember-drive.png";
    writeFileSync(join(dir, "components/engine/ember-drive.json"), JSON.stringify(source));
    library.reload();
    assert.equal(library.state().ready, true);
    assert.equal(library.state().registry?.componentCount, 251);
    assert.equal(library.state().problems.length, 0);

    writeFileSync(join(dir, "components/engine/ember-drive.json"), "{");
    library.reload();
    assert.equal(library.state().registry?.componentCount, 251);
    assert.ok(library.state().problems.length > 0);
    library.stop();
  });
});

describe("research status", () => {
  it("keeps listening when the dev file watch is on", async () => {
    const { server, tech } = createUniverseServer({ watchTech: true });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address() as AddressInfo;
    try {
      const response = await fetch(`http://127.0.0.1:${address.port}/api/research/status`);
      assert.equal(response.status, 200);
      const body = (await response.json()) as { ready: boolean; components: number };
      assert.equal(body.ready, true);
      assert.equal(body.components, 250);
    } finally {
      tech.stop();
      server.closeAllConnections();
      server.close();
      await once(server, "close");
    }
  });

  it("reports the loaded seed", async () => {
    const { server } = createUniverseServer();
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address() as AddressInfo;
    try {
      const response = await fetch(`http://127.0.0.1:${address.port}/api/research/status`);
      assert.equal(response.status, 200);
      const body = (await response.json()) as { ready: boolean; components: number; hulls: number };
      assert.equal(body.ready, true);
      assert.equal(body.components, 250);
      assert.equal(body.hulls, 41);
    } finally {
      server.closeAllConnections();
      server.close();
      await once(server, "close");
    }
  });
});

function runCli(dir?: string): { status: number | null; stdout: string; stderr: string } {
  const args = ["--import", "tsx", "backend/src/validate-tech.ts"];
  if (dir) args.push(dir);
  const result = spawnSync(process.execPath, args, { cwd: repo, encoding: "utf8" });
  return { status: result.status, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
}

function copySeed(): string {
  const dir = mkdtempSync(join(tmpdir(), "scale42-"));
  cpSync(seed, dir, { recursive: true });
  return dir;
}
