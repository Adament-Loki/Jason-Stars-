import assert from "node:assert/strict";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { describe, it } from "node:test";
import { createUniverseServer } from "../src/server.js";

describe("designer host gating", () => {
  it("keeps hull packs off the empire host", async () => {
    const started = createUniverseServer();
    started.server.listen(0, "127.0.0.1");
    await once(started.server, "listening");
    const address = started.server.address() as AddressInfo;
    const base = `http://127.0.0.1:${address.port}`;
    try {
      const empire = await fetch(`${base}/api/empire/designs/session`);
      const session = await empire.json() as { host: string; hullBuilder: boolean; shipCap: number };
      assert.equal(session.host, "empire");
      assert.equal(session.hullBuilder, false);
      assert.ok(session.shipCap < 100);
      const packs = await fetch(`${base}/api/empire/designs/hull-packs`);
      assert.equal(packs.status, 404);
      assert.equal((await packs.json() as { reason: string }).reason, "hullBuilderDisabledInGame");
      const editor = await fetch(`${base}/api/designs/session`);
      const standalone = await editor.json() as { host: string; hullBuilder: boolean; shipCap: number };
      assert.equal(standalone.host, "standalone");
      assert.equal(standalone.hullBuilder, true);
      assert.equal(standalone.shipCap, 100);
    } finally {
      started.server.closeAllConnections();
      started.server.close();
      await once(started.server, "close");
    }
  });
});
