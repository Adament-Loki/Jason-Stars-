#!/usr/bin/env python3
"""Validate the scale42 library. Usage: python3 validate_scale42.py [dir]   (needs jsonschema)
Exit 0 = valid, 1 = problems."""
import json, sys
from collections import Counter, defaultdict
from pathlib import Path
from jsonschema import Draft202012Validator

root = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parent
FIELDS = ["energy", "weapons", "propulsion", "construction", "electronics", "biotechnology", "miniaturization", "planetary"]
CATEGORY_DIR = {"Armor": "armor", "Shield": "shield", "BeamWeapon": "beam-weapon", "Torpedo": "torpedo", "Bomb": "bomb",
                "Engine": "engine", "Scanner": "scanner", "Electrical": "electrical", "Mechanical": "mechanical",
                "MineLayer": "mine-layer", "MineRobot": "mine-robot", "Orbital": "orbital",
                "PlanetaryDefense": "planetary-defense", "PlanetaryScanner": "planetary-scanner",
                "Terraforming": "terraforming", "Planetary": "planetary"}
problems, warnings = [], []
LAYOUT_TOLERANCE = 0.03

def boxes_overlap(a, b, tol=LAYOUT_TOLERANCE):
    """True when two centre-anchored rectangles overlap by more than tol cells."""
    dx = (a[2] + b[2]) / 2 - abs(a[0] - b[0])
    dy = (a[3] + b[3]) / 2 - abs(a[1] - b[1])
    return dx > tol and dy > tol

def circle_overlaps_tile(cx, cy, radius, sx, sy, tol=LAYOUT_TOLERANCE):
    nearest_x = min(max(cx, sx - 0.5), sx + 0.5)
    nearest_y = min(max(cy, sy - 0.5), sy + 0.5)
    limit = radius - tol
    if limit <= 0:
        return False
    dx = cx - nearest_x
    dy = cy - nearest_y
    return dx * dx + dy * dy < limit * limit

def check_layout(hull, problems):
    layout = hull.get("layout")
    slots = hull.get("slots") or []
    if not isinstance(layout, dict):
        problems.append(f"{hull['id']}: missing layout")
        return
    positions = layout.get("slotPositions")
    if not isinstance(positions, list) or len(positions) != len(slots):
        problems.append(f"{hull['id']}: layout.slotPositions must match slots ({len(slots)})")
        return
    tiles = []
    for index, (slot, point) in enumerate(zip(slots, positions)):
        if slot.get("type") == "Engine" and slot.get("required") is not True:
            problems.append(f"{hull['id']}: Engine slot {index} must be required")
        if slot.get("type") == "ManeuverEngine" and slot.get("required") is True:
            problems.append(f"{hull['id']}: ManeuverEngine slot {index} must stay optional")
        tiles.append((point["x"], point["y"], 1, 1))
    for i, a in enumerate(tiles):
        for b in tiles[i + 1:]:
            if boxes_overlap(a, b):
                problems.append(f"{hull['id']}: slot tiles overlap ({a[0]},{a[1]}) and ({b[0]},{b[1]})")
    for key in ("cargo", "spaceDock"):
        rect = layout.get(key)
        if not isinstance(rect, dict):
            continue
        # Cargo and dock graphics are centred on their point, same as a slot tile.
        # They may touch a tile edge. They fail when a slot centre sits inside them.
        if rect.get("round") is True and key == "spaceDock":
            radius = min(rect["w"], rect["h"]) / 2 - LAYOUT_TOLERANCE
            for point in tiles:
                dx = point[0] - rect["x"]
                dy = point[1] - rect["y"]
                if radius > 0 and dx * dx + dy * dy < radius * radius:
                    problems.append(f"{hull['id']}: space dock covers a slot")
                    break
            continue
        half_w = rect["w"] / 2 - LAYOUT_TOLERANCE
        half_h = rect["h"] / 2 - LAYOUT_TOLERANCE
        for point in tiles:
            if abs(point[0] - rect["x"]) < half_w and abs(point[1] - rect["y"]) < half_h:
                problems.append(f"{hull['id']}: {key} covers a slot")
                break

