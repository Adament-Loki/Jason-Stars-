#!/usr/bin/env python3
"""Generate original scale42 tech tiles.

Reads every component and hull JSON under tech-tree/scale42 and writes a
64px PNG plus a 128px PNG for each one. Art is procedural and original to
this project. It is not copied or traced from Stars! or craig-stars sprites.

Usage (from anywhere):

    python3 tech-tree/scale42/art/generate_icons.py

Requires Pillow (tested with 13).
"""

from __future__ import annotations

import hashlib
import json
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

# The art package lives next to this file.
sys.path.insert(0, str(Path(__file__).resolve().parent))

from draw_components import draw_component  # noqa: E402
from draw_hulls import draw_hull  # noqa: E402
from iconkit import Icon  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
IMG = ROOT / "images"
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
FONT_BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"

CATEGORY_ORDER = [
    "Engine", "BeamWeapon", "Torpedo", "Bomb", "Shield", "Armor",
    "Scanner", "Electrical", "Mechanical", "MineRobot", "MineLayer",
    "Orbital", "PlanetaryScanner", "PlanetaryDefense", "Planetary",
    "Terraforming", "ShipHull", "StarbaseHull",
]
CATEGORY_LABEL = {
    "Engine": "Engines",
    "BeamWeapon": "Beam weapons",
    "Torpedo": "Torpedoes and missiles",
    "Bomb": "Bombs",
    "Shield": "Shields",
    "Armor": "Armor",
    "Scanner": "Scanners",
    "Electrical": "Electrical",
    "Mechanical": "Mechanical",
    "MineRobot": "Mining robots",
    "MineLayer": "Mine layers",
    "Orbital": "Orbital",
    "PlanetaryScanner": "Planetary scanners",
    "PlanetaryDefense": "Planetary defenses",
    "Planetary": "Planetary",
    "Terraforming": "Terraforming",
    "ShipHull": "Ship hulls",
    "StarbaseHull": "Starbase hulls",
}
HULL_TYPE_ORDER = [
    "Scout", "Fighter", "CapitalShip", "Bomber", "Freighter", "FuelTransport",
    "Miner", "MineLayer", "Colonizer", "MultiPurposeFreighter", "OrbitalFort", "Starbase",
]
# Sheet order for stations, small dock up to the fortress.
STARBASE_ORDER = [
    "orbital-fort", "space-dock", "space-station", "ultra-station", "death-star", "citadel-station",
]


def load_items():
    items = []
    for path in sorted((ROOT / "components").rglob("*.json")):
        data = json.loads(path.read_text(encoding="utf-8"))
        data["_kind"] = "component"
        data["_file"] = path
        items.append(data)
    for path in sorted((ROOT / "hulls").glob("*.json")):
        data = json.loads(path.read_text(encoding="utf-8"))
        data["_kind"] = "hull"
        data["_file"] = path
        items.append(data)
    return items


def expected_image(item):
    folder = "components" if item["_kind"] == "component" else "hulls"
    return f"images/{folder}/{item['id']}.png"


def render_item(item):
    icon = Icon()
    if item["_kind"] == "component":
        draw_component(icon, item)
    else:
        draw_hull(icon, item)
    return icon


def save_png(image, path):
    path.parent.mkdir(parents=True, exist_ok=True)
    image.save(path, "PNG", optimize=True)


def top_level(item):
    return max(item["techLevel"].values())


def sort_key(item):
    if item["_kind"] == "hull":
        type_i = HULL_TYPE_ORDER.index(item["hullType"])
        station = STARBASE_ORDER.index(item["id"]) if item["id"] in STARBASE_ORDER else 0
        return (CATEGORY_ORDER.index(item["category"]), type_i, station, item.get("sizeRank") or 0, item["mass"], item["name"])
    return (CATEGORY_ORDER.index(item["category"]), top_level(item), item["name"])


def wrap_name(text, font, max_w, draw):
    words = text.split()
    lines, cur = [], ""
    for word in words:
        trial = word if not cur else f"{cur} {word}"
        if draw.textlength(trial, font=font) <= max_w:
            cur = trial
        else:
            if cur:
                lines.append(cur)
            cur = word
    if cur:
        lines.append(cur)
    if len(lines) > 2:
        lines = lines[:2]
        if not lines[1].endswith("…"):
            lines[1] = lines[1][: max(0, len(lines[1]) - 1)] + "…"
    return lines


