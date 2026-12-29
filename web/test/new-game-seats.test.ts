import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { assignRandomSeats, syncSeats } from "../src/launcher/seats.ts";

describe("new game seats", () => {
  it("fills every seat with a race and keeps seat 1 human", () => {
    const seats = assignRandomSeats(syncSeats([], 4));
    assert.equal(seats.length, 4);
    assert.equal(seats[0]?.kind, "human");
    assert.equal(seats.filter((seat) => seat.kind === "human").length, 1);
    assert.equal(seats.every((seat) => seat.race?.snapshot && seat.race.meta.name && seat.race.meta.name !== "New race"), true);
    assert.equal(seats.slice(1).every((seat) => seat.kind === "ai" && seat.persona), true);
  });
});
