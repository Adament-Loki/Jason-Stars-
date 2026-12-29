import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { adminRedirect, matchRoute, splitPath } from "../src/router.ts";

describe("router", () => {
  it("matches the launcher, admin, new-game, and game paths", () => {
    assert.deepEqual(matchRoute("/"), { name: "launcher" });
    assert.deepEqual(matchRoute("/admin"), { name: "admin" });
    assert.deepEqual(matchRoute("/races"), { name: "races" });
    assert.deepEqual(matchRoute("/admin/"), { name: "admin" });
    assert.deepEqual(matchRoute("/new/editor"), { name: "new", step: "editor" });
    assert.deepEqual(matchRoute("/new/events"), { name: "new", step: "events" });
    assert.deepEqual(matchRoute("/new/players"), { name: "new", step: "players" });
    assert.deepEqual(matchRoute("/new/parameters"), { name: "new", step: "parameters" });
    assert.deepEqual(matchRoute("/game/abc-123"), { name: "game", id: "abc-123" });
  });

  it("treats an unknown path as not found", () => {
    assert.deepEqual(matchRoute("/missing"), { name: "notFound", path: "/missing" });
    assert.deepEqual(matchRoute("/new/other"), { name: "notFound", path: "/new/other" });
    assert.deepEqual(matchRoute("/game/"), { name: "notFound", path: "/game" });
  });

  it("keeps the query string when matching a path", () => {
    assert.deepEqual(splitPath("/admin?tech-editor=1&part=scout"), {
      pathname: "/admin",
      search: "?tech-editor=1&part=scout",
    });
    assert.deepEqual(matchRoute("/admin?tech-editor=1"), { name: "admin" });
    assert.deepEqual(matchRoute("/?tech-tree=1"), { name: "launcher" });
    assert.equal(adminRedirect("/?tech-editor=1&part=scout"), "/admin?tech-editor=1&part=scout");
    assert.equal(adminRedirect("/?tech-tree=1"), "/admin?tech-tree=1");
    assert.equal(adminRedirect("/"), null);
    assert.equal(adminRedirect("/admin?tech-editor=1"), null);
  });
});
