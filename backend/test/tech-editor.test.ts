import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { once } from "node:events";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AddressInfo } from "node:net";
import { describe, it } from "node:test";
import { contentHash } from "@jason-stars/engine/research";
import { createUniverseServer } from "../src/server.js";

const seed = join(import.meta.dirname, "../../tech-tree/scale42");

describe("tech editor flag", () => {
  it("warns when a production process enables the editor", () => {
    const warnings: unknown[][] = [];
    const original = console.warn;
    console.warn = (...args: unknown[]) => {
      warnings.push(args);
    };
    try {
      createUniverseServer({ nodeEnv: "production", techEditorEnv: { FEATURE_TECH_EDITOR: "true" } });
    } finally {
      console.warn = original;
    }
    assert.match(String(warnings[0]?.[0] ?? ""), /FEATURE_TECH_EDITOR/);
  });

  it("omits the editor from a production web build", () => {
    const out = mkdtempSync(join(tmpdir(), "web-build-"));
    try {
      const result = spawnSync("npx", ["vite", "build", "--outDir", out, "--emptyOutDir"], {
        cwd: join(import.meta.dirname, "../../web"),
        env: { ...process.env, FEATURE_TECH_EDITOR: "false" },
        encoding: "utf8",
      });
      assert.equal(result.status, 0, result.stderr);
      const found = spawnSync("grep", ["-R", "data-tech-editor-root", out], { encoding: "utf8" });
      assert.notEqual(found.status, 0);
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  });

  it("answers 404 for anonymous, player, and admin when the flag is off", async () => {
    await withServer({}, async (base) => {
      for (const headers of [{}, { "x-role": "player" }, { "x-role": "admin" }]) {
        const response = await fetch(`${base}/api/tech-editor/session`, { headers });
        assert.equal(response.status, 404);
      }
    });
  });

  it("requires an admin, saves only the changed file, and keeps an import as a draft", async () => {
    const root = mkdtempSync(join(tmpdir(), "tech-editor-"));
    cpSync(seed, root, { recursive: true });
    try {
      await withServer({ techRoot: root, techEditorEnv: { FEATURE_TECH_EDITOR: "true" } }, async (base) => {
        assert.equal((await fetch(`${base}/api/tech-editor/session`)).status, 403);
        const session = await (await fetch(`${base}/api/tech-editor/session`, { headers: { "x-role": "admin" } })).json() as {
          csrf: string;
          files: { path: string; text: string; hash: string }[];
        };
        const cinder = session.files.find((file) => file.path === "components/engine/cinder-drive.json");
        const other = session.files.find((file) => file.path === "research.config.json");
        assert.ok(cinder && other);
        if (!cinder || !other) return;
        const broken = JSON.parse(cinder.text) as { techLevel: { propulsion: number } };
        broken.techLevel.propulsion = 43;
        const refused = await put(base, session.csrf, [{ path: cinder.path, text: JSON.stringify(broken), hash: cinder.hash }]);
        assert.equal(refused.status, 400);
        assert.equal(readFileSync(join(root, cinder.path), "utf8"), cinder.text);

        const edited = JSON.parse(cinder.text) as { description: string };
        edited.description = "Edited by the tech editor test.";
        const text = `${JSON.stringify(edited, null, 2)}\n`;
        const saved = await put(base, session.csrf, [{ path: cinder.path, text, hash: cinder.hash }]);
        assert.equal(saved.status, 200);
        const backup = (await saved.json()).backup as string;
        assert.equal(readFileSync(join(root, ".history", backup, cinder.path), "utf8"), cinder.text);
        assert.equal(readFileSync(join(root, cinder.path), "utf8"), text);
        assert.equal(readFileSync(join(root, other.path), "utf8"), other.text);

        writeFileSync(join(root, cinder.path), `${text}\n`);
        const stale = await put(base, session.csrf, [{ path: cinder.path, text, hash: contentHash(text) }]);
        assert.equal(stale.status, 409);

        const before = readFileSync(join(root, cinder.path), "utf8");
        const imported = await fetch(`${base}/api/tech-editor/import`, {
          method: "POST",
          headers: { "content-type": "application/json", "x-role": "admin", "x-csrf": session.csrf },
          body: JSON.stringify({ files: [{ path: cinder.path, text: cinder.text }] }),
        });
        assert.equal(imported.status, 200);
        const diff = (await imported.json()).diff as { path: string; status: string }[];
        assert.equal(diff.some((entry) => entry.path === cinder.path && entry.status === "changed"), true);
        assert.equal(readFileSync(join(root, cinder.path), "utf8"), before);
      });
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("renumbers the rest of a type when a component is upgraded", async () => {
    const root = mkdtempSync(join(tmpdir(), "tech-editor-sort-"));
    cpSync(seed, root, { recursive: true });
    try {
      await withServer({ techRoot: root, techEditorEnv: { FEATURE_TECH_EDITOR: "true" } }, async (base) => {
        const session = (await (await fetch(`${base}/api/tech-editor/session`, { headers: { "x-role": "admin" } })).json()) as {
          csrf: string;
          files: { path: string; text: string; hash: string }[];
        };
        const mole = session.files.find((file) => file.path === "components/shield/mole-skin-shield.json");
        const cow = session.files.find((file) => file.path === "components/shield/cow-hide-shield.json");
        assert.ok(mole && cow);
        if (!mole || !cow) return;
        const before = JSON.parse(cow.text) as { sortNumber: number };
        const edited = JSON.parse(mole.text) as { stats: { shield: number } };
        edited.stats.shield = 99999;
        const saved = await put(base, session.csrf, [{ path: mole.path, text: `${JSON.stringify(edited, null, 2)}\n`, hash: mole.hash }]);
        const body = (await saved.json()) as { message?: string; files?: { path: string }[] };
        assert.equal(saved.status, 200, body.message);
        assert.equal(body.files?.some((file) => file.path === cow.path), true);
        const cowAfter = JSON.parse(readFileSync(join(root, cow.path), "utf8")) as { sortNumber: number };
        const moleAfter = JSON.parse(readFileSync(join(root, mole.path), "utf8")) as { sortNumber: number; stats: { shield: number } };
        assert.equal(moleAfter.stats.shield, 99999);
        assert.notEqual(cowAfter.sortNumber, before.sortNumber);
        assert.ok(moleAfter.sortNumber > cowAfter.sortNumber);
      });
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("keeps an existing id and assigns one for a new part", async () => {
    const root = mkdtempSync(join(tmpdir(), "tech-editor-id-"));
    cpSync(seed, root, { recursive: true });
    try {
      await withServer({ techRoot: root, techEditorEnv: { FEATURE_TECH_EDITOR: "true" } }, async (base) => {
        const session = (await (await fetch(`${base}/api/tech-editor/session`, { headers: { "x-role": "admin" } })).json()) as {
          csrf: string;
          files: { path: string; text: string; hash: string }[];
        };
        const cinder = session.files.find((file) => file.path === "components/engine/cinder-drive.json");
        const mole = session.files.find((file) => file.path === "components/shield/mole-skin-shield.json");
        assert.ok(cinder && mole);
        if (!cinder || !mole) return;
        const renamed = JSON.parse(cinder.text) as { id: string; description: string };
        renamed.id = "not-cinder";
        renamed.description = "Id is assigned by the API.";
        const kept = await put(base, session.csrf, [{ path: cinder.path, text: `${JSON.stringify(renamed, null, 2)}\n`, hash: cinder.hash }]);
        const keptBody = (await kept.json()) as { message?: string; problems?: string[] };
        assert.equal(kept.status, 200, `${keptBody.message ?? ""} ${keptBody.problems?.join(" ") ?? ""}`);
        const stored = JSON.parse(readFileSync(join(root, cinder.path), "utf8")) as { id: string; description: string };
        assert.equal(stored.id, "cinder-drive");
        assert.equal(stored.description, "Id is assigned by the API.");

        const created = JSON.parse(mole.text) as { id?: string; name: string; image?: string; techLevel: Record<string, number> };
        delete created.id;
        created.name = "Hide Shield";
        created.image = "images/components/draft.png";
        for (const field of Object.keys(created.techLevel)) created.techLevel[field] = 0;
        const added = await put(base, session.csrf, [{ path: "components/shield/draft.json", text: `${JSON.stringify(created, null, 2)}\n`, hash: "" }]);
        const addedBody = (await added.json()) as { message?: string; problems?: string[]; moved?: { from: string; to: string }[] };
        assert.equal(added.status, 200, `${addedBody.message ?? ""} ${addedBody.problems?.join(" ") ?? ""}`);
        assert.equal(existsSync(join(root, "components/shield/draft.json")), false);
        const hide = JSON.parse(readFileSync(join(root, "components/shield/hide-shield.json"), "utf8")) as { id: string; image: string };
        assert.equal(hide.id, "hide-shield");
        assert.equal(hide.image, "images/components/hide-shield.png");
        assert.deepEqual(addedBody.moved, [{ from: "components/shield/draft.json", to: "components/shield/hide-shield.json" }]);
      });
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

async function withServer(
  options: { techRoot?: string; techEditorEnv?: NodeJS.ProcessEnv },
  run: (base: string) => Promise<void>,
): Promise<void> {
  const { server } = createUniverseServer(options);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address() as AddressInfo;
  try {
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    server.closeAllConnections();
    server.close();
    await once(server, "close");
  }
}

function put(base: string, csrf: string, files: unknown): Promise<Response> {
  return fetch(`${base}/api/tech-editor/files`, {
    method: "PUT",
    headers: { "content-type": "application/json", "x-role": "admin", "x-csrf": csrf },
    body: JSON.stringify({ files }),
  });
}
