import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { sealPartIds } from "../src/research/ids.js";

describe("part ids", () => {
  it("keeps the id already stored for a part", () => {
    const original = { id: "mole-skin-shield", name: "Mole-skin Shield", image: "images/components/mole-skin-shield.png" };
    const edited = { ...original, id: "not-the-id", description: "Changed" };
    const documents = new Map<string, unknown>([["components/shield/mole-skin-shield.json", edited]]);
    const sealed = sealPartIds(new Map([["components/shield/mole-skin-shield.json", original]]), documents);
    assert.equal(sealed.ok, true);
    if (!sealed.ok) return;
    assert.equal((documents.get("components/shield/mole-skin-shield.json") as { id: string }).id, "mole-skin-shield");
    assert.match(sealed.texts.get("components/shield/mole-skin-shield.json") ?? "", /"id": "mole-skin-shield"/);
    assert.deepEqual(sealed.moved, []);
  });

  it("assigns an id from the name of a new part and moves the file", () => {
    const documents = new Map<string, unknown>([
      ["components/shield/mole-skin-shield.json", { id: "mole-skin-shield", name: "Mole-skin Shield", image: "images/components/mole-skin-shield.png" }],
      ["components/shield/draft.json", { name: "Hide Shield", image: "images/components/draft.png" }],
    ]);
    const sealed = sealPartIds(
      new Map([["components/shield/mole-skin-shield.json", documents.get("components/shield/mole-skin-shield.json")]]),
      documents,
    );
    assert.equal(sealed.ok, true);
    if (!sealed.ok) return;
    assert.equal(documents.has("components/shield/draft.json"), false);
    assert.equal((documents.get("components/shield/hide-shield.json") as { id: string; image: string }).id, "hide-shield");
    assert.equal((documents.get("components/shield/hide-shield.json") as { image: string }).image, "images/components/hide-shield.png");
    assert.deepEqual(sealed.moved, [{ from: "components/shield/draft.json", to: "components/shield/hide-shield.json" }]);
  });

  it("adds a numeric suffix when the slug is already used", () => {
    const documents = new Map<string, unknown>([
      ["components/shield/hide-shield.json", { id: "hide-shield", name: "Hide Shield", image: "images/components/hide-shield.png" }],
      ["components/shield/draft.json", { name: "Hide Shield" }],
    ]);
    const sealed = sealPartIds(new Map([["components/shield/hide-shield.json", documents.get("components/shield/hide-shield.json")]]), documents);
    assert.equal(sealed.ok, true);
    if (!sealed.ok) return;
    assert.equal((documents.get("components/shield/hide-shield-2.json") as { id: string }).id, "hide-shield-2");
  });
});
