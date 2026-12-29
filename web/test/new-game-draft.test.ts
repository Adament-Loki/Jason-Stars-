import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { FALLBACK_SIZES, defaultDraft, draftProblems, freshDraft, reduceDraft, universeSummary } from "../src/launcher/draft.ts";

describe("new game draft", () => {
  it("patches one field and leaves the rest", () => {
    const next = reduceDraft(defaultDraft(), { type: "patch", patch: { name: "Rim", players: 6 } });
    assert.equal(next.name, "Rim");
    assert.equal(next.players, 6);
    assert.equal(next.size, "small");
    assert.equal(next.density, "normal");
  });

  it("rejects an empty name, a bad seed, and too many players", () => {
    const draft = defaultDraft();
    assert.deepEqual(draftProblems({ ...draft, name: "  " }, 10), ["name"]);
    assert.deepEqual(draftProblems({ ...draft, seed: Number.NaN }, 10), ["seed"]);
    assert.deepEqual(draftProblems({ ...draft, players: 11 }, 10), ["players"]);
    assert.deepEqual(draftProblems(draft, 10), []);
  });

  it("starts a fresh draft with a generated name and seed", () => {
    const draft = freshDraft();
    assert.equal(draft.name.trim().length > 0, true);
    assert.equal(draft.name.length <= 40, true);
    assert.equal(Number.isInteger(draft.seed), true);
    assert.equal(draft.seed >= 0, true);
    assert.deepEqual(FALLBACK_SIZES.map((size) => size.name), ["small", "medium", "large", "huge"]);
  });

  it("writes the universe summary from size, edge, and density", () => {
    assert.equal(
      universeSummary("medium", 1500, 16, "normal"),
      "Medium, 1,500 ly, about 338–675 star clusters, up to 16 players",
    );
    assert.equal(
      universeSummary("small", 1000, 10, "sparse"),
      "Small, 1,000 ly, about 90–180 star clusters, up to 10 players",
    );
  });
});
