import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../race-icons/", import.meta.url));

function pngInfo(bytes: Buffer): { width: number; height: number; bitDepth: number; colorType: number } {
  assert.equal(bytes.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  assert.equal(bytes.readUInt32BE(8), 13);
  assert.equal(bytes.subarray(12, 16).toString("ascii"), "IHDR");
  return {
    width: bytes.readUInt32BE(16),
    height: bytes.readUInt32BE(20),
    bitDepth: bytes[24] ?? 0,
    colorType: bytes[25] ?? 0,
  };
}

describe("generic sigil files", () => {
  it("gives every generic sigil a transparent PNG at each size", async () => {
    const files: Array<[string, number]> = [];
    for (let n = 1; n <= 20; n += 1) {
      const id = `generic-${String(n).padStart(2, "0")}`;
      files.push([`art/sigils/${id}.png`, 1024]);
      files.push([`images/sigils/${id}.png`, 64]);
      files.push([`images/sigils/128/${id}.png`, 128]);
      files.push([`images/sigils/32/${id}.png`, 32]);
      files.push([`images/sigils/16/${id}.png`, 16]);
    }
    assert.equal(files.length, 100);
    for (const [path, size] of files) {
      const info = pngInfo(await readFile(join(root, path)));
      assert.equal(info.width, size, path);
      assert.equal(info.height, size, path);
      assert.equal(info.bitDepth, 8, path);
      assert.equal(info.colorType, 6, path);
    }
  });

  it("lists 20 generic sigils without changing the 25 paired items", async () => {
    const manifest = JSON.parse(await readFile(join(root, "images/manifest.json"), "utf8")) as {
      count: number;
      items: Array<{ id: string; index: number }>;
      genericSigils: { count: number; items: Array<{ id: string; index: number; palette: string[] }> };
    };
    assert.equal(manifest.count, 25);
    assert.equal(manifest.items.length, 25);
    assert.deepEqual(
      manifest.items.map((item) => item.id),
      Array.from({ length: 25 }, (_, index) => `race-${String(index + 1).padStart(2, "0")}`),
    );
    assert.equal(manifest.genericSigils.count, 20);
    assert.equal(manifest.genericSigils.items.length, 20);
    manifest.genericSigils.items.forEach((item, index) => {
      assert.equal(item.id, `generic-${String(index + 1).padStart(2, "0")}`);
      assert.equal(item.index, 25 + index);
      assert.ok(item.palette.length >= 1 && item.palette.length <= 2);
    });
  });
});
