#!/usr/bin/env python3
"""Build scale42/ (one JSON file per component and hull, 42 levels x 8 fields).

Inputs
  ../scale50/components.json, hulls.json     scale50 data (levels 0-50, 8 fields)
  source/_edited-converted.docx              Jason's edited Tech-Tree-1-50 (ODT converted to docx)
Pipeline
  1. parse Jason's cell edits (tech levels, PRT cell, description) -- authoritative
  2. fit a per-field monotone curve scale50 -> Jason's levels from the items he edited
     and use it for items he did not reach (flagged techSource=extrapolated)
  3. multiply by 42/50, round, then de-cluster so <=3 items unlock per field level
  4. apply the engine rework, add engine/hull metadata, rebuild combined-part gates
  5. write components/<category>/<id>.json, hulls/<id>.json, research-costs.json,
     slot-types.json, meta.json, unlock-map.csv, doc-edits.json, doc-edits.md
Run:  python3 build_scale42.py
"""
from __future__ import annotations
import csv, copy, json, math, re, statistics, sys
from collections import Counter, defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import invented_parts

HERE = Path(__file__).resolve().parent
S50 = HERE.parent / "scale50"
EDITED = HERE / "source" / "_edited-converted.docx"
ORIGINAL_DOCX = HERE.parent / "Tech-Tree-1-50.docx"

FIELDS = ["energy", "weapons", "propulsion", "construction", "electronics",
          "biotechnology", "miniaturization", "planetary"]
FIELD_TITLE = {"energy": "Energy", "weapons": "Weapons", "propulsion": "Propulsion",
               "construction": "Construction", "electronics": "Electronics",
               "biotechnology": "Biotechnology", "miniaturization": "Miniaturization",
               "planetary": "Planetary/Orbital"}
CURVE_FIELDS = ["energy", "weapons", "propulsion", "construction", "biotechnology"]
NEW_MAX = 42
OLD_MAX = 50
FACTOR = NEW_MAX / OLD_MAX
MAX_PER_LEVEL = 3
GAME_PRTS = ["HE", "AR", "JoAT", "IL", "WM"]
# PRT policy (Jason, t55u): no PRT gates on any part, except engines. Only Settler's Delight (HE) is a gated engine.
KEEP_PRT_CATEGORIES = {"Engine"}
PRT_WORDS = ("Hyper Expansion|Super Stealth|War Monger|Space Demolition|Inner Strength|Interstellar Traveler|"
             "Alternate Reality|Claim Adjuster|Packet Physics|Jack of All Trades")
# description clean-up once the PRT gate is gone (ordered)
DESC_FIXES = [
    (r"\s*Not available to Alternate Reality\.", ""),
    (r"\s*(?:%s)(?: only)?[.;]\s*" % PRT_WORDS, " "),                       # "... Hyper Expansion only." / "Super Stealth only; "
    (r"^(?:%s)'s " % PRT_WORDS, "Orbital "),                                  # "Alternate Reality's colonizing module"
    (r"\b(?:%s) (shield|scanner|gatling beam|beam|bomb|part)\b" % PRT_WORDS, lambda m: m.group(1)),
]
STARS_BASE = [0, 50, 80, 130, 210, 340, 550, 890, 1440, 2330, 3770, 6100, 9870, 13850,
              18040, 22440, 27050, 31870, 36900, 42140, 47590, 53250, 59120, 65200,
              71490, 77990, 84700]
STARS_MAX = 26
TARGET_RATIO = 1.75
FEE = 10
CHEAP, EXPENSIVE = 0.5, 1.75

ALIAS = {"en": "energy", "engery": "energy", "energy": "energy",
         "wp": "weapons", "weapons": "weapons",
         "pr": "propulsion", "prop": "propulsion", "propulsion": "propulsion",
         "co": "construction", "construction": "construction",
         "el": "electronics", "elec": "electronics", "elect": "electronics",
         "electornics": "electronics", "electronics": "electronics",
         "bio": "biotechnology", "biotechnology": "biotechnology",
         "mini": "miniaturization", "miniaturization": "miniaturization",
         "po": "planetary", "planetary": "planetary"}

CATEGORY_DIR = {"Armor": "armor", "Shield": "shield", "BeamWeapon": "beam-weapon",
                "Torpedo": "torpedo", "Bomb": "bomb", "Engine": "engine", "Scanner": "scanner",
                "Electrical": "electrical", "Mechanical": "mechanical", "MineLayer": "mine-layer",
                "MineRobot": "mine-robot", "Orbital": "orbital",
                "PlanetaryDefense": "planetary-defense", "PlanetaryScanner": "planetary-scanner",
                "Terraforming": "terraforming", "Planetary": "planetary"}
CHAPTER_ORDER = ["Armor", "Shield", "BeamWeapon", "Torpedo", "Bomb", "Engine"]

