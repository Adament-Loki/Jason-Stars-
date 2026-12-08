# Research tree plan

The spec is `docs/research-tree-cursor-prompt.md`. Seed data already lives at `tech-tree/scale42/` (250 components, 41 hulls, schemas, `research-costs.json`, `research.config.json`). This plan says where the system goes in the existing TypeScript workspaces. Balance numbers are read from `research.config.json` and the cost table from `research-costs.json`. No seed number is retyped or changed.

## Where each piece lives

| Piece | Home | Why |
| --- | --- | --- |
| Part and hull JSON, schemas, slot types, cost table, config, trait map | `tech-tree/scale42/` | Already the library layout the spec describes (`components/`, `hulls/`, `schema/`, `slot-types.json`, `research-costs.json`, `research.config.json`). Loaded in place. |
| Pure rules: schema and cross-file validation, registry, cost, allocation, turn step, part state, engines, combined parts, editor draft operations | `engine/src/research/`, exported as `@jason-stars/engine/research` | The engine is a pure library. It receives parsed JSON. It does not read files, the clock, or the network. |
| Client-safe helpers (field order, pool, slider redistribution, labels) | `@jason-stars/engine/research/client` | Same boundary as the race wizard (`@jason-stars/engine/race`). The web does not import the engine root. |
| Read the library, hot reload, `validate-tech` CLI, research and editor HTTP | `backend/src/tech-library.ts`, `backend/src/validate-tech.ts`, `backend/src/research-http.ts` | The server is the only process that touches the disk and the only writer of research state. |
| Research screen and tech tree | `web/src/research/` | React, same styling tokens as the map. |
| Tech editor | `web/src/editor/`, loaded with a dynamic import behind `__FEATURE_TECH_EDITOR__` | Tree-shaken out of production builds while the flag is off. |
| Tests | `engine/test/research-*.test.ts`, `backend/test/research-*.test.ts`, `backend/test/validate-tech.test.ts` | `node:test` via `tsx`, matching the rest of the repo. |
| Player docs | `docs/research-tree.md` (phase 8) | Data format, config, flag, and how to add a part. |

`ASSUMPTION:` The spec's suggested `data/tech/` directory is the same layout already checked in at `tech-tree/scale42/`. The files stay there so the seed is not duplicated and the data-only commit is not rewritten. `npm run validate-tech` reads that directory.

`ASSUMPTION:` There is no ship designer and no fleet movement. Engine roles, slot fitting, hull size, fleet warp, fuel, battle speed, and combined-part totals are engine functions with tests. No designer screen is added.

`ASSUMPTION:` There is no empire economy and no existing "percent of resources to research" setting. Research is empire-wide, not per planet. `getEmpireResources` reads `resourcesPerTurn` on the server-held empire (demo default 1,000, from config `demo.resourcesPerTurn`). A research turn spends that pool and records a refund; it does not run the rest of a game turn. One in-memory empire is the system of record until a match exists.

`ASSUMPTION:` There is no account system. With the editor flag on, admin is the request header `x-role: admin`. Writes also require the CSRF token from `GET /api/tech-editor/session`. With the flag off those routes return 404 and no write handler runs. The flag is read once at process start from `FEATURE_TECH_EDITOR` (env overrides the config file). A runtime toggle is not exposed.

`ASSUMPTION:` The race wizard still prices the original six fields (levels 0–6, cheap/normal/expensive) with the existing point model. Research starting levels copy `race.tech` onto energy, weapons, propulsion, construction, electronics, and biotechnology. Miniaturization and Planetary/Orbital start at 0 with the Normal cost factor. `propulsion.heFreePropulsion` stays 0 and is never added on top. Hyper Expansion can already pick Propulsion 2 on the existing research step because that step's range includes 2. The wizard shows Miniaturization and Planetary/Orbital as fixed until they are priced.

