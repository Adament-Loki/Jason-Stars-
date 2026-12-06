import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { deletePart, openEditor, redoEdit, renamePart, replaceFile, stageImport, undoEdit } from "../src/research/editor.js";

describe("tech editor history", () => {
  it("restores the exact previous JSON", () => {
    const original = "{\n  \"id\": \"a\"\n}\n";
    let session = openEditor({ "components/engine/a.json": original });
    session = replaceFile(session, "components/engine/a.json", "{\n  \"id\": \"a\",\n  \"name\": \"Edited\"\n}\n");
    session = undoEdit(session);
    assert.equal(session.files["components/engine/a.json"], original);
    session = redoEdit(session);
    assert.equal(session.files["components/engine/a.json"], "{\n  \"id\": \"a\",\n  \"name\": \"Edited\"\n}\n");
  });

  it("renames references and refuses a delete that is still used", () => {
    const session = openEditor({
      "components/engine/a.json": JSON.stringify({ id: "a", constituents: [], allowedHulls: [], bannedHulls: [] }),
      "components/combined/b.json": JSON.stringify({ id: "b", constituents: ["a"], allowedHulls: ["hull"], bannedHulls: ["a"] }),
    });
    const renamed = renamePart(session, "a", "cinder");
    assert.equal(renamed.ok, true);
    if (!renamed.ok) return;
    assert.equal(renamed.session.files["components/engine/a.json"], undefined);
    const moved = JSON.parse(renamed.session.files["components/engine/cinder.json"] ?? "") as { id: string };
    const user = JSON.parse(renamed.session.files["components/combined/b.json"] ?? "") as { constituents: string[]; bannedHulls: string[] };
    assert.equal(moved.id, "cinder");
    assert.deepEqual(user.constituents, ["cinder"]);
    assert.deepEqual(user.bannedHulls, ["cinder"]);
    const blocked = deletePart(renamed.session, "cinder");
    assert.equal(blocked.ok, false);
    if (!blocked.ok) assert.match(blocked.message, /referenced/);
    const imported = stageImport(renamed.session.files, { "components/engine/cinder.json": "{\"id\":\"cinder\"}\n" });
    assert.equal(imported.files["components/combined/b.json"], renamed.session.files["components/combined/b.json"]);
    assert.equal(imported.diff.some((entry) => entry.path === "components/engine/cinder.json" && entry.status === "changed"), true);
  });
});
