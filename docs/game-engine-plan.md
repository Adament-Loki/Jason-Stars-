# Game engine plan

Feature branch `feature/game-engine`, cut from `main` at `38fda345bbb3a407ca12b075ba3ea4fc76747dac` ("Ship Designer and Hull Editor UX redesign (cumulative, 10 steps) (#73)").

The launcher is not on `main`. Part A runs GL0 to GL12 on this branch, then Part B runs E0 to E15. Each step is its own pull request into `feature/game-engine`. The final cumulative pull request from that branch into `main` is left unmerged.

`feature/game-launcher` does not exist. The launcher is built here.

## Steps

| Step | Branch | PR | Status |
| --- | --- | --- | --- |
| GL0 setup | `cursor/gl-00-setup-55bf` | #74 | merged `1bed606` |
| GL1 admin route | `cursor/gl-01-admin-route-55bf` | #75 | merged `428d79c` |
| GL2 local database | `cursor/gl-02-local-db-55bf` | #76 | merged `c0cfb72` |
| GL3 game contracts | `cursor/gl-03-game-contracts-55bf` | #77 | merged `29e1747` |
| GL4 games API | `cursor/gl-04-games-api-55bf` | #78 | merged `78cd67e` |
| GL5 launcher | `cursor/gl-05-launcher-55bf` | #79 | merged `25f04e4` |
| GL6 universe options | `cursor/gl-06-universe-options-55bf` | #80 | merged `22a25d4` |
| GL7 Game Editor | `cursor/gl-07-game-editor-55bf` | #81 | merged `372039d` |
| GL8 race library | `cursor/gl-08-race-library-55bf` | #82 | merged `26b40bb` |
| GL9 Players | `cursor/gl-09-players-55bf` | #83 | merged `6bc0135` |
| GL10 parameters and create | `cursor/gl-10-parameters-create-55bf` | #84 | merged `ab03b9c` |
| GL11 game window | `cursor/gl-11-game-window-55bf` | #85 | merged `29a0fd6` |
| GL12 docs and full flow | `cursor/gl-12-docs-55bf` | #86 | merged `98466ac` |
| E0 setup and designer patch | `cursor/ge-00-setup-55bf` | #87 | merged `ac19311` |
| E1 contracts | `cursor/ge-01-contracts-55bf` | #88 | merged `9a77ac8` |
| E2 create game | `cursor/ge-02-create-game-55bf` | #89 | merged `5165e1e` |
| E3 turn economy | `cursor/ge-03-turn-economy-55bf` | #90 | merged `e27d180` |
| E4 fleets | `cursor/ge-04-fleets-55bf` | #91 | merged `7f6958f` |
| E5 combat | `cursor/ge-05-combat-55bf` | #92 | merged `84d1073` |
| E6 space and events | `cursor/ge-06-space-events-55bf` | #93 | merged `f53c79f` |
| E7 scan and fog | `cursor/ge-07-scan-fog-55bf` | #94 | merged `b61cdc2` |
| E8 turn service | `cursor/ge-08-turn-service-55bf` | #95 | merged `7243b37` |
| E9 planet, research, designer | `cursor/ge-09-planet-research-designer-55bf` | #96 | merged `8fbdcf1` |
| E10 fleet, reports, history | `cursor/ge-10-fleet-reports-55bf` | #97 | merged `22ae682` |
| E11 victory | `cursor/ge-11-victory-55bf` | #98 | merged `d3d05aa` |
| E12 race rules | `cursor/ge-12-race-rules-55bf` | #99 | merged `f6dbe4b` |
| E13 AI baseline | `cursor/ge-13-ai-baseline-55bf` | #100 | merged `49c6251` |
| E13 victory e2e | `cursor/ge-13-victory-e2e-55bf` | #101 | merged `199e04d` |
| E14 AI full | `cursor/ge-14-ai-full-55bf` | #102 | merged `7c97b62` |
| E15 acceptance | `cursor/ge-15-acceptance-55bf` | #103 | open |

## Rebase log

None. The feature branch has not been rebased.

## Decisions

