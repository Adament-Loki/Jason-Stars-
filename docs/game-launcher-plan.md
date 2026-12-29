# Game launcher plan

Feature branch `feature/game-engine`, cut from `main` at `38fda345bbb3a407ca12b075ba3ea4fc76747dac` ("Ship Designer and Hull Editor UX redesign (cumulative, 10 steps) (#73)").

The launcher prompt names `feature/game-launcher`. This work uses `feature/game-engine` instead, because the engine prompt starts from the launcher and builds the engine on the same branch. Step PRs target `feature/game-engine`. There is no separate launcher cumulative PR into `main`.

Each step is its own pull request into `feature/game-engine`. The final cumulative pull request from that branch into `main` is left unmerged.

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

## Rebase log

None. The feature branch has not been rebased.

## Decisions

Decided by Jason on 2026-12-16.

1. SQLite file on the local Node server via `better-sqlite3`, behind `GameStore`.
2. Continue opens the most recently opened game. Open lists saved games plus "Import game file".
3. Exactly one human seat per local game. Every other seat is AI.
4. A team is permanent, set at creation, cannot be broken, and teammates win together. An alliance is a starting diplomatic friendship that can be broken later. "Computer players form alliances" adds breakable starting friendships among AI seats that are not on a team.
5. New Game is the full three-screen flow only. There is no quick game.
6. All seven Stars!-style victory conditions, at least 1 criterion required, minimum 50 years.
7. `/admin` stays open on localhost and is linked from the launcher footer.
8. The race library lives in the database. Locked races stay encrypted in the library and are decrypted only in the browser.

## Assumptions

ASSUMPTION: Step branches use the suffix `-55bf` required for this run, so GL0 is `cursor/gl-00-setup-55bf`. The feature branch name stays `feature/game-engine` so a push to it runs CI.

ASSUMPTION: A team or alliance group with one member is allowed and has no effect (warning only).

ASSUMPTION: `computerAlliances` skips AI seats that are on a team.

ASSUMPTION: For "exceeds second place by P%", teammates are not counted as the second place.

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