def check_design_config(root, problems):
    path = root / "design.config.json"
    if not path.exists():
        problems.append("design.config.json missing")
        return
    doc = json.loads(path.read_text(encoding="utf-8"))
    required = [
        "maxShipDesigns", "maxStarbaseDesigns", "nameMaxLength", "deleteDestroysShips",
        "starbaseComponentCostFactor", "starbaseHullRefundFactor", "movementModel", "movement", "beamBonusCap",
        "jammerCap", "jammerMulti", "cloakModel", "tachyon", "ratingMovementNeutral",
        "sandbox", "featureFlags", "raceModifiers",
    ]
    for key in required:
        if key not in doc:
            problems.append(f"design.config.json: missing {key}")
    if doc.get("movementModel") not in ("repo", "stars"):
        problems.append("design.config.json: movementModel must be repo or stars")
    if doc.get("cloakModel") not in ("units", "percentSum"):
        problems.append("design.config.json: cloakModel must be units or percentSum")
    if doc.get("featureFlags", {}).get("FEATURE_BALANCE_SANDBOX") is not False:
        problems.append("design.config.json: FEATURE_BALANCE_SANDBOX must default false")

cs = json.loads((root / "schema/component.schema.json").read_text())
hs = json.loads((root / "schema/hull.schema.json").read_text())
cv, hv = Draft202012Validator(cs), Draft202012Validator(hs)
slot_types = json.loads((root / "slot-types.json").read_text())["slotTypes"]
costs = json.loads((root / "research-costs.json").read_text())

comps, hulls = {}, {}
paths = {}
for p in sorted((root / "components").rglob("*.json")):
    d = json.loads(p.read_text(encoding="utf-8"))
    for e in sorted(cv.iter_errors(d), key=lambda e: list(e.absolute_path)):
        problems.append(f"{p.relative_to(root)}: {'/'.join(map(str, e.absolute_path)) or '(item)'}: {e.message[:140]}")
    if p.stem != d.get("id"): problems.append(f"{p.relative_to(root)}: file name != id {d.get('id')}")
    want = "combined" if d.get("constituents") else CATEGORY_DIR.get(d.get("category"), "?")
    if p.parent.name != want: problems.append(f"{p.relative_to(root)}: folder should be {want}")
    if d["id"] in comps or d["id"] in hulls: problems.append(f"duplicate id {d['id']}")
    comps[d["id"]] = d; paths[d["id"]] = p
for p in sorted((root / "hulls").glob("*.json")):
    d = json.loads(p.read_text(encoding="utf-8"))
    for e in sorted(hv.iter_errors(d), key=lambda e: list(e.absolute_path)):
        problems.append(f"{p.relative_to(root)}: {'/'.join(map(str, e.absolute_path)) or '(item)'}: {e.message[:140]}")
    if p.stem != d.get("id"): problems.append(f"{p.relative_to(root)}: file name != id {d.get('id')}")
    if d["id"] in comps or d["id"] in hulls: problems.append(f"duplicate id {d['id']}")
    hulls[d["id"]] = d

# ---- references and rules ----
for c in comps.values():
    for h in c.get("allowedHulls", []) + c.get("bannedHulls", []):
        if h not in hulls: problems.append(f"{c['id']}: unknown hull id {h}")
    for x in c.get("constituents", []):
        if x not in comps: problems.append(f"{c['id']}: unknown constituent {x}")
        else:
            for f in FIELDS:
                if c["techLevel"][f] < comps[x]["techLevel"][f]:
                    problems.append(f"{c['id']}: combined part needs {f} {c['techLevel'][f]} < constituent {x} {comps[x]['techLevel'][f]}")
    if set(c["requiresPRT"]) & set(c["bannedPRT"]) or set(c["requiresLRT"]) & set(c["bannedLRT"]):
        problems.append(f"{c['id']}: trait both required and banned")
    if c["image"] != f"images/components/{c['id']}.png": problems.append(f"{c['id']}: image path")
    if c["category"] == "Engine":
        role = c.get("engineRole")
        if role not in ("travel", "maneuver"): problems.append(f"{c['id']}: engine without engineRole")
        if role == "maneuver" and c["slotType"] != "ManeuverEngine": problems.append(f"{c['id']}: maneuver engine in wrong slot type")
        if role == "travel" and c["slotType"] != "Engine": problems.append(f"{c['id']}: travel engine in wrong slot type")
        if c["stats"].get("ramScoop") and c.get("minHullSizeRank", 0) < 3 and not c.get("allowedHulls"):
            problems.append(f"{c['id']}: ram scoop must set minHullSizeRank >= 3")
    elif c.get("engineRole"):
        problems.append(f"{c['id']}: engineRole on a non-engine")