Decided by Jason. Local play uses SQLite through `GameStore`. Turns generate on the local server. Exactly one human seat per local game. Continue, Open, and the three-screen New Game flow. `/admin` stays open on localhost. The race library lives in the database. A team is permanent and teammates win together. An alliance is a breakable starting friendship. All seven victory conditions, at least 1 criterion, minimum 50 years, last team standing always on. A turn generates only when every active seat has submitted. No AI takeover. AI is always full strength and fair, with a persona per AI seat. Random events use Off / Low / Medium / High per kind, default Medium. All 8 research fields may start at 0 to 6. Homeworld starts at 45,000 colonists. Design caps are 12/4 in a game, growing +2/+2 at Construction 10, 14, … 42. Google Drive play-by-file, the Cloud Function runner, the hosted server, PostgreSQL, and SSE are deferred.

## Assumptions

ASSUMPTION: Step branches use the suffix `-55bf` required for this run. The feature branch name stays `feature/game-engine`.

ASSUMPTION: The launcher is missing from `main`, so Part A runs before E0. GL11's game window stays the read-only shell until E8.

ASSUMPTION: GL0 does not change app behavior. It records the feature branch, the attached specs, and this plan.

ASSUMPTION: `/new/editor`, `/new/players`, `/new/parameters`, and `/game/:id` match as known routes in GL1 and show a short placeholder until later steps build those screens. Unknown paths still show Not found.

ASSUMPTION: `createUniverseServer` opens `:memory:` unless `dbPath` is set. `npm run dev` and `npm start` pass `defaultDbPath()`, which honours `JASON_STARS_DB` and otherwise uses `data/jason-stars.sqlite` under the repo root. Existing API tests therefore stay off disk.

ASSUMPTION: Seat `raceSnapshot` is stored as a plaintext object in GL3. GL4 re-validates it with the engine race validator.

ASSUMPTION: GL4 calls `createUniverse` with size, seed, player count, and event rates. Density and player positions stay in settings until GL6 adds them to the generator.

ASSUMPTION: Homeworlds stay marked on the universe. Seat order uses the homeworld planets sorted by id.

ASSUMPTION: With an empty database, Continue is disabled and Open stays available so a game file can be imported. New Game stays available. Import adds the game without marking it opened, so Continue stays disabled until that game is opened.

ASSUMPTION: The engine keeps a copy of the density and position factors from `game.config.json`, checked by a test. Dense and packed maps lower the 58 ly cluster-center gap only when the normal lattice cannot hold the scaled cluster count. A homeworld gap that cannot seat every player shrinks by 10% at a time, and the universe document then includes `homeworldsRelaxed`.

ASSUMPTION: The Game Editor summary uses the generator's cluster-count range, scaled by density. For a normal medium map that range is 338–675, not the rounded example 340–675. Cancel returns to the launcher and keeps the draft in sessionStorage. Players and Game parameters stay placeholders until GL9 and GL10.

ASSUMPTION: The race library is the `/races` screen, linked from the launcher footer. A locked file's public header has no PRT, so the list leaves PRT blank until the race is unlocked. Edit opens the wizard with the stored envelope, and a locked race asks for the password there. Finish stores the envelope still locked.

ASSUMPTION: Players seats start with no race, so Next stays disabled until every seat has one. A locked race snapshot stays in memory only; sessionStorage keeps the public header and drops the plaintext. Random shows the Balanced axes until Create resolves the preset. Built-in races keep the default name "New race", and a repeated name gets " (2)".

ASSUMPTION: The Players and Game parameters screens read victory defaults and ranges from `GET /api/game-config`, which returns `game.config.json`. Create posts the reviewed settings, seats, and diplomacy, then opens the game.

ASSUMPTION: The game window links Research, Ship Designer, and Battle to `/admin?view=research`, `/admin?view=designer`, and `/admin?view=battle` so those admin screens open directly.

ASSUMPTION: `npm run db:reset` deletes the SQLite file and its WAL companions, then recreates an empty migrated database. Stop the server before running it.

ASSUMPTION: Engine-count advice uses `defaultBattleConfig` speed limits 2..16, matching `battle.config.json`. `nMin` and `nUsable` stay travel-engine counts. `currentCount` includes non-scoop travel engines and maneuver engines. `travelOnlyMq` is battle movement with maneuver-role parts removed.

ASSUMPTION: `designCap` applies `continueEvery` only after the last `designCaps.construction` row. Levels below the first unlock stay at the 12/4 base.

ASSUMPTION: Contracts define `ResearchState` with the same fields as `engine/src/research/turn.ts` so the contracts package stays free of an engine import. `PlayerState.race` is the launcher `RaceSnapshot`. `GameState` stores `seats` (including `team`), `initialDiplomacy`, `status`, and `winners` as player numbers. `raceSpec` stays an open object until E2 fills the derived numbers.

