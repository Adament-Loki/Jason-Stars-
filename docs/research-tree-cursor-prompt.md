# Cursor build prompt: research tree, per-race tech tree view, and admin tech editor

You are working in an existing game repository. Add a **research system** (8 fields, 42 levels each), a **data-driven part library** (one JSON file per component or hull), a **per-race tech tree view** for players, and an **admin WYSIWYG tech-tree editor** behind a feature flag. This document is the full spec. Inspect the repo first, then fit everything to its existing language, framework, state management, test runner, and conventions. Do not introduce a new stack unless the repo has no suitable option, and say so when you do.

## 0. How to work

1. Read the repo: find the economy/turn processing, race definition (primary and lesser racial traits, research cost settings per field), ship designer, fleet movement, UI framework, server/API layer, config and feature-flag mechanism, test setup. Write a short plan (`docs/research-tree-plan.md`) listing where each piece will live. Mark every guess as `ASSUMPTION:` and list them at the end of the plan.
2. Build in the phases of section 12. Each phase compiles, passes tests, and is its own commit.
3. Seed data ships with this prompt in a folder called `scale42/` (250 components, 41 hulls, schemas, a cost table, `research.config.json`, `invented-parts.md`, `prt-gates.json`, and a validator). Copy it into the repo's data directory (suggested `data/tech/`). Do not retype parts. Port the validator logic to the repo's language and keep the JSON Schemas as they are.
4. Where this spec says "configurable", put the value in one config file (`research.config.json` or the repo equivalent) with the default stated here. No balance number is hard-coded in logic.
5. Anything not covered: pick the simplest behavior, document it as an `ASSUMPTION:`, and add a test for it.

## 1. Concepts

