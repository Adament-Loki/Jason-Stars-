#!/usr/bin/env python3
"""Render the hand-written generic sigil SVGs to PNG masters and tiles.

Renderer: CairoSVG (cairo) rasterizes each SVG to a 1024×1024 RGBA PNG.
Pillow then downscales that master with Lanczos to 128, 64, 32, and 16.

The twenty SVGs in art/generic-sigils/ are the source. This script does not
draw them and does not call an image service. Re-running it replaces
generic-01..generic-20 only. The race-01..race-25 portraits and sigils and
the existing manifest items stay as they are.
"""
from __future__ import annotations

import argparse
import json
import math
import re
from pathlib import Path

import cairosvg
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[3]
ART = ROOT / "race-icons" / "art"
IMAGES = ROOT / "race-icons" / "images"
SVG_DIR = ART / "generic-sigils"
MASTER_DIR = ART / "sigils"
COUNT = 20
INDEX_START = 25
SIZES = (128, 64, 32, 16)
HEX = re.compile(r"#[0-9A-Fa-f]{6}")

NAMES = {
    "generic-01": "smiling star",
    "generic-02": "ringed planet",
    "generic-03": "comet",
    "generic-04": "rocket",
    "generic-05": "crescent moon",
    "generic-06": "spiral galaxy",
    "generic-07": "atom",
    "generic-08": "crystal cluster",
    "generic-09": "gear",
    "generic-10": "anchor",
    "generic-11": "lightning bolt",
    "generic-12": "flame",
    "generic-13": "leaf",
    "generic-14": "paw print",
    "generic-15": "eye",
    "generic-16": "shield",
    "generic-17": "crown",
    "generic-18": "key",
    "generic-19": "hourglass",
    "generic-20": "wave",
}

DARK = (12, 18, 30)
LIGHT = (247, 244, 238)
INK = (232, 238, 248)
MUTED = (90, 100, 120)


def ids():
    return [f"generic-{i:02d}" for i in range(1, COUNT + 1)]


def palette_of(svg_text: str) -> list[str]:
    found: list[str] = []
    for match in HEX.findall(svg_text):
        ink = match.upper()
        if ink not in found:
            found.append(ink)
    return found


def render_master(sid: str) -> Image.Image:
    svg = SVG_DIR / f"{sid}.svg"
    png = cairosvg.svg2png(url=str(svg), output_width=1024, output_height=1024)
    master = MASTER_DIR / f"{sid}.png"
    master.write_bytes(png)
    image = Image.open(master).convert("RGBA")
    if image.size != (1024, 1024):
        raise SystemExit(f"{sid} master is {image.size}, expected 1024×1024")
    return image


def write_tiles(sid: str, image: Image.Image) -> None:
    for size in SIZES:
        tile = image.resize((size, size), Image.Resampling.LANCZOS)
        if size == 64:
            dest = IMAGES / "sigils" / f"{sid}.png"
        else:
            dest = IMAGES / "sigils" / str(size) / f"{sid}.png"
        dest.parent.mkdir(parents=True, exist_ok=True)
        tile.save(dest, "PNG")


def update_manifest(records: list[dict]) -> None:
    path = IMAGES / "manifest.json"
    data = json.loads(path.read_text())
    items = data["items"]
    if len(items) != 25 or [item["id"] for item in items] != [f"race-{i:02d}" for i in range(1, 26)]:
        raise SystemExit("manifest items are not the original 25 race pairs; refusing to rewrite")
    data["genericSigils"] = {
        "count": COUNT,
        "indexStart": INDEX_START,
        "indexEnd": INDEX_START + COUNT - 1,
        "note": "Hand-written SVG symbols, rasterized by art/tools/build_generic_sigils.py with CairoSVG. Sigil picker only. Not portraits and not AI-rendered.",
        "items": records,
    }
    path.write_text(json.dumps(data, indent=2) + "\n")
    written = json.loads(path.read_text())
    if written["items"] != items:
        raise SystemExit("manifest items changed")


def alpha_stats(image: Image.Image) -> tuple[int, int]:
    hist = image.getchannel("A").histogram()
    low = next(index for index, count in enumerate(hist) if count)
    high = 255 - next(index for index, count in enumerate(reversed(hist)) if count)
    return low, high


def review_sheet(tiles: dict[str, dict[int, Image.Image]], dest: Path) -> None:
    font_path = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
    font_bold = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
    label = ImageFont.truetype(font_path, 18)
    title = ImageFont.truetype(font_bold, 28)
    cols = 5
    rows = math.ceil(COUNT / cols)
    cell_w = 210
    cell_h = 250
    pad = 28
    header = 88

    def panel(bg: tuple[int, int, int], ink: tuple[int, int, int]) -> Image.Image:
        width = pad * 2 + cols * cell_w
        height = header + rows * cell_h + pad
        sheet = Image.new("RGB", (width, height), bg)
        draw = ImageDraw.Draw(sheet)
        draw.text((pad, 22), "Generic sigils", font=title, fill=ink)
        draw.text((pad, 56), "128, 64, 32, and 16. Indices 25–44.", font=label, fill=ink)
        for i, sid in enumerate(ids()):
            x = pad + (i % cols) * cell_w
            y = header + (i // cols) * cell_h
            cursor_x = x + 8
            cursor_y = y
            for size in (128, 64, 32, 16):
                sheet.paste(tiles[sid][size], (cursor_x, cursor_y), tiles[sid][size])
                if size == 128:
                    cursor_y += size + 8
                    cursor_x = x + 8
                else:
                    cursor_x += size + 8
            draw.text((x + 8, y + 128 + 64 + 16), f"{INDEX_START + i}  {NAMES[sid]}", font=label, fill=ink)
        return sheet

    dark = panel(DARK, INK)
    light = panel(LIGHT, (24, 28, 36))
    gap = 16
    combined = Image.new("RGB", (dark.width, dark.height + gap + light.height), (0, 0, 0))
    combined.paste(dark, (0, 0))
    combined.paste(light, (0, dark.height + gap))
    dest.parent.mkdir(parents=True, exist_ok=True)
    combined.save(dest, "PNG")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--sheet", type=Path, help="Write the dark and light review sheet to this path")
    args = parser.parse_args()
    records = []
    tiles: dict[str, dict[int, Image.Image]] = {}
    for offset, sid in enumerate(ids()):
        svg_text = (SVG_DIR / f"{sid}.svg").read_text()
        image = render_master(sid)
        low, high = alpha_stats(image)
        if low > 0 or high < 255:
            raise SystemExit(f"{sid} alpha range is {low}..{high}; expected a transparent ground and solid ink")
        write_tiles(sid, image)
        tiles[sid] = {size: image.resize((size, size), Image.Resampling.LANCZOS) for size in SIZES}
        records.append(
            {
                "id": sid,
                "index": INDEX_START + offset,
                "name": NAMES[sid],
                "source": f"art/generic-sigils/{sid}.svg",
                "master": f"art/sigils/{sid}.png",
                "image": f"images/sigils/{sid}.png",
                "image128": f"images/sigils/128/{sid}.png",
                "image32": f"images/sigils/32/{sid}.png",
                "image16": f"images/sigils/16/{sid}.png",
                "palette": palette_of(svg_text),
            }
        )
    update_manifest(records)
    if args.sheet:
        review_sheet(tiles, args.sheet)
        print(f"sheet {args.sheet}")
    print(f"rendered {COUNT} generic sigils with CairoSVG")


if __name__ == "__main__":
    main()