ASSUMPTION: Game JSON Schema `$id` values omit the `game/` directory prefix (`game-state.schema.json`) so Ajv can resolve sibling `$ref`s. Battle plans still `$ref` the existing `battle-plan.schema.json`. `PlayerIntel.players` keys are strings because JSON object keys are strings. `FleetIntel` and `DesignIntel` follow the PlayerView fields in spec §10.3.

ASSUMPTION: Starting surface minerals are 500 kt of each mineral, the midpoint of the craig-stars random range 300–1000, because the spec wants a deterministic `game.config.json` value. Homeworld factories and mines start at 10, matching the craig-stars race defaults. Defenses start at 10; the per-PRT tables in `cs/prt.go` were not recovered. A JoAT or WM second planet starts at 25,000 colonists, 5 factories, 5 mines, and 5 defenses. Accelerated start multiplies surface minerals by 1.25 and floors the result. The growth-based population bonus waits until growth factors are in the turn economy. AR starts on the `space-station` hull. JoAT and WM receive their starting stargate or mass driver even when the race is below the part's tech. If no unowned planet within 100 ly is at least 50% habitable, the second colony is skipped. HE starts with the mini colony ship and Settler's Delight, and not the ordinary colony ship. Mystery trader stays null. The initial scan waits for E7. `stateVersion` starts at 0 and `engineVersion` is `e2`. The rules hash includes the battle plan templates because the engine cannot read files. Generalized Research locks every research field. Planet positions and names stay on `GameState`; `PlayerIntel` records ownership, and an owned planet's intel is filled. `defensesPct` stores the defense count clamped to 100. Create stores the rules bundle and pins the hash, and it calls `createGame` so a bad race fails, but the full `GameState` is not persisted until E8. Homeworld fit does not rewrite the stored universe document.

ASSUMPTION: Turn mining uses the craig-stars formula `concentration × mines × mineOutput / 1000`, not the spec wording `mines × mout/10 × conc%`. Homeworld concentration is floored at 30 while the planet is owned. Depletion stores `mineYears` on each planet. `slowTech` is copied onto `GameState` at creation so `generateTurn` does not need the settings document. Economy constants live in `game.config.json`.

ASSUMPTION: Population growth reuses the race-wizard formula so the preview matches the turn. Overcrowd dieoff uses the craig-stars rates. IL adds 10% population on a 100% planet that has a starbase. AR population capacity is the starbase hull maximum, and AR does not mine in E3; remote mining waits for E4.

ASSUMPTION: `applyResearchTurn` is called unchanged with the step-15 research pool and a temporary 100% budget, because the function applies `budgetPct` itself. IL weapons research costs 25% more. Step 16 writes `designSlotBonus` from `designCap`.

ASSUMPTION: E3 production builds mines, factories, defenses, and scanners, including auto items and partial builds. Ships, starbases, packets, alchemy, and terraform stay in the queue and stop production for the year until E4 and E6. Fleet split, merge, cargo transfer, and minefield detonation are validated and skipped with `deferred`. Starting planets keep an empty queue.

ASSUMPTION: Spec §7 steps that are not built yet are named no-op exports in `engine/src/game/steps/later.ts`, and `generateTurn` still calls them in order. Each built step has its own module.

ASSUMPTION: Score uses the craig-stars Stars! formula. Population scores 1 point per 100,000 colonists, capped at 6. Tech scores each of the 8 fields with the Stars! bands, then scales that tech total by 26/42. Victory stays a no-op until E11. Golden turn fixtures omit `expected-views` until `projectView` exists. The fifth E3 golden is the AR economy; the colonization race waits for E4. `engineVersion` is `e3`.

ASSUMPTION: Fleet cargo stores whole colonists, and 100 colonists fill 1 kT of cargo capacity. Spec §4.2 stores whole colonists; the §4.7 comment that colonists are already in kT is not used. A Colonizer hull can colonize even when the starter design has no colonization module. Travel uses travel engines only. Fuel is `fuelMg`, Improved Fuel Efficiency multiplies that cost by 0.85, and distance uses `warp²` light years. Overwarp destroys each unsafe ship with probability 0.1. Ram-scoop generation follows the craig-stars free-speed table. Scrap returns one third of minerals on a planet, 80% at a starbase, 75% when colonizing, and Ultimate Recycling raises those shares and can return resources. Repair uses the craig-stars rates. Asteroid hits call `resolveAsteroidHits` with the standard minefield profile and the asteroid damage factor. `randomEvents` is copied onto `GameState` so a turn can roll artifacts. Stargates, wormholes, player minefields, packets, salvage decay, invasion of an owned world, and IL ship breeding stay for later steps. Minefield detonation stays `deferred`. `engineVersion` is `e4`.