for h in hulls.values():
    if set(h["requiresPRT"]) & set(h["bannedPRT"]): problems.append(f"{h['id']}: trait both required and banned")
    if h["image"] != f"images/hulls/{h['id']}.png": problems.append(f"{h['id']}: image path")
    n_man = 0
    for s in h["slots"]:
        if s["type"] not in slot_types: problems.append(f"{h['id']}: slot type {s['type']} unknown")
        if s["type"] == "ManeuverEngine": n_man += s["count"]
    if h["category"] == "ShipHull":
        if "sizeRank" not in h: problems.append(f"{h['id']}: ship hull without sizeRank")
        wants = h.get("maneuverEngineSlot") is True or h.get("sizeClass") == "capital"
        if h.get("sizeClass") == "capital" and h.get("maneuverEngineSlot") is not True:
            problems.append(f"{h['id']}: capital-size hull must set maneuverEngineSlot=true")
        if wants:
            if n_man != 1: problems.append(f"{h['id']}: hull with a battle engine slot needs exactly 1 ManeuverEngine slot")
            if not any(s["type"] == "Engine" for s in h["slots"]): problems.append(f"{h['id']}: hull with a battle engine slot lost its travel Engine slots")
        elif n_man:
            problems.append(f"{h['id']}: ManeuverEngine slot on a hull that is not a capital / battle-engine ship")
    check_layout(h, problems)

# ---- PRT policy, techByPRT, MT, invented ----
GAME_PRTS = ["HE", "AR", "JoAT", "IL", "WM"]
prt_gates = {i: (v["requiresPRT"], v["bannedPRT"]) for i, v in {**comps, **hulls}.items() if v["requiresPRT"] or v["bannedPRT"]}
for i, (rq, bn) in prt_gates.items():
    cat = {**comps, **hulls}[i]["category"]
    if cat != "Engine": problems.append(f"{i}: PRT gate on a non-engine ({rq or bn}); policy allows PRT gates on engines only")
    for code in rq + bn:
        if code not in GAME_PRTS: problems.append(f"{i}: unknown PRT code {code}")
n_by_prt = 0
for i, v in {**comps, **hulls}.items():
    for prt, ov in v.get("techByPRT", {}).items():
        n_by_prt += 1
        if prt not in GAME_PRTS: problems.append(f"{i}: techByPRT key {prt} is not a game PRT")
        for f, lv in ov.items():
            if f not in FIELDS: problems.append(f"{i}: techByPRT[{prt}] unknown field {f}")
            elif v["techLevel"][f] == 0: problems.append(f"{i}: techByPRT[{prt}].{f} overrides a field with no default requirement")
            elif lv == v["techLevel"][f]: warnings.append(f"{i}: techByPRT[{prt}].{f} equals the default (redundant)")
            elif not 0 <= lv <= 42: problems.append(f"{i}: techByPRT[{prt}].{f} out of range")
for i, v in {**comps, **hulls}.items():
    if v.get("origin") == "invented" and v.get("verified") is not False: problems.append(f"{i}: invented items must be verified=false")
    if v.get("origin") not in ("stars-derived", "invented", "custom"): problems.append(f"{i}: missing origin")
    if v.get("mtOnly") is not False and v.get("mtOnly") is not True: problems.append(f"{i}: mtOnly must be a boolean (default false)")
    if v.get("mtOnly") and v.get("acquisition") != "mysteryTrader": warnings.append(f"{i}: mtOnly=true on a non-Mystery-Trader part")
cfgp = root / "research.config.json"
cfg = json.loads(cfgp.read_text()) if cfgp.exists() else None
if cfg is None: problems.append("research.config.json missing")
else:
    gr = cfg["generalizedResearch"]
    tot = gr["grPrimaryPct"] + 7 * gr["grOtherPct"]
    if tot != 100 and not gr["grNormalizeTo100"]: problems.append(f"GR shares sum to {tot} and grNormalizeTo100 is false")
    if not isinstance(cfg.get("mysteryTraderOnly"), bool): problems.append("config.mysteryTraderOnly must be boolean")
    if cfg["featureFlags"].get("FEATURE_TECH_EDITOR") is not False: problems.append("FEATURE_TECH_EDITOR must default to false")
    if cfg["propulsion"]["heFreePropulsion"] != 0: problems.append("HE free propulsion must be 0")
    if cfg["propulsion"]["startingEngineId"] not in comps: problems.append("starting engine id unknown")