# ---- hull metadata (engine rework) ------------------------------------------
SIZE_CLASS = {
    "small": ["scout", "frigate", "mini-colony-ship", "colony-ship", "small-freighter",
              "midget-miner", "mini-mine-layer", "fuel-transport", "mini-bomber"],
    "medium": ["destroyer", "privateer", "mini-miner", "medium-freighter", "mini-morph",
               "b-17-bomber", "stealth-bomber"],
    "cruiser": ["cruiser", "rogue", "miner", "maxi-miner", "ultra-miner", "large-freighter",
                "super-fuel-xport", "meta-morph"],
    "large": ["super-freighter", "b-52-bomber", "galleon", "super-mine-layer"],
    "capital": ["battle-cruiser", "battleship", "dreadnought", "nubian"],
}
# Hulls that get a ManeuverEngine (battle) slot. Capital-size warships always do.
# Jason (t56u) also named Meta Morph and Galleon, which keep their smaller sizeClass
# (Pathfinder rules and battleSpeedBase stay tied to physical size; ram scoops use an allow-list).
# "Nebula" in that list is the Nubian. Leviathan is the invented capital warship.
# Freighters, miners, utility, bombers and mid-size warships are not in this set.
MANEUVER_HULLS = {
    "battle-cruiser", "battleship", "dreadnought", "nubian",
    "galleon", "meta-morph", "leviathan",
}
SIZE_RANK = {"small": 1, "medium": 2, "cruiser": 3, "large": 4, "capital": 5}
BATTLE_SPEED_BASE = {"small": 3, "medium": 3, "cruiser": 2, "large": 2, "capital": 1}
SMALL_ENGINE_MAX_RANK = 2  # Pathfinder Drive: small and medium hulls only


def load(p: Path):
    return json.loads(p.read_text(encoding="utf-8"))


def norm(s: str) -> str:
    return re.sub(r"\s+", " ", (s or "").replace("\u00a0", " ")).strip()


def zero_tech() -> dict:
    return {f: 0 for f in FIELDS}


# =============================== 1. parse edits ===============================
def parse_tech(text: str):
    """Return (levels, unresolved) from text like 'Co 16, El 7, Mini 5'."""
    t = norm(text)
    if t.lower() == "none" or not t:
        return {}, []
    lv, unres = {}, []
    for name, val in re.findall(r"([A-Za-z]+)\s*(\d+\??|\?)", t):
        f = ALIAS.get(name.lower())
        if not f:
            raise ValueError(f"unknown field token {name!r} in {text!r}")
        if val.endswith("?"):
            unres.append(f)
        else:
            lv[f] = int(val)
    return lv, unres


# items whose edited cell is not cleanly parseable: explicit interpretation
MANUAL_TECH = {
    # cell: "Mini 20, En ? Co 25 En 40, Co 31, El 29, Bio 17"  (Mini 20 and Co 25 are the new
    # values; En is '?'; the tail is the old text left in place) -> El/Bio left unresolved.
    "mega-poly-shell": ({"miniaturization": 20, "construction": 25},
                        ["energy", "electronics", "biotechnology"]),
}
TYPO_FIX = {"minituraization": "miniaturization"}


def read_doc_tables(path: Path):
    from docx import Document
    d = Document(str(path))
    out = []
    for t in d.tables:
        hdr = [norm(c.text) for c in t.rows[0].cells]
        if hdr and hdr[0] == "Name":
            out.append([[norm(c.text) for c in r.cells] for r in t.rows[1:]])
    return out


def parse_edits(by_name: dict):
    orig = read_doc_tables(ORIGINAL_DOCX)
    edit = read_doc_tables(EDITED)
    assert len(orig) == len(edit)
    edits, cell_diffs = {}, []
    for ti, (ta, tb) in enumerate(zip(orig, edit)):
        assert len(ta) == len(tb)
        for ra, rb in zip(ta, tb):
            name = ra[0].rstrip("*")
            assert rb[0].rstrip("*") == name, (ra[0], rb[0])
            changed = [i for i in range(5) if ra[i] != rb[i]]
            for ci in changed:
                cell_diffs.append({"chapterTable": ti, "item": name, "column":
                                   ["Name", "Required tech", "PRT / LRT", "Key stats", "Description"][ci],
                                   "was": ra[ci], "now": rb[ci]})
            if changed:
                it = by_name[name]
                e = {"id": it["id"], "name": name, "columns": changed}
                if 1 in changed:
                    if it["id"] in MANUAL_TECH:
                        lv, un = MANUAL_TECH[it["id"]]
                    else:
                        lv, un = parse_tech(rb[1])
                    e["tech"], e["unresolved"] = lv, un
                    e["rawTechCell"] = rb[1]
                if 2 in changed:
                    e["prtCellNow"] = rb[2]
                    e["prtCellWas"] = ra[2]
                if 4 in changed:
                    e["descriptionNow"] = rb[4]
                    e["descriptionWas"] = ra[4]
                edits[it["id"]] = e
    return edits, cell_diffs


# ======================= 2/3. curve, remap, de-cluster ========================
def pav(points):
    """Pool-adjacent-violators: monotone non-decreasing fit on [(x, y, w)] sorted by x."""
    blocks = [[x, y, w, 1] for x, y, w in points]  # x-sum, y*w-sum handled below
    blocks = [{"xs": [x], "y": y, "w": w} for x, y, w in points]
    out = []
    for b in blocks:
        out.append(b)
        while len(out) > 1 and out[-2]["y"] > out[-1]["y"]:
            b2, b1 = out.pop(), out.pop()
            w = b1["w"] + b2["w"]
            out.append({"xs": b1["xs"] + b2["xs"], "y": (b1["y"] * b1["w"] + b2["y"] * b2["w"]) / w, "w": w})
    res = []
    for b in out:
        for x in b["xs"]:
            res.append((x, b["y"]))
    return res


