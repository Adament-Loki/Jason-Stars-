#!/usr/bin/env python3
"""Copy docs/specs/hull-layouts.seed.json onto tech-tree/scale42/hulls/*.json.

Idempotent. Slot order in the seed must match the hull file. Engine slots stay
required; every other slot stays optional. Positions live on layout.slotPositions
in the same order as slots.
"""
import json
import sys
from pathlib import Path

root = Path(__file__).resolve().parent
repo = root.parents[1]
seed_path = repo / "docs" / "specs" / "hull-layouts.seed.json"


def rect(entry, position_key, size_key, circle_key=None):
    position = entry.get(position_key)
    size = entry.get(size_key)
    if position is None and size is None:
        return None
    if not isinstance(position, dict) or not isinstance(size, dict):
        raise SystemExit(f"{entry.get('id', '?')}: {position_key}/{size_key} must both be objects")
    block = {"x": position["x"], "y": position["y"], "w": size["x"], "h": size["y"]}
    if circle_key and entry.get(circle_key) is True:
        block["round"] = True
    return block


def main():
    seed = json.loads(seed_path.read_text(encoding="utf-8"))
    layouts = seed.get("hulls") if isinstance(seed.get("hulls"), dict) else seed
    if not isinstance(layouts, dict):
        raise SystemExit("seed has no hull map")
    hull_dir = root / "hulls"
    files = sorted(hull_dir.glob("*.json"))
    if len(files) != len(layouts):
        raise SystemExit(f"seed has {len(layouts)} hulls, directory has {len(files)}")
    missing = [path.stem for path in files if path.stem not in layouts]
    extra = sorted(set(layouts) - {path.stem for path in files})
    if missing or extra:
        raise SystemExit(f"seed/file mismatch missing={missing} extra={extra}")

    for path in files:
        hull = json.loads(path.read_text(encoding="utf-8"))
        entry = layouts[path.stem]
        seed_slots = entry["slots"]
        if len(seed_slots) != len(hull["slots"]):
            raise SystemExit(f"{path.stem}: seed {len(seed_slots)} slots, file {len(hull['slots'])}")
        positions = []
        for index, (slot, seeded) in enumerate(zip(hull["slots"], seed_slots)):
            if seeded.get("index", index) != index:
                raise SystemExit(f"{path.stem}: seed slot index {seeded.get('index')} != {index}")
            if seeded["type"] != slot["type"] or seeded["count"] != slot["count"]:
                raise SystemExit(
                    f"{path.stem} slot {index}: seed {seeded['type']}x{seeded['count']} != file {slot['type']}x{slot['count']}"
                )
            if seeded.get("required") is True:
                slot["required"] = True
            else:
                slot.pop("required", None)
            positions.append({"x": seeded["x"], "y": seeded["y"]})
        raw_source = str(entry.get("positionsSource", ""))
        layout = {
            "unit": "cell",
            "slotPositions": positions,
            "source": "invented" if raw_source.startswith("invented") else "craig-stars",
        }
        cargo = rect(entry, "cargoSlotPosition", "cargoSlotSize")
        dock = rect(entry, "spaceDockSlotPosition", "spaceDockSlotSize", "spaceDockSlotCircle")
        if cargo:
            layout["cargo"] = cargo
        if dock:
            layout["spaceDock"] = dock
        hull["layout"] = layout
        path.write_text(json.dumps(hull, indent=2) + "\n", encoding="utf-8")
    print(f"applied layouts to {len(files)} hulls")


if __name__ == "__main__":
    sys.exit(main() or 0)