check_design_config(root, problems)

# ---- per-field per-level unlock counts ----
items = {**comps, **hulls}
per = {f: Counter(i["techLevel"][f] for i in items.values() if i["techLevel"][f] > 0) for f in FIELDS}
for f in FIELDS:
    for lvl, n in sorted(per[f].items()):
        if n > 3: problems.append(f"{f} level {lvl}: {n} unlocks (max 3)")

# ---- every field must reach 42 and have unlocks through the 30s and 40s ----
for f in FIELDS:
    top = max(i["techLevel"][f] for i in items.values())
    late = sorted(l for l in per[f] if l >= 30)
    if top < 40: problems.append(f"{f}: highest unlock is level {top} (need >= 40)")
    if len(late) < 6: problems.append(f"{f}: only {len(late)} distinct unlock levels in 30-42 (need >= 6)")
    if not any(l >= 40 for l in late): problems.append(f"{f}: nothing unlocks at 40+")

# ---- cost table ----
base = costs["baseCost"]
if len(base) != 43 or base[0] != 0 or costs["maxLevel"] != 42: problems.append("cost table must have levels 0..42")
if any(b <= a for a, b in zip(base[1:], base[2:])): problems.append("base costs not strictly increasing")
stars = 677390
ratio = sum(base[1:]) / stars
if not 1.70 <= ratio <= 1.80: problems.append(f"base cost ratio {ratio:.4f} outside 1.70-1.80")
if abs(ratio - 1.75) > 0.001: problems.append(f"base cost ratio {ratio:.5f} not within 0.001 of 1.75")
if costs["cumulative"][-1] != sum(base[1:]): problems.append("cumulative total mismatch")

# ---- report ----
print(f"components: {len(comps)}   hulls: {len(hulls)}   files: {len(comps) + len(hulls)}")
for d in sorted({p.parent.name for p in paths.values()}):
    print(f"  components/{d:18} {sum(1 for p in paths.values() if p.parent.name == d)}")
print(f"  hulls/ ship {sum(1 for h in hulls.values() if h['category']=='ShipHull')}, starbase {sum(1 for h in hulls.values() if h['category']=='StarbaseHull')}")
print("techSource:", dict(Counter(i.get('techSource') for i in items.values())))
unv = [i["id"] for i in items.values() if not i.get("verified", True)]
print(f"verified: {len(items) - len(unv)} / {len(items)}; verified=false: {len(unv)}")
print("needsReview:", [i for i, v in items.items() if v.get("needsReview")])
print(f"PRT gates kept: {len(prt_gates)} {dict(prt_gates)}; techByPRT overrides: {n_by_prt}; mtOnly=true: {sum(1 for i in items.values() if i.get('mtOnly'))}; mysteryTrader parts: {sum(1 for i in items.values() if i.get('acquisition') == 'mysteryTrader')}")
print("origin:", dict(Counter(i.get('origin') for i in items.values())))
print("unlock levels >= 30 per field:", {f: len([l for l in per[f] if l >= 30]) for f in FIELDS})
print("max unlocks per field level:", {f: max(per[f].values()) for f in FIELDS})
print("highest level used:", {f: max(i['techLevel'][f] for i in items.values()) for f in FIELDS})
print(f"cost table: levels 1-42 base sum {sum(base[1:]):,} vs target {costs['targetBaseCostSum']:,} (Stars 1-26 sum {stars:,}); ratio {ratio:.6f}; with +10 fee one field {costs['oneFieldWithFee']:,} / {costs['starsOneFieldWithFee26']:,} = {costs['ratioWithFee']:.6f}")
if warnings: print(f"\n{len(warnings)} warning(s):"); [print(" -", w) for w in warnings[:20]]
if problems:
    print(f"\n{len(problems)} PROBLEM(S):"); [print(" -", p) for p in problems[:60]]; sys.exit(1)
print("\nOK: scale42 library valid.")