def fit_curve(pairs):
    """pairs: list of (old, his). Returns f(old)->float, monotone piecewise-linear through (0,0)."""
    g = defaultdict(list)
    for o, n in pairs:
        g[o].append(n)
    pts = sorted((o, statistics.mean(v), len(v)) for o, v in g.items())
    fit = pav(pts)
    knots = [(0.0, 0.0)] + [(float(x), float(y)) for x, y in fit]
    # strictly increasing x
    dedup = []
    for x, y in knots:
        if dedup and x == dedup[-1][0]:
            continue
        dedup.append((x, y))
    knots = dedup
    if len(knots) < 2:
        return lambda x: x
    last_slope = (knots[-1][1] - knots[-2][1]) / (knots[-1][0] - knots[-2][0])
    last_slope = max(last_slope, 0.0)

    def f(x):
        if x <= 0:
            return 0.0
        for (x0, y0), (x1, y1) in zip(knots, knots[1:]):
            if x <= x1:
                return y0 + (y1 - y0) * (x - x0) / (x1 - x0)
        return knots[-1][1] + last_slope * (x - knots[-1][0])
    f.knots = knots
    return f


def spread(entries, cap=MAX_PER_LEVEL, maxlvl=NEW_MAX):
    """entries: list of (key, target). Returns {key: level}, order preserving, <=cap per level."""
    ordered = sorted(entries, key=lambda e: (e[1], e[2] if len(e) > 2 else 0, str(e[0])))
    def forward():
        counts = defaultdict(int); out = {}; prev = 1
        for e in ordered:
            lvl = max(e[1], prev, 1)
            while counts[lvl] >= cap:
                lvl += 1
            counts[lvl] += 1; out[e[0]] = lvl; prev = lvl
        return out
    out = forward()
    if max(out.values(), default=0) <= maxlvl:
        return out
    counts = defaultdict(int); out = {}; prev = maxlvl
    for e in reversed(ordered):
        lvl = min(e[1], prev, maxlvl)
        while counts[lvl] >= cap:
            lvl -= 1
        if lvl < 1:
            raise RuntimeError("cannot pack field")
        counts[lvl] += 1; out[e[0]] = lvl; prev = lvl
    return out


# ================================ cost table ==================================
def interp_stars(k: int, n: int = NEW_MAX) -> float:
    x = 1.0 + (k - 1) * (STARS_MAX - 1) / (n - 1)
    if x >= STARS_MAX:
        return float(STARS_BASE[STARS_MAX])
    i = int(math.floor(x)); fr = x - i
    return STARS_BASE[i] + fr * (STARS_BASE[i + 1] - STARS_BASE[i])


def build_base():
    raw = [0.0] + [interp_stars(k) for k in range(1, NEW_MAX + 1)]
    target = TARGET_RATIO * sum(STARS_BASE[1:])
    scale = target / sum(raw[1:])
    new = [0] + [int(round(raw[k] * scale / 10.0) * 10) for k in range(1, NEW_MAX + 1)]
    new[NEW_MAX] += int(round((target - sum(new[1:])) / 10.0) * 10)
    return new, scale, target


def write_costs(path: Path):
    base, scale, target = build_base()
    stars_sum = sum(STARS_BASE[1:])
    one_field = sum(base[k] + FEE * (k - 1) for k in range(1, NEW_MAX + 1))
    stars_one = sum(STARS_BASE[k] + FEE * (k - 1) for k in range(1, STARS_MAX + 1))
    cum, c = [], 0
    for k in range(NEW_MAX + 1):
        c += base[k]; cum.append(c)
    doc = {
        "kind": "research-costs", "maxLevel": NEW_MAX, "fields": FIELDS,
        "formula": "cost(next=k) = (baseCost[k] + totalLevels * totalLevelFee) * costFactor [* 2 if Slow Tech]",
        "totalLevelFee": FEE, "costFactors": {"cheap": CHEAP, "normal": 1.0, "expensive": EXPENSIVE},
        "slowTechMultiplier": 2,
        "baseCost": base, "cumulative": cum,
        "baseCostSum": sum(base[1:]), "targetBaseCostSum": round(target, 1),
        "starsBaseCostSum26": stars_sum, "ratioBase": round(sum(base[1:]) / stars_sum, 6),
        "oneFieldWithFee": one_field, "starsOneFieldWithFee26": stars_one,
        "ratioWithFee": round(one_field / stars_one, 6),
        "construction": "k maps to Stars! level 1+(k-1)*25/41, linearly interpolated, scaled by "
                        f"{scale:.10f} so the sum is 1.75x the Stars! 1-26 sum, rounded to 10s, remainder folded into level 42",
    }
    path.write_text(json.dumps(doc, indent=2) + "\n", encoding="utf-8")
    return doc


# ================================ engine rework ===============================
def comp(id_, name, desc, category, slot, tech, cost, mass, stats, **extra):
    t = zero_tech(); t.update(tech)
    d = {"id": id_, "name": name, "description": desc, "category": category, "slotType": slot,
         "image": f"images/components/{id_}.png", "techLevel": t,
         "requiresPRT": [], "bannedPRT": [], "requiresLRT": [], "bannedLRT": [],
         "cost": dict(zip(["resources", "ironium", "boranium", "germanium"], cost)),
         "mass": mass, "stats": stats, "acquisition": "research", "verified": False,
         "unverifiedFields": ["design: scale42 engine rework (balance placeholder)"],
         "sources": ["scale42-engine-rework"]}
    d.update(extra)
    return d


