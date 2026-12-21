# Game platform architecture

**Status: proposed, with four decisions recorded.** Jason Pirie decided the language, the turn shape, the system of record, and the repository below. [ADR-003](#adr-003-realtime-transport) and [ADR-004](#adr-004-persistence) are not adopted. This revision does not create or clone the repository, add a framework, or write application code. Implementation does not start until Jason says to start.

This is a proposal for a new, long-lived, server-authoritative platform for custom multiplayer turn-based games. It is a different product from `stars-ai`.

| Decision | Recorded choice | Adopted |
| --- | --- | --- |
| Language and process | TypeScript. One server process. The rules engine is a library in that process with no I/O. React/TypeScript client stays untrusted. | Decided by Jason — [ADR-001](#adr-001-language-and-process) |
| Turn model | Every seat submits a plan. The server joins the plans for that turn and resolves them together. | Decided by Jason — [section 4](#4-modules-turn-flow-reconnect-concurrency) |
| System of record | Committed server game state. Plans are input, not state. | Decided by Jason — [section 4](#system-of-record) |
| Where the code lives | GitHub `Adament-Loki/Jason-Stars-` (`http://github.com/Adament-Loki/Jason-Stars-`). Local checkout `C:\Dev\repos\jason-stars`. | Decided by Jason — [ADR-002](#adr-002-repository-location) |
| Realtime transport | WebSocket session, plus HTTPS POST that calls the same submit | No — [ADR-003](#adr-003-realtime-transport) |
| Persistence | PostgreSQL | No — [ADR-004](#adr-004-persistence) |

**System of record.** Submitted turn plans are input, not state; the committed server game state is the system of record and the only authority for later turns, reconnects, and client views, and clients never hold a competing state.

## Local play addendum

Local play stores games and the race library in SQLite through `GameStore`. The file is `data/jason-stars.sqlite`, or `JASON_STARS_DB` when that is set. This is the store for one machine and one human seat. [ADR-004](#adr-004-persistence) stays proposed for hosted play. PostgreSQL is still the recommended store if that ADR is adopted.

---

## 1. Problem and non-goals

### Problem

Players use a browser to build a turn plan, submit it, and see only what their seat is allowed to see. The server stores that plan as input. When every required plan for the turn is in, the server joins them and applies them in one resolution. The committed result becomes the next game state. A dropped connection must not lose a committed resolution or apply one twice. Hidden information, including other seats' plan bodies, stays on the server.

The platform has to outlive any one ruleset. A game definition names seats, zones, and the orders a plan may contain. The engine validates one plan against the committed state, and later resolves a complete set of plans into the next state, events, and per-seat views. Identity, sessions, storage, and the network sit outside the engine.

The fixture ruleset below is `shadow-claim`: two seats, a hidden hand each, and a public table. Each turn, both seats plan at once. It is not a product goal and it is not Stars!.

### Non-goals

- Rewriting, porting, hosting, or replacing `stars-ai`. That repository is a Python 3.11+ Stars! AI player and native-host controller. It stays as it is.
- Implementing Stars! rules, reading native Stars! files, or generating Stars! orders.
- One-seat-at-a-time play, an active seat, or rejecting a plan because it is "out of turn."
- Real-time action, physics, or lockstep simulation.
- Peer-to-peer play, client-side resolution, or any second copy of game state on the client.
- Matchmaking, rankings, chat, payments, spectators, and native mobile clients.
- Choosing an identity provider (password, passkey, or OIDC). v1 assumes the backend can already name a user. The provider is a later decision and is not one of the ADRs.
- Creating or cloning the repository, or writing the code described here, as part of this document.
- Adopting ADR-003 or ADR-004 in this revision.

---

## 2. Three layers and trust boundaries

```text
Browser (React / TypeScript)          UNTRUSTED
  renders PlayerView, edits a plan draft, submits turnPlan
  stores lastEventSeq; stores no game state
        |  HTTPS + WSS, authenticated session
        |  JSON contracts only
Backend (TypeScript on Node.js)       TRUSTED
  identity, sessions, seat binding
  schema validation, transport, fan-out
  transaction: lock, store plan input, maybe resolve, persist, then push
        |  in-process call, full GameState plus plan inputs
Rules engine (TypeScript library)     TRUSTED, PURE
  ValidatePlan, Resolve, Project
  no clock, no network, no database, no logs of state
        |
PostgreSQL (recommended, not adopted) TRUSTED
  committed snapshots, plan inputs, append-only events
```

The browser is outside the trust boundary. It can hold a plan draft and submit that draft. It cannot supply state, events, the next version, another seat's plan, or another seat's hidden zones. A plan draft is form input. It is not a replica of the game.

The backend is the only component that talks to clients and the database. It runs as one Node.js process (current LTS). It authenticates the user, derives the seat from `game_seats`, validates the JSON, and calls the engine in-process. After commit it sends that seat's `PlayerView` and the events whose audience includes that seat.

The engine is a TypeScript library inside that same process. It has no I/O. It does not import the HTTP stack, the database driver, `node:fs`, `node:net`, or `node:http`. It does not read the clock or `Math.random`. The backend passes the committed `GameState` and, at resolution time, the stored plan bodies. The engine returns the next state, events with audiences, and a projection per seat. Later randomness reads and updates `rng` inside the state. The backend supplies the seed to `Create` from a CSPRNG.

The React client does not depend on the engine package. Shared JSON Schema and the TypeScript types generated from it may live in `contracts`. One rules implementation runs on the server. `legalOrderTypes` on a view is a hint; `ValidatePlan` and `Resolve` decide.

Sharing a language across the client, the engine, and the backend does not merge the layers. The client remains untrusted. The engine remains free of I/O. The backend remains the only writer of committed state.

### Language — decided by Jason

**Decision: TypeScript for the client, the engine, and the backend. One server process. The engine is a library with no I/O.**

Jason's rule: use TypeScript unless a specific boundary does not make sense or becomes too complicated.

Reasons this boundary does make sense:

- `ValidatePlan` and `Resolve` are pure functions over JSON-shaped documents. That is the submit path and the first slice.
- An in-process call keeps hidden state and plan bodies off the network. The database transaction can call `Resolve` and commit the successor snapshot, or roll back if the process dies first.
- The client is already React/TypeScript. Contracts stay one schema family. The client still does not import the engine.

An earlier draft recommended C# or Java so the engine and the backend would share a runtime. That recommendation is withdrawn. Splitting the engine into another language would add a process hop, serialize full hidden state on every resolution, and split one turn across two failure domains.

**TypeScript exceptions.** There is none for slice 0. Slice 0 validates a plan, resolves a complete two-seat set, and projects views. Identifiers are strings. Counters are small safe integers. There is no I/O, no clock, and no CPU budget that TypeScript cannot express.

Two limits stay inside TypeScript if they show up later. They are not exceptions now, and they are not a reason to leave TypeScript for slice 0:

- Integers above `Number.MAX_SAFE_INTEGER` (2^53−1) are not exact in IEEE-754 doubles. A later ruleset that needs larger exact integers uses `bigint` in this engine.
- `Resolve` runs on the Node process's main thread while the game row is locked. The engine does no I/O, so the lock covers only the rules call and the SQL around it. A different language is a question only after a measured resolution holds that lock too long to operate. Slice 0 is two plans and a handful of cards.

ADR-001 records the language decision. ADR-003 and ADR-004 do not ride along with it.

---

## 3. Where the code lives — decided by Jason

**Decision: GitHub `Adament-Loki/Jason-Stars-`, at `http://github.com/Adament-Loki/Jason-Stars-`.** The local checkout is `C:\Dev\repos\jason-stars`. ADR-002 is decided. This revision does not create or clone that repository.

The platform home is that repository, not a new `game-platform` repository, not `stars-ai`, and not this Project store. One history holds the contracts and the three TypeScript packages, so a contract change can land in one commit:

```text
contracts/     JSON Schema, generated types, fixture documents in section 5
engine/        pure TypeScript rules library and its unit tests; no I/O
backend/       identity, sessions, persistence, HTTP, WebSocket; imports engine
web/           React / TypeScript client; does not import engine
```

`stars-ai` stays a Python Stars! AI player with its own safety boundaries and release stream. This Project store holds the architecture document. It is not the application tree.

---

## 4. Modules, turn flow, reconnect, concurrency

### System of record

Submitted turn plans are input, not state; the committed server game state is the system of record and the only authority for later turns, reconnects, and client views, and clients never hold a competing state.

Consequences:

- `games.snapshot` is the committed `GameState`. Plan bodies are not fields in that document.
- A stored plan is an input row for one `(game, turnNumber, seat)`. The next resolution reads those rows. It does not read a plan out of the snapshot, and it does not write the plan into the successor snapshot.
- After the resolution commits, later turns, reconnects, and views are projections of the new snapshot (plus, while planning, a read-time join of plan inputs). Replaying plans against an older snapshot is a maintenance check, not the live path.
- The client renders the latest `PlayerView` and may edit a draft for the open turn. The draft is discarded when `stateVersion` changes. The client does not apply its own plan, does not apply anyone else's plan, and does not keep a shadow copy of hands, the table, or version.

### Module responsibilities

| Module | Owns | Must not |
| --- | --- | --- |
| `contracts` | Schema names, versions, JSON Schema, fixture documents | Rules or I/O |
| `engine` | `Create`, `ValidatePlan`, `Resolve`, `Project`, event audiences | Clock, network, database, auth, logging state, reading plan rows |
| `backend.identity` | Users, opaque sessions, user-to-seat binding | Decide if a plan is legal |
| `backend.match` | The transaction in [Concurrency](#concurrency): store plan input, call `Resolve` only for a complete set, write the successor snapshot | Put plan bodies into `GameState`, or re-implement rules |
| `backend.transport` | Size limit, parse, schema check, authn, HTTP and WebSocket adapters onto `SubmitPlan` | Assemble a view by reading `snapshot` itself, or send another seat's plan |
| `persistence` | SQL, row locks, unique receipts | Call the engine |
| `web` | Render `PlayerView`, edit a draft, send `turnPlan`, keep `lastEventSeq` | Import the engine, resolve a turn, retain game state |

`SubmitPlan` is one method. HTTP and WebSocket are adapters, and both stay unadopted until ADR-003. Tests of concurrency call the method, not a socket.

Legality of a single plan is `ValidatePlan` against the committed state. The result of the turn is `Resolve` over the full set. The backend decides who the caller is and which seat they occupy.

### Plan, then one resolution

A game in progress is in planning against a committed state at `stateVersion` N and `turnNumber` T. Every seat may submit. There is no active seat.

1. The client holds a `PlayerView` for version N: public table, own hand, opponent hand counts, which seats have a stored plan, and the caller's own stored plan if any. It may also hold an unsent draft.
2. The client submits a `turnPlan` with `turnNumber` T, `idempotencyKey`, and `expectedStateVersion` N.
3. Transport rejects oversized or schema-invalid JSON before any lock.
4. Identity resolves the user. The seat in the body must equal the seat stored for that user. A mismatch is `403 forbidden`. The engine is not called.
5. `SubmitPlan` runs the transaction in [Concurrency](#concurrency). `ValidatePlan` runs before the join. An invalid plan is not stored as that seat's input. Version stays N.
6. A valid plan is stored as input for `(game, T, seat)`. Version stays N. The snapshot is unchanged.
7. When every seat has a valid plan for `(game, T)` at version N, the same transaction calls `Resolve` once and commits version N+1. Until that set is complete, there is no join and no new state.
8. After commit, each connected seat receives its own `PlayerView` of version N+1 and only events whose `audience` contains that seat.
9. The client replaces its view with that server view and drops any draft built against version N.

`Resolve` is simultaneous in the game sense: one function sees the whole plan set, effects become visible only in the successor state, and submission order does not change the result. The engine sorts seats by the definition's `turnOrder` when it needs a deterministic sequence (for example, the order cards land on the table). Intermediate steps are not snapshots, not versions, and not messages.

Create is the same authority for the opening state. The backend draws a seed from a CSPRNG, calls `Create`, and commits version `0`, `turnNumber` 1, the initial snapshot, and the opening events. Opening `handDealt` events are owner-scoped. No plans exist yet. The engine does not draw OS entropy.

### Plan validity before the join

`ValidatePlan(state, seat, plan)` sees the committed state and that one plan. It does not see other seats' plans.

A plan is valid only when all of these hold:

- `schema` is `turnPlan`, `schemaVersion` is 1, and the payload matches the order allow-list.
- `turnNumber` equals `state.turnNumber`, and `expectedStateVersion` equals `state.stateVersion`.
- The seat matches the caller.
- Every order is legal for that seat against the committed state. In `shadow-claim`, `hold` is legal, and `playCard` is legal only when `cardId` is in that seat's hand. A plan contains exactly one of those orders.
- The plan does not carry state, hidden zones, events, or another seat's orders.

Rejection codes include `invalidPlan` with reason `cardNotInHand`, `unknownOrder`, or `extraOrder`. The snapshot does not change. A previous valid plan for that seat, if one exists, stays the input that `Resolve` will see.

Validity here is per plan. Interactions between plans are `Resolve`'s job. For `shadow-claim` the only interaction is that each played card is placed on the table in `turnOrder`. Neither plan can spend the other seat's card, so a plan that was valid alone stays applicable at the join. A future ruleset that must cancel, clip, or reorder conflicting orders does that inside `Resolve` and still emits one successor state.

### Missing or late plans

- **Missing.** The turn stays in planning at version N. `Resolve` is not called. A `PlayerView` reports `planReceived: false` for a seat with no stored valid plan, and it does not include a plan body. v1 does not invent a default plan and does not use a timer. A deadline, if a later ruleset needs one, is a separate decision.
- **Last plan.** The submit that completes the set is on time. That transaction stores the plan and resolves.
- **Late.** A plan whose `turnNumber` or `expectedStateVersion` does not match the locked snapshot is not stored and is not joined. If the turn already resolved, the code is `turnClosed` and the current view is version N+1 (or newer). If the snapshot moved for any other reason, the code is `stateVersionConflict`.
- **Partial `Resolve`.** The engine rejects a set that is missing a seat. It returns no successor state and no version bump. The backend does not call it until the set is complete.

### Idempotent resubmit

Identity of a submission is `(gameId, seat, idempotencyKey)`.

- Same key and the same plan body: return the stored receipt. Do not insert a second input. Do not call `Resolve` again. If that receipt was the submit that completed the set, the replayed receipt still describes that one resolution.
- Same key and a different body: `409 idempotencyConflict`. The stored plan and the snapshot stay as they are.
- A new key, while version N and turn T are still open, replaces that seat's current valid plan. `Resolve` uses the replacement. The previous key still replays its own receipt and does not restore the old body.
- After version N+1 has committed, replaying the key that participated returns the stored receipt and does not apply the plan again. A new key aimed at turn T is `turnClosed`.

A receipt confirms that an input was accepted or rejected. The position of the game is whatever `Project` says about the current snapshot. If a replayed receipt carries an older `stateVersion` than the view from resume, the client keeps the resume view.

### One state version per resolution

`games.state_version` is a bigint starting at `0` after create. Accepting, replacing, or rejecting a plan does not change it. A resolution increments it by exactly 1.

The successor snapshot carries `turnNumber` T+1 and the position after every plan in the set. Events written by that resolution share the new `stateVersion`. There is no per-seat version and no version for "A has planned."

A unique resolution row `(game_id, from_state_version)` makes the bump once. The lock serializes two submits that both think they are last: one writes version N+1, the other sees the new version and treats a duplicate complete-set attempt as already resolved.

### Filtered views after the join

`Project(successor, seat)` is the only game position that seat receives after the commit.

- The view's `stateVersion` is N+1. `yourPlan` is absent. Every seat's `planReceived` is false, because those flags are for the new open turn and are joined from inputs at read time, not copied out of the old plans.
- Public results of the resolution are on the view. In `shadow-claim`, played cards are on `table` in `turnOrder`, and a seat that held is described by the public event, not by its remaining cards.
- The caller's new hand is present. The other seat's hand is a `handCount` only.
- Events for the push and for `GET .../events` are filtered by `audience` again. A `handDealt` event is not replayed to the other seat as part of the resolution push.

Read-time fields `yourPlan` and `submissions` are joined from plan inputs onto the view. They are omitted from anything compared to or written into `snapshot`.

### Reconnect

The client persists `lastEventSeq` for the game. On connect it authenticates, then sends `resume { gameId, lastEventSeq }`.

The server loads the committed snapshot, projects that seat's view, and joins plan inputs only if the open turn's `turnNumber` and `stateVersion` match those inputs. It sends that view and every stored event with `seq > lastEventSeq` whose audience contains the seat. It does not re-run `Resolve` because a socket connected. It does not send other seats' plan bodies.

If the client has no cursor, the current view is enough. The client discards a draft whose `expectedStateVersion` is older than the view.

There is no authoritative state in memory. A backend restart drops sockets and loses nothing that has committed.

Crash window: plans for version N are stored, and the resolution transaction has not committed. The snapshot is still version N, so the game is still planning. The next `SubmitPlan` or resume, holding the row lock, sees a complete set at version N and runs the same resolution once. The unique `(game_id, from_state_version)` row keeps that to a single bump. A crash after commit is a normal reconnect: the client loads version N+1 and does not resubmit the closed turn.

### Concurrency

Transaction shape, isolation `READ COMMITTED`, one game row. This is the intended behavior of `SubmitPlan`. It does not adopt ADR-004; the lock and the unique keys are the consistency model the persistence choice has to provide.

1. `BEGIN`.
2. `SELECT ... FROM games WHERE id = $id FOR UPDATE`.
3. Look up the receipt by `(game_id, seat, idempotency_key)`.
4. If the receipt exists and the body deep-equals: return it with `replayed: true`. Do not call `ValidatePlan` or `Resolve`.
5. If the receipt exists and the body differs: return `409 idempotencyConflict`.
6. If `expectedStateVersion` or `turnNumber` does not match the locked snapshot: return `409 stateVersionConflict` or `409 turnClosed`. Do not store the plan.
7. Call `ValidatePlan`. If it rejects: store a rejected receipt, commit, return `422 invalidPlan`. Do not replace a previously accepted plan. Version stays put.
8. Store or replace the accepted plan input for `(game, turnNumber, seat)`. Snapshot and `state_version` stay put.
9. If any seat lacks an accepted plan for this turn and version: commit the input only.
10. If the set is complete: call `Resolve` once, require the resolution insert for `(game_id, from_state_version = N)`, write snapshot version N+1 and `turnNumber` T+1, append events, store the receipt, `COMMIT`.
11. Push only after commit.

Two different keys at the same version, while the set is already complete because of a racing last submit: one transaction commits N+1; the other, after the lock, finds the turn closed and does not write a second successor.

Rejected receipts do not fill a seat. A corrected plan uses a new idempotency key.

---

## 5. JSON contracts

### Naming and versioning

- Encoding is UTF-8 JSON. Property names are camelCase. Enums are strings.
- Every document has `schema` and integer `schemaVersion`. v1 is the only version this proposal defines.
- Unknown `schema`, unknown `schemaVersion`, or any unspecified property is rejected. Parsers reject additional properties.
- Order `type` values are camelCase verbs (`playCard`, `hold`). The resolution event type is `turnResolved`.
- Seats are the strings in the game definition (`A`, `B`). User ids never appear inside engine state or plan bodies.
- `idempotencyKey` and backend-generated game ids are UUID strings.
- `occurredAt` is assigned by the backend at commit, ISO-8601 UTC. The engine does not emit timestamps.
- `rulesVersion` selects the engine ruleset and is fixed for the life of a game. It is independent of `schemaVersion`.
- `stateVersion` and event `seq` are safe integers. Slice 0 does not use `bigint`.
- A breaking change increments `schemaVersion`. The server rejects a version it does not implement and applies nothing.

Maximum plan body is 16 KiB. Larger bodies are `400 invalidMessage` and are not parsed further.

### Game definition

The definition is an input to `Create`. It is not hidden. It has no active seat and no turn order of players. `turnOrder` is the deterministic seat sequence used inside `Resolve`.

```json
{
  "schema": "gameDefinition",
  "schemaVersion": 1,
  "id": "shadow-claim",
  "rulesVersion": 1,
  "name": "Shadow Claim",
  "seats": ["A", "B"],
  "turnOrder": ["A", "B"],
  "publicZones": ["table"],
  "hiddenZones": ["hand"],
  "planOrders": ["playCard", "hold"]
}
```

### Game state

Authoritative committed position. Stored in `games.snapshot`. Never sent to a client, never written to an application log, and never used to store plans.

```json
{
  "schema": "gameState",
  "schemaVersion": 1,
  "gameId": "00000000-0000-4000-8000-000000000001",
  "definitionId": "shadow-claim",
  "rulesVersion": 1,
  "stateVersion": 0,
  "turnNumber": 1,
  "status": "inProgress",
  "rng": { "seed": 1, "cursor": 2 },
  "public": { "table": [] },
  "hidden": {
    "A": { "hand": ["blue-1", "blue-9"] },
    "B": { "hand": ["red-7"] }
  }
}
```

`seed` and `cursor` make later draws replayable. Tests use a fixed seed. Production create injects a backend-generated seed as an argument to `Create`. After the first resolution the committed snapshot is version 1, turn 2, with played cards on `table` and removed from hands. The plans that caused it are not in the document.

### Player view

The only position document a seat receives. `Project` supplies the position. The backend then joins that seat's plan input and the public submission flags. Those joined fields are absent from `GameState`.

Planning view for A after A has submitted `blue-1` and B has not. Version is still 0. B's card is not included.

```json
{
  "schema": "playerView",
  "schemaVersion": 1,
  "gameId": "00000000-0000-4000-8000-000000000001",
  "forSeat": "A",
  "stateVersion": 0,
  "turnNumber": 1,
  "status": "inProgress",
  "public": { "table": [] },
  "you": { "hand": ["blue-1", "blue-9"] },
  "yourPlan": { "orders": [{ "type": "playCard", "cardId": "blue-1" }] },
  "opponents": { "B": { "handCount": 1, "planReceived": false } },
  "submissions": { "A": "received", "B": "missing" },
  "legalOrderTypes": ["playCard", "hold"]
}
```

After the join, A's view of the successor has `stateVersion` 1, `turnNumber` 2, `public.table` `["blue-1", "red-7"]`, `you.hand` `["blue-9"]`, `opponents.B.handCount` 0, no `yourPlan`, and both submissions `missing`. B's view lists the same table and B's own hand, and it does not contain `blue-9`.

### Turn plan

Untrusted input. This is not a state document.

```json
{
  "schema": "turnPlan",
  "schemaVersion": 1,
  "gameId": "00000000-0000-4000-8000-000000000001",
  "seat": "A",
  "turnNumber": 1,
  "idempotencyKey": "00000000-0000-4000-8000-0000000000aa",
  "expectedStateVersion": 0,
  "orders": [{ "type": "playCard", "cardId": "blue-1" }]
}
```

`orders` has length 1 in this fixture. `playCard` allows only `cardId` (string, max 32). `hold` allows an empty payload. The client does not send the hand.

### Event

Stored for audience filtering. Opening deal, owner-scoped, version 0:

```json
{
  "schema": "event",
  "schemaVersion": 1,
  "gameId": "00000000-0000-4000-8000-000000000001",
  "seq": 1,
  "stateVersion": 0,
  "type": "handDealt",
  "visibility": "owner",
  "audience": ["A"],
  "actorSeat": null,
  "occurredAt": "2026-11-29T19:10:00Z",
  "payload": { "hand": ["blue-1", "blue-9"] }
}
```

The resolution writes one public `turnResolved` event at the new version, audience `["A", "B"]`, payload `{ "turnNumber": 1, "results": [{ "seat": "A", "order": "playCard", "cardId": "blue-1" }, { "seat": "B", "order": "playCard", "cardId": "red-7" }] }`. A hold result is `{ "seat": "B", "order": "hold" }` with no card id. `seq` is gap-free per game, assigned inside the resolution transaction. Storing a plan does not write a game event.

### Validation of client input

Order, and stop at the first failure:

1. Byte length ≤ 16 KiB, one JSON object.
2. `schema` is `turnPlan` and `schemaVersion` is `1`.
3. Strict schema: types, required fields, no extra properties. Unknown order `type` is `400 invalidMessage`.
4. Each order's payload matches that order's allow-list. `orders` length is 1 for `shadow-claim`.
5. Authenticated user maps to a seat in this game, and `seat` matches. Otherwise `403 forbidden`.
6. Enter the transaction. Idempotency, `turnNumber`, and `expectedStateVersion` are checked as in section 4.
7. `ValidatePlan` checks the plan against the committed state before it can be stored. `Resolve` runs only for a complete set and checks the set again.

Error body, also strict:

```json
{
  "schema": "error",
  "schemaVersion": 1,
  "code": "invalidPlan",
  "reason": "cardNotInHand",
  "stateVersion": 0,
  "turnNumber": 1
}
```

`reason` is a fixed code. It is not a dump of the hand or of any plan. Codes: `invalidMessage`, `unauthenticated`, `forbidden`, `unknownGame`, `idempotencyConflict`, `stateVersionConflict`, `turnClosed`, `invalidPlan`.

### Hidden-information rules

- Network output for a seat is a `PlayerView` or an event whose `audience` contains that seat. `GameState` and other seats' `turnPlan` bodies are not response types.
- The engine sets `audience`. The backend stores it and filters again on read and on push.
- `Project(state, viewerSeat)` omits hidden hands. Counts that the rules call public are explicit fields. Missing data is omitted, not nulled.
- `yourPlan` is joined only for `forSeat`. `submissions` and `planReceived` say received or missing, not what was ordered.
- `ProjectPublic` returns the table, version, turn number, hand counts, and submission flags, with no hands and no plan bodies. v1 has no spectator route. The function exists so a debug handler cannot return a snapshot.
- After resolution, a card is visible only if the public event and the table include it. Unplayed cards stay in the hidden hand.
- Logs, traces, and error `reason` strings do not include snapshots, hands, plan bodies, or card ids.
- Receipts store the acting seat's plan and the response view for that seat. A seat can read its own receipts. No route returns another seat's receipt or plan.
- A test serializes seat A's planning view and asserts `red-7` is absent. A test serializes A's post-resolution view and asserts it does not contain B's remaining hand. The reverse holds for B and `blue-9` before that card is public.

---

## 6. Persistence, recovery, and audit

PostgreSQL is the recommended system of record for rows ([ADR-004](#adr-004-persistence)). ADR-004 is not adopted. The backend may cache a socket's seat and `lastEventSeq` in memory. That cache is disposable. The committed snapshot, not the cache and not the plan table, is the game position.

### Rows

**games** — `id`, `definition_id`, `rules_version`, `status`, `state_version`, `turn_number`, `initial_snapshot jsonb`, `snapshot jsonb`, `created_at`, `updated_at`. `snapshot` has no plan bodies.

**game_seats** — `(game_id, seat)` primary key, `user_id`, unique `(game_id, user_id)` so v1 is one seat per user.

**game_events** — `(game_id, seq)` primary key, `state_version`, `type`, `visibility`, `audience text[]`, `actor_seat`, `payload jsonb`, `occurred_at`. Insert-only. Written at create and at resolution, not when a plan is stored.

**plan_submissions** — unique `(game_id, seat, idempotency_key)`, `turn_number`, `expected_state_version`, `body jsonb`, `outcome` (`accepted` or `rejected`), `error_code`, `response_view jsonb`, `created_at`. Input and audit. Not state.

**seat_plans** — one current accepted input per `(game_id, turn_number, seat)`, `body jsonb`, `submission_id`, `for_state_version`. Replaced in full when the seat sends a new key. Absent after a rejection with no prior accept. Not copied into `snapshot`.

**resolutions** — unique `(game_id, from_state_version)`, `to_state_version`, `created_at`. One row per committed resolution.

**users** — `id`, `display_name`.

**sessions** — `id`, `user_id`, `token_hash`, `expires_at`. The token is a random opaque value. The database stores only its SHA-256. The raw token is not logged.

`initial_snapshot` is written once at create and never updated. `snapshot` is the current committed state.

### Recovery after a backend restart

- Committed work is in the database. Startup does not rebuild the position by reapplying plans into a snapshot that has already moved.
- The live position is `snapshot`. Reconnect and the next turn read it.
- A crash before the plan transaction commits leaves neither a new receipt nor a new version. The client resubmits the same key.
- A crash after plan inputs commit and before resolution commits leaves version N. The next locked read of a complete set resolves once, guarded by `resolutions`.
- A crash after resolution commits and before push is a reconnect. The client loads the successor view. Resubmitting the closed turn's key replays the receipt and does not write version N+2.
- Events are partial on purpose, so they are the wrong recovery source for the position. Plan rows are the wrong source as well, once a successor snapshot exists.
- A maintenance replay, not on the request path, can re-run `Create` plus each stored complete plan set from `initial_snapshot` and compare each successor to the snapshots that were committed. That is a corruption check. It is not how a request loads a game.

### Audit and history

- `GET /games/{id}/events?after={seq}` returns the caller's visible events in `seq` order. Resolution events are public in this fixture. Deal events stay owner-scoped.
- The caller's `plan_submissions` are that seat's input history, including rejections. Other seats learn only received or missing, then the public resolution.
- v1 does not keep a snapshot per version beyond `initial_snapshot` and the current `snapshot`. The event log, plan submissions, and resolution rows are the history of how the current snapshot was produced.
- No admin route returns a raw snapshot or another seat's plan in v1.

---

## 7. Security boundaries

- **Authentication.** HTTPS only. A session is an opaque token issued by the backend, sent on `Authorization: Bearer` for HTTP. The WebSocket authenticates with that header or with a first message that carries the same token, then the server forgets the token and keeps the user id on the connection. Tokens do not go in the query string. Cookies are out of v1, which avoids a CSRF surface on POST. Transport itself waits on ADR-003.
- **Authorization.** Every game read and submit loads `game_seats` for the authenticated user. The seat is that row. A missing row is `403`, not an empty view of someone else's game.
- **No client authority.** Clients do not send state, events, seeds, audiences, or version increments. They send plan input. `stateVersion` in a response is the committed server value. `legalOrderTypes` is a hint.
- **No competing client state.** The client does not import the engine and does not apply `Resolve` locally. A draft plan is unsent input. Views replace each other; they are not merged with a local position.
- **No hidden-state leakage.** Section 5 is the control: projection tests, plus a backend test that a submit or resume response is `playerView`, `error`, or `event`, never `gameState` or another seat's `turnPlan`.
- **Transport.** TLS terminates in front of the backend. The platform does not accept cleartext game traffic.
- **Rate.** Submit is rate-limited per session. The limit is a later configuration value, not a rules concern.
- **Secrets.** Connection strings and token pepper, if any, come from the host environment at deploy time. They are not part of this document and do not go in the repository.

---

## 8. Test strategy

No tests are written or run by this proposal. After implementation is actually started, the first slice adds the unit tests below and nothing else. Later slices add the integration and multiplayer tests. None of them exist yet.

### Unit — rules engine

- `Create` with the fixture definition and seed `1` produces version 0, turn 1, owner-scoped `handDealt` events, no plans inside the state, and projections.
- `ValidatePlan` accepts A's `playCard` of `blue-1` and accepts `hold`. It rejects `red-7` with `cardNotInHand`. The state argument is unchanged.
- `Resolve` with a missing seat returns no successor and does not bump a version.
- `Resolve` of A playing `blue-1` and B playing `red-7` returns one successor: version 1, turn 2, `table` `["blue-1", "red-7"]`, those cards removed from hands. Calling it with the plan map inserted in the other order returns the same successor.
- The successor document contains no `orders` and no plan bodies.
- Projected views of that successor: A does not see a hidden remainder for B (B's hand is empty in this fixture, so the assertion is `handCount` 0 and no extra card ids). B's view does not contain `blue-9`.
- A planning projection of version 0 does not contain `red-7`. `ProjectPublic` contains neither hand and no plan body.
- JSON round-trip: parse the fixture `turnPlan`, `ValidatePlan`, and serialize the planning `PlayerView` shape the engine is responsible for (position only). Compare to a golden document.
- Strict parse: an extra property, a missing `idempotencyKey`, and `orders` of two entries fail before `ValidatePlan`.

### Integration — engine, persistence, API

These start only after the first slice is accepted, and only after ADR-004 is adopted for a real database.

- Storing one valid plan commits a `seat_plans` row and leaves `snapshot` and `state_version` unchanged.
- A committed resolution writes snapshot version N+1, one `turnResolved` event, and one `resolutions` row, or writes none of them.
- A forced failure after `Resolve` and before commit leaves version N and leaves the plan inputs as they were at the last plan commit.
- The HTTP response for a submit is `playerView` or `error`. The other seat's unplayed card id does not appear. The other seat's plan body does not appear.
- Unauthenticated submit is `401`. The other user's seat is `403`.

### Multiplayer cases

- **Invalid before the join.** B has no plan. A submits `red-7`. A receives `invalidPlan`. Version stays 0. No resolution. A's prior valid plan, if any, is still the stored input.
- **Missing.** Only A has a valid plan. Snapshot deep-equals the pre-submit snapshot. Version stays 0. B's view shows A received and does not show `blue-1` as an order.
- **Late.** After version 1 exists, A submits a new key for `turnNumber` 1. Response is `turnClosed` and the version-1 view. `resolutions` still has one row for `from_state_version` 0.
- **Idempotent resubmit.** The same key and body twice, while B is missing, yield one `seat_plans` row and version 0. The same key and body again after the resolution yield `replayed: true` and still one resolution. The same key with a different `cardId` yields `idempotencyConflict`.
- **Disconnect.** Commit the resolution, drop the socket before the push, resume with the old cursor, observe the version-1 view and `turnResolved`. A resubmit of the old key does not write version 2.
- **Concurrent last submits.** Two seats submit different keys in parallel against version 0, completing the set together. The committed result is one successor at version 1. The table order matches `turnOrder`, not arrival order. A second resolution row does not exist.

---

## 9. ADRs

ADR-001 and ADR-002 are decided. ADR-003 and ADR-004 are **proposed and not adopted**. Accepting the language, the repository, the turn model, or the system-of-record rule does not accept those two. Silence on them is not approval.

### ADR-001 Language and process

- **Status.** Decided by Jason. TypeScript is the default.
- **Problem.** The engine, the backend, and the client need a language, and the engine must run inside the backend's persistence transaction without a second runtime.
- **Options.** (1) TypeScript everywhere in the platform: React client, TypeScript engine library with no I/O, TypeScript backend in one Node.js process. (2) C# or Java for the engine and backend, with a React client. (3) A TypeScript backend that calls an engine in another language.
- **Decision.** Option 1.
- **Why.** Jason set TypeScript as the default unless a boundary does not make sense. Slice 0 has no such boundary: plans, states, and views are JSON documents, and `ValidatePlan` / `Resolve` / `Project` are pure. One process keeps hidden state and plan bodies inside the transaction. The client stays a separate, untrusted package and does not import the engine.
- **Tradeoffs.** The server runtime is Node.js. Exact integers above 2^53−1 need `bigint`, still in this language. A long `Resolve` occupies the process that holds the game-row lock; that is a reason to keep `Resolve` synchronous and free of I/O, and it is not a slice 0 exception. Option 2 is withdrawn. Option 3 serializes the full hidden state across a process hop and is rejected.

### ADR-002 Repository location

- **Status.** Decided by Jason.
- **Problem.** The platform needs a long-lived home that is not the Stars! AI player and not a document store.
- **Options.** (1) GitHub `Adament-Loki/Jason-Stars-` (`http://github.com/Adament-Loki/Jason-Stars-`), local checkout `C:\Dev\repos\jason-stars`, with `contracts`, `engine`, `backend`, and `web` in that one history. (2) A new repository named `game-platform`. (3) A new tree inside `stars-ai`. (4) Application code in this Project store.
- **Decision.** Option 1. The recommendation to create a new `game-platform` repository is withdrawn.
- **Why.** Jason named this repository and this checkout. One history can change a schema and the three TypeScript packages together. `stars-ai` remains a Python Stars! player with a separate release and safety story. The Project store remains the place for this proposal.
- **Tradeoffs.** This document records the location and does not create or clone the repository. A polyrepo split by package would let contract versions drift; the platform stays in this one repo so they do not. `stars-ai` and the Project store stay out of the application tree.

### ADR-003 Realtime transport

- **Status.** Proposed. Not adopted.
- **Problem.** A seat must learn that the turn resolved, and a dropped connection must not change how a plan is stored or how a resolution commits.
- **Options.** (1) An authenticated WebSocket per game session: server push of views and audience-filtered events, client `resume` with `lastEventSeq`, and `SubmitPlan` on the socket. The same `SubmitPlan` is also exposed as HTTPS POST for retry. (2) Server-Sent Events for push and HTTPS POST for submit, with no WebSocket. Resume uses the same cursor.
- **Recommendation.** Option 1.
- **Why.** One session carries push, resume, and submit. POST is the retry when the socket is gone; it is the same method and the same receipt rules. Commitment stays the transaction in section 4. The authoritative position after reconnect is the committed snapshot, not the socket.
- **Tradeoffs.** WebSockets need heartbeats, proxy idle timeouts, and a per-process connection map. v1 is one backend process, so fan-out is local and happens after commit. A second API process is a later design (Postgres `LISTEN/NOTIFY` or a broker) and is not part of this ADR. SSE avoids long-lived bidirectional sockets and is the fallback if the deploy path blocks WebSocket. The cursor and the transaction do not change between the options.

### ADR-004 Persistence

- **Status.** Proposed. Not adopted.
- **Problem.** Storing a plan must not bump the game version, and a resolution must commit the successor snapshot, its events, and its resolution row together. A restart must not lose or double-apply that resolution.
- **Options.** (1) PostgreSQL, relational keys, `jsonb` snapshots, plan input tables, insert-only events. (2) SQLite as the deployed store. (3) A document database without a multi-statement transaction around the resolution writes. (4) Event-only or plan-only storage, with the live position always folded from inputs.
- **Recommendation.** Option 1.
- **Why.** `SELECT … FOR UPDATE` plus one commit is the concurrency model in section 4. `jsonb` holds `GameState` without turning the snapshot into plan storage. Unique keys make idempotency and one-resolution-per-version database guarantees. The current snapshot recovers play without folding partial events or replaying plans on the request path.
- **Tradeoffs.** The platform would operate a PostgreSQL instance. That is more work than a single file, and it is the right work for concurrent seats if this ADR is approved. SQLite is a possible local test double later; it is not the recommended deployed store. A document store that cannot commit the resolution writes atomically cannot implement section 4. Folding the live position from plans or events fights the system-of-record rule: owner-scoped events are not a complete state, and plans are input.

---

## 10. First implementation slice

**Does not start from this revision.** ADR-001 and ADR-002 are decided, and the turn model and system-of-record rule are recorded. Jason has not been asked to start code. This revision does not create or clone `Adament-Loki/Jason-Stars-`. ADR-003 and ADR-004 stay unadopted and are not part of slice 0.

Slice 0, when it is started, is the TypeScript engine library only, under `engine/` in `C:\Dev\repos\jason-stars`:

- Types for the documents in section 5, at `schemaVersion` 1, for `shadow-claim` only.
- `Create(definition, seed)`, `ValidatePlan(state, seat, plan)`, `Resolve(state, plansBySeat)`, `Project(state, seat)`, `ProjectPublic(state)`.
- `Resolve` requires both seats, returns one successor, and is deterministic in `turnOrder`.
- Strict JSON parse of one `turnPlan` and strict JSON serialize of the position fields of a `PlayerView`.
- The unit tests in section 8. They are the exit check. This proposal did not add or run them.

Slice 0 does not add HTTP, WebSocket, PostgreSQL, accounts, React, plan tables, or a second ruleset. It does not import Node I/O into the engine.

The following slice, only after slice 0 exists and is green, and only after the relevant ADRs are approved, is `SubmitPlan`: store input without bumping version, resolve once when the set is complete, and serve a filtered view of the committed successor. The React client comes after that, and it only renders views and submits plans.

---

## Decisions waiting on Jason

These two are not adopted:

1. **Realtime transport** — WebSocket plus the same submit on HTTPS POST ([ADR-003](#adr-003-realtime-transport)).
2. **Persistence** — PostgreSQL ([ADR-004](#adr-004-persistence)).

Already decided, and unchanged by leaving those ADRs open:

- **Language.** TypeScript. One Node.js process for the backend and the pure engine library. React/TypeScript client unchanged in role. No TypeScript exception for slice 0.
- **Repository.** GitHub `Adament-Loki/Jason-Stars-` at `http://github.com/Adament-Loki/Jason-Stars-`, local checkout `C:\Dev\repos\jason-stars`. No separate `game-platform` repository.
- **Turns.** Seats submit plans. The server validates each plan before the join, waits while a plan is missing, rejects a late plan for a closed turn, treats the same key and body as one input, and commits one new state version per resolution.
- **System of record.** Submitted turn plans are input, not state; the committed server game state is the system of record and the only authority for later turns, reconnects, and client views, and clients never hold a competing state.

No implementation starts from this document.