- **Fields (8):** `energy`, `weapons`, `propulsion`, `construction`, `electronics`, `biotechnology`, `miniaturization`, `planetary` (display name "Planetary/Orbital"). Keep these keys exactly; they are used in every data file.
- **Levels:** each field runs 0 to 42. Every empire starts at the race's starting level in each field (default 0 unless the race defines otherwise).
- **Part:** a component or hull. Each part needs a minimum level in each field (0 means no requirement). A part with several non-zero fields needs all of them. A part with all zeros is available from the start.
- **Total levels:** the sum of an empire's current levels across all 8 fields (0 to 336).
- **Racial traits:** primary trait (PRT) and lesser traits (LRT). The game's five PRTs are `HE`, `AR`, `JoAT`, `IL`, `WM`; part files use exactly these codes for PRT. LRT codes in part files are Stars!-style (section 3.4) and map to the game's own LRTs. **Policy: part files carry no PRT gates except on engines** (the only one today is Settler's Delight, HE). Per-PRT differences are expressed with `techByPRT` (section 3.4).
- **Research budget:** each turn the player sets what percentage of the empire's resources goes to research (section 5.1). That budget is the pool that the per-field percentages then split.

## 2. Research cost

### 2.1 Formula

For an empire with `totalLevels` and a field at level `L`, the cost of reaching level `k = L + 1` is:

```
cost(k) = round( (baseCost[k] + totalLevels * totalLevelFee) * costFactor(field) * slowTechMultiplier )
```

- `baseCost` is the 42-entry table below (index 1 to 42; index 0 is 0).
- `totalLevelFee` = 10 (configurable). `totalLevels` is measured before the level is bought.
- `costFactor` per field comes from the race: **Cheap 0.50, Normal 1.00, Expensive 1.75** (configurable). The race wizard sets this per field; the two new fields (Miniaturization, Planetary/Orbital) default to Normal until the wizard offers them.
- `slowTechMultiplier` is 2 if the race has a "Slow Tech Advances" lesser trait (or the game has a Slow Tech rule), otherwise 1. If the game has no such trait, implement the multiplier and leave it at 1.
- Rounding: round half up to an integer, once, at the end. The cost of the same level never changes between calls with the same inputs.
- Cost is computed per field on demand. Never store a cost; store only progress.

### 2.2 Base cost table (levels 1 to 42)

| Levels | Base cost |
|---|---|
| 1 to 6 | 50, 70, 100, 130, 180, 240 |
| 7 to 12 | 320, 430, 570, 780, 1,030, 1,400 |
| 13 to 18 | 1,880, 2,480, 3,390, 4,490, 6,050, 8,180 |
| 19 to 24 | 10,690, 13,340, 16,040, 18,830, 21,720, 24,660 |
| 25 to 30 | 27,730, 30,860, 34,080, 37,400, 40,770, 44,260 |
| 31 to 36 | 47,820, 51,450, 55,200, 59,010, 62,920, 66,910 |
| 37 to 42 | 70,970, 75,150, 79,380, 83,710, 88,140, 92,620 |

Sum of levels 1 to 42 = **1,185,430**. Fixed constant for tests: `ORIGINAL_REFERENCE_SUM = 677,390`; target = 1.75 times that = 1,185,432.5; the table must be within 0.001 of ratio 1.75 (it is 1.749996). One field from 0 to 42 including the fee, with all other fields at 0, costs 1,194,040. The full table is also in `research-costs.json` in the seed data; load it from there at startup rather than duplicating it in code.

### 2.3 Miniaturization effect

Higher Miniaturization level makes every part cheaper to build: `partCostMultiplier = 1 - min(0.75, 0.04 * miniaturizationLevel)`, applied to the resource and mineral cost of each built part (list prices in the files never change). Configurable (`discountPerLevel` 0.04, `maxDiscount` 0.75). Show the discounted cost in the ship designer next to the list cost.

## 3. Data library: one file per component or hull

### 3.1 Layout

```
data/tech/
  components/<category>/<id>.json      one component per file; category folders: armor, shield, beam-weapon, torpedo,
                                       bomb, engine, scanner, electrical, mechanical, mine-layer, mine-robot,
                                       orbital, planetary-defense, planetary-scanner, terraforming, planetary, combined
  hulls/<id>.json                      one hull per file (ship and starbase)
  slot-types.json                      slot type name -> list of component slot types it accepts
  research-costs.json                  the 42-level table, formula constants, ratio checks
  schema/component.schema.json         JSON Schema draft 2020-12
  schema/hull.schema.json
  meta.json
```

Rules: the file name equals `id` (kebab-case, unique across components and hulls); the folder matches `category` (parts with `constituents` live in `combined/`); a new part is a new file with no code change. Images are referenced by path (`images/components/<id>.png`, `images/hulls/<id>.png`); the files may not exist yet, so the UI needs a placeholder.

### 3.2 Component file (example, a torpedo)

```json
{
  "id": "beta-torpedo",
  "name": "Beta Torpedo",
  "description": "Torpedo: power 12, range 4, accuracy 45%, initiative 1.",
  "category": "Torpedo",
  "slotType": "Torpedo",
  "image": "images/components/beta-torpedo.png",
  "techLevel": { "energy": 0, "weapons": 4, "propulsion": 2, "construction": 0,
                 "electronics": 1, "biotechnology": 0, "miniaturization": 0, "planetary": 0 },
  "requiresPRT": [], "bannedPRT": [], "requiresLRT": [], "bannedLRT": [],
  "cost": { "resources": 6, "ironium": 18, "boranium": 6, "germanium": 4 },
  "mass": 25,
  "stats": { "power": 12, "range": 4, "initiative": 1, "accuracy": 45 },
  "acquisition": "research",
  "mtOnly": false,
  "origin": "stars-derived",
  "verified": true,
  "techSource": "edited-doc"
}
```

Example of a per-PRT override (a part that needs Weapons 36 for everyone, but 31 for WM):

```json
"techLevel":  { "weapons": 36, "energy": 0, "propulsion": 0, "construction": 0, "electronics": 0, "biotechnology": 0, "miniaturization": 0, "planetary": 0 },
"techByPRT":  { "WM": { "weapons": 31 } }
```

Field meanings:

| Field | Meaning |
|---|---|
| `techLevel` | minimum level per field, 0 to 42, all 8 keys required |
| `techByPRT` | optional per-PRT overrides of `techLevel` (section 3.4). Keys are the game PRTs (`HE`, `AR`, `JoAT`, `IL`, `WM`); each value is a partial tech-level object |
| `requiresPRT` / `requiresLRT` | usable only if the race has **one of** these (any-of); empty = no requirement. `requiresPRT`/`bannedPRT` are empty everywhere except engines (policy, section 3.4) |
| `bannedPRT` / `bannedLRT` | not usable if the race has **any** of these |
| `slotType` | the base slot type the part occupies; hull slots list which they accept (`slot-types.json`) |
| `stats` | category-specific numbers (armor, shield, power, range, scanRange, cloakPercent, fuelUsage[11], and so on); extra keys are allowed |
| `acquisition` | `research` or `mysteryTrader` (the part is a Mystery Trader part; see `mtOnly`) |
| `mtOnly` | boolean, default `false`. When true the part is **not researchable** (only obtainable from the Mystery Trader) but keeps its `techLevel`, `techByPRT` and trait gates unchanged. Global switch `mysteryTraderOnly` in config (section 3.6) applies the same rule to every part with `acquisition: mysteryTrader` |
| `origin` | `stars-derived` or `invented`. Invented parts are always `verified: false` until the owner signs them off (see `invented-parts.md`) |
| `allowedHulls` / `bannedHulls` | hull ids the part may or may not mount on |
| `minHullSizeRank` / `maxHullSizeRank` | ship hull size window (1 small, 2 medium, 3 cruiser, 4 large, 5 capital) |
| `engineRole` | engines only: `travel` or `maneuver` (section 7) |
| `constituents`, `combination` | combined parts (section 8) |
| `verified`, `unverifiedFields`, `needsReview`, `techSource` (`edited-doc`, `extrapolated`, `new-engine-rework`, `invented`, `manual`), `notes`, `sources` | bookkeeping; show `needsReview` as a warning in the editor |

### 3.3 Hull file (example)

```json
{
  "id": "battle-cruiser", "name": "Battle Cruiser", "category": "ShipHull", "hullType": "Fighter",
  "shipClass": "Warship", "sizeClass": "capital", "sizeRank": 5, "maneuverEngineSlot": true,
  "techLevel": { "energy": 0, "weapons": 0, "propulsion": 0, "construction": 12, "electronics": 0,
                 "biotechnology": 0, "miniaturization": 0, "planetary": 0 },
  "requiresPRT": [], "bannedPRT": [], "requiresLRT": [], "bannedLRT": [],
  "cost": {"resources": 120, "ironium": 55, "boranium": 8, "germanium": 12},
  "mass": 120,
  "stats": { "armor": 1000, "fuelCapacity": 1400, "cargoCapacity": 0, "initiative": 5, "battleSpeedBase": 1 },
  "slots": [ { "type": "Engine", "count": 1 }, { "type": "ManeuverEngine", "count": 1 },
             { "type": "ShieldElectricalMechanical", "count": 2 }, { "type": "Weapon", "count": 3 } ],
  "image": "images/hulls/battle-cruiser.png", "acquisition": "research", "verified": true
}
```

(The real file has the real cost and the full slot list; the example above is shortened. Starbase hulls use `category: "StarbaseHull"`, have no engine slots, and carry dock, repair and population stats.)

### 3.4 Trait codes, PRT policy and `techByPRT`

**PRT codes in part files are the game's PRTs: `HE`, `AR`, `JoAT`, `IL`, `WM`** (no translation layer needed). LRT codes are Stars!-style: `IFE` Improved Fuel Efficiency, `TT` Total Terraforming, `ARM` Advanced Remote Mining, `ISB` Improved Starbases, `GR` Generalized Research, `UR`, `MA`, `NRSE` No Ram Scoop Engines, `CE`, `OBRM` Only Basic Remote Mining, `NAS` No Advanced Scanners, `LSP`, `BET`, `RS`. If the game's LRT ids differ, add `trait-map.json` in config mapping each game LRT to the part-file codes it counts as holding (one to one by default); a `requiresLRT` passes if the race's code set intersects it, a `bannedLRT` blocks if it intersects. Never rewrite part files to change this.

**PRT policy (owner decision):** every PRT requirement and ban was removed from the tech tree **except on engines**. The only PRT-gated part in the seed data is **Settler's Delight** (`requiresPRT: ["HE"]`, fits only the Mini-Colony Ship). LRT requirements and bans stay as they were. The 80 removed gates (on 72 parts) are listed in `prt-gates.json` for reference, so the owner can re-introduce differences with `techByPRT` instead. The loader accepts `requiresPRT`/`bannedPRT` on any part (they are valid schema), but the validator CLI reports a **policy error** for any non-engine part that has one, and the editor shows the same as a warning. Make that policy check switchable in config (`policy.prtGatesOnlyOnEngines`, default true).

**`techByPRT` (per-PRT tech requirement overrides).** `techLevel` is the default requirement. `techByPRT[P]` is a partial tech-level object: for a race whose PRT is `P`, every field listed there **replaces** the default for that field; fields not listed keep the default.

```
effectiveTechLevel(part, race)[field] = part.techByPRT?.[race.prt]?.[field] ?? part.techLevel[field]
```

- Example: `techLevel.propulsion = 7` and `techByPRT = { "HE": { "propulsion": 5 } }` means Propulsion 5 for HE and 7 for every other PRT (so "tech 5 for one PRT and 7 for all others" is just a default plus one override).
- An override may raise or lower a field. The field should already be non-zero in `techLevel` (the validator errors if it is not; to make a part available only to some PRTs, use `requiresPRT`, which the policy otherwise discourages).
- **Every place that reads a requirement must use `effectiveTechLevel` for the viewing race**: part availability and state, the tech tree view, path-to-item cost, "what unlocks at this level", combined parts (section 8), and the research screen's unlock hints. Only the editor and the "more than 3 unlocks per level" check use the default `techLevel`.
- Keep the data model open to more override axes later (for example per LRT), but implement PRT only.

### 3.5 Loading and validation

- A **library loader** reads the folder tree at startup into an in-memory registry: `parts` (by id), `byCategory`, `byField/level` index, `hulls`, `slotTypes`, `costs`. It exposes read-only typed accessors. No other code reads the files.
- Validate every file against its JSON Schema, and then run cross-file checks; refuse to start (production) or show a full-screen error (development) on any failure:
  - id unique across components and hulls; file name equals id; folder equals category (or `combined`)
  - `allowedHulls`, `bannedHulls`, `constituents` reference existing ids
  - every hull slot type exists in `slot-types.json`
  - a trait is never both required and banned
  - PRT codes are in `{HE, AR, JoAT, IL, WM}`; PRT gates only on engines (policy check, switchable)
  - `techByPRT` keys are game PRTs; each overridden field exists and is non-zero in `techLevel`; values 0 to 42
  - `origin: "invented"` implies `verified: false`; `mtOnly` is a boolean
  - no more than **3** parts unlock at the same level in the same field (hard error in the validator, warning in the editor)
  - a combined part's level in each field is at least that of each constituent
  - cost table: 43 entries (index 0 is 0), strictly increasing, ratio test (section 2.2)
  - engine rules (section 7): every engine has a role; maneuver engines use slot type `ManeuverEngine`; ram scoops set `minHullSizeRank >= 3` (or `allowedHulls`); a hull with `maneuverEngineSlot: true` or `sizeClass: capital` has exactly one `ManeuverEngine` slot and at least one travel `Engine` slot; every other ship hull has none
- **Hot reload in development:** watch the data folder; on change re-validate and swap the registry atomically; if validation fails keep the old registry and surface the errors in the UI and console. In production there is no watcher; load once at startup.
- Provide a CLI (`validate-tech`) that runs the same validation for CI. Library health checks (warnings in the editor, errors in the CLI for the seed data): every field has at least one unlock at level 40 or above and at least 6 distinct unlock levels between 30 and 42.

### 3.6 Config file (`research.config.json`)

Ships in the seed data with these defaults. Everything balance-related lives here.

```json
{
  "maxLevel": 42,
  "prts": ["HE", "AR", "JoAT", "IL", "WM"],
  "generalizedResearch": { "grPrimaryPct": 50, "grOtherPct": 10, "grNormalizeTo100": true },
  "researchBudget": { "defaultPct": 15, "minPct": 0, "maxPct": 100 },
  "mysteryTraderOnly": false,
  "propulsion": { "startingEngineId": "cinder-drive", "heFreePropulsion": 0 },
  "techFeeCoefficient": 10,
  "costFactors": { "cheap": 0.5, "normal": 1.0, "expensive": 1.75 },
  "slowTechMultiplier": 2,
  "featureFlags": { "FEATURE_TECH_EDITOR": false }
}
```

Add the other knobs this spec names (maxed-field policy, miniaturization discount, `availableSoonThreshold`, GR `lockedFieldEfficiency`, `policy.prtGatesOnlyOnEngines`). The research allocation, availability, and editor code read only from here. The editor can edit this file too (section 11).

## 4. Research state and the turn step

Per empire, per field: `level` (0 to 42) and `progress` (integer resource points toward the next level). Plus the allocation (section 5). Starting levels come from the race; the library marks 21 parts as available from the start (all-zero requirements), including the Cinder Drive and the Settler's Delight (HE only). No race gets free Propulsion levels (section 7.6).

The research step runs once per turn, after the game's normal spending:

1. `pool` = the empire's research budget this turn (section 5.1): `round(empireResources * researchBudgetPct / 100)`. Spend all of it on research; if it is 0, skip.
2. Split `pool` across fields by the effective allocation weights (section 5.2; whole percentages for normal races, decimal weights for GR) using the **largest-remainder method** on integers, so the field shares sum exactly to `pool` and the result does not depend on field order (ties broken by the fixed field order).
3. Add each field's share to its `progress`.
4. Resolve level-ups. Repeat until no field levels up: for each field in the fixed order (energy, weapons, propulsion, construction, electronics, biotechnology, miniaturization, planetary), if `level < 42` and `progress >= cost(level + 1)` (using the current `totalLevels`), then `progress -= cost`, `level += 1`. A field may gain several levels in one turn. Leftover progress always carries over (nothing is lost on level-up).
5. A field at level 42 accepts no progress. Its share is handled by the **maxed-field policy**: `redistribute` (default) gives it to the other non-maxed fields in proportion to their effective percentages (if none can take it, or all are zero, split evenly among non-maxed fields); `refund` returns it to the treasury. If all 8 fields are maxed, the whole pool is refunded (the budget is not spent).
6. Emit events for each level gained and for each newly unlocked part (for the notification and the tech tree view).

Cost depends on `totalLevels`, so buying a level in one field makes the others slightly dearer; step 4's fixed order makes that deterministic. Changing allocation never costs progress.

## 5. Player research allocation

### 5.1 Research budget and what gets split

Research works like the original game's research budget, with one addition: the player funds several fields at once.

1. **Budget:** each turn the player chooses a **research budget**: an integer percentage (0 to 100, default `researchBudget.defaultPct` = 15) of the empire's resources. Find the existing place where the empire's total resources are computed and expose `getEmpireResources(empire, turn)`; if the game already has a "percent of resources to research" setting, **use it as this budget** instead of adding a second one. `ASSUMPTION:` record how you resolved it (per empire, not per planet unless the game already does it per planet).
2. **Pool:** `pool = round(empireResources * budgetPct / 100)`. The rest stays available to the game's normal production and spending. Show the budget as a slider on the research screen with the resulting resource amount.
3. **Split:** the pool is split across the 8 fields by the per-field percentage sliders (section 5.2). So the player controls two things: how much of the economy goes to research (budget) and where it goes (field split).

### 5.2 Allocation model

- **Normal races:** `allocation[field]` is an integer percentage 0 to 100 for each of the 8 fields and must total exactly 100. Every field is player-adjustable.
- **Generalized Research (GR) races:** see section 6; the effective weights are decimals computed from config.
- **Default:** race default if the race defines one, otherwise an even split that totals 100 (7 fields at 13, one at 9; document the rule used). For a GR race the default is the GR split with the primary on the field the race wizard picked.
- Validation is on the server (or authoritative game logic): reject a payload that does not total 100 (normal) or does not match the GR rule (GR), has a value outside 0 to 100, changes a locked field, or sets a budget outside `minPct` to `maxPct`.

### 5.3 UI

- A "Research" screen with a **budget slider** (percent of empire resources, with the resulting pool) above the field list, and 8 rows, one per field: name, current level (of 42), progress bar to next level, the next level's cost (with the race's cost factor applied), the allocation slider and a numeric input, the estimated turns to the next level (using the last turn's pool; show "-" when the pool is 0), and the part(s) the next level unlocks.
- Sliders are linked: moving one redistributes the difference across the other unlocked, non-locked sliders in proportion to their current values (largest remainder, never negative). A lock toggle per field pins its value. A running total always reads 100%.
- Quick actions: "All in on one field", "Even split", "Reset to last turn", and "Focus on item" (from the tech tree: sets the split proportional to the remaining cost in each field needed for the chosen part).
- Show a summary: budget %, pool size, points per field this turn, projected level-ups.
- Disabled sliders for GR-locked fields show the lock and the reason.
- Keyboard and screen-reader accessible; no layout shift when values change.

## 6. Generalized Research (GR)

GR is a **split of the research budget** (section 5.1): the budget the player sets still decides how much is paid for research. GR then grants research progress as a percent of that pool, and the percents are allowed to total more than 100.

**Owner decision:** the primary field gets **50% of the pool** and each of the seven other fields gets **10% of the pool**. That is 50 + 7 x 10 = **120% of the pool** in research progress. The empire still pays only the pool.

```
share[primary] = pool * grPrimaryPct / 100     // 50% of the pool
share[other] = pool * grOtherPct / 100         // 10% of the pool
```

- Config (section 3.6): `generalizedResearch.grPrimaryPct` (default 50), `generalizedResearch.grOtherPct` (default 10), `generalizedResearch.grNormalizeTo100` (default `true`). The owner may change these; they are the only knobs. The percents are not scaled to 100. If `grNormalizeTo100` is `false`, the config must already total 100 or loading fails with a clear message. Reject `grPrimaryPct <= 0`, `grOtherPct < 0`, and non-numeric values.
- Integer shares use the largest-remainder method on those percents of the pool, so they sum to 120% of the pool with the defaults (a pool of 1,000 grants 1,200). Show the percents in the UI ("50%" / "10%").
- Other fields are **locked** at their weight (the player cannot raise or lower them). The player may change the primary field at any time at no cost; progress is kept in every field. The primary's weight is whatever the rule gives it and is not directly editable. The race wizard's GR text must read these numbers from config, not hard-code 15%.
- If a locked field is maxed, its share goes to the **primary** field only. If the primary is maxed, its share goes to the other non-maxed fields evenly.
- Optional **GR bonus** (config, default off): `generalizedResearch.lockedFieldEfficiency` multiplies the points that go into locked fields (default 1.0). Leave it at 1.0; expose it so balance can try 1.1 to 1.25 (a GR race wastes less when its locked fields matter).
- The research screen shows locked rows with the lock icon and the reason ("Generalized Research: 10% fixed").

## 7. Engines, slots, and fleet warp

Ship engines are split into two roles, and a small set of hull rules decides where each mounts. All values are in the seed data; the rules below are what the code must enforce.

### 7.1 Engine roles and slot types

- `engineRole: "travel"`: sets how fast the ship moves between stars (warp). Slot type `Engine`.
- `engineRole: "maneuver"`: sets battle speed and initiative; it never moves the ship between stars. Slot type `ManeuverEngine` (accepts only maneuver engines).
- Most ship hulls have `Engine` (travel) slots only. **Hulls with a battle/maneuver engine slot** (`maneuverEngineSlot: true`) have `Engine` slots plus **exactly one** `ManeuverEngine` slot. A travel engine cannot be mounted in a `ManeuverEngine` slot and vice versa. A ship may leave the maneuver slot empty.
- A ship needs at least one travel engine to move between stars (existing rule).
- **Which hulls get the slot.** `sizeClass` is the ship's **physical size** (ram scoops, Pathfinder Drive) and is not the only trigger. The seed data sets `maneuverEngineSlot: true` on:
  - **Capital-size warships** (`sizeClass: "capital"`, `battleSpeedBase` 1): Battle Cruiser, Battleship, Dreadnought, **Nubian** (the late-game all-purpose CapitalShip hull; this is the "Nebula" in the owner's list), and the invented **Leviathan**.
  - **Owner-named capital ships that keep a smaller size class** (so ram-scoop / Pathfinder rules and a slightly higher `battleSpeedBase` stay with physical size): **Meta Morph** (cruiser, base 2; 3 travel engines become 2 + 1 maneuver) and **Galleon** (large, base 2; 4 travel engines become 3 + 1 maneuver).
  - Do **not** add a maneuver slot to freighters, miners, fuel transports, bombers, mine layers, scouts, or mid-size warships, even when they are large. Left out on purpose: Super Freighter and Colossus Freighter (pure freighters), Privateer and Rogue (armed cargo / utility, not capital warships), Mini Morph (medium cousin of Meta Morph), Cruiser and Warden (mid-size warships; Warden was designed "without a capital hull's upkeep"), Super Mine Layer, B-52 Bomber, Ultra-Miner / Maxi-Miner. Starbases have no engines.
- The validator requires: `sizeClass: "capital"` implies `maneuverEngineSlot: true`; a hull with the flag (or capital size) has exactly one `ManeuverEngine` slot and at least one travel `Engine` slot; every other ship hull has none. Adding a new invented capital warship means setting `sizeClass: "capital"`, `maneuverEngineSlot: true`, and including the slot (the editor should do this when those fields are set).

### 7.2 Fleet warp (clear rule)

1. A ship's **maximum warp** = the lowest `maxSafeSpeed` among the travel engines mounted on it (engines of different types can be mixed; the slowest sets the limit).
2. A fleet's **maximum warp** = the lowest ship maximum warp in the fleet. The player orders a warp up to the fleet maximum. (If the game already allows risky "overdrive" above safe speed, keep that behavior using the lowest `maxSafeSpeed`.)
3. Fuel: warp at or below an engine's `freeSpeed` uses no fuel. Otherwise use the game's existing fuel formula with the ship's coefficient at the chosen warp, where the coefficient is `fuelUsage[warp]` of the worst (highest) coefficient among its travel engines. `ASSUMPTION:` if the game has no formula, use `fuelMg = ceil(shipMassKT * (coefficient / 100) * distanceLy / 200)`, and note it for tuning.
4. Show this in the ship designer: ship max warp, fuel per distance at each warp, and a warning when mixed engines hold the ship back ("slowest engine limits warp to N").

### 7.3 Battle speed and initiative

- `battleSpeed = hull.stats.battleSpeedBase + sum(maneuver engine battleSpeedBonus) + existing movement parts`, then clamp to the game's allowed range (suggest 1 to 8).
- `initiative = hull.stats.initiative + sum(maneuver engine initiativeBonus) + existing initiative parts`.
- Hulls without a maneuver slot get battle speed from `battleSpeedBase` and existing movement parts (maneuvering jets and similar). Keep existing battle behavior otherwise.
- `battleSpeedBase` by class (placeholder for balancing): small 3, medium 3, cruiser 2, large 2, capital 1.

### 7.4 Hull size and ram scoops

- Ship hulls have `sizeClass` and `sizeRank`: small 1, medium 2, cruiser 3, large 4, capital 5.
- **Ram scoop engines** (`stats.ramScoop: true`) have `minHullSizeRank: 3`: they mount only on Cruiser-size and larger hulls. The designer must refuse and explain why on smaller hulls.
- To keep scouting and colonizing viable, `Pathfinder Drive` is a cheap, non-ram, fuel-efficient engine with `maxHullSizeRank: 2` (small and medium hulls only). A component's size window applies to ship hulls only; it never blocks starbases.
- `Settler's Delight` (PRT `HE`, the one remaining PRT gate) stays restricted to the Mini-Colony Ship via `allowedHulls`. The Mini-Colony Ship hull itself is no longer PRT-gated; without Settler's Delight it is just a tiny hull.

### 7.5 The engine line-up in the seed data

- **Cinder Drive**: new starting engine, available to everyone with no research. Fine up to warp 4, very fuel-hungry above, unsafe past warp 6. It is much worse than Quick Jump 5.
- **Quick Jump 5**: now a researched engine at Propulsion 2.
- **Pathfinder Drive**: Propulsion 4; small and medium hulls only; efficient to warp 6.
- **Fuel Mizer**: nerfed (heavier and costlier, free only to warp 3, weaker savings, loses its edge above warp 6, safe to warp 8). Still requires the IFE lesser trait.
- **Maneuver engines**: Vector Thruster (battle speed +1), Ion Vector Drive (+2 speed, +1 initiative), Plasma Vector Drive (+3, +2).
- Higher travel engines and the ram scoops keep their data; ram scoops now carry the size restriction.
- **Late-game engines (invented, placeholders):** Slipstream Thruster (Mechanical, +1 warp), Starlance Drive (Propulsion 32; HE 27), Phase Drive (37), Void Scoop (ram scoop, 40, IFE only), Rift Drive (42, free to warp 7), and the maneuver engine Gravimetric Vector Drive (35, +4 battle speed, +3 initiative).
- All engine-rework numbers are balance placeholders marked `verified: false`.

### 7.6 Hyper Expansion and early speed (owner decision)

The Cinder Drive is slow, but **Hyper Expansion gets no free Propulsion 2** (config `propulsion.heFreePropulsion` = 0; do not add any HE starting-tech bonus). If a race wants early speed it **chooses starting tech in the race wizard** like any other race: add a wizard step (or reuse the existing starting-tech/advantage step) where the player can pick starting levels, including Propulsion 2, paying whatever the wizard's cost system charges. Store the result as `race.startingTech` (levels per field). HE races **keep Settler's Delight**: it is a no-research engine (all-zero requirements, `requiresPRT: ["HE"]`) that only fits the Mini-Colony Ship, so HE still has a fast cheap colony ship from turn 1. Nothing else about HE is special in the tech tree.

### 7.7 Migration

Existing designs that use removed or changed engines must still load. On load, flag a design as invalid with a clear message (not crash), and let the player redesign. Do not silently swap parts.

## 8. Miniaturization and combined parts

- **Miniaturization field** has two jobs: it gates combined parts (and a few showcase parts), and it provides the part cost discount in section 2.3.
- A **combined part** is one component that lists `constituents` (ids of normal parts) and a `combination` block `{ "costPremium": 1.25, "cloakCap": 0.90, "jammerCap": 0.95 }`. It occupies one slot of its own `slotType` but acts as all its constituents, saving slots (not resources). The seed data has nine: four early samples (Scout Suite, Stealth Screen, Battle Screen, Phase Veil) and five invented late-game ones (Phantom Suite 33, Aegis Bastion 35, Command Nexus 38, Longshot Array 39, Apex Suite 42).
- Derived values: `mass` = sum of constituent masses; each resource and mineral cost = `ceil(costPremium * sum of constituent costs)`; stats are the sum of the constituents' stats, except that **total cloak is capped at 90% and total jammer (torpedo jamming) at 95%** across the whole ship, however many combined or normal parts are mounted. The designer applies the caps when it totals the ship.
- Gates: `requiresLRT`/`bannedLRT` are the union of the constituents' (PRT gates are empty by policy). The research requirement for a race is, in each field, the maximum of the combined part's own `effectiveTechLevel` and each constituent's `effectiveTechLevel` for that race (so constituent `techByPRT` overrides carry through), plus the part's own Miniaturization requirement. A combined part may carry its own `techByPRT`.
- Cloak stacking: use the game's existing cloak formula; apply the 90% cap to the final percentage.
- The editor offers "Create combined part from..." that proposes derived stats and cost from chosen constituents (editable afterward) and warns if a constituent level is above the combined part's.

## 9. Planetary/Orbital field

Planetary/Orbital is the prerequisite for: mass drivers and stargates, terraforming, planetary defenses and scanners, starbase hulls beyond the basic ones, and orbital items. It is a normal field (same cost table). In the seed data the first mass driver is at Planetary/Orbital 5 (with Energy 6) and the first stargate (100/250) at Planetary/Orbital 7 (with Propulsion 9 and Construction 6); the strongest stargate sits at 41 and the last items (Ultra Driver 14, Oracle Eye 1000X, Total Terraform +/-30) at 42. Invented structures fill the late game: Interdictor Array (33), Aegis Dome (34), Snooper 800X (36), Citadel Station starbase (38), Planetary Lance (40). Several parts (basic planetary scanner, SDI, orbital fort and station, Total Terraform +/-3, Orbital Construction Module, Colonization Module) are available from the start. Nothing in code special-cases these; they are data.

## 10. Per-race tech tree view (player-facing)

Each player sees a tech tree for **their own race**: every component and hull with the research needed to reach it, filtered by their traits.

### 10.1 Availability and state

For a given empire compute, for each part:

- `required[field]` = `effectiveTechLevel(part, race)[field]` (section 3.4): the part's default level with the race's `techByPRT` override applied. All state and cost logic below uses `required`, never the raw `techLevel`.
- `availableToRace`: false if a banned trait matches or a required-trait list is non-empty and has no match (LRTs after the trait map; PRT codes compare directly; in the seed data only Settler's Delight has a PRT gate). Unavailable parts are hidden by default; a toggle "Show parts my race cannot use" shows them greyed with the reason ("Requires PRT: HE", "Banned for your race: NRSE").
- `state` for available parts:
  - `researched`: all 8 field levels met (level >= `required` in every field).
  - `available soon`: not met, but the empire is within 3 total levels of meeting it across the fields (configurable).
  - `locked`: otherwise.
  - **Mystery Trader parts** (`acquisition: mysteryTrader`) are normal parts by default (researchable) with an "MT" badge. A part is **not researchable** when `mtOnly` is true or when config `mysteryTraderOnly` is true and the part is a Mystery Trader part; then it shows "Special: Mystery Trader only" with its level requirement (kept the same) and no "Research this" action; it is still shown as usable once the empire holds it and meets the levels.
- `missing`: per field, `max(0, required[field] - level)`.

### 10.2 Views

1. **Timeline lanes (default):** 8 lanes (one per field), x-axis levels 0 to 42. Each part is a mark at its requirement in each field it needs (circle for single-field, square for multi-field; multi-field parts draw a thin connector between their marks). The empire's current level is a vertical marker per lane. Colors by category group: Hulls, Weapons, Armor, Shields, Engines, Orbital, Systems. Researched marks are filled, available-soon outlined with accent, locked muted.
2. **Graph / path view:** nodes are `(field, level)` thresholds chained along each field and part nodes attached to the thresholds they need. Selecting a part highlights the minimum path: the required threshold in each field and the chain from the empire's current level up to it. Layout can be automatic (layered DAG); with 250 parts keep it responsive (virtualize, cluster by field/level, or collapse by category).
3. **By category (browser):** the familiar list grouped by category (Armor, Shields, Beam Weapons, Torpedoes, Bombs, Engines, Scanners, Electrical, Mechanical, Mine Layers, Mining Robots, Orbital, Planetary Defenses, Planetary Scanners, Terraforming, Combined Parts, Ship Hulls, Starbase Hulls), sorted by requirement, showing state per row.

### 10.3 Interaction

- Filters: field, category, state (researched, soon, locked), text search by name, traits shown/hidden, "new combined parts", "Planetary/Orbital gated".
- Part detail panel: name, description, stats (with category-specific main stat), mass, cost (and discounted cost with the empire's Miniaturization), requirements per field with met/not-met, trait gates, hull rules (allowed/size window), and "unlocks at" info.
- **Path-to-item:** "Research this" button. It shows the levels needed per field, the total resource cost to get there from the empire's current levels (using the race cost factors, Slow Tech, and the `+10 x totalLevels` fee computed level by level as levels are bought), and the estimated turns at the current allocation. Offer "Set allocation to reach this" (section 5.3).
- The tree updates live as levels rise. Newly unlocked parts get a short notification and a marker.
- Works for every race; a race comparison toggle (admin only, behind the editor flag) can show two races side by side.
- Responsive, keyboard navigable, color not the only cue (shape and label too), reduced-motion safe.

## 11. Admin WYSIWYG tech-tree editor

A designer tool for balancing. It reads and edits the same JSON files the game uses.

### 11.1 Feature flag (hard requirement)

- Flag name: `FEATURE_TECH_EDITOR` (or the repo's flag convention). **Default off, and off in every production build** unless explicitly enabled.
- **Client:** when off, the editor code is not bundled (dynamic import behind a build-time constant so it is tree-shaken) and no menu entry, route, or link renders.
- **Server:** when off, every editor route and API endpoint returns **404** (not 403), whether or not the user is an admin, and registers no write handlers. The flag is read once at startup from environment or config; a runtime toggle is allowed only in non-production.
- When on: also require an authenticated user with an admin role. Add CSRF protection to write calls. Log every save with user, time, and a summary of changed files.
- A production safety check: if `NODE_ENV`/the repo's equivalent is production and the flag is on, print a prominent startup warning.

### 11.2 Capabilities

- **Visual tree:** the timeline-lane view from section 10, editable. Click a mark to select; **drag a mark** horizontally to change its level in that field (snap to integers, clamp 0 to 42; show a live warning if the level already has 3 unlocks). Multi-field parts show a mark per field; dragging one edits only that field.
- **Form editing:** a form generated from the JSON Schema for the selected part or hull: text, numbers, enums, the 8 tech levels, a **per-PRT override table** for `techByPRT` (one row per PRT HE/AR/JoAT/IL/WM, one optional cell per field, blank = use default, shows the effective levels per PRT), the `mtOnly` toggle, the `origin` badge, trait pickers (any-of / none-of), cost, mass, stats (typed per category), slots (for hulls), constituents (for combined parts), engine role and hull size window. Inline validation messages from the schema and from the cross-file rules in section 3.5.
- **Raw JSON view:** a code editor pane showing the selected file's JSON with syntax highlighting and live validation. Edits in form, tree, and JSON stay in sync (a bad JSON blocks switching away with an error).
- **Create, clone, delete, rename:** new part from a category template; clone with a new id; delete with a reference check (blocked if something references it); rename id updates the file name and every reference (`constituents`, `allowedHulls`, `bannedHulls`).
- **Validation panel:** all errors and warnings across the library (schema errors, duplicate ids, more than 3 unlocks per level, combined-part level below a constituent, unreachable parts, parts whose gates exclude every race, `needsReview` flags).
- **Diff / preview before save:** a list of changed files with a side-by-side diff of the JSON; "Preview as race" to see how the tree changes for a chosen race profile; summary counts (parts added, changed, removed; per-field unlock histogram before and after).
- **Save:** writes only the changed JSON files, atomically (write to a temp file, then rename), after validation passes. It refuses to save with errors. A save keeps a timestamped backup of the previous version (for example `data/tech/.history/<timestamp>/...`) and respects file-change detection: if a file changed on disk since it was loaded, show a conflict and let the admin reload or overwrite.
- **Undo / redo:** an unlimited-for-the-session history stack for every edit (form, drag, JSON, create, delete, rename) with keyboard shortcuts; "Discard all unsaved changes".
- **Import / export:** export the whole library as a single zip (same folder layout) or one bundled JSON; import a zip or bundle into a draft (validated, shown as a diff, not applied until saved). Export and import the research cost table too.
- **Filters:** by origin (show only `invented` or only `needsReview` / `verified: false`), by MT parts, and by parts with a `techByPRT` override.
- **Balance helpers (nice to have):** per-field per-level unlock histograms; cost-to-reach any part for a chosen race profile (cost factors, GR on/off); a research timeline simulator (given a pool per turn and an allocation, show when each part unlocks); highlight parts above a chosen level.
- **Config editor:** a form for `research.config.json` (GR shares with a live "normalized weights" readout and a 100% check, research budget default, `mysteryTraderOnly`, maxed-field policy, miniaturization discount). Saved with the same diff/backup/atomic rules. Changing the feature flag itself is not possible from the UI.
- **Preview as PRT:** a PRT picker (HE, AR, JoAT, IL, WM) that redraws the tree with each part's effective levels, and highlights parts whose levels differ for that PRT.
- **Cost table editor:** edit the 42 base costs and the fee, with a live check of the sum ratio against the reference and a clear warning when it leaves 1.70 to 1.80.
- **Live game reload:** in development, a successful save triggers the same hot reload as section 3.5.
- The editor never edits per-empire state; it edits the library only.

## 12. Phases

1. **Library:** copy the seed data, schemas, loader, validator CLI, registry, hot reload in development, tests for the loader and validator.
2. **Cost and state:** cost function, research state, turn step with allocation, maxed-field policy, tests.
3. **Allocation UI and GR:** the research screen, linked sliders, GR lock logic and config, server-side validation, tests.
4. **Engines and hulls:** engine roles, slot types, hull size rules, fleet warp, battle speed/initiative, designer validation and warnings, tests.
5. **Combined parts and Miniaturization discount:** derived values, caps, designer totals, tests.
6. **Tech tree view:** availability, states, timeline lanes, path view, category browser, path-to-item, notifications.
7. **Admin editor:** feature flag first (404 behavior and bundling), then read-only view, then editing, save, diff, undo, import/export.
8. **Polish:** accessibility pass, performance pass (about 250 parts), docs.

## 13. Acceptance criteria and tests

All of these exist as automated tests unless marked manual.

**Data**
- Loader reads all files; `components` count equals `250`, `hulls` equals `41` for the seed data; ids unique; every file validates against its schema; the validator CLI exits 0 on the seed data and non-zero on seeded errors (bad level 43, ram scoop without size rule, capital or `maneuverEngineSlot` hull without a maneuver slot, missing constituent, duplicate id).
- Adding a new JSON file for a part (no code change) makes it appear in the registry, the tech tree, and the designer after reload.
- No level in any field has more than 3 unlocks in the seed data; every field has an unlock at level 42 and at least 6 distinct unlock levels between 30 and 42.
- Policy: the only part with a PRT gate is `settlers-delight`; a test fixture with a PRT gate on a non-engine fails the validator CLI with the policy error and passes when `policy.prtGatesOnlyOnEngines` is false.

**Cost**
- `baseCost` has 43 entries, index 0 is 0, strictly increasing, sum of indexes 1 to 42 = 1,185,430, ratio to 677,390 is within 0.001 of 1.75.
- `cost(1)` for a fresh Normal empire = 50; Cheap = 25; Expensive = 88 (87.5 rounds half up); with `totalLevels = 10`, Normal level 1 = 150.
- Cost for the same inputs is identical across calls; Slow Tech doubles; cost never uses stale `totalLevels`.
- One field 0 to 42 with other fields at 0, Normal, including the fee, totals 1,194,040.

**Allocation**
- Budget: with 1,000 empire resources and budget 15%, the pool is 150; budget 0 spends nothing; out-of-range budgets are rejected server-side; if the game already had a research percentage it is reused and not duplicated.
- Non-GR allocation always totals exactly 100; payloads that do not total 100, are out of range, or touch a locked field are rejected server-side with a clear error.
- Slider redistribution keeps the total at 100, never produces negatives, and respects locked rows.
- The turn step distributes the pool with largest remainder so the shares sum exactly to the pool, independent of field order; progress carries over; multiple level-ups in a turn work; a pool of 0 does nothing.
- Maxed field: share is redistributed (default) or refunded per config; all fields maxed refunds the pool.

**GR**
- With defaults (50 / 10): the primary field receives 50% of the pool and each other field receives 10%. A pool of 1,000 grants 500 to the primary and 100 to each other field (1,200 total), independent of field order. The empire pays the pool, not the boosted total.
- `grPrimaryPct = 30, grOtherPct = 10` (total 100) gives 30 / 10 with no scaling; with `grNormalizeTo100 = false` and a total that is not 100, config load fails with a clear message.
- Changing the primary field keeps progress; locked fields cannot be edited through the UI or API; a maxed locked field's share goes to the primary; a maxed primary's share goes evenly to the other non-maxed fields.
- GR applies to the research budget pool (budget % still scales the pool).

**PRT and `techByPRT`**
- For a part with `techLevel.propulsion = 7` and `techByPRT = {HE: {propulsion: 5}}`: effective Propulsion requirement is 5 for HE and 7 for AR, JoAT, IL, WM; other fields are unchanged; state, path-to-item cost, combined-part levels and "unlocks at" all use the effective level.
- A `techByPRT` key outside the five PRTs, or an override of a field that is 0 in `techLevel`, fails validation. Seed overrides: Nova Cutter (WM 31 vs 36), Starlance Drive (HE 27 vs 32), Command Nexus (IL 32 vs 38), Citadel Station (AR planetary 30 vs 38), Planetary Lance (JoAT planetary 36 vs 40).
- Settler's Delight is available to an HE race with no research and hidden from other PRTs; a race with PRT HE has Propulsion 0 at start unless its wizard choices say otherwise (no free Propulsion 2).

**Mystery Trader**
- With defaults, the 12 `acquisition: mysteryTrader` parts are researchable at their listed levels. With `mtOnly: true` on one, or `mysteryTraderOnly: true` in config, they show as not researchable (no "Research this"), keep the same level and trait requirements, and flag-off behavior is unchanged. Default `mtOnly` is false for every part.

**Engines**
- Mixed travel engines: ship max warp is the lowest `maxSafeSpeed`; fleet max warp is the lowest ship max warp.
- A maneuver engine cannot be placed in an `Engine` slot, and a travel engine cannot be placed in a `ManeuverEngine` slot.
- Ram scoops are rejected on small and medium hulls and accepted on Cruiser-size and larger; Pathfinder Drive is rejected on cruiser and larger hulls.
- Battle speed and initiative match the formulas in section 7.3 for a capital hull with and without a maneuver engine.
- Seed hulls with a ManeuverEngine slot are exactly: Battle Cruiser, Battleship, Dreadnought, Nubian, Leviathan, Meta Morph, Galleon. Super Freighter, Privateer, Rogue, Warden, Cruiser and Mini Morph have none.
- Cinder Drive is available with no research; Quick Jump 5 requires Propulsion 2; Fuel Mizer requires the IFE trait; Void Scoop (ram scoop, invented) is rejected on small and medium hulls.

**Combined parts**
- Derived cost equals `ceil(1.25 * sum)` per resource; mass equals the sum; ship totals cap cloak at 90% and jamming at 95%.

**Tech tree view**
- A race with a banned trait does not see the part by default and sees it greyed with the reason when the toggle is on; a required-trait part is hidden from races without it.
- Part state moves from locked to available soon to researched as levels rise; path-to-item reports the right missing levels and cost.
- Search, field, category, and state filters combine correctly. (Manual: keyboard use and screen reader labels.)

**Editor and flag**
- Flag off: editor routes and API endpoints return 404 for anonymous users, normal players, and admins; the editor bundle is absent from a production build (check the build output or bundle analysis); no menu entry renders.
- Flag on without admin role: denied. Flag on with admin: loads.
- Save writes only changed files, atomically, creates a backup, and refuses when validation fails; a stale file triggers a conflict.
- Undo and redo restore exact previous JSON; rename updates references; delete is blocked when referenced.
- Import produces a draft with a diff and does not change files until saved.
- (Manual) Dragging a mark changes only that field's level and shows the 3-unlock warning.

## 14. Seed data summary (what is in `scale42/`)

- **250 components** (counted by folder): 15 armor, 12 shield, 27 beam weapon, 13 torpedo, 17 bomb, 26 engine (16 original, 10 new), 18 scanner, 22 electrical, 14 mechanical, 10 mine layer, 9 mine robot, 18 orbital, 7 planetary defense, 11 planetary scanner, 21 terraforming, 1 planetary, 9 combined.
- **41 hulls:** 35 ship, 6 starbase.
- `origin`: 243 `stars-derived`, 48 `invented` (44 components and 4 hulls: 5 engine-rework engines plus 43 late-game parts, all `verified: false`, listed in `invented-parts.md`). Examples: Void Lance (Weapons 42), Rift Drive (Propulsion 42), Singularity Shield (Energy 39), Adamantine Plate (Construction 37), Leviathan capital hull (Construction 40), Oracle Eye 1000X (Planetary 42), Apex Suite combined part (Miniaturization 42), Regenerative Pod (Biotechnology 42).
- **Every field reaches level 42** and has 6 to 13 distinct unlock levels between 30 and 42. No level has more than 3 unlocks per field.
- `techSource`: `edited-doc` 58 (the owner's hand edits, kept in their original relative order), `extrapolated` 185 (derived from the edits; above the highest level the owner edited in each field they are stretched so the field tops out at 42, so some moved a lot: Propulsion, Biotechnology, Electronics, Planetary), `new-engine-rework` 5, `invented` 43. Three parts carry `needsReview` (Mega Poly Shell, Shadow Shield, Langston Shell: ambiguous cells in the owner's doc, resolved to a best reading). 80 parts are `verified: false`. Show these flags in the editor.
- **PRT gates:** 80 gates on 72 parts were removed; the one kept is Settler's Delight (HE). See `prt-gates.json` for what each removed part used to require (for example stealth parts were SS, mine layers SD, mass drivers PP, smart bombs and jammers IS, and most planetary scanners and defenses were AR-banned). Do not restore them in code; the owner will re-introduce differences through `techByPRT` in the editor.
- **Mystery Trader:** 12 parts keep `acquisition: mysteryTrader` and are researchable for now (`mtOnly` false everywhere).
- Items the owner removed PRT requirements from by hand (Depleted Neutronium, Fielded Kelarium, Shadow Shield, Croby Sharmor, Mini Gun) have none; so does everything else now.

## 15. Open questions to surface in the plan

List these in `docs/research-tree-plan.md` with your chosen default, so the owner can answer them. Do not block on them. (Already decided by the owner and implemented as above: GR 50% of the pool to the primary field and 10% to each other field, PRT gates removed except engines with `techByPRT`, research budget then field split, no free HE propulsion, all fields to 42, Mystery Trader kept with `mtOnly`.)

1. **GR split:** the primary field gets 50% of the research pool and each other field gets 10% (120% of the pool in research progress). The percents are not scaled to 100.
2. **Game rules that used to be PRT gates:** the alternate-reality colonizing module and its restrictions on planetary defenses/scanners, mine layers, mass drivers, stealth and smart-bomb parts were PRT-gated and are now open to everyone. Which of these should become race rules or `techByPRT` entries for HE/AR/JoAT/IL/WM?
3. **Research budget:** default budget percent (15 in the seed config), whether it is empire-wide (assumed) or per planet, and whether production needs a minimum reserve.
4. **Race wizard:** how starting Propulsion 2 (and other starting tech) is priced, and Cheap/Normal/Expensive choices for Miniaturization and Planetary/Orbital (default Normal for both).
5. **Stretched and invented levels:** Propulsion, Biotechnology, Electronics and Planetary/Orbital parts the owner did not edit were stretched toward 42 and the 48 invented parts are placeholders; plus the three `needsReview` parts. Review them in the editor.
6. **Fuel and battle numbers:** the fuel formula, battle speed range, and base battle speeds by hull class are placeholders to tune.

## 16. Definition of done

Everything in section 13 passes (including GR at 50% and 10% of the pool, `techByPRT`, `mtOnly`, and the research budget); the seed data loads and validates; a player can open the research screen, split their leftover resources across fields, see their race's tree, and plan a path to a part; an admin with the flag on can edit and save the library with undo, diff, and import/export; with the flag off the editor does not exist for anyone; docs describe the data format, the config file, the flag, and how to add a part.