NEW_ENGINES = [
    # tech levels are on Jason's 50-based scale and are scaled to 42 with everything else
    comp("cinder-drive", "Cinder Drive",
         "Basic starter engine. Acceptable to warp 4; above that it burns fuel very fast and risks breakdown past warp 6.",
         "Engine", "Engine", {}, [3, 3, 0, 1], 6,
         {"idealSpeed": 4, "freeSpeed": 1, "maxSafeSpeed": 6,
          "fuelUsage": [0, 0, 30, 120, 170, 420, 700, 1100, 1500, 1900, 2300], "ramScoop": False},
         engineRole="travel",
         notes=["Starting engine for every race. Deliberately far worse than Quick Jump 5 at every warp above 2."]),
    comp("pathfinder-drive", "Pathfinder Drive",
         "Cheap long-range engine for small and medium hulls only. Efficient to warp 6, so scouts and colony ships can still explore.",
         "Engine", "Engine", {"propulsion": 5}, [6, 4, 0, 1], 4,
         {"idealSpeed": 6, "freeSpeed": 3, "maxSafeSpeed": 8,
          "fuelUsage": [0, 0, 0, 0, 15, 40, 90, 300, 600, 900, 1200], "ramScoop": False},
         engineRole="travel", maxHullSizeRank=SMALL_ENGINE_MAX_RANK,
         notes=["Not a ram scoop. Restricted to hulls with sizeRank <= 2 (small, medium)."]),
    comp("vector-thruster", "Vector Thruster",
         "Maneuvering engine for capital hulls: +1 battle speed and no initiative bonus. Does not move the ship between stars.",
         "Engine", "ManeuverEngine", {"propulsion": 8, "energy": 5}, [10, 6, 0, 2], 10,
         {"battleSpeedBonus": 1, "initiativeBonus": 0}, engineRole="maneuver"),
    comp("ion-vector-drive", "Ion Vector Drive",
         "Maneuvering engine for capital hulls: +2 battle speed and +1 initiative.",
         "Engine", "ManeuverEngine", {"propulsion": 18, "energy": 14}, [22, 10, 2, 4], 14,
         {"battleSpeedBonus": 2, "initiativeBonus": 1}, engineRole="maneuver"),
    comp("plasma-vector-drive", "Plasma Vector Drive",
         "Maneuvering engine for capital hulls: +3 battle speed and +2 initiative.",
         "Engine", "ManeuverEngine", {"propulsion": 30, "energy": 26}, [40, 16, 6, 8], 20,
         {"battleSpeedBonus": 3, "initiativeBonus": 2}, engineRole="maneuver"),
]
RAM_IDS = ["radiating-hydro-ram-scoop", "sub-galactic-fuel-scoop", "trans-galactic-fuel-scoop",
           "trans-galactic-super-scoop", "trans-galactic-mizer-scoop", "galaxy-scoop"]
RAM_HULLS = ["battleship", "colossus-freighter", "dreadnought", "large-freighter", "leviathan",
             "medium-freighter", "nubian", "small-freighter", "super-freighter", "super-fuel-xport"]


def rework_existing_engines(comps: dict):
    for c in comps.values():
        if c["category"] == "Engine" and c["id"] not in {e["id"] for e in NEW_ENGINES}:
            c["engineRole"] = "travel"
    for rid in RAM_IDS:
        c = comps[rid]
        assert c["stats"]["ramScoop"] is True, rid
        c.pop("minHullSizeRank", None)
        c["allowedHulls"] = list(RAM_HULLS)
        c.setdefault("notes", []).append("scale42: ram scoops mount only on capital ships, cargo ships (freighters), and the Super-Fuel Xport.")
    qj = comps["quick-jump-5"]
    qj["description"] = "Early engine, a big step up from the Cinder Drive: best at warp 5, free to warp 1, no breakdown risk to warp 9."
    qj.setdefault("notes", []).append("scale42: now researched (about level 2) instead of a starting part; Cinder Drive is the starter.")
    fm = comps["fuel-mizer"]
    fm["description"] = "Fuel-saving engine tuned for warp 5. Free to warp 3, but costs more and weighs more than before; above warp 6 ordinary engines beat it. Requires Improved Fuel Efficiency."
    fm["mass"] = 8
    fm["cost"] = {"resources": 16, "ironium": 10, "boranium": 0, "germanium": 0}
    fm["stats"].update({"idealSpeed": 5, "freeSpeed": 3, "maxSafeSpeed": 8,
                        "fuelUsage": [0, 0, 0, 0, 20, 65, 150, 230, 330, 470, 560]})
    fm["verified"] = False
    fm["unverifiedFields"] = ["design: scale42 Fuel Mizer nerf (balance placeholder)"]
    fm.setdefault("notes", []).append(
        "scale42 nerf: mass 6->8, resources 11->16, iron 8->10, free warp 4->3, ideal 6->5, safe 9->8, fuel use 35/120/175/235/360/420 -> 20/65/150/230/330/470/560 (warp 4..10); still IFE only.")



