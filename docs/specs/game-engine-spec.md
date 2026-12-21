# Jason-Stars! Online Game Engine: implementation spec

Status: draft v1.2 for Grok Build (Cursor coding agent). v1.1 (2026-12-07) adds Jason's t72u decisions (turns run when all are in; random events and Mystery Trader in scope; AI always full strength and fair, with targetable personas) and the **play-by-file over Google Drive** mode (§19) as the first multiplayer mode. v1.2 (2026-12-07, t75u) approves the Cloud Function runner with a least-privilege setup (§19.14), says a missing human **pauses** the game (no AI takeover, no auto-filled orders), and confirms Mystery Trader parts still need their tech levels. **v1.4 (2026-12-13, Jason t85u):** design slots in a game start at 12 ship / 4 starbase and grow with Construction research: level 10 adds +2 ship and +2 starbase designs, and every 4 Construction levels after that (+2/+2 each) (§4.8). **v1.4 patch 1 (2026-12-13, Jason t86u), decided:** the unlocks keep going past Construction 26 to the max level 42 (+2/+2 at 10, 14, … 42, so 30 ship / 22 starbase at 42); the engine-count advice keeps its target of 2 squares per round (8 mq) and warns below 1 square per round (4 mq); a fitted battle engine (maneuver engine) enhances battle movement by the battle engine's own rule (§4.8). **Game launcher decisions (2026-12-16, Jason, answers on `game-launcher-grok-build-prompt.md` v0.1), decided:** (1) a local game has exactly **one human seat**, all other seats are AI (§4.4); (2) **team** and **alliance** are distinct: a team is permanent, set at creation, cannot be broken, and teammates win together; an alliance is a starting diplomatic friendship set at creation that can be broken later in play, stored as initial diplomacy relations (§4.3, §4.4, §5.6, §6). Companion: `game-launcher-grok-build-prompt.md` v1.0. Owner: Jason Pirie. Repo: `Adament-Loki/Jason-Stars-`.
Written 2026-12-06 from Jason's request t71u: *"create a Game engine that can be hosted online that supports all Aspects… create and save their race… create a new game and a random universe is created… play the game and generate turns… access the research, own planets… include an AI player… leverage [stars-ai] but now we have a full API so the AI will not be limited by unknown actions."*
Committed location (intended): `docs/specs/game-engine-spec.md`. Companion prompt: `docs/specs/grok-build-prompt.md`.

