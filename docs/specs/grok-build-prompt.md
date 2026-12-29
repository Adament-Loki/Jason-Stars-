# Grok Build prompt: Jason-Stars! local game engine, complete playable workflow

**v1.4 (2026-12-20).** Reviewed against `Adament-Loki/Jason-Stars-` `main` at `38fda345bbb3a407ca12b075ba3ea4fc76747dac` ("Ship Designer and Hull Editor UX redesign (cumulative, 10 steps) (#73)", merged 2026-12-19 10:11 AM ET). No open pull requests at review time. v1.3 is kept as `grok-build-prompt.v1.3.bak`.

What changed from v1.3:
- **Target is the local game.** One human seat against AI seats, played from the launcher at `/`, stored in the local SQLite database, played in the game window at `/game/:id`. Google Drive play-by-file (old M8), the Cloud Function runner, the hosted server with accounts, PostgreSQL, SSE and deploy (old M9, M16, M17) are **deferred, not cancelled** (see "Deferred").
- **The launcher comes first.** `game-launcher-grok-build-prompt.md` v1.0 (GL0 to GL12) is not on `main` yet. This prompt starts from it (Part A) and builds the engine on top (Part B), all on one feature branch.
- **Random events R1 to R14 are merged** (#38 to #52) as pure functions. The engine wires them into the turn; it does not rebuild them.
- **The ship designer is merged** (#19 to #32, overhaul #60, UX redesign #62 to #73). The old "stack on designer Phase 2" notes are gone.
- **The research starting-level rule is corrected.** v1.3 said "fix starting levels so no field is below 1". The race editor on `main` allows 0 to 6 for all 8 fields, and Miniaturization and Planetary default to 0. Keep that.
- **PR workflow** follows Jason's standing rule: one feature branch, each milestone its own PR into that branch, then one cumulative PR into `main`, left unmerged.

Companion documents (attach all of them): `game-engine-spec.md` (v1.4), `game-launcher-grok-build-prompt.md` (v1.0), `random-events-grok-build-prompt.md` (v1.1). `docs/specs/ship-designer-spec.md` and `docs/specs/battle-screen-spec.md` are already on `main`.

## How to use (for Jason or the parent bot; not part of the paste)

1. Paste **everything from "PASTE FROM HERE" to the end** into Grok Build on `Adament-Loki/Jason-Stars-`, with the companion documents attached.
2. The run works through Part A (only the launcher steps missing from `main`), then E0 to E15 in order. Each step is one PR into `feature/game-engine`.
3. When E15 is merged into the feature branch, Grok Build opens the final cumulative PR `feature/game-engine` → `main` and leaves it unmerged.
4. If Jason wants to review between steps, tell Grok Build "do only the next step, then stop" at the start.

---

# PASTE FROM HERE

You are building the **complete local game engine workflow** for Jason's Stars!-inspired game in `Adament-Loki/Jason-Stars-`: from the launcher (Continue, Open, New Game) through universe and empire creation, the game window, deterministic turn generation with the AI, to victory. Read the attached `game-engine-spec.md`, `game-launcher-grok-build-prompt.md`, `random-events-grok-build-prompt.md`, `docs/random-events.md`, `docs/game-platform-architecture.md` and `README.md` before writing code. Then read the repo yourself: the paths below were checked on `main` at `38fda34`, but check them again.

## Hard rules (every step)

- **Never push to or merge into `main`.** The only PR into `main` is the final cumulative PR, and you never merge it, approve it or enable auto-merge. Never force-push a branch someone else pushed to.
- **One milestone = one PR** into the feature branch. Unrelated fixes go in the PR body, not the diff.
- **Reuse the repo, do not rewrite it.** Do not rebuild anything listed under "Already on `main`".
- **Engine purity:** no `Math.random`, `Date`, `console.`, `process.` or `node:*` in `engine/src` (`engine/test/purity.test.ts`). The web imports only client entry points (`@jason-stars/engine/race`, `/research/client`, `/events/client`, `/design/client`, plus the new `/game/client`; `backend/test/client-boundary.test.ts`). All randomness comes from `createRng` (`engine/src/rng.ts`) and `hash32` (`engine/src/battle/seed.ts`), following the determinism contract in spec §3.2 (per-step streams, canonical iteration order, integer arithmetic, `engine/src/race/int.ts` rounding).
- **No Stars! copyrighted material:** no Stars! art, icons, sounds, manual text or binary files. Every part, hull, map marker and screen uses unique modern icons or the original images already in `tech-tree/scale42/images/` and `race-icons/`. craig-stars (MIT) formulas may be ported with an attribution comment.
- **Precedence:** Jason's settled decisions below win over everything. Then this prompt. Then `game-engine-spec.md`. Where the spec still describes the old local mode (engine in a browser Web Worker, browser storage, a New Game wizard, hot seat), this prompt's local-server design wins. If something is still unclear, choose the Stars!-parity reading, write an `ASSUMPTION:` line in `docs/game-engine-plan.md` and in the PR body, and carry on.
- Every [NEW] number goes in config (`tech-tree/scale42/game.config.json`, `tech-tree/scale42/events.config.json`, `ai/config/*.json`), never hard-coded.
- **No new runtime dependency** except `better-sqlite3` in `backend` (launcher GL2), unless a step names one. Explain any other in the PR body.
- **Definition of done for every step:** `npm ci && npm test && npm run typecheck && npm run build`, `npm run test:e2e -w @jason-stars/web` and `npm run validate-tech` green (plus `python3 tech-tree/scale42/validate_scale42.py` if tech data changed). Unit tests for engine and backend work, Playwright (`web/e2e/engine-*.spec.ts`) for UI work, screenshots at 1440 and 1280 px under `/opt/cursor/artifacts/` for UI PRs. PR body: summary, files, how to run, tests with output, assumptions, decisions touched, and the last line "Not merged to main: for Jason to review."

## Branch and PR strategy (Jason's standing rule)

1. **Feature branch** `feature/game-engine`, cut from the current tip of `main` in the first step that runs. If the launcher is in progress on `feature/game-launcher` and not merged to `main`, cut `feature/game-engine` from that branch instead and say so in the plan doc. Record the base SHA in `docs/game-engine-plan.md`.
2. **Step branches** `cursor/ge-NN-<slug>` (or `cursor/gl-NN-<slug>` for launcher steps), created from the current tip of the feature branch after the previous step merged.
3. **Each step PR targets `feature/game-engine`.** Title `[Game engine NN/15] <title>` or `[Game launcher NN/12] <title>`. First body line: "Base: feature/game-engine. Builds on: #<previous PR>."
4. **Sequential.** Step N+1 starts after step N is merged into the feature branch and its CI is green. CI already runs on `pull_request` and on pushes to `feature/**`.
5. **Merge rule into the feature branch:** CI green, no conflicts, body complete → squash merge, delete the step branch.
6. **If `main` moves:** only when no step PR is open, rebase the feature branch on `origin/main`, run the definition of done, `git push --force-with-lease origin feature/game-engine` (the only force-push allowed), log it in the plan doc. Stop and report on conflicts outside the files this work owns.
7. **Final PR** from `feature/game-engine` to `main`, never merged by you.

## Jason's settled decisions (do not contradict)

- **Local play:** SQLite file on the local Node server through `better-sqlite3` behind `GameStore`. Turns are generated on the local server. Exactly **one human seat** per local game; every other seat is AI.
- **Launcher:** Continue opens the last opened game; Open lists saved games plus "Import game file". New Game is the full three-screen flow (Game Editor → Players → Game parameters), no quick game. `/admin` stays open (localhost only) with a footer link. The race library lives in the database, with import/export; locked races stay encrypted in the library.
- **Teams and alliances:** a **team** (A to H) is permanent, set at creation, cannot be broken, and teammates win together. An **alliance** (1 to 8) is a starting diplomatic friendship that can be broken later in play. "Computer players form alliances" adds breakable starting friendships among AI seats not on a team.
- **Victory:** all seven Stars!-style conditions, at least 1 criterion required, minimum 50 years; last team standing always on; teammates share victory, allies do not.
- **Turns:** a turn is generated when every active seat has submitted. In a local game that means the human submitted and the AI seats have played. **No AI takeover:** if the human has not submitted, nothing is generated and no orders are auto-filled. The optional per-game timeout (off by default) only notifies.
- **AI:** always full strength and fair (no difficulty levels, no bonuses, no hidden information). The host picks a persona per AI seat at creation.
- **Random events:** each of the 10 kinds has its own rate Off / Low / Medium / High (default Medium). Asteroid fields deal 0.8× minefield damage. Ionic nebulae halve shields and negate cloaking. Methane clouds block torpedoes and capital missiles. Asteroid collision: one-turn warning, kills 5 to 20% of colonists, factories, mines and defences each lose 5 to 10%, each mineral gains 1,000 to 3,000 kT. Artifacts: 10/15/20% for Low/Medium/High, reward max(10% of the next level's cost, 500). Mineral discovery only on owned worlds. Hazards are seen only when scanned. The Mystery Trader is visible to everyone. Mystery Trader parts still need their normal tech levels.
- **Race:** all 8 research fields may start at 0 to 6 if paid for; Miniaturization and Planetary default to 0. Homeworld starts at 45,000 colonists (`HOMEWORLD_START_POP` in `engine/src/race/data.ts`). Names up to 32 characters.
- **Ship designer:** 12 ship / 4 starbase designs in a game, 100/100 in the standalone editor. Construction unlocks +2/+2 at levels 10, 14, 18, … 42 (30 ship / 22 starbase at 42). Design limits and rules come from the designer engine; do not write a second one.
- **Deferred, not cancelled:** Google Drive play-by-file, the Cloud Function runner, the hosted server with accounts, PostgreSQL, SSE.

## Already on `main` at `38fda34` (reuse; do not rebuild or overwrite)

| Area | What exists | Files |
|---|---|---|
| Workspaces | npm workspaces `contracts`, `engine`, `backend`, `web`; Node ≥ 22; React 19 + Vite 7; `node:test` via `tsx --test`; Playwright e2e in `web` | `package.json`, `.github/workflows/ci.yml` |
| Universe | `createUniverse({size, seed, players?, events?})`; sizes small/medium/large/huge, `homeworldCap`, `homeworldSeparation`; board wrap distance `boardDistance`; planet details | `engine/src/create-universe.ts`, `sizes.ts`, `homeworlds.ts`, `board.ts`, `planet-details.ts`, `universe.ts`; `contracts/schema/universe.schema.json` |
| Random events | `RandomEventSettings` (10 kinds, Off/Low/Medium/High), `Hazard`, `WormholePair`, `ScheduledEvent`, `BattleEnvironment`, message types; placement at year 2400; asteroid crossings `resolveAsteroidHits`; hazard detection `detectHazards`; ionic shields/cloak; methane torpedoes in `runBattle`; wormhole `collapseWormholes`/`spawnWormholes`; collision `collisionDue`/`applyCollision`; `discoverMineral`; `rollArtifact`; `mysteryTraderSpawns`; `cometDue`, `planetaryChangeDue`; map overlays; route risk; golden `engine/test/golden/events-year-2410.json` | `contracts/src/events.ts`, `contracts/schema/events.schema.json`, `engine/src/events/*.ts`, `tech-tree/scale42/events.config.json`, `web/src/events/RandomEventsPanel.tsx`, `web/src/MapCanvas.tsx` (hazard and wormhole layers) |
| Event hooks | `STEP20_HANDLERS` are empty no-ops and `EVENT_HOOKS` all have `wired: false` (steps 20, 9, 31). **This is what the engine connects.** | `engine/src/events/framework.ts`, `engine/src/events/hooks.ts` |
| Race | `Race`, `RaceJson` with `rates8`/`tech8`, `validate`, `handicap`, `balance`, `racePublicSummary`, `defaultRace`, habitability, `projectHomeworld`, `HOMEWORLD_START_POP = 45_000`; wizard `RaceWizard` with portraits, sigils, AES-256-GCM locked files | `engine/src/race/*`, `web/src/race/*`, `docs/race-files.md` |
| Research | `applyResearchTurn`, `initialResearchState`, `ResearchState`, cost tables, catalog/tree, GR allocation, levels to 42 | `engine/src/research/*`, `tech-tree/scale42/research*.json` |
| Ship designer | `computeDesignSpec`, `validateDesignFull`, `designValidity`, `designCost`, `upgradeCost`, `designCap`, `starterDesigns`, edit helpers, hull packs; UI `ShipDesigner` (empire and standalone hosts) and `HullBuilder`; design stores and API `/api/designs`, `/api/empire/designs` | `engine/src/design/*`, `contracts/src/design.ts`, `backend/src/design-*.ts`, `web/src/designer/*`, `tech-tree/scale42/design.config.json` |
| Battle | `runBattle`, `wouldFight`, `buildHostility`, `simulateMany`, `buildDesign`, `starsMq`, 7 plan templates, battle records; UI `BattleScreen` | `engine/src/battle/*`, `contracts/src/battle.ts`, `web/src/battle/*` |
| Designer battle hook | `registerBattleSimulator` / `getBattleSimulator` (a slot the designer uses for quick battle) | `engine/src/design/battle-hook.ts` |
| Tech data | scale42: 250 components, 41 hulls, configs | `tech-tree/scale42/`, `backend/src/tech-library.ts` |
| Current app | No router, no database, no game model, no turns, no AI. `web/src/main.tsx` renders `App`; `App.tsx` switches on `?tech-editor=1` / `?tech-tree=1` or shows `GameApp` (Universe, Research, Ship Designer, Ship Editor, Battle, Balance Sandbox, Battle lab). Persistence is in memory, files and `localStorage` | `web/src/App.tsx`, `backend/src/server.ts`, `backend/src/store.ts` |

**Not on `main`:** the launcher (router, `/admin`, SQLite `GameStore`, `contracts/src/game/`, `/api/games`, race library, `/game/:id`), `tech-tree/scale42/game.config.json`, `docs/specs/game-engine-spec.md`, any turn pipeline, fog of war, or AI.

**Known drift on `main` (fix in E0):** `tech-tree/scale42/design.config.json → designCaps.construction` still lists +2/+2 at levels 4, 8, 12, 16, 20, 24, 26 with `continueShip`/`continueStarbase` = 1, and `engine/test/designer-overhaul.test.ts` asserts 26/18 at Construction 26. Jason decided +2/+2 at 10, 14, … 42 (22/14 at 26, 30/22 at 42). Also `engine/src/design/engine-count.ts` still counts travel engines only and clamps with the designer limits 2..10; Jason decided the advice uses the battle engine's rule (`buildDesign`/`starsMq`, battle engines included, 2..16, target 8 mq, warn below 4 mq).

## Target workflow (what "complete" means)

1. `/` launcher → New Game → Game Editor → Players → Game parameters → Create. The game is saved in SQLite with settings, seats, race snapshots, initial diplomacy and the universe.
2. Creation builds the full starting `GameState`: homeworlds fitted to each race with 45,000 colonists, starting infrastructure, starter starbase and fleets, starter designs, research, initial relations, initial intel. Year 2400.
3. `/game/:id` shows the fog-aware star map, planet panel with production queue, fleet panel with waypoint and task editor, research, ship designer in game mode, battle plans, diplomacy, messages and reports, scores, turn history, and Submit turn.
4. Submit saves the human's orders. The local server plays every AI seat at full strength with its persona, then, when all seats are in, runs `generateTurn` once and stores the new year, history and views. Continue and Open reopen the game at its latest year.
5. Turns run the full spec §7 pipeline: orders, waypoint-0 tasks, movement with fuel, minefields, hazards, wormholes, stargates, packets, economy, research, growth, random events and Mystery Trader, combat through the existing battle engine, bombing and invasion, waypoint-1 tasks, scanning, messages, scores, death and victory.
6. Victory ends the game (status `finished`), with teammates winning together and an option to keep playing.

---

# Part A: the launcher (prerequisite)

Check `main` and the feature branch for the launcher:
- If `web/src/router.ts`, `backend/src/db/store.ts`, `contracts/src/game/` and `web/src/game/GameWindow.tsx` exist, the launcher is done. Record that in the plan doc and go to Part B.
- Otherwise run the missing steps **GL0 to GL12 exactly as written in `game-launcher-grok-build-prompt.md` v1.0**, with these changes only:
  1. The feature branch is `feature/game-engine` (not `feature/game-launcher`). Step PRs target it.
  2. GL0 also commits the attached `game-engine-spec.md`, this prompt, `game-launcher-grok-build-prompt.md` and `random-events-grok-build-prompt.md` under `docs/specs/`, and creates `docs/game-engine-plan.md`.
  3. GL3's `contracts/src/game/` is the base for the engine contracts in E1; use the names in the launcher prompt (`GameSettings`, `Seat`, `InitialDiplomacy`, `VictoryConditions`, `AiPersona`).
  4. GL11's game window stays the read-only shell ("Turn generation is not available yet") until E8.
  5. Do not open a separate launcher cumulative PR into `main`; the final PR of this work covers it.

---

# Part B: the game engine (E0 to E15)

## E0: setup, docs and designer patch (`cursor/ge-00-setup`)

1. If Part A did not run, create `feature/game-engine` from `main`, commit the attached specs under `docs/specs/`, and create `docs/game-engine-plan.md` (step table, base SHA, `ASSUMPTION:` list, decisions above).
2. **Designer patch (Jason t86u):** set `designCaps.construction` to +2/+2 rows at levels 10, 14, 18, 22, 26, with `continueEvery: 4`, `continueThrough: 42`, `continueShip: 2`, `continueStarbase: 2`. Update `engine/test/designer-overhaul.test.ts`: 12/4 at 0, 22/14 at 26, 30/22 at 42. Make `engineAdviceForDesign` use the battle engine's calculation (`buildDesign`/`starsMq` from `engine/src/battle/design-stats.ts`): count all non-scoop travel and maneuver engines, use the maneuver engine's ideal speed when one is fitted, clamp 2..16, keep target 8 mq and floor 4 mq, and show travel-only movement next to movement with battle engines.
3. Tests: cap table at every unlock level; advice for a design with and without a battle engine.

## E1: game state, orders and view contracts (`cursor/ge-01-contracts`)

1. Extend `contracts/src/game/` (from GL3) with spec §4.5 to §4.11: `GameState`, `PlayerState`, `PlanetState`, `QueueItem`, `FleetState`, `Waypoint` and every waypoint task (including the `mysteryTrader` target), `Minefield`, `MineralPacket`, `Salvage`, `MysteryTraderState`, `PlayerIntel`/`PlanetIntel`/`FleetIntel`/`DesignIntel`, `TurnOrders`, every `OrderOp` in spec §10.4 (discriminated union on `op`), `PlayerView`, `GameEvent`/messages, `ValidationMessage`. Add `team` per seat and the stored `InitialDiplomacy` to the state, plus `GameStatus` values `active` and `finished` and a `winners` list.
2. Reuse `ResearchState` (`engine/src/research/turn.ts`), `ShipDesign` (`contracts/src/design.ts`), `BattlePlan`/`BattleRecord` (`contracts/src/battle.ts`), and the event types in `contracts/src/events.ts`. Use `RaceJson` as stored by the launcher; do not add a "minimum level 1" rule.
3. JSON Schemas in `contracts/schema/game/` (`additionalProperties: false`), examples in `contracts/examples/game/`. Do not add Drive file envelopes or OpenAPI for hosted endpoints.
4. Tests `contracts/test/game-*.test.ts`: one valid and two invalid examples per document, one valid and one invalid per op kind.

## E2: rules bundle and `createGame` (`cursor/ge-02-create-game`)

1. `tech-tree/scale42/game.config.json` if GL3 did not add it, extended with start values (craig-stars defaults, attributed), starting fleets, and [NEW] constants.
2. Rules bundle and `rulesVersion` hash (spec §3.3) over the scale42 library and configs; stored with the game at creation so later tech-editor edits never change a running game.
3. Density and player positions: if GL6 added them, reuse; otherwise add them as GL6 describes (defaults reproduce today's output bit for bit).
4. `engine/src/game/create.ts`: `createGame({settings, seats, initialDiplomacy, universe, rules}) → GameState` (spec §6). Start from the universe the launcher stored (do not regenerate it). Homeworld fit per race; homeworld population `HOMEWORLD_START_POP` (45,000) unless config says otherwise; AR starter starbase; starting fleets and starter designs from `starterDesigns` (HE mini colony ship); JoAT/WM second planet; research via `initialResearchState` with the race's `tech8` as chosen (0 allowed); starter battle plans from `engine/src/battle/plan-templates/`; relations copied from `initialDiplomacy`; initial intel (own planets fully, all planet positions and names); hazards and wormhole pairs from the stored universe.
5. Add `@jason-stars/engine/game` and `@jason-stars/engine/game/client` exports in `engine/package.json`.
6. Goldens `engine/test/golden/create-*.json` for 2 and 4 players and each PRT, plus a team/alliance relations case.

## E3: orders framework, turn pipeline skeleton and economy (`cursor/ge-03-turn-economy`)

1. Order validation with temp ids (`tmp:`), ownership checks and per-op error codes (spec §10.4).
2. `engine/src/game/turn.ts`: `generateTurn(state, ordersBySeat, rules)` running **all** spec §7 steps 0 to 34 in order, one module per step in `engine/src/game/steps/`. Steps not built yet are explicit no-ops listed in a test, so the order is fixed now.
3. Implement: applyOrders (research settings, queues, planet settings), mining, production (queue, auto items, partial builds, leftover to research, AR resources), research (call `applyResearchTurn` unchanged; design slot bonus from `designCap` at step 16), population growth (HE 2× growth and 3/5 cap, JoAT +20%, IL +10% on 100% planets with a starbase), scores, death, and a pure `allSeatsIn(seats, orders)`.
4. Goldens 1 to 5 from spec §15.2, determinism tests, and a 50-year economy-only test game.

## E4: designs, fleets and movement (`cursor/ge-04-fleets`)

Spec §4.7, §4.8, §7 steps 1 to 13, 19, 24, 26, 28. Design ops (create/update/copy/delete with destroy confirm, obsolete) with `validateDesignFull` and `designCap`; ship and starbase building; waypoints and tasks; movement with travel-engine warp and fuel tables (battle engines do not change travel speed or fuel); engine overwarp damage; ram-scoop refuel; cargo load/unload/by-hand; colonize (artifact roll through `rollArtifact`); split/splitAll/merge/rename; scrap; route; refuel; repair; idle notices. Asteroid-field hits in movement call `resolveAsteroidHits` (step 9). Route and production estimates as pure functions for the UI. Goldens: colonization race, fuel-out, scrap, asteroid-field crossing.

## E5: combat (`cursor/ge-05-combat`)

Spec §7 steps 21, 22 and 24 (ground combat). Co-located hostile detection with `wouldFight` and `buildHostility`, using the stored relations (teammates are locked friends and never fight). Build `BattleSetup` from state with seed `hash32(gameSeed:year:locationId)` and `environment` from `hazardsAt` (ionic nebula halves shields, methane cloud disables torpedoes and capital missiles; `BattleSetup.environment` already exists). Call `runBattle`; apply survivors, damage, salvage; store records with audiences; battle reports. Bombing (normal, smart, LBU), invasion/ground combat, starbase defence. Battle-sim tool for the AI (`simulateMany` on intel-known designs only). Battle spec Q6 to Q11 use the defaults (tech gain from battle stays a hook). Goldens: 3-way battle at a starbase, battle in an ionic nebula, bomb + invade.

## E6: space and planet mechanics, random events and Mystery Trader (`cursor/ge-06-space-events`)

1. Space mechanics (spec §7 steps 7, 9, 11, 12, 18, 25, 27): minefields (lay, decay, sweep, hit, detonate, IL speed trap, AM LRT, WM basic only), mineral packets and mass drivers, stargates, wormhole jump/jiggle/degrade using the stored `wormholePairs`, salvage.
2. Planet mechanics (steps 8, 13, 15, 20, 23, 24, 29): terraforming (queue, auto, IL cheaper, IL orbital on allied and enemy worlds, permaform/instaform), remote mining (including AR), alchemy, the IL 5% environment roll.
3. **Wire the merged random events; do not rewrite them.** Replace the no-op `STEP20_HANDLERS` bodies (or call the pure functions from step 20 in the same fixed order) with calls to `dropExpired`, `spawnHazards`, `collapseWormholes`, `spawnWormholes`, collision (`collisionDue`, `scheduleCollision`, `applyCollision`, one-turn warning message), `cometDue`, `planetaryChangeDue`, `discoverMineral`; connect `resolveAsteroidHits` (step 9) and `detectHazards` (step 31). Set each hook's `wired` to true and update `engine/test/events-wiring.test.ts` to expect that. Artifact rolls on first-ever colonization.
4. Mystery Trader (steps 8 and 23, spec §7.2): spawn with `mysteryTraderSpawns` by its rate, movement, meetings and rewards (research, MT parts into `mtPartsOwned`, ships). Gifted parts still need their tech levels in `validateDesignFull` and build checks.
5. Every event writes messages using `RANDOM_EVENT_MESSAGE_TYPES` and the message helpers in `engine/src/events/messages.ts`.
6. Goldens for each mechanic, each event kind and each MT case; a 100-year soak with all events at High (the soak `docs/random-events.md` deferred).

## E7: scanning, fog of war and views (`cursor/ge-07-scan-fog`)

Spec §4.9, §8, §10.3, §15.3. Scanner ranges, penetrating scan, cloak (90% cap, WM 70% built-in, tachyons, ionic nebula negates cloak through `cloakDetectionWithIonic`), intel memory, hazard detection only when scanned, Mystery Traders visible to all. `projectView(state, seatNum, {draft?})` with a strict field whitelist (no object spreads from state). Teammates share nothing extra unless the intel rules say so (record as `ASSUMPTION:` if unspecified). Per-year view history. Fog-leak property tests (change hidden data of B → A's view byte-identical) and a replay test.

## E8: local turn service and game window shell (`cursor/ge-08-turn-service`)

1. Migration `backend/migrations/00N_turns.sql`: `game_states(game_id, year, state_version, state_json, rules_version)`, `game_orders(game_id, year, seat, orders_json, submitted, updated_at)`, `game_views(game_id, year, seat, view_json)`, `game_events`, `game_battles`, `ai_memory(game_id, seat, memory_json)`. Store the year-2400 state for new games at creation, and build it on first open for games created by the launcher before this step (upgrade in place, never lose a saved game). Extend `GameStore` (SQLite and memory).
2. `backend/src/game-http.ts` under `/api/games/:id/`: `GET view` (human seat, `?draft=1`, `?year=` for history), `POST orders/ops`, `PUT orders`, `POST orders/validate`, `POST submit`, `POST unsubmit`, `GET status`, `GET messages`, `GET battles/:battleId`, `GET scores`, `POST keep-playing`. Estimates: `POST estimates/route`, `POST estimates/production`.
3. Generation: when the human submits, the server plays every active AI seat (until E13, AI seats submit their standing orders unchanged), checks `allSeatsIn`, runs `generateTurn` once, and commits state, history, views, events and battles in one SQLite transaction. Idempotent: a repeated submit never generates twice. Never generate while the human has not submitted.
4. `web/src/game/`: `GameSession` client over these endpoints; game window shell at `/game/:id` replacing the GL11 placeholder: top bar (game name, year, "Submitted" state, Submit/Unsubmit, Back to launcher), fog-aware map from `MapCanvas` extended with fleets, minefields and fog (keep the hazard and wormhole layers), selection, Messages panel for the year. Modern flat desktop style, matching the designer UX tokens in `docs/ship-designer-ux.md`.
5. Tests: backend turn-service tests (submit → AI → generate → year + 1; unsubmit; no double generation; upgrade of an old saved game; history view). Playwright `engine-window.spec.ts`: open a game, submit 3 turns, reload, Continue reopens at the new year.

## E9: planet, research and designer screens (`cursor/ge-09-planet-research-designer`)

Planet panel (hab for my race, environment, minerals, population, resources, starbase) with the production queue editor (add, reorder, quantities, auto items, templates, leftover to research) and ETA estimates. Research: the existing `ResearchScreen`/`TechTree` bound to the player's `ResearchState` in this game. Ship designer: `ShipDesigner host="empire"` opened from the game window, bound to the game's designs and tech through order ops, showing the current caps from `designCap` and the next Construction unlock. All changes go through the order draft; validation messages show inline. Playwright `engine-planet.spec.ts`.

## E10: fleet, diplomacy, reports and history screens (`cursor/ge-10-fleet-reports`)

Fleet panel (composition, cargo and fuel, waypoint list with task editor, warp per leg with fuel/ETA and hazard-risk estimates from `estimateHazardRisk`/`wormholeShortcut`, split/merge, cargo transfer, battle plan, rename, repeat). Battle plan editor bound to the player's plans; battle reports linked to `BattleScreen`. Diplomacy panel: relations per seat; team relations shown locked; alliances can be changed with `setRelation`. Reports tables (planets, fleets, enemy planets and fleets, designs, battles, scores), Messages with "go to" links and player mail, turn history year picker. Playwright: a human plays 3 turns against AI seats and moves a fleet.

## E11: victory, teams and game end (`cursor/ge-11-victory`)

Spec §5.6 with the launcher's team rules: all seven conditions plus last team standing; minimum years; criteria required; a condition met by a seat is met by its whole team; for "exceeds second place by P%", teammates are not the second place; allies count separately. Winner announced, status `finished`, game window shows the result; "Keep playing" continues. Resign marks the seat resigned. Tests for each condition, team sharing, alliance non-sharing and minimum years.

## E12: PRT/LRT audit (`cursor/ge-12-race-rules`)

Spec §7 "PRT/LRT rule audit": `engine/src/game/race-rules.ts` with one hook per package item in `engine/src/race/data.ts` (HE, AR, JoAT, IL, WM) and per LRT (all 17), each with a test or an explicit "no effect" entry. A generated checklist test fails CI when an item is uncovered. Fix any step that reads `race.prt`/`lrts` directly.

## E13: AI baseline (`cursor/ge-13-ai-baseline`)

Spec §12. New workspace `@jason-stars/ai`: reads only the seat's `PlayerView` and messages, returns `TurnOrders`; a boundary test allows only `@jason-stars/contracts` and approved pure engine entry points. Port from `Adament-Loki/stars-ai` v8.8 (read it on GitHub; do not modify that repo): pipeline and planner order, personas from `core/persona.py` (Balanced, Expansionist, Industrialist, Technologist, Militarist; launcher labels Researcher, Expander, Warmonger), Random resolved from the game seed, strategic phases, race doctrine, multi-field research allocation, economy, colonization, exploration, fleets, fuel/warp, basic design synthesis. Full strength and fair for every persona. Seeded RNG; AI memory stored in `ai_memory`. Wire AI seats into the E8 generation flow: on human submit, each AI seat plays from its own view, its orders are validated, and the turn generates when all are in. `npm run soak:ci` (small map, AI seats, 40 years) in CI with 0 rejected ops, and `npm run soak:personas` per spec §12.3.3 (report the table in the PR).

## E14: AI full (`cursor/ge-14-ai-full`)

Spec §12.2 rest and §12.3: military with the battle-sim, invasion, full battle plans, counter-design, packets, stargates, minefields, diplomacy (breaking or keeping alliances), reactions to random events, hazards and the Mystery Trader (random-events step R13), team awareness (never attack teammates), persona tuning, decision traces. No caretaker mode. Nightly soak workflow (`schedule`, not a PR gate) per spec §15.5, including persona runs over 16 games.

## E15: end-to-end acceptance and docs (`cursor/ge-15-acceptance`)

1. Playwright `engine-full.spec.ts`: empty database → New Game → three screens (1 human, 3 AIs with different personas, a team, an alliance) → Create → game window → set production, research, waypoints → design a ship → submit turns → battles and events reported → play until a victory condition ends the game (in the test, seed a state close to a condition, since a winner needs at least 50 years) → Back to launcher → Continue reopens the finished game.
2. Persistence check: restart the server mid-game; the game resumes at the same year with the same state hash. Extend the launcher's `GET /api/games/:id/export` and `POST /api/games/import` so a played game exports and re-imports with its state, orders, history and views.
3. Determinism: replay the saved orders and compare state hashes.
4. Docs: `docs/game-engine.md` (workflow, turn pipeline, storage, AI, victory), README "Play a game", plan doc final table, and a note listing deferred items.
5. Screenshots of every game screen at 1440 and 1280 px.

## Final cumulative PR (no new code)

Rebase check, then one PR `feature/game-engine` → `main`, title "Local game engine workflow, launcher to victory (cumulative)", with the step table and PR links, screenshots, decisions by Jason, assumptions, deferred items, and the line **"Not merged: for Jason to review."** Do not merge, approve or enable auto-merge.

---

# Deferred (not part of this workflow)

- **Google Drive play-by-file** (spec §19) and the **Cloud Function runner** (§19.14): deferred. Do not add Google sign-in, Drive code or `infra/gcp/`.
- **Hosted server with accounts, PostgreSQL, SSE, deploy** (old M9, M16, M17; spec §3.4 to §3.7, §13, §14): deferred. Keep `GameStore` as the storage boundary so a later store can be added.
- Keep the engine, contracts and AI free of local-server assumptions (pure functions, documents in and out) so the deferred modes can reuse them later.
