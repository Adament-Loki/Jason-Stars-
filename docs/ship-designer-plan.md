# Ship & Starbase Designer plan

ASSUMPTION: The designer is its own system. A saved ship design is the artifact the battle engine can spawn. The designer does not import battle resolution, and the battle package does not own design storage. A later phase maps a saved design onto a battle setup (hull id plus filled slots) and the existing battle engine runs it.

ASSUMPTION: Phase 1 branches from current main, which already contains the scale42 tech library and the battle engine. Later designer phases stack on the previous designer branch. Nothing here merges to main.

ASSUMPTION: Open questions in the designer spec use the defaults the spec names. Movement model is `repo` (the library's battle-speed function). Cloak model is `units`. An empire may keep 16 ship designs and 10 starbase designs. Race stat modifiers stay empty until a table is supplied. Deleting a design destroys the ships built from it. The designer opens in the Classic theme. Each hull has four picture placeholders. Invented hull layouts and the maneuver tile one cell aft of the travel engine come from the seed. Rename edits the same design; Save as new is a separate action. The balance sandbox does not copy a design into the empire.

ASSUMPTION: Design storage is in memory for the demo empire, matching the research empire. The backend does not already persist that kind of player document.

ASSUMPTION: Seed `positionsSource` strings that start with `invented` are stored as layout source `invented`. The two schema values are `craig-stars` and `invented`.

ASSUMPTION: A cargo or space-dock rectangle is centred on its point, the same way a slot tile is. It may touch a tile edge. The validator rejects it when a slot centre sits inside it. A round dock uses the same centre test against its circle. Slot tiles themselves must not overlap by more than 0.03 cell.

ASSUMPTION: `design.config.json` is optional for a partial library build used by unit tests. The full tree load includes it, and an invalid file fails the build. The balance-sandbox flag defaults off.

ASSUMPTION: The existing scale42 validator already reports per-level unlock counts above 3. That check is unchanged here. The library loader treats that cap as off.
