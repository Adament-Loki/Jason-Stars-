#!/usr/bin/env python3
"""Write doc-edits.md and README.md for scale42 (run after build_scale42.py)."""
import json
from collections import Counter
from pathlib import Path
HERE = Path(__file__).resolve().parent
rec = json.loads((HERE / "doc-edits.json").read_text())
costs = json.loads((HERE / "research-costs.json").read_text())
diffs = rec["cellDiffs"]
by_item = {}
for d in diffs:
    by_item.setdefault(d["item"], {})[d["column"]] = d
chap = ["Armor", "Shields", "Beam Weapons", "Torpedoes", "Bombs", "Engines"]
lines = ["# Jason's edits to Tech-Tree-1-50 (Armor through Engines)", "",
         f"Source: `{rec['sourceFile']}` compared cell by cell with the generated `Tech-Tree-1-50.docx`.", "",
         f"- {rec['cellDiffCount']} cell changes across {rec['itemsEdited']} items. "
         f"Added items: 0. Removed items: 0. Renamed items: 0. Key-stats column: no changes.",
         "- Column changes: Required tech " + str(sum(1 for d in diffs if d['column'] == 'Required tech')) +
         ", PRT/LRT " + str(sum(1 for d in diffs if d['column'] == 'PRT / LRT')) +
         ", Description " + str(sum(1 for d in diffs if d['column'] == 'Description')) + ".",
         "- Chapters edited: Armor (12 of 12 items), Shields (10 of 10), Beam Weapons (23 of 24; the Multi Contained Munition is a Mystery Trader part), "
         "Torpedoes (11 of 12; Anti Matter Torpedo is a Mystery Trader part), Engines (2 of 16: Quick Jump 5, Fuel Mizer). "
         "Bombs: no edits. Scanners onward: no edits (the doc's Contents table was deleted).",
         "- Notable: Jason's levels are compressed relative to scale50 (Construction 46 to 34, Energy 48 to 36, Weapons 49 to 45, Propulsion 14 to 11, Biotechnology 18 to 10); "
         "Miniaturization is now a gate for the miniaturization showcase parts (Depleted Neutronium, Fielded Kelarium, Croby Sharmor, Shadow Shield) and the capital missiles; "
         "Electronics now gates Beta through Omega torpedoes; Tritanium, Mole-skin Shield, Laser, Alpha Torpedo and Quick Jump 5 are no longer free starting parts.",
         "- PRT requirements removed on 5 items: Depleted Neutronium (SS), Fielded Kelarium (IS), Shadow Shield (SS), Croby Sharmor (IS), Mini Gun (IS).",
         "- Descriptions rewritten on Depleted Neutronium and Fielded Kelarium (now Miniaturization examples); typo `minituraization` corrected.",
         "", "## Interpretations of unclear cells", "",
         "- Mega Poly Shell: cell read `Mini 20, En ? Co 25 En 40, Co 31, El 29, Bio 17`. Taken as Miniaturization 20 and Construction 25 (new), Energy `?`, "
         "and the old Electronics 29 and Biotechnology 17 left in place; Energy, Electronics, Biotechnology were then filled from the fitted curve (flagged `needsReview`). "
         "The PRT cell `?` was left as Mystery Trader, not researched (flagged).",
         "- Shadow Shield: `El ?` filled from the scale50 value (6) (flagged).",
         "- Langston Shell: `Pr ?` filled from the fitted propulsion curve, `El 1?` treated as unknown and filled from the scale50 value (19) (flagged).",
         "- Typos read as intended: `Wp1`, `Prop2` (Propulsion 2), `Engery 9` (Energy 9), `Elec`/`Elect`/`Electornics` (Electronics).", "",
         "## Every changed cell", "", "| Item | Column | Was | Now |", "|---|---|---|---|"]
for d in diffs:
    was = d["was"].replace("|", "/"); now = d["now"].replace("|", "/")
    lines.append(f"| {d['item']} | {d['column']} | {was or '(empty)'} | {now or '(empty)'} |")
lines += ["", "## Curve fitted from the edits (scale50 level to Jason's level)", "",
          "Used for every item whose cell he did not edit (marked `techSource: extrapolated`). Electronics, Miniaturization and Planetary/Orbital have too few data points and use the scale50 value unchanged before the 42/50 scaling.", ""]
for f, v in rec["curveFit"].items():
    lines.append(f"- {f}: knots {v['knots']}")
(HERE / "doc-edits.md").write_text("\n".join(lines) + "\n", encoding="utf-8")

