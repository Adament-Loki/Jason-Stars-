import assert from "node:assert/strict";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { describe, it } from "node:test";
import { createUniverseServer } from "../src/server.js";

describe("race images", () => {
  it("serves portrait and sigil tiles and rejects a path outside the set", async () => {
    const { server } = createUniverseServer();
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address() as AddressInfo;
    const base = `http://127.0.0.1:${address.port}`;
    try {
      const portrait = await fetch(`${base}/images/races/portraits/race-01.png`);
      assert.equal(portrait.status, 200);
      assert.equal(portrait.headers.get("content-type"), "image/png");
      const bytes = new Uint8Array(await portrait.arrayBuffer());
      assert.equal(bytes[0], 0x89);
      assert.equal(bytes[1], 0x50);

      const retina = await fetch(`${base}/images/races/portraits/128/race-25.png`);
      assert.equal(retina.status, 200);
      const sigil = await fetch(`${base}/images/races/sigils/race-07.png`);
      assert.equal(sigil.status, 200);
      const marker = await fetch(`${base}/images/races/sigils/16/race-25.png`);
      assert.equal(marker.status, 200);
      assert.equal(marker.headers.get("content-type"), "image/png");

      const head = await fetch(`${base}/images/races/sigils/32/race-01.png`, { method: "HEAD" });
      assert.equal(head.status, 200);
      assert.equal(head.headers.get("content-type"), "image/png");

      const outside = await fetch(`${base}/images/races/portraits/race-26.png`);
      assert.equal(outside.status, 404);
      const escaped = await fetch(`${base}/images/races/portraits/../manifest.json`);
      assert.equal(escaped.status, 404);

      for (const path of [
        "/images/races/sigils/generic-01.png",
        "/images/races/sigils/128/generic-20.png",
        "/images/races/sigils/32/generic-10.png",
        "/images/races/sigils/16/generic-09.png",
      ]) {
        const generic = await fetch(`${base}${path}`);
        assert.equal(generic.status, 200, path);
        assert.equal(generic.headers.get("content-type"), "image/png");
      }
      const pastTheSet = await fetch(`${base}/images/races/sigils/generic-21.png`);
      assert.equal(pastTheSet.status, 404);
      const genericPortrait = await fetch(`${base}/images/races/portraits/generic-01.png`);
      assert.equal(genericPortrait.status, 404);
      const genericPortraitTile = await fetch(`${base}/images/races/portraits/128/generic-01.png`);
      assert.equal(genericPortraitTile.status, 404);
    } finally {
      server.closeAllConnections();
      server.close();
      await once(server, "close");
    }
  });
});
