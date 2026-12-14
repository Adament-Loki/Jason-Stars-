#!/usr/bin/env python3
"""Derive schema/component.schema.json and schema/hull.schema.json (draft 2020-12, levels 0-42)
from ../scale50/tech-tree.schema.json. Re-run after editing the rules below."""
import copy, json
from pathlib import Path

HERE = Path(__file__).resolve().parent
src = json.loads((HERE.parent / "scale50" / "tech-tree.schema.json").read_text())
defs = copy.deepcopy(src["$defs"])
MAXL = 42
for f, v in defs["techLevel"]["properties"].items():
    v["maximum"] = MAXL
# PRT codes are the game PRTs now (not the Stars! codes).
defs["prt"] = {"enum": ["HE", "AR", "JoAT", "IL", "WM"],
               "description": "Primary Racial Trait codes of THIS game: HE, AR, JoAT, IL, WM. (Use a traitMap in config if your internal ids differ.)"}
defs["techLevelOverride"] = {"type": "object", "additionalProperties": False, "minProperties": 1,
                             "properties": copy.deepcopy(defs["techLevel"]["properties"]),
                             "description": "Partial techLevel: only the fields that change for this PRT."}
defs["techLevel"]["description"] = f"Minimum research level needed in each of the 8 fields (0 = none). Range 0-{MAXL}."

SIZE = {"enum": ["small", "medium", "cruiser", "large", "capital"]}
common = {
    "$schema": {"type": "string"},
    "techSource": {"enum": ["edited-doc", "extrapolated", "new-engine-rework", "invented", "manual"],
                   "description": "Where the levels came from: Jason's edited doc, extrapolated from his edits, new engine rework, invented to fill late-game gaps, or set by hand in the editor."},
    "origin": {"enum": ["stars-derived", "invented", "custom"],
               "description": "stars-derived = adapted from the original tech tree; invented = new part added for this game (always verified=false until reviewed); custom = a hull-pack hull, never written into scale42."},
    "mtOnly": {"type": "boolean", "default": False,
               "description": "If true the part is NOT researchable (only obtainable via the Mystery Trader) but keeps its tech requirements. Default false. Config research.config.json mysteryTraderOnly=true applies this to every part with acquisition=mysteryTrader."},
    "techByPRT": {"type": "object", "minProperties": 1, "additionalProperties": False,
                  "propertyNames": {"$ref": "#/$defs/prt"},
                  "patternProperties": {"^(HE|AR|JoAT|IL|WM)$": {"$ref": "#/$defs/techLevelOverride"}},
                  "description": "Per-PRT tech requirement overrides. techLevel is the default requirement; for a race with PRT P, any field listed in techByPRT[P] REPLACES the default for that field (other fields keep the default). Example: techLevel.propulsion 7 + techByPRT {\"HE\": {\"propulsion\": 5}} = tech 5 for HE, 7 for everyone else. A field listed here should also be > 0 in techLevel."},
    "needsReview": {"type": "array", "items": {"type": "string"},
                    "description": "Open data questions on this item, shown as a warning in the editor."},
}
slot_enum_add = "ManeuverEngine"
defs["component"]["properties"]["acquisition"]["description"] = "research = normal part; mysteryTrader = part that comes from the Mystery Trader (researchable unless mtOnly=true or config.mysteryTraderOnly=true)."
defs["hull"]["properties"]["acquisition"]["description"] = defs["component"]["properties"]["acquisition"]["description"]

comp = defs["component"]
comp["properties"].update(common)
comp["properties"]["engineRole"] = {"enum": ["travel", "maneuver"], "description":
    "Engines only. travel = sets warp speed (slot type Engine); maneuver = sets battle speed/initiative (slot type ManeuverEngine, capital hulls only)."}
comp["properties"]["minHullSizeRank"] = {"type": "integer", "minimum": 1, "maximum": 5, "description":
    "Mountable only on ship hulls whose sizeRank is at least this. Ram scoops use allowedHulls instead of this rank."}
comp["properties"]["maxHullSizeRank"] = {"type": "integer", "minimum": 1, "maximum": 5, "description":
    "Mountable only on ship hulls whose sizeRank is at most this (Pathfinder Drive: 2 = small and medium)."}
