import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { queueEtaText, queueLabel, starbaseStatus } from "../src/game/production.ts";

describe("production labels", () => {
  it("uses friendly queue names and treats an empty queue as nothing queued", () => {
    assert.equal(queueLabel({ kind: "mines", quantity: 1 }, []), "Mines × 1");
    assert.equal(queueLabel({ kind: "autoFactories", quantity: 2 }, []), "Auto factories × 2");
    assert.equal(queueLabel({ kind: "packet", mix: "mixed", quantity: 3 }, []), "Packet, mixed × 3");
    assert.equal(queueLabel({ kind: "ship", designId: "scout", quantity: 1 }, [{ id: "scout", name: "Scout" } as never]), "Scout × 1");
    assert.equal(queueEtaText(0, { years: 0, blocked: false, reason: null }), "Nothing queued");
    assert.equal(queueEtaText(1, { years: 2, blocked: false, reason: null }), "Queue ETA: 2 years");
    assert.equal(starbaseStatus("Starbase", 0), "Starbase, undamaged");
    assert.equal(starbaseStatus("Starbase", 12), "Starbase, 12% damage");
  });
});
