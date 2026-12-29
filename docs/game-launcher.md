# Game launcher

Local play starts at `/`. Saved games and the race library live in a SQLite file on this machine. The game window at `/game/:id` plays the stored game. Turns, storage, AI, and victory are in `docs/game-engine.md`.

## Run

```bash
npm install
npm run dev
```

Open `http://127.0.0.1:5173/`. Vite proxies `/api` to the backend on port 3001.

```bash
npm run build
npm start
```

`npm start` builds the client and serves it, with the API, from `http://127.0.0.1:3001/`.

`/admin` stays open on localhost. The launcher footer links to Admin tools and the race library.

## Routes

| Path | Screen |
| --- | --- |
| `/` | Launcher: Continue, Open, New Game |
| `/races` | Race library |
| `/new/editor` | Game Editor |
| `/new/events` | Random events |
| `/new/players` | Players |
| `/new/parameters` | Game parameters, review, and Create |
| `/game/:id` | Game window |
| `/admin` | Universe, research, ship designer, battle, and the tech editor |

Continue opens the most recently opened game. Open lists saved games and can import a game file. New Game is the four-screen flow: Game Editor, Random events, Players, then Game parameters. A fresh draft gets a generated name and a hidden seed. Cancel keeps the draft in sessionStorage. Create saves the game, opens it, clears the draft, and goes to the game window.

## Database

The file is `data/jason-stars.sqlite` under the repo root. Override it with `JASON_STARS_DB`. The file and its WAL companions are git-ignored. Tests use `:memory:` and do not write that file.

Stop the server, then reset:

```bash
npm run db:reset
```

That deletes the database file and recreates an empty migrated database. `npm run db:migrate` applies migrations without deleting saved games.

## Export and import

`GET /api/games/:id/export` returns one document:

```json
{
  "schema": "jason-stars.game",
  "version": 1,
  "settings": {},
  "seats": [],
  "initialDiplomacy": {},
  "universe": {},
  "play": {}
}
```

`play` is present once the game has a stored state. It carries the year, status, yearly states, orders, views, events, battles, and AI memory. Open → Import game file posts that document to `POST /api/games/import`. Import validates the settings, seats, diplomacy, and universe, then stores a new id. When `play` is present, import restores that played state. A file without `play` still opens at year 2400. Import does not mark the game opened, so Continue stays on the previous game until the imported game is opened.

## Race library and locked races

The race library is `/races`. A race file is an envelope `{ schema: "raceFile", meta, race }` or, when locked, `{ schema: "raceFile", meta, payload }`. A locked file is encrypted in the browser with AES-256-GCM. The library stores that envelope unchanged. The server never sees the password. Unlocking happens only in the browser. A locked public header has no PRT.

On the Players screen a locked race asks for the password before the seat is filled. The plaintext stays in memory. sessionStorage keeps the public header and drops the plaintext.

## Seats, teams, and alliances

A local game has exactly one human seat. Every other seat is AI, at full strength, with a persona.

A team is permanent. It is chosen at creation, cannot be broken, and teammates win together. An alliance is a starting friendship that can be broken later. A seat cannot be on a team and in an alliance with a teammate who named a different alliance group.

`computerAlliances` adds breakable starting friendships among AI seats that are not on a team. It does not friend the human seat, and it does not change teammates.

## Initial diplomacy

Create stores `InitialDiplomacy`:

```json
{
  "schema": "initialDiplomacy",
  "schemaVersion": 1,
  "relations": [
    { "from": 1, "to": 2, "relation": "enemy", "source": "default", "locked": false }
  ]
}
```

`relation` is `friend`, `neutral`, or `enemy`. `source` is `team`, `alliance`, `computerAlliances`, or `default`. Team friendships are locked. Alliance and computer-player friendships can be broken later. By default the human is an enemy of every other seat, and AI seats are neutral to each other.

## Victory

All seven conditions can be on: owns a percent of planets, tech level in a number of fields, exceeds a score, exceeds second place by a percent, production capacity, capital ships, and highest score after a number of years. At least one criterion is required. The minimum is 50 years. Last team standing is always on.

A condition met by a seat is met by its whole team. Teammates win together. Allies do not share victory. For "exceeds second place by P%", teammates are not counted as second place.
