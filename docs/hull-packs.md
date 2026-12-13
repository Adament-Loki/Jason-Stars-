# Hull packs

A hull pack is a local JSON file of custom hulls. Packs are not part of `tech-tree/scale42`. The core 41 hulls always load, even when a pack file is bad.

## Where they live

The standalone designer stores packs in `data/hull-packs/` (`HULL_PACK_DIR` overrides the directory). That directory is gitignored. Each pack is `{kind:"hull-pack", id, name, hulls:[{id, name, document}]}`.

Images sit next to the pack directory:

- `images/hull-packs/{pack}/{hull}.png` at 64 px
- `images/hull-packs/{pack}/128/{hull}.png`
- `images/hull-packs/{pack}/512/{hull}.png`

The server checks the PNG header and the sha256 of each file. The browser crops the upload to those three sizes. An upload without the attestation is refused.

## Who can use them

Only the standalone host (`/api/designs/hull-packs`). The empire host answers `404` with `{ok:false, reason:"hullBuilderDisabledInGame"}`. Set `FEATURE_HULL_BUILDER=false` to hide the builder on the standalone host as well.

`hullPackHash` is the sha256 of the canonical pack JSON. A later game can pin a pack by that hash. This change stops at the format and the hash.

## Files

**Save pack to file...** downloads the pack JSON. **Load pack from file...** imports it. A hull `origin` and `layout.source` are `custom`. The class name is 3 to 32 characters. The id is a slug until the first save, then it stays put.