def add_maneuver_slot(h: dict):
    """Convert one travel Engine count into a ManeuverEngine slot if the hull does not already have one."""
    converted = False
    if not any(s["type"] == "ManeuverEngine" for s in h["slots"]):
        for slot in h["slots"]:
            if slot["type"] == "Engine":
                assert slot["count"] >= 2, h["id"]
                slot["count"] -= 1
                h["slots"].insert(h["slots"].index(slot) + 1, {"type": "ManeuverEngine", "count": 1})
                converted = True
                break
        else:
            raise AssertionError(f"{h['id']} has no Engine slot to convert into a ManeuverEngine slot")
    marker = "ManeuverEngine (battle)"
    notes = h.setdefault("notes", [])
    if not any(marker in n for n in notes):
        if h.get("sizeClass") == "capital":
            why = "capital-size warship"
        else:
            why = "owner-named capital ship (keeps its physical size class)"
        if converted:
            detail = "one travel Engine slot was converted to a ManeuverEngine (battle) slot"
        else:
            detail = "designed with a ManeuverEngine (battle) slot"
        notes.append(
            f"scale42: {why}; {detail} (sets battle speed/initiative). A ship may leave the maneuver slot empty.")


def rework_hulls(hulls: dict):
    cls_of = {}
    for cls, ids in SIZE_CLASS.items():
        for i in ids:
            cls_of[i] = cls
    for h in hulls.values():
        if h["category"] != "ShipHull":
            continue
        cls = cls_of[h["id"]]
        h["sizeClass"] = cls
        h["sizeRank"] = SIZE_RANK[cls]
        h["stats"]["battleSpeedBase"] = BATTLE_SPEED_BASE[cls]
        # ManeuverEngine slots are applied later, after invented hulls are merged.