Markers:
- **[REPO]** already on `main` (commit `9c8b362`, "Battle engine, viewer, plans, and lab (#18)"). Reuse it, do not rewrite it.
- **[SPEC-SD]** defined in `docs/specs/ship-designer-spec.md` (Phase 1 is PR #19, open). **[SPEC-B]** defined in `docs/specs/battle-screen-spec.md` v1.2 (engine merged in #18). Reference, do not duplicate.
- **[S!]** Stars! behaviour (Players Guide 1998). **[CS]** craig-stars (`sirgwain/craig-stars`, MIT). Port formulas with an attribution comment, as the battle engine did.
- **[NEW]** invented for this game. Every [NEW] number lives in config (`tech-tree/scale42/game.config.json`), never hard-coded.
- **[AI]** taken from `Adament-Loki/stars-ai` v8.8 (Python).
- **ASSUMPTION** a default chosen so work is not blocked. Listed again in §17.

---

## 0. How to work (hard rules, every PR)

1. **Never push to or merge into `main`.** One milestone (§16) = one branch `cursor/engine-m<N>-<short>` = one PR, left open for Jason. If it depends on an unmerged PR, branch from that PR's branch and write "Stacked on #NN" at the top of the PR body.
2. One change per PR. Unrelated fixes go in a separate PR or in the PR body as a note.
3. **Reuse the repo.** npm workspaces (`contracts`, `engine`, `backend`, `web`, and new `ai`), TypeScript, Node 22, React 19 + Vite 7, `node:test` via `tsx --test`, Ajv for schemas. The race wizard (`engine/src/race`), universe generator (`engine/src/create-universe.ts`), research engine (`engine/src/research`), scale42 library (`tech-tree/scale42/`, 250 components + 41 hulls), battle engine (`engine/src/battle`) and the ship-designer engine (when merged) are the rules. Wrap them, do not fork them.
4. **The engine stays pure.** No `Math.random`, `Date`, `console`, `process`, or `node:*` in `engine/`. `engine/test/purity.test.ts` must keep passing. The web never imports server-only engine modules (`backend/test/client-boundary.test.ts`).
5. **No Stars! copyrighted art, text, or binary data** in the repo. Use the scale42 images already committed (`tech-tree/scale42/images/`). craig-stars code is MIT and may be ported with attribution. The Stars! manual can be cited, not copied.
6. CI must pass: `npm ci && npm test && npm run typecheck && npm run build`. Add `python3 tech-tree/scale42/validate_scale42.py` when a PR touches tech data.
7. Put each assumption in `docs/game-engine-plan.md` as an `ASSUMPTION:` line and in the PR body. The PR body also lists tests run and screenshots for UI work. End it with "Not merged: for Jason to review."

---

## 1. Goals, non-goals, and what this replaces

### Goals
1. A hosted, multiplayer, turn-based 4X game with Stars! depth on Jason's rules: 8 research fields at levels 0–42, 5 PRTs (HE, AR, JoAT, IL, WM) with his custom packages, Jason's LRT list, scale42 parts and hulls, the ship designer, and the 20×20 battle engine.
2. Accounts. Players create and save races (the existing wizard and points formula), make or join games, and get a seeded random universe from game settings.
3. An **authoritative, deterministic, server-side turn engine**. The same state, orders, and rules always produce byte-identical output.
4. **One versioned set of game documents and order kinds** that is the *only* way to act on a game, exposed as the REST/JSON API (`/api/v1`) on the hosted server and as files in Drive mode (§19). The web client, AI seats, and any outside bot all use it. Every UI action maps to a documented order kind. No hidden actions exist.
5. **AI seats** that port the stars-ai strategy through those documents, always at full strength with a per-turn time budget, fair play (no bonuses, no hidden information), and **targetable personas** along research, expansion and aggression that the host picks per AI seat (§12.3).
6. An admin tool, golden turn fixtures, AI-vs-AI soak games, and a deploy you can run.
7. **Play-by-file over Google Drive** (§19): the first multiplayer mode. The same TypeScript engine runs in a static web page, players and host sign in with Google, and turn and orders files live in Drive folders. A later hosted server with accounts reuses the same engine, schemas and screens.

### Non-goals (v1)
- Reading or writing Stars! native files (`.m`, `.x`, `.hst`). The stars-ai native layer is not ported.
- Real-time play, chat rooms, matchmaking/ranking, payments, mobile apps, spectators. Each could come later.
- Running the turn engine in the browser **for hosted games** (the hosted server stays authoritative). The Drive play-by-file mode (§19) does run the same pure engine in the browser or in a serverless runner, because it has no game server.

### Relationship to `docs/game-platform-architecture.md` [REPO]
That doc's decided items still hold and are adopted here: TypeScript in one backend process, plan-then-resolve turns, **committed server state is the system of record**, idempotent submits, one `stateVersion` bump per resolution, filtered per-seat views. Its *non-goals* ("not Stars! rules", "do not port stars-ai") came before t71u and are **superseded for this product** by Jason's request. Its open ADRs are answered by proposal in §3.6. Jason confirms them in §18 Q1–Q2.

---

## 2. Current state of the repo (survey, 2026-12-06)

| Area | On `main` | Missing for a full game |
|---|---|---|
| Universe | `createUniverse({size, seed})`. Square wrap-around maps of 1000/1500/2000/2500 ly. 150–300 clusters per 1000² ly (scaled by area), 1–6 planets per cluster. Each planet has name, base rad/grav/temp (−200..200), and I/B/G concentration + surface kt. Homeworlds = the size's player cap (10/16/24/30), spread out. mulberry32 RNG. Seed-stability and cluster-rule tests in `engine/test/universe.test.ts`. Measured planet counts (seeds 1–3): small 799–924, medium 1,869–2,123, large 3,404–3,629, huge 5,337–5,698. Wormholes, fleets, mystery traders, and minefields are empty arrays. | Player count, density, player positions, wormhole pairs, homeworld fit to race, starting colonies, game objects. |
| Race | `engine/src/race`: `Race`/`RaceJson`, PRT/LRT tables (HE, AR, JoAT, IL, WM, 17 LRTs), hab, points formula, `validate`, handicap. Wizard UI saves to `localStorage` and downloads `<name>.race.json`. | Server-side race library per account. `rates`/`tech` are 6-field (`Tech6`), and the research engine fills miniaturization/planetary as normal cost, level 0. |
| Research | `engine/src/research`: 8 fields, cost table to 42, budget %, multi-field allocation, GR lock 50/10×7 = 120%, `applyResearchTurn`, tree/catalog/part detail, tech editor (flagged). Backend `research-empire.ts` holds **one in-memory demo empire**. `/api/research/*` incl. `/api/research/tree`. | Per-player research inside a game, resources fed from production. |
| Tech library | `tech-tree/scale42`: 250 components, 41 hulls, slot types, `prt-gates.json`, `research.config.json`, `battle.config.json`, images (64/128 px, AI-rendered originals). | `game.config.json` (economy constants), `design.config.json` (PR #19). |
| Battle | `engine/src/battle`: `runBattle`, `wouldFight`, `simulateMany`, plans and templates, 20×20, 22 rounds, starbase plans, exploits off. Viewer, plan editor, Battle Lab. `/api/battle*`. | Battle P8: run battles inside the turn. |
| Ship designer | Spec done. PR #19 (hull layouts + design config) open. Engine (`computeDesignSpec`), API, and UI not merged. `engine/src/battle/design-stats.ts` builds minimal stats. | Designs owned by players in a game. |
| Backend | Plain `node:http` server (`backend/src/server.ts`), hand-written routing, 16 KB body cap, static web serving, in-memory stores. No DB, no auth. | Everything in §3–§13. |
| Web | One page with tabs: Universe map (canvas), Research, Battle, Battle lab. Race wizard modal. | Lobby, game shell, every player screen in §11. |
| Tests/CI | `node:test` across workspaces, purity + client-boundary tests, schema tests, battle goldens. GitHub Actions on PR. | Turn goldens, API contract tests, fog-leak tests, soak. |

**stars-ai (Python, v8.8, ~30k lines)**. It reads `.m`/`.xy` into `GameState` (`core/models.py`). `StarsAI.run_turn` (`ai/engine.py`) does: reconcile memory → persona + strategic phase → `plan_research` → `DEFAULT_PLANNERS` (scout preflight, diplomacy, military, tactical fleet mgmt, economy, exploration, research emission, design development, lookahead) → post-policies (recon deconfliction, warp optimisation, fuel safety, "every fleet has a job") → `OrderSet` of semantic `Order(kind, payload, reason, priority)`. `native/x_writer.py` then serialises only kinds that `native_capabilities.py` marks VALIDATED/PARTIAL/EXPERIMENTAL, against a template `.x`, for a Windows `stars.exe` host. A JSON path exists too (`adapters/json_adapter.py`, `host.py run_manifest`). That is the seam we replace with the HTTP API (§12).

---

## 3. Architecture

### 3.1 Shape

```text
Browser (React)  ─┐                                   ┌─ AI worker process(es)  (@jason-stars/ai)
Outside bots     ─┼── HTTPS /api/v1  (JSON, cookies   │    same API, seat-scoped bot tokens
                  │    or bearer tokens) + SSE        │
                  ▼                                   │
        backend (Node 22, one image) ◄────────────────┘
          transport → identity → lobby / match / scheduler / admin
                  │ calls pure functions
                  ▼
        engine (pure TS library): createGame, validateOrders, generateTurn, projectView, estimates
          reuses: universe, race, research, design (SD), battle
                  │
        persistence (Store interface) ── PostgreSQL 16 (prod)  |  in-memory (tests, dev)
```

- **One backend image, three roles** chosen by command: `web` (HTTP + static client), `scheduler` (all-in checks, optional host-timeout notices, and generation jobs), `ai-worker` (AI seats). In dev, `npm run dev` runs all three in one process. In prod, `web` and `scheduler` can share a process. `ai-worker` scales on its own.
- **Turn generation is a job**, not a request. A submit that completes the set enqueues `generate(gameId, fromStateVersion)`. A scheduler worker takes a Postgres advisory lock per game, loads the snapshot + all orders, calls `generateTurn`, and commits once (§5.4).

### 3.1.1 Three ways to play, one engine
| Mode | Where the engine runs | Where state lives | Multiplayer | Milestone |
|---|---|---|---|---|
| Local (solo / hotseat) | Browser (Web Worker) | Browser storage | No | M6 |
| **Play-by-file over Google Drive** (first multiplayer mode) | Browser for viewing and drafts; Cloud Function runner (approved) or the host's tab as a fallback for generation | Google Drive folders (§19) | Yes, Google sign-in | M8 |
| Hosted server | Backend | PostgreSQL | Yes, accounts | M9 onward |

All three use the same contracts documents (`GameState`, `PlayerView`, `TurnOrders`), the same order kinds, the same all-in rule (§5.3), and the same AI (§12) through a `GameSession` / `GameTransport` layer (§19.2).

### 3.2 Determinism contract (engine)
1. All randomness comes from `createRng` (`engine/src/rng.ts`, mulberry32), seeded per stream with `hash32(canonical string)` from `engine/src/battle/seed.ts` (FNV-1a). Stream key = `${gameSeed}:${year}:${stepId}:${entityId}`. A change in one step never shifts another step's draws.
2. Canonical iteration order everywhere: players by `num`, planets by numeric id, fleets by `(owner, id)`, orders by `(playerNum, opIndex)`. Never iterate a `Map`/object in insertion order when the order changes results. Sort first.
3. Arithmetic: integers for minerals, colonists (stored as whole colonists), resources, fuel (mg), mines. Use only `+ − × ÷`, `Math.floor/round/trunc/sqrt/min/max/abs` in the turn engine. **No `Math.pow` with non-integer exponents, `exp`, `log`, or trig** in turn steps, because they are not guaranteed bit-identical across JS engines. Precompute tables in config or use integer approximations. (Universe generation runs once and its output is stored, so its existing trig is fine.) Round with the helpers in `engine/src/race/int.ts`.
4. `generateTurn` is a pure function: `(state, ordersByPlayer, rules) → {state', events, reports, battleRecords, stats}`. It never mutates its input (structuredClone first, or use immutable updates).
5. `engineVersion` and `rulesVersion` are stamped into every snapshot. A golden test fails if either changes without a fixture refresh.

### 3.3 Rules bundle and version pinning
`rulesVersion` = SHA-256 over the canonical JSON of the scale42 library + `research.config.json` + `battle.config.json` + `design.config.json` + `game.config.json`. At game creation the backend stores the whole bundle in `rules_bundles(hash, body)` and pins the game to that hash. **Tech-editor edits never change a running game.** The admin tool can migrate a game to a newer bundle explicitly (§13).

### 3.4 Persistence (ADR-004: PostgreSQL, proposed)
- `Store` interface in `backend/src/store/` with `MemoryStore` (tests, `npm run dev` without a DB) and `PgStore` (driver: `pg`, the only new runtime dependency for this layer). SQL migrations in `backend/migrations/NNN_name.sql`, run by `npm run migrate`. No ORM.
- Snapshots are `jsonb`. Per-year history snapshots are gzip `bytea` (Node `zlib`). Tables are in §4.12.
- Concurrency follows the architecture doc's transaction (row lock on `games`, unique receipts, unique `(game_id, from_state_version)` resolution row).

### 3.5 Auth and accounts
- Email + password. Hash with Node `crypto.scrypt` (N=2^15, r=8, p=1, 16-byte salt, no new dependency). Sessions are random 32-byte opaque tokens stored as SHA-256 (as in the architecture doc). Web uses an `HttpOnly; Secure; SameSite=Lax` cookie plus a CSRF header (`X-Requested-With: jason-stars`) on mutating requests.
- **API tokens** for bots: `POST /api/v1/me/tokens` creates a bearer token scoped to `{accountId, gameId?, seat?, scopes[]}`. AI seats get server-minted seat tokens (scope `play:<gameId>:<seat>`).
- Roles: `player`, `admin`. The first registered account, or `ADMIN_EMAILS` env, is admin.
- Rate limits (in-memory token bucket per IP and per account): auth 10/min, writes 120/min, reads 600/min. [NEW]
- Password reset by email is deferred. Admin can reset a password in v1 (ASSUMPTION).

### 3.6 Realtime (ADR-003: SSE, proposed)
Server-Sent Events at `GET /api/v1/games/{id}/stream`: `turnGenerated`, `playerSubmitted`, `lobbyChanged`, `timeoutChanged`, `seatOverdue`, `gameMessage`. One-way push is all a turn-based game needs, it works through proxies, and it needs no dependency. Clients reconnect with `Last-Event-ID` and fall back to polling `GET /status`. This replaces the WebSocket proposal in ADR-003 (Jason confirms, §18 Q2).

### 3.7 Hosting and deploy
- `Dockerfile` (multi-stage, `node:22-alpine`): `npm ci`, build web, run `tsx` or a compiled backend. `docker-compose.yml` for local: `app` + `postgres:16` + `ai-worker`.
- Default target: **Fly.io** (one `app` machine plus an `ai-worker` process group, Fly Postgres or Neon). Render/Railway work with the same image. ASSUMPTION, §18 Q3.
- Config by env: `DATABASE_URL`, `SESSION_SECRET`, `PUBLIC_URL`, `ADMIN_EMAILS`, `AI_WORKER_CONCURRENCY`, `FEATURE_*` flags (same three-layer pattern as `FEATURE_TECH_EDITOR`).
- `GET /healthz` (process) and `GET /readyz` (DB + rules bundle loaded). Structured JSON logs to stdout. Nightly `pg_dump` to object storage (documented, provider-specific).
- Body limit rises from 16 KB to 1 MB for `/api/v1/games/*/orders` only.

---

## 4. Data model

TypeScript types live in `contracts/src/game/*.ts`. JSON Schemas live in `contracts/schema/game/*.schema.json`. Every document has `schema` and `schemaVersion`, and ids are strings. Field names are camelCase.

### 4.1 Account and saved race
```ts
type Account = { id: string; email: string; displayName: string; roles: ("player"|"admin")[]; createdAt: string };
type SavedRace = {
  id: string; ownerId: string; name: string;
  race: RaceJsonV2;            // §4.2
  points: number;              // server-computed with engine/race points; must be >= 0 to use in a game
  messages: string[];          // engine/race validate() output
  version: number; createdAt: string; updatedAt: string;
};
```

### 4.2 RaceJson v2
The repo's `RaceJson` (v1) plus 8-field research data. `raceFromJson` accepts v1 and upgrades it.
- `rates8: Record<Field, 0|1|2>` (cheap/normal/expensive). v1 upgrade: the 6 known fields come from `rates`, and miniaturization/planetary = normal.
- `tech8: Record<Field, number>` starting levels. v1 upgrade: from `tech`, and miniaturization/planetary = **1** (Jason 2026-12-01: every PRT starting field is at least 1; the current `profile.ts` clamps to 0, so fix that in the same PR).
- `researchProfileFromRace` reads `rates8`/`tech8` when present. The wizard gets two more rows (M6).

### 4.3 Game and settings
```ts
type GameStatus = "lobby" | "starting" | "active" | "paused" | "finished" | "archived";
type Game = {
  id: string; name: string; hostId: string; status: GameStatus;
  settings: GameSettings; seed: number /* uint32 from CSPRNG at start */;
  rulesVersion: string; engineVersion: string;
  year: number /* 2400 at start */; stateVersion: number; turnDeadline: string | null; // when the host is told a seat is overdue; only set when the optional timeout is on (§5.3)
  createdAt: string; startedAt: string | null; finishedAt: string | null; winners: number[];
};
type GameSettings = {
  size: "small"|"medium"|"large"|"huge";
  density: "sparse"|"normal"|"dense"|"packed";       // cluster-count multiplier 0.6/1.0/1.35/1.7 [NEW]
  playerPositions: "close"|"moderate"|"farther"|"distant"; // homeworld min separation factor [NEW]
  maxPlayers: number;                                  // 2..homeworldCap(size)
  randomEvents: RandomEventSettings;                   // v1.3: one rate Off/Low/Medium/High per event kind, incl. wormholes and Mystery Trader; default all Medium; §7.1
  publicPlayerScores: boolean;
  computerAlliances: boolean;                          // AIs may ally each other
  // **Decided 2026-12-16 (game launcher):** teams and alliances are distinct (see below).
  startMode: "normal" | "accelerated";                 // accelerated = more starting pop/minerals/tech [NEW]
  slowTech: boolean;                                   // doubles research cost (research.config)
  turnSchedule: TurnSchedule;                          // §5.3: all-in, pause for missing humans, optional host-notice timeout off by default
  mode: "local" | "drive" | "hosted";                  // §3.1.1
  victory: VictoryConditions;                          // §5.6
  privacy: "public" | "inviteOnly"; password?: string; // hashed server-side
  allowLateJoin: boolean;                              // fill empty seats with humans after start (replaces AI)
};
```

**Teams and alliances (decided 2026-12-16, Jason, game launcher).** A **team** (per seat, §4.4) is permanent, set at creation and can never be broken; teammates are locked `friend` and win together (§5.6). An **alliance** is a starting diplomatic friendship group set at creation that can be broken later in play; it is stored as initial diplomacy relations (`InitialDiplomacy` in the launcher prompt) and grants no shared victory. Teammates are implicitly allied; members of one team in two different alliance groups is a contradiction and is rejected. `computerAlliances` ("Computer players form alliances") adds breakable starting friendships among AI seats that are not on a team; it never applies to a human seat and never creates teams.

### 4.4 Seat (player in a game)
```ts
type Seat = {
  gameId: string; num: number /* 1..N, display order */; kind: "human" | "ai" | "open";
  accountId: string | null; ai: SeatAi | null;   // SeatAi = { persona: AiPersona }, §12.3.2; no difficulty
  googleEmail?: string;          // Drive mode: the Google account the player's folder is shared with
  raceSnapshot: RaceJsonV2;   // frozen copy at join; editing the saved race later does not change it
  color: string; status: "active" | "dead" | "resigned" | "kicked"; submittedForYear: number | null;
  team?: string | null;        // decided 2026-12-16: "A".."H" or null; permanent team, shared victory
  alliance?: string | null;    // decided 2026-12-16: "1".."8" or null; starting alliance group (breakable)
};
```

**One human seat in local games (decided 2026-12-16, Jason, game launcher).** A game with `mode: "local"` has exactly **one** human seat; every other seat is AI. The launcher rejects 0 or more than 1 human seat. Drive and hosted games keep the lobby rules in §5.2.

### 4.5 GameState (the committed snapshot)
```ts
type GameState = {
  schema: "gameState"; schemaVersion: 1; engineVersion: string; rulesVersion: string;
  gameSeed: number; year: number; stateVersion: number;
  size: Size; settingsHash: string;
  players: PlayerState[];  planets: PlanetState[];  fleets: FleetState[];
  designs: ShipDesign[];   // [SPEC-SD] §3.2 contract; owner = player num ("empireId" = `p${num}`)
  minefields: Minefield[]; packets: MineralPacket[]; salvage: Salvage[];
  wormholes: WormholePair[]; mysteryTrader: MysteryTraderState | null;
  hazards: Hazard[]; scheduledEvents: ScheduledEvent[];   // v1.3, §7.1; random-events prompt "Data shapes"
  nextId: { fleet: number; design: number; minefield: number; packet: number; salvage: number; battle: number };
};
type PlayerState = {
  num: number; name: string; race: RaceJsonV2; raceSpec: RaceSpec; // derived numbers (hab ranges, growth, factory/mine stats…)
  research: ResearchState;          // [REPO] engine/src/research/turn.ts, unchanged type
  relations: Record<number, "friend" | "neutral" | "enemy">; // default per §18 Q6 (battle Q7)
  battlePlans: BattlePlan[];        // [SPEC-B] §11 schema; "default" always exists
  productionTemplates: ProductionTemplate[]; // named queues the UI can apply
  designSlotBonus: { ship: number; starbase: number };       // v1.4: computed from Construction level via designSlotUnlocks (§4.8) [SPEC-SD]
  mtPartsOwned: string[]; techGainedFromBattle: string[];
  intel: PlayerIntel;               // §4.9, fog-of-war memory
  stats: { score: number; rank: number; resources: number; planets: number; ships: Record<string, number>; techSum: number };
  status: "active" | "dead"; achievedVictory: boolean;
};
```

### 4.6 Planet
Universe fields (id, name, x, y, base env, concentration) come from `createUniverse` and never change, except concentration drops with mining [S!].
```ts
type PlanetState = {
  id: string; name: string; x: number; y: number; homeworld: boolean;
  owner: number | null;
  env: { grav: number; temp: number; rad: number };          // current, after terraforming; same −200..200 scale
  baseEnv: { grav: number; temp: number; rad: number };
  conc: { ironium: number; boranium: number; germanium: number };   // %, 1..100 (min 1 after depletion)
  surface: { ironium: number; boranium: number; germanium: number }; // kt on the ground, owned or not
  population: number; factories: number; mines: number; defenses: number;
  scanner: boolean;                         // planetary scanner built (type = best available, AR: none)
  starbase: { designId: string; damage: number } | null;
  queue: QueueItem[];
  leftoverToResearch: boolean;              // Stars! "contributes only leftover to research"
  packetTarget: { planetId: string; warp: number } | null;
  routeTarget: string | null;               // planet id for built fleets
  terraformedDelta: { grav: number; temp: number; rad: number };
  bombedThisYear: boolean; settledYear: number | null;
};
type QueueItem =
  | { kind: "autoMines" | "autoFactories" | "autoDefenses" | "autoAlchemy" | "autoMaxTerraform" | "autoMinTerraform" | "autoPackets"; quantity: number }
  | { kind: "mines" | "factories" | "defenses" | "alchemy" | "terraform" | "scanner"; quantity: number }
  | { kind: "ship"; designId: string; quantity: number }
  | { kind: "starbase"; designId: string; quantity: 1 }
  | { kind: "packet"; mix: "ironium" | "boranium" | "germanium" | "mixed"; quantity: number }
  & { allocated?: { resources: number; ironium: number; boranium: number; germanium: number } }; // partial progress
```
The queue format, auto-item semantics, and "partially built" carry-over follow Stars!/craig-stars `production.go` [CS].

### 4.7 Fleet and waypoints
```ts
type FleetState = {
  id: string; owner: number; name: string; num: number;  // num = per-owner display number
  x: number; y: number; orbiting: string | null;          // planet id
  tokens: { designId: string; quantity: number; damagedQuantity: number; damagePerShip: number }[];
  cargo: { ironium: number; boranium: number; germanium: number; colonists: number }; // kt; colonists in kt (100 colonists = 1 kt)
  fuel: number;                                           // mg
  waypoints: Waypoint[];                                  // [0] = current position
  battlePlanId: string; repeatOrders: boolean;
  heading: { dx: number; dy: number; warp: number } | null; // for intel
  age: number; idleTurns: number;
};
type Waypoint = {
  target: { kind: "planet"; id: string } | { kind: "fleet"; id: string } | { kind: "space"; x: number; y: number }
        | { kind: "wormhole"; id: string; end: "a" | "b" } | { kind: "mysteryTrader" };
  warp: number | "stargate";           // 1..10 (10 = warp 10 / ram-scoop max); "stargate" uses a gate pair
  task: WaypointTask;
};
type WaypointTask =
  | { kind: "none" } | { kind: "colonize" } | { kind: "remoteMine" } | { kind: "scrap" }
  | { kind: "transport"; ops: Record<"ironium"|"boranium"|"germanium"|"colonists"|"fuel",
        { action: "none"|"loadAll"|"unloadAll"|"loadAmount"|"unloadAmount"|"fillPercent"|"waitPercent"|"loadDunnage"|"setAmountTo"|"setWaypointTo"; amount?: number }> }
  | { kind: "merge"; fleetId: string } | { kind: "layMines"; years: number | "indefinite" }
  | { kind: "patrol"; rangeLy: number | "any"; warp: number } | { kind: "route" }
  | { kind: "transferFleet"; toPlayer: number };
```
Stars! transport actions and their semantics are [S!]/[CS] `cargotransfer.go`, `fleet.go`.

### 4.8 Designs, minefields, packets, salvage, wormholes, Mystery Trader
- **Designs**: the [SPEC-SD] `ShipDesign` contract, owned by a player. Shape (copied from the designer spec §3.2 so M1 can build without it):
  ```ts
  type DesignSlot = { slotIndex: number; partId: string | null; quantity: number };
  type ShipDesign = { id: string; empireId: string /* "p<num>" in a game */; kind: "ship" | "starbase"; name: string; notes: string;
    hullId: string; imageIndex: number; slots: DesignSlot[]; version: number; createdTurn: number; libraryVersion: string;
    ownerKind: "own" | "enemy-intel"; obsolete: boolean };
  ```
  `DesignSpec` comes from `computeDesignSpec` and is cached in state, recomputed when tech changes (Stars! "designs improve with miniaturisation" uses the same function). Caps: 12 ship and 4 starbase slots plus the research bonus [SPEC-SD]. **v1.4 (Jason t85u): research bonus rule.** Base 12 ship / 4 starbase. **Construction level 10 adds +2 ship and +2 starbase design slots; every 4 Construction levels after that (14, 18, 22, 26, and, since the repo max tech level is 42, 30, 34, 38, 42) adds another +2/+2.** So 22 ship / 14 starbase at Construction 26, and **30 / 22 at 42**. **Decided (Jason t86u): the unlocks keep going to 42**; there is no stop at 26. The unlock levels are exactly 10, 14, 18, 22, 26, 30, 34, 38, 42. The rule is a data-driven table `designSlotUnlocks` in `design.config.json` (`field: "construction"`, `steps: [{level, addShip, addStarbase}]`, `continueEvery: 4`), read by a pure `designCaps(levels, config)`; `designSlotBonus` is computed from it, never set by hand. **Implementation note (repo `main` at `d5a1fe0`, after PR #60):** the code stores this as `designCaps.construction` with rows at levels 4, 8, 12, 16, 20, 24, 26 (+2/+2 each) and then `continueShip`/`continueStarbase` = 1 per 4 levels to 42. That gives 26/18 at 26 but happens to reach 30/22 at 42. It does not match the decided rule; `ship-designer-patch-1-grok-build-prompt.md` corrects it.

**Battle movement and battle engines (v1.4 patch 1, Jason t86u).** Battle movement uses the battle engine's kernel (`starsMq`, `engine/src/battle/design-stats.ts`): `mq = clamp(ideal − 2 + movementBonus + (WM ? 2 : 0) − floor(floor(mass / 70) / n), 2, 16)`, 4 mq = 1 square per round. `n` counts every fitted non-scoop travel engine **plus every fitted maneuver (battle) engine**. If a maneuver engine is fitted, `ideal` is that engine's ideal (its `idealSpeed`, or 6 + `battleSpeedBonus`: Vector Thruster 7, Ion 8, Plasma 9, Gravimetric 10); otherwise it is the best travel engine's `idealSpeed`. A travel engine fitted in the battle slot counts in `n` but does not replace the ideal unless it is a maneuver-role part. So a fitted battle engine enhances movement in two ways: it adds to `n` (smaller mass penalty) and it can raise the ideal. Travel engines stay mandatory (E12). The designer and the engine-count advice use this same rule, computed with the battle catalog's speed limits (2..16), not the designer `movement` limits (2..10). The advice target stays 2 squares per round (8 mq) and it warns below 1 square per round (4 mq). The standalone Ship Editor is not a game and allows 100 / 100. Enforced on `createDesign`/`copyDesign` (E9 when full). Cloak is capped at 90% [SPEC-SD].
- `Minefield = { id; owner; kind: "standard"|"heavy"|"speedTrap"; x; y; mines: number; detonating: boolean }`. Radius = √mines [S!].
- `MineralPacket = { id; owner; x; y; destPlanetId; warp; driverWarp; cargo: {i,b,g}; launchedYear }`.
- `Salvage = { id; owner; x; y; cargo: {i,b,g}; createdYear }`.
- `WormholePair = { id; a: {x,y}; b: {x,y}; stability: "rockSolid"|"stable"|"mostlyStable"|"average"|"slightlyVolatile"|"volatile"|"extremelyVolatile"; yearsAtPosition: number }`. **Contract change**: the universe schema's `wormholes` becomes pairs (`universeRequest`/`universe` schemaVersion 2). v1 stays readable.
- `MysteryTraderState` (§7.2), present when the Mystery Trader rate is not Off (§7.1 v1.3):
  ```ts
  type MysteryTraderState = { traders: MysteryTrader[]; nextNum: number };
  type MysteryTrader = {
    id: string; num: number; x: number; y: number;
    destination: { x: number; y: number }; warp: number;          // 7..13
    requestedBoonKt: number;                                      // 5000
    rewardType: "research" | "part" | "ships" | "genesis" | "jumpGate"; // hidden from players
    rewardPartId?: string;                                        // scale42 id when rewardType = part
    playersRewarded: number[]; spawnedYear: number;
  };
  ```

### 4.9 Intel (fog-of-war memory), per player
```ts
type PlayerIntel = {
  planets: Record<string, PlanetIntel>;   // last report per planet ever seen
  fleets: FleetIntel[];                   // this year only
  designs: Record<string, DesignIntel>;   // enemy designs seen (hull always; parts if scanned in battle or by pen scan)
  players: Record<number, { name: string; raceName: string; prt?: string; seenYear: number }>;
  minefields: Record<string, { owner: number; x: number; y: number; radius: number; kind: string; seenYear: number }>;
  wormholes: Record<string, { a?: XY; b?: XY; stability?: string; seenYear: number }>;
  packets: PacketIntel[]; salvage: SalvageIntel[];
};
type PlanetIntel = {
  planetId: string; reportYear: number; owner: number | null; ownerKnown: boolean;
  env?: {grav,temp,rad}; conc?: {i,b,g}; surface?: {i,b,g};   // only from a pen scan, an orbiting scan, or owning it
  population?: number;          // ±20% error for foreign planets [CS PopulationScannerError]
  starbase?: { designName: string; hullId: string }; defensesPct?: number; habForMe?: number; // habForMe computed at projection
};
```

### 4.10 Orders (input, not state)
```ts
type TurnOrders = {
  schema: "turnOrders"; schemaVersion: 1;
  gameId: string; year: number; playerNum: number; expectedStateVersion: number;
  ops: OrderOp[];          // applied in index order at generation step 0 (§7)
  submitted: boolean;      // "turned in"; drafts are stored too
};
```
`OrderOp` kinds are the **complete action set** (§10.4). Anything a human can do in the UI is one of these.

### 4.11 Events, messages, reports
`GameEvent = { seq; year; type; audience: number[] | "all"; payload }`. Types include `planetColonized`, `planetLost`, `battle`, `bombed`, `invaded`, `techLevel`, `partUnlocked`, `fleetBuilt`, `fleetIdle`, `fuelOut`, `mineHit`, `packetHit`, `cometStrike`, `mineralDeposit`, `planetaryChange`, `playerDied`, `victory`, `mtSpawned`, `mtCourseChanged`, `mtAnotherPass`, `mtLeft`, `mtMet`, `mtMetNoReward`, `mtAlreadyRewarded`, `wormholeMoved`, `designLost`, and more. The Messages screen renders them from i18n templates in `web/src/game/messages.ts`. Score history, battle records ([SPEC-B] §7 `BattleRecord`), and per-player view snapshots are stored per year.

### 4.12 Tables (PostgreSQL)
`accounts`, `sessions`, `api_tokens(token_hash, account_id, scopes, game_id, seat, expires_at)`, `races`, `rules_bundles(hash, body jsonb)`, `games` (row above plus `snapshot jsonb`, `initial_snapshot jsonb`), `seats`, `order_drafts(game_id, year, seat, body jsonb, submitted, version)`, `order_submissions(game_id, seat, idempotency_key, …)` (receipts), `resolutions(game_id, from_state_version unique, to_state_version, duration_ms, engine_version)`, `snapshots(game_id, year, state_version, body bytea gzip, hash)` (**one per year, for history, replay, and rollback**), `player_views(game_id, year, seat, body bytea gzip)`, `game_events(game_id, seq, year, audience int[], type, payload)`, `battles(game_id, year, battle_id, audience int[], record bytea gzip)`, `ai_memory(game_id, seat, year, body jsonb)`, `jobs(id, kind, game_id, run_at, locked_by, attempts, last_error)`, `audit_log(admin actions)`.

---

## 5. Game lifecycle

### 5.1 States
`lobby → starting → active ⇄ paused → finished → archived`. Only the host (or an admin) moves a game between states.

### 5.2 Lobby
1. **Create game**: host picks settings (§4.3) in the New Game wizard. The game opens in `lobby` with `maxPlayers` seats marked `open`.
2. **Join**: a player picks one of their saved races with `points >= 0` and `validate()` clean. The server freezes a `raceSnapshot` into the seat. Password/invite checks apply.
3. **AI seats**: the host sets any open seat to AI and picks its **persona** (preset, Random, or Custom, §12.3.2) and a race (one of the built-in AI races in `ai/races/*.race.json`, one per PRT, or any race the host owns).
4. **Start**: needs ≥ 2 seats filled (human or AI). Open seats are dropped, or become AI seats if the host ticks "fill empty seats with AI" (only before the game starts; an AI never takes over a human seat). The backend draws `seed` from `crypto.randomInt`, then calls `createGame` (§6) in a job (`starting`) and commits `stateVersion 0, year 2400`. It notifies over SSE. The first timeout clock starts only if the optional timeout is on.

### 5.3 Turn schedule and generation
**Decision (Jason, t72u): a turn is generated as soon as all players have submitted.** There is no daily deadline by default. **Decision (Jason, t75u): no AI takeover.** If a human has not submitted, the game **pauses** until they do. The host can turn on an optional per-game timeout, **off by default**; it only **notifies the host**. Nobody's orders are ever auto-filled.
```ts
type TurnSchedule = {
  mode: "allIn";                                       // the only mode: generate when every active seat has submitted
  timeout: { enabled: boolean; hours: number };        // optional, default { enabled: false, hours: 24 }; notifies the host only
  minMinutesBetween: number;                           // default 0 (lets AI-only and solo-vs-AI games run fast)
};
```
- **All in**: when every *active* seat's orders have `submitted: true` for the open year, generation starts. AI seats count as players: their runner (hosted `ai-worker`, or the Drive runner) plays them right after the previous turn, so they are normally in before the humans. Dead, resigned and kicked seats are not waited for.
- **Waiting for a human**: the turn never generates while an active human seat has not submitted. The game shows "Waiting for <name>" to everyone. There is no deadline, no AI takeover, and no generation from standing orders or drafts for a missing human.
- **Optional timeout (host notice only)**: if the host turns it on, then after `timeout.hours` the host is told which seats are overdue (in-app banner, SSE `seatOverdue`, Drive `game-status.json`, and the optional Discord webhook if set). The game keeps waiting. The host can nudge the player or pause the game; the host cannot generate the turn without them. `Game.turnDeadline` is `null` unless the timeout is on.
- Host can pause and resume, and set "generate N turns now" only in games with no human seats (AI-only and test games). There is no "generate without missing players".
- After a commit: `year+1`, `stateVersion+1`, drafts for the new year start empty, the host-notice clock (if on) restarts, and clients are notified (SSE `turnGenerated` on the hosted server, new turn file in Drive mode).
- **Missed turns**: never taken over (Jason, t75u). A seat stays human until the player resigns or the host kicks them (§5.5).
- The same rule applies in every mode: hosted server, Drive play-by-file (§19), and later transports. `allSeatsIn(seats, orders)` is a pure helper shared by all of them.

### 5.4 Generation transaction
1. Job takes `pg_advisory_xact_lock(gameId)`. It loads `games` FOR UPDATE and checks `stateVersion == job.fromStateVersion`. Otherwise it is a no-op (already done).
2. Load the rules bundle (cached by hash), snapshot, and each active seat's orders for `year` (all submitted; generation never starts otherwise, §5.3).
3. `generateTurn(...)` in a worker thread (`node:worker_threads`) with a timeout (default 120 s [NEW]). On error: no commit, `jobs.last_error`, alert admin, game stays at N (retry is safe because the function is pure).
4. One DB transaction: insert `resolutions`, write `snapshot`, append `snapshots` (gzip), `player_views` for each seat (projection is done once here, so reads are cheap), events, battles, and score rows. Update `games.year/stateVersion/turnDeadline` (only if the optional host-notice timeout is on). Commit.
5. After commit: SSE push, AI jobs enqueued for every AI seat (§12.4).

### 5.5 Dropping out
- **Resign**: seat becomes `resigned` and stops counting as active, so the game no longer waits for it. Its empire stays in the game, idle, with standing orders only (queues and waypoints already set keep running, as in Stars!). It is never handed to an AI.
- **Kick** (host): the same, with an audit log entry.
- **Death**: a player with no planets and no colonists in fleets at the end of a turn is `dead` [S!].

### 5.6 Victory
```ts
type VictoryConditions = {
  enabled: { ownPlanetsPct?: number /*60*/; attainTech?: { level: number /*35*/; fields: number /*4*/ };
             exceedScore?: number /*11000*/; exceedSecondPlacePct?: number /*100*/;
             productionCapacityK?: number /*100*/; capitalShips?: number /*100*/; highestScoreAfterYears?: number /*100*/ };
  criteriaRequired: number /*1*/; minYears: number /*50*/;
  lastPlayerStanding: true;   // always on
};
```
The defaults follow Stars!/craig-stars, except tech: Stars! level 22 of 26 is scaled to **35 of 42** (≈ 22×42/26) [NEW]. Checked at the last step of each turn [CS `checkVictory`]. A winner is announced and the game goes to `finished`, but the host may "keep playing" (Stars! behaviour).

**Teams and victory (decided 2026-12-16, Jason, game launcher).** Teammates always win together: a victory condition met by one teammate is met by the whole team, and "last player standing" becomes "last team standing" (a team or unteamed player is out when all its members are dead). Members of an alliance do **not** share victory.

---

## 6. createGame (universe + empires)

`createGame(settings, seats, seed, rules) → GameState`. Pure. Lives in `engine/src/game/create.ts`.

1. **Universe** via `createUniverse` v2 input `{size, seed, density, playerCount, playerPositions, events}` (v1.3: `events` carries the per-kind rates; the old `wormholePairs` is gone, and the wormhole count comes from the `wormhole` rate). With `density: "normal"` and `playerCount = homeworldCap`, the output must equal v1 for the same seed. Add a test that pins this, and keep `engine/test/universe.test.ts` passing unchanged. Changes:
   - cluster count range × density factor;
   - homeworlds = `playerCount`, min separation scaled by `playerPositions` (reuse `homeworlds.ts` spreading);
   - wormhole pairs placed with a separate rng stream (`<seed>:events:init:wormhole`), ends apart as in the random-events prompt [NEW]. **v1.3:** the count comes from the `wormhole` rate (initial pairs per Mly², Medium = the old "auto = 1 per 250k ly²"); the `wormholePairs` setting is removed. Hazards are placed the same way (§7.1).
2. **Homeworld fit**: each player's homeworld env is set to the centre of that race's hab ranges (an immune axis keeps its rolled value). Concentrations are raised to a floor of 30/30/30 [NEW, S!-like], and surface minerals are set to the starting amounts in `game.config.json → start`. AR homeworlds get the starter starbase that AR lives on [S!].
3. **Starting empire** per `game.config.json → start[startMode]` (seeded from craig-stars defaults [CS rules.go], all values in config): population, factories, mines, defenses, surface minerals, planetary scanner, starter starbase design (on the `space-station` hull, as in Stars!; AR uses its PRT starting station per the package), and starting fleets from `tech-tree/scale42/starter-designs/` ([SPEC-SD] §12): scouts, a colony ship (HE: the mini colony ship with Settler's Delight, Warp 6, no fuel use), and a freighter as the PRT allows.
   - **Second planet** (JoAT and WM packages): a free colony on the best planet within 100 ly that is ≥ 50% habitable for that race, with config pop/infrastructure. JoAT: both planets get stargates. WM: both get a Warp 5 mass driver (per the PRT package text in `engine/src/race/data.ts`).
4. **Research**: `initialResearchState({config, startingTech: tech8, budgetPct: config default (15%), allocation: race default or even split, grPrimary})`. For GR races the allocation is locked by `research.config.json` (50/10×7 = 120%, normalised to 100% unless `grNormalizeTo100` is false) [REPO].
5. **Designs**: the starter designs that are legal for the race (engines respect PRT gates, `minHullSizeRank`/`maxHullSizeRank`, Fuel Mizer IFE-only) [REPO data].
6. **Relations**: default all `enemy` for humans. Between AI seats it is `neutral`, or `friend` if `computerAlliances` is on (battle spec Q7, §18). **Decided 2026-12-16 (game launcher):** apply teams and alliances first: same team → locked `friend`; same alliance group → breakable `friend`; `computerAlliances` → breakable `friend` between AI seats not on a team; otherwise the defaults above. Store the result as the initial diplomacy relations.
7. **Intel**: each player knows its own planets fully and every planet's position and name (Stars! shows all planets as unexplored dots). Initial scan (§7 step 33) fills nearby reports.
8. Starter battle plans: the 7 built-in templates [REPO `engine/src/battle/plan-templates/*.json`].

---

## 7. Turn order of events

`generateTurn` runs these steps in this exact order. The base order is Stars! as implemented by craig-stars `turnGenerator.generateTurn` [CS turn.go]. Our changes are marked. Each step is one module in `engine/src/game/steps/`. Each step gets its own RNG stream and has unit tests and at least one golden.

| # | Step (module) | What happens | Reference |
|---|---|---|---|
| 0 | `applyOrders` | Validate and apply every player's `ops` in `(playerNum, opIndex)` order to that player's own objects only: research settings, queues, waypoints, designs (create/update/delete; a temp id maps to a real id), battle plans, relations, fleet split/merge/rename, by-hand cargo transfers at the same location, packet/route targets. An op that is invalid *at generation time* (for example, its fleet was destroyed earlier this step by a design delete) is skipped with a `orderSkipped` event to that player. | §10.4. [S!] by-hand changes are immediate in Stars!; here they happen at step 0 |
| 1 | `computeSpecs` | Recompute `DesignSpec` (current tech), planet specs (max pop, hab, resources), fleet specs (mass, fuel, cloak, scan ranges). | [SPEC-SD] `computeDesignSpec` |
| 2 | `packetInit`, `planetInit` | Reset per-turn flags (`bombedThisYear`). | [CS] |
| 3 | wp0: `fleetScrap` | Scrap-task fleets at waypoint 0: return minerals to the planet (Stars! %, more with UR LRT). Tech-gain hook. | [S!][CS] |
| 4 | wp0: `fleetUnload` | Transport unload at waypoint 0. | [CS] |
| 5 | wp0: `fleetColonize` + `resolveColonistDrops` | Colonize at waypoint 0. Dropping colonists on an enemy world = invasion (§7 step 24 rules). **v1.3: artifact roll on a first-ever colonization (§7.1).** | [CS] |
| 6 | wp0: `fleetLoad`, `fleetMerge`, `fleetRoute` | | [CS] |
| 7 | `packetMove(new=false)` | Packets in flight move, hit, and damage or catch [S!]. | [CS mineralpacket.go] |
| 8 | `mysteryTraderMove` | If the Mystery Trader rate is not Off (default Medium, §7.1 v1.3): move traders, course changes, another pass or leave (§7.2). | [CS] |
| 9 | `fleetMove` | Movement along waypoints at the set warp. Fuel use per engine table; **travel engines only** set warp and fuel (Jason: capital ships have travel + maneuver engines; maneuver engines only matter in battle) [REPO data]. Engine overwarp damage/failure (Cinder Drive unsafe past warp 6) [REPO data]. Minefield hits along the path (chance by warp over the safe speed, damage, speed-trap stop [IL]). **v1.3: asteroid-field hits after the player-minefield hits (§7.1).** Stargate jumps (mass/range limits, overload death chance; JoAT lower death chance; JoAT can gate cargo and resources) [S!]. Wormhole travel. Fleets chasing a fleet target recompute their intercept point. Ram scoops refuel per [S!] (see §18 Q9 on hull-size gating). | [CS fleet.go] |
| 10 | `fleetRadiatingEngineDieoff`, `fleetReproduce` | Radiating-engine colonist loss. **IL: colonists reproduce on ships and in transport** (Jason's IL package). | [CS]; [NEW-IL] |
| 11 | `decaySalvage`, `decayPackets(new=false)` | | [CS] |
| 12 | `detonateMines` | Detonating minefields damage fleets inside. | [CS] |
| 13 | `fleetRemoteMineAR` | AR remote-mines its own worlds before production. | [CS] |
| 14 | `planetMine` | Mining: kt = mines × mout/10 × conc%. Concentration depletes [S!]. | [CS planet.go] |
| 15 | `planetProduction` | Resources = pop/col + factories (×fout, up to pop×fop/10000). The research split happens here: research share = `budgetPct`, plus leftover if `leftoverToResearch` or the queue is empty [S!]. Queue build order, partial builds, auto items, ships and starbases built (fleets spawn at the planet and follow `routeTarget`), packets launched, terraform (IL terraforming 50% cheaper on top of the AT range), alchemy (MA LRT), planetary defenses (IL 40% cheaper; WM only basic), scanner. **AR**: resources from population, no factories/mines/defenses. | [CS production.go] |
| 16 | `playerResearch` | `applyResearchTurn` [REPO] with the step-15 pool. Multi-field allocation, GR 120% lock, BET/slow tech, IL weapons +25% cost. Emits `techLevel` and `partUnlocked` events. New levels improve designs at the next `computeSpecs`. **v1.4:** when Construction reaches an unlock level (10, 14, 18, … 42; decided t86u, no stop at 26), recompute `designSlotBonus` from `designSlotUnlocks` (§4.8); existing designs are never removed. | [REPO engine/src/research/turn.ts] |
| 17 | `planetGrow` | Population growth/death by hab and capacity. **HE: grows at 2× the chosen rate; max population is 3/5 of the planet's**. **IL: +10% pop on 100% planets with a starbase**. JoAT: +20% planetary pop. Exact formulas in `game.config.json` and `RaceSpec`. | [CS planet.go]; [NEW] PRT packages |
| 18 | `wormholeJiggle`, `packetMove(new=true)`, `decayPackets(new=true)` | Packets launched this turn move once. | [CS] |
| 19 | `fleetRefuel` | At own or friendly starbases. | [CS] |
| 20 | Random events in the fixed sub-order of §7.1 v1.3 (expire and spawn hazards, wormhole collapses and spawns, asteroid collision, comet strike, planetary change, mineral discovery), each by its own rate (Off does nothing). Details in §7.1. **IL: 5% per owned planet per year to permanently improve one env variable by 1%** (Jason's IL package) runs here even when random events are off. | [CS]; [NEW-IL] |
| 21 | `fleetBattle` | Battle spec **P8**. After movement, group objects by location (planet or same x,y). `wouldFight` [REPO] with player relations and plans. Build `BattleSetup` (fleets, starbase, designs, plans, relations, seed `hash32(gameSeed:year:locationId)`; **v1.3:** optional `environment` from the ionic nebulae and methane clouds at the location, §7.1) and call `runBattle` [REPO]. Apply survivors, damage, losses, salvage, and `cargoLost`, then store the `BattleRecord`. Battle reports go to participants, and to anyone with a scanner at the location (summary only). Tech gain from battle per §18 (battle Q11). | [SPEC-B] §8, §16 P8 |
| 22 | `fleetBomb` | Bombers over enemy planets: normal, smart, and LBU bombs vs defense coverage. Pop and installation loss. IL "colonists hard to attack" modifier. NCB LRT bans normal bombs. | [CS bomb.go] |
| 23 | `mysteryTraderMeet`, `mysteryTraderSpawn` | If the Mystery Trader rate is not Off (default Medium, §7.1 v1.3): meetings and rewards (research levels, MT parts added to `mtPartsOwned`, ships), spawns (§7.2). | [CS] |
| 24 | wp1: `fleetRemoteMine`, `fleetUnload`, `fleetColonize` (**v1.3:** artifact roll on a first-ever colonization), `resolveColonistDrops` (ground combat), `fleetScrap`, `fleetLoad` | Waypoint-1 tasks for fleets that arrived. Ground combat: attacker vs defender troops with defense/WM attack bonuses and IL defense [S!][CS invasion.go]. | [CS] |
| 25 | `decayMines`, `fleetLayMines` | AM LRT, SD only basic per WM package (WM cannot take AM). IL speed-trap mines. | [CS minefield.go] |
| 26 | `fleetTransferOwner`, `fleetMerge`, `fleetRoute`, `fleetNotifyIdle` | | [CS] |
| 27 | `fleetSweepMines` | Armed ships sweep fields [S!]. | [CS] |
| 28 | `fleetRepair` | Repair rates by location. **IL ships heal faster**. | [CS] |
| 29 | `permaform`, `instaform`, `fleetRemoteTerraform` | IL orbital terraforming components work on allied and enemy planets (Jason's IL package). | [CS]; [NEW-IL] |
| 30 | `computeSpecs`, `updateTokenCounts` | | [CS] |
| 31 | `scan` | Build each player's intel (§8). | [CS scan.go] |
| 32 | `deliverMessages` | Player-to-player mail sent this turn. | [CS] |
| 33 | `calculateScores`, `checkDeath`, `checkVictory` | Stars! score formula [S!][CS]. Tech uses the sum of 8 field levels scaled to 26/42. | [CS] |
| 34 | `finish` | `year+1`, `stateVersion+1`, reset per-turn counters, carry over repeating waypoints. | |

**PRT/LRT rule audit.** `engine/src/game/race-rules.ts` holds one function per PRT/LRT effect, each tested, and the steps call those hooks. That is the only place `race.prt`/`lrts` is read inside steps. The coverage checklist is generated from `engine/src/race/data.ts` package names and LRT list, and CI fails if an item has no hook or no explicit "no effect" entry.

### 7.1 Random universe events (v1.3, Jason t78u and t79u)

**Full detail, data shapes, config table, messages, tests and the PR steps R1 to R14 are in `random-events-grok-build-prompt.md` (v1.1).** That file wins over this section where they differ. This section is the summary. Terraforming, remote mining, alchemy and the IL env roll stay in M13 as before.

**Settings: a rate per event kind.** The v1.2 booleans `settings.randomEvents` and `settings.mysteryTrader` are replaced by `settings.randomEvents: RandomEventSettings`, with one rate **Off / Low / Medium / High** per kind: `asteroidField`, `ionicNebula`, `methaneCloud`, `wormhole`, `asteroidCollision`, `mysteryTrader`, `artifactDiscovery`, `mineralDiscovery`, `cometStrike`, `planetaryChange`. Default **Medium for every kind**. Legacy booleans upgrade (true = all Medium, false = all Off, `mysteryTrader:false` = MT Off). Settings are fixed at game start. Every number is a tunable constant in `tech-tree/scale42/events.config.json` (mirrored by `engine/src/events/config.ts`).

**Determinism.** Each kind has its own RNG stream (`hash32` of `<seed>:events:init:<kind>` at universe creation, `<gameSeed>:<year>:events:<kind>` or `...:<kind>:<entityId>` in step 20, `<gameSeed>:<year>:artifact:<planetId>` for artifacts). Changing one kind's rate never shifts another's draws. Every change is same-seed reproducible.

**Turn order (unchanged §7 order).** Step 5 and 24: artifact roll on the first-ever colonization of a world. Step 9: asteroid-field hits after player-minefield hits. Step 20, in fixed sub-order: 20.1 expire hazards, 20.2 spawn hazards, 20.3 wormhole collapses then spawns, 20.4 asteroid collision (resolve impacts due, then schedule and warn), 20.5 comet strike, 20.6 planetary change, 20.7 mineral discovery, then the IL env roll. Step 21: battles read the hazards at the location. Step 31: cloak is negated in an ionic nebula, and hazards and wormhole mouths are detected. Things created in step 20 of year Y become active in year Y+1.

| Event | Rate effect (Low / Medium / High) | Effect | Who is told |
|---|---|---|---|
| **Asteroid field** (random event, natural) | initial 2 / 4 / 8 per Mly²; small yearly spawns; caps | A natural circular field, permanent, affects **all** players. Acts as a standard minefield: a fleet that crosses it takes hits by the same rule, with **0.8× the per-hit damage** (`damageFactor 0.8`, accepted default). Cannot be swept or owned. | Fleet owner on a hit; detecting player when scanned. |
| **Ionic nebula** (random event, natural) | initial 1 / 2 / 4 per Mly² | Looks like a minefield on the map. In battle inside it every combatant's **shields are halved** (starbases included). **All cloak is negated** for detection inside it. Lasts 30 to 80 years. | Fleet owner on entry; detecting player. |
| **Methane cloud** (random event, natural) | initial 1 / 2 / 4 per Mly² | In battle inside it **torpedoes and capital missiles cannot fire**; beams, sappers and gatlings work. Torpedo-only fleets count as unarmed there. Lasts 10 to 30 years. | Fleet owner on entry; battle participants in the report. |
| **Wormholes** (random event) | initial 2 / 4 / 8 pairs per Mly² (Medium = the old "1 per 250k ly²") | Pairs **open and collapse** during the game (collapse odds by stability). Jump, jiggle and degrade stay as in M12. | Detecting player; players who see a mouth vanish. |
| **Asteroid planetary collision** (random event) | 3% / 6% / 12% per year, from year 2410 | **One-turn warning** to the owner and players scanning the planet. At impact (Jason, t79u): kills **5 to 20%** of colonists (AR none); **factories, mines and planetary defences each lose a random 5 to 10%**, never more; leaves **lots of minerals**: each mineral gains 1,000 to 3,000 kT on the surface and 15 to 30 concentration (clamped at 100). No deflection. | Owner; scanning players see "An asteroid struck {planet}." |
| **Mineral discovery** (owned worlds, random event) | 0.25% / 0.5% / 1% per owned planet per year, from year 2410 | One random mineral: concentration +5 to 15 (clamped at 100) **and** +100 to 500 kT on the surface. Replaces the v1.2 any-planet "mineral deposit". | Owner only. |
| **Artifact discovery** (first-ever colonization) | chance **Off 0, Low 10%, Medium 15%, High 20%** (Jason, t79u) | When a world that has never been colonized is first colonized, a chance of an artifact that gives **max(10% of the points needed for the next level, 500)** research points in one random non-maxed field, banked as progress. Invasions and recolonization do not count. | Colonizer only. |
| **Comet strike** | 2.5% / 5% / 10% per year | As in v1.2 (size table, minerals, env shifts, colonist kills). Kept as a selectable event. | All players. |
| **Planetary change** | 2.5% / 5% / 10% per year | As in v1.2. Kept as a selectable event. | Owner only. |
| IL env-improvement roll | not a setting | As in v1.2, runs even when every event is Off. | Owner. |

- **Ancient artifacts** placed on unowned planets at game creation (craig-stars) are still **not** included. The new artifact discovery above is a different thing.
- **Fog of war.** A player detects a hazard when a scan source of theirs is within `scanRange + radius` of its centre, or a fleet of theirs is inside it or was hit by it. Wormhole mouths are detected within `scanRange`. Detected hazards are remembered; if one is gone and the player's scanner covers the spot it is removed with a message, otherwise it stays as "last seen". `expiresYear` is never sent to players. The host's universe preview may show everything.
- **Map (galaxy map, §9).** The map displays minefields, asteroid fields, ionic nebulae, methane clouds, wormholes and Mystery Traders, with fog of war, a legend with a toggle per layer, hover tooltips and click details, all drawn with original vector art. Stale items are dimmed and hatched. Wrap-around map edges are handled by drawing discs on both sides.
- **Messages** (in `PlayerView.messages`): `hazardDetected`, `hazardGone`, `hazardDamage`, `hazardEntered`, `wormholeDetected`, `wormholeCollapsed`, `asteroidWarning`, `asteroidImpact`, `mineralDiscovery`, `artifactFound`, plus the v1.2 `cometStrike` and `planetaryChange`. Texts and audiences are in the random-events prompt.
- **AI.** Always full strength and fair: it uses only what it has scanned. It routes around known asteroid fields (detour or slow to safe warp), uses known linked wormholes, treats torpedo-only fleets in a methane cloud as unarmed, discounts shields in an ionic nebula, reacts to warnings and impacts, and values artifacts and traders by persona.
- **Decisions recorded (accepted defaults unless marked):** ".8 dmg" = 0.8× standard minefield damage per hit; nebula halves shields for all combatants; methane disables torpedo-kind slots only; rate numbers as in the config table, default Medium; hazards visible only when scanned; concentration capped at 100; comet strike and planetary change kept; Mystery Trader visible to all; asteroid collision effects as above (Jason, t79u); artifact chance 10/15/20% (Jason, t79u). No random-event question is open.

### 7.2 Mystery Trader (steps 8 and 23) — in scope (Jason, t72u)

The Mystery Trader has its **own rate** Off / Low / Medium / High in `settings.randomEvents.rates.mysteryTrader` (**v1.3**, default Medium; it replaces the v1.2 `settings.mysteryTrader` boolean) and stays independent of the other events (craig-stars ties them together; we don't). Each eligible year a trader spawns when `rng() < spawnMultiplier[rate] / n` (`spawnMultiplier` 0 / 0.5 / 1 / 2) while fewer than `maxTraders` exist (0 / 3 / 5 / 8). Off: no trader ever spawns. Medium is the v1.2 behaviour. Rolls use the stream `${gameSeed}:${year}:mystery-trader`. Rules follow craig-stars `mysterytrader.go` [CS], and every number is in `game.config.json → mysteryTrader`.

**Parts and hulls it can give** (scale42, `acquisition: "mysteryTrader"`): 11 components (Multi Contained Munition, Hush-a-Boom, Enigma Pulsar, Anti Matter Torpedo, Langston Shell, Mega Poly Shell, Multi Cargo Pod, Jump Gate, Alien Miner, Multi Function Pod, Genesis Device) and the Mini Morph hull. They **stay researchable** at their listed tech levels, as on `main` today (`mtOnly` false, `research.config.json → mysteryTraderOnly` false). **Decision (Jason, t75u):** Mystery Trader parts and hulls **still need their normal tech levels** before they can be used in a design. A trader gift does **not** skip the requirement. They **stay researchable** at their listed tech levels, as on `main`. Once a player reaches the tech levels, the part is usable whether or not a trader gave it to them. A gift is recorded in `mtPartsOwned` and reported to the player, but it is not a tech shortcut.

**Spawn** (step 23): from year 2440 (40 years in), on even years only, while fewer than 5 traders exist. The spawn chance each eligible year is 1/n, where n is picked from `[7,7,7,7,7,7,7,4,4,3,2]`. A new trader starts on a map edge, heads for the far edge, and travels at warp 8–12. Its **reward type** is fixed at spawn and hidden from players.

**Travel** (step 8): it moves warp² ly per year along its heading. Each year it has a 1/25 chance to speed up by 1 (max warp 13), and 1/3 of those also change its destination. When it reaches the far edge it makes another pass (warp −1, min 7) with 50% probability, unless another trader is out or every active player has been rewarded by it. Otherwise it leaves.

**Meeting** (step 23): a fleet whose waypoint targets the trader (`Waypoint.target.kind = "mysteryTrader"`) and ends the turn at the trader's position meets it. If the fleet carries at least **5,000 kT of minerals**, it is absorbed and the player gets the reward. Each player can be rewarded by a given trader only once. Too few minerals: no reward, the fleet stays.

**Rewards** (reward type weights: before year 100 of the game, 5 in 10 non-part rewards, of which 1 in 6 is ships; later 3 in 10, then 2 in 10; faster traders lean to part rewards):
- **Research**: a number of tech levels from the craig-stars `techBoon` table, scaled from 6 to 8 fields (×8/6, rounded) [NEW]. Each level goes to a random field 3 times in 4, otherwise to the lowest field, and doubles research already spent in that field.
- **MT part or hull**: the matching scale42 part. If the player already has it, another MT part; if they have them all, ships.
- **Ships**: a gifted design with ships (craig-stars lifeboats/probes; built from scale42 hulls that fit the category) [CS].
- **Genesis Device / Jump Gate**: the special MT parts.
- Part gifts go into `mtPartsOwned`, but the designer and build checks still require the part's tech levels (Jason, t75u). Researching the part gives the same access.

**Player view and reports**: all players see every trader's position, heading and warp (craig-stars shows traders to everyone) in `PlayerView.mysteryTraders`, but not its reward type. Messages (`audience: "all"`): `mtSpawned`, `mtCourseChanged`, `mtAnotherPass`, `mtLeft`. Messages to the meeting player only: `mtMet` (reward details), `mtMetNoReward`, `mtAlreadyRewarded`. The galaxy map draws the trader and its course line with our own icon (no Stars! art).

**API**: no new endpoint. The fleet targets the trader with the existing `setWaypoints` op, and validation checks that the trader exists. Orders and the view use the same schemas in every mode (§19).

**AI**: the AI sees traders in its view and messages. It estimates whether an intercept is worth a freighter of minerals (value of the expected reward against the cost of the minerals and the trip), using route estimates. The research axis (§12.3) raises the value it puts on a trader.

---

## 8. Scanning and fog of war

- **Scanners**: planetary scanner range by best tech part. Ship scanners use normal range and penetrating range from `DesignSpec` [SPEC-SD]. NAS LRT doubles normal range and removes penetrating [S!]. JoAT scouts/destroyers/frigates get built-in pen scanners that improve with Electronics (package text). WM scanners see through cargo and packets.
- **Detection**: a fleet is seen if it is within some scanner's normal range × (1 − cloak%), with tachyon detectors reducing cloak [SPEC-SD config]. **WM: all ships have 70% cloak built in, and cargo does not reduce it** (package text). Cloak is capped at 90%.
- **Planet reports** come from pen range, an orbiting fleet (any scanner), owning the planet, or a battle there. A report includes env, concentration, surface minerals, owner, pop (±20% for foreign), and starbase hull/name.
- **Designs**: hull and name are seen with the fleet. Full slots come from a pen scan within range or from battle participation [S!].
- **Mystery Traders** are visible to every player (position, heading, warp; never the reward type), as in craig-stars (§7.2).
- **Natural hazards and wormhole mouths (v1.3)**: detected only by scanning, remembered in intel, never reveal `expiresYear`; detection rules in §7.1. A fleet inside an ionic nebula has cloak 0 for detection.
- `projectView(state, playerNum, rules) → PlayerView` is the **only** function allowed to read `state` for a player-facing response. It whitelists fields and never spreads (`...`) a state object. **Fog-leak tests** (§15.3) enforce this.

---

## 9. Player UI screens

React pages under `web/src/game/`, fed through the `GameSession` layer (§19.2): `HttpTransport` to `/api/v1` on the hosted server, `DriveTransport` in Drive mode, `LocalTransport` for local play (types from `@jason-stars/contracts`). The engine is imported through its approved client entry points (`race`, `research/client`, `design/client`) for local previews, and for local turn generation in local and Drive modes (the pure engine runs in a Web Worker). On the hosted server, the server result always wins. The server result always wins. Keep the existing dark theme variables and the [SPEC-SD] "Classic Grey" designer look. Layouts are centred and functional, and do not stretch to fill wide screens (Jason, designer feedback).

| Screen | Contents | API |
|---|---|---|
| Sign in / register | Hosted: email, password, display name. Drive mode: "Sign in with Google" (§19.3) | `/auth/*`; Google Identity Services |
| Home / lobby | My games (turn due, players in, submitted?; timeout countdown only if on), open games, create game | `GET /games`, SSE |
| Race library | List, create/edit (the existing `RaceWizard` saves to the server and still can export/import `.race.json`), points, duplicate, delete | `/races` |
| New game wizard | Mode (local, Drive, hosted), settings §4.3 with a live universe preview (the existing `MapCanvas`), seats, AI seats with persona picker (§12.3.2), turn schedule (all-in; optional timeout off by default), random events: one Off / Low / Medium / High selector per event kind, with All off / Default / All high presets (§7.1 v1.3), victory | `POST /games`, `POST /universe/preview` |
| Game lobby | Seats, races (name/PRT only for others), AI persona per AI seat (label only for non-hosts), ready state, chat-free host controls, start. Drive mode: Google emails per player, join links, sharing status (§19.4) | `/games/{id}`, `/seats` |
| **Game shell** | Top bar: year, turn status, players-in indicator ("3 of 4 in"), timeout countdown only if the optional timeout is on, "Submit turn" / "Unsubmit". Left: galaxy map. Right: context panel. Bottom: tabs. Keyboard: F-keys like Stars! (F2 research, F4 designer…) | `/view`, `/status`, SSE |
| Galaxy map | Canvas from `MapCanvas.tsx`, with fog layers: owned/seen/unknown planets, fleets (own + intel), scanner ranges, minefields, wormholes, packets, waypoint paths, and (v1.3) asteroid fields, ionic nebulae, methane clouds and Mystery Traders, with a legend, layer toggles, hover and click details (§7.1). Zoom/pan with wrap-around, filters, and planet/fleet search. Click to select. Shift-click a destination to add a waypoint | `/view` |
| Planet panel | Summary (hab % for my race, env with my ranges, minerals, pop/max, resources), starbase, production queue editor (add, reorder, quantities, auto items, templates, "leftover to research"), packet/route targets, ETA estimates | `/view`, `ops: setQueue…`, `/estimates/production` |
| Fleet panel | Composition, cargo/fuel bars, waypoint list (task editor per §4.7, warp per leg with fuel/ETA estimate), split/merge, cargo transfer dialog, battle plan, rename, repeat | `ops: setWaypoints…`, `/tools/route` |
| Research | The existing `ResearchScreen` and `TechTree`, bound to the player's `ResearchState` in this game: budget %, allocation sliders, GR lock display, next-level costs, unlock tree | `/research`, `ops: setResearch` |
| Ship & starbase designer | [SPEC-SD] UI in game mode: available parts from my tech, 12/4 slot caps plus Construction unlocks (v1.4, §4.8), delete with confirm (destroys ships and clears queues), copy | `/designs/*`, `ops: createDesign…` |
| Battle plans | [REPO] plan editor bound to my plans | `ops: setBattlePlan…` |
| Battle viewer | [REPO] `BattleScreen` fed from `/battles/{id}` | `/battles` |
| Reports | Sortable tables (incl. random-event and Mystery Trader history from the event log): planets, fleets, enemy planets, enemy fleets, designs (own + intel), battles, score/graphs, research history | `/view`, `/scores` |
| Messages | Turn events with "go to" links, filters, player-to-player mail (in-game text, delivered next turn) | `/messages`, `ops: sendMessage` |
| Player relations | Friend/neutral/enemy per player | `ops: setRelation` |
| Turn history | Read-only view of my earlier `PlayerView`s (year picker) | `/view/{year}` |
| Settings | Account, API tokens (for my own bots), notifications (hosted: email off in v1; Drive: in-app change detection, optional browser notification, optional Discord webhook §19.10) | `/me` |

Every action button goes through the order draft (`POST /orders/ops`) and shows server validation messages inline. Draft changes are shown at once by re-fetching `GET /view?draft=true` (the view with my own draft applied, §10.3).

---

## 10. API v1

### 10.1 Conventions
- Base `/api/v1`. JSON UTF-8. camelCase. Every document has `schema` + `schemaVersion`. Breaking changes mean `/api/v2`. Additive fields do not.
- Auth: session cookie (web) or `Authorization: Bearer <token>` (bots/AI). Mutations need CSRF for cookie auth.
- Errors: `{ "schema": "error", "schemaVersion": 1, "code": "notFound"|"forbidden"|"invalidBody"|"stateVersionConflict"|"turnClosed"|"idempotencyConflict"|"invalidOrders"|"rateLimited"|"gameNotActive"|…, "message": "…", "details": {…} }` (extends `errorDocument` in contracts [REPO]).
- Mutations take `Idempotency-Key`. Same key + same body replays the stored response (architecture doc rules).
- Pagination: `?limit=&cursor=`.
- Contract tests validate every response against its JSON Schema (Ajv) in `backend/test/contract/*.test.ts`.
- `contracts/openapi/v1.yaml` is the human-readable source of truth for paths. A test checks that every route in the router appears in the OpenAPI file and vice versa.

### 10.2 Endpoints (summary; the outline is in §10.6)

**Auth/account**: `POST /auth/register`, `POST /auth/login`, `POST /auth/logout`, `GET /me`, `PATCH /me`, `GET/POST/DELETE /me/tokens`.

**Rules (public, cacheable by `rulesVersion`)**: `GET /rules` (current bundle hash + configs), `GET /rules/{hash}` (a pinned bundle), `GET /rules/{hash}/tech?…` (catalog, the same query as `/api/research/tree` [REPO]), `GET /rules/{hash}/parts/{id}`, `GET /rules/{hash}/hulls`, static images `/tech-images/{components|hulls}/{id}.png`.

**Races**: `GET /races`, `POST /races`, `GET/PUT/DELETE /races/{id}`, `POST /races/evaluate` (points + messages for an unsaved race; the wizard calls it), `POST /races/import` (a `.race.json` from the old localStorage/download).

**Universe preview**: `POST /universe/preview` `{size, density, playerCount, playerPositions, seed?}` → `universe` (planets without minerals, for the New Game wizard).

**Games/lobby**: `GET /games?scope=mine|open|all`, `POST /games`, `GET /games/{id}`, `PATCH /games/{id}` (host, lobby only), `DELETE /games/{id}` (host, lobby only), `POST /games/{id}/join {raceId, seat?, password?}`, `POST /games/{id}/leave`, `PUT /games/{id}/seats/{num}` (host: open/ai `{persona, raceId}`/kick; `persona` is `AiPersona` §12.3.2), `POST /games/{id}/start`, `POST /games/{id}/invites`.

**Play** (seat-scoped; the caller's seat comes from the session or token, never from the body):
- `GET /games/{id}/status` → `{year, stateVersion, deadline /* null unless optional timeout on */, seats:[{num, name, kind, submitted, status}]}`
- `GET /games/{id}/view?draft=false|true&include=derived` → `PlayerView` (§10.3)
- `GET /games/{id}/view/{year}` → my historical `PlayerView`
- `GET /games/{id}/orders` → my `TurnOrders` draft for the open year
- `PUT /games/{id}/orders` → replace the whole draft (body `TurnOrders`, optimistic `draftVersion`)
- `POST /games/{id}/orders/ops` `{ops:[…], draftVersion}` → append ops. Each op is validated against state + earlier draft ops. Response: `{draftVersion, accepted:[…], rejected:[{index, messages}]}`
- `DELETE /games/{id}/orders/ops/{index}` and `POST /games/{id}/orders/clear`
- `POST /games/{id}/orders/validate` `{ops?}` → `{ok, messages[], preview}` (dry run of the draft, or of the given ops, without storing). `preview` = the view with the draft applied plus estimates: queue completion years, resources next turn, research progress next turn, fleet ETAs and fuel at arrival, the "would fight here" flag for known co-located enemies.
- `POST /games/{id}/orders/submit` / `…/unsubmit`
- `GET /games/{id}/research` → `ResearchView` [REPO `researchView`] for my state
- `GET /games/{id}/designs` (own + intel), `POST /games/{id}/designs/preview` → `{spec, messages}` [SPEC-SD §5 semantics, now per player]
- `GET /games/{id}/estimates/production/{planetId}`, `GET /games/{id}/tools/route?fleetId=&to=&warp=` (fuel, ETA, minefield risk from my intel)
- `POST /games/{id}/tools/battle-sim` → `simulateMany` [REPO] using my designs and *intel-known* enemy designs only (no hidden info)
- `GET /games/{id}/messages?year=`, `GET /games/{id}/battles?year=`, `GET /games/{id}/battles/{battleId}`, `GET /games/{id}/scores`
- `GET /games/{id}/stream` (SSE)
- `GET /games/{id}/schema/orders` → the JSON Schema of `OrderOp` for this game's rules version, so bots can discover every action.

**Host**: `POST /games/{id}/generate` (only in games with no active human seats), `POST /games/{id}/pause`, `POST /games/{id}/resume`, `PATCH /games/{id}/schedule`, `POST /games/{id}/seats/{num}/kick`, `POST /games/{id}/finish`.

**Admin**: §13.

### 10.3 PlayerView (fog-of-war)
```json
{
  "schema": "playerView", "schemaVersion": 1, "gameId": "g_1", "year": 2412, "stateVersion": 12,
  "rulesVersion": "sha256:…", "me": { "num": 2, "race": {"…RaceJsonV2": true}, "raceSpec": {"…": true},
    "research": {"…ResearchState": true}, "relations": {"1": "enemy"}, "battlePlans": [], "designSlots": {"ship": [7,12], "starbase": [2,4]},
    "stats": {"score": 812, "rank": 3} },
  "players": [ { "num": 1, "name": "Jason", "raceName": "Humanoids", "color": "#8eb6ff", "status": "active", "score": 950 } ],
  "planets": [ { "id": "planet-17", "name": "Altair", "x": 312.4, "y": 88.1, "owned": true, "…full PlanetState for my own": true },
               { "id": "planet-18", "name": "Vega", "x": 330.0, "y": 91.5, "intel": { "reportYear": 2410, "owner": null, "env": {}, "conc": {}, "habForMe": 74 } },
               { "id": "planet-19", "name": "Rigel", "x": 340.2, "y": 70.0, "intel": null } ],
  "fleets": [ { "id": "f_9", "owned": true, "…full FleetState": true }, { "id": "f_31", "owner": 1, "x": 0, "y": 0, "heading": {}, "designs": [{"designId": "d_e4", "count": 3}], "massKt": 270 } ],
  "designs": { "own": [ {"…DesignSummary": true} ], "intel": [ {"id": "d_e4", "owner": 1, "name": "Hammer", "hullId": "destroyer", "slots": null} ] },
  "minefields": [], "wormholes": [], "packets": [], "salvage": [],
  "messages": [ { "type": "partUnlocked", "payload": {} } ], "battles": [ { "id": "b_3", "location": "planet-17" } ],
  "draft": { "applied": false, "draftVersion": 4, "submitted": false },
  "derived": { "reachable": {}, "productionEstimates": {} }
}
```
`include=derived` adds precomputed helpers that use only data already in the view (hab for my race, fuel-reachable planets per fleet, queue ETAs). It saves bots and the UI from re-implementing rules. Derived data must never add information the player could not compute themselves.

### 10.4 OrderOp kinds (the complete action set)
Each op is `{ "op": "<kind>", …fields }`. Validation codes are listed per kind in `contracts/src/game/orders.ts` docs.

| Group | `op` | Fields | Notes |
|---|---|---|---|
| Research | `setResearch` | `budgetPct`, `allocation`, `locks?`, `grPrimary?` | Reuses `validateAllocation` [REPO]. GR: only `grPrimary` + budget |
| Planet | `setQueue` | `planetId`, `items: QueueItem[]` | Full replacement of that planet's queue |
| | `applyQueueTemplate` | `planetIds[]`, `templateId` | |
| | `setLeftoverToResearch` | `planetId`, `value` | |
| | `setPacketTarget` | `planetId`, `targetPlanetId\|null`, `warp` | Needs a mass driver |
| | `setRouteTarget` | `planetId`, `targetPlanetId\|null` | |
| | `saveQueueTemplate` / `deleteQueueTemplate` | `template` / `id` | |
| Fleet | `setWaypoints` | `fleetId`, `waypoints: Waypoint[]` (index 0 = current) | Full replacement |
| | `setFleetName` | `fleetId`, `name` | |
| | `setFleetBattlePlan` | `fleetId`, `planId` | |
| | `setRepeatOrders` | `fleetId`, `value` | |
| | `splitFleet` | `fleetId`, `tokens:[{designId, quantity}]`, `newFleetTempId`, `cargoShare?` | Later ops may refer to `tmp:<id>` |
| | `splitAll` | `fleetId`, `tempIdPrefix` | One fleet per token |
| | `mergeFleets` | `targetFleetId`, `fleetIds[]` | Same location |
| | `transferCargo` | `fleetId`, `to: {planet\|fleet id}`, `delta: {i,b,g,colonists,fuel}` | Same location. Stars! by-hand transfer. Colonists to an enemy planet are invasion only via a waypoint task |
| Design | `createDesign` | `tempId`, `design: ShipDesign` | Server computes the spec. Caps 12/4 + Construction unlocks (v1.4, §4.8) |
| | `updateDesign` | `designId`, `design`, `version` | Only if never built [SPEC-SD] |
| | `copyDesign` | `designId`, `tempId`, `name?` | |
| | `deleteDesign` | `designId`, `confirmDestroy: boolean` | Destroys ships and clears queues if confirmed [SPEC-SD] |
| | `setDesignObsolete` | `designId`, `value` | |
| Battle plans | `createBattlePlan` / `updateBattlePlan` / `deleteBattlePlan` | `plan` / `planId` | [SPEC-B] §11 schema, `validatePlan` [REPO] |
| Diplomacy | `setRelation` | `playerNum`, `relation` | |
| | `sendMessage` | `toPlayer\|"all"`, `text` (≤ 2000 chars) | Delivered at step 32 |
| Minefields | `setMinefieldDetonate` | `minefieldId`, `value` | SD-style detonation if the race can |
| Empire | `resign` | `confirm: true` | Seat-level action, still an op so bots see it |

There is no `scrap`, `colonize`, `layMines`, `remoteMine`, `bomb`, or `invade` op. Those are waypoint tasks or follow from position (bombing happens in orbit of an enemy planet when the fleet's plan allows it [S!]). This matches the game model, and the order schema says so in each task's description.

**Validation rules (summary)**: ownership; object exists in state or as an earlier temp id; same-location checks for merge/transfer; cargo and fuel capacity; warp within the design's max (stargate legs need gates at both ends with mass/range limits); queue items legal for the planet (e.g. AR has no factories; starbase design fits); design legality via `validateDesignFull` [SPEC-SD]; plan validity via `validatePlan` [REPO]; text length; ≤ 5000 ops per draft [NEW]. Messages have `severity: "error"|"warning"` (for example a warning when fuel at arrival < 0, or a warp above the engine's safe speed).

### 10.5 Example
```http
POST /api/v1/games/g_1/orders/ops
Idempotency-Key: 7b1c…
{ "draftVersion": 4, "ops": [
  { "op": "createDesign", "tempId": "tmp:scoutB", "design": { "name": "Scout B", "hullId": "scout", "kind": "ship", "imageIndex": 0,
      "slots": [ { "slotIndex": 0, "partId": "quick-jump-5", "quantity": 1 }, { "slotIndex": 2, "partId": "bat-scanner", "quantity": 1 } ] } },
  { "op": "setQueue", "planetId": "planet-17", "items": [ { "kind": "ship", "designId": "tmp:scoutB", "quantity": 2 }, { "kind": "autoFactories", "quantity": 10 } ] },
  { "op": "setWaypoints", "fleetId": "f_9", "waypoints": [ { "target": {"kind": "planet", "id": "planet-17"}, "warp": 0, "task": {"kind": "none"} },
      { "target": {"kind": "planet", "id": "planet-18"}, "warp": 6, "task": {"kind": "colonize"} } ] },
  { "op": "setResearch", "budgetPct": 20, "allocation": { "energy": 10, "weapons": 0, "propulsion": 30, "construction": 20, "electronics": 10, "biotechnology": 10, "miniaturization": 10, "planetary": 10 } }
] }
→ 200 { "draftVersion": 5, "accepted": [0,1,2,3], "rejected": [], "warnings": [ { "index": 2, "code": "fuelLowAtArrival", "message": "Fuel at arrival 12 mg." } ] }
```
(Part ids are illustrative. Use the real scale42 ids.)

### 10.6 OpenAPI outline (`contracts/openapi/v1.yaml`)
```yaml
openapi: 3.1.0
info: { title: Jason-Stars API, version: 1.0.0 }
servers: [ { url: /api/v1 } ]
components:
  securitySchemes:
    session: { type: apiKey, in: cookie, name: js_session }
    bearer:  { type: http, scheme: bearer }
  schemas:   # $ref into contracts/schema/game/*.schema.json (single source)
    Error: { $ref: '../schema/error.schema.json' }
    Account: {}  SavedRace: {}  RaceJsonV2: {}  RaceEvaluation: {}
    GameSettings: {}  Game: {}  GameSummary: {}  Seat: {}  GameStatus: {}
    PlayerView: {}  PlanetState: {}  PlanetIntel: {}  FleetState: {}  FleetIntel: {}  Waypoint: {}  QueueItem: {}
    ShipDesign: {}  DesignSummary: {}  DesignSpec: {}  BattlePlan: {}  BattleRecord: {}  ResearchView: {}
    TurnOrders: {}  OrderOp: {}  OpsRequest: {}  OpsResponse: {}  ValidateResponse: {}  ValidationMessage: {}
    GameEvent: {}  ScoreTable: {}  RouteEstimate: {}  ProductionEstimate: {}  BattleSimRequest: {}  BattleSimSummary: {}
    RulesBundleSummary: {}  UniversePreviewRequest: {}  Universe: {}
    TurnSchedule: {}  AiPersona: {}  SeatAi: {}  MysteryTraderView: {}  FileEnvelope: {}
security: [ { session: [] }, { bearer: [] } ]
paths:
  /auth/register:   { post: { security: [], requestBody: {}, responses: { '201': {}, '409': {} } } }
  /auth/login:      { post: { security: [] } }
  /auth/logout:     { post: {} }
  /me:              { get: {}, patch: {} }
  /me/tokens:       { get: {}, post: {} }
  /me/tokens/{id}:  { delete: {} }
  /rules:           { get: { security: [] } }
  /rules/{hash}:    { get: { security: [] } }
  /rules/{hash}/tech:        { get: {} }
  /rules/{hash}/parts/{id}:  { get: {} }
  /rules/{hash}/hulls:       { get: {} }
  /races:           { get: {}, post: {} }
  /races/{id}:      { get: {}, put: {}, delete: {} }
  /races/evaluate:  { post: {} }
  /races/import:    { post: {} }
  /universe/preview:{ post: {} }
  /games:           { get: { parameters: [scope, limit, cursor] }, post: {} }
  /games/{id}:      { get: {}, patch: {}, delete: {} }
  /games/{id}/join: { post: {} }
  /games/{id}/leave:{ post: {} }
  /games/{id}/seats/{num}: { put: {} }
  /games/{id}/start:       { post: {} }
  /games/{id}/invites:     { post: {} }
  /games/{id}/status:      { get: {} }
  /games/{id}/view:        { get: { parameters: [draft, include] } }
  /games/{id}/view/{year}: { get: {} }
  /games/{id}/orders:      { get: {}, put: {} }
  /games/{id}/orders/ops:  { post: {} }
  /games/{id}/orders/ops/{index}: { delete: {} }
  /games/{id}/orders/clear:    { post: {} }
  /games/{id}/orders/validate: { post: {} }
  /games/{id}/orders/submit:   { post: {} }
  /games/{id}/orders/unsubmit: { post: {} }
  /games/{id}/schema/orders:   { get: {} }
  /games/{id}/research:        { get: {} }
  /games/{id}/designs:         { get: {} }
  /games/{id}/designs/preview: { post: {} }
  /games/{id}/estimates/production/{planetId}: { get: {} }
  /games/{id}/tools/route:     { get: {} }
  /games/{id}/tools/battle-sim:{ post: {} }
  /games/{id}/messages:        { get: {} }
  /games/{id}/battles:         { get: {} }
  /games/{id}/battles/{battleId}: { get: {} }
  /games/{id}/scores:          { get: {} }
  /games/{id}/stream:          { get: { description: text/event-stream } }
  /games/{id}/generate:        { post: { description: host/admin } }
  /games/{id}/pause:           { post: {} }
  /games/{id}/resume:          { post: {} }
  /games/{id}/schedule:        { patch: {} }
  /games/{id}/seats/{num}/kick: { post: { description: host; seat becomes inactive, never AI } }
  /games/{id}/finish:          { post: {} }
  /admin/games:                { get: {} }
  /admin/games/{id}:           { get: {} }
  /admin/games/{id}/snapshots/{year}: { get: {} }
  /admin/games/{id}/rollback:  { post: {} }
  /admin/games/{id}/regenerate:{ post: {} }
  /admin/games/{id}/replay-check: { post: {} }
  /admin/games/{id}/rules-migrate: { post: {} }
  /admin/accounts:             { get: {} }
  /admin/accounts/{id}:        { patch: {} }
  /admin/jobs:                 { get: {} }
  /admin/ai:                   { get: {} }
  /admin/flags:                { get: {}, put: {} }
  /admin/audit:                { get: {} }
  /healthz:                    { get: { security: [] } }
  /readyz:                     { get: { security: [] } }
```
The legacy `/api/universe`, `/api/research/*`, `/api/battle*`, and `/api/tech-editor/*` routes [REPO] stay as sandbox/dev routes. `/api/research/*` and `/api/battles/simulate*` become admin- or flag-only once the game routes exist (M16).

---

## 11. Engine module layout (new code)

```text
contracts/src/game/        settings.ts state.ts orders.ts view.ts events.ts ids.ts ai.ts files.ts      (+ schema/game/*.schema.json, openapi/v1.yaml)
engine/src/game/
  index.ts                 export createGame, validateOps, applyOps, generateTurn, projectView, estimates
  rules.ts                 RulesBundle type, loadBundle(json) (pure), rulesVersion hash helper
  race-spec.ts             RaceJsonV2 -> RaceSpec (hab ranges, growth, econ, PRT/LRT flags)
  race-rules.ts            one hook per PRT/LRT effect (§7 audit)
  create.ts                §6
  orders/                  validate.ts apply.ts tempIds.ts (one file per op group)
  steps/                   one file per §7 step: scrap.ts unload.ts colonize.ts move.ts mine.ts production.ts research.ts grow.ts battle.ts bomb.ts invade.ts minefields.ts packets.ts stargate.ts wormholes.ts terraform.ts repair.ts scan.ts score.ts victory.ts mystery-trader.ts random-events.ts
  formulas/                hab.ts (reuse engine/src/race/hab.ts), population.ts, production.ts, fuel.ts, movement.ts, cargo.ts (ports from craig-stars, attributed)
  view/                    project.ts intel.ts derived.ts
  estimates/               production.ts route.ts
  generate.ts              runs steps in order, collects events, returns the new state
engine/src/design/         [SPEC-SD] (computeDesignSpec etc.), used by steps/specs
tech-tree/scale42/game.config.json      economy, start, growth, mining, scanner, minefield, packet, stargate, repair, random-event and Mystery Trader constants ([CS] defaults, [NEW] where changed)
backend/src/api/v1/        router.ts auth.ts races.ts games.ts play.ts host.ts admin.ts stream.ts rules.ts
backend/src/store/         store.ts memory.ts pg.ts migrations runner
backend/src/jobs/          scheduler.ts generate.ts (worker_threads) ai-dispatch.ts
ai/                        §12 (strategy/persona.ts = personas §12.3.2; config/personas.json, strength.json, persona-tests.json)
session/                   GameSession + GameTransport: local.ts, drive.ts, http.ts (later discord.ts)  §19.2
drive-runner/              serverless runner for Drive mode (Cloud Function entry + host-tab fallback)  §19.6
web/src/game/ web/src/lobby/ web/src/account/ web/src/admin/ web/src/drive/
```

---

## 12. AI player (AI-seat service)

### 12.1 Decision: TypeScript port, documents-only, out of process
- New workspace `@jason-stars/ai` (TypeScript), run as `npm run ai-worker`. It shares contract types, runs in CI with no Python, and follows ADR-001 (TypeScript). **It talks to the game only through `GameSession`** (§19.2), which is `/api/v1` with a seat token on the hosted server, the seat's Drive files in Drive mode, or an in-memory transport in tests, exactly like a human client. In tests it runs against an in-process server on a random port.
- It may import pure engine helpers to *predict* outcomes on information it already has (hab, design spec, fuel, `simulateMany`). It must never read `GameState`, the DB, or another seat's view. A boundary test enforces this (only `@jason-stars/contracts` and approved engine entry points may be imported).
- The **architecture, heuristics, and constants are ported from stars-ai** [AI]. The Stars!-specific binary layer is dropped. The Python repo is not changed by these milestones. An optional later PR *in stars-ai* can add an `adapters/jason_api_adapter.py` (`PlayerView → GameState`, `OrderSet → OrderOp[]`) so the original Python AI can also play through the same API as an outside bot (§18 Q8).

### 12.2 Port map

| stars-ai v8.8 | New `ai/src/…` | Change |
|---|---|---|
| `adapters/native_core_adapter.py`, `native/*`, `x_writer.py`, `native_capabilities.py`, `windows_autohost.py`, `history_merge.py`, `stars_dialog_watcher.py`, template `.x`, codecs, `stars-*-patch/` | **dropped** | Replaced by `api-client.ts` + `/orders/validate`. The capability gate becomes the order JSON Schema. Fail-closed stays: an op the server rejects is dropped and logged, never retried blindly |
| `core/models.py GameState` | `state/world.ts` built from `PlayerView` (+ `derived`) | 8 fields, levels 0–42, string ids, clustered universe, wrap-around distance (`boardDistance` [REPO]) |
| `ai/engine.py StarsAI.run_turn`, `ai/pipeline.py TurnPlanner`, `ai/planners/default.py` | `engine/turn.ts`, `pipeline.ts`, `planners/index.ts` | Same planner order (scout preflight, diplomacy, military, tactical fleet mgmt, economy, exploration, research, design, lookahead) and post-policies (recon deconfliction, warp optimisation, fuel safety, every fleet has a job). Each planner is budget-aware (§12.3) |
| `core/persona.py` (Balanced, Expansionist, Industrialist, Technologist, Militarist), `phase_strategy.py` | `strategy/persona.ts`, `strategy/phase.ts` | Same weights and phases. Map coverage uses intel planet counts |
| `race_doctrine.py` | `strategy/doctrine.ts` | **Now multiplies persona weights** (in stars-ai it only printed text). PRTs: HE, AR, JoAT, IL, WM with Jason's packages (e.g. HE: wide expansion with mini colony ships, IL: transport breeding + terraform, JoAT: gates, WM: early weapons + cloak) |
| `research_planner.py`, `research_capabilities.py`, `expansion_research.py`, `strategy/research.py` | `planners/research.ts` | Postures kept (EXPANSION_FIRST, TARGETED, SPRINT, MILITARY_EMERGENCY, MATURE_SURGE, RECOVERY). Emits a **multi-field allocation** + budget % (15% normal, 25% sprint) instead of one Stars! field. Targets are scale42 part ids from `/rules/{hash}/tech`. GR: chooses `grPrimary` only |
| `strategy/economy.py`, `planet_economy.py`, `objective_production.py`, `starbase_planner.py`, `shared_transport.py`, `population_redistribution.py`, `cargo_planner.py` | `planners/economy.ts`, `production.ts`, `logistics.ts` | Same priorities (mines before factories, colony pipeline cap 24, support-base gating, committed freight). Any cargo amount is legal now (no 25/80 kT captured forms). Uses `/estimates/production` |
| `colony_planner.py`, `expansion_network.py`, `terraforming.py` | `planners/colonize.ts` | Same stage floors (60/60/50/35/35/30 by year since 2400). Hab from `derived.habForMe`. HE uses mini colony ships |
| `strategy/exploration.py`, `exploration_router.py`, `scout_policy.py` | `planners/explore.ts` | Sector routes on the clustered map. Scout cap 24 |
| `fuel_planner.py`, `warp_policy.py` | `policies/fuel.ts`, `policies/warp.ts` | Engine tables from the rules bundle (Cinder Drive, QJ5 at Prop 2, Fuel Mizer IFE-only, Pathfinder, ram scoops by hull size). Double-checked with `/tools/route` |
| `fleet_management.py`, `fleet_intent.py`, `fleet_tender.py` | `planners/fleets.ts` | `splitFleet`/`mergeFleets` are now normal ops (were PARTIAL/experimental) |
| `design_development.py`, `ship_design_synth.py`, `counter_design.py`, `design_legality.py`, `design_lifecycle.py`, `starsapi_items.py` | `planners/design.ts` | Synthesis from scale42 hulls/parts + `computeDesignSpec` via `/designs/preview`. Uses the maneuver slot on capitals. Respects 12/4 slot caps (delete obsolete, never edit a built design). The armor-field bug class disappears (the server computes the spec) |
| `strategy/military.py`, `invasion.py`, `territorial_defense.py`, `combat_doctrine.py`, `battle_simulator.py`, `combat_engagement.py` | `planners/military.ts`, `combat.ts` | `choose_modernization_plan` (FIGHT_NOW, TECH_THEN_REBUILD, HOLD_AND_TECH, RETREAT_AND_PRESERVE) is **wired into the turn** now, scored with `/tools/battle-sim` (engine `simulateMany` [REPO]) against intel-known enemy designs |
| `native/battle_plan.py` (`set_battle_plan` was index-only) | `planners/battle-plans.ts` | Writes full plans ([SPEC-B] §11): sniper/kiting for long-range beams, missile walls, starbase plans |
| `rules/packets.py` (`packet_order` was limited) | `planners/packets.ts` | Mass drivers and packet targets for PP-like play and mineral logistics |
| `expansion_network.py` stargate advisories (`executable=False`) | `planners/stargates.ts` | Builds gate starbases and routes `warp: "stargate"` legs |
| `rules/minefields.py`, task 6 only | `planners/minefields.ts` | Lays/detonates fields anywhere legal. Routes around known fields |
| `diplomacy.py`, `strategy/diplomacy.py`, `ally_intel.py` | `planners/diplomacy.ts` | `setRelation` friend/neutral/enemy (humans can receive non-friend relations now, but AI never *proposes* alliances to humans unless the host allows it). Allied AIs do **not** share intel outside the game rules |
| `ai/state_store.py`, `memory.py`, `memory_services.py`, `decision_journal.py`, `decision_trace.py` | `memory/store.ts` (server table `ai_memory`), `trace.ts` | Memory is committed after a successful submit, keyed by year (rollback-safe). Decision trace stored per turn for the admin AI page |
| `selfplay.py`, `playtest.py`, `regression_contract.py` | `ai/test/soak/*` | §15.5 |

**Workarounds that go away**: template `.x` files and FileHash salts; one design create per turn; the delete-then-read-next-turn-then-create dance; fixed 25/80/200 kT cargo forms; experimental split/merge/intercept encodings; blocked battle-plan writes, packets, and stargates; Windows host and dialog dismissal; history merge; "a rejected `.x` leaves the year unhosted". The server validates every op and says exactly why one fails.

### 12.3 Strength, personas, and time budget

#### 12.3.1 One strength: full strength, fair play (Jason, t72u)

The easy / normal / hard / expert difficulty levels are **removed**. Every AI seat always plays at full strength, to the best of its ability.

```ts
// ai/config/strength.json: the single AI strength [NEW numbers, placeholders for tuning]
const AI_STRENGTH = { turnBudgetMs: 45000, simSamples: 96, lookahead: 3, mistakes: 0 };
```
This is the old "expert" row. There is no `AiDifficulty` type any more.

- **Fair play**: the AI has **no economic bonuses**, no extra starting resources, and no hidden information. It sees only its own `PlayerView` (plus `derived`, which holds nothing a human could not work out), and acts only through order ops, exactly like a human client. ASSUMPTION: Jason said "always be hard"; we read that as full strength with fair play, not Stars!-style AI handicaps. He can overturn this (§18 note).
- **Anytime planning**: the pipeline first makes the minimal safe orders (keep queues and research valid, every idle fleet gets a job). Then planners run in priority order, and each checks its remaining time. At 90% of the budget it stops, validates, writes the draft, and submits. Hard cap: the run is killed at 2× budget and the minimal orders are submitted. In the Drive mode the runner uses the same budget (§19).
- Seeded RNG per `(gameSeed, year, seat)`, so soak games replay exactly.
- Personas change *what* the AI wants, never *how well* it plays. Every persona uses `AI_STRENGTH`.

#### 12.3.2 Personas: research, expansion, aggression (Jason, t72u)

Personas vary along three axes, **research**, **expansion** and **aggression**, and they are **targetable**: the host picks a persona for each AI seat when setting up the game (lobby, §5.2).

**Source.** stars-ai v8.8 already has persona logic in `src/stars_ai/core/persona.py`: `StrategicPersona` and five subclasses, **Balanced, Expansionist, Industrialist, Technologist, Militarist**, picked by name with `persona_from_name`. Each one sets `objective_weights` (expand, develop, research, defend, attack, scout, logistics), `research_weights` (six fields), `fleet_mission_weights` (scan, colonize, defend, attack, transport, mine), `planet_weights` (factories, mines, defenses, ships, research), `risk_tolerance`, `colonize_min_habitability`, `scout_aggressiveness`, `defense_radius` and `attack_strength_ratio`. `StrategicPhaseManager` (`phase_strategy.py`) then multiplies these by the current phase. We port this and keep the **stars-ai names** for the presets.

**Data model** (`contracts/src/game/ai.ts`, in every lobby/seat schema):
```ts
type PersonaPreset = "balanced" | "expansionist" | "industrialist" | "technologist" | "militarist";
type PersonaChoice = PersonaPreset | "random" | "custom";
type PersonaAxes = { research: number; expansion: number; aggression: number };   // integers 0..100
type Field8 = "energy"|"weapons"|"propulsion"|"construction"|"electronics"|"biotechnology"|"miniaturization"|"planetary";
type AiPersona = {
  choice: PersonaChoice;
  axes: PersonaAxes;                                   // resolved values actually used
  researchFieldWeights?: Partial<Record<Field8, number>>; // optional, 0.0..3.0, default 1.0
  resolvedPreset?: PersonaPreset;                      // set when choice = "random"
};
type SeatAi = { persona: AiPersona };                  // replaces { difficulty, persona }
```
`Seat.ai` is `SeatAi | null` (§4.4). The resolved persona is stored on the seat at game start and **never changes during the game**, so replays are exact.

**Presets** (`ai/config/personas.json`). The weight tables are copied from stars-ai `core/persona.py` unchanged (six research fields; Miniaturization and Planetary default to 1.0). The axis values are derived from those tables [NEW]:

| Preset (stars-ai) | Lobby label | research | expansion | aggression | stars-ai objective weights (expand / develop / research / defend / attack / scout / logistics) | stars-ai research weights (E / W / P / C / El / B) | Other stars-ai values |
|---|---|---|---|---|---|---|---|
| Balanced | Balanced | 50 | 50 | 40 | 1.0 / 1.0 / 1.0 / 1.0 / 0.8 / 1.0 / 1.0 | all 1.0 | risk 0.5, min hab 40, attack ratio 1.25 |
| Technologist | Researcher (Technologist) | 90 | 40 | 30 | 0.90 / 1.0 / 1.75 / 0.95 / 0.70 / 1.0 / 0.9 | 1.20 / 1.10 / 1.20 / 1.20 / 1.65 / 1.20 | risk 0.40, min hab 45, attack ratio 1.35, planet research 1.65 |
| Expansionist | Expander (Expansionist) | 50 | 90 | 25 | 1.55 / 0.95 / 1.0 / 0.85 / 0.65 / 1.45 / 1.25 | 0.85 / 0.70 / 1.60 / 1.20 / 1.25 / 1.20 | risk 0.65, min hab 30, scout aggr. 0.85, attack ratio 1.45 |
| Militarist | Warmonger (Militarist) | 50 | 35 | 90 | 0.85 / 0.90 / 1.0 / 1.25 / 1.70 / 0.90 / 0.85 | 1.30 / 1.70 / 1.25 / 1.40 / 1.10 / 0.65 | risk 0.75, attack ratio 0.95, fleet attack 1.75 |
| Industrialist | Industrialist | 50 | 45 | 25 | 0.95 / 1.65 / 1.0 / 1.05 / 0.65 / 0.85 / 1.25 | 1.05 / 0.75 / 0.95 / 1.50 / 0.90 / 1.05 | risk 0.35, planet factories 1.65, mines 1.50 |

Preset axis values [NEW] are **display values** for the sliders, set so that each pole sits at 90 on its own axis (Technologist research 90, Expansionist expansion 90, Militarist aggression 90). Balanced's attack objective weight is 0.8, so Balanced shows aggression 40. Presets always use their stars-ai tables directly; the axes only matter for Custom.

- **Random**: at game start the game (hosted server, Drive runner or local session) draws one preset evenly from the five, using the stream `${gameSeed}:persona:${seat}`, and stores it as `resolvedPreset`. Players are not told which one (ASSUMPTION).
- **Custom**: the host sets the three sliders and, optionally, a weight for each of the 8 research fields.

**From axes to weights** (`ai/src/strategy/persona.ts`):
1. Start from the **Balanced** stars-ai tables.
2. For a preset choice, use that preset's stars-ai tables as they are.
3. For custom, blend toward the stars-ai "pole" persona of each axis with `t = (axis − 50) / 50`, clamped to [−1, 1]: research → Technologist, expansion → Expansionist, aggression → Militarist. For each weight `w`: `w' = w_bal × (w_pole / w_bal) ^ t`. At t = 1 the result equals the pole persona; at t = 0 it is Balanced; below 50 it is the mirror (less of that behaviour). Poles are applied in the order research, expansion, aggression. This is exact arithmetic on stored constants except the power, which is allowed here because the AI is not part of the deterministic turn engine (§3.2 applies to `engine/` only). Still, round weights to 3 decimals so traces compare cleanly.
4. Multiply `research_weights[field]` by the host's `researchFieldWeights[field]` if given.
5. Multiply by the race doctrine (§12.2) and the strategic phase, as stars-ai does.
6. Derived scalars, interpolated the same way: `risk_tolerance`, `colonize_min_habitability`, `scout_aggressiveness`, `defense_radius`, `attack_strength_ratio`.

**How each axis changes the planners**

| Axis high → | Research planner | Economy / production | Colonisation / exploration | Military / diplomacy | Events and Mystery Trader |
|---|---|---|---|---|---|
| **Research** | Higher research objective and planet `research` weight: more resources to research (budget % up to the sprint 25%), earlier SPRINT posture, TARGETED research toward named capabilities | Fewer ships and defenses per planet; labs/resources favoured over extra factories once colony needs are met | Settles fewer, better worlds (higher min hab, higher selectivity: Technologist 0.55) | Avoids fights unless the battle-sim odds are clearly good (attack ratio 1.35) | Values trader research rewards highly and sends freighters to intercept |
| **Expansion** | Favours propulsion, construction, electronics and biotechnology (drives, hulls, scanners, terraforming) | Builds colony ships and freighters early; colony pipeline cap used fully | Settles marginal worlds (min hab 30), longer scout routes (scout 1.45, scout aggressiveness 0.85), wider support network | Defensive; attacks only with a big edge (attack ratio 1.45) | Treats comets that improve worlds as new colony targets |
| **Aggression** | Favours weapons, energy, construction (beams, torpedoes, armor, hulls); MILITARY_EMERGENCY posture sooner | More ships and planetary defenses; war fleets before extra industry | Keeps a compact empire (lower expand, defend radius 130) | Lower attack ratio (0.95), higher risk tolerance, earlier invasions and bombing, declares enemy sooner; defends more | Uses MT weapon and armor parts as design targets |

Low values do the opposite along the same curve. The strategic phase still moves every persona through opening, contact, consolidation and so on; the persona tilts the phase weights.

**Lobby UI and API**
- In the game lobby (hosted, §9) and the Drive host setup (§19), each seat row has a **Controller** choice: Human / AI / Open. For AI, a **Persona** dropdown: Balanced, Researcher (Technologist), Expander (Expansionist), Warmonger (Militarist), Industrialist, Random, Custom.
- **Custom** opens three sliders, **Research**, **Expansion**, **Aggression** (0–100, step 5), and a collapsed "Research field weights" panel with 8 sliders (0.0–3.0, default 1.0). Picking a preset fills the sliders with its axis values; moving a slider switches the choice to Custom.
- Hosted API: `PUT /games/{id}/seats/{num}` body `{ kind: "ai", persona: AiPersona, raceId }`. `POST /games` accepts `seats: [{ kind, persona?, raceId? }]`. `GET /games/{id}` returns each seat's `kind` and, for AI seats, its persona **choice label** only (not the resolved Random preset) to non-host players (ASSUMPTION).
- Drive mode: the manifest lists each seat's persona choice and resolved persona in the **host-only** area, and the runner applies it when it plays AI seats.
- Validation: axes are integers 0..100; field weights 0.0..3.0; `resolvedPreset` is server/runner-set and rejected if sent by a client.

#### 12.3.3 Persona tests in CI

- **Unit** (`ai/test/persona.test.ts`, porting stars-ai `tests/test_personas.py`): `personaFromName` resolves all five names case-insensitively; each preset's weights equal the stars-ai tables; custom with the pole axes reproduces the pole persona's weights within 0.001; Balanced axes reproduce Balanced; Random resolves the same way for the same seed; explicit goals still override personas (stars-ai tests).
- **AI-vs-AI persona runs** (`npm run soak:personas`): small map, 4 AI seats, all with the **same race** (so the race doesn't drive the result), personas **Technologist, Expansionist, Militarist, Balanced**. Games are mirrored: the four personas rotate through the four starting positions, 2 rotations in CI (8 games), 4 rotations nightly (16 games). Run to **year 2450** (N = 50).
- **Metrics** per seat at year 2450: `techTotal` = sum of the 8 research field levels; `planets` = owned planets; `aggression` = battles the seat started as attacker + planets it invaded or bombed.
- **Pass rules** (CI, on the mean over all games and rotations):
  1. Technologist has the highest `techTotal` of the four personas, and at least 10% above Balanced.
  2. Expansionist has the most `planets`, and at least 15% above Balanced.
  3. Militarist has the highest `aggression` score.
  4. Every persona still plays competently: each has ≥ 3 planets and no rejected ops.
- The run writes a table (persona × metric × mean/median) to the test artifact and the PR body. Thresholds are in `ai/config/persona-tests.json` [NEW] so they can be tuned without code changes. If a rule fails, the PR reports the table rather than loosening the rule silently.

### 12.4 Worker loop
1. After each commit the backend inserts `jobs(kind="aiTurn", gameId, seat, year)` for every AI seat. Human seats are never played by the AI (Jason, t75u). In Drive mode the runner does the same after writing turn files (§19.9).
2. `ai-worker` claims jobs (`FOR UPDATE SKIP LOCKED`), concurrency `AI_WORKER_CONCURRENCY` (default 4).
3. It mints or uses the seat token (Drive: reads the AI seat's turn file) and loads the view (`GET /view?include=derived`), research and designs. It runs the pipeline, `PUT /orders` (or `ops`), `POST /orders/validate`, drops rejected ops (one retry after removing them), `POST /orders/submit`, and then saves memory.
4. Metrics per turn: duration, ops proposed/accepted/rejected, budget hit, planner timings → `ai_turn_stats` (admin AI page).
5. A job not done within `turnBudgetMs × 3` is retried once, then an admin alert is raised. The game keeps waiting for that AI seat (no auto-filled orders), so the failure must be visible to the host.

---

## 13. Admin tool (`/admin`, role `admin`)

- **Games**: list/filter. Detail page: settings, seats, schedule, job history, resolution timings, snapshot size. Actions: pause/resume, force generate (only if no active human seat), turn the optional host-notice timeout on/off or extend it, change schedule, kick a seat, end game.
- **Snapshots**: download any year's `GameState` (gzip JSON), diff two years, **rollback** to year Y (deletes later snapshots/views/events, keeps an audit row; drafts are cleared), **regenerate** the last turn (same orders; proves determinism, and fixes a bad turn after a rules hot-fix if the host agrees), **replay check** (re-run from `initial_snapshot` + stored orders and compare hashes per year).
- **Rules**: list rules bundles and which games use them, migrate a game to a newer bundle (records a `rulesMigrated` event), and links to the existing tech editor (`FEATURE_TECH_EDITOR`) and the [SPEC-SD] Phase 9 hull/starter editors.
- **Accounts**: list, disable, reset password, grant admin, revoke tokens.
- **AI**: worker health, queue depth, per-seat turn stats, decision traces, and a "run AI turn now" button.
- **Jobs**: queue, failures, retry.
- **Flags**: `FEATURE_*` toggles (runtime-safe ones only).
- **Audit log** of every admin action.
- **God view** (read-only full map of a game) only for admins, and only when the game is finished or the admin is not a player in it. Logged.

---

## 14. Performance budgets [NEW]
- Turn generation: small/16 players ≤ 2 s, medium ≤ 5 s, large/24 ≤ 10 s, huge/30 ≤ 20 s at year 2500 in a soak game, on one 2-vCPU machine. Scanning and battles use a uniform spatial grid (cell = 50 ly) over planets/fleets/minefields, since a huge map has ~5,300–5,700 planets.
- `GET /view` p95 ≤ 150 ms (served from the precomputed `player_views`). `POST /orders/ops` p95 ≤ 100 ms. `validate` with preview ≤ 500 ms.
- Snapshot ≤ 5 MB gzip at huge/year 2500.

---

## 15. Testing

### 15.1 Unit
Each §7 step and each formula module gets table tests with hand-computed numbers (Stars!/craig-stars values where we match them, marked [CS]). The same goes for each op validator (one accept and one reject per error code) and each PRT/LRT hook.

### 15.2 Golden turn fixtures
`engine/test/golden/turns/<name>/` contains `state.json`, `orders.json` (per player), `expected-state.json`, `expected-events.json`, and `expected-views/<num>.json`. At least 20 scenarios, built up across milestones: first turn of a 2-player small game; production with partial builds and auto items; research spillover + GR; HE growth cap; colonization race (two colonizers, one planet); movement with fuel-out; stargate overload; minefield hit; packet catch and hit; 3-way battle at a starbase; bombing + invasion; AR economy; IL transport breeding; scrap with UR; victory trigger; comet strike on an owned planet; mineral deposit; planetary change; Mystery Trader spawn, meeting with reward, meeting with too few minerals. `UPDATE_GOLDEN=1` rewrites them, and diffs must be reviewed in the PR (as with the battle goldens).

### 15.3 Determinism and fog-leak
- Every golden runs 3 times, plus once with shuffled array order in the input → identical JSON and hash.
- **Replay test**: `createGame` + N stored order sets reproduce the stored snapshot hashes.
- **Fog-leak property test**: for random states, mutate only player B's hidden data (things A cannot scan) → `projectView(state, A)` must stay byte-identical. Also mutate B's draft orders → A's view and status are unchanged except B's `submitted` flag.
- Purity and client-boundary tests extended to `engine/src/game` and `ai/`.

### 15.4 API
Contract tests (Ajv) on every route. Auth/permission matrix (non-seat, wrong seat, host, admin). Idempotency (replay, conflict). Concurrency (two last submits → one resolution). Optional-timeout job with a fake clock. All-in check: generation starts exactly when the last active seat submits, never before. Crash between orders commit and resolution → exactly one resolution on retry. Rate limits.

### 15.5 AI-vs-AI soak
- **CI** (`npm run soak:ci`, < 3 min): small map, 2 AIs (full strength, Balanced persona, different PRTs), 40 years, MemoryStore, in-process server. Asserts: no 5xx, 0 rejected AI ops (rejects fail the test with the validator message), each AI has ≥ 3 planets by 2420, turn gen p95 within budget, replay check passes.
- **Nightly** (GitHub Actions `schedule`, not a PR gate): medium, 8 AIs across all 5 PRTs and personas, 150 years; plus huge, 30 AIs, 60 years for perf. Uploads a summary artifact (scores per year, planets, tech, battles, timings, snapshot sizes). It fails on crash, a determinism mismatch, or a perf budget breach.
- A **balance report** (opt-in, `npm run soak:balance -- --games 50`) gives PRT win rates for Jason's tuning.
- **Persona runs** (`npm run soak:personas`, CI): §12.3.3. Technologist highest total tech, Expansionist most planets, Militarist highest aggression score, all compared with Balanced by year 2450.

### 15.7 Drive play-by-file mode
A fake Drive (`session/test/fake-drive.ts`) implements folders, files, revisions, sharing and change tokens in memory. Tests: §19.13 acceptance tests 1–10. One manual checklist run against a real Google test account covers the `drive.file` Picker grant and real sharing (recorded in the PR).

### 15.6 Web
Component tests where the repo has a runner by then. Otherwise Playwright smoke tests (added as a devDependency in M6: local game; M9 hosted: register → create race → create game vs 1 AI → submit 3 turns). Screenshots at 1280 and 1920 px in UI PRs.

---

## 16. Milestones (one PR each; split if a PR goes over ~1,500 changed lines of code, excluding fixtures)

Order (updated 2026-12-07): the pure engine, the basic screens and the AI come first, then the **Drive play-by-file mode** as the first multiplayer mode (with AI seats), then the **hosted server with accounts**. Old numbering (draft v1.0) is shown for reference.

| M | Branch | Contents | Depends on | Exit check | Was (v1.0) |
|---|---|---|---|---|---|
| **M0** | `cursor/engine-m0-docs` | Commit this spec, the prompt, `docs/game-engine-plan.md` (ASSUMPTION list), and an ADR addendum to `docs/game-platform-architecture.md` (ADR-003 SSE, ADR-004 PostgreSQL, superseded non-goals). Docs only | — | Docs render | M0 |
| **M1** | `cursor/engine-m1-contracts` | `contracts/src/game/*` types + JSON Schemas for settings (incl. `TurnSchedule` = all-in + optional timeout, `randomEvents` as per-kind rates incl. the Mystery Trader, §7.1 v1.3), state, orders (all §10.4 ops), view, events (incl. random-event and MT events), errors, **AI persona (§12.3.2)** and **file envelopes (§19.5)**. `openapi/v1.yaml` skeleton. `RaceJsonV2` + v1 upgrade (and the `profile.ts` min-1 fix). Schema tests: examples valid, bad examples rejected | M0 | CI green | M1 |
| **M2** | `cursor/engine-m2-universe-game` | Pure: `createUniverse` v2 (density, playerCount, positions, wormhole pairs and natural hazards by rate, v1 golden unchanged), rules bundle + `rulesVersion` hash, `game.config.json` (start values; random-event and MT constants live in `events.config.json`, §7.1 v1.3), `createGame` (§6). No server, no DB | M1 | Goldens for createGame | part of M3 |
| **M3** | `cursor/engine-m3-turn-economy` | Pure: op validation framework + temp ids, `generateTurn` skeleton with all §7 steps as explicit no-op stubs, then real: applyOrders (research, queues, planet settings), mining, production, research (wire `applyResearchTurn`), growth, scores, victory (score-based), death. **All-in check** as a pure helper `allSeatsIn(seats, orders)` (§5.3). Goldens 1–5 | M2 | Economy-only game advances 50 years in tests | part of M4 |
| **M4** | `cursor/engine-m4-fleets` | Player designs ([SPEC-SD] engine: needs SD Phase 2 merged, or stack on it), starter designs, ship/starbase building, waypoints (incl. `mysteryTrader` target), movement + fuel + engine damage, ram scoops, cargo load/unload/by-hand, colonize, split/merge/rename, scrap, route, refuel, repair, design delete with destroy; design caps 12/4 plus the Construction unlocks (v1.4, §4.8: `designCaps`). Route and production estimates | M3, SD P2 (P3 for the store semantics) | Goldens: colonization race, fuel-out, scrap | M5 |
| **M5** | `cursor/engine-m5-scan-fog` | Scanners, cloak, intel memory, `projectView` whitelist, `include=derived`, fog-leak property tests, per-year view history | M4 | Leak tests green | M6 |
| **M6** | `cursor/engine-m6-basic-screens` | Static web app with `GameSession` + `LocalTransport` (§19.2): race library (localStorage + export/import, Miniaturization/Planetary rows), New Game wizard with preview (reuse `MapCanvas`), local game setup with AI seat placeholders, game shell (top bar, players-in indicator, submit/unsubmit), fog-aware galaxy map, planet panel + production queue, research screen bound to the game. Turns generated in a browser Web Worker. No sign-in, no server | M5 | Playwright: create game, play 3 local turns | M8 (local part) |
| **M7** | `cursor/engine-m7-ai-baseline` | `ai` workspace, transport-neutral client (`GameSession`), world model, pipeline + budget at the single full strength, personas/phases/doctrine (§12.3.2), research/economy/colonize/explore/fleets/fuel/warp planners, design planner (basic), AI seats in local and Drive games, CI soak (2 AIs, 40 yrs), persona runs (§12.3.3) | M5, M6 | `soak:ci` green, 0 rejected ops, persona rules pass | M7 |
| **M8** | `cursor/engine-m8-drive-pbf` | **Play-by-file over Google Drive (§19)**: `drive.file` spike, Google sign-in, folder tree + sharing, join link + seat file, `DriveTransport`, envelopes + signing + master encryption, **Cloud Function runner (approved, least-privilege setup §19.14, `infra/gcp/setup.sh` + Jason's checklist)**; host-tab fallback, all-in generation, notifications (change detection + polling, optional Discord webhook), recovery rules, AI seat folders | M6, M7 | §19.13 acceptance tests | new |
| **M9** | `cursor/engine-m9-hosted-server` | Hosted server: Store interface, MemoryStore, PgStore + migrations, accounts (email/password or Google, §18), API tokens, `/api/v1` router, races CRUD, lobby endpoints, order draft endpoints, scheduler + generation job + resolution transaction (§5.3–5.4), `/status`, SSE, `HttpTransport` for the web app, per-year `player_views`, AI worker + jobs + `ai_memory`, Dockerfile, docker-compose | M8, M7 | API tests on both stores; web plays a hosted game | M2 + server parts of M3/M4 |
| **M10** | `cursor/engine-m10-web-fleets` | Fleet panel, waypoint editor with estimates, cargo dialog, split/merge, designer in game mode (shows current caps and the next Construction unlock), battle plans in game, reports tables, messages, scores, turn history. **First full human-playable build** in both Drive and hosted modes | M6, M4, SD P4 | Playwright: 3 turns vs AI | M9 |
| **M11** | `cursor/engine-m11-combat` | Battle P8 (step 21), bombing, invasion/ground combat, starbase defense, relations, battle reports + viewer links, battle-sim tool, tech gain per Q11 | M4, M5 | Goldens: 3-way battle, bomb + invade | M10 |
| **M12** | `cursor/engine-m12-space-mechanics` | Minefields (lay, decay, sweep, hit, detonate, speed trap), mineral packets + mass drivers, stargates, wormholes (jiggle/degrade/jump), salvage | M11 | Goldens for each | M11 |
| **M13** | `cursor/engine-m13-events-trader` | Terraforming (queue, auto, IL orbital/remote, permaform/instaform), remote mining (incl. AR), alchemy, the IL env-improvement roll. **Random events (§7.1 v1.3) and Mystery Trader (§7.2) are built by the steps R1 to R14 of `random-events-grok-build-prompt.md`** (per-kind rates, hazards, wormholes, collision, artifacts, mineral discovery, map layers, AI awareness); R1, R2 and R12 can start before M13 | M12 | Goldens for each event and MT case | M12 |
| **M14** | `cursor/engine-m14-race-rules` | PRT/LRT audit: every package item and LRT has a hook and a test (HE growth/cap/resistance/mini colony, AR, JoAT stargates/pen scouts/+20% pop, IL list, WM list, all 17 LRTs). Generated coverage checklist in CI | M13 | Checklist 100% | M13 |
| **M15** | `cursor/engine-m15-ai-full` | AI military/combat doctrine with battle-sim, invasion, full battle plans, packets, stargates, minefields, diplomacy, counter-design, MT and random-event reactions, decision traces (no caretaker mode: missing humans pause the game, Jason t75u), persona tuning. Nightly soak workflow | M14, M7 | Nightly soak passes; persona rules (§12.3.3) pass over 16 games | M14 |
| **M16** | `cursor/engine-m16-admin` | Admin pages + API (§13): rollback, regenerate, replay check, rules migrate, accounts, AI, jobs, flags, audit. Legacy demo routes moved behind flags. Host tools for Drive games (pause/resume, re-share, reconnect runner) | M11, M9 | Admin API tests; rollback/replay goldens | M15 |
| **M17** | `cursor/engine-m17-deploy` | Production config, Fly.io (or chosen host) manifests, static hosting for the Drive mode app, runner deploy docs, migrations on deploy, backups doc, log/metrics, perf run against §14 budgets, `docs/operations.md` | M16 | Staging deploy runs a 2-AI game for 100 turns; Drive test game runs 5 turns unattended | M16 |

Ship designer phases 2–4 and battle phase P8 stay on their own spec tracks. M4 and M11 consume them (stack if they are not merged yet). Do not duplicate them.

Why this order: M6 gives a static client with the engine in the browser, which §19 needs. M7's AI is transport-neutral, so it plays in local, Drive and later hosted games. M8 makes the client multiplayer through Drive before any server exists, with AI seats working there. M9 adds the hosted server and accounts and reuses the screens and the AI unchanged.

---

## 17. Assumptions (defaults used so work is not blocked)

1. PostgreSQL 16 + `pg`; MemoryStore for tests/dev (ADR-004).
2. SSE + polling instead of WebSockets (ADR-003).
3. Email/password with scrypt, cookie sessions, bearer API tokens. No email sending in v1.
4. Fly.io as the default host, behind one Docker image.
5. AI in TypeScript as the `@jason-stars/ai` workspace, API-only. The Python stars-ai stays as it is.
6. Year starts at 2400. Turns generate when all active seats have submitted (Jason, t72u). Optional per-game timeout off by default (24 h when turned on); it only notifies the host.
7. No AI takeover (Jason, t75u): a missing human pauses the game until they submit. No orders are auto-filled for anyone. Resigned or kicked seats become inactive and their empires stay idle with standing orders.
8. Default relations: humans enemy to all. AI-to-AI neutral, or friend with `computerAlliances`.
9. Victory defaults per §5.6, with tech scaled to 35 in 4 fields.
10. Miniaturization/Planetary starting level 1 and normal cost until the wizard supports them.
11. Density factors, wormhole counts, start values, AI strength numbers, persona axis values and persona-test thresholds are placeholders in config.
12. Universe v2 keeps v1 output for `density: normal` and `playerCount = cap`.
13. Battle spec Q6–Q11 defaults as in the battle prompt (256-token cap, keep the dump penalty, the 7 templates, retreaters just leave, tech gain hook only until Q11 is answered).
14. The AI is always full strength and fair: no economic bonuses, no hidden information (our reading of Jason's "always be hard").
15. Random events and Mystery Trader are on by default (Jason, t72u); since v1.3 each event kind has a rate and the default is Medium for every kind (§7.1). MT parts stay researchable as on `main`, and still need their normal tech levels to be used in a design, even when a trader gave them (Jason, t75u).
16. Ancient artifacts placed on unowned planets at game creation (a craig-stars random event) are not included. v1.3 adds a separate artifact discovery on first-ever colonization (§7.1).
17. Players are not told which preset a Random persona resolved to; non-hosts see only the persona label of AI seats.
18. Drive mode runner: Google Cloud Functions 2nd gen (Node 22), approved by Jason (t75u), with the host-tab mode as a fallback. Least-privilege setup in §19.14: own project, runtime service account with only per-secret Secret Manager access, Drive access through the host's `drive.file` refresh token, private function, internal-only ingress with Scheduler polling every 5 minutes, max instances 1, $1 budget alert. Email/Discord notifications off by default.

---

## 18. Open questions for Jason

1. **Database (ADR-004)**: OK to adopt PostgreSQL?
2. **Realtime (ADR-003)**: OK with SSE + polling instead of WebSockets?
3. **Hosting**: Fly.io as default, or do you have a host/domain in mind (Render, Railway, Azure, your own box)? Is there a monthly budget?
4. **Accounts**: email + password enough for v1, or do you want Google/Discord/GitHub sign-in?
5. **Victory defaults**: Stars! set with tech at 35 in 4 fields (scaled from 22/26)? Any you want off?
6. **Default relations** (battle Q7): humans start as enemies of everyone? Do AIs ally each other only with the setting on?
7. **Universe density/positions**: OK to add density and player-position settings to your clustered generator (normal = today's output)? Wormholes in v1?
8. **stars-ai**: OK that the in-game AI is a TypeScript port inside Jason-Stars-, with an optional later Python adapter PR in the stars-ai repo so the original AI can also play via the API?
9. **Ram scoops and hull size — conflict to resolve.** My notes from you (2026-12-04) say ram scoops are *banned on Cruiser-size and smaller* hulls. The merged scale42 data (`README.md`, ram scoops `minHullSizeRank: 3`) *allows* them on Cruiser and larger, and gives small/medium hulls the Pathfinder Drive. Which one is right? If ram scoops should be Large+ only, the fix is `minHullSizeRank: 4` (a separate data PR). A related check: the same notes put Quick Jump 5 at about Propulsion 3–4, but the merged data has it at Propulsion 2. Keep 2?
10. **Miniaturization and Planetary in the race wizard**: should players set cost rates and starting levels for the two new fields, and does each PRT have a starting level for them?
11. **Battle open items Q6, Q8–Q11** (token cap, dump penalty, plan templates, forced retreat, tech gain from battle) are still waiting. Especially Q11: should battles give tech?
12. **Designer open items** (race modifiers on design stats, pictures per hull, rename semantics, copying sandbox designs into a game).
13. **Game size limits**: the clustered generator gives ~800–925 planets on a small map and ~5,300–5,700 on huge (Stars! small has far fewer). Keep that density as "normal"?
14. **AI strength reading** (note): we read "the AI should always be hard" as *full strength, fair play*: no economic bonuses and no hidden information. Tell us if you meant something else.
15. **Drive `drive.file` scope**: the M8 spike checks whether players can read host-written files by id after one Picker grant. If not, is the restricted `drive` scope (Google verification) acceptable?
16. **Personas**: OK to keep the stars-ai preset names (Balanced, Expansionist, Industrialist, Technologist, Militarist) with the lobby labels Expander / Researcher / Warmonger, and to hide the resolved Random persona from players?

---

## 19. Play-by-file over Google Drive (first multiplayer mode)

Added 2026-12-07 from Jason's added scope: a **play-by-file** multiplayer mode over Google Drive, delivered early, right after the core turn pipeline and the basic game screens exist, and **before** the full hosted server with accounts. It is the first way several people play together online. The hosted server (§3–§5, §10) comes later and reuses the same engine, schemas and screens.

### 19.1 Principles
1. **One engine.** The same pure TypeScript turn engine (`createGame`, `validateOps`, `generateTurn`, `projectView`) runs in the browser and in the runner. The client is a **static web page** (Vite build on any static host, e.g. GitHub Pages). No game server, no database, no accounts of our own.
2. **Same documents as the API.** Turn files, orders files and the master snapshot use the contracts schemas from §4 and §10 (`PlayerView`, `TurnOrders`, `GameState`, `GameSettings`, `GameEvent`). A file is just an API document wrapped in a small signed envelope. Moving a game to the hosted server later is an import, not a conversion.
3. **Same turn rule.** The next turn is generated **as soon as every active seat's orders are in** (§5.3). The optional per-game timeout works here too, if the runner is unattended (see §19.6).
4. **Fog of war by construction.** Each player only ever receives their own `PlayerView`. The master `GameState` is never written where a player can read it.
5. **Transport-neutral core.** The game logic talks to a `GameTransport` interface, not to Drive. Drive is the first transport; the hosted HTTP API and a later Discord transport plug into the same interface.

### 19.2 Components
```text
Static web app (browser)                         Google Drive
┌───────────────────────────┐                   ┌─────────────────────────────────────┐
│ UI screens (§9, reused)   │  Google OAuth     │ Jason-Stars!/<game>/                 │
│ GameSession (drafts,      │  (drive.file)     │   players/p<num>-<name>/  ◄─shared   │
│   submit, turn display)   │ ───────────────►  │     with that player only           │
│ engine (pure TS, worker)  │                   │   <host private>/ master, history,  │
│ transport/                │                   │     keys (never shared)             │
│   LocalTransport (solo)   │                   └─────────────────────────────────────┘
│   DriveTransport          │                                  ▲
│   HttpTransport (later)   │                   Runner (§19.6): serverless, holds master
│   DiscordTransport (later)│                   and generates turns unattended
└───────────────────────────┘
```
- **`GameSession`** (in `web/src/game/session/`) is the client-side controller the screens use. It exposes the same operations as the Play endpoints in §10.2 (`getView`, `getStatus`, `getOrders`, `putOrders`, `appendOps`, `validate`, `submit`, `unsubmit`, `getMessages`, `getBattles`, `getScores`, `onChange`). For the hosted server it is backed by `HttpTransport`; in Drive mode by `DriveTransport`. The screens don't know which one they use.
- **`GameTransport`** interface:
  ```ts
  interface GameTransport {
    kind: "local" | "drive" | "http" | "discord";
    loadTurnFile(seat: number): Promise<TurnFileEnvelope | null>;     // latest turn for this seat
    uploadOrders(seat: number, orders: OrdersFileEnvelope): Promise<UploadReceipt>;
    listOrders(year: number): Promise<OrdersFileEnvelope[]>;          // runner/host only
    watch(cb: (change: TransportChange) => void): () => void;         // change detection
    writeTurnFiles(year: number, files: TurnFileEnvelope[]): Promise<void>; // runner only
  }
  ```

### 19.3 Sign-in and Drive scope
- Host and players **sign in with Google** using Google Identity Services (OAuth 2.0 token client) in the browser.
- **Scope: `https://www.googleapis.com/auth/drive.file`** (non-sensitive, per-file access), plus `openid email` to know who is who. No full-Drive scope.
- **The catch with `drive.file`:** access is per user and per file. The app can open files *this user created through the app* or files the user *picked in the Google Picker*. A folder the host shares with a player is **not** visible to the app under the player's token until the player picks it (Google Drive API scope guide; Google developer forum, Oct 2026). Picking a folder also does not reliably grant files that someone else later adds to it.
- **Solution: a seat token file with unguessable ids.** When the host creates the game, the host's client creates one file per player in that player's folder, `seat-p<num>.json`, holding that player's **seat token** (a random 256-bit value), the folder id, and the **file ids** of the player's stable turn and orders files. Because the Drive file ids are unguessable and the app knows them, the player's client reads and writes those files **by id**, and only needs one Picker grant:
  1. The host sends each player a **join link**: `https://<app>/drive/join#folder=<folderId>&seat=<seatFileId>` (ids in the URL fragment, so they aren't sent to the static host).
  2. The player opens the link, signs in, and the app opens the **Google Picker pre-targeted at `seatFileId`** (`DocsView.setFileIds`). One click grants the app access to that file.
  3. The player's client reads the seat token and file ids from it, and from then on works by id.
  - **Spike first (M8 task 1).** Confirm in a real Drive test that `drive.file` lets a player read and overwrite app-created files in a folder shared with them when the ids are known. If it doesn't, the fallback is the restricted `drive` scope, which needs Google verification and a security assessment for a public app. Report the result in the PR and stop for Jason if the fallback is needed.

### 19.4 Drive folder layout
```text
Jason-Stars! Games/                         (host's Drive, created by the app)
└── <Game name> [<gameId>]/                  host + runner only (never shared)
    ├── master/
    │   ├── master-<year>.state.json         GameState snapshot, encrypted (§19.8)
    │   ├── initial.state.json
    │   ├── rules-bundle.json                pinned rules bundle (rulesVersion)
    │   ├── resolutions.json                 log of generated turns: year, stateVersion, input hashes, output hash
    │   └── keys/                            runner key material (§19.8)
    ├── players/
    │   ├── p1-<name>/                       shared with player 1 only (writer on their orders file)
    │   │   ├── seat-p1.json                 seat token, folder id, file ids (join link target)
    │   │   ├── turn-p1.json                 latest turn file (stable id, overwritten each year)
    │   │   ├── orders-p1-<year>.json        orders for each year (new file per year)
    │   │   └── history/turn-p1-<year>.json  earlier turns (for turn history)
    │   └── p2-…/
    └── public/
        └── game-status.json                 shared read-only with all players: year, who has submitted, settings summary
```
- The host's client creates the folders and files. It shares each `players/p<num>-…/` folder with that player's Google account only (`permissions.create`, role `writer` so the player can create order files), and `public/game-status.json` with all players (role `reader`). Drive sharing sends Google's own notification email to each player, with the join link added by the host out of band or in the share message.
- **AI seats** get a `players/p<num>-ai/` folder that is **not shared** with anyone. The runner plays those seats (§19.9).
- The **master** stays in the host's private area. With the serverless runner (§19.6) the master is encrypted with a key only the runner has, so the host cannot read it either.

### 19.5 File formats, versioning, rules pinning
Every file is an envelope around a contracts document:
```ts
type FileEnvelope<T> = {
  schema: "jsFile"; schemaVersion: 1;                  // envelope version
  kind: "turn" | "orders" | "master" | "seat" | "status" | "rules" | "resolutions";
  gameId: string; year: number; stateVersion: number;
  seat?: number;                                       // for turn/orders/seat files
  seatTokenHash?: string;                              // orders files: SHA-256 of the seat token (§19.8)
  rulesVersion: string;                                // pinned rules bundle hash (§3.3)
  engineVersion: string;
  revision: number;                                    // increases on every rewrite of the same file
  writtenAt?: string;                                  // informational only; never used for game logic
  bodyHash: string;                                    // "sha256:" + SHA-256 of canonical JSON of body
  signature: { alg: "Ed25519"; keyId: string; value: string } | null;
  body: T;
};
type TurnFileEnvelope   = FileEnvelope<PlayerView>;    // exactly the API's PlayerView (§10.3)
type OrdersFileEnvelope = FileEnvelope<TurnOrders>;    // exactly the API's TurnOrders (§4.10)
type MasterEnvelope     = FileEnvelope<GameState>;     // exactly the API's GameState (§4.5)
```
- **Versioning**: `schemaVersion` on the envelope and inside each body. Readers accept the current version and the previous one; unknown newer versions show "Update the app to open this game". Additive fields are fine; breaking changes bump the version. Files are canonical JSON (sorted keys, no insignificant whitespace) so hashes are stable. Gzip is optional (`Content-Encoding` is not available on Drive uploads in a portable way, so large huge-map masters may be stored as `.json.gz` with the extension recorded in the envelope).
- **Rules pinning**: `rules-bundle.json` is stored with the game and `rulesVersion` is in every envelope. The runner refuses to generate if its engine's bundle hash differs from the pinned one (it shows "engine update needed"). A game never changes rules mid-way, exactly as on the server (§3.3).
- **Seat binding**: an orders file is accepted only if `seat`, the folder it sits in, and the seat token (stored hashed in the seat file and repeated in the orders envelope as `seatTokenHash`) all match.

### 19.6 Where turns are generated: host tab vs serverless runner
Both follow the same rule: generate when every active seat's orders file for the open year is present and valid.

| | (a) Host's browser tab | (b) Serverless runner |
|---|---|---|
| How it runs | The host keeps the game page open. It polls the player folders, and when all orders are in it loads the master, runs `generateTurn` in a Web Worker, and writes each player's turn file. | A small runner (Google Apps Script or a Cloud Function) is triggered by time or Drive changes, checks the folders, runs `generateTurn`, and writes the turn files. |
| Unattended | **No.** If the host's tab or computer is closed or asleep, turns wait. | **Yes.** Runs on schedule without anyone online. |
| Host peeking at hidden info | **Yes.** The master must be readable by the host's browser, so a curious host can read every player's data. | **No**, if the master is encrypted with a key held only by the runner (Cloud Function secret / Apps Script script properties of a runner-owned project). |
| Runs the TypeScript engine as-is | Yes (browser bundle). | **Cloud Function (Node 22)**: yes, same bundle. **Apps Script**: mostly, but it is its own V8 runtime with quotas (6-minute execution limit, limited libraries); the engine would need a bundle without Node APIs and careful size limits. |
| AI seats | Runs in the host's tab; also stops when the tab closes. | Runs in the runner with the same AI code. |
| Optional host-notice timeout (§5.3) | Only while the tab is open. | Works. |
| Setup cost | None beyond Drive. | Its own Google Cloud project with billing enabled (§19.14), and a one-time "Connect runner" by the host. |
| Cost | Free. | Free tier is enough for a few games (ASSUMPTION). |

**Decision (Jason, t75u): (b), a serverless runner on Google Cloud Functions (Node 22, 2nd gen), approved.** It is the default because it runs unattended and keeps the host from peeking, and it runs the same TypeScript engine and AI bundle without porting. Use **(a) as a development and fallback mode** ("Generate turn now" in the host's page), e.g. for testing or if nobody wants a Cloud project. Apps Script is not used.

**Runner identity and Drive scope**: see the least-privilege setup in §19.14. In short, the runner uses the **host's OAuth refresh token** (scope `drive.file`) stored in Secret Manager, so it can reach the game folders the host's client created. The function's own runtime service account has no Drive access.

**Triggers**:
- **Time trigger**: Cloud Scheduler calls the runner every 1–5 minutes [NEW]; it checks each active game.
- **Drive change trigger** (optional): Drive push notifications (`changes.watch`) to the runner for faster generation. Polling alone is enough.
- Generation is **idempotent**: `resolutions.json` records `(year, fromStateVersion)`. If two triggers race, the second sees the resolution and stops (Drive has no transactions, so the runner also writes a lock file `master/lock.json` with a timestamp and uses Drive revision checks, `If-Match` on the revision, to avoid double writes).

### 19.7 Turn flow
1. **Create game** (host): settings (§4.3, including `randomEvents` per-kind rates, schedule), seats (human with Google email, AI with persona §12.3, open), races. The host's client draws the seed, runs `createGame` in the browser, stores the encrypted master and rules bundle, creates player folders, writes each player's first turn file (`PlayerView` for year 2400), seat file and `game-status.json`, and shares them.
2. **Play** (player): the player's client opens the join link once (§19.3), then loads `turn-p<num>.json` automatically and shows it in the game screens. All orders go into a local draft (IndexedDB), validated locally with the same `validateOps` the server uses (the rules bundle is loaded from `rules-bundle.json`; for `drive.file`, the rules bundle is copied into each player folder as read-only).
3. **Submit**: "Submit turn" uploads `orders-p<num>-<year>.json` with `submitted: true`. "Unsubmit" uploads a new revision with `submitted: false`. Each upload is a new Drive revision of that year's orders file.
4. **Detect all-in**: the runner lists the orders files for the open year. A seat counts as in if its latest valid revision has `submitted: true`. AI seats are played by the runner (§19.9). When all active seats are in, generate. If an active human has not submitted, nothing is generated: the game waits (§5.3), and if the optional timeout is on and has passed, the runner writes a host notice into `game-status.json`.
5. **Generate**: load and decrypt the master, check the rules hash, collect orders (invalid ops are skipped with `orderSkipped`, as in §7 step 0), run `generateTurn`, write the new encrypted master and history, write each seat's new `turn-p<num>.json` (stable id, overwritten; the old one is copied to `history/`), update `game-status.json`, append `resolutions.json`, send notifications (§19.10).
6. **Notify players**: each player's client notices the new turn file (§19.10) and loads it.

### 19.8 Tamper detection and signing
- **Runner signing key**: an Ed25519 key pair per game (WebCrypto supports Ed25519 in current browsers and Node 22). The private key is held by the runner; the public key is in each seat file. Every file the runner writes (turn files, status, resolutions, master) is signed over `bodyHash` and the envelope header. Clients verify signatures and show "This file was not written by the game runner" if verification fails.
- **Orders integrity**: orders files carry `bodyHash` and `seatTokenHash`. A player can only change their own orders (they only have write access to their own folder), and every op is validated by the engine at generation. Changing another player's files requires Drive access they don't have.
- **Master encryption**: AES-GCM with a key held only by the runner. The host can delete or roll back files in their Drive but cannot read the master. Rollback detection: `resolutions.json` is a hash chain (`prevHash`), and clients compare the chain head they last saw; the runner also keeps the chain head in its own storage.
- **Host-tab mode (a)**: the host's browser holds the keys, so signing only protects against other players; it cannot stop the host from peeking. Say so in the host UI.

### 19.9 AI seats in Drive mode
- The runner plays every AI seat after writing the new turn files. It builds the AI's input from that seat's `PlayerView` (the same document written to its folder), runs the `@jason-stars/ai` pipeline at full strength with the seat's persona (§12.3), and writes `orders-p<num>-<year>.json` with `submitted: true` into the AI seat's unshared folder.
- AI memory (`ai_memory`) is stored encrypted next to the master, keyed by year.
- In host-tab mode, the host's tab runs the AI the same way.
- A human seat is never switched to AI (Jason, t75u). If the player resigns or the host kicks them, the seat stops being active and its empire is idle with standing orders (§5.5).

### 19.10 Notifications
- **In the app**: each player's client watches its folder with Drive **change detection** (`changes.getStartPageToken` / `changes.list`, filtered to the known file ids) plus **polling** every 60 s [NEW] while the tab is open, and reloads the turn file when `stateVersion` increases. The top bar shows "New turn: 2413" and the submitted-players indicator from `game-status.json`.
- **Browser notification** (optional, Notification API) when a new turn arrives while the tab is in the background.
- **Optional email or Discord webhook**: configured per game by the host. The runner posts "Turn 2413 is ready for <game>" to a Discord webhook URL, or sends email through a mail provider. Neither includes game data. Email needs a sending provider (none in v1 of the hosted server either, §17); Discord webhooks need only a URL. Both are off by default (ASSUMPTION).

### 19.11 Missed, duplicate and conflicting uploads
- **Missed upload** (a player never submits): the game waits until they submit (Jason, t75u). No AI takes over and no orders are auto-filled. The host can see who is missing in `game-status.json`. With the optional timeout on, the runner tells the host after `timeout.hours`, and still waits. If the player resigns or the host kicks them, the seat stops being active (§5.5) and the turn generates once every remaining active seat is in.
- **Duplicate upload** (same orders uploaded twice, or retries after a network error): the orders file for a year has one stable id; re-uploading creates a new revision with the same content. The runner uses the **latest revision** and ignores identical `bodyHash`es. No double counting.
- **Conflicting revisions** (player submits from two devices): latest revision wins; the client shows "Your orders were changed on another device at <time>" when the revision it loaded is older than the current one.
- **Stale orders** (`year` or `expectedStateVersion` behind the current turn): rejected with an `orderSkipped`/`turnClosed` note in that player's next turn file.
- **Orders uploaded after generation**: ignored; the next turn file tells the player their orders arrived late.
- **Partial write / crash during generation**: the runner writes new files first (master, turn files), then `resolutions.json` last. On restart, if the resolution is missing, it re-runs; deterministic output means the rewritten files are identical. Clients ignore turn files whose `stateVersion` is below the last seen.
- **Player removed from sharing**: the host re-shares; the player's client shows "No access to your game folder" with the join link.

### 19.12 Later: hosted server and Discord
- **Hosted server**: `HttpTransport` implements `GameTransport` over `/api/v1`. The Drive runner can export a game (master history + orders) for import into the hosted server, which replays it and checks hashes (same replay check as §13). Accounts: Google sign-in used here can become a hosted login option (§18 accounts question).
- **Discord transport** (later): `DiscordTransport` would post each player's turn file as an attachment in a private thread per player and read orders files posted back, with the same envelopes and signatures. Not designed further now; the interface leaves room for it.

### 19.13 Acceptance tests (M8)
1. **Static build**: `npm run build` produces a static site with the engine and AI bundled for the browser; no Node-only imports (client-boundary test extended).
2. **Sign-in**: Google sign-in with `drive.file` only (scope list asserted in a test of the auth config).
3. **Folder setup**: host creates the folder tree; each player folder is shared with only that player; the master area is shared with nobody (checked against a fake Drive in unit tests, and once against a real test Drive in a manual checklist).
4. **Join**: a player opens the join link, grants the seat file once in the Picker, and the turn file loads automatically.
5. **Submit and generate**: in a 3-seat test game (2 humans + 1 AI) on the fake Drive, after both humans submit, the runner plays the AI and generates exactly one new turn; each player's folder gets the new turn file; replays give identical hashes.
6. **Fog**: a player's folder never contains another seat's view or the master; a property test scans every file written under `players/` for hidden fields.
7. **Tamper**: a modified turn file fails signature verification; an orders file with a wrong seat token is rejected.
8. **Duplicates and conflicts**: duplicate uploads and two-device submits resolve as in §19.11.
9. **Rules pinning**: a runner with a different rules bundle refuses to generate.
10. **Notifications**: polling/change detection picks up a new turn within the polling interval (fake clock); optional Discord webhook posts when configured (mocked).
11. **Missing human pauses**: with one human not submitted, repeated runner polls generate nothing; with the optional timeout on and passed, the host notice appears and still nothing is generated.
12. **Least privilege**: `infra/gcp/setup.sh` is idempotent (a dry run or second run changes nothing); a test of the IAM policy shows the runtime service account has no project-level roles and only per-secret accessor bindings; the deployed function rejects unauthenticated calls.
13. **Spike result recorded**: the PR documents the spike result for `drive.file` (§19.3).

### 19.14 Least-privilege runner setup on Google Cloud (Jason, t75u: Cloud Function approved, permissions as small as possible)

**Principle.** The Drive runner runs as its own dedicated service account. That account gets **no project-level roles at all**; it only gets Secret Manager accessor on the individual secrets it needs. Drive access comes from the **host's** OAuth grant under `drive.file`, not from a service account with Drive scope.

#### 19.14.1 Project and APIs
- **Its own Google Cloud project**, e.g. `jason-stars-runner` (a separate project keeps its permissions, budget and logs away from anything else).
- **Billing must be enabled** on the project, even to use the free tier. Google requires a billing account for Cloud Functions (2nd gen, which runs on Cloud Run).
- APIs to enable (nothing else): `run.googleapis.com` (2nd gen functions), `cloudbuild.googleapis.com` and `artifactregistry.googleapis.com` (build on deploy), `cloudfunctions.googleapis.com`, `cloudscheduler.googleapis.com`, `secretmanager.googleapis.com`, `drive.googleapis.com`, `billingbudgets.googleapis.com`, `logging.googleapis.com`.

#### 19.14.2 Identities
| Identity | Used for | Permissions |
|---|---|---|
| **Runtime service account** `js-runner@<project>.iam.gserviceaccount.com` | The function runs as this account | `roles/secretmanager.secretAccessor` **on each needed secret only** (resource-level binding, not project level). Optional: `roles/logging.logWriter` is not needed; Cloud Run writes logs for the service by default. **No** Drive, Storage, Editor, Owner or other project roles. |
| **Scheduler caller** `js-scheduler@<project>.iam.gserviceaccount.com` | Cloud Scheduler calls the function | `roles/run.invoker` **on the runner service only**. |
| **Deployer** (Jason's own Google account) | Runs `infra/gcp/setup.sh` and deploys | Owner of this project only. Not used at runtime. |
| **Drive push notifications** (optional) | Drive calls the function when files change | Uses a channel token checked by the runner; no IAM role. |

- The default Compute Engine service account is **not** used. The setup script removes any project-level roles it has, if the org policy allows.

#### 19.14.3 OAuth consent screen and clients
- Google Auth Platform → **Audience: External**, publishing status **In production** (see token lifetime below).
- **Scopes: only** `https://www.googleapis.com/auth/drive.file`, plus `openid` and `email` to know which Google account signed in. No other scopes.
- `drive.file` is non-sensitive, so no restricted-scope verification or security assessment is needed. An unverified app may show Google's "unverified app" screen, which users pass with Advanced → Continue, and is capped at 100 users. Fine for a friends game.
- Two OAuth clients:
  - **Web client** for the static page (browser sign-in with Google Identity Services token client). Authorised JavaScript origins: the static host URL.
  - **Web client for the runner** (server-side code flow) with redirect URI `https://<runner-url>/oauth/callback`, used only once by the host to grant offline access. Its client secret is stored in Secret Manager.
- **Refresh-token lifetime:** while an External app is in **Testing**, refresh tokens expire after **7 days**. Publish the app to **In production** so the token lasts until revoked, or until unused for 6 months. The runner uses it every few minutes, so the 6-month rule doesn't apply.

#### 19.14.4 How the function reaches the game folders: host refresh token vs service account
| | **Preferred: host's refresh token** (scope `drive.file`) | Alternative: service account with Drive access |
|---|---|---|
| How it works | The host clicks "Connect runner" once. The host's page runs the OAuth code flow with `access_type=offline` and scope `drive.file`. The runner's `/oauth/callback` exchanges the code and stores the refresh token in Secret Manager (`js-host-drive-refresh-token`). The function exchanges it for access tokens when it runs. | A service account is given access to the game folders. A service account has no Drive storage of its own, and `drive.file` only covers files that account created. To read and write files the host created it needs the full `drive` scope through domain-wide delegation, or the host must share each folder with it and grant per-file access. |
| Scope | `drive.file`: only files the app created or the host picked. | Usually the restricted full-Drive scope, or a fragile per-folder sharing setup. |
| Who can reach what | Exactly the host's app-created game files. | Potentially everything the service account can reach. |
| Weakness | Tied to the host's Google account. If the host revokes access, or the app is left in Testing (7-day expiry), the runner stops and the host reconnects. The token is a secret and must be protected. | No token expiry, but much broader permissions. |
| Decision | **Use this** (Jason: less is better). | Not used. |

**Master encryption key:** the master file is encrypted with an AES-GCM key stored in Secret Manager (`js-master-key`), separate from the Drive token. The runner's runtime account can read both secrets. The host can still read files in their own Drive, but the master is ciphertext there.

**Secrets (all in Secret Manager, accessed per secret):**
- `js-host-drive-refresh-token`: host's Drive refresh token.
- `js-oauth-client-secret`: runner OAuth client secret.
- `js-master-key`: AES-GCM key for masters.
- `js-signing-key`: Ed25519 private key for file signatures (§19.8).
- `js-discord-webhook` (optional): Discord webhook URL.

#### 19.14.5 Function and triggers
- **Cloud Functions 2nd gen, Node 22**, region `us-central1` (or the nearest free-tier region), **max instances 1**, min instances 0, concurrency 1, memory 512 MiB, timeout 300 s. Memory and timeout are config [NEW].
- **Not publicly invoked:** deploy with `--no-allow-unauthenticated`. Only the Scheduler caller has `roles/run.invoker`.
- **Ingress:** `--ingress-settings=internal-only` if only Scheduler calls it. If Drive push notifications are used, they come from Google's public servers, so ingress must be `all`; the runner then checks the channel token and rejects anything else. Default: Scheduler polling with **internal-only ingress**.
- **Trigger:** Cloud Scheduler job `js-runner-poll`, every **5 minutes** [NEW], HTTP POST with an OIDC token for `js-scheduler@…`. The runner lists active games from a runner index file in the host's private Drive area and processes each one.
- **Drive push (optional):** `changes.watch` on the host's Drive with a channel token; channels expire and must be renewed (max 1 week for files), so polling stays the baseline.
- **All-in rule:** the runner generates only when every active seat has submitted (§5.3). If a human is missing, it does nothing except send the host-notice when the optional timeout is on.

#### 19.14.6 Budget and cost estimate
- **Budget alert:** a Cloud Billing budget for this project, e.g. **$1 per month** [NEW], alerts at 50%, 90% and 100% by email to Jason. Budgets alert; they do not cap spending. Max instances 1 limits runaway cost.
- **Estimate for a friends game** (for example 5 games, polling every 5 minutes):
  - Invocations: 12 per hour × 24 × 30 ≈ **8,640 per month**, far below the 2 million free requests.
  - Compute: if each poll runs ~3 s on 1 vCPU and 0.5 GiB: ≈ 26,000 vCPU-seconds and ≈ 13,000 GiB-seconds, below the free tier (180,000 vCPU-seconds, 360,000 GiB-seconds, request-based billing).
  - Turn generation with AI seats is heavier (AI budget up to 45 s per seat). Even 300 generated turns a month × 4 AI seats × 45 s ≈ 54,000 vCPU-seconds, still inside the free tier.
  - Cloud Scheduler: 1 job, within the 3 free jobs per billing account.
  - Secret Manager: a few secrets and ~9,000 accesses a month; the free tier covers 6 active secret versions and 10,000 accesses. If accesses go over, the cost is cents.
  - **Expected cost: $0 per month** for a friends game. If usage goes well past the free tier it would be well under $1.

#### 19.14.7 Deploy script `infra/gcp/setup.sh`
Idempotent `gcloud` script. It never prints secret values and never commits them. Jason runs it himself.
```bash
#!/usr/bin/env bash
# infra/gcp/setup.sh — set up the Drive-mode runner (least privilege). Run by Jason.
set -euo pipefail
PROJECT_ID="${PROJECT_ID:-jason-stars-runner}"
REGION="${REGION:-us-central1}"
BILLING_ACCOUNT="${BILLING_ACCOUNT:?set BILLING_ACCOUNT}"
STATIC_ORIGIN="${STATIC_ORIGIN:?set STATIC_ORIGIN, e.g. https://<user>.github.io}"

gcloud projects describe "$PROJECT_ID" >/dev/null 2>&1 || gcloud projects create "$PROJECT_ID"
gcloud billing projects link "$PROJECT_ID" --billing-account "$BILLING_ACCOUNT"
gcloud config set project "$PROJECT_ID"
gcloud services enable run.googleapis.com cloudfunctions.googleapis.com cloudbuild.googleapis.com \
  artifactregistry.googleapis.com cloudscheduler.googleapis.com secretmanager.googleapis.com \
  drive.googleapis.com billingbudgets.googleapis.com logging.googleapis.com

# Identities
gcloud iam service-accounts create js-runner    --display-name "Jason-Stars Drive runner" 2>/dev/null || true
gcloud iam service-accounts create js-scheduler --display-name "Jason-Stars scheduler caller" 2>/dev/null || true

# Secrets (created empty; values added separately, never echoed)
for s in js-host-drive-refresh-token js-oauth-client-secret js-master-key js-signing-key js-discord-webhook; do
  gcloud secrets describe "$s" >/dev/null 2>&1 || gcloud secrets create "$s" --replication-policy=automatic
  gcloud secrets add-iam-policy-binding "$s" \
    --member="serviceAccount:js-runner@${PROJECT_ID}.iam.gserviceaccount.com" \
    --role="roles/secretmanager.secretAccessor" >/dev/null
done
# Generate keys locally into the secrets if they do not exist yet
# (openssl / node crypto), piped straight into: gcloud secrets versions add <name> --data-file=-

# Function (2nd gen, Node 22, private, internal ingress, max 1 instance)
gcloud functions deploy js-drive-runner --gen2 --runtime=nodejs22 --region="$REGION" \
  --source=drive-runner --entry-point=run \
  --trigger-http --no-allow-unauthenticated --ingress-settings=internal-only \
  --service-account="js-runner@${PROJECT_ID}.iam.gserviceaccount.com" \
  --max-instances=1 --min-instances=0 --concurrency=1 --memory=512Mi --timeout=300s \
  --set-secrets="HOST_DRIVE_REFRESH_TOKEN=js-host-drive-refresh-token:latest,OAUTH_CLIENT_SECRET=js-oauth-client-secret:latest,MASTER_KEY=js-master-key:latest,SIGNING_KEY=js-signing-key:latest"

RUN_URL="$(gcloud functions describe js-drive-runner --gen2 --region="$REGION" --format='value(serviceConfig.uri)')"
gcloud run services add-iam-policy-binding js-drive-runner --region="$REGION" \
  --member="serviceAccount:js-scheduler@${PROJECT_ID}.iam.gserviceaccount.com" \
  --role="roles/run.invoker" >/dev/null

# Scheduler: every 5 minutes, OIDC as js-scheduler
gcloud scheduler jobs describe js-runner-poll --location="$REGION" >/dev/null 2>&1 || \
gcloud scheduler jobs create http js-runner-poll --location="$REGION" --schedule="*/5 * * * *" \
  --uri="$RUN_URL" --http-method=POST \
  --oidc-service-account-email="js-scheduler@${PROJECT_ID}.iam.gserviceaccount.com" \
  --oidc-token-audience="$RUN_URL"

# Budget alert: $1/month for this project
gcloud billing budgets create --billing-account="$BILLING_ACCOUNT" \
  --display-name="jason-stars-runner" --budget-amount=1USD \
  --filter-projects="projects/${PROJECT_ID}" \
  --threshold-rule=percent=0.5 --threshold-rule=percent=0.9 --threshold-rule=percent=1.0 || true
```
Notes for the script: 2nd-gen functions with internal-only ingress can still be called by Cloud Scheduler in the same project. If a region's Scheduler cannot reach internal ingress, fall back to `--ingress-settings=all` while keeping `--no-allow-unauthenticated`. Record which one worked in the PR.

#### 19.14.8 Checklist for Jason (manual steps the script can't do)
1. Create or pick a billing account and enable billing for the project (needed even for the free tier).
2. Google Auth Platform: configure the consent screen (app name, support email), **External**, scopes **`drive.file`, `openid`, `email`** only, then **Publish app** (In production) so refresh tokens don't expire after 7 days.
3. Create the two OAuth web clients (static page; runner callback). Put the runner client secret into `js-oauth-client-secret`.
4. Run `infra/gcp/setup.sh`.
5. In the game page, as host, click **Connect runner** once to store the Drive refresh token.
6. Check the budget alert email arrives (send a test) and that an unauthenticated call to the function returns 401/403.
7. Play a 3-seat test game for 3 turns and confirm turns generate unattended.