`ASSUMPTION:` Game LRT ids differ from the Stars! codes in the part files. `tech-tree/scale42/trait-map.json` maps each game LRT onto the part-file codes it holds. Part files are not rewritten. `TT` maps to `AdvancedTerraforming`. `NAS` maps to `NoPenetratingSensors`. `LSP` has no game trait, so no current race holds it. Game-only traits (`AdvancedMinefields`, `NoConventionalBombs`, `NoCapitalShipMissiles`, `AdvancedCapitalShips`) map to no part-file code.

`ASSUMPTION:` No lesser trait is "Slow Tech Advances". `BleedingEdgeTechnology` is not treated as that trait. `slowTechMultiplier` in config is applied only when the caller sets `slowTech` (tests and a future rule). Normal races use 1.

`ASSUMPTION:` The even split is 13 on the first seven fields in fixed field order and 9 on Planetary/Orbital. A Generalized Research race starts with primary field `energy` until the player changes it. Changing race on the demo empire resets levels and progress to that race's starting tech.

`ASSUMPTION:` Slider redistribution uses the largest-remainder method. Locked fields stay put. If the fields that must absorb a change have no weight, the difference is split evenly across those unlocked fields. A field cannot be raised when every other unlocked field is already 0.

`ASSUMPTION:` Path-to-item cost buys one missing level at a time in fixed field order, so the `totalLevels` fee is deterministic. Banked progress is not subtracted from that resource total; the turn estimate uses `cost - progress`.

`ASSUMPTION:` "Available soon" means the sum of missing levels across fields is greater than 0 and at most `availableSoonThreshold` (3).

`ASSUMPTION:` A field that reaches 42 keeps leftover progress and accepts no further points. For Generalized Research, a maxed locked field's weight moves to the primary first; if the primary is maxed, that weight is then split evenly across the other non-maxed fields.

`ASSUMPTION:` `lockedFieldEfficiency` scales locked-field points after the split. The default 1 keeps the shares equal to the pool. Above 1 the extra points are a bonus, not taken from other fields.

`ASSUMPTION:` There is no cloak formula in the game yet. Ship totals sum `cloakPercent` and cap at `cloakCap * 100` (90), and sum `torpedoJamming` and cap at `jammerCap` (0.95).

`ASSUMPTION:` There is no fuel formula in the game yet. Fuel at or below every travel engine's `freeSpeed` is 0. Otherwise `fuelMg = ceil(shipMassKT * (coefficient / fuel.coefficientScale) * distanceLy / fuel.distanceScale)` with the highest `fuelUsage[warp]` among travel engines. The scales live in config (100 and 200).

`ASSUMPTION:` Battle speed is clamped to `battleSpeed.min`–`battleSpeed.max` (1–8) from config. Initiative is not clamped. Bonuses come from `battleSpeedBonus` and `initiativeBonus` on mounted parts.

`ASSUMPTION:` Discounted build costs use the config miniaturization curve and round half up to an integer, with a floor of 0. List prices in the JSON never change. Component images are not in the repo, so the UI shows a placeholder tile and does not request the missing file.

`ASSUMPTION:` For a Generalized Research race, "All in" and "Focus on item" only change the primary field (the only legal split change). "Even split" is refused. A maxed-field refund is reported on the turn and added to a `treasury` counter; the demo's `resourcesPerTurn` stays constant so the next turn still has a pool.

`ASSUMPTION:` Non-researchable Mystery Trader parts do not emit a research-unlock notification. They become usable once the empire holds them and meets the levels.

`ASSUMPTION:` The demo "Apply research turn" button runs only the research step on the server.

## Config keys added

Existing seed values stay as they are. These keys are added because the spec says every balance knob lives in `research.config.json`:

- `generalizedResearch.lockedFieldEfficiency` = 1
- `maxedFieldPolicy` = `redistribute`
- `miniaturization.discountPerLevel` = 0.04, `maxDiscount` = 0.75
- `availableSoonThreshold` = 3
- `policy.prtGatesOnlyOnEngines` = true
- `battleSpeed` = 1..8
- `fuel.coefficientScale` = 100, `fuel.distanceScale` = 200
- `demo.resourcesPerTurn` = 1000