# ================================== main ======================================
def main():
    comps_src = load(S50 / "components.json")
    hulls_src = load(S50 / "hulls.json")
    comps = {c["id"]: copy.deepcopy(c) for c in comps_src["components"]}
    hulls = {h["id"]: copy.deepcopy(h) for h in hulls_src["hulls"]}
    items = {**comps, **hulls}
    by_name = {v["name"]: v for v in items.values()}
    old50 = {i: dict(v["techLevel"]) for i, v in items.items()}

    edits, cell_diffs = parse_edits(by_name)

    # ---- apply description / PRT edits (authoritative) ----
    review = defaultdict(list)
    for iid, e in edits.items():
        it = items[iid]
        if "descriptionNow" in e:
            d = e["descriptionNow"]
            for a, b in TYPO_FIX.items():
                d = d.replace(a, b)
            it["description"] = d
        if "prtCellNow" in e:
            now = e["prtCellNow"]
            if now == "":
                for k in ("requiresPRT", "bannedPRT"):
                    it[k] = []
                it.setdefault("notes", []).append("scale42: PRT requirement removed by Jason's edit of the Technology Browser doc.")
            elif now == "?":
                review[iid].append("PRT/acquisition cell was replaced with '?' in Jason's edit: read as 'no PRT gate' (all PRT gates are removed anyway) and Mystery Trader part kept (mtOnly=false)")
            else:
                raise ValueError(f"unexpected PRT cell {now!r} for {iid}")

    # ---- his levels (50-ish scale) ----
    his = {}      # id -> {field: float or int}
    source = {}   # id -> "edited-doc" | "extrapolated"
    unresolved = {}
    for iid, e in edits.items():
        if "tech" not in e:
            continue
        lv = {f: 0 for f in FIELDS}
        lv.update(e["tech"])
        his[iid] = lv
        unresolved[iid] = list(e["unresolved"])
        source[iid] = "edited-doc"

    # ---- curve fit per curve field, from resolved pairs ----
    MISSILES = {"jihad-missile", "juggernaut-missile", "doomsday-missile", "armageddon-missile"}
    pairs = {f: [] for f in FIELDS}
    for iid, lv in his.items():
        for f in FIELDS:
            if f in unresolved[iid]:
                continue
            o = old50[iid][f]
            n = lv[f]
            if o <= 0 or n <= 0:
                continue
            if iid == "fuel-mizer" and f == "propulsion":
                continue                 # deliberate nerf, not a rescale
            if iid in MISSILES and f == "propulsion":
                continue                 # capital missiles moved partly onto Miniaturization
            pairs[f].append((o, n))
    curves = {f: fit_curve(pairs[f]) for f in CURVE_FIELDS}
    known_el = {o: n for o, n in pairs["electronics"]}

    def his_value(iid, f):
        o = old50[iid][f]
        if o <= 0:
            return 0.0
        if f in CURVE_FIELDS:
            return curves[f](o)
        if f == "electronics" and o in known_el:
            return float(known_el[o])
        return float(o)   # electronics (no other data), miniaturization, planetary: identity on the 50 scale

    # new engines: his-scale levels given directly
    for ne in NEW_ENGINES:
        comps[ne["id"]] = ne
        items[ne["id"]] = ne
        old50[ne["id"]] = dict(ne["techLevel"])
        his[ne["id"]] = {f: float(ne["techLevel"][f]) for f in FIELDS}
        source[ne["id"]] = "new-engine-rework"
        unresolved[ne["id"]] = []

    for iid, it in items.items():
        if iid in his:
            # fill unresolved fields from the curve
            for f in unresolved[iid]:
                his[iid][f] = his_value(iid, f)
                review[iid].append(f"{FIELD_TITLE[f]} was '?' or left unedited in Jason's cell; used the fitted curve on the scale50 value {old50[iid][f]}")
            continue
        his[iid] = {f: his_value(iid, f) for f in FIELDS}
        source[iid] = "extrapolated"

    rework_existing_engines(comps)
    rework_hulls(hulls)

    # ---- PRT policy: strip every PRT gate except on engines; keep LRTs ----
    prt_log = {"removedItems": [], "removedGates": 0, "kept": []}
    for iid, it in items.items():
        gates = list(it["requiresPRT"]) + list(it["bannedPRT"])
        if not gates:
            continue
        if it["category"] in KEEP_PRT_CATEGORIES:
            prt_log["kept"].append({"id": iid, "requiresPRT": it["requiresPRT"], "bannedPRT": it["bannedPRT"]})
            continue
        prt_log["removedItems"].append({"id": iid, "requiresPRT": it["requiresPRT"], "bannedPRT": it["bannedPRT"]})
        prt_log["removedGates"] += len(gates)
        it["requiresPRT"], it["bannedPRT"] = [], []
        it.setdefault("notes", []).append(
            f"scale42: PRT gate removed (was requires {gates}); use techByPRT or a race rule to re-introduce it.")
    kept_ids = {k["id"] for k in prt_log["kept"]}
    for iid, it in items.items():
        if iid in kept_ids:
            continue
        d = it["description"]
        for pat, rep in DESC_FIXES:
            d = re.sub(pat, rep, d)
        d = re.sub(r"\s+", " ", d).strip()
        d = re.sub(r"(\. )([a-z])", lambda m: m.group(1) + m.group(2).upper(), d)
        d = re.sub(r"^([a-z])", lambda m: m.group(1).upper(), d)
        if not d.endswith((".", "!", "?")):
            d += "."
        it["description"] = d
        left = re.search(PRT_WORDS, d)
        assert not left, (iid, d)

    # ---- Mystery Trader parts: kept, researchable for now (mtOnly=false) ----
    for iid, it in items.items():
        it["mtOnly"] = False
        it["notes"] = [n for n in it.get("notes", []) if "cannot be researched" not in n.lower()]
        if it.get("acquisition") == "mysteryTrader":
            it["notes"].append("Mystery Trader part. Researchable for now (mtOnly=false). Set mtOnly=true, or config.mysteryTraderOnly=true, to make it non-researchable while keeping its tech requirements.")

    # ---- invented late-game parts and hulls (levels are already on the 42 scale) ----
    inv_comps = invented_parts.build(comps)
    inv_hulls = invented_parts.hulls(hulls)
    fixed = {}                      # id -> {field: level} given directly on the 42 scale
    for ic in inv_comps + inv_hulls:
        assert ic["id"] not in items, ic["id"]
        (hulls if ic["category"] in ("ShipHull", "StarbaseHull") else comps)[ic["id"]] = ic
        items[ic["id"]] = ic
        old50[ic["id"]] = zero_tech()
        his[ic["id"]] = {f: 0.0 for f in FIELDS}
        source[ic["id"]] = "invented"
        unresolved[ic["id"]] = []
        fixed[ic["id"]] = dict(ic["techLevel"])
    for ne in NEW_ENGINES:
        ne["origin"] = "invented"
        ne["mtOnly"] = False

    # stamp maneuverEngineSlot on every ship hull, including invented ones added above
    for h in hulls.values():
        if h["category"] != "ShipHull":
            continue
        wants = h["id"] in MANEUVER_HULLS or h.get("sizeClass") == "capital"
        if wants:
            add_maneuver_slot(h)
            h["maneuverEngineSlot"] = True
        else:
            h["maneuverEngineSlot"] = False
    for iid, it in items.items():
        it.setdefault("origin", "stars-derived")

    # ---- scale to 42, stretch above Jason's edited range so each field reaches 42, de-cluster ----
    is_combo = {i for i, c in comps.items() if c.get("constituents")}
    stretch_info = {}
    final = {i: zero_tech() for i in items}
    tgt0 = {i: {} for i in items}
    for f in FIELDS:
        base_t = {}
        for iid in items:
            if iid in fixed or his[iid][f] <= 0:
                continue
            base_t[iid] = max(1, min(NEW_MAX, int(round(his[iid][f] * FACTOR))))
        edited = [t for i, t in base_t.items() if source[i] == "edited-doc"]
        pivot = max(edited) if edited else 0
        top = max(base_t.values()) if base_t else 0
        stretch_info[f] = {"pivot": pivot, "oldTop": top}
        for iid, t in base_t.items():
            if t > pivot and top > pivot and source[iid] != "new-engine-rework":
                t = pivot + (t - pivot) * (NEW_MAX - pivot) / (top - pivot)
            tgt0[iid][f] = max(1, min(NEW_MAX, int(round(t))))
        for iid, fx in fixed.items():
            if fx[f] > 0:
                tgt0[iid][f] = fx[f]
    cap_counts = {f: defaultdict(int) for f in FIELDS}
    for f in FIELDS:
        entries = []
        for iid in items:
            if iid in is_combo or iid not in tgt0 or f not in tgt0[iid]:
                continue
            other = sum(his[iid][g] for g in FIELDS if g != f)
            entries.append((iid, tgt0[iid][f], round(other, 3)))
        for iid, lvl in spread(entries).items():
            final[iid][f] = lvl
            cap_counts[f][lvl] += 1
    # combined parts: at least as high as every constituent in every field, then fit under the cap
    combo_own = {i: {f: (tgt0[i].get(f, 0)) for f in FIELDS} for i in is_combo}
    for iid in is_combo:                      # existing combined parts use their curve-mapped level
        for f in FIELDS:
            if f not in tgt0[iid] and his[iid][f] > 0:
                combo_own[iid][f] = max(1, min(NEW_MAX, int(round(his[iid][f] * FACTOR))))
    for f in FIELDS:
        entries = []
        for iid in sorted(is_combo):
            cons = comps[iid]["constituents"]
            t = max([combo_own[iid][f]] + [final[x][f] for x in cons if x in final])
            if t > 0:
                entries.append((iid, t))
        entries.sort(key=lambda e: (e[1], e[0]))
        for iid, t in entries:
            lvl = t
            while cap_counts[f][lvl] >= MAX_PER_LEVEL:
                lvl += 1
            assert lvl <= NEW_MAX, (iid, f)
            final[iid][f] = lvl
            cap_counts[f][lvl] += 1
    # combined parts inherit LRT gates of constituents
    for iid in is_combo:
        c = comps[iid]
        for k in ("requiresLRT", "bannedLRT"):
            merged = list(c[k])
            for x in c["constituents"]:
                for v in items[x][k]:
                    if v not in merged:
                        merged.append(v)
            c[k] = merged

    for iid, it in items.items():
        it["techLevel"] = final[iid]
        it["techSource"] = source[iid]
        if review.get(iid):
            it["needsReview"] = review[iid]
        srcs = it.get("sources", [])
        if "scale42" not in srcs:
            srcs.append("scale42")
        it["sources"] = srcs
        if not it.get("notes"):
            it.pop("notes", None)
        # techByPRT sanity: every overridden field must also be gated by the default techLevel
        for prt, ov in it.get("techByPRT", {}).items():
            assert prt in GAME_PRTS, (iid, prt)
            for f, v in ov.items():
                assert final[iid][f] > 0 and 0 <= v <= NEW_MAX, (iid, prt, f)

    # ---- write files ----
    for sub in ("components", "hulls"):
        d = HERE / sub
        if d.exists():
            for p in d.rglob("*.json"):
                p.unlink()
    for c in comps.values():
        cat_dir = "combined" if c.get("constituents") else CATEGORY_DIR[c["category"]]
        p = HERE / "components" / cat_dir / f"{c['id']}.json"
        p.parent.mkdir(parents=True, exist_ok=True)
        c2 = {"$schema": "../../schema/component.schema.json", **c}
        p.write_text(json.dumps(c2, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    for h in hulls.values():
        p = HERE / "hulls" / f"{h['id']}.json"
        p.parent.mkdir(parents=True, exist_ok=True)
        h2 = {"$schema": "../schema/hull.schema.json", **h}
        p.write_text(json.dumps(h2, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    slot_types = hulls_src["slotTypes"]
    slot_types = {**slot_types, "ManeuverEngine": ["ManeuverEngine"]}
    (HERE / "slot-types.json").write_text(json.dumps(
        {"kind": "slotTypes", "slotTypes": slot_types,
         "notes": "Engine slots accept travel engines (engineRole=travel); ManeuverEngine slots accept maneuver engines only."},
        indent=2) + "\n", encoding="utf-8")
    costs = write_costs(HERE / "research-costs.json")
    (HERE / "meta.json").write_text(json.dumps({
        "game": "Stars!-derived tech tree remapped to 8 fields and levels 0-42",
        "formatVersion": "2.1.0", "maxLevel": NEW_MAX, "fields": FIELDS,
        "layout": {"config": "research.config.json", "components": "components/<category>/<id>.json", "hulls": "hulls/<id>.json",
                   "slotTypes": "slot-types.json", "costs": "research-costs.json"},
        "traitCodes": "PRT codes are the game PRTs (HE, AR, JoAT, IL, WM); LRT codes are the Stars! LRT codes (map to your own LRTs via traitMap in config).",
        "config": "research.config.json",
    }, indent=2) + "\n", encoding="utf-8")

    # ---- unlock map and doc-edit records ----
    with open(HERE / "unlock-map.csv", "w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh)
        w.writerow(["id", "name", "kind", "category", "techSource", "origin"] +
                   [f"scale50_{f}" for f in FIELDS] + [f"scale42_{f}" for f in FIELDS])
        for iid, it in sorted(items.items(), key=lambda kv: (kv[1]["category"], kv[1]["name"])):
            w.writerow([iid, it["name"], "hull" if iid in hulls else "component", it["category"], source[iid], it["origin"]] +
                       [old50[iid][f] for f in FIELDS] + [final[iid][f] for f in FIELDS])

    # ---- research.config.json (defaults the game reads; Jason edits these) ----
    (HERE / "research.config.json").write_text(json.dumps({
        "kind": "research-config",
        "maxLevel": NEW_MAX,
        "prts": GAME_PRTS,
        "generalizedResearch": {"grPrimaryPct": 50, "grOtherPct": 10, "grNormalizeTo100": True,
                                "note": "50 + 7*10 = 120. With grNormalizeTo100 the shares are scaled to 100: primary 41.67%, others 8.33%. Set grNormalizeTo100=false to reject configs that do not already sum to 100."},
        "researchBudget": {"defaultPct": 15, "minPct": 0, "maxPct": 100, "note": "Share of empire resources spent on research; split across fields by the per-field percentages."},
        "mysteryTraderOnly": False,
        "propulsion": {"startingEngineId": "cinder-drive", "heFreePropulsion": 0},
        "techFeeCoefficient": FEE, "costFactors": {"cheap": CHEAP, "normal": 1.0, "expensive": EXPENSIVE}, "slowTechMultiplier": 2,
        "featureFlags": {"FEATURE_TECH_EDITOR": False},
    }, indent=2) + "\n", encoding="utf-8")
    (HERE / "prt-gates.json").write_text(json.dumps({
        "policy": "All PRT requires/bans removed except on engines (Jason, t55u). Re-introduce gating with techByPRT overrides or race rules.",
        "removedItems": prt_log["removedItems"], "removedItemCount": len(prt_log["removedItems"]),
        "removedGateCount": prt_log["removedGates"], "kept": prt_log["kept"],
    }, indent=2) + "\n", encoding="utf-8")

    # ---- invented-parts.md ----
    inv_items = [it for it in items.values() if it.get("origin") == "invented"]
    def lvl_str(t):
        return ", ".join(f"{FIELD_TITLE[f]} {t[f]}" for f in FIELDS if t[f])
    lines = ["# Invented parts and hulls (scale42)", "",
             "Everything here is `origin: \"invented\"`, `verified: false`, placeholder stats/costs, written to fill gaps so every field",
             "has unlocks through levels 30-42. Rebalance in the editor. `techByPRT` rows show per-PRT requirement overrides.", ""]
    groups = [("Engine rework (designed earlier, Phase 5a)", [i for i in inv_items if i["id"] in {e["id"] for e in NEW_ENGINES}]),
              ("Late-game additions", [i for i in inv_items if i["id"] not in {e["id"] for e in NEW_ENGINES}])]
    for title, lst in groups:
        lines += [f"## {title} ({len(lst)})", "", "| Name | Kind / category | Required tech | techByPRT | Notes |", "|---|---|---|---|---|"]
        for it in sorted(lst, key=lambda i: (i["category"], max(i["techLevel"].values()), i["name"])):
            kind = ("hull" if it["id"] in hulls else "component") + " / " + it["category"]
            byprt = "; ".join(f"{k}: " + lvl_str({**zero_tech(), **v}) for k, v in it.get("techByPRT", {}).items()) or ""
            lines.append(f"| {it['name']} (`{it['id']}`) | {kind} | {lvl_str(it['techLevel'])} | {byprt} | {it['description']} |")
        lines.append("")
    (HERE / "invented-parts.md").write_text("\n".join(lines) + "\n", encoding="utf-8")

    changed_items = sorted(edits)
    rec = {
        "sourceFile": "source/Tech-Tree-1-50-edited-by-jason.odt",
        "cellDiffCount": len(cell_diffs), "itemsEdited": len(changed_items),
        "itemsAdded": 0, "itemsRemoved": 0, "namesChanged": 0,
        "note": "itemsAdded counts additions Jason made in the doc (none); invented parts are listed in invented-parts.md",
        "chaptersEdited": ["Armor", "Shields", "Beam Weapons", "Torpedoes", "Engines (2 items)"],
        "chaptersUntouched": ["Bombs", "Scanners", "Electrical", "Mechanical", "Mine Layers", "Mining Robots",
                              "Orbital", "Planetary Defenses", "Planetary Scanners", "Terraforming", "Planetary",
                              "Combined Parts", "Ship Hulls", "Starbase Hulls"],
        "curveFit": {f: {"pairs": sorted(set(pairs[f])), "knots": [(round(a, 2), round(b, 2)) for a, b in getattr(curves.get(f), "knots", [])]}
                     for f in CURVE_FIELDS},
        "edits": [edits[i] for i in changed_items], "cellDiffs": cell_diffs,
    }
    (HERE / "doc-edits.json").write_text(json.dumps(rec, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    # stats for the report
    dist = {f: Counter(final[i][f] for i in items if final[i][f] > 0) for f in FIELDS}
    mx = {f: max(dist[f].values()) for f in FIELDS}
    print("components", len(comps), "hulls", len(hulls), "total", len(items))
    print("edited items", len(changed_items), "cell diffs", len(cell_diffs))
    print("PRT gates: removed", prt_log["removedGates"], "on", len(prt_log["removedItems"]), "items; kept", [k["id"] for k in prt_log["kept"]])
    print("invented:", len([i for i in items.values() if i["origin"] == "invented"]), "(incl. 5 engine-rework items)")
    print("stretch pivots", stretch_info)
    print("max unlocks per level per field", mx)
    print("max level used per field", {f: max(v for v in (final[i][f] for i in items)) for f in FIELDS})
    print("source counts", Counter(source.values()))
    print("ratioBase", costs["ratioBase"], "ratioWithFee", costs["ratioWithFee"], "sum", costs["baseCostSum"])
    print("review items", len(review))
    for f in CURVE_FIELDS:
        print(" curve", f, [(round(a, 1), round(b, 1)) for a, b in curves[f].knots])


if __name__ == "__main__":
    main()