def contact_sheet(items, thumbs):
    cols = 8
    cell_w, icon, label_h, header_h = 124, 64, 30, 36
    pad = 18
    font_small = ImageFont.truetype(FONT, 10)
    font_header = ImageFont.truetype(FONT_BOLD, 16)
    groups = []
    for cat in CATEGORY_ORDER:
        group = [it for it in items if it["category"] == cat]
        if group:
            groups.append((cat, group))
    width = pad * 2 + cols * cell_w
    height = pad
    for _, group in groups:
        rows = (len(group) + cols - 1) // cols
        height += header_h + rows * (icon + label_h) + 12
    height += pad
    sheet = Image.new("RGB", (width, height), (10, 12, 18))
    draw = ImageDraw.Draw(sheet)
    y = pad
    for cat, group in groups:
        draw.rounded_rectangle((pad, y, width - pad, y + header_h - 8), radius=6, fill=(28, 32, 44))
        label = f"{CATEGORY_LABEL[cat]}   {len(group)}"
        draw.text((pad + 12, y + 4), label, fill=(236, 206, 120), font=font_header)
        y += header_h
        for i, item in enumerate(group):
            col = i % cols
            row = i // cols
            x = pad + col * cell_w
            top = y + row * (icon + label_h)
            thumb = thumbs[item["id"]]
            sheet.paste(thumb, (x + (cell_w - icon) // 2, top))
            lines = wrap_name(item["name"], font_small, cell_w - 8, draw)
            for li, line in enumerate(lines):
                tw = draw.textlength(line, font=font_small)
                draw.text((x + (cell_w - tw) / 2, top + icon + 2 + li * 12), line, fill=(206, 212, 222), font=font_small)
        rows = (len(group) + cols - 1) // cols
        y += rows * (icon + label_h) + 12
    return sheet


def main():
    items = load_items()
    by_id = {}
    hashes = {}
    manifest_items = {}
    thumbs = {}
    collisions = []
    for item in items:
        cid = item["id"]
        if cid in by_id:
            raise SystemExit(f"duplicate id {cid}")
        by_id[cid] = item
        want = expected_image(item)
        if item["image"] != want:
            raise SystemExit(f"{cid}: JSON image is {item['image']!r}, expected {want!r}")
        icon = render_item(item)
        img64 = icon.finish(64)
        img128 = icon.finish(128)
        if img64.size != (64, 64) or img128.size != (128, 128):
            raise SystemExit(f"{cid}: bad size")
        folder = "components" if item["_kind"] == "component" else "hulls"
        path64 = IMG / folder / f"{cid}.png"
        path128 = IMG / folder / "128" / f"{cid}.png"
        save_png(img64, path64)
        save_png(img128, path128)
        digest = hashlib.sha256(path64.read_bytes()).hexdigest()
        if digest in hashes:
            collisions.append((cid, hashes[digest]))
        hashes[digest] = cid
        rel64 = f"images/{folder}/{cid}.png"
        rel128 = f"images/{folder}/128/{cid}.png"
        manifest_items[cid] = {
            "kind": item["_kind"],
            "name": item["name"],
            "category": item["category"],
            "image": rel64,
            "image128": rel128,
        }
        thumbs[cid] = img64
        print(f"  {rel64}")

    if collisions:
        lines = "\n".join(f"  {a} == {b}" for a, b in collisions)
        raise SystemExit(f"identical tiles:\n{lines}")

    ordered = sorted(items, key=sort_key)
    sheet = contact_sheet(ordered, thumbs)
    sheet_path = IMG / "contact-sheet.png"
    save_png(sheet, sheet_path)

    components = [it for it in items if it["_kind"] == "component"]
    hulls = [it for it in items if it["_kind"] == "hull"]
    manifest = {
        "art": "original",
        "note": "Procedural tiles drawn for this project by art/generate_icons.py. Not derived from Stars! or craig-stars sprites.",
        "tile": 64,
        "retina": 128,
        "background": "#06070c",
        "components": len(components),
        "hulls": len(hulls),
        "items": {k: manifest_items[k] for k in sorted(manifest_items)},
    }
    (IMG / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")

    # Nothing in the data set is missing a file, and no extra tile was left behind.
    for item in items:
        folder = "components" if item["_kind"] == "component" else "hulls"
        for sub in ("", "128"):
            path = IMG / folder / sub / f"{item['id']}.png" if sub else IMG / folder / f"{item['id']}.png"
            if not path.is_file():
                raise SystemExit(f"missing {path}")
    known = {it["id"] for it in items}
    for folder in ("components", "hulls"):
        for path in (IMG / folder).glob("*.png"):
            if path.stem not in known:
                raise SystemExit(f"unexpected tile {path}")
        for path in (IMG / folder / "128").glob("*.png"):
            if path.stem not in known:
                raise SystemExit(f"unexpected tile {path}")

    print(f"components: {len(components)}  hulls: {len(hulls)}  tiles: {len(items) * 2}")
    print(f"contact sheet: {sheet_path} ({sheet.size[0]}x{sheet.size[1]})")


if __name__ == "__main__":
    main()