ASSUMPTION: Battle records are stored on `GameState.battles` with participant audiences. Scanner summaries wait for E7. Tech gain from battle stays a hook. Retreated tokens keep their battle-start quantity because the record does not store post-retreat survivors. Cargo lost is subtracted from the owner's fighting fleets in id order. Deep-space salvage is unowned (`owner` 0). Bombing and invasion follow craig-stars, with population kept as whole colonists: invasion still resolves in hundreds of colonists, and a bomb minimum kill is already in colonists. Every defense uses Laser Battery coverage 2.39 because planet state stores a count, not a defense type. Inner Strength halves bomb kills and doubles invasion defense. War Monger doubles invasion attack. No Conventional Bombs skips normal bombs. Combat constants live in `game.config.json`. `simulateKnownBattle` refuses a design whose slots are not in the seat's intel. `engineVersion` is `e5`.

ASSUMPTION: Space constants live in `game.config.json` `space` and follow craig-stars. Mine sweep uses fitted weapon power because scale42 has no mine-sweep stat. One terraform click moves an axis by 2 on the −200..200 scale. Advanced Terraforming multiplies terraform cost by 0.7 and adds 6 range. Inner Strength halves that cost again. Alchemy spends `alchemyResources` and adds 1 kT of each mineral. A `mysteryTrader` waypoint aims at the closest trader because the contract target has no id. Planet scanner range for hazard detection is 150 until E7 reads the built scanner. Hazard intel storage waits for E7; E6 writes detection messages. Named turn steps stay at 35 by folding sibling actions into the named step: new packets move inside `wormholeJiggle`, mine laying inside `decayMines`, and Mystery Trader spawn inside `mysteryTraderMeet`. Step 31 `scan` runs hazard and wormhole detection only. `ionicCloakScan` stays unwired until E7. A Mystery Trader ship gift is three ships of an existing player design. `engineVersion` is `e6`.

ASSUMPTION: E8 stores one `game_states` row per year and keeps yearly `game_views`. A repeated submit names the year it is turning in; if that year has already generated, the server returns the current status and does not generate again. Until E13, each AI seat submits its standing orders unchanged, which start empty. Draft views apply the human draft with `applyDraft`. History `GET view?year=` returns the stored view for that year. Messages for the open year are the events from the turn that just resolved. `POST keep-playing` reopens a finished game. The game window map is built from the human `PlayerView`, so hidden hazards and fleets stay off the map.

ASSUMPTION: E11 copies victory settings onto `GameState` at creation. A saved game without that field uses the rules defaults. Years elapsed are `year - startYear`, checked before the year advances, and last team standing also waits for the minimum years. Team planets, production, and capital ships are summed. A seat meets tech and score conditions for its whole team. Second place ignores teammates. Alliance members stay separate. After Keep playing, a recorded winner list stops a second finish. Resign sets the seat to `resigned`. After the human seat is no longer active, submit keeps generating AI turns until the game finishes or a winner list is already recorded.

ASSUMPTION: E10 route estimates include asteroid-hit risk from `estimateHazardRisk` and a shorter wormhole from `wormholeShortcut`. Team relations stay locked in the diplomacy panel. History years load the stored player view and turn off order edits. Battle reports open `BattleScreen` from the stored battle record.

ASSUMPTION: E9 keeps production templates, hab, and per-planet resources on `derived` so `PlayerView` goldens stay unchanged. The live view asks for derived data. Research and designer saves in a game become `setResearch` and design order ops on the human draft. The standalone research turn button stays off in a game, because the turn service applies research. Design caps come from `designCap`, and the next Construction unlock is the next of 10, 14, … 42.

ASSUMPTION: E13 runs each AI seat in process when the human submits. The AI reads that seat's `PlayerView`, messages, public map size, and the public rules bundle, and writes orders plus `ai_memory`. Custom axes that match a preset's displayed axes use that preset's stars-ai tables, so a pole and Balanced both round-trip. Other custom axes blend with `t = (axis − 50) / 50`. Random is resolved from `${gameSeed}:persona:${seat}` at game start and stored on the seat. Soak games call the engine directly with AI seats, because a local HTTP game still needs one human. The CI soak uses seed 40, where both homeworlds have nearby worlds, and fails on any rejected AI op. Until a seat owns 3 planets it will settle the best scanned world, including a poor habitability, because the next world above the persona minimum can lie beyond a 20-year trip. An orbiting fleet with any scanner writes a planet report, including a range-0 scanner, matching spec §8.

