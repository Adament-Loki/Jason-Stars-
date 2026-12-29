# Game engine

Local play starts at the launcher and continues in the game window. One seat is human. Every other seat is AI, at full strength, with a persona. The local server stores the game in SQLite and generates a turn when every active seat has submitted.

The launcher screens, race library, teams, and alliances are in `docs/game-launcher.md`. This note covers the turn, storage, AI, and victory.

## Play a game

1. Run `npm run dev` and open `http://127.0.0.1:5173/`.
2. Choose **New Game**. The Game Editor sets the name, size, density, and player positions. The seed is generated and kept with the draft.
3. Random events sets the rate for each event kind.
4. On Players, each seat starts with a race. Exactly one seat is Human. Each AI seat has a persona. A team is permanent and teammates win together. An alliance is a starting friendship that can be broken later.
5. On Game parameters, review victory and create the game. The window opens at year 2400.
6. On the map, set planet queues, fleet waypoints, research, and designs. Submit turn. The AI seats play from their own views, then the year advances.
7. Reports lists planets, fleets, designs, battles, and scores. Messages lists the events from the turn that just resolved. History opens a stored year and turns order edits off.
8. A winner needs at least 50 years. Last team standing is always on. After a finish, Keep playing continues the same game. Resign leaves that seat idle.
9. Back to launcher returns to Continue. Continue reopens the last opened game, including a finished one.

Saved games live in `data/jason-stars.sqlite`, or `JASON_STARS_DB`. Stop the server before `npm run db:reset`.

## Turn pipeline

The human edits a draft. Submit marks that draft submitted. Each active AI seat then reads its `PlayerView`, messages, map size, and the public rules bundle, writes orders, and stores memory in `ai_memory`. When every active seat is in, `generateTurn` runs the 35 steps in spec §7 and commits the next year.

A repeated submit for a year that already generated returns the current status and does not generate again. If the human has not submitted, the game waits. There is no AI takeover.

Dead and resigned seats are not waited for. After the human resigns, submit keeps generating AI years until the game finishes or a winner is already recorded.

## Storage

`GameStore` is the storage boundary. The SQLite store keeps:

- one `game_states` row per year
- orders and yearly player views
- events and battles
- AI memory
- the rules bundle pinned at creation

`GET /api/games/:id/export` writes a `jason-stars.game` version 1 document. Besides settings, seats, initial diplomacy, and the universe, a played game includes `play`: year, status, states, orders, views, events, battles, and AI memory. `POST /api/games/import` recreates the opening, then restores `play` when that field is present. An older file without `play` still opens at year 2400.

Restarting the server reads the same file. The game resumes at the stored year with the same state hash. Replaying the saved orders from the opening state produces those same hashes.

## AI

The AI workspace reads only the seat's view. It never reads `GameState`. Personas are Balanced, Technologist, Expansionist, Militarist, Industrialist, Random, and Custom. Launcher labels for the first four poles are Balanced, Researcher, Expander, and Warmonger.

Teammates stay locked friends. A militarist breaks a breakable alliance. The other personas keep it. Packets, stargates, and mine laying are ordered only when the seat already has the matching part. Hazard routes use scanned hazards. The last 20 decision traces stay in AI memory.

`npm run soak:ci` is the pull-request soak. The nightly workflow runs the longer soak and is not a pull-request gate.

## Victory

Victory settings are copied onto the game at creation. Years elapsed are `year - 2400`, checked before the year advances. The seven conditions are optional. At least one criterion is required, and the minimum is 50 years. Last team standing is always on. A teammate's planets, production, and capital ships count for the team. Alliance members stay separate.

After Keep playing, a recorded winner list stops a second finish.

## Deferred

These stay out of the local workflow:

- Google Drive play-by-file and the Cloud Function runner
- A hosted server with accounts, PostgreSQL, SSE, and deploy

`GameStore` stays the storage boundary so a later store can be added. The engine, contracts, and AI stay free of local-server assumptions.
