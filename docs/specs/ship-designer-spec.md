# Ship & Starbase Designer + Balance Sandbox: implementation spec

Status: draft for Grok Build (Cursor coding agent). Owner: Jason Pirie. Repo: `Adament-Loki/Jason-Stars-`.
Committed location (intended): `docs/specs/ship-designer-spec.md`. Companion data seed: `docs/specs/hull-layouts.seed.json`.
Sibling spec (separate feature, separate PRs): Battle Screen (`docs/specs/battle-screen-spec.md`). This spec only defines the *interface* the sandbox uses to call a future battle simulator.

Markers used in this document:
- **[S!]** behaviour taken from Stars! (Players Guide 1998, ch. 9 "Ship and Starbase Design", glossary).
- **[CS]** formula or behaviour taken from craig-stars (MIT, `sirgwain/craig-stars`, files cited), the open-source Stars! clone whose numbers match the original.
- **[REPO]** already implemented in this repo (research system branch); reuse, do not re-implement.
- **[NEW]** invented for this game. Every [NEW] number is a balance placeholder and lives in config, never hard-coded.

---

## 0. How to work (hard rules)

1. Never push to or merge into `main`. Each phase in section 13 is its own branch and its own PR, left unmerged for Jason.
2. One change per PR. If you find an unrelated bug, open a separate PR (or list it in the PR body), do not fold it in.
3. **Dependency check first.** This feature builds on the scale42 tech library (PR #11, branch `cursor/add-scale42-tech-tree-6caf`) and the research engine (`engine/src/research/*`, branches `cursor/research-system-76b2` → `cursor/tech-tree-by-type-76b2`). Before Phase 1, check what is on `main`:
   - If `engine/src/research/library.ts`, `fitting.ts`, `combined.ts` and `tech-tree/scale42/` are on `main`, branch from `main`.
   - If not, branch from the newest research branch (`cursor/tech-tree-by-type-76b2`) and say so at the top of every PR body ("stacked on #NN"). Do not copy the research code into your PR.
4. Follow existing patterns: npm workspaces (`contracts`, `engine`, `backend`, `web`), TypeScript, React 19 + Vite, `node:test` via `tsx --test`, no I/O in `engine`, the client never imports server-only modules. The tech editor is always on and reads `tech-tree/scale42`. Remaining feature flags (`FEATURE_BALANCE_SANDBOX`, `battleLab`) stay in their own config files.
5. No new runtime dependency unless a phase says so. Drag and drop uses Pointer Events (not the HTML5 DnD API; it is poor on touch and cannot show custom previews well).
6. Put every assumption you make in `docs/ship-designer-plan.md` as `ASSUMPTION:` lines (same style as `docs/research-tree-plan.md`), and list them in the PR body.
7. Run `npm run typecheck`, `npm test`, and `python3 tech-tree/scale42/validate_scale42.py` before every PR.

---

## 1. Goals and non-goals

### Goals
1. **Ship & Starbase Designer** (player-facing) with Stars! parity (section 2): pick a hull, drag components into typed slots on a hull schematic, quantities per slot, live stats panel, name + hull picture, design list with copy / edit / delete, ship and starbase design limits.
2. Honour the scale42 library rules: slot types (`slot-types.json`), tech availability per empire (levels in 8 fields, `techByPRT`, `requiresLRT`/`bannedLRT`, the engine-only PRT gates, `mtOnly` + global `mysteryTraderOnly`), hull size limits (`minHullSizeRank`/`maxHullSizeRank`, `allowedHulls`/`bannedHulls`), travel vs maneuver engines (`engineRole`, `ManeuverEngine` slot on capital ships), fleet warp = slowest travel engine.
3. **Balance Sandbox** (admin, behind `FEATURE_BALANCE_SANDBOX`): build any number of designs with arbitrary tech levels / PRT / LRTs (or no limits), compare them side by side with deltas and cost-efficiency metrics, save/export sets as JSON, and (later) call the battle simulator.
4. A single pure stats function `computeDesignSpec()` in `engine` used by the designer, the sandbox, production, and the future battle engine, so numbers never disagree.
5. Layout that is **centred, max-width ~1200 px, generously spaced**, not full-bleed, with a Stars!-recognisable look (section 7).

### Non-goals (this spec)
- Battle resolution, the battle board, battle plans (Battle Screen spec).
- Production queue, building ships, starbase upgrade billing, scrapping (only the hooks/fields they need are defined here).
- Enemy design intel / "Enemy Hulls" view (needs scanning + battle records). Data model leaves room for it (section 2, row 27).
- Design trading between players.
- Editing hull/part numbers (that is the existing tech editor). The sandbox only *reads* the library; it may open the tech editor tab for a part.
- AI auto-design (craig-stars `DesignShip`); a later AI feature can call `computeDesignSpec`.

---

## 2. Stars! designer reference and parity checklist

Sources: Stars! Players Guide ch. 9 (local copy `race-spec/manual.txt` lines 4243-4700) and glossary (lines 10120-10300); craig-stars `frontend/src/lib/components/game/design/{ShipDesigner,Hull}.svelte`, `frontend/src/lib/components/tech/hull/HullComponent.svelte`, `frontend/src/lib/components/game/DesignStats.svelte`, `cs/shipdesign.go`, `cs/costcalculator.go`, `cs/techstore.go`. (wiki.starsautohost.org is behind a bot wall and could not be read; nothing here depends on it.)

How the Stars! dialog works [S!]: one modal "Ship & Starbase Designer" (F4). Top: radio **Ships / Starbases**, and radio **Existing Designs / Available Hull Types / Enemy Hulls**, then a dropdown of designs or hulls. Buttons: **Copy Selected Design**, **Edit Selected Design**, **Delete Selected Design**, **Done**, **Help**. Editing shows the component list on the left (category dropdown + icon list, only researched parts), the hull schematic in the middle (typed slot tiles labelled e.g. "Engine / needs 1", "Weapon / up to 6", cargo and space-dock tiles that take no parts), a hull picture with arrows and a name box, and a stats block bottom-right ("Cost of one X": Ironium, Boranium, Germanium, Resources; Mass; Max Fuel; Armor; Shield; Rating; Cloak/Jam; Initiative/Moves; Scanner range). Drag a part from the list onto a compatible slot; Ctrl-drag = as many as the slot holds, Shift-drag = 4 at a time; drag out of the slot back to the list to remove (same modifiers). Right-click any part for its full description. A plaque under existing designs shows "ships existing / ships built". A design can be edited only if no ship of it exists. Deleting a design destroys all ships of it (no scrap value) after a warning. Limits: 16 ship designs, 10 starbase designs.

| # | Stars! designer feature | Source | In this spec | Where / note |
|---|---|---|---|---|
| 1 | Ships vs Starbases toggle | S! | Yes | Tabs, §6.2 |
| 2 | Existing Designs / Available Hulls / Enemy Hulls modes | S! | Partly | Existing + Hulls yes; Enemy Hulls deferred (non-goal), `ShipDesign.ownerKind` leaves room |
| 3 | Dropdown to pick design/hull | S! | Changed | Visible list with search + filters instead of a dropdown (better with 41 hulls) |
| 4 | Copy Selected Design | S! | Yes | §8.6, new name "Copy of X" |
| 5 | Edit Selected Design (only if no ships exist) | S! | Yes | Locked designs open read-only with a banner; "Copy to edit" button |
| 6 | Delete design, warns that existing ships are destroyed, no scrap | S! | Yes (rule kept, configurable) | `design.deleteDestroysShips` config; confirm dialog states the count |
| 7 | Plaque: ships existing / ships built | S! | Yes | `stats.existing`, `stats.built` on the design summary (0 until production exists) |
| 8 | Max 16 ship designs, 10 starbase designs | S! | Yes, configurable | `design.config.json` `maxShipDesigns`, `maxStarbaseDesigns` |
| 9 | Hull schematic with typed slots at fixed positions | S!/CS | Yes | New `layout` data per hull from craig-stars positions, §3.1 |
| 10 | Slot label: type + "needs N" (required) / "up to N" | S!/CS | Yes | §7.4 |
| 11 | Required slots (engines must be full) | S!/CS | Yes | Travel `Engine` slots `required: true`; `ManeuverEngine` optional [NEW] |
| 12 | Cargo tile and Space Dock tile (no parts) | S!/CS | Yes | `layout.cargo`, `layout.spaceDock`; value text "250kT" / "Unlimited" |
| 13 | Component list filtered to researched parts | S! | Yes | Player mode; "Show locked" toggle adds greyed parts [NEW improvement] |
| 14 | Category dropdown in component list | S! | Yes | Category chips + search; list also filters to parts that fit this hull |
| 15 | Only parts that fit a selected slot | CS | Yes | Selecting a slot filters the list |
| 16 | Drag part onto slot | S! | Yes | §8.1 |
| 17 | Ctrl-drag = fill, Shift-drag = 4 | S! | Yes | Same modifiers; plus click-to-fill [CS] |
| 18 | Drag out to remove (with Ctrl/Shift) | S! | Yes | Drag to list or off the schematic; plus +/-/trash buttons [CS] |
| 19 | Right-click a part for full details | S! | Yes | Right-click or `i` key opens the part popover (same data as tech tree detail) |
| 20 | Stats block: cost I/B/G/R | S! | Yes | §4 |
| 21 | Mass, max fuel, armor, shield | S! | Yes | §4 |
| 22 | Rating | S! | Yes | [CS] formula §4.9 |
| 23 | Cloak % / Jamming % | S! | Yes | [CS] stacking; replaces repo's additive sums (§4.6) |
| 24 | Initiative / Moves | S! | Yes | Moves uses the configured movement model (§4.8, open question Q1) |
| 25 | Scanner range (normal / penetrating) | S! | Yes | 4th-root rule [S! p9-7] |
| 26 | "Cost of one <component>" box for the selected part | S!/CS | Yes | Part detail card under the list |
| 27 | Enemy hull schematics, filled after battle (WM see all) | S! | Deferred | Non-goal now |
| 28 | Hull picture chooser (arrows) | S!/CS | Yes | `imageIndex` 0..N-1, placeholders until art exists |
| 29 | Name the design; rename on save creates a new design | S! | Changed | Rename edits in place if editable; "Save as new" is explicit |
| 30 | OK / Cancel (Done) | S! | Yes | Save / Cancel, unsaved-changes guard |
| 31 | Est. range, cargo-full variants, mine-laying, sweep, mining, terraform | CS | Yes | Shown when non-zero |
| 32 | Torpedo accuracy bonus (computers), beam bonus (capacitors), beam defense (deflectors) | CS | Yes | §4.6 |
| 33 | Design notes / description | CS | Yes | Optional `notes` (private) |
| 34 | Starbase: no engines, orbital slots, half-price non-orbital parts | S!/CS | Yes | §9 |
| 35 | Starbase upgrade cost (pay only the difference) | S!/CS | Hook only | `upgradeCost(old,new)` in engine; shown in sandbox and starbase designer as info; billed by production later |
| 36 | Transport cloak only on unarmed hulls | CS | Yes | Validation if a part has `cloakUnarmedOnly` |
| 37 | Help button | S! | Yes | `?` opens a short help panel listing mouse + keyboard shortcuts |
| 38 | Win95 visual language (grey bevelled panels, dense small font, 64 px tiles) | S! | Adapted | §7: bevels and tile language kept; spacing modernised; Classic/Dark theme |
| — | Undo/redo, keyboard-only editing, validation list, compare designs | — | Added [NEW] | Not in Stars! |

Intentionally dropped or changed: #2 Enemy Hulls (deferred), #3 dropdown → searchable list, #27 deferred, #29 rename semantics made explicit, #38 spacing modernised (not full-screen modal).

---

## 3. Data model

### 3.1 Hull layout data (new, required)

The scale42 hull files have `slots: [{type, count}]` but **no positions**, so a schematic cannot be drawn yet. Add an optional `layout` block to `hull.schema.json` and to every hull file.

```jsonc
// tech-tree/scale42/hulls/battleship.json (excerpt)
"slots": [
  { "type": "Engine", "count": 3, "required": true },
  { "type": "ManeuverEngine", "count": 1 },
  ...
],
"layout": {
  "unit": "cell",                        // 1 cell = one slot tile (64 px at 100%)
  "slotPositions": [ {"x": -2, "y": 0}, {"x": -3, "y": 0}, {"x": 2, "y": 0}, ... ], // same order as slots[]
  "cargo":     { "x": -0.5, "y": 0, "w": 2, "h": 1 },       // optional
  "spaceDock": { "x": 0, "y": 0, "w": 1, "h": 1, "round": true }, // optional, starbases/space dock hulls
  "source": "craig-stars" | "invented"
}
```

- Coordinates follow craig-stars (`cs/techstore.go`, `TechHullSlot.Position`): (0,0) is the schematic centre, x grows to the bow (right), y grows down, a slot tile is 1×1 cells drawn centred on its point, cargo/dock rectangles are drawn from their point the same way (`Hull.svelte`). The renderer **auto-fits** the bounding box of all tiles (do not hard-code 5×5; capital ships with a maneuver slot are 6 cells wide).
- `slots[i].required` (new, optional, default false). Stars!/craig-stars mark every engine slot required ("needs N"). Here: travel `Engine` slots `required: true`; `ManeuverEngine` slots `required: false` (Jason: a ship may leave the maneuver slot empty).
- **Seed data:** `docs/specs/hull-layouts.seed.json` (generated from craig-stars `cs/techstore.go` + `cs/mysterytrader.go`) already maps all 41 scale42 hulls to positions in our slot order. 37 hulls take their positions from craig-stars. On the 7 hulls with a `ManeuverEngine` slot (battle-cruiser, battleship, dreadnought, galleon, meta-morph, nubian, leviathan) that slot is placed one cell aft of the travel engine (`x = engine.x − 1`) [NEW]. The 4 invented hulls with no craig-stars equivalent (`leviathan`, `warden`, `colossus-freighter`, `citadel-station`) have hand-placed draft positions marked `positionsSource: invented`. The seed has no overlapping tiles (checked). The seed stores `x`/`y`/`required` on each slot entry; `apply_layouts.py` converts that into `slots[i].required` + `layout.slotPositions` / `layout.cargo` / `layout.spaceDock`. The generator is `docs/specs/gen_hull_layouts_from_craig_stars.py` (needs a craig-stars checkout; not needed at build time). Phase 1 writes these into the hull files (script `tech-tree/scale42/apply_layouts.py`, idempotent) and the validator checks: one position per slot, no overlapping tiles (tolerance 0.03 cell), cargo/dock rectangles do not overlap slots (the round space-dock tile may touch corners).
- Engine-slot counts differ from craig-stars on the capital hulls because one travel engine became the maneuver slot (e.g. Battleship 4 → 3 + 1). That is intended (scale42 README).
- The tech editor (existing, flagged) gets a "Layout" tab in Phase 6: drag tiles on a 0.25-cell snap grid and write `layout` back. Until then, positions are edited in JSON.

### 3.2 Design contract (`contracts/src/design.ts`)

```ts
export type DesignSlot = {
  slotIndex: number;          // index into hull.slots (0-based; craig-stars uses 1-based, we do not)
  partId: string | null;      // component id, null = empty
  quantity: number;           // 0..hull.slots[slotIndex].count
};

export type ShipDesign = {
  id: string;                 // uuid
  empireId: string;           // "sandbox:<setId>" for sandbox designs
  kind: "ship" | "starbase";  // derived from hull.category, stored for filtering
  name: string;               // 1..nameMaxLength (32 [NEW]; craig-stars allows 80), unique per empire+kind (case-insensitive)
  notes: string;              // 0..1000 chars, private
  hullId: string;
  imageIndex: number;         // hull picture variant, 0..(hull.imageCount ?? 4)-1
  slots: DesignSlot[];        // at most one entry per slotIndex; empty slots may be omitted
  version: number;            // bumps on every save (optimistic concurrency)
  createdTurn: number;
  libraryVersion: string;     // meta.formatVersion + hash of the parts used, to detect library edits
  ownerKind: "own" | "enemy-intel";   // reserved; only "own" now
  obsolete: boolean;          // hidden from production pickers, still listed
};

export type DesignSummary = ShipDesign & {
  spec: DesignSpec;           // computed server-side, never trusted from the client
  messages: DesignMessage[];  // validation result (errors block save)
  locked: boolean;            // true if ships of this design exist (cannot edit)
  existing: number;           // ships alive
  built: number;              // ships ever built
};
```

One part type per slot (Stars! rule). Several slots of the same type can hold different parts. A capital ship's two engine types = travel engine in `Engine` slot(s) + maneuver engine in the `ManeuverEngine` slot.

### 3.3 Design context (what the stats depend on)

```ts
export type DesignContext = {
  techLevels: Record<Field, number>;   // empire's current levels (sandbox: chosen levels)
  prt: string;                         // HE | AR | JoAT | IL | WM
  lrts: string[];
  ownedMtParts: string[];              // Mystery Trader parts the empire holds
  ignoreTech?: boolean;                // sandbox only
  raceModifiers: RaceDesignModifiers;  // defaults all 1/0, see §4.10
};
```

Availability of a part or hull = `isAvailable(part, ctx, registry)`: reuse the research tree's availability logic [REPO] (`effectiveTechLevel(part, prt)` handles `techByPRT`; combined parts use `requirementLevels`/`combinedTraitGates`; PRT gates only on engines e.g. `settlers-delight` needs HE and only fits the Mini-Colony Ship via `allowedHulls`; `mtOnly`/`mysteryTraderOnly` ⇒ available only if in `ownedMtParts`). Do not write a second availability function; export the existing one if it is private.

### 3.4 Config (`tech-tree/scale42/design.config.json`, new, loaded by the library)

```jsonc
{
  "kind": "design-config",
  "maxShipDesigns": 16,                 // [S!]
  "maxStarbaseDesigns": 10,             // [S!]
  "nameMaxLength": 32,
  "deleteDestroysShips": true,          // [S!] rule; false = refuse delete while ships exist
  "starbaseComponentCostFactor": 0.5,   // [CS] rules.go StarbaseComponentCostReduction; Orbital parts exempt
  "movementModel": "repo",              // "repo" | "stars"  (open question Q1)
  "movement": { "min": 2, "max": 10, "massPerEngine": 70 }, // [CS] battle.go getBattleSpeed (quarter squares), used when model = "stars"
  "beamBonusCap": 2.55,                 // [CS] rules.go
  "jammerCap": { "ship": 0.95, "starbase": 0.95 },          // [CS]
  "jammerMulti": { "ship": 1.0, "starbase": 0.75 },         // [CS]
  "cloakModel": "units",                // "units" [CS] piecewise | "percentSum" (current repo assumption)
  "tachyon": { "perDetector": 0.05, "maxReduction": 0.81 }, // [CS]
  "ratingMovementNeutral": 6,           // (min+max)/2 [CS]
  "sandbox": {
    "mineralWeights": { "ironium": 1, "boranium": 1, "germanium": 1 },  // [NEW] for "resource-equivalent cost"
    "fleetBudgetDefault": 10000,        // [NEW] resources, for "equal-cost fleet" view
    "maxDesignsPerSet": 24              // [NEW]
  },
  "featureFlags": { "FEATURE_BALANCE_SANDBOX": false }
}
```

---

## 4. Computed stats: `engine/src/design/spec.ts`

`computeDesignSpec(design, registry, ctx, config): DesignSpec` is pure, deterministic, and the only place these numbers are computed. It calls existing helpers [REPO] where they exist (`fitting.ts`: `slotAccepts`, `hullFitMessage`, `shipMaxWarp`, `fuelMg`, `battleSpeed`, `initiative`; `combined.ts`: `derivedCombination`, `discountedCost`).

Let `Q(p)` = quantity of part p summed over slots, `S(p, k)` = stat k of p (0 if absent).

| Stat | Formula | Source |
|---|---|---|
| 4.1 Cost (per mineral m ∈ {I,B,G,R}) | `cost_m = ceil( disc(hull.cost_m) + Σ_slots disc(part.cost_m) × qty × sbFactor(part) )` with `disc(x) = discountedCost(x, techLevels.miniaturization, config)` and `sbFactor = starbaseComponentCostFactor` if hull is a starbase and part.category ≠ Orbital, else 1. Combined parts use `derivedCombination` first. Sum as floats, ceil at the end. | Sum/ceil/starbase 0.5 [CS] `costcalculator.go GetDesignCost`; discount rule [REPO] (Stars! uses 4 %/level *above the part's requirement*, max 75 %, `getPlayerCost`; this game uses the Miniaturization field level, already decided) |
| 4.2 Mass | `hull.mass + Σ part.mass × qty` | [CS] |
| 4.3 Armor / Shield | `armor = hull.armor + Σ S(p,armor)×qty×armorFactor(p)`; `shield = hull.shield + Σ S(p,shield)×qty×shieldFactor`. Factors from `raceModifiers` (default 1). | [CS] `tech.go getArmorShieldAmounts` |
| 4.4 Fuel / cargo | `fuelCapacity = hull.fuelCapacity + Σ fuelBonus×qty`; `fuelGeneration = hull.fuelGeneration + Σ fuelGeneration×qty`; `cargo = hull.cargoCapacity + Σ cargoBonus×qty` | [CS] |
| 4.5 Warp & range | `maxWarp = shipMaxWarp(travelEngines)` (slowest `maxSafeSpeed`) [REPO]. `idealWarp = min idealSpeed` of travel engines. Range at warp w: `range = fuelCapacity / fuelMg(mass, w, engines, 1000 ly) × 1000` (∞ if fuel use is 0 or a ram scoop runs free). Report `rangeEmpty` and `rangeFull` (mass + cargo) at `idealWarp`, plus a small table for warps 4..maxWarp in the sandbox. | [CS] `shipdesign.go` est. range; fuel formula already in [REPO] `fuelMg` (= craig `mass × fuelUsage[w] × dist / 20000`) |
| 4.6 Battle multipliers | Per distinct value v with count n: torpedo accuracy bonus `T = 1 − Π_v (1 − v)^n`; jamming `J = min(1 − Π_v (1 − v)^n, jammerCap) × jammerMulti`; beam bonus `B = min(Π_v (1+v)^n, beamBonusCap)`; beam defense `D = Π_v (1 − v)^n`. Round to 4 dp. | [CS] `shipdesign.go` lines ~560-640. **Replaces** the additive `shipJammer` in `combined.ts`; keep the old function, mark deprecated, switch callers. |
| 4.7 Cloak | `cloakModel = "units"`: `units = Σ cloakUnits×qty + raceBuiltInCloakUnits`; `cloak% = piecewise(units)`: ≤100 → ceil(u/2); ≤300 → 50+(u−100)/8; <612 → 75+(u−300)/24; ≤1124 → 88+(u−612)/64; <1380 → 96; <1612 → 97; else 98 (integer division). `cloakFull%` uses `round(units × mass/(mass+cargo))`. `"percentSum"` keeps the current repo rule (sum `cloakPercent`, cap 90). Tachyon detectors (`reduceCloaking`): port craig-stars' `ReduceCloaking` calculation and its test as-is (`0.95^sqrt(n)` with the 0.81 bound from `rules.go`). | [CS] `cloak.go`, `fleet.go computeFleetCloakPercent`; repo rule [REPO] `shipCloakPercent` |
| 4.8 Initiative / movement | `initiative = initiative(hull, mounted)` [REPO] (hull.initiative + Σ initiativeBonus). Weapons keep their own `initiative` stat for firing order (battle spec). Movement: `movementModel = "repo"` → `battleSpeed(hull, mounted, config)` [REPO] (hull `battleSpeedBase` + maneuver/other `battleSpeedBonus`, clamp 1-8). `"stars"` → `clamp(idealSpeed + ceil(Σ movementBonus) − 2 − floor(floor(mass/70)/numTravelEngines), 2, 10)` in quarter squares, plus `battleSpeedBonus` from the maneuver engine [NEW]. Show both empty and cargo-full. | [REPO]; [CS] `battle.go getBattleSpeed`; Stars! glossary "Movement ½ to 2½ squares" |
| 4.9 Rating | `beam = Σ power×qty×(range+3)/4` (÷3 if `damageShieldsOnly`), `beam ×= B`, `beam += beam × (move − ratingMovementNeutral)/movement.max`; `torp = Σ power×qty×(range−2)/2`; `bomb = Σ (killRate×10 + structureDestroyRate)×qty×2`; `rating = beam + torp + bomb` (integers). With `movementModel = "repo"` map movement to the 2..10 scale first: `move = 2 + (speed − 1) × 8/7` [NEW]. | [CS] `shipdesign.go`; Stars! glossary "Rating" |
| 4.10 Scanners | `scan = round((Σ range^4 × qty)^(1/4) × scanRangeFactor)`, same for pen; built-in hull scanner (`builtInScanner`) adds first. | [S!] p9-7; [CS] `computeScanRanges` |
| 4.11 Utility | mine laying per type (`mineLayingRate×qty×(1+hull.mineLayingBonus)`), mine sweep (`power×qty×(range+hull.rangeBonus)×range×gatling²`), mining, terraform, colonizer, `canJump`, `shipRepair`, stargate/mass-driver fields, `spaceDock`, `maxPopulation`, `repairBonus`. | [CS] |
| 4.12 Tech level | `requiredLevels = max over hull + parts of effectiveTechLevel` | [CS] |
| 4.13 Derived (sandbox) | see §10.4 | [NEW] |

`DesignSpec` is a flat, JSON-serialisable object (all fields above + `hasWeapons`, `isStarbase`, `numTravelEngines`, `travelEngineId`, `maneuverEngineId`, `weapons: {partId, qty, slotIndex, power, range, initiative}[]` for the battle engine).

`raceModifiers` [NEW hook]: `{ armorFactor, shieldFactor, builtInCloakUnits, starbaseCostFactor, fuelEfficiency, scanRangeFactor }`, all default neutral. Phase 2 derives them from LRT codes via a table in `design.config.json → raceModifiers` (empty by default); do not invent trait effects without Jason (Q4).

### 4.14 Validation (`validateDesignFull`, extends [REPO] `validateDesign`)

Errors block save; warnings do not. Messages are short and name the slot.
- E1 hull not available to this empire.
- E2 part not available (show which field/level is missing, or "Mystery Trader only").
- E3 part does not fit slot type (reuse `slotAccepts` messages, e.g. "A maneuver engine cannot be placed in an Engine slot.").
- E4 hull-size or hull-list rule (`hullFitMessage`, e.g. "Radiating Hydro-Ram Scoop needs a hull of size rank 3 or larger.").
- E5 quantity > slot count; quantity < 0.
- E6 required slot not full: "Engine slot needs 3 (has 2)." [S!]
- E7 ship hull with no travel engine.
- E8 name empty / too long / duplicate.
- E9 design limit reached (on create/copy only).
- E10 `cloakUnarmedOnly` part on a hull that has any Weapon-accepting slot [CS].
- E11 locked design (ships exist) cannot be changed.
- W1 travel engines with different `maxSafeSpeed` (existing message "slowest engine limits warp to N").
- W2 capital hull with empty maneuver slot ("No maneuver engine: battle speed is the hull base.").
- W3 no scanner; W4 armed ship with no armor and no shields; W5 design uses parts edited since save (`libraryVersion` mismatch) → "Recomputed with current part stats."

---

## 5. Backend API (`backend/src/design-http.ts`)

All responses include server-computed `spec` + `messages`. The client may compute a preview with the same engine function (the engine is already shared via `@jason-stars/engine/research/client` alias; add `@jason-stars/engine/design/client`), but the server result is authoritative.

| Method & path | Body | Result |
|---|---|---|
| GET `/api/designs?kind=ship\|starbase` | — | `DesignSummary[]` for the demo empire |
| GET `/api/designs/hulls` | — | available hulls with layout + per-hull fitting part ids |
| GET `/api/designs/parts?hullId=&slotIndex=&showLocked=` | — | parts with `available`, `missing` (levels), list cost, discounted cost |
| POST `/api/designs/preview` | `ShipDesign` (unsaved) | `{spec, messages}` |
| POST `/api/designs` | `ShipDesign` | created `DesignSummary` (409 on limit/name clash) |
| PUT `/api/designs/:id` | `ShipDesign` + `version` | updated (409 if stale or locked) |
| POST `/api/designs/:id/copy` | `{name?}` | new design |
| DELETE `/api/designs/:id?confirm=destroy` | — | 409 without `confirm` when ships exist |
| GET `/api/designs/:id/upgrade-cost?to=:id2` | — | starbase upgrade cost (§9) |

Storage: in-memory per demo empire like `research-empire.ts`, with JSON persistence to `backend/data/designs.json` only if the backend already persists something; otherwise in-memory (ASSUMPTION line). Seed each new empire with starter designs (§12).

Sandbox endpoints live under `/api/sandbox/*` and return 404 unless `FEATURE_BALANCE_SANDBOX` is on (same three-layer flag as the tech editor: Vite `define __FEATURE_BALANCE_SANDBOX__`, backend env `FEATURE_BALANCE_SANDBOX`, config `featureFlags`). Server logs a warning if it is on in production.

---

## 6. UI layout

### 6.1 Page frame (both designer and sandbox)

- Entry: a "Ship Designer" button in the top bar (next to Research) opens a full-page view (not a modal), and `F4` opens it [S!]. The sandbox opens in its own tab via `?balance-sandbox=1` (pattern: `TechEditorGate`/`TechEditorWindow`).
- Content column: `max-width: 1200px; margin: 0 auto; padding: 24px 32px 40px;` Background outside the column is the starfield/`--bg`. Panels have 16-20 px inner padding and 16-24 px gaps. Nothing stretches edge to edge. Below 1024 px the columns stack (list → schematic → stats); below 720 px the component list becomes a bottom sheet.
- Grid: `grid-template-columns: 280px minmax(480px, 1fr) 300px; gap: 24px;`

### 6.2 Designer wireframe

```
                ┌──────────────────────────── max-width 1200px, centred ────────────────────────────┐
                │  SHIP & STARBASE DESIGNER                         [ Ships | Starbases ]   [?] [×] │
                │  ───────────────────────────────────────────────────────────────────────────────  │
                │ ┌ DESIGNS (7/16) ────────┐ ┌ BATTLESHIP · "Hammer IV" ─────────────┐ ┌ STATS ────────┐ │
                │ │ [Search…        ]      │ │ [◀][ hull picture ][▶]  Name [Hammer IV]│ │ Cost of one   │ │
                │ │ ● Hammer IV   12/15 ✎ │ │                                        │ │  Ir 210 Bo 63 │ │
                │ │ ● Scout Mk2    3/4  🔒 │ │      ┌───┐        ┌───┐                │ │  Ge 88 Re 512 │ │
                │ │ ○ Colony A     0/9     │ │      │Wpn│ ┌───┐  │Shd│ ┌───┐          │ │ Mass   402kT  │ │
                │ │ [+ New from hull ▾]    │ │ ┌───┐└───┘ │Arm│  └───┘ │SEM│          │ │ Armor  3500dp │ │
                │ │ [Copy] [Delete]        │ │ │Mnv│┌───┐ └───┘  ┌───┐ └───┘          │ │ Shield  640dp │ │
                │ └────────────────────────┘ │ └───┘│Eng│ ┌───┐  │Wpn│                │ │ Init/Move 12/5│ │
                │ ┌ COMPONENTS ────────────┐ │      │3/3│ │Wpn│  └───┘                │ │ Warp 9 · 2.4kly│ │
                │ │[All][Eng][Wpn][Shd]... │ │      └───┘ └───┘                       │ │ Cloak/Jam 0/27%│ │
                │ │[Search parts…] □locked │ │                                        │ │ Scan  —/—     │ │
                │ │ ▣ Alpha Drive 8   E    │ │ Messages:                              │ │ Rating  1,840 │ │
                │ │ ▣ Vector Thruster M    │ │  ✖ Engine slot needs 3 (has 2)         │ │ Tech  Con17 W12│ │
                │ │ ▣ Colloidal Phaser W   │ │  ⚠ No maneuver engine                  │ │ [Compare in   │ │
                │ │ … (only parts that fit)│ │                                        │ │  sandbox]     │ │
                │ ├ Selected part ─────────┤ │ [Undo][Redo]        [Cancel] [Save]    │ └───────────────┘ │
                │ │ Cost of one Phaser …   │ └────────────────────────────────────────┘                   │
                │ └────────────────────────┘                                                              │
                └──────────────────────────────────────────────────────────────────────────────────────────┘
```

- Left column: Designs list (top, ~40 % height) and Components list (bottom), both scroll internally. Designs show name, existing/built, lock icon if ships exist, starter badge.
- "New from hull" opens a hull picker grid (cards: hull image, name, size class, slot summary, cost, "needs Construction 17" when locked) = Stars! "Available Hull Types".
- Centre: hull picture + name row, then the schematic (tiles 64 px at 100 %, scale to fit 48-80 px), then the messages list and the action bar.
- Right: stats panel (§4), grouped: Cost / Hull & survivability / Movement / Combat / Utility. Rows with value 0 are hidden (CS behaviour) except Cost, Mass, Armor.

### 6.3 Sandbox wireframe

```
┌──────────────────────────── max-width 1200px (comparison table may scroll horizontally) ───────────────────────┐
│ BALANCE SANDBOX   Set: [Early cruisers ▾] [New][Duplicate][Import][Export]         ⚑ admin · not saved to game │
│ ┌ CONTEXT ───────────────────────────────────────────────────────────────────────────────────────────────────┐ │
│ │ PRT [WM▾]  LRTs [IFE][ISB]…   □ Ignore tech limits   □ Include MT-only parts                               │ │
│ │ Energy 12 ━━●━━  Weapons 18 ━━━●━  Prop 9 ━●━━  Con 17 ━━━●  Elec 10 ━●━  Bio 4 ●━━━  Mini 8 ━●━  Plan 3 ●━ │ │
│ │ [Use demo empire] [All = N] [Max all]      Fleet budget [10,000] res                                         │ │
│ └────────────────────────────────────────────────────────────────────────────────────────────────────────────┘ │
│ ┌ DESIGNS IN SET (5/24) ┐ ┌ COMPARE  baseline: Hammer IV ▾   □ per 100 res  □ equal-cost fleets  [CSV] ────────┐ │
│ │ ☑ Hammer IV      ✎ ⧉ │ │ Stat          Hammer IV │ Anvil II        │ Glass Cannon     │ Cheap Torp            │ │
│ │ ☑ Anvil II       ✎ ⧉ │ │ Resources        512    │ 488  (−24 ▼)    │ 431 (−81 ▼)      │ 302 (−210 ▼)          │ │
│ │ ☑ Glass Cannon   ✎ ⧉ │ │ Armor+Shield    4140    │ 4900 (+760 ▲)   │ 1200 (−2940 ▼)   │ 2100 (−2040 ▼)        │ │
│ │ ☐ Cheap Torp     ✎ ⧉ │ │ Dmg/res          3.1    │ 3.0             │ 6.4  (best)      │ 4.8                   │ │
│ │ [+ Add design]       │ │ …                                                                                   │ │
│ └──────────────────────┘ └──────────────────────────────────────────────────────────────────────────────────────┘ │
│ [Quick battle (needs battle engine)]  disabled until the simulator exists                                        │
└──────────────────────────────────────────────────────────────────────────────────────────────────────────────────┘
```

Editing a sandbox design opens the same designer component (§6.2) inline in a panel with the sandbox context instead of the empire's.

---

## 7. Style guide (Stars!-inspired, modernised)

Two themes via CSS custom properties scoped to `.designer` / `.sandbox`; default **Classic** (Q6). The rest of the app keeps its dark theme (`--bg`, `--panel`, `--ink`, `--line`, `--accent` in `web/src/styles.css`); the designer sits on the dark page as a "window".

### 7.1 Palette

| Token | Classic (Stars!/Win95) | Dark (app) | Use |
|---|---|---|---|
| `--sd-face` | `#C0C0C0` | `#1A2336` | panel face |
| `--sd-hilite` | `#FFFFFF` | `#3A4A66` | bevel top-left |
| `--sd-shadow` | `#808080` | `#0A0F1A` | bevel bottom-right |
| `--sd-dark` | `#000000` | `#05080F` | outer bevel line |
| `--sd-ink` | `#000000` | `#E8EEF8` | text |
| `--sd-muted` | `#404040` | `#93A1B8` | secondary text |
| `--sd-title` | `#000080` → `#1084D0` gradient | `#1E3A6E` → `#2B5BA8` | title bars |
| `--sd-well` | `#000000` | `#05080F` | schematic background (black "space" well, like Stars! hull/scanner panes) |
| `--sd-tile` | `#C0C0C0` | `#24324B` | empty slot tile |
| `--sd-tile-ink` | `#000080` | `#8EB6FF` | slot label |
| `--sd-required` | `#C00000` | `#FF6B6B` | "needs N" |
| `--sd-ok` / `--sd-bad` | `#006400` / `#A00000` | `#5FD18B` / `#FF7A7A` | deltas, validation |
| `--sd-focus` | `#FFFF00` 2 px dotted | `#8EB6FF` 2 px | focus/drop target |
| Minerals | Ir `#0000FF`, Bo `#008000`, Ge `#FFFF00`/`#B8A000` | same hues lifted for dark | the classic Stars! mineral colours (blue/green/yellow); resources `#000`/`#E8EEF8` |

Classic values are the standard Windows 95 system colours (Stars! used the system palette); mineral hues follow the Stars! mineral bars. Verify against screenshots before tuning.

### 7.2 Bevels
- Raised panel / button: `border: 2px solid; border-color: var(--sd-hilite) var(--sd-shadow) var(--sd-shadow) var(--sd-hilite); box-shadow: 1px 1px 0 var(--sd-dark);`
- Sunken well (lists, schematic, inputs): reversed colours.
- Pressed button = sunken. Radius 0 in Classic, 4 px in Dark.

### 7.3 Type
- Classic: `"MS Sans Serif", "Microsoft Sans Serif", Tahoma, "Segoe UI", sans-serif`, 13 px body / 12 px tile labels / 15 px bold section titles; numbers `font-variant-numeric: tabular-nums`, right-aligned.
- Dense like Stars!, but line-height 1.35 and 8 px row padding so it is readable (Jason: "functional and well spaced").

### 7.4 Slot tiles
- 64×64 at 100 % (craig-stars and Stars! both use 64 px part icons), 1 px `--sd-dark` grid line between adjacent tiles, sunken bevel when empty, raised when filled.
- Empty: centred label of the slot type, multi-line like Stars!/craig ("Shield\nor\nArmor", "General\nPurpose", "Scanner\nElec\nMech", "Orbital\nor\nElectrical", "Maneuver\nEngine"), bottom line "needs N" (required, `--sd-required`) or "up to N".
- Filled: part icon (placeholder: category glyph + 3-letter code on a category colour until art exists), bottom line "q of N" bold; red corner mark if the tile has an error.
- Cargo tile: white (Classic) / `--sd-tile` with "Cargo" and "250kT". Space dock: same, round if `round`, "Space Dock / Unlimited" or "200kT".
- Drag over: compatible tiles get the focus outline + light fill; incompatible tiles dim to 40 % and show a ⊘ cursor.
- Category colours for part tiles (both themes, used as left border on list rows): Engine orange `#D9822B`, Maneuver amber `#E0B341`, Weapon red `#C0392B`, Shield cyan `#2AA1C0`, Armor steel `#7F8C8D`, Scanner green `#27AE60`, Electrical violet `#8E44AD`, Mechanical brown `#8D6E63`, Bomb dark red `#7B241C`, MineLayer olive `#7D8C2B`, Mining teal `#16A085`, Orbital blue `#2E86DE` [NEW].

### 7.5 Spacing and density rules
- 8 px base grid. Section gap 24 px, panel padding 16 px, list row height 32 px (Classic) / 36 px (Dark).
- Max-width 1200 px; the comparison table can scroll horizontally inside its panel but the page never does.
- Do not add decorative chrome beyond the bevels; no shadows other than the 1 px bevel line and the window drop shadow.

---

## 8. Interactions

### 8.1 Drag and drop (Pointer Events)
- Drag a part from the list onto a compatible slot: adds **1** [S!]; with **Shift** adds 4; with **Ctrl/Cmd** fills to slot capacity [S!]. Modifier read at drop time; a small badge on the drag ghost shows "+1 / +4 / fill".
- Drop on a slot holding the **same** part: adds (clamped). Drop on a slot holding a **different** part: replaces it, keeping the quantity clamped to the new slot count (one undo step).
- Drag from a filled slot to the list or anywhere outside the schematic: removes 1 / 4 (Shift) / all (Ctrl) [S!]. Drag slot→slot moves the stack if the target accepts it (swap if both filled) [NEW].
- During drag: compatible tiles highlight, incompatible dim (§7.4), and the stats panel shows a ghost preview of the result (delta in grey) [NEW].
- Touch: long-press 300 ms starts drag; the +/- buttons below are the primary touch path.

### 8.2 Click-to-add (craig-stars style)
- Click a part → it becomes "armed" (outline) and compatible slots highlight. Click a slot → fills it to capacity (CS behaviour). Click the armed part again or Esc to disarm.
- Click a slot first → list filters to parts that fit; click a part → fills that slot.
- Double-click a part → puts it in the first compatible slot with room, filling it.

### 8.3 Quantity editing
- Selected filled slot shows a mini toolbar: `−`, `+`, number field (0..N), trash. Mouse wheel over a selected slot ±1. Right-click a filled slot → context menu: Fill, Set quantity…, Remove all, Part details [NEW]. (Right-click on a *list* part keeps the Stars! meaning: details.)

### 8.4 Keyboard (all actions reachable without a mouse)
- `Tab` cycles regions (designs, parts, schematic, stats, actions). Arrow keys move between slots **spatially** using layout positions; in lists, Up/Down.
- In the parts list: `Enter` arms the part; in the schematic `Enter` places it (fill), `Space` places 1, `Shift+Space` places 4.
- On a slot: `+`/`-` quantity, `0`-`9` type quantity, `Delete` removes, `i` part details.
- Global: `Ctrl+Z` / `Ctrl+Shift+Z` (or `Ctrl+Y`) undo/redo, `Ctrl+S` save, `/` focus part search, `Esc` cancel arm/close popover, `F4` open designer, `?` help.
- ARIA: schematic is `role="grid"`, each tile `role="gridcell"` with label "Weapon slot, 2 of 6 Colloidal Phaser"; live region announces changes and validation errors.

### 8.5 Undo/redo
- Local history stack of design snapshots (max 100) per editing session, cleared on save/cancel. Every add/remove/replace/quantity/name/image change is one step; a drag with modifiers is one step.

### 8.6 Design list actions
- New from hull, Copy (name "Copy of X", or "X (2)"), Edit (disabled + tooltip "N ships exist: copy to change" when locked), Delete (confirm; text states how many ships are destroyed and that no minerals are recovered [S!]; if `deleteDestroysShips=false` the button is disabled while ships exist), Mark obsolete [NEW], Open in sandbox (flag on only).
- Unsaved-changes guard on navigation/close.
- Save runs server validation; errors show in the messages list and on tiles; the save button stays enabled but returns the errors (no silent no-op).

### 8.7 Validation display
- Messages list under the schematic: ✖ errors first, ⚠ warnings; clicking a message focuses the slot. Tiles with an error get a red corner. Live (on every change, via the client-side engine function), then confirmed by the server on save.

---

## 9. Starbase designer differences

- Same component; "Starbases" tab lists starbase designs (limit 10) and starbase hulls (`category: StarbaseHull`: orbital-fort, space-dock, space-station, ultra-station, death-star, citadel-station).
- No engine slots, no travel/warp/range/fuel rows; movement shown as "Immobile"; rating uses movement = `movement.min` (CS: "assume they have a movement of 2").
- Orbital slots (`OrbitalElectrical`) accept Orbital parts (stargates, mass drivers) and Electrical parts.
- Cost: non-Orbital parts × `starbaseComponentCostFactor` (0.5) [CS]; jamming × `jammerMulti.starbase` [CS].
- Show Space Dock tile (`dockCapacity`: −1 Unlimited, 0 none, else kT), `repairBonus`, `rangeBonus` (+1 beam range for starbases [CS]), `maxPopulation` (AR), stargate safe mass/range, mass-driver speed.
- **Upgrade cost** info [S!/CS `StarbaseUpgradeCost`]: when a planet's current starbase design is known (later) or in the sandbox, show "Upgrade from <design>: cost". Phase 6 implements `upgradeCost(oldDesign, newDesign)` in engine by porting craig-stars `costcalculator.go StarbaseUpgradeCost` and its unit tests (`costcalculator_test.go Test_costCalculate_StarbaseUpgradeCost`) as-is; do not invent a different rule.

---

## 10. Balance Sandbox (admin, `FEATURE_BALANCE_SANDBOX`)

### 10.1 Purpose
Let Jason build designs under any tech/trait assumptions and compare cost and stats side by side to tune part JSON in the tech editor. The sandbox **never** changes game state and **never** writes part files.

### 10.2 Context controls
- PRT select (affects `techByPRT`, engine PRT gates), LRT multi-select (affects `requiresLRT`/`bannedLRT`, `raceModifiers`).
- Eight field sliders 0-42 with number inputs; presets: "Use demo empire", "All = N", "Max all", "Race starting tech" (from the race wizard defaults).
- Toggles: Ignore tech limits (all parts/hulls available, still type/size rules), Include MT-only parts, Movement model (repo/stars) and Cloak model (units/percentSum) override for A/B testing these rules.
- Context is per set and can be overridden per design ("pin context" on a column) so the same design can be compared at Miniaturization 5 vs 20.

### 10.3 Sets and storage
- A **sandbox set** = `{ id, name, notes, context, designs: ShipDesign[], baselineId, createdAt, updatedAt, libraryVersion }`.
- Saved in browser `localStorage` automatically; Export downloads `<set-name>.sandbox.json`; Import validates with a JSON Schema (`schema/sandbox-set.schema.json`) and recomputes all specs against the current library (warns on unknown part ids).
- Optional server save (flag on): `PUT /api/sandbox/sets/:id` writes `tech-tree/sandbox-sets/<id>.json` so sets can be committed and shared. Not loaded by the game.
- "Copy game design into sandbox" and "Copy sandbox design to empire" (the latter only when the flag is on and the design validates under the empire's real context).

### 10.4 Comparison table
- Columns = designs (checkbox to include, drag to reorder, pin baseline). Rows = stat groups (Cost, Survivability, Offense, Movement, Logistics, Utility, Derived). Hide-zero-rows toggle.
- Each cell: value, then delta vs baseline `(+760 ▲)` and %; coloured by each stat's `better: "higher" | "lower" | "neutral"` (e.g. cost lower is better, armor higher is better, mass neutral). Best value per row in bold; worst underlined.
- Per-row sort ("sort columns by this row").
- **Derived metrics** [NEW, all in `engine/src/design/metrics.ts`, formulas shown in a tooltip]:
  - `costEq` = R + wI·I + wB·B + wG·G (weights from config, default 1).
  - `durability` = armor + shield; `durabilityPerRes` = durability / costEq; `durabilityPerKt` = durability / mass.
  - `beamDamagePerRound` = Σ power × qty × beamBonus (at range 0); `torpedoDamagePerRound` = Σ power × qty × min(1, accuracy × (1 + torpedoBonus)) (expected hits, before jamming); `damagePerRound` = sum; `damagePerRes` = damagePerRound / costEq.
  - `ratingPerRes` = rating / costEq × 100.
  - `effectiveDurability` vs a reference attacker: durability / beamDefense and / (1 − jamming) shown as two values (beam / torpedo).
  - `cargoPerRes`, `rangePerRes` (ly at ideal warp per 100 res), `scanPerRes`.
  - **Equal-cost fleets**: for budget X (default 10,000 res), `n = floor(X / costEq)` ships and fleet totals for durability, damage per round, rating, and minerals. This is the quickest "which design wins per resource" view without a battle engine.
  - **Miniaturization curve**: small sparkline of costEq vs Miniaturization 0..42 for each design.
- Export the visible table as CSV.

### 10.5 Quick battle hook (interface only)
Defined in `engine/src/design/battle-hook.ts`; implemented later by the Battle Screen feature.

```ts
export interface BattleSimulator {
  readonly version: string;
  simulate(input: {
    seed: number;
    sides: { name: string; plan?: BattlePlanRef; ships: { spec: DesignSpec; designId: string; count: number }[] }[];
    rounds?: number;                // default from battle config
  }): BattleSummary;
}
export type BattlePlanRef = { id: string } | { inline: unknown }; // battle spec defines the plan shape
export type BattleSummary = {
  winnerSide: number | null;        // null = draw / mutual retreat
  rounds: number;
  sides: { survivors: { designId: string; count: number; damagePct: number }[]; damageDealt: number; costLost: number }[];
  log?: unknown;                    // battle spec defines the replay format
};
export function getBattleSimulator(): BattleSimulator | null; // returns null until registered
```
- Sandbox UI: "Quick battle" lets Jason pick 2+ columns, a count each (or "equal-cost fleets"), a seed and N runs (Monte Carlo, default 25), and shows win %, average survivors, cost-exchange ratio. Button disabled with tooltip "Battle engine not installed" while `getBattleSimulator()` is null.
- Note for the battle spec: the battle board is planned at 2× Stars! grid in each dimension, so weapon `range` and movement may be rescaled there; `computeDesignSpec` exposes raw part ranges and movement, and the battle engine owns any scaling.

---

## 11. Code layout

```
contracts/src/design.ts                 ShipDesign, DesignSlot, DesignSpec, DesignMessage, SandboxSet types
engine/src/design/spec.ts               computeDesignSpec (pure)
engine/src/design/validate.ts           validateDesignFull (uses research/fitting.ts)
engine/src/design/availability.ts       re-export of the research availability check for parts/hulls
engine/src/design/cost.ts               designCost, upgradeCost
engine/src/design/metrics.ts            sandbox derived metrics
engine/src/design/edit.ts               pure edit ops: addPart, removePart, setQuantity, movePart, replacePart (used by UI + tests)
engine/src/design/battle-hook.ts        BattleSimulator interface + registry
engine/src/design/client.ts             browser-safe exports
backend/src/design-store.ts             per-empire design storage, limits, locking
backend/src/design-http.ts              /api/designs/*
backend/src/sandbox-http.ts             /api/sandbox/* (flagged)
web/src/designer/ShipDesigner.tsx       page; DesignList.tsx, PartList.tsx, HullSchematic.tsx, SlotTile.tsx, StatsPanel.tsx, PartPopover.tsx, HullPicker.tsx
web/src/designer/useDrag.ts             pointer-events drag controller
web/src/designer/useHistory.ts          undo/redo
web/src/designer/designer.css           tokens + layout (§7)
web/src/sandbox/SandboxWindow.tsx       gate + page; ContextBar.tsx, CompareTable.tsx, SetManager.tsx
tech-tree/scale42/design.config.json    §3.4
tech-tree/scale42/schema/hull.schema.json  + layout, slots[].required, imageCount
tech-tree/scale42/schema/sandbox-set.schema.json
tech-tree/scale42/apply_layouts.py      writes docs/specs/hull-layouts.seed.json into hull files
```

---

## 12. Starter designs

Seed each empire (and "Use demo empire" in the sandbox) with Stars!-style starters built only from parts available at the race's starting tech: Scout (Scout hull, starting engine `cinder-drive`, best scanner), Colony Ship (Colony Ship hull; HE gets Mini-Colony Ship + Settler's Delight), Small Freighter, Midget/Mini Miner if available, and starbase "Starbase" (Space Station, best shield/weapon available) [S! starting fleet concept; contents NEW]. Starter designs are normal designs (count toward limits, deletable). Generated by `engine/src/design/starters.ts`, which picks the highest-level available part per slot type deterministically.

---

## 13. Phases (each its own branch + PR, never merged by you)

| Phase | Branch | Content | Depends on |
|---|---|---|---|
| 1 | `cursor/ship-designer-data` | Hull `layout` + `slots[].required` in schema and all 41 hull files from the seed; `design.config.json`; validator checks (positions, overlaps); library loads the new config; tests | research library on main or stacked |
| 2 | `cursor/ship-designer-engine` | `contracts/design.ts`, `computeDesignSpec`, `validateDesignFull`, `edit.ts`, cost incl. starbase factor, multiplicative jam/computer/capacitor/deflector stacking (switch callers of `shipJammer`), cloak models, movement models, rating, scanners; unit tests with golden values (§14) | 1 |
| 3 | `cursor/ship-designer-api` | design store, limits, locking, copy/delete rules, `/api/designs/*`, starter designs; API tests | 2 |
| 4 | `cursor/ship-designer-ui` | Designer page: list, hull picker, schematic, tiles, part list, stats, messages, click-to-add, +/- , save/cancel; Classic + Dark tokens; F4 | 3 |
| 5 | `cursor/ship-designer-dnd` | Pointer-events drag & drop with Shift/Ctrl modifiers, drag-out remove, slot→slot move, ghost stats preview, undo/redo, full keyboard map, ARIA; e2e tests | 4 |
| 6 | `cursor/ship-designer-starbase` | Starbase tab specifics, `upgradeCost` (port craig-stars tests), Layout tab in the tech editor (flagged) | 4 |
| 7 | `cursor/balance-sandbox` | Flag (3 layers), sandbox window, context bar, sets (localStorage, import/export, schema), comparison table with deltas/highlighting/derived metrics, equal-cost fleets, CSV | 2 (UI reuse from 4) |
| 8 | `cursor/balance-sandbox-battle-hook` | `battle-hook.ts` interface + disabled Quick battle UI; wiring lands with the Battle Screen feature | 7 |

Each PR body: what changed, how to run it, screenshots/GIF for UI phases (at 1440 px and 1024 px widths), the ASSUMPTION lines added, and "Not merged: for Jason to review".

---

## 14. Acceptance criteria and test plan

### 14.1 Data (Phase 1)
- Every hull file has `layout.slotPositions.length === slots.length`; validator fails on overlap, missing position, or a cargo/dock rect over a slot.
- Battleship renders 12 tiles; the maneuver tile is left of the 3-engine tile; schematic width auto-fits 6 cells.

### 14.2 Engine (Phase 2), golden tests
Use hand-computed expectations in the test file (show the arithmetic in a comment):
- Mass/armor/fuel: a Scout with 1 `quick-jump-5` and 1 scanner = hull + parts exactly.
- Cost: starbase Space Station with 16× a beam weapon: non-Orbital parts at 0.5, Orbital part at 1.0, ceil once at the end.
- Miniaturization: same design at Miniaturization 0 and 10 → cost ratio 0.6 (4 %/level) before rounding; floor at `maxDiscount`.
- Jamming: 3 × 10 % jammers → 27.1 %; 2 × 10 % + 1 × 20 % → 1 − 0.9²·0.8 = 35.2 %; cap at 95 %; starbase × 0.75 [CS test values].
- Torpedo bonus: 3 × BC30 → 65.7 % (1 − 0.7³). Beam bonus: 3 × 20 % capacitors → 1.728; cap 2.55.
- Cloak units: 70 → 35 %; 300 → 75 %; full-cargo variant uses mass ratio.
- Scanner: two 100 ly + one 60 ly → 120 ly [S! p9-7 example].
- Movement ("stars"): idealSpeed 9, mass 140, 1 engine, no bonus → 9 − 2 − 2 = 5; clamp 2..10. ("repo"): equals existing `battleSpeed()`.
- Rating: craig-stars `shipdesign_test.go` expectations for any design whose parts exist here with unchanged stats.
- Validation: each E/W message has a test; ram scoop on a Frigate (rank < 3) → E4; maneuver engine in Engine slot → E3; Battleship with 2/3 engines → E6; `settlers-delight` on a non-Mini-Colony hull → E4; MT-only part with `mysteryTraderOnly=true` and not owned → E2; `techByPRT` override changes availability for WM vs JoAT.
- `computeDesignSpec` is pure: same input → deep-equal output; no access to `Date`, `Math.random`, or I/O.

### 14.3 API (Phase 3)
- Limits: 17th ship design → 409 with message; 11th starbase design → 409.
- Locked design PUT → 409; copy works; delete without confirm when ships exist → 409 (ships count stubbed).
- Server recomputes spec; a client-sent `spec` is ignored.
- Sandbox routes 404 when the flag is off (all three layers), 200 when on.

### 14.4 UI (Phases 4-7)
- At 1440 px the designer column is ≤ 1200 px and centred; at 1024 px columns stack without horizontal page scroll.
- Drag a phaser onto a 6-weapon slot: +1; Shift: +4; Ctrl: 6/6; drag out with Ctrl: 0. Same with keyboard only.
- Incompatible slots dim during drag; dropping there does nothing and announces why.
- Undo/redo restores exact prior designs over 20 mixed actions.
- Stats panel updates within one frame of a drop (client preview) and matches the server spec after save.
- Sandbox: change Miniaturization slider → all cost cells and deltas update; export → import round-trips byte-identical (modulo `updatedAt`); baseline switch recolours deltas correctly; equal-cost fleet counts are `floor(budget/costEq)`.
- e2e (Playwright if already present; otherwise add it in Phase 5 only, as a dev dependency, and say so in the PR).

---

## 15. Open questions for Jason

1. **Battle movement model.** Keep the current repo rule (hull `battleSpeedBase` + maneuver engine bonus, 1-8) or Stars!' rule (engine ideal speed − mass/70 per engine + movement bonuses, ½-2½ squares) with the maneuver engine as a bonus on top? Both are implemented behind `movementModel`; default "repo".
2. **Cloak.** Switch to Stars! cloak units (piecewise curve, cargo dilutes cloak) or keep the simple summed percent cap 90?
3. **Design limits.** Keep 16 ship / 10 starbase designs, or raise them (modern UI handles more)?
4. **Race modifiers.** Which of your LRTs/PRTs change design stats (armor/shield factors, built-in cloak, starbase cost, fuel efficiency)? Until you say, none do.
5. **Deleting a design with ships alive.** Stars! destroys them with no scrap. Keep that, or refuse delete until they are scrapped?
6. **Theme.** Default the designer to Classic grey (Stars! look) or the app's dark theme with bevels?
7. **Hull art.** How many picture variants per hull (craig-stars uses 4)? Until art exists we show category placeholders.
8. **Invented layouts.** Review the 5 invented hull layouts and the maneuver-slot placement (one cell aft of the travel engine) in the seed.
9. **Rename semantics.** Stars! "rename + OK" makes a new design. Proposed: rename edits in place; "Save as new" makes a copy. OK?
10. **Sandbox → game.** Should "Copy sandbox design to empire" exist at all, or keep the sandbox strictly read-only toward the game?

---

## 16. Invented / unverified numbers (all configurable)

- Maneuver slot position = travel engine x − 1 on 7 capital hulls; hand-placed layouts for leviathan, warden, colossus-freighter, citadel-station (`hull-layouts.seed.json`).
- `ManeuverEngine` slots not required.
- Movement mapping for rating under "repo" model: `move = 2 + (speed − 1) × 8/7`.
- "stars" movement model adding the maneuver `battleSpeedBonus` on top.
- Sandbox: mineral weights 1/1/1, fleet budget 10,000, max 24 designs per set, all derived metrics (§10.4).
- Part category colours (§7.4), dark-theme palette values.
- Undo history 100, long-press 300 ms, slot tile scale 48-80 px.
- Starter design contents (§12).
- Name length 32 (Stars!-like; craig-stars allows 80).

---

## 17. Overhaul notes

The ship designer overhaul (see `docs/ship-designer-overhaul-plan.md`) adds a second host, engine-count advice, stricter engine-slot validity, and local hull packs.

This repository has no `game-engine-spec` file. The notes that prompt asked to put there live in this section instead.

- Ship Designer (`/api/empire/designs`) uses the demo race. Ship Editor (`/api/designs`) ignores tech and traits and unlocks every hull.
- Standalone caps are 100 ship designs and 100 starbase designs. In a game the caps start at 12 and 4 and follow the Construction table in `design.config.json`, continuing every 4 levels through 42 (30 and 22).
- A ship design is invalid, and cannot be saved, when an Engine slot is not full (E12) or a ManeuverEngine slot is partly filled (E13). Starbases do not use those rules. Warnings do not block a save.
- Engine advice reuses the battle `starsMq` kernel. The target is 8 mq and the usable floor is 4 mq. Advice does not change warp or fuel.
- Custom hulls live in hull packs under `data/hull-packs/`, never in `tech-tree/scale42`. The pack hash is `hullPackHash`. Pinning a pack into a real game is later work.
- The client may import `@jason-stars/engine/design/client` for design files and hull-document checks. It still does not import the server design engine.
- UX note, rules unchanged: a plain placement fills an Engine or ManeuverEngine slot and adds 1 on any other slot. Shift adds 4 and Ctrl fills on a normal slot. The Designs list is a short list of at most 3 rows above the parts palette. The designer uses one flat desktop style. Hull picker, Help, and confirms are dialogs or a side sheet. Hull Builder art upload stays in the Hull tab, with its attestation. Shortcuts and layout are in `docs/ship-designer-ux.md`.