base = costs["baseCost"]
import glob
n_comp = len(glob.glob(str(HERE / "components/*/*.json")))
hh = [json.loads(Path(p).read_text()) for p in glob.glob(str(HERE / "hulls/*.json"))]
n_hull, n_ship, n_sb = len(hh), sum(h["category"] == "ShipHull" for h in hh), sum(h["category"] == "StarbaseHull" for h in hh)
all_items = [json.loads(Path(p).read_text()) for p in glob.glob(str(HERE / "components/*/*.json"))] + hh
n_inv = sum(i.get("origin") == "invented" for i in all_items)
n_ext = sum(i.get("techSource") == "extrapolated" for i in all_items)
n_edit = sum(i.get("techSource") == "edited-doc" for i in all_items)
readme = f"""# scale42: tech tree library (42 levels, 8 fields)

One JSON file per component and per hull, so a part can be added or tuned by editing or adding a single file.

```
components/<category>/<id>.json   {n_comp} components (folder = category; combined parts in components/combined/)
hulls/<id>.json                   {n_hull} hulls ({n_ship} ship, {n_sb} starbase)
slot-types.json                   named slot types and what each accepts
research-costs.json               the 42-level base-cost table, formula and ratio checks
schema/component.schema.json      JSON Schema 2020-12
schema/hull.schema.json
research.config.json              default config: GR shares, research budget, mysteryTraderOnly, feature flag
invented-parts.md                 list of invented parts/hulls (origin=invented)
prt-gates.json                    which PRT gates were removed and which were kept
meta.json  unlock-map.csv  doc-edits.md  doc-edits.json
```

## Run
`python3 build_scale42.py` rebuilds everything from ../scale50 and Jason's edited doc (source/).
`python3 make_schema_scale42.py` regenerates the schemas.
`python3 validate_scale42.py` (needs jsonschema) validates the library.

## Levels
Eight fields: Energy, Weapons, Propulsion, Construction, Electronics, Biotechnology, Miniaturization, Planetary/Orbital. Levels 0-42.
Each item's level in each field is the minimum research level needed; 0 means no requirement in that field. Items with several non-zero fields need all of them.
Per field, no level unlocks more than 3 items.

## Where the levels came from (`techSource`)
- `edited-doc`: {n_edit} items Jason edited (Armor, Shields, Beam Weapons, Torpedoes, two Engines). His levels are used, then multiplied by 42/50.
- `extrapolated`: {n_ext} items he did not edit. Their scale50 level is passed through a per-field curve fitted to his edits, multiplied by 42/50, and, above the highest level he edited in that field, stretched linearly so the field's top item sits at 42. Review these.
- `invented`: new late-game parts and hulls placed directly on the 42 scale (see invented-parts.md).
- `new-engine-rework`: 5 new engines.
`needsReview` lists open questions on an item (3 items).

## Research cost
`cost(next level k) = (baseCost[k] + totalLevels x 10) x costFactor`, doubled if Slow Tech. Cheap 0.5, Normal 1.0, Expensive 1.75.
Base cost sum for levels 1-42 = {costs['baseCostSum']:,} (target 1.75 x 677,390 = {costs['targetBaseCostSum']:,}); ratio {costs['ratioBase']}.
One field 0 to 42 including the +10 fee: {costs['oneFieldWithFee']:,} (ratio {costs['ratioWithFee']} to the original 0 to 26 figure of {costs['starsOneFieldWithFee26']:,}).

## Policy changes (Jason, t55u)
- **PRT gates**: removed from every part except engines. The only remaining gate is `settlers-delight` (requires HE, fits only the Mini-Colony Ship). PRT codes are the game PRTs: HE, AR, JoAT, IL, WM. Removed gates are listed in `prt-gates.json`.
- **`techByPRT`**: optional per-PRT tech overrides. `techLevel` is the default; `techByPRT.WM = {{weapons: 31}}` means a WM race needs Weapons 31 instead of the default. Used by five invented parts as examples.
- **Mystery Trader**: parts keep their requirements and are researchable for now. `mtOnly` (per part, default false) or `research.config.json: mysteryTraderOnly` (global, default false) makes MT parts non-researchable while keeping the requirements.
- **HE**: no free Propulsion 2 (chosen in the race wizard); keeps Settler's Delight for the Mini-Colony Ship.
- **All fields reach 42**: `{n_inv}` invented parts/hulls (`origin: invented`, `verified: false`) fill the late game. De-clustering still holds: at most 3 unlocks per field level.

## Engine rework (new in scale42)
- New `Cinder Drive`: starting engine, fine to warp 4, very fuel-hungry above, unsafe past warp 6.
- `Quick Jump 5` is researched at Propulsion 2.
- `Fuel Mizer` nerfed (mass 6 to 8, cost 11 to 16 resources, free warp 4 to 3, weaker fuel use, safe warp 8) and still needs the IFE trait.
- Ram scoop engines mount only on capital ships (Battleship, Dreadnought, Nubian, Leviathan), cargo ships (freighters, including the small and medium ones), and the Super-Fuel Xport. A capital ship that mounts a ram scoop also needs a conventional engine in its battle slot; the battle engine uses that conventional engine, not the ram scoop. `Pathfinder Drive` (`maxHullSizeRank` 2) is a cheap non-ram long-range engine for small and medium hulls.
- Hulls with `maneuverEngineSlot: true` have `Engine` (travel) slots plus one `ManeuverEngine` (battle) slot. That is every capital-size warship (Battle Cruiser, Battleship, Dreadnought, Nubian, invented Leviathan) and two owner-named capital ships that keep a smaller size class (Meta Morph, Galleon). Freighters, miners, utility hulls, bombers and mid-size warships do not get one. Travel engines set warp; maneuver engines (`Vector Thruster`, `Ion Vector Drive`, `Plasma Vector Drive`) add battle speed and initiative. `sizeClass` is physical size (ram scoops, Pathfinder), not the only trigger for the slot.
- Hull `sizeRank`: 1 small, 2 medium, 3 cruiser, 4 large, 5 capital. `stats.battleSpeedBase` by class.
All engine-rework and invented numbers are balance placeholders (`verified: false`).
"""
(HERE / "README.md").write_text(readme, encoding="utf-8")
print("wrote doc-edits.md, README.md")