The fee used at runtime is `techFeeCoefficient` from config. The base-cost array is only read from `research-costs.json`.

## Phases

1. Library loader, validator, CLI, registry, dev hot reload, tests.
2. Cost function, research state, turn step, maxed-field policy, tests.
3. Research screen, linked sliders, GR locks, server-side allocation checks, wizard GR text from config, tests.
4. Engine roles, slots, hull size, fleet warp, battle speed, design checks, tests.
5. Combined parts, miniaturization discount, ship totals, tests.
6. Per-race tech tree: states, lanes, path view, category browser, path-to-item.
7. Editor flag (404 and a production bundle without the editor), then edit, save, diff, undo, import/export.
8. Accessibility, narrow layout, docs.

## Section 15 questions

Chosen defaults are the spec's defaults. Nothing here blocks the build.

1. **GR split.** The primary field gets 50% of the research pool and each other field gets 10% of the pool (120% of the pool in research progress). The percents are not scaled down to 100. `grNormalizeTo100` stays true so a total other than 100 still loads; it does not scale the spend.
2. **Former PRT gates.** They stay removed. No part regains a PRT gate in code. The only gate left is Settler's Delight (`requiresPRT: ["HE"]`). Further differences are `techByPRT` edits, not new race rules. `prt-gates.json` stays a reference list.
3. **Research budget.** Default 15% of empire resources, minimum 0, maximum 100. Empire-wide. No production reserve. There was no existing research-percentage setting to reuse.
4. **Race wizard prices.** The six original fields keep today's point prices and starting-level window, which already allows Propulsion 2. Miniaturization and Planetary/Orbital are Normal and start at 0. They are not given a point price in this change.
5. **Stretched and invented levels.** Left as seeded, including the three `needsReview` parts (Mega Poly Shell, Shadow Shield, Langston Shell). The editor shows `needsReview`, `verified: false`, and `origin`. No level in the seed is edited.
6. **Fuel and battle numbers.** The fuel formula above is the placeholder. Battle speed clamps to 1–8. Hull `battleSpeedBase` values stay whatever the seed files say.

## Assumptions

- Library root is `tech-tree/scale42/`, not a second copy under `data/tech/`.
- No ship designer and no fleet movement UI. Those rules are engine functions and tests.
- No empire economy. One server-held empire, empire-wide budget, `demo.resourcesPerTurn` 1000. Research turns do not resolve a full game turn.
- No accounts. Editor admin is `x-role: admin` plus a CSRF token. Flag off returns 404.
- Wizard starting tech is the existing six fields. New fields start at 0 / Normal. No free HE propulsion is added.
- LRT codes go through `trait-map.json` (`TT` → Advanced Terraforming, `NAS` → No Penetrating Sensors, `LSP` unmatched).
- No Slow Tech trait. Multiplier stays 1 unless `slowTech` is set. Bleeding Edge is not Slow Tech.
- Even split is 13, 13, 13, 13, 13, 13, 13, 9 in field order. GR default primary is energy.
- Changing the demo race resets research progress.
- Slider leftovers with zero weight split evenly. A raise is refused when other unlocked fields are 0.
- Path cost ignores banked progress and buys levels in field order. Available soon is a total missing-level count of 1 to 3.
- Level 42 keeps leftover progress and takes no new points. GR maxed-locked weight moves to the primary, then evenly onward if the primary is also maxed.
- `lockedFieldEfficiency` above 1 is a bonus on locked fields.
- Cloak and jamming stack by summing `cloakPercent` and `torpedoJamming`, then capping.
- Fuel uses the placeholder formula and config scales. Battle speed clamps to config 1–8. Initiative does not clamp.
- Discounted costs round half up and never go below 0. Missing part art uses a placeholder tile.
- GR "All in" and "Focus" change only the primary field. Even split is refused for GR.
- Refunds increment `treasury`. `resourcesPerTurn` does not shrink.
- Mystery Trader parts that are not researchable do not raise a research-unlock notice.
- The on-screen turn button runs only the research step.
