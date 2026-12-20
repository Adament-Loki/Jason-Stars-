# Grok Build prompt: Game launcher, local database and New Game flow

**v1.0 (2026-12-16, Jason's answers to the 8 questions on v0.1).** All eight are decided; see "Decided by Jason". v0.1 was the 2026-12-15 draft from Jason t88u. Owner: Jason Pirie. Repo: `Adament-Loki/Jason-Stars-`, surveyed read-only on `main` at `d5a1fe0` ("Ship Designer overhaul (#60)", merged 2026-12-13 9:27 PM ET; no newer commits on 2026-12-15). Companion to `game-engine-spec.md` v1.4 (§3.1.1, §3.4, §4.3, §4.4, §5.6, §12.3.2). Nothing was pushed or opened.

## How to use (for Jason or the parent bot; not part of the paste)

1. Paste **everything from "PASTE FROM HERE" down to "Steps"** (the Common brief) into Grok Build, then add **one Step section at a time** (GL0, GL1, ...). One step is one branch and one PR **into the feature branch**, never into `main`.
2. Order: GL0 setup, GL1 move today's app to `/admin`, GL2 local database, GL3 game contracts, GL4 games API, GL5 launcher screen at `/`, GL6 universe options in the engine, GL7 Game Editor, GL8 race library, GL9 Players, GL10 Game parameters, review and create, GL11 game window (Continue/Open land here), GL12 docs and full-flow test, then the final cumulative PR.
3. All 8 questions from v0.1 are answered ("Decided by Jason", after the steps). There are no open questions. Grok Build records the decisions in `docs/game-launcher-plan.md`, and lists any smaller assumption it makes itself as `ASSUMPTION:` there and in the PR body.

## What the repo has today (verified on `main` `d5a1fe0`)

| Area | Today | This prompt |
|---|---|---|
| Routing | No router. `web/src/main.tsx` renders `App`; `App.tsx` switches on query params (`?tech-editor=1`, `?tech-tree=1`) and otherwise shows `GameApp`: one page with a view switch (Universe, Research, Ship Designer, Ship Editor, Battle, Balance Sandbox, Battle lab), the universe form (size, seed, player count, "Random events" dialog, "Custom race" wizard) and the map. | `GameApp` moves to `/admin` unchanged (GL1). `/` becomes the launcher (GL5). |
| SPA fallback | `backend/src/server.ts` `serveStatic` already returns `index.html` for any extensionless path; Vite dev serves the SPA for unknown paths. | `/admin`, `/new`, `/game/:id` need no server change. |
| Persistence | **No database.** `backend/src/store.ts` `UniverseStore` keeps one universe in memory ("There is no database in this slice"). Design stores are in memory; hull packs are files in `data/hull-packs/` (git-ignored); the race wizard saves to a download and `localStorage["jason-stars.race"]`; sandbox and designer UI state use `localStorage`. `docs/game-platform-architecture.md` ADR-004 (PostgreSQL) and spec §3.4 (`Store` interface, `MemoryStore`, `PgStore`) are **proposed, not built**. | SQLite file behind the same `Store`-style interface (GL2). |
| Universe | `engine/src/create-universe.ts` `createUniverse({size, seed, players?, events?})`; sizes `small/medium/large/huge` (1,000 to 2,500 ly, player caps 10/16/24/30, `engine/src/sizes.ts`); homeworld spacing fixed (`homeworldSeparation` in `engine/src/homeworlds.ts`). Spec §4.3 also has `density` and `playerPositions`; **not implemented**. `POST /api/universe` generates and commits. | Reuse; add density and positions with defaults that keep today's output bit-for-bit (GL6). |
| Random events | `RandomEventSettings` (`contracts/src/events.ts`, 10 kinds, Off/Low/Medium/High), presets and labels in `@jason-stars/engine/events/client`, editor `web/src/events/RandomEventsPanel.tsx` (a modal `<dialog>`). | Reuse the settings and labels; extract the rate grid so it can sit inline in the Game Editor (GL7). |
| Races | `web/src/race/Wizard.tsx` `RaceWizard({onClose})`; file format `docs/race-files.md` (envelope `{schema:"raceFile", meta, race or payload}`, locked files AES-256-GCM + PBKDF2 in the browser, public header readable, `racePublicSummary` recomputes handicap); helpers `web/src/race/race-file.ts`, `race-crypto.ts`; `defaultRace(prt)` in `@jason-stars/engine/race`. | Reuse as is. Add an `onFinish(envelope)` callback to the wizard (GL8). |
| Game model | **None in code.** No `contracts/src/game/`, no `GameState`, no turn generation, no AI workspace. Spec §4.3 `GameSettings`, §4.4 `Seat`, §5.6 `VictoryConditions` and §12.3.2 `AiPersona` define them. | GL3 adds only the setup-time types from the spec. Turns and the AI player stay in engine milestones M3/M7. |
| AI seats, teams | Spec: AI at full strength, no difficulty; persona per AI seat (Balanced, Technologist, Expansionist, Militarist, Industrialist, or Random); `computerAlliances` setting; default relations humans enemy to all, AI–AI neutral (friend with `computerAlliances`). **No teams anywhere** (code or spec). | Persona picker per AI seat; new optional team and alliance per seat (GL9). Exactly one human seat per local game (decided). |
| Ship designer | Overhaul merged (#60): Ship Designer (empire host) and Ship Editor (standalone) | Stays in `/admin`; the game window links to it (GL11). |
| CI | `.github/workflows/ci.yml` already runs on `pull_request` (any base) and `push` to `main` and `"feature/**"`. | No CI change needed; GL0 only verifies it. |

### Stars! New Game workflow (ideas only, no Stars! art)

From the Stars! Players Guide (local copy `manual-stars-players-guide.txt`, chapters 2 and 3, and the `game.def` command-line format). The opening screen offers **New Game, Open Game, Continue Game**. **New Game** is a short dialog (universe size, difficulty, race, Customize Race) with an **Advanced Game** button that opens a 3-step wizard: **Step 1** universe size (Tiny, Small, Medium, Large, Huge), density (Sparse, Normal, Dense, Packed), player positions (Close, Moderate, Farther, Distant) and options (Beginner: Maximum Minerals, Slower Tech Advances, Accelerated BBS Play, No Random Events, Computer Players Form Alliances, Public Player Scores, Galaxy Clumping); **Step 2** players: one row per player, each a Human or computer race loaded from a race file or customized, with player positions for latecomers; **Step 3** victory conditions: owns X% of planets (20–100), attains tech level L (8–26) in F fields (2–6), exceeds score S (1,000–20,000), exceeds second place by P% (20–300), production capacity C thousand (10–500), N capital ships (10–300), highest score after Y years (30–900), plus how many criteria must be met (0–7) and minimum years before a winner (30–500). Jason's flow maps onto it: Game Editor = Step 1, Players = Step 2, Game parameters = Step 3. The repo already scales tech to 42 levels (spec §5.6: level 35 of 42).

### Local database recommendation

**SQLite file on the existing Node backend, through a small `GameStore` interface.** The app already runs a backend on 127.0.0.1 (`npm run dev`: API on 3001, Vite on 5173; `npm start`: one process), so the database belongs there, not in the browser.
- **Driver: `better-sqlite3`** (decided by Jason) (synchronous, mature, prebuilt binaries for Node 22 on Windows x64, macOS and Linux, so Jason's `C:\Dev\repos\jason-stars` checkout installs without a compiler). Alternative with no new dependency: Node's built-in `node:sqlite` (unflagged since Node 22.13 but still "experimental" in Node 22 and prints a warning; release candidate only from Node 25.7). The `GameStore` interface hides the choice, so a later swap is one file.
- **No ORM** (spec §3.4 rule). SQL migrations in `backend/migrations/NNN_name.sql`, applied at start and by `npm run db:migrate`.
- File: `data/jason-stars.sqlite` (git-ignored), override with `JASON_STARS_DB`; WAL mode; `:memory:` in tests.
- **Fit with the online plan:** spec §3.1.1 lists Local (browser storage), Drive play-by-file (M8, Cloud Function runner) and Hosted (M9, PostgreSQL). This version is a **local server mode**: the same `Store` seam as spec §3.4 (`MemoryStore` / `PgStore`), with `SqliteStore` as the local implementation. JSON documents (`GameSettings`, seats, universe snapshot) are stored as JSON text, the same documents a later `PgStore` keeps as `jsonb` or Drive mode keeps as files. Drive and hosted modes are **deferred, not cancelled**; nothing here blocks them. Add a short addendum to the architecture doc saying ADR-004 stays proposed for hosted play and SQLite is adopted for local play (GL12).

---

# PASTE FROM HERE: Common brief

You are working in `Adament-Loki/Jason-Stars-` (npm workspaces `contracts`, `engine`, `backend`, `web`; TypeScript, Node 22, React 19 + Vite 7, `node:test` via `tsx --test`, Playwright e2e). The goal: today's single page becomes an admin tool at `/admin`, and `/` becomes a game launcher with **Continue, Open, New Game**. New Game is a three-screen flow, **Game Editor → Players → Game parameters**, which saves a game to a **local SQLite database** and opens a game window. Read the repo yourself before writing code; the paths below were checked on `main` at `d5a1fe0` but check them again.

## Hard rules (every step)

- **Never push to or merge into `main`.** The only PR into `main` is the final cumulative PR, and you never merge it, approve it or enable auto-merge.
- **One feature or fix per PR.** Unrelated bugs go in the PR body, not the diff.
- **Engine purity:** no `Math.random`, `Date`, `console.`, `process.` or `node:*` in `engine/src` (`engine/test/purity.test.ts`). The web imports only the client entry points (`@jason-stars/engine/race`, `/research/client`, `/events/client`, `/design/client`; `backend/test/client-boundary.test.ts`).
- **Reuse, don't rebuild:** `createUniverse`, `listUniverseSizes`/`homeworldCap`, `RandomEventSettings` + `eventPreset` + `EVENT_LABELS`, `RandomEventsPanel`, `RaceWizard`, `race-file.ts` / `race-crypto.ts` / `racePublicSummary`, `defaultRace`, `MapCanvas`, `ShipDesigner`, `ResearchScreen`. Where a step says "already done", only wire it.
- **No new runtime dependency** except `better-sqlite3` in `backend` (GL2); say why in the PR. No router library: a 40-line pathname router with the History API is enough.
- **Unique modern look, no original Stars! art, names or screenshots.** Classic Grey stays the default theme; reuse the race portraits and tech icons already in the repo.
- Every new number (defaults, limits, ranges) lives in config or a named constant: new file `tech-tree/scale42/game.config.json` for game defaults (spec §4.3, §5.6 values), never a magic number.
- **Definition of done for every step:** `npm ci && npm test && npm run typecheck && npm run build`, `npm run test:e2e -w @jason-stars/web` and `npm run validate-tech` green; unit tests plus Playwright for UI work (`web/e2e/launcher-*.spec.ts`); Playwright screenshots at 1440 and 1024 px saved under `/opt/cursor/artifacts/`; PR body: summary, files, how to run, tests with output, screenshots, assumptions, decisions touched, and the last line "Not merged to main: for Jason to review."
- Write every assumption as `ASSUMPTION:` in `docs/game-launcher-plan.md` and the PR body.

## Branch and PR strategy (Jason's standing rule)

1. **Feature branch** `feature/game-launcher`, cut from the current tip of `main` in GL0 (`git switch main && git pull --ff-only && git switch -c feature/game-launcher && git push -u origin feature/game-launcher`). Record the `main` SHA in the plan doc.
2. **Step branches** `cursor/gl-NN-<slug>` (Git cannot hold both `feature/game-launcher` and `feature/game-launcher/...`). Create each from the current tip of the feature branch after the previous step merged.
3. **Each step PR targets `feature/game-launcher`.** Title `[Game launcher NN/12] <title>`. First body line: "Part NN of 12. Base: feature/game-launcher. Builds on: #<previous PR>." Check the base on the PR page.
4. **Sequential.** Step N+1 starts after step N is merged and the feature-branch push CI is green. Working ahead: base the PR on step N's branch, then retarget with `gh pr edit --base feature/game-launcher` and rebase.
5. **Merge rule:** CI green, no conflicts, body complete → **squash merge** with message `[Game launcher NN/12] <title> (#PR)`, delete the step branch, wait for the feature-branch CI.
6. **If `main` moves:** only when no step PR is open, `git rebase origin/main` on the feature branch, run the definition of done, `git push --force-with-lease origin feature/game-launcher` (the only force-push allowed), log it in the plan doc. Never merge `main` into a step branch. Stop and report if conflicts touch files outside `web/src`, `backend/src`, `backend/migrations`, `contracts/src`, `engine/src/create-universe.ts`, `engine/src/homeworlds.ts`, `engine/src/sizes.ts`, `tech-tree/scale42/game.config.json`, `docs/`.
7. **Final PR** from `feature/game-launcher` to `main`, never merged by you.

## Shared data shapes (from spec §4.3, §4.4, §5.6, §12.3.2; add only what a step needs)

```ts
// contracts/src/game/settings.ts (GL3)
type Density = "sparse" | "normal" | "dense" | "packed";              // cluster multiplier 0.6 / 1.0 / 1.35 / 1.7 (game.config.json)
type PlayerPositions = "close" | "moderate" | "farther" | "distant";   // homeworld separation factor 0.8 / 1.0 / 1.15 / 1.3
type GameSettings = {
  schema: "gameSettings"; schemaVersion: 1;
  name: string;                                   // 1..40 chars
  size: SizeName; density: Density; playerPositions: PlayerPositions;
  seed: number;                                   // uint32; "Random" fills it in the browser with crypto.getRandomValues
  maxPlayers: number;                             // 1..homeworldCap(size); = number of seats; exactly one seat is human
  randomEvents: RandomEventSettings;              // reuse; default all Medium (spec §7.1)
  publicPlayerScores: boolean;
  computerAlliances: boolean;                     // "Computer players form alliances": starting breakable alliance among AI seats
                                                   // that are not on a team (see "Teams and alliances")
  slowTech: boolean; startMode: "normal" | "accelerated"; maxMinerals: boolean;
  victory: VictoryConditions;                     // spec §5.6, defaults in game.config.json
  mode: "local";                                  // this version; "drive" | "hosted" later (spec §3.1.1)
  teamsWinTogether: true;                         // decided: teammates always share victory (stored, not a UI toggle)
};

// contracts/src/game/seat.ts (GL3)
type SeatKind = "human" | "ai";
type Seat = {
  num: number;                                    // 1..N, display and file order
  kind: SeatKind;
  ai: { persona: AiPersona } | null;              // spec §12.3.2; null for humans; no difficulty
  raceSnapshot: RaceJson;                         // frozen plaintext copy at creation (docs/race-files.md "The game stores its own copy")
  raceMeta: { name: string; plural: string; portrait: number; sigil: number; handicapPoints: number; prt: string }; // racePublicSummary
  raceSource: { kind: "library"; raceId: string } | { kind: "file"; fileName: string } | { kind: "builtin"; prt: string } | { kind: "new" };
  team: string | null;                            // "A".."H" or null: permanent team, fixed at creation, shared victory
  alliance: string | null;                        // "1".."8" or null: starting diplomatic friendship group, breakable later
  color: string;
};
// contracts/src/game/diplomacy.ts (GL3)
type Relation = "friend" | "neutral" | "enemy";      // spec §4.5 PlayerState.relations
type InitialRelation = {
  from: number; to: number;                          // seat nums; stored for both directions
  relation: Relation;
  source: "team" | "alliance" | "computerAlliances" | "default";
  locked: boolean;                                   // true only when source = "team": can never be changed
};
type InitialDiplomacy = { schema: "initialDiplomacy"; schemaVersion: 1; relations: InitialRelation[] };
// buildInitialDiplomacy(settings, seats) -> InitialDiplomacy (pure; precedence in "Teams and alliances")

// contracts/src/game/game.ts (GL3)
type GameStatus = "setup" | "active" | "finished";
type GameSummary = { id: string; name: string; status: GameStatus; year: number; size: SizeName;
  humans: number; ais: number; createdAt: string; lastOpenedAt: string | null; };
```

## Teams and alliances (decided by Jason, 2026-12-16)

- **Team** = permanent, set at creation, can never be broken. Teammates win together (shared victory). Members of one team always start as `friend`, locked.
- **Alliance** = a starting diplomatic friendship set at creation that can be broken later in play. It is stored as initial diplomacy relations; breaking it is a future turn-engine feature (the `setRelation` op, spec §10.4). This prompt only persists it. Allies do **not** share victory.
- The Players screen has both a **Team** selector (None, Team A..H) and an **Alliance** selector (None, Alliance 1..8).
- One seat belongs to at most one team and at most one alliance group. Teammates are implicitly allied: a seat with a team may also name an alliance group (that allies the whole team with the group's other members), but two members of one team may not name two **different** alliance groups (contradiction, rejected). Two seats with no alliance group that are on different teams are not allied just because of teams.
- **Initial relations** (`buildInitialDiplomacy`), for each ordered pair of seats, first match wins:
  1. same team (both non-null and equal) → `friend`, `source: "team"`, `locked: true`;
  2. same alliance group (both non-null and equal) → `friend`, `source: "alliance"`, `locked: false`;
  3. both AI, `computerAlliances` on, and neither seat is on a team → `friend`, `source: "computerAlliances"`, `locked: false` (a starting alliance that can be broken);
  4. otherwise the spec default (§6 step 6): `enemy` if either seat is human, `neutral` between two AI seats.
- **Reconciling "Computer players form alliances" (`computerAlliances`):** it keeps its spec meaning (AI seats start as friends with each other), limited to AI seats that are **not** on a team, because a team already fixes its members' standing. It creates breakable starting friendships, never teams or shared victory. It never applies to the human seat. An explicit team or alliance is checked before it for that pair, and both give `friend`, so there is no conflict.
- **Contradictions rejected** by `validateSeats` and by the API (400 with field paths): two members of one team in different alliance groups; alliance or team labels outside A..H / 1..8; an initial-diplomacy value sent by the client that differs from `buildInitialDiplomacy` (the server computes it itself and ignores client values, or rejects them if present and different). A team with one member, or an alliance group with one member, is allowed but has no effect (warning only).
- **Victory logic (notes for the future turn engine, spec §5.6):** a victory condition met by a seat is met by its whole team. "Last player standing" becomes "last team standing": a team (or an unteamed player) is eliminated when all its members are dead, and the last surviving team wins. For "exceeds second place by P%", the second place is the best player or team that is not a teammate. Allies count as separate players. No victory check runs in this version; store `teamsWinTogether: true` and document this in `docs/game-launcher.md` (GL12).

---

# Steps (paste one per run; each is one PR into `feature/game-launcher`)

## Step GL0: feature branch, CI check, plan doc  (`cursor/gl-00-setup`)

**Current behaviour.** No feature branch. CI already triggers on `push` to `feature/**` and on every `pull_request`.
**Change.** Create and push `feature/game-launcher` (see strategy). Do not edit `ci.yml`; confirm the trigger in the PR body with the two run URLs (PR check and feature-branch push). Add `docs/game-launcher-plan.md`: step table GL0 to GL12 (PR, status), `main` SHA, rebase log, `ASSUMPTION:` list, and the list of decisions by Jason.
**Acceptance:** the feature branch exists; a PR into it shows the `test` check; the plan doc lists all steps. **Tests:** CI only.

## Step GL1: today's app moves to `/admin`  (`cursor/gl-01-admin-route`)

**Current behaviour.** Everything is at `/` (see table). 12 Playwright specs call `page.goto("/")`.
**Change.**
1. `web/src/router.ts`: `usePath()` (listens to `popstate`), `navigate(path)` (`history.pushState`), `matchRoute(path)` for `/`, `/admin`, `/new/{editor|players|parameters}`, `/game/:id`; unknown paths show a small "Not found" with a link to `/`.
2. `App.tsx`: `/admin` renders today's `GameApp` **unchanged** (same nav, same query flags `?tech-editor=1` and `?tech-tree=1`, now read on `/admin`; keep them working on `/` too by redirecting `/?tech-editor=1` to `/admin?tech-editor=1`). `/` renders a placeholder "Launcher" until GL5. Add an "Admin" header label and a "Back to launcher" link in the admin header.
3. Update every e2e `goto("/")` to `goto("/admin")`; no other test change.
4. **Admin guard (decided):** none, because the server binds 127.0.0.1 only; the launcher shows no link to `/admin` except a small "Admin tools" text link in its footer.
**Acceptance:** `/admin` looks and works exactly as `/` did; all existing e2e pass at `/admin`; `/admin` survives a reload in `npm run dev` and `npm start`; browser Back works between `/` and `/admin`.
**Tests:** web unit test `router.test.ts` (match table, unknown path, query kept); e2e `launcher-routes.spec.ts` (reload on each path, Back button, tech-editor redirect).

## Step GL2: local SQLite database and `GameStore`  (`cursor/gl-02-local-db`)

**Current behaviour.** No database (`backend/src/store.ts` is an in-memory universe).
**Change.**
1. Add `better-sqlite3` (+ `@types/better-sqlite3` dev) to `backend`. `backend/src/db/open.ts`: opens `process.env.JASON_STARS_DB ?? "data/jason-stars.sqlite"` (creates `data/`), `PRAGMA journal_mode=WAL; foreign_keys=ON`; `:memory:` allowed. `.gitignore`: add `data/*.sqlite*`.
2. Migrations `backend/migrations/001_init.sql` applied in order at startup and by `npm run db:migrate` (root script), tracked in `schema_migrations(version, applied_at)`:
   - `games(id TEXT PK, name, status, year INTEGER, settings_json, universe_json, diplomacy_json, rules_version, created_at, updated_at, last_opened_at)`: `diplomacy_json` holds the `InitialDiplomacy` computed at creation
   - `game_seats(game_id FK, num, kind, ai_json, race_snapshot_json, race_meta_json, race_source_json, team, alliance, color, PK(game_id, num))`
   - partial unique index `CREATE UNIQUE INDEX game_one_human ON game_seats(game_id) WHERE kind = 'human'`: at most one human seat per game (the exactly-one rule is checked by the validator before insert)
   - `races(id TEXT PK, name, plural, prt, portrait, sigil, handicap_points, locked INTEGER, envelope_json, created_at, updated_at)`: the race-file envelope **as saved** (a locked file stays encrypted; the server never sees a password)
   - `app_meta(key PK, value)`: `lastOpenedGameId`
3. `backend/src/db/store.ts`: `interface GameStore` (`listGames`, `getGame`, `createGame(tx)`, `deleteGame`, `touchGame`, `lastOpened`, `listRaces`, `getRace`, `putRace`, `deleteRace`) with `SqliteGameStore` and `MemoryGameStore` (tests). One transaction per create. Ids from `crypto.randomUUID()` in the backend.
4. Wire into `createUniverseServer` options (`dbPath?`); tests use `:memory:`.
**Acceptance:** first start creates the file and tables; restart keeps data; a second start does not re-run migrations; `npm test` runs without a file on disk.
**Tests:** `backend/test/db.test.ts`: migrate twice is a no-op, CRUD on both stores, foreign-key cascade on game delete, WAL set, `JASON_STARS_DB` honoured.

## Step GL3: game setup contracts and defaults  (`cursor/gl-03-game-contracts`)

**Current behaviour.** No game types.
**Change.** `contracts/src/game/{settings,seat,diplomacy,game,victory,ai}.ts` with the shapes above, plus `buildInitialDiplomacy(settings, seats)`, `VictoryConditions` exactly as spec §5.6, `AiPersona` exactly as spec §12.3.2; export from `contracts/src/index.ts`. Pure validators `validateGameSettings`, `validateSeats(settings, seats)` returning field-pathed problems. `validateSeats` requires **exactly one** human seat (error `seats.humanCount` for 0 or more than 1) and applies the team/alliance rules in "Teams and alliances". `tech-tree/scale42/game.config.json` with defaults and ranges (density and positions factors; victory defaults 60% planets, tech 35 in 4 fields, score 11,000, 100% over second, production 100k, 100 capital ships, highest score after 100 years, criteria 1, min years 50; ranges from Stars! `game.def` with tech scaled to 42: level 13–42, fields 2–8). Load and validate it in the backend like the other configs.
**Acceptance:** types compile in web and backend; invalid settings give readable problems. **Tests:** `contracts/test/game-settings.test.ts` (every rule, defaults valid), config load test; `contracts/test/seats-diplomacy.test.ts`: 0 humans rejected, 2 humans rejected, 1 human accepted; teammate pairs locked friend; alliance pairs breakable friend; teammates in two different alliance groups rejected; `computerAlliances` on makes unteamed AI pairs friends but not AI seats on a team and not the human; defaults otherwise (human enemy to all, AI–AI neutral).

## Step GL4: games and races API  (`cursor/gl-04-games-api`)

**Change.** `backend/src/games-http.ts`:
- `GET /api/games` → `GameSummary[]` (most recently opened first); `GET /api/games/last` → summary or 204; `GET /api/games/:id` → settings, seats (race snapshots omitted unless `?full=1`), initial diplomacy, universe; `POST /api/games` body `{settings, seats}` → validates (including **exactly one human seat: 400 if 0 or more than 1**, and the team/alliance rules), computes `InitialDiplomacy` with `buildInitialDiplomacy` and stores it in `diplomacy_json`, **calls `createUniverse({size, seed, players: seats.length, events: settings.randomEvents, density, playerPositions})`**, assigns homeworlds to seats in seat order, stores everything in one transaction, status `active`, year 2400 (spec §4.3), returns `{id}`; `POST /api/games/:id/open` (sets `last_opened_at` and `lastOpenedGameId`); `DELETE /api/games/:id` (`?confirm=1`); `GET /api/games/:id/export` (one `jason-stars.game.json` document: schema, version 1, settings, seats, initial diplomacy, universe) and `POST /api/games/import` (validates, including exactly one human seat and the team/alliance rules, new id).
- `GET/PUT/DELETE /api/races[/:id]`: the race library; `PUT` takes a race-file envelope, runs `classifyRaceFile`-equivalent checks on the server (shape only; locked payloads are not decrypted) and stores the public header columns.
- Seats arrive with **plaintext** `raceSnapshot`: the browser decrypts locked races before submit (docs/race-files.md "Later screens"). The server re-validates each race with the engine race validator and recomputes `handicapPoints` with `balance()`; it never trusts the client's number.
**Acceptance:** create, list, open, export, import, delete work; a bad race or settings returns 400 with problems; the universe in the DB equals `createUniverse` for the same inputs. **Tests:** `backend/test/games-api.test.ts` (all routes, transaction rollback on a bad seat, handicap recomputed, export→import round trip, 0 and 2 human seats rejected on create and import, contradictory team/alliance rejected, stored diplomacy equals `buildInitialDiplomacy`).

## Step GL5: launcher at `/`: Continue, Open, New Game  (`cursor/gl-05-launcher`)

**Change.** `web/src/launcher/Launcher.tsx` (+ `launcher.css`): a centred title panel "Jason Stars" with three large buttons:
- **Continue** → `GET /api/games/last` and opens `/game/:id`; disabled with the hint "No saved game yet" when there is none; shows the game name and year under the button.
- **Open...** → a dialog listing games from the DB (name, year, size, humans/AIs, last played) with Open, Delete (confirm) and **Import game file...** (`.game.json`).
- **New Game** → `/new/editor`.
- Footer: "Admin tools" link to `/admin`, version.
Background uses existing repo art only (a race portrait collage or a plain starfield drawn in CSS/canvas); no Stars! art.
**Acceptance:** with an empty DB only New Game is active; after a game exists Continue opens it; Open lists, opens, deletes and imports; keyboard: Enter on the focused button, Escape closes the dialog. **Tests:** e2e `launcher-home.spec.ts` (empty state, Continue after create via API, Open, Delete, Import fixture), screenshots.

## Step GL6: density and player positions in `createUniverse`  (`cursor/gl-06-universe-options`)

**Current behaviour.** Cluster count comes only from `clusterRange(size)`; homeworld spacing only from `homeworldSeparation(edge, count)`. Spec §4.3 names `density` and `playerPositions`; nothing implements them.
**Change.** Optional `density` (scales the cluster range by the `game.config.json` factor) and `playerPositions` (scales the separation) inputs to `createUniverse`; **`normal` / `moderate` are factor 1.0 and must reproduce today's universes exactly** (existing goldens and `universe-request` tests unchanged). Extend `POST /api/universe` and `contracts/schema/universe.schema.json` to accept them optionally. If a dense map with distant positions cannot seat every homeworld, relax the separation the same way the current code does and report it in the universe (no throw).
**Acceptance:** default output byte-identical to `main`; sparse has fewer planets than packed for the same seed; distant spreads homeworlds further than close (min pairwise distance). **Tests:** engine `universe-options.test.ts` (identity with defaults, monotonic counts, separation ordering, all sizes × positions seat every player); existing goldens untouched.

## Step GL7: Game Editor screen (universe and random events, no map)  (`cursor/gl-07-game-editor`)

**Change.** `web/src/launcher/NewGame.tsx` hosts a three-step wizard with a step header (1 Game Editor · 2 Players · 3 Game parameters), Back/Next/Cancel, and the draft kept in `sessionStorage` so a reload does not lose it. Step 1 `GameEditor.tsx`:
- Game name; **Universe size** (Small, Medium, Large, Huge from `GET /api/sizes`, with edge length and max players); **Density** and **Player positions** (GL6); **Number of players** (1..cap, default 4); **Seed** with "Random" (browser `crypto.getRandomValues`, as `App.tsx` does) and a copy button.
- **Options:** Public player scores, Computer players form alliances (help: "AI players not on a team start as friends; they can break it later"), Slower tech advances, Accelerated start, Maximum minerals (beginner). Each with a one-line help.
- **Random events:** extract the rate grid from `RandomEventsPanel.tsx` into `RandomEventsEditor` (presets + one Off/Low/Medium/High row per kind with the existing labels and descriptions); `RandomEventsPanel` becomes a dialog wrapper around it so `/admin` is unchanged.
- **No universe map or preview** on this screen (Jason t88u). Show a text summary instead: "Medium, 1,500 ly, about 340–675 star clusters, up to 16 players".
**Acceptance:** Next is disabled while a field is invalid; values survive Back/Next and a reload; no canvas element on the page; `/admin` random events dialog still works. **Tests:** e2e `launcher-editor.spec.ts`; web unit test for the draft reducer and the summary text.

## Step GL8: race library and race editor hand-off  (`cursor/gl-08-race-library`)

**Current behaviour.** `RaceWizard({onClose})` finishes by downloading the file and writing `localStorage["jason-stars.race"]`; it can open a file or "Load last saved". No library.
**Change.**
1. `RaceWizard` gets optional `initial?` (envelope or race) and `onFinish?(envelope)`; when `onFinish` is set, Finish calls it **and** still offers the download (keep today's behaviour when it is not set).
2. `web/src/race/RaceLibrary.tsx`: list of races in the DB (portrait, sigil, name, PRT, "Handicap N" from `racePublicSummary`, a lock icon for locked files), **Import race file...** (adds to the library; a locked file is stored as is and shows its public header), **New race** (opens the wizard, `onFinish` saves to the library), **Edit** (opens the wizard; a locked race asks for the password first, five tries as today), **Delete**. One-time import of `localStorage["jason-stars.race"]` if present.
**Acceptance:** a race made in the wizard appears in the library after Finish; a locked file shows name, portrait and handicap before unlock and is never sent decrypted to `PUT /api/races`. **Tests:** e2e `launcher-races.spec.ts` (new, import plain, import locked, edit locked with password, delete); existing race e2e specs still pass.

## Step GL9: Players screen  (`cursor/gl-09-players`)

**Change.** Step 2 `Players.tsx`: one row per seat (count from step 1, adjustable here up to the size cap):
- **Race:** a picker with the race library (GL8), **Load race file...**, **New race...** (opens `RaceWizard`; Finish fills the seat and adds the race to the library), and **built-in races** (`defaultRace(prt)` for HE, AR, JoAT, IL, WM). Shows portrait, name, PRT and handicap.
- **Player:** Human or AI, with **exactly one human seat per local game (decided)**. Seat 1 starts as Human and the others as AI. Making another seat Human moves the Human to that seat (the previous human becomes AI), so the rule always holds; the human seat cannot be switched to AI directly. A counter shows "1 human, N AI". Next stays disabled if the draft has 0 or more than 1 human (for example an old draft). For AI, a **persona** select (Balanced, Researcher (Technologist), Expander (Expansionist), Warmonger (Militarist), Industrialist, Random) with the three axis values shown read-only (spec §12.3.2 table); no difficulty setting (Jason t72u: always full strength). Custom axes are out of scope (later).
- **Team:** None or Team A to H. Permanent, set at creation, cannot be broken; teammates win together.
- **Alliance:** None or Alliance 1 to 8. A starting friendship that can be broken later in play. Teammates are implicitly allied. Show a short "Starting relations" preview per seat (friends from team, alliance or computer alliances), built with `buildInitialDiplomacy`.
- Contradictions (two members of one team in different alliance groups) are shown inline on the affected rows and block Next.
- Colour (distinct defaults), drag or up/down to reorder (order = seat number).
- **Locked races:** the password is asked once when the seat is filled; the browser decrypts with `unlockRaceFile` and keeps the plaintext snapshot only in memory until Create.
- Validation (`validateSeats`): every seat has a race; exactly one human; team and alliance labels valid; no team split across different alliance groups; duplicate race names get a suffix "(2)".
**Acceptance:** a 4-seat game with 1 human, 3 AIs with different personas, two teams and an alliance can move to step 3; it is impossible to end up with 0 or 2 human seats through the UI; going Back keeps the seats; a locked race cannot be used without its password. **Tests:** e2e `launcher-players.spec.ts` (library race, file race, new race via wizard, AI persona, moving the human seat, teams, alliances, contradiction blocked, reorder, locked race); unit tests for `validateSeats`.

## Step GL10: Game parameters, review and Create  (`cursor/gl-10-parameters-create`)

**Change.** Step 3 `GameParameters.tsx`:
- **Victory conditions** (spec §5.6, Stars!-style checkboxes with number fields and the GL3 ranges): owns % of planets; tech level L in F fields; exceeds score; exceeds second place by %; production capacity; capital ships; highest score after Y years; **criteria required** (1..number checked) and **minimum years before a winner**. Last player standing is always on and shown as fixed text. If teams exist: fixed text "Team-mates win together" (decided, always on; not a toggle). Allies do not share victory.
- A **Review** panel: universe summary, events summary ("8 of 10 events on, 2 high"), seats table (race, human/AI + persona, team, alliance), teams list, starting alliances list (alliance groups and, if on, the computer-players alliance), victory summary with "Team-mates win together" when teams exist. **Create game** → `POST /api/games` → `POST /api/games/:id/open` → `/game/:id`; the draft is cleared.
**Acceptance:** defaults match `game.config.json`; invalid combinations (criteria required > checked) block Create with a message; a created game appears under Continue and Open. **Tests:** e2e `launcher-create.spec.ts` (full happy path from `/` to `/game/:id`, invalid criteria), backend check that the stored settings equal the review.

## Step GL11: game window (where Continue and Open land)  (`cursor/gl-11-game-window`)

**Current behaviour.** No per-game screen; turn generation and the AI player are not built yet (spec M3 and M7).
**Change.** `web/src/game/GameWindow.tsx` at `/game/:id`: top bar (game name, year 2400, "Turn generation is not available yet"), the game's universe in `MapCanvas` (the map is shown here, not in the editor), a players panel (portrait, race, human/AI + persona, team, alliance, handicap from `raceMeta`), and a read-only starting-relations table from the stored `InitialDiplomacy`, and links to Research, Ship Designer and Battle in `/admin` until those screens are bound to a game (spec M6/M10). "Back to launcher". The page calls `POST /api/games/:id/open` so Continue picks it next time.
**Acceptance:** reload of `/game/:id` works; an unknown id shows "Game not found" with a link to `/`; the map shows exactly the stored universe. **Tests:** e2e `launcher-game-window.spec.ts`.

## Step GL12: docs, full-flow test, spec notes  (`cursor/gl-12-docs`)

**Change.** `docs/game-launcher.md` (routes, screens, database file and reset with `npm run db:reset`, export/import format, race library and locked races, exactly one human seat per local game, teams vs alliances, how `computerAlliances` combines with them, the initial-diplomacy format, and the victory notes for teams); README "Run" section: `/` launcher, `/admin` tools, database location; architecture doc addendum: SQLite adopted for local play, ADR-004 still proposed for hosted play; plan doc final table. One e2e `launcher-full.spec.ts`: empty DB → New Game → editor → players (one human with a new race through the wizard, one locked file, two AIs on a team, two seats in a starting alliance) → parameters → Create → game window → back to `/` → Continue reopens it. Screenshots of every screen at 1440 and 1024 px.
**Acceptance:** the full flow passes on a clean checkout with `npm run dev` and with `npm start`. 

## Final cumulative PR  (no new code)

Rebase check, then one PR `feature/game-launcher` → `main`, title "Game launcher, local database and New Game flow (cumulative, 13 steps)", with the step table, screenshots, decisions by Jason, assumptions and the line **"Not merged: for Jason to review."** Do not merge, approve or enable auto-merge.

---

# Decided by Jason (2026-12-16; all 8 questions from v0.1)

1. **Database:** SQLite file on the local Node server via `better-sqlite3`, behind `GameStore`.
2. **Continue and Open:** Continue = the most recently opened game. Open = the saved games in the database plus "Import game file".
3. **Humans in a local game:** exactly **one** human seat; all other seats are AI. Enforced in the Players screen, `validateSeats`, the API (create and import reject 0 or more than 1 human) and tests. There is no hot-seat or multi-human support in this version.
4. **Teams vs alliances:** they are distinct. A **team** is permanent, set at creation, cannot be broken, and teammates win together. An **alliance** is a starting diplomatic friendship set at creation that can be broken later in play, stored as initial diplomacy relations (breaking it comes with the turn engine). "Computer players form alliances" adds breakable starting friendships among AI seats that are not on a team. See "Teams and alliances".
5. **Setup flow:** the full three-screen flow only, no quick game.
6. **Victory conditions:** all seven Stars!-style conditions, 1 criterion required, minimum 50 years.
7. **/admin access:** open, localhost only, linked from the launcher footer.
8. **Race files:** a race library in the database with import/export of race files; locked races stay encrypted in the library and are decrypted only in the browser.

# Assumptions (write each as `ASSUMPTION:`)

1. A team or alliance group with one member is allowed and has no effect (warning only).
2. `computerAlliances` skips AI seats that are on a team.
3. For "exceeds second place by P%", teammates are not counted as the second place.
