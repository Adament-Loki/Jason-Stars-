# Ship & Starbase Designer plan

ASSUMPTION: The designer is its own system. A saved ship design is the artifact the battle engine can spawn. The designer does not import battle resolution, and the battle package does not own design storage. A later phase maps a saved design onto a battle setup (hull id plus filled slots) and the existing battle engine runs it.

ASSUMPTION: Phase 1 branches from current main, which already contains the scale42 tech library and the battle engine. Later designer phases stack on the previous designer branch. Nothing here merges to main.

ASSUMPTION: Open questions in the designer spec use the defaults the spec names. Movement model is `repo` (the library's battle-speed function). Cloak model is `units`. An empire may keep 16 ship designs and 10 starbase designs. Race stat modifiers stay empty until a table is supplied. Deleting a design destroys the ships built from it. The designer opens in the Classic theme. Each hull has four picture placeholders. Invented hull layouts and the maneuver tile one cell aft of the travel engine come from the seed. Rename edits the same design; Save as new is a separate action. The balance sandbox does not copy a design into the empire.

ASSUMPTION: Design storage is in memory for the demo empire, matching the research empire. The backend does not already persist that kind of player document. Starter designs fill required slots, plus one scanner on a ship and one of the best available weapon and shield on the starbase.

ASSUMPTION: Seed `positionsSource` strings that start with `invented` are stored as layout source `invented`. The two schema values are `craig-stars` and `invented`.

ASSUMPTION: A cargo or space-dock rectangle is centred on its point, the same way a slot tile is. It may touch a tile edge. The validator rejects it when a slot centre sits inside it. A round dock uses the same centre test against its circle. Slot tiles themselves must not overlap by more than 0.03 cell.

ASSUMPTION: `design.config.json` is optional for a partial library build used by unit tests. The full tree load includes it, and an invalid file fails the build. The balance-sandbox flag defaults off.

ASSUMPTION: Design cost applies the miniaturization rate to each list price, sums those floats, and ceils once. It does not round each line the way `discountedCost` does, because the spec also says to ceil once at the end.

ASSUMPTION: Scanner range is the integer fourth root (two floor square roots) so two 100 ly scanners and one 60 ly scanner come out to 120. A built-in hull scanner adds a range only when the hull stats include one.

ASSUMPTION: The armed-ship warning looks for a mounted armor or shield part. Every hull already has some armor, so a check on the hull total would never warn.

ASSUMPTION: The stars movement model adds the maneuver engine's battle-speed bonus and then clamps to the configured 2..10.

ASSUMPTION: The existing scale42 validator already reports per-level unlock counts above 3. That check is unchanged here. The library loader treats that cap as off.

ASSUMPTION: The designer highlights a slot from a copy of `slot-types.json` kept in the page. A drop is kept only after the server part list says that part is available for that slot. Replacing a different part keeps the old quantity, clamped to the slot. Shift and Ctrl change how many are added or removed. A slot-to-slot drag moves or swaps the whole stack. Consecutive characters in the name, and consecutive digits for a quantity, are one undo step.

ASSUMPTION: Playwright is a web dev dependency. `npm test` stays the unit suite. `npm run test:e2e -w @jason-stars/web` drives the designer in Chromium, and CI installs Chromium before that script.

ASSUMPTION: Ram scoops fit only capital ships (`hullType` CapitalShip: Battleship, Dreadnought, Nubian, Leviathan), cargo ships (`hullType` Freighter, every size), and the Super-Fuel Xport. The smaller Fuel Transport, cruisers, and other warships cannot mount one. A capital ship that mounts a ram scoop must also put a conventional engine, or a maneuver engine, in the battle slot. Battle speed ignores the ram scoop and uses that slot. Settler's Delight is not marked `ramScoop`, so it still fits only the Mini-Colony Ship.

ASSUMPTION: Quick battle stays disabled until something calls `registerBattleSimulator`. The sandbox only asks `getBattleSimulator()` and does not import battle resolution.

ASSUMPTION: The balance sandbox stores the working set in localStorage under `jason-stars.sandbox-set`. Server copies go in `tech-tree/sandbox-sets` only when that API is called. Torpedo accuracy above 1 is treated as a percent. Equal-cost fleets use the configured 10,000 resource budget and mineral weights of 1.

ASSUMPTION: The ship designer is an editor, not a game turn. Every hull is unlocked there, including hulls the demo race has not researched and hulls that ask for a trait. Components still follow that race's tech, and the balance sandbox keeps its own tech limits.

ASSUMPTION: Starbase upgrade cost follows craig-stars: shared part quantities cancel, a changed hull costs the new hull minus `starbaseHullRefundFactor` (0.5) times the old hull, and leftover parts are rebated by category (70 percent of the difference, plus the higher of 20 percent of the new cost and 30 percent of the new cost minus 10 percent of the old). The result is multiplied by the race starbase cost factor, ceiled, and never negative. Line prices use this library's miniaturization discount, not craig-stars per-item rounding, because the craig-stars test parts are not in scale42.