ASSUMPTION: E12 keeps one hook per PRT package item and per LRT in `race-rules.ts`. The checklist is generated from `engine/src/race/data.ts`. Hyper Expansion's lower planetary resistance cost has no effect because this engine has no planetary-resistance cost. JoAT stargate ships take damage and do not vanish. Inner Love colonists reproduce on ships after radiating-engine dieoff, folded into that named step so the turn stays at 35 steps. Inner Love repair multiplies the base rate by `ilRepairFactor`. Transport colonists add 30% of their population output, capped at 15% of empire production, and the extra resources join the research pool. Cheap Engines halve engine resource cost and can destroy a ship that travels above warp 6 while still within its design warp. Bleeding Edge Technology doubles new-level cost and halves the miniaturisation cost factor. War Monger builds the same defense count as other races because planet state stores a count, not a defense type. Design `raceModifiers` apply Improved Fuel Efficiency, Advanced Starbases, Regenerating Shields, and Advanced Capital Ships. No Penetrating Sensors still doubles range in scan, so that LRT is not also applied as a design scan factor.

ASSUMPTION: E15 export keeps schema `jason-stars.game` version 1 and adds an optional `play` object so an older file still imports as a year-2400 opening. Import restores states, orders, views, events, battles, and AI memory, and rewrites stored `gameId` fields to the new id. The acceptance test seeds victory by exporting a played game, setting the latest year to 2450, and marking the other teams dead, because a winner needs 50 years. If twelve years produce no battle, the same export seeds one stored battle from the demo record so Reports can open it. Events are required from the played turns. State hashes are SHA-256 of canonical JSON with sorted keys. The import body limit is 32 MiB so a played export fits. Deferred items stay Google Drive play-by-file, the Cloud Function runner, and a hosted server with accounts, PostgreSQL, and SSE.

ASSUMPTION: E14 keeps the AI at full strength with no caretaker path. A human who has not submitted still pauses the game. Teammates are the locked relations on the view, and the AI never sets them to enemy or sends a fleet at their worlds. A militarist breaks a breakable alliance; the other personas keep it. Battle plans `ai-sniper` and `ai-missile wall` are written as new plans and fleets are assigned by weapon mix. Packet targets, stargate legs, and mine laying are emitted only when the seat already has the matching part. Hazard routing uses `estimateHazardRisk` on scanned hazards and slows or detours when the extra distance is within `ai/config/tactics.json`. Decision traces are the last 20 lines stored in `ai_memory`. The nightly workflow runs the spec soak and 16 persona games and is not a pull-request gate. `NIGHTLY_YEARS`, `NIGHTLY_HUGE_YEARS`, and `NIGHTLY_ROTATIONS` shorten that run.

ASSUMPTION: Scan constants live in `game.config.json` `scan`. A built planetary scanner uses the best PlanetaryScanner the race can research; Viewer 50 is available at the start. No Penetrating Sensors doubles normal range and sets penetrating range to 0. JoAT scout, destroyer, and frigate built-in pen range is Electronics times 10. JoAT gate scan reports a planet whose starbase has a stargate when that planet is within the JoAT gate range or scanner range. WM ships keep at least 70% cloak and cargo does not reduce it. Advanced Starbases give starbases 20% cloak. Cloak is capped at 90%. A fleet is seen when a scanner is within normal range times (1 − cloak). Tachyon detectors on the scanning design reduce the target cloak. An ionic nebula sets cloak to 0. Planet reports come from ownership, an orbiting scanner, penetrating range, a battle there, or a JoAT gate scan. Foreign population is the true count times a seeded factor within ±20%. A seen fleet reveals hull and name; full slots need a pen scan or battle participation. Foreign packet cargo is hidden unless the viewer is WM. Hazards and wormhole mouths are remembered in intel and never include `expiresYear`. Mystery Traders are visible to every seat without the reward type. Teammates share no extra intel. `projectView` copies fields one by one and does not spread state objects. Draft options only set the draft flags. Derived data is hab for the viewing race. Per-year view files are written beside the turn goldens; storing them waits for E8. `engineVersion` is `e7`.
