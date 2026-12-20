# Grok Build prompt: random universe events

Hazards (asteroid fields, ionic nebulae, methane clouds), wormholes, asteroid collisions, Mystery Trader, artifact discovery, mineral discovery, and the map that shows them.

**v1.1 (2026-12-13, Jason t79u).** v1.0 was written from Jason t78u. v1.1 records his t79u answers: collision kills some colonists, damages defences, mines and factories by at most 5 to 10%, leaves lots of minerals, and keeps the one-turn warning; artifact chance on first colonization is Low 10%, Medium 15%, High 20%. Everything else in v1.0 is accepted as the default (see "Assumptions and decisions" at the end). Companion to `game-engine-spec.md` v1.3 and `grok-build-prompt.md` v1.3. Spec v1.3 §7.1 and §7.2 and M13 point at this file. Owner: Jason Pirie. Repo: `Adament-Loki/Jason-Stars-` (surveyed on `main` at the time of writing; see "What the repo has today").

## How to use (for Jason or the parent bot; not part of the paste)

1. Paste **everything from "PASTE FROM HERE" down to "Steps"** (the Common brief) into Grok Build, then add **one Step section** (R1, R2, ...). Attach `game-engine-spec.md` (and `ship-designer-spec.md` / `battle-screen-spec.md` if they are not in `docs/specs/` on `main`). One step is one branch and one PR, left open for Jason. Stack each step on the previous one until Jason merges them.
2. **What can start today.** `main` has the universe generator, the battle engine, the research engine, the ship-designer engine and the map, but **no game state, no turn generator, no fleets, no minefields** (spec milestones M2 to M12 are not built). R1, R2, R4 (battle part), R5 (battle part), R12 and the pure-function halves of the other steps can be built on `main` now. The turn-step wiring needs M3 (turn pipeline), M4 (fleets and movement), M5 (scan), M11 (combat) and M12 (space mechanics). Each step says what it needs and what to do if that is missing. The cleanest order is to run R1 and R2 now, then the rest after M12.
3. **This replaces the random-event and Mystery Trader parts of spec M13** (§7.1, §7.2). Terraforming, remote mining, alchemy and the IL env roll stay in M13. Spec v1.3 §7.1 and §7.2 now match this file and M13 points here; the differences from v1.2 are listed next.

### Where Jason's list differs from spec v1.2 (Jason's list wins)

