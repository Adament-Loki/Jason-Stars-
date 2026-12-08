#!/usr/bin/env python3
"""Build the race-icon tiles from the 1024x1024 JPG masters in art/.

Same recipe as tech-tree/scale42/art/build_tiles.py:
    images/<id>.png       64x64   (Lanczos, light unsharp mask)
    images/128/<id>.png   128x128 (Lanczos)
Also writes images/manifest.json (id -> both sizes, master, index).
"""
import hashlib, json
from pathlib import Path
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
ART = ROOT / "art"
IMG = ROOT / "images"

def main():
    masters = sorted(ART.glob("race-[0-9][0-9].jpg"))
    items, hashes = {}, {}
    for index, m in enumerate(masters):
        rid = m.stem
        im = Image.open(m).convert("RGB")
        if im.size != (1024, 1024):
            raise SystemExit(f"{m}: {im.size}")
        t128 = im.resize((128, 128), Image.LANCZOS)
        t64 = im.resize((64, 64), Image.LANCZOS).filter(ImageFilter.UnsharpMask(radius=0.8, percent=60, threshold=2))
        p64 = IMG / f"{rid}.png"; p128 = IMG / "128" / f"{rid}.png"
        p128.parent.mkdir(parents=True, exist_ok=True)
        t64.save(p64, "PNG", optimize=True); t128.save(p128, "PNG", optimize=True)
        h = hashlib.sha256(p64.read_bytes()).hexdigest()
        if h in hashes:
            raise SystemExit(f"identical tiles {rid} {hashes[h]}")
        hashes[h] = rid
        items[rid] = {"index": index, "image": f"images/{rid}.png", "image128": f"images/128/{rid}.png", "master": f"art/{rid}.jpg"}
    manifest = {
        "art": "original",
        "note": "AI-rendered race emblems, original to this project; shared medallion frame composited by tools/compose.py; tiles built by tools/build_tiles.py. Not derived from Stars! or craig-stars art.",
        "tile": 64, "retina": 128, "master": 1024,
        "frame": "circular gunmetal medallion with thin cyan inlay on dark navy hex-grid background",
        "count": len(items), "items": items,
    }
    (IMG / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
    print(len(items), "icons")

if __name__ == "__main__":
    main()
