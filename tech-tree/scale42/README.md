# scale42: tech tree library (42 levels, 8 fields)

One JSON file per component and per hull, so a part can be added or tuned by editing or adding a single file.

```
components/<category>/<id>.json   250 components (folder = category; combined parts in components/combined/)
hulls/<id>.json                   41 hulls (35 ship, 6 starbase)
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
- `edited-doc`: 58 items Jason edited (Armor, Shields, Beam Weapons, Torpedoes, two Engines). His levels are used, then multiplied by 42/50.
- `extrapolated`: 185 items he did not edit. Their scale50 level is passed through a per-field curve fitted to his edits, multiplied by 42/50, and, above the highest level he edited in that field, stretched linearly so the field's top item sits at 42. Review these.
- `invented`: new late-game parts and hulls placed directly on the 42 scale (see invented-parts.md).
- `new-engine-rework`: 5 new engines.
`needsReview` lists open questions on an item (3 items).

## Research cost
`cost(next level k) = (baseCost[k] + totalLevels x 10) x costFactor`, doubled if Slow Tech. Cheap 0.5, Normal 1.0, Expensive 1.75.
Base cost sum for levels 1-42 = 1,185,430 (target 1.75 x 677,390 = 1,185,432.5); ratio 1.749996.
One field 0 to 42 including the +10 fee: 1,194,040 (ratio 1.75429 to the original 0 to 26 figure of 680,640).

## Policy changes (Jason, t55u)
- **PRT gates**: removed from every part except engines. The only remaining gate is `settlers-delight` (requires HE, fits only the Mini-Colony Ship). PRT codes are the game PRTs: HE, AR, JoAT, IL, WM. Removed gates are listed in `prt-gates.json`.
- **`techByPRT`**: optional per-PRT tech overrides. `techLevel` is the default; `techByPRT.WM = {weapons: 31}` means a WM race needs Weapons 31 instead of the default. Used by five invented parts as examples.
- **Mystery Trader**: parts keep their requirements and are researchable for now. `mtOnly` (per part, default false) or `research.config.json: mysteryTraderOnly` (global, default false) makes MT parts non-researchable while keeping the requirements.
- **HE**: no free Propulsion 2 (chosen in the race wizard); keeps Settler's Delight for the Mini-Colony Ship.
- **All fields reach 42**: `48` invented parts/hulls (`origin: invented`, `verified: false`) fill the late game. De-clustering still holds: at most 3 unlocks per field level.

## Engine rework (new in scale42)
- New `Cinder Drive`: starting engine, fine to warp 4, very fuel-hungry above, unsafe past warp 6.
- `Quick Jump 5` is researched at Propulsion 2.
- `Fuel Mizer` nerfed (mass 6 to 8, cost 11 to 16 resources, free warp 4 to 3, weaker fuel use, safe warp 8) and still needs the IFE trait.
- Ram scoop engines mount only on capital ships (Battleship, Dreadnought, Nubian, Leviathan), cargo ships (freighters, including the small and medium ones), and the Super-Fuel Xport. A capital ship that mounts a ram scoop also needs a conventional engine in its battle slot; the battle engine uses that conventional engine, not the ram scoop. `Pathfinder Drive` (`maxHullSizeRank` 2) is a cheap non-ram long-range engine for small and medium hulls.
- Hulls with `maneuverEngineSlot: true` have `Engine` (travel) slots plus one `ManeuverEngine` (battle) slot. That is every capital-size warship (Battle Cruiser, Battleship, Dreadnought, Nubian, invented Leviathan) and two owner-named capital ships that keep a smaller size class (Meta Morph, Galleon). Freighters, miners, utility hulls, bombers and mid-size warships do not get one. Travel engines set warp; maneuver engines (`Vector Thruster`, `Ion Vector Drive`, `Plasma Vector Drive`) add battle speed and initiative. `sizeClass` is physical size (ram scoops, Pathfinder), not the only trigger for the slot.
- Hull `sizeRank`: 1 small, 2 medium, 3 cruiser, 4 large, 5 capital. `stats.battleSpeedBase` by class.
All engine-rework and invented numbers are balance placeholders (`verified: false`).