| # | Spec v1.2 | This prompt (Jason, t78u) |
|---|---|---|
| 1 | `settings.randomEvents: boolean` and `settings.mysteryTrader: boolean` (§4.3, §7.1, §7.2) | One **rate per event kind**: Off / Low / Medium / High. Old booleans upgrade (true to all Medium, false to all Off, `mysteryTrader:false` to MT Off). |
| 2 | Only three random events: comet strike, mineral deposit, planetary change (§7.1) | Adds asteroid fields, ionic nebulae, methane clouds, wormholes that open and close, asteroid planetary collision, artifact discovery. Comet strike and planetary change are **kept** as selectable events (Jason did not list them; default Medium equals the spec's 5%). |
| 3 | "Mineral deposit": any random planet, owner told | **Mineral discovery on an owned world** only, rolled per owned planet. Replaces the spec event. |
| 4 | Assumption 16: no ancient artifacts | Stays true for the craig-stars "ancient artifact on 1/3 of planets". **New** artifact discovery on the first-ever colonization of a world is added. |
| 5 | Wormholes exist only from universe creation (§6, M2) with jiggle and jump in M12 | Wormholes are also a **random event**: pairs open and collapse during the game. Jump and jiggle stay in M12. The `wormholePairs` setting is replaced by the rate. |
| 6 | Mystery Trader visible to everyone, rate fixed (§7.2) | Rate selectable (spawn multiplier and trader cap). Visibility stays **global** as in the spec (config switch `scanned` available). |
| 7 | Battle engine has no environment | `BattleSetup.environment` (shield factor, torpedoes disabled) is new. |
| 8 | Fog of war covers planets, fleets, minefields, packets (§8) | Adds natural hazards and wormhole mouths to player intel. |

---

# PASTE FROM HERE: Common brief

You are adding **random universe events** to Jason's Stars!-inspired game in `Adament-Loki/Jason-Stars-` (TypeScript, Node 22, React 19 + Vite 7, npm workspaces `contracts` `engine` `backend` `web`, tests with `node:test` via `tsx --test`). The spec is attached: `game-engine-spec.md` (v1.2; §3.2 determinism, §7 turn order, §7.1 random events, §7.2 Mystery Trader, §8 fog of war, §9 map screen). **The spec wins** wherever this brief does not say otherwise. This brief wins over the spec on the eight points in the table above. Do only the one step you are given, then stop.

## Hard rules (every step)

- **Never push to or merge into `main`.** One step = one branch (`cursor/events-r<N>-<short>`) = one PR, left open for Jason. If the step needs an unmerged PR, branch from it and write "Stacked on #NN" at the top of the PR body. Never force-push a branch someone else pushed.
- **Read the repo yourself before writing code** (the paths below are verified, but check them). Reuse and wrap: `createRng` (`engine/src/rng.ts`), `hash32` (`engine/src/battle/seed.ts`), `boardDistance` and `wrapDelta` (`engine/src/board.ts`), `levelCost` and `ResearchState` (`engine/src/research`), `runBattle` and `buildDesign` (`engine/src/battle`), `computeDesignSpec` (`engine/src/design`). Do not fork them.
- **Engine purity.** No `Math.random`, `Date`, `console.`, `process.` or `node:*` in `engine/src`. `engine/test/purity.test.ts` is a plain substring check over every file in `engine/src`, **comments included**, so do not write those strings even in a comment or an identifier such as `expiryDate`. In turn steps use only + − × ÷ and `Math.floor/round/trunc/sqrt/min/max/abs` (spec §3.2.3: no `exp`, `log`, trig or fractional `pow`). Counts that would need a Poisson draw use `drawCount` (below).
- **Web/engine boundary.** `backend/test/client-boundary.test.ts` fails if any file under `web/src` contains the text `createUniverse` or imports `@jason-stars/engine` other than `/race` or `/research/client`. The map and settings UI need rule labels and a route-risk estimate, so add `@jason-stars/engine/events/client` (types, labels and pure estimators only, no generator) to `engine/package.json` `exports` and widen that test's regex to allow exactly that path.
- **Every number is config.** Constants live in `tech-tree/scale42/events.config.json` (repo convention: one config file per subsystem, like `battle.config.json`), mirrored in `engine/src/events/config.ts` as `defaultEventsConfig` (the engine cannot read files). A test in `engine/test` (it may use `node:fs`) parses the JSON and asserts it equals `defaultEventsConfig`. The spec says these live under `game.config.json → randomEvents`; when M2 creates that file it will reference this JSON, so never copy the numbers.
- **No Stars! copyrighted art, icons, sounds or text.** Draw every hazard, wormhole and trader glyph as original vector shapes in canvas code, or with images made for this repo.
- **Deterministic.** Same game seed and same settings give byte-identical hazards, events and reports. See "RNG streams".
- **Definition of done:** `npm ci && npm test && npm run typecheck && npm run build` green (CI also runs Playwright: `npm run test:e2e -w @jason-stars/web`, so keep it green and add specs for UI work). The PR body has: summary, files changed, how to run, tests run with output, assumptions (also as `ASSUMPTION:` lines in `docs/game-engine-plan.md` if that file exists, otherwise in `docs/random-events.md`), open questions touched with the default used, screenshots at 1280 and 1920 px for UI work, and the last line "Not merged: for Jason to review."
- Keep each PR under about 1,500 changed lines of code (fixtures excluded). Split and say so if it would be bigger.

## What the repo has today (verified on `main`)

- **Universe.** `createUniverse({size, seed, players?})` in `engine/src/create-universe.ts` returns a `Universe` class (`engine/src/universe.ts`) with `planets`, `clusters` and **empty** `wormholes`, `fleets`, `mysteryTraderFleets`, `mineFields` arrays (contracts types `Wormhole`, `Fleet`, `MysteryTraderFleet`, `MineField` are each just `{id, x, y}`). Maps are square, wrap on both axes, edge 1000, 1500, 2000 or 2500 ly (`engine/src/sizes.ts`). Planets sit in clusters of radius 10 to 15 ly (`layout-rules.ts`). Homeworlds are chosen last (`homeworlds.ts`). The generator draws everything from one `createRng(seed)` stream, so **new rolls must use new streams** or every existing universe changes. `engine/test/universe.test.ts` must stay untouched and green. `Planet` has `iron`/`boron`/`germanium` `{surfaceKt, concentration}` with `CONCENTRATION_MAX = 100` and `SURFACE_MAX_KT = 1500` (contracts).
- **Contracts and API.** `contracts/src/index.ts` (types, `parseUniverseRequest` with a strict allowed-key list), `contracts/schema/universe.schema.json` (all `additionalProperties: false`), `backend/src/server.ts` `POST /api/universe` (`createUniverse(parsed.value).toDocument()`), `GET /api/universe`, `UniverseStore` (single committed universe).
- **Web.** `web/src/App.tsx` (header form: size, players, seed, Generate, Random seed, Custom race; views Universe, Research, Ship Designer, Battle, Sandbox), `web/src/MapCanvas.tsx` (canvas, pan/zoom, planet hit test, homeworld ring, selected ring; props `universe`, `selectedId`, `selectedPoint`, `onSelect`, `onSelectPoint`), `web/src/PlanetSummary.tsx`, `web/src/race/Wizard.tsx` (race wizard; there is **no new-game wizard yet**: M6 builds it), Playwright in `web/e2e` with `web/playwright.config.ts` (port 5173).
- **Battle engine** (`engine/src/battle`, PR #18): `runBattle(setup, config?, catalog)`, `wouldFight`, `buildHostility`, `buildDesign` (`design-stats.ts`; `BuiltDesign.shields`, `weaponSlots[].kind: "beam"|"torpedo"` with `capitalMissile`, `sapper`, `gatling` flags, `hasWeapons`), `makeLive` in `run.ts` sets `shieldPool = design.shields * quantity` and `shieldMax`, `weaponSlots()` lists the slots that fire, `fireSlot` sends torpedo-kind slots to `fireTorpedo`. Types in `contracts/src/battle.ts` (`BattleSetup` has `location: {kind:"planet"|"deepSpace"}`, `BattleConfig`, `BattleRecord`, `RecordToken`, `RecordWeapon`). Schemas in `contracts/schema/battle-*.schema.json` (strict). Config in `tech-tree/scale42/battle.config.json` mirrored by `engine/src/battle/config.ts`. The battle spec says cloak does **not** change battle accuracy (battle spec M15); keep that.
- **Design/cloak.** `computeDesignSpec` gives `cloakPercent`, `cloakFullPercent` (cloak units curve, 90% cap), `scanRange`, `penScanRange`, `shield` (`engine/src/design/spec.ts`, `contracts/src/design.ts`).
- **Research.** Eight fields in order `energy, weapons, propulsion, construction, electronics, biotechnology, miniaturization, planetary` (`engine/src/research/fields.ts`). `ResearchState.progress[field]` is the points banked toward the next level. `levelCost({costs, config, nextLevel, totalLevels, factor, slowTech})` (`costs.ts`) is the points needed for a field's next level, and `applyResearchTurn` (`turn.ts`) rolls banked progress into levels. `research.config.json` has `maxLevel: 42` and `mysteryTraderOnly: false`.
- **Not on main:** `GameState`, `generateTurn`, `engine/src/game/*`, fleets, minefields, scan/intel, `PlayerView`, the AI workspace. When this brief says "step N" it means the §7 step of the spec.

## Wiring rule (what to do when a milestone you need is not on your base)

1. Check the base branch for the module (for example `engine/src/game/steps/move.ts`). If it exists, wire your hook into it and add a golden turn test (spec §15.2).
2. If it does **not** exist: build your logic as a **pure function** in `engine/src/events/` with unit tests that pass plain data (a fleet path, a battle location, a list of planets). Register it in `engine/src/events/hooks.ts` (a list of `{step, id, wired: boolean}`) and add `engine/test/events-wiring.test.ts` that prints the unwired hooks and fails if a hook says `wired: true` but its step module does not import it. Do **not** create `generateTurn`, `GameState` or fleet code yourself. Say in the PR body which hooks are waiting on which milestone.

## Settings and rates

```ts
type EventRate = "off" | "low" | "medium" | "high";
// Fixed order; also the draw order inside step 20.
const RANDOM_EVENT_KINDS = ["asteroidField", "ionicNebula", "methaneCloud", "wormhole", "asteroidCollision",
  "mysteryTrader", "artifactDiscovery", "mineralDiscovery", "cometStrike", "planetaryChange"] as const;
type RandomEventKind = (typeof RANDOM_EVENT_KINDS)[number];
type RandomEventSettings = { schema: "randomEventSettings"; schemaVersion: 1; rates: Record<RandomEventKind, EventRate> };
// GameSettings.randomEvents: RandomEventSettings   (replaces both booleans, spec §4.3)
// UniverseRequest.events?: RandomEventSettings      (optional; omitted = no hazards, output identical to today)
```

- Default is **Medium for every kind** (accepted default). Presets in the UI: **All off**, **Default (all Medium)**, **All high**.
- Settings are fixed at game start and hashed into `settingsHash`. No mid-game rate changes.
- `upgradeLegacyEventSettings({randomEvents, mysteryTrader})`: `randomEvents:false` gives all Off; `true` gives all Medium; `mysteryTrader:false` forces MT Off.

### Probability table (tunable constants, `tech-tree/scale42/events.config.json`)

```json
{
  "schemaVersion": 1,
  "defaultRate": "medium",
  "mly2": 1000000,
  "hazards": {
    "asteroidField": { "initialPerMly2": {"off":0,"low":2,"medium":4,"high":8},
      "spawnPerYearPerMly2": {"off":0,"low":0.005,"medium":0.01,"high":0.02},
      "maxActivePerMly2": {"off":0,"low":4,"medium":8,"high":16},
      "radiusLy": [20, 60], "lifetimeYears": null,
      "damageFactor": 0.8, "hitChanceFactor": 1.0, "minefieldProfile": "standard" },
    "ionicNebula": { "initialPerMly2": {"off":0,"low":1,"medium":2,"high":4},
      "spawnPerYearPerMly2": {"off":0,"low":0.005,"medium":0.01,"high":0.02},
      "maxActivePerMly2": {"off":0,"low":2,"medium":4,"high":8},
      "radiusLy": [40, 120], "lifetimeYears": [30, 80], "shieldFactor": 0.5, "negateCloak": true },
    "methaneCloud": { "initialPerMly2": {"off":0,"low":1,"medium":2,"high":4},
      "spawnPerYearPerMly2": {"off":0,"low":0.01,"medium":0.02,"high":0.04},
      "maxActivePerMly2": {"off":0,"low":3,"medium":6,"high":12},
      "radiusLy": [30, 80], "lifetimeYears": [10, 30], "disabledWeaponKinds": ["torpedo"] },
    "placement": { "clearOfHomeworldsLy": 60, "maxTries": 50, "activeDelayYears": 1 }
  },
  "wormhole": {
    "initialPairsPerMly2": {"off":0,"low":2,"medium":4,"high":8},
    "spawnPerYearPerMly2": {"off":0,"low":0.01,"medium":0.02,"high":0.04},
    "maxPairsPerMly2": {"off":0,"low":4,"medium":8,"high":16},
    "minMouthSeparationFractionOfEdge": 0.25, "clearOfPlanetsLy": 6, "clearOfHomeworldsLy": 60,
    "stabilityWeights": {"rockSolid":1,"stable":2,"mostlyStable":3,"average":4,"slightlyVolatile":3,"volatile":2,"extremelyVolatile":1},
    "collapsePerYear": {"rockSolid":0,"stable":0,"mostlyStable":0.005,"average":0.01,"slightlyVolatile":0.02,"volatile":0.04,"extremelyVolatile":0.08}
  },
  "asteroidCollision": {
    "perYear": {"off":0,"low":0.03,"medium":0.06,"high":0.12},
    "firstYearOffset": 10, "ownedSafeYears": 20, "ownedTargetShare": 0.6, "warnYears": 1,
    "popLossPct": [5, 20],
    "factoryLossPct": [5, 10], "mineLossPct": [5, 10], "defenseLossPct": [5, 10],
    "surfaceKtEachMineral": [1000, 3000],
    "concentration": {"minerals": 3, "points": [15, 30]},
    "concentrationCap": 100
  },
  "mineralDiscovery": { "perOwnedPlanetPerYear": {"off":0,"low":0.0025,"medium":0.005,"high":0.01},
    "firstYearOffset": 10, "concentrationPoints": [5, 15], "surfaceKt": [100, 500], "concentrationCap": 100 },
  "artifactDiscovery": { "chance": {"off":0,"low":0.10,"medium":0.15,"high":0.20}, "pointsFractionOfNextLevel": 0.10, "minPoints": 500 },
  "mysteryTrader": { "spawnMultiplier": {"off":0,"low":0.5,"medium":1,"high":2}, "maxTraders": {"off":0,"low":3,"medium":5,"high":8},
    "firstSpawnYearOffset": 40, "evenYearsOnly": true, "spawnN": [7,7,7,7,7,7,7,4,4,3,2], "visibility": "all" },
  "cometStrike": { "perYear": {"off":0,"low":0.025,"medium":0.05,"high":0.10}, "firstYearOffset": 10, "ownedSafeYears": 20 },
  "planetaryChange": { "perYear": {"off":0,"low":0.025,"medium":0.05,"high":0.10}, "ownedSafeYears": 20, "safeColonistCap": 5000 },
  "visibility": { "hazards": "scanned" }
}
```

Notes: `perMly2` means per million square light years (a small map is 1.0, huge is 6.25). Counts are `round(rate value × area / mly2)`. Medium wormholes (4 pairs per Mly²) equal the spec's "auto = 1 per 250k ly²". Comet and planetary-change details (size table, minerals, env shifts, colonist kill %) are the spec §7.1 numbers and move into this config in R11. `drawCount(rng, expected)` = `floor(expected)` plus 1 when `rng() < expected − floor(expected)` (no `exp` or `log`).

## Data shapes (contracts; add to `contracts/src/events.ts` and re-export from `index.ts`, with JSON Schemas 2020-12 in `contracts/schema/events.schema.json`, `additionalProperties: false`)

```ts
type HazardKind = "asteroidField" | "ionicNebula" | "methaneCloud";

// A natural circular region. Distances wrap on both axes (use boardDistance / wrapDelta).
type Hazard = {
  id: string;                 // "hazard-<n>" from nextId.hazard
  kind: HazardKind;
  x: number; y: number;       // centre, integer ly in [0, edge)
  radius: number;             // integer ly, from config radiusLy
  createdYear: number;
  activeFromYear: number;     // createdYear + activeDelayYears (1) for events; createdYear at universe creation
  expiresYear: number | null; // null = permanent. NEVER sent to players.
};
const isActive = (h: Hazard, year: number) => h.activeFromYear <= year && (h.expiresYear === null || year < h.expiresYear);

// Wormholes use the spec's pair type (§4.8). If it is not on your base, add it exactly as written there.
// WormholePair = { id; a:{x,y}; b:{x,y}; stability: "rockSolid"|...|"extremelyVolatile"; yearsAtPosition: number }
// Universe document gets two OPTIONAL additive keys (schemaVersion stays 1; M2 migrates per spec §4.8, leave TODO(M2)):
//   hazards?: Hazard[]   wormholePairs?: WormholePair[]
// "hazards" and "wormholePairs" are written only when createUniverse received "events". Without it the document is byte-identical to today.

// Pending collision, kept in GameState (spec §4.5 gains: hazards: Hazard[]; scheduledEvents: ScheduledEvent[];
// nextId.hazard, nextId.scheduledEvent; PlanetState.everColonized: boolean)
// The collision has no size: its losses and mineral bonus are rolled at impact (Effects, defined 5).
type ScheduledEvent = { id: string; kind: "asteroidCollision"; planetId: string; scheduledYear: number; impactYear: number };

// Fog-of-war memory (spec §4.9 PlayerIntel gains these)
type HazardIntel = { id: string; kind: HazardKind; x: number; y: number; radius: number; firstSeenYear: number; lastSeenYear: number; stale: boolean };
type WormholeIntel = { id: string; mouths: { end: "a" | "b"; x: number; y: number; seenYear: number }[]; linked: boolean };
// PlayerIntel.hazards: Record<string, HazardIntel>   PlayerIntel.wormholes: Record<string, WormholeIntel>

// PlayerView (spec §10.3) gains: hazards: HazardView[] (HazardIntel without ids of hidden state), wormholes: WormholeIntel[],
//   incomingAsteroids: { planetId; impactYear }[] (only planets the player owns or currently scans),
//   mysteryTraders (spec §7.2: position, heading, warp; never rewardType).
// Whitelist every field in projectView (spec §8). Never expose expiresYear, activeFromYear, scheduledEvents of other players, or rewardType.

// Battle environment (contracts/src/battle.ts, optional field on BattleSetup and on BattleRecord)
type BattleEnvironment = {
  hazards: { id: string; kind: HazardKind }[];  // the hazards covering the battle location
  shieldFactor: number;                         // 1 normally, 0.5 inside an ionic nebula
  torpedoesDisabled: boolean;                   // true inside a methane cloud
};
// RecordWeapon gains disabled?: true  (torpedo-kind slots that could not fire).
```

## Where each event runs in the turn (spec §7 numbering)

| Step | Module (in `engine/src/game/steps/` when it exists) | What this work adds |
|---|---|---|
| 5 and 24 | `fleetColonize` | **Artifact roll** when a world is colonized for the first time ever (R9). |
| 8, 23 | `mysteryTraderMove`, `mysteryTraderMeet/Spawn` | Spec §7.2 unchanged, but the spawn roll and the trader cap use the rate (R10). |
| 9 | `fleetMove` | **Asteroid field hits** along each path, after the player-minefield hits (R3). **Wormhole jumps** (R6; the mechanics belong to M12). Only hazards with `isActive(h, year)`. |
| 20 | `random-events.ts` | Fixed sub-order: **20.1** drop expired hazards; **20.2** hazard spawns (asteroidField, ionicNebula, methaneCloud) (R3); **20.3** wormholes: collapses, then spawns (R6); **20.4** asteroid collision: resolve impacts scheduled for this year, then roll a new one and warn (R7); **20.5** comet strike (R11); **20.6** planetary change (R11); **20.7** mineral discovery, owned planets by id (R8). Then the IL env roll (spec). Things created in step 20 of year Y become active in year Y+1, so a battle at step 21 of year Y never uses a hazard nobody could have known about. |
| 21 | `fleetBattle` | Build `BattleSetup.environment` from the hazards active this year at the battle location (planet or fleet x,y) (R4, R5). |
| 31 | `scan` | Ships inside an ionic nebula have **cloak 0** for detection (R4). Hazard and wormhole **detection**: new intel, stale marking, messages (R3, R6). |

## Effects, defined

**Inside a hazard** means `boardDistance(point, centre) ≤ radius` (wrap-aware). A fleet is inside at the end of its move; a battle is inside when its location point is. Overlapping hazards of different kinds all apply; overlapping hazards of the same kind do not stack (flags, not multipliers).

1. **Asteroid field** (natural minefield for everyone, nobody owns it). A fleet that travels a segment through the disc rolls a hit exactly as it would for a **standard minefield** from M12 (`game.config.json → minefield.standard`: safe warp, hit chance per ly travelled inside, per-hit damage, damage spread over the ships, no shield help). Differences: no owner, cannot be swept or detonated, never decays on its own, and **per-hit damage × `damageFactor` (0.8)**, hit chance × `hitChanceFactor` (1.0). Length inside = the chord of the (unwrapped) segment against the disc, computed with `sqrt`. A fleet that stays put is not hit (Stars! rule for minefields). Planets are unaffected. If M12 is not on your base, put the placeholder numbers (`safeWarp 4`, per-ly chance 0.3%, per-hit damage 100, all marked placeholder) under `minefield.standard` in `events.config.json` and say so in the PR; M12 later replaces them.
2. **Ionic nebula** (looks like a minefield on the map). (a) In any battle inside it, every combatant's shield value is × `shieldFactor` (0.5, floored per ship): `shieldPool` and `shieldMax` both use it, so regenerating shields cap at the reduced value; this includes starbases; planetary defence has no shields. (b) **All cloak is negated**: for scanning (step 31) a fleet inside has cloak 0, whatever its `cloakPercent`, tachyon detectors or WM built-in cloak. Cloak never affected battle accuracy and still does not.
3. **Methane cloud.** In any battle inside it, every **torpedo-kind weapon slot cannot fire**: that means torpedoes and capital missiles (`kind === "torpedo"`, including `capitalMissile`). Beams, sappers and gatlings work. Disabled slots are removed from `BuiltDesign.weaponSlots` **before** `hasWeapons`, plan traits, attractiveness and `buildHostility` run, so a torpedo-only fleet counts as **unarmed** there (it cannot start a fight and is not a "has torpedo" threat). Record the slots as `RecordWeapon.disabled` so the viewer can grey them out.
4. **Wormhole** (random event: pairs open and collapse). A pair has two mouths a and b with a stability. A fleet that arrives at a mouth jumps to the other, per M12. This work owns **opening** (spawn) and **closing** (collapse); M12 owns jump, jiggle and degrade. Mouths are never on a planet and never near a homeworld.
5. **Asteroid planetary collision** (Jason, t79u: kills some colonists, damages defences, mines and factories by 5 to 10% at most, leaves lots of minerals). `warnYears` (1) before impact the planet's owner and any player currently scanning the planet get `asteroidWarning` and the pending event appears in `PlayerView.incomingAsteroids`. At impact (step 20, year `impactYear`) the effects are rolled once per impact, from the impact's own draws, with no size classes:
   - **Colonists killed**: a percentage rolled evenly (inclusive integers) in `popLossPct` (5 to 20%) of the colonists on an owned planet, rounded down, never below 0. AR races live on starbases and lose no colonists. Unowned planets have no colonists.
   - **Factories, mines and planetary defences**: each loses a percentage rolled independently (inclusive integers) in its own range, `factoryLossPct`, `mineLossPct`, `defenseLossPct` (each 5 to 10%), rounded down, never below 0, never more than 10%. Queued items are kept. Starbases in orbit are unharmed.
   - **Lots of minerals**: **surface minerals** of all three types each get `surfaceKtEachMineral` (1,000 to 3,000 kT, rolled independently per mineral). **Concentration** of all three mineral types rises by `points` (15 to 30, one roll per mineral), clamped to `concentrationCap` (100). `env` and `baseEnv` do not change.
   - Target: with probability `ownedTargetShare` a random owned planet (skipped while `year < startYear + ownedSafeYears`), otherwise any planet. Unowned impacts are silent to players without a scan there; players see the result at their next scan. No deflection.
   - Draw order in the stream (step 20.4): warning roll, target, then at impact: colonist %, factories %, mines %, defences %, surface kT for iron, boron, germanium, concentration points for iron, boron, germanium.
6. **Mineral discovery** (owned planets only). Each year, every owned planet (by id) rolls `perOwnedPlanetPerYear` after `firstYearOffset`. On a hit: pick one of the planet's three minerals at random; raise its concentration by `concentrationPoints` (clamped to `concentrationCap`); **and always** add `surfaceKt` kt to the surface of that mineral. A planet already at the cap still gets the surface kt. Owner only is told.
7. **Artifact discovery** (first colonization only). When `fleetColonize` settles a planet whose `everColonized` is false (homeworlds and starting colonies are set true at game creation; invasions and recolonizing a dead colony do not count; a lost colony race gives it to the winner only), roll `chance`. On success pick one research field uniformly among those below `maxLevel` (none left: no artifact). `points = max(floor(pointsFractionOfNextLevel × levelCost(nextLevel of that field)), minPoints)` using the **same `levelCost` call as step 16** (race cost factor, slow-tech and total-levels included). Add `points` to `research.progress[field]`; levels roll over at the next `applyResearchTurn` (same turn if colonized at step 5, next turn if at step 24). Colonizer only is told. `everColonized` becomes true either way.
8. **Mystery Trader.** Spec §7.2 as written, with the rate scaling: each eligible year draw `n` from `spawnN` and spawn when `rng() < spawnMultiplier / n` and fewer than `maxTraders` exist. Reward weights, travel, meeting and 5,000 kT rule are unchanged. **Part gifts still need their normal tech levels to be used in a design (Jason, t75u)**: keep the existing check and add a test. MT parts stay researchable.
9. **Comet strike and planetary change**: spec §7.1 rules and audiences, chance from the rate table.

## Fog of war

- **Detection.** A player detects a hazard when, at step 31, any scan source of theirs (an owned planet's scanner, a fleet's `scanRange`; not `penScanRange`) satisfies `boardDistance(source, centre) ≤ range + radius`, or a fleet of theirs is inside it, or was hit by it this turn. A wormhole mouth is detected when it is within `scanRange` of a source. Only `isActive` hazards are detected.
- **Memory.** Detection writes `PlayerIntel.hazards[id]` / `wormholes[id]`. If a remembered hazard no longer exists and one of the player's sources now covers its disc, drop it and send `hazardGone`. If it is not covered, keep it with `stale: true` ("last seen year N"). Spawns and expiries are silent to everyone who has not scanned them.
- **Mystery Traders** are visible to all players (spec §7.2) unless `visibility: "scanned"`.
- **Preview.** The host's universe preview (generator screen, before a game starts) may show everything: the map takes a `fogOfWar: false` data source in that case.

## Messages (turn report)

Add these `GameEvent.type` values to the contracts union, i18n templates in `web/src/game/messages.ts` (or `web/src/events/messages.ts` until M6 creates it), and "go to" links to the map point. `audience` is who gets it.

| type | audience | text (templates; `{}` are payload fields) |
|---|---|---|
| `hazardDetected` | the detecting player | "Scanners at {source} detect {kindLabel}, {radius} ly across, near ({x}, {y})." |
| `hazardGone` | players who had it in intel and now see it gone | "The {kindLabel} near ({x}, {y}) is gone." |
| `hazardDamage` | fleet owner | "{fleet} struck an asteroid field near ({x}, {y}): {damage} damage, {shipsLost} ships lost." |
| `hazardEntered` | fleet owner, once on entry | "{fleet} entered {kindLabel}. {effectLine}" where `effectLine` is "Cloaking does not work here." / "Shields are halved in battle here." / "Torpedoes cannot fire in battle here." |
| `wormholeDetected` | the detecting player | "Scanners at {source} detect a wormhole mouth near ({x}, {y})." |
| `wormholeCollapsed` | players who see it gone | "The wormhole near ({x}, {y}) has collapsed." |
| `asteroidWarning` | owner and scanning players | "An asteroid is on course for {planet}. Impact expected in {years} year." |
| `asteroidImpact` | owner (and scanning players, who see only "An asteroid struck {planet}.") | "An asteroid struck {planet}: {popKilled} colonists killed, factories -{factoryLoss}, mines -{mineLoss}, defences -{defenseLoss}, minerals added: +{ironKt} kT ironium, +{boronKt} kT boranium, +{germaniumKt} kT germanium, concentration now {ironConc}% / {boronConc}% / {germaniumConc}%." |
| `mineralDiscovery` | owner | "Miners on {planet} struck a rich new {mineral} deposit: concentration {from}% to {to}%, +{kt} kT on the surface." |
| `artifactFound` | colonizer | "Colonists on {planet} unearthed an alien artifact. It adds {points} research points in {field}." |
| `cometStrike`, `planetaryChange` | spec §7.1 | unchanged |
| `mtSpawned` ... `mtAlreadyRewarded` | spec §7.2 | unchanged |
| battle report | participants | one extra line at the top of the battle summary: "Fought inside an ionic nebula: shields halved." / "Fought inside a methane cloud: torpedoes disabled." |

## RNG streams (spec §3.2)

Every stream is `createRng(hash32(key))` with its own key, so changing one rate or adding one event never shifts another's draws. Keys: universe creation `<seed>:events:init:<kind>`; step 20 `<gameSeed>:<year>:events:<kind>` and, per entity, `<gameSeed>:<year>:events:<kind>:<entityId>` (for example `...:mineralDiscovery:planet-17`); artifact `<gameSeed>:<year>:artifact:<planetId>`; Mystery Trader `<gameSeed>:<year>:mystery-trader` (spec). Iterate planets, hazards and fleets in id order. Within one stream always draw in the same order and draw even when a roll is skipped by a cap, so a cap change does not shift later draws.

## Tests every step must include

- Determinism: same seed and settings run twice give deep-equal results; a different seed differs.
- Rate Off for the kind: no state change, no messages, no rng draws that affect other kinds.
- Stream independence: changing kind A's rate leaves kind B's output identical.
- `engine/test/purity.test.ts` and `backend/test/client-boundary.test.ts` still pass.
- Messages: a snapshot of each new message's audience and rendered text.
- Fog-leak (when `projectView` exists): mutating a hazard the player cannot detect leaves their view byte-identical; `expiresYear` and MT `rewardType` never appear in any view.

---

# Steps (paste one per run, in order; each is one PR)

Every step ends with: run the full check (`npm ci && npm test && npm run typecheck && npm run build`, plus `npm run test:e2e -w @jason-stars/web` for UI), open the PR, leave it unmerged, and stop.

## Step R1: settings and event framework  (`cursor/events-r1-settings-framework`, base `main`)

**Goal:** the rate settings exist end to end (contract, engine helpers, config, UI, API), but no event has an effect yet.

1. `contracts/src/events.ts` + `contracts/schema/events.schema.json`: `EventRate`, `RANDOM_EVENT_KINDS`, `RandomEventSettings`, the `Hazard`, `ScheduledEvent`, `HazardIntel`, `WormholeIntel`, `BattleEnvironment` types and the event `type` names from the message table (as a string union exported for the later `GameEvent`). `parseRandomEventSettings(input)` strict (unknown keys, unknown kinds, unknown rates rejected, missing kinds rejected). Extend `UniverseRequest` and `parseUniverseRequest` with optional `events` and `universe.schema.json`'s `universeRequest` (additive; every existing request still parses; `schemaVersion` stays 1).
2. `tech-tree/scale42/events.config.json` (the table above, exactly) + `engine/src/events/config.ts` (`defaultEventsConfig`, `resolveEventsConfig(partial)` deep merge like `resolveConfig` in `battle/config.ts`) + a sync test.
3. `engine/src/events/`: `rates.ts` (`rateValue(table, rate)`, `defaultEventSettings()`, `eventPreset("allOff"|"default"|"allHigh")`, `upgradeLegacyEventSettings`), `streams.ts` (`eventStream(key)` = `createRng(hash32(key))`, `drawCount`), `hooks.ts` (the wiring list), `framework.ts` (`runRandomEvents(ctx)` that runs the registered step-20 handlers in the fixed sub-order with `{id, run}` entries; handlers are empty now and later steps register theirs; a test pins the order), `client.ts` (labels, descriptions, preset names; exported as `@jason-stars/engine/events/client` and allowed in the boundary test).
4. `backend/src/server.ts` `POST /api/universe`: accept and validate `events` (400 `bodyInvalid` on a bad one). It is passed through but not used until R2. `web/src/api.ts` sends it.
5. `web/src/events/RandomEventsPanel.tsx` (+ css): a dialog opened by a **Random events** button in the generator form of `App.tsx` (beside **Custom race**). One row per kind: name, one-line plain-language description from `client.ts`, and a four-way segmented control **Off / Low / Medium / High** (radio group, arrow keys work, visible focus). Preset buttons: All off, Default, All high. The choice is held in `App` state and sent with Generate. The panel is a reusable component the M6 new-game wizard will mount unchanged.

**Acceptance:** every request that omits `events` behaves exactly as today; a request with a bad `events` is rejected; the panel round-trips a setting through the request; keyboard-only use works; upgrade helper maps the old booleans as specified.
**Tests:** contracts parse/schema tests (valid, and at least five invalid: unknown kind, unknown rate, missing kind, extra key, wrong schema); config sync; `rateValue` for every rate; presets; `drawCount` edge cases (expected 0, 0.5, 2.0, 2.999); framework order test; backend API test for the new field; Playwright: open panel, choose **All high**, set one row to Off, generate, request body contains the choice (intercept `POST /api/universe`).
**Messages:** none yet.

## Step R2: hazards and wormholes in the universe  (`cursor/events-r2-universe-hazards`, base R1)

**Goal:** a generated universe can contain the three hazard kinds and wormhole pairs, deterministic and independent of planets. No gameplay effect yet.

1. `engine/src/events/place-hazards.ts`: `placeInitialHazards({seed, edge, planets, homeworlds, settings, config})` returns `{hazards, wormholePairs}`. Per kind, in `RANDOM_EVENT_KINDS` order: count = `round(initialPerMly2[rate] × edge² / mly2)`; for each, draw integer centre and radius (`radiusLy`), reject and retry (`maxTries`) if the disc (radius + `clearOfHomeworldsLy`) contains a homeworld; draw `lifetimeYears` (null for asteroid fields) into `expiresYear = 2400 + lifetime` (initial hazards start at year 2400). Wormholes: both mouths random, not within `clearOfPlanetsLy` of any planet or `clearOfHomeworldsLy` of a homeworld, mouths at least `minMouthSeparationFractionOfEdge × edge` apart (wrap-aware); stability by `stabilityWeights`; `yearsAtPosition: 0`. Ids `hazard-1...`, `wormhole-1...`. Streams `<seed>:events:init:<kind>`. Use a coarse grid or the planet list directly; there are at most about 5,700 planets and about 100 hazards.
2. `createUniverse(input)` takes optional `events`; `Universe` gets `hazards` and `wormholePairs` getters; `toDocument()` writes `hazards` and `wormholePairs` **only when `events` was given**. Planet output must not change. Update `universe.schema.json` (optional keys, `hazard` and `wormholePair` `$defs`) and the contracts `Universe` type (optional fields). `backend POST /api/universe` passes `events` through.
3. The generator status line adds counts ("4 asteroid fields · 2 ionic nebulae · 2 methane clouds · 4 wormholes"). The map itself stays as is until R12.

**Acceptance:** with `events` omitted or all Off the document is byte-identical to today for every size and the existing seeds; with events on, `planets` and `clusters` are identical to the no-events universe; counts match the rate table (medium small map: 4 / 2 / 2 / 4); no hazard disc covers a homeworld within clearance; mouths respect the rules; two runs are identical.
**Tests:** `engine/test/events-placement.test.ts`: determinism, count by size and rate (all 4 sizes × 4 rates), homeworld clearance over seeds 1 to 20, wormhole separation and planet clearance, planets unchanged, per-kind stream independence (change the nebula rate: asteroid fields identical), document passes the JSON Schema with Ajv. `universe.test.ts` unchanged and green.
**Messages:** none.

## Step R3: asteroid fields  (`cursor/events-r3-asteroid-fields`, base R2; needs M3, M4, M12 for wiring)

**Goal:** hazards live and die during a game (all three kinds, generic), and asteroid fields hurt fleets that cross them.

1. `engine/src/events/hazards.ts`: `isActive`, `hazardContains(h, point, edge)`, `segmentLengthInside(a, b, h, edge)` (unwrap the segment with `wrapDelta`, chord via `sqrt`; also covers a segment that wraps the map edge and a disc that straddles an edge), `hazardsAt(state, point)`, `spawnHazards(ctx)` (step 20.2: first drop hazards with `expiresYear ≤ year` (20.1), then for each hazard kind draw `drawCount(rng, spawnPerYearPerMly2[rate] × area)` new hazards, skipping when `maxActivePerMly2` is reached but still drawing; `activeFromYear = year + activeDelayYears`; ids from `nextId.hazard`).
2. `resolveAsteroidHits(fleet, path, warp, hazards, rules)`: for each active asteroid field the segment crosses (id order), compute ly inside and call M12's standard-minefield hit function with `owner: null`, `damageFactor` and `hitChanceFactor`. Wire it into the step 9 module right after the player-minefield hits. If M12 is absent, follow the fallback in "Effects, defined" 1.
3. Detection (step 31): `detectHazards(state, playerNum)` pure, writes intel, returns messages `hazardDetected`, `hazardGone` (and `hazardEntered` for fleets that end the turn inside a hazard they were not in before). Wire into `scan` (M5) or register as an unwired hook.
4. `GameState` gains `hazards` and `nextId.hazard`; the golden `expected-state.json` files are refreshed in this PR and the diff explained.

**Acceptance:** a fleet crossing an active asteroid field at a warp above the safe speed takes damage with the standard chance and 0.8 × the standard per-hit damage; a fleet that stays inside or only touches the rim at or below safe warp is not hit; ships destroyed are reported; fields spawn at the table rate and never exceed the cap; a new hazard is inactive in its creation year; an expired hazard is removed; the field is not visible to a player until scanned, then remembered, and shown stale when out of scan; `hazardGone` only when the player's scanner covers the empty disc.
**Tests:** chord-length unit tests (through the centre, tangent, miss, segment ending inside, wrap-around segment, disc across the map edge); hit-chance tests with a fixed rng (count hits over 10,000 seeded trials within ±3 sigma of the expected rate); 0.8 damage factor exactly; `maxActive` cap with unchanged draw count; spawn determinism; detection rules (in range, out of range by 1 ly, inside, scan range plus radius); stale and gone; golden turn "fleet crosses asteroid field" and "spawn year Y active Y+1"; fog-leak test.
**Messages:** `hazardDamage`, `hazardDetected`, `hazardGone`, `hazardEntered`.

## Step R4: ionic nebulae  (`cursor/events-r4-ionic-nebula`, base R3; battle part works on `main`, wiring needs M5 and M11)

1. Battle engine: add optional `environment: BattleEnvironment` to `BattleSetup` and `BattleRecord` (contracts type, `battle-setup.schema.json`, `battle-record.schema.json`; strict schemas, so update them; keep `BATTLE_SCHEMA_VERSION` 1 because the field is optional and additive, and say so). In `run.ts` `makeLive` use `floor(design.shields × environment.shieldFactor) × quantity` for `shieldPool` and `shieldMax`. No change when `environment` is absent: the existing battle goldens (`engine/test/golden/speed-1.json` and `battle.test.ts`) stay byte-identical.
2. `engine/src/events/battle-env.ts`: `battleEnvironmentAt(hazards, point, edge, year, config)` returns `BattleEnvironment | undefined` (undefined when no hazard applies). Wire it into step 21 where `BattleSetup` is built.
3. Cloak: `effectiveCloakPercent(fleetSpec, inNebula)` returns 0 inside an active ionic nebula; use it in step 31 for every cloak check (the fleet cloak, `cloakFullPercent`, WM built-in cloak, tachyon reductions). Cloak still does nothing in battle.
4. Battle viewer (`web/src/battle/BattleScreen.tsx`): a one-line banner when `record.environment` has hazards ("Ionic nebula: shields halved"); shield bars use the reduced values already present in the record.
5. `hazardEntered` for `ionicNebula` uses the cloak and shield lines.

**Acceptance:** the same two fleets fight with half the shield (floored) inside a nebula, both sides alike, including a starbase; RS shield regeneration caps at the reduced max; a cloaked fleet (90% cap, WM 70%, tachyon-reduced) inside a nebula is seen by any scanner whose normal range reaches it, and outside it is unchanged; battle record carries `environment`.
**Tests:** `engine/test/battle-environment.test.ts`: shields × 0.5 on a fixed seed (assert `shieldPool` in the record's tokens and the shield damage totals), odd shield values floor, RS cap, starbase, no-environment run equals the old golden, schema validates both ways; `battleEnvironmentAt` with overlapping nebulae (no stacking), an inactive and an expired one; cloak tests for each cloak source; step 21 golden with a nebula.
**Messages:** `hazardEntered`; battle report line.

## Step R5: methane clouds  (`cursor/events-r5-methane-cloud`, base R4)

1. In `buildDesign` post-processing (`engine/src/battle/`, applied when `environment.torpedoesDisabled`): drop torpedo-kind slots (`kind === "torpedo"`, which includes capital missiles) from `weaponSlots`, then recompute `hasWeapons`, initiative inputs and anything that read those slots, so the design is treated as the fleet it really is. Keep the dropped slots for the record (`RecordWeapon.disabled: true`, schema updated).
2. `buildHostility` and `wouldFight` get the same filtered designs: a methane fight between torpedo-only fleets does not start; a mixed fleet still fires its beams. Plan selectors and `has: ["torpedo"]` no longer see the disabled slots.
3. Viewer: disabled weapons greyed with a "Disabled (methane cloud)" tooltip; banner line.
4. `battleEnvironmentAt` returns `torpedoesDisabled: true` in an active methane cloud.

**Acceptance:** inside a cloud, torpedo, capital-missile slots never fire (zero `torpedo` events in the record); beams, sappers and gatlings fire as normal; torpedo-only vs torpedo-only gives `fight: false`; a starbase with torpedoes only is unarmed; outside a cloud nothing changes (old goldens identical).
**Tests:** `engine/test/battle-methane.test.ts`: a beam+torpedo design loses only the torpedo damage; capital missile slot disabled; sapper still works; hostility graph; record flags; viewer unit test for the disabled marker; golden turn "battle inside methane".
**Messages:** `hazardEntered` (torpedo line); battle report line.

## Step R6: wormholes as a random event  (`cursor/events-r6-wormholes`, base R5; needs M12 for jumps)

1. `engine/src/events/wormholes.ts` (step 20.3): `collapseWormholes` (each pair rolls `collapsePerYear[stability]`, id order, one draw per pair) then `spawnWormholes` (`drawCount` of `spawnPerYearPerMly2[rate] × area`, skip at `maxPairsPerMly2` but still draw; placement rules from R2; the new pair is active next year; its stability from `stabilityWeights`). Fleets in transit to a collapsed mouth keep their waypoint and stop there.
2. Jump, jiggle, degrade: use M12's functions. If M12 is not on your base, do **not** write them; register the hook unwired.
3. Detection of mouths and `wormholeDetected` / `wormholeCollapsed` messages (fog rules above). A pair is "linked" in intel only after a fleet of the player has used it or both mouths are scanned.
4. `route` tool and estimates (spec §10.6) may use a known linked pair as a shortcut; add `wormholeShortcut(from, to, intel)` pure in `engine/src/events/client.ts` (used by R12 and R13).

**Acceptance:** with rate Off, no pair ever opens or closes; with High, pairs open at the rate and stop at the cap; volatility changes collapse odds in the table; mouths never sit on planets; messages go only to players who scanned.
**Tests:** spawn and collapse determinism, cap with unchanged draw count, collapse table with a fixed rng, placement rules over many seeds, intel linking, shortcut function, golden turn "wormhole collapses with a fleet waypointed to it".
**Messages:** `wormholeDetected`, `wormholeCollapsed`.

## Step R7: asteroid planetary collision  (`cursor/events-r7-asteroid-collision`, base R6; needs M3)

1. `engine/src/events/asteroid-collision.ts` (step 20.4): resolve `scheduledEvents` due this year (in id order), then roll `perYear[rate]` for a new one (after `firstYearOffset`), pick target (owned with `ownedTargetShare`, subject to `ownedSafeYears`, otherwise any planet), set `impactYear = year + warnYears`, send `asteroidWarning`, add to `PlayerView.incomingAsteroids`. All draws from `<gameSeed>:<year>:events:asteroidCollision` in the fixed order given in "Effects, defined" 5.
2. Impact effects exactly as "Effects, defined" 5 (colonists, factories, mines, defences, lots of minerals). Each installation type loses its own rolled 5 to 10%, never more. AR planets lose no colonists. Never negative; concentration clamped to `concentrationCap`; keep `baseEnv` and `env` untouched. Surface kt may go above `SURFACE_MAX_KT` (1,500): the contract's `mineralDeposit` in the universe document is capped at 1,500, but game state is not, so check that no schema or validator clamps a game planet's surface minerals.
3. A planet that changed hands before impact: the event follows the planet; the new owner is told of the impact, not the warning.
4. Messages and a "planet history" line ("struck by an asteroid, 2431") in the planet report (`PlanetSummary` when game data exists).

**Acceptance:** Off never schedules; a warning arrives exactly `warnYears` before impact, one turn ahead; colonists killed are 5 to 20%; each of factories, mines and defences loses between 5 and 10% (inclusive), rolled independently; each mineral gains 1,000 to 3,000 kT on the surface and 15 to 30 concentration (clamped at 100); no impact on owned planets before year 2420; unowned impacts are silent to players who cannot scan the planet.
**Tests:** effect math with a fixed rng; range checks over 10,000 seeded impacts (colonist loss within 5 to 20%, each installation loss within 5 to 10%, each surface gain within 1,000 to 3,000, each concentration gain within 15 to 30, and the extremes 5 and 10 reached); independent rolls per installation type; rounding down; AR exemption; concentration clamping; surface minerals above 1,500 kept; ownership change; warning/impact timing; determinism; golden turns "warning then impact on an owned planet" and "impact on an unowned planet".
**Messages:** `asteroidWarning`, `asteroidImpact`.

## Step R8: mineral discovery on owned worlds  (`cursor/events-r8-mineral-discovery`, base R7; needs M3)

1. `engine/src/events/mineral-discovery.ts` (step 20.7): for each owned planet in id order, one roll from `<gameSeed>:<year>:events:mineralDiscovery:<planetId>` against `perOwnedPlanetPerYear[rate]` (after `firstYearOffset`). On a hit, per "Effects, defined" 6. Draw the mineral and amounts even when the cap leaves nothing to raise.
2. Remove the spec's any-planet "mineral deposit" from the plan: this event replaces it (note it in the PR and in `docs/random-events.md`).
3. Planet panel history line ("mineral discovery, 2438").

**Acceptance:** only owned planets; concentration never above the cap; surface kt always added; the report shows from, to and kt; Off does nothing.
**Tests:** per-rate frequency over 100,000 seeded planet-years within tolerance, cap, surface-only case, determinism, no effect on other planets, golden turn.
**Messages:** `mineralDiscovery`.

## Step R9: artifact discovery on first colonization  (`cursor/events-r9-artifacts`, base R8; needs M3, M4)

1. Add `PlanetState.everColonized` (true for homeworlds and starting colonies at `createGame`, set true in `fleetColonize` at steps 5 and 24 whether or not an artifact is found).
2. `engine/src/events/artifact.ts`: `rollArtifact(planetId, colonizer, research, ctx)`: chance from the rate; field uniform among fields below `maxLevel`; points per "Effects, defined" 7 using `levelCost` exactly as `applyResearchTurn` calls it (pass `totalLevels: sumLevels(level)`, the race `factor` for the field and `slowTech`). Adds to `progress[field]` only. Stream `<gameSeed>:<year>:artifact:<planetId>`, draws in the order chance, field.
3. Do not change `ResearchState`'s shape or `applyResearchTurn`.

**Acceptance:** a colonization race gives the artifact only to the winner; recolonizing an abandoned colony and conquering a planet give none; ≥ 500 points always; with a high level cost, exactly 10% of the next level's cost; a field at max level is never chosen; Off never grants.
**Tests:** the chance per rate is 0 / 10% / 15% / 20% (config, and a frequency check over 100,000 seeded first colonizations within ±3 sigma for Low, Medium and High); points = max(10%, 500) at low, equal and high costs, GR/slow-tech/cost-factor variations, all-fields-maxed case, colonization race, determinism, `levelCost` call matches the step-16 call (a test that computes both).
**Messages:** `artifactFound`.

## Step R10: Mystery Trader rates  (`cursor/events-r10-mystery-trader`, base R9; needs M4, M13's trader code)

1. If spec §7.2 is **not** built yet, build it as written (spawn, travel, meeting, rewards, view, messages, `Waypoint.target.kind = "mysteryTrader"`) in `engine/src/game/steps/mystery-trader.ts`. If it is built, change only the spawn roll and cap.
2. Spawn per "Effects, defined" 8: `rng() < spawnMultiplier[rate] / n`, cap `maxTraders[rate]`, from 2440 on even years.
3. Keep the t75u rule and add a test: a gifted MT part appears in `mtPartsOwned` but `validateDesign` still refuses it until the part's tech levels are met; a player who reaches the levels can use it with or without a gift.
4. The settings panel text for MT: "Mystery Traders visit now and then and trade for minerals."

**Acceptance:** Off: no trader ever spawns and `mtSpawned` never appears; Low/Medium/High scale the spawn rate and the cap; the rest of §7.2 is unchanged and its goldens still pass.
**Tests:** spawn frequency per rate over 2,000 eligible years, cap, even-year rule, the t75u design test, determinism, existing MT goldens.
**Messages:** the existing `mt*` types.

## Step R11: comet strike and planetary change under the rate model  (`cursor/events-r11-spec-events`, base R10; needs M3)

1. Move the spec §7.1 numbers for `cometStrike` and `planetaryChange` into the config (size table, minerals, env shifts, colonist kill %, audiences) and make the yearly chance come from the rate (Medium = 5% as in the spec). If the events are not built yet, build them per §7.1 in `engine/src/events/comet.ts` and `planetary-change.ts` (steps 20.5, 20.6). Do not rebuild the spec's "mineral deposit" (R8 replaces it).
2. The IL env-improvement roll keeps running even when every event is Off (spec).

**Acceptance:** at Medium, comet and planetary-change frequency equals the spec; rate Off disables each; goldens for both from spec §15.2 pass.
**Tests:** frequency per rate, the spec goldens, determinism, IL roll with all Off.
**Messages:** `cometStrike`, `planetaryChange` (unchanged).

## Step R12: map display with fog of war  (`cursor/events-r12-map-layers`, base R2 or later; can run right after R2)

**Goal:** the universe map draws minefields, asteroid fields, ionic nebulae, methane clouds, wormholes and Mystery Traders, with layer toggles, a legend, hover details and click details. Hazard kinds that do not exist yet in the data simply draw nothing.

1. **Data source adapters** (new `web/src/map/overlays.ts`): `type MapOverlays = { hazards; wormholes; minefields; traders; fogOfWar: boolean }`. `overlaysFromUniverse(universe)` (preview, `fogOfWar: false`, shows every hazard and wormhole the document has) and `overlaysFromView(playerView)` (game mode: only intel, with `stale`). The renderer never sees `expiresYear`, `activeFromYear`, scheduled events or trader reward types because those are not in either input type. Add `overlays?`, `layers`, `onHover` props to `MapCanvas`; without them it draws exactly as today.
2. **Drawing** (all original canvas vector art, no images, no Stars! assets): paint order grid, hazards (asteroid, nebula, methane), minefields, planets, wormholes, traders, selection. Discs that cross a map edge are drawn again shifted by ±edge so wrap-around looks right (the map wraps on both axes).
   - **Asteroid field:** translucent amber disc, a seeded scatter of small rock polygons (seed = `hash32(hazard.id)`, so the same rocks every frame), dashed rim.
   - **Ionic nebula:** translucent violet-blue radial gradient with a dotted rim in the same style as a minefield, faint arc flashes (seeded).
   - **Methane cloud:** translucent yellow-green soft disc with a wavy edge (seeded).
   - **Player minefield:** disc in the owner's colour with a dotted rim and a small mine mark at the centre; radius = `√mines` per spec §4.8.
   - **Wormhole:** a ring-in-ring glyph at each known mouth; when both mouths are known and linked, a thin dashed curve joins them along the **shorter wrapped way**; one known mouth shows a "?" at the unknown end only in the details, never on the map.
   - **Mystery Trader:** an original diamond-and-trail glyph with a short heading line toward its destination and the warp as a hover label.
   - **Stale** (remembered but out of scan): the same shape at 40% opacity with a hatch fill; the legend says "dimmed = last seen".
   - Small-scale rule: at the fit-to-map zoom a disc smaller than 4 px still draws as a 4 px marker so nothing disappears.
3. **Layers and legend** (`web/src/map/MapLegend.tsx`): a panel beside the map with a toggle chip per layer (Planets, Minefields, Asteroid fields, Ionic nebulae, Methane clouds, Wormholes, Mystery Traders), each with its colour swatch, a count, and `aria-pressed`. State persists in `localStorage` key `js.map.layers.v1`. A "Show everything" and "Hide hazards" shortcut. A line of help text per layer ("Natural minefield. Damages ships that cross it."; "Halves shields in battle; cloaks stop working."; "Torpedoes cannot fire in battle."; etc.) from `@jason-stars/engine/events/client` labels.
4. **Hover and click:** hit test in this order: trader, wormhole mouth, planet, minefield, hazards (topmost first; ties by smaller radius). Hover tooltip (follows the pointer, also reachable by focus): kind, centre ly, radius, one effect line, and "seen year N" or "last seen year N (not currently scanned)". Click selects it and shows a details block in the side panel like `PlanetSummary` (`HazardSummary.tsx`, `WormholeSummary.tsx`, `TraderSummary.tsx`): effects in plain words, location, radius, first and last seen, **no lifetime**. Keyboard: the map stays pan/zoom as today, and a "Hazards and objects" list below the map lets a keyboard user select any item (it also drives the selection ring). Update the canvas `aria-label` with counts.
5. Playwright: generate a universe with **All high**, assert the legend counts match the document, toggle each layer and check the canvas pixel colour at a known hazard centre appears and disappears, hover shows the tooltip text, click shows the details block, reload keeps the toggles. Screenshots at 1280 and 1920 px in the PR (one with every layer on, one with only wormholes).

**Acceptance:** with no overlays the existing map and its Playwright test are unchanged; a nebula crossing the map edge is drawn on both sides; stale items look different from live ones; in game mode (when `PlayerView` exists) an unscanned hazard is not drawn and its count is not in the legend; no private field is reachable from any map component.
**Tests:** `web/test/overlays.test.ts` (adapters drop private fields, stale flag, ordering), hit-test unit tests (overlap order, wrap), legend persistence, the fog-leak check at the adapter level, the Playwright spec.
**Messages:** none (the Messages screen links point to map coordinates through the existing selection handler).

## Step R13: AI awareness  (`cursor/events-r13-ai-hazards`, base R12 and M7; needs M15 for battle choices)

The AI (spec §12, `ai` workspace) sees only `PlayerView`, plays at full strength, and gets no hidden information (spec §12.3.1). Everything below uses only what the player can scan and the public rules bundle.

1. `engine/src/events/client.ts` adds pure `estimateHazardRisk(path, warp, knownHazards, rules)` (expected damage and loss chance from asteroid fields, using the same hit function constants as the engine; 0 for nebula and methane) and `hazardEffectsAt(point, knownHazards)`. The web route tool (spec §10.6 `tools/route`) and the AI both use them.
2. **Routing** (`ai/src/planners/fleets.ts` and the fuel/warp planner): add risk to route cost; choose a detour when `extraDistanceCost < riskCost × riskWeight` (the weight is an AI config value, higher for the defensive persona); slow to the safe warp when that is cheaper than a detour; use `wormholeShortcut` for known linked pairs when the saving beats `risk` (wormhole stability above "volatile" is avoided). Never route a colony ship or freighter through a known field if a detour under 25% of the trip exists.
3. **Battle and design** (when the military planners exist): in a methane cloud treat torpedo-only fleets as unarmed and prefer beam designs for fleets that will fight in clouds; avoid starting a fight where the enemy's strength comes from beams while ours is torpedoes; in an ionic nebula discount shield value by `shieldFactor` in battle-sim, and do not count cloak. The battle-sim tool passes `environment` so the estimates match the engine.
4. **Events:** on `asteroidWarning` move the planet's expensive queue items later and do not start a colony drop there that year; on `mineralDiscovery` and `asteroidImpact` re-score the planet (spec §7.1 AI note); on a high-value first-colonization target, add a small bonus equal to the expected artifact points (`chance × max(10% of next level, 500)`, converted at the persona's research weight); Mystery Trader value as in spec §7.2.
5. **Personas** (spec §12.3.2): Researcher values artifacts and traders more; Expander accepts more risk to expand; Warmonger prefers nebula fights only when its shield share is lower than the enemy's; Balanced uses defaults. All numbers in `ai/config/*.json`.

**Acceptance:** over 16 seeded games with every rate on High, AI fleets lose at least 50% fewer ships to asteroid fields than a straight-line baseline mover on the same seeds; no AI order is rejected; no AI fleet with only torpedoes starts a fight in a known methane cloud; the AI never reads a hazard it has not scanned (boundary test).
**Tests:** route-risk unit tests (detour chosen, slow-down chosen, no detour when too long), shortcut selection, queue reaction to a warning, artifact bonus, methane design preference with a fixture view, persona differences, and `npm run soak:ci` with all rates High and 0 rejected ops.
**Messages:** none (decision-trace lines such as "rerouted around asteroid field hazard-7, +12 ly").

## Step R14: soak, goldens and docs  (`cursor/events-r14-soak-docs`, base R13)

1. Golden turn scenarios (spec §15.2): add one per event: asteroid crossing, nebula battle, methane battle, wormhole collapse, collision warning then impact, mineral discovery, artifact on first colonization, MT spawn at Low and High, hazard spawn and expiry across years. Refresh with `UPDATE_GOLDEN=1` and explain every diff.
2. Soak: `npm run soak:events` runs 4 AI-vs-AI games × 100 years with all rates High and 4 games with all Off. Pass rules: no crash, no rejected op, no state-hash difference between two runs of the same seed, Off games identical to a build without the event framework (state hash), High games finish within the §14 time budget.
3. `docs/random-events.md`: player-facing rules (each event in plain words, rates table, what you can and cannot see), host guide, the `events.config.json` tuning guide, and the list of assumptions below.
4. Update `docs/game-engine-plan.md` ASSUMPTION lines and open questions if that file exists.

**Acceptance:** all new goldens pass on a clean checkout; soak passes in CI (add to the nightly workflow, not as a PR gate, like spec §15.5); docs render.
**Tests:** the goldens and soak assertions above.
**Messages:** none.

---

# Assumptions and decisions (write each as `ASSUMPTION:` and flag in the PR)

Jason answered the collision and artifact questions (t79u). The other defaults in v1.0 are accepted. Nothing below is open unless it says so.

| # | Topic | Status | Rule used |
|---|---|---|---|
| 1 | ".8 dmg" for asteroid fields | accepted default | 0.8× the per-hit damage of a standard minefield, same hit chance (`damageFactor 0.8`, `hitChanceFactor 1.0`, both config). |
| 2 | Ionic nebula | accepted default | Every combatant's shield value is halved inside it (floored per ship), starbases included. All cloak counts as 0 for detection only. No effect on scanner range or ship speed. |
| 3 | Methane cloud | accepted default | Disables torpedo-kind slots (torpedoes and capital missiles). Beams, sappers and gatlings work. Torpedo-only ships are unarmed there. |
| 4 | Asteroid collision | **Jason, t79u** | Keeps the one-turn warning, no deflection. Kills 5 to 20% of colonists (AR none). Factories, mines and planetary defences each lose a random 5 to 10% (inclusive, own roll, own constant), never more. Leaves lots of minerals: each of the three minerals gains 1,000 to 3,000 kT on the surface and 15 to 30 concentration (clamped at 100). All numbers are config. |
| 5 | Rates and hazard lifetime | accepted default | The probability table above. Hazards are fixed circles with no drift; nebulae last 30 to 80 years, methane 10 to 30, asteroid fields are permanent. Hazards that appear mid-game become active the next year and are silent until scanned. |
| 6 | Artifact discovery | **Jason, t79u** (chance); accepted default (reward) | Chance on first-ever colonization: Off 0, Low 10%, Medium 15%, High 20%. Reward = max(10% of the next level's cost, 500) in one random non-maxed field, banked as research progress (levels roll over at the next research step). |
| 7 | Mineral discovery | accepted default | Rolls per owned planet; concentration is capped at 100 (the contracts' `CONCENTRATION_MAX`), so rich planets get surface minerals only. |
| 8 | Mystery Trader | accepted default (visibility and MT parts rule: Jason, t75u) | Stays visible to everyone (spec §7.2) and scales with the rate; MT parts still need their tech levels. |
| 9 | Defaults | accepted default | Every kind Medium. Settings fixed at game start. |
| 10 | Comet strike and planetary change | accepted default | Stay as selectable events; the spec's any-planet mineral deposit is replaced by mineral discovery. |
| 11 | Wormholes | accepted default | Spawn and collapse happen during the game (Jason's "random event"); jump, jiggle and degrade stay in M12. |

# Open questions for Jason

None. All earlier questions are answered or accepted as defaults (table above). The numbers in config stay tunable if Jason wants to change them later.