st = comp["properties"]["slotType"]
st["enum"] = st["enum"] + [slot_enum_add]
comp["properties"]["stats"]["properties"].update({
    "battleSpeedBonus": {"type": "number", "description": "Maneuver engine: added to the hull's battle speed."},
    "interdictRange": {"type": "number", "description": "Orbital interdictor: radius (ly) in which enemy stargates cannot deliver ships."},
    "shipRepair": {"type": "number", "description": "Fraction of a fleet's armor repaired per year in friendly orbit (mechanical pods)."},
    "regenPerYear": {"type": "number", "description": "Armor that regenerates itself per year, as a fraction of its value."},
})
comp["properties"]["requiresPRT"]["description"] = "Usable only by a race with ONE of these PRTs. Policy: only engines carry PRT gates (currently Settler's Delight = HE)."


# Engine stats depend on the engine role.
new_all = []
for rule in comp["allOf"]:
    cond = rule.get("if", {}).get("properties", {}).get("category", {})
    if cond.get("const") == "Engine":
        continue
    new_all.append(rule)
new_all.append({
    "if": {"properties": {"category": {"const": "Engine"}, "engineRole": {"const": "maneuver"}}, "required": ["category", "engineRole"]},
    "then": {"properties": {"stats": {"required": ["battleSpeedBonus", "initiativeBonus"]}}},
})
new_all.append({
    "if": {"properties": {"category": {"const": "Engine"}}, "required": ["category"], "not": {"properties": {"engineRole": {"const": "maneuver"}}, "required": ["engineRole"]}},
    "then": {"properties": {"stats": {"required": ["idealSpeed", "freeSpeed", "maxSafeSpeed", "fuelUsage"]}}, "required": ["engineRole"]},
})
for rule in new_all:
    if rule.get("if", {}).get("properties", {}).get("category", {}).get("const") == "Orbital":
        rule["then"]["properties"]["stats"]["anyOf"].append({"required": ["interdictRange"]})
comp["allOf"] = new_all

hull = defs["hull"]
hull["properties"].update(common)
hull["properties"]["sizeClass"] = {**SIZE, "description": "Ship hulls: coarse size class used by engine rules."}
hull["properties"]["sizeRank"] = {"type": "integer", "minimum": 1, "maximum": 5,
                                  "description": "1 small, 2 medium, 3 cruiser, 4 large, 5 capital. Physical size for ram scoops and Pathfinder; not the only trigger for a maneuver slot."}
hull["properties"]["maneuverEngineSlot"] = {"type": "boolean",
    "description": "If true this ship hull has exactly one ManeuverEngine (battle) slot plus its travel Engine slots. True for capital-size warships and owner-named capital ships (Meta Morph, Galleon). False for freighters, miners, utility, bombers, and mid-size warships."}
hull["properties"]["stats"]["properties"]["battleSpeedBase"] = {
    "type": "number", "description": "Ship hulls: base battle speed before maneuver engines and parts."}
hull["properties"]["layout"] = {
    "type": "object",
    "additionalProperties": False,
    "required": ["unit", "slotPositions", "source"],
    "properties": {
        "unit": {"const": "cell"},
        "slotPositions": {"type": "array", "minItems": 1, "items": {
            "type": "object", "additionalProperties": False, "required": ["x", "y"],
            "properties": {"x": {"type": "number"}, "y": {"type": "number"}},
        }},
        "cargo": {"type": ["object", "null"]},
        "spaceDock": {"type": ["object", "null"]},
        "source": {"enum": ["craig-stars", "invented", "custom"]},
    },
}
slot = defs["slot"]["properties"]["type"]
slot["enum"] = slot["enum"] + [slot_enum_add]


def doc(name, title, ref):
    return {"$schema": src["$schema"], "$id": f"https://example.invalid/scale42/{name}.schema.json",
            "title": title, "$ref": f"#/$defs/{ref}", "$defs": defs}

out = HERE / "schema"
out.mkdir(exist_ok=True)
(out / "component.schema.json").write_text(json.dumps(doc("component", "One component (levels 0-42, 8 fields)", "component"), indent=2) + "\n")
(out / "hull.schema.json").write_text(json.dumps(doc("hull", "One hull (levels 0-42, 8 fields)", "hull"), indent=2) + "\n")
print("wrote schema/component.schema.json and schema/hull.schema.json")
