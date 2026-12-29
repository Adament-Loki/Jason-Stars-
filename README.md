# Jason-Stars-

A modern take on an old game.

This repository is the game platform. Local play starts at the launcher, creates a seeded universe, and runs turns in the game window until a victory condition ends the game. The server is the system of record. The browser draws what the server returns.

## Run

```bash
npm install
npm test
npm run dev
```

Open `http://127.0.0.1:5173/` for the launcher: Continue, Open, and New Game. Vite proxies `/api` to the backend on port 3001. Admin tools, including the universe map and the tech editor, are at `/admin`. The tech editor reads `tech-tree/scale42`. No feature flag is required.

Saved games and the race library are in `data/jason-stars.sqlite`. Override the path with `JASON_STARS_DB`. Stop the server and run `npm run db:reset` to delete that file and start empty. Launcher routes, export format, teams, and victory are in `docs/game-launcher.md`. Turns, storage, AI, and victory are in `docs/game-engine.md`.

## Play a game

1. `npm run dev`, then open `http://127.0.0.1:5173/`.
2. New Game walks the Game Editor, Random events, Players, and Game parameters. One seat is human. The other seats are AI.
3. In the game window, set production, research, waypoints, and designs, then Submit turn.
4. Reports and Messages show battles and events. History opens an earlier year.
5. A winner needs at least 50 years. Back to launcher, then Continue, reopens the game.

Open → Export writes the played game, including state, orders, history, and views. Import restores that file as a new game.

```bash
npm run typecheck
npm run build
npm start
```

`npm start` builds the client and serves it, with the API, from one Node process at `http://127.0.0.1:3001/`.

## Layout

- `contracts` — universe JSON documents
- `engine` — pure generator and research rules, no I/O
- `backend` — HTTP API, the committed universe, and research state
- `web` — React map, race wizard, research screen, tech editor, and ship designer
- `tech-tree/scale42` — 42-level research tech tree (250 components, 41 hulls). Player docs: `docs/research-tree.md`. Validate with `npm run validate-tech`.
- `race-icons` — 25 original race portraits and matching sigils. Players name their own races.

The web client imports `@jason-stars/engine/race`, `@jason-stars/engine/research/client`, `@jason-stars/engine/events/client`, `@jason-stars/engine/design/client`, and `@jason-stars/engine/game/client` only. Local play stores games in SQLite. Accounts, WebSockets, and PostgreSQL are deferred.

## Ship designer

Two hosts share one designer. **Ship Designer** is the empire host (`/api/empire/designs`): the demo race's research, hulls locked until the tech tree says so, and design caps from Construction. **Ship Editor** is the standalone host (`/api/designs`): every part and hull, caps of 100, and the Hull Builder when `FEATURE_HULL_BUILDER` is not `false`.

`npm run design:balance -- <design-file.json>` prints a saved design's stats. Hull packs and design files are described in `docs/hull-packs.md` and `docs/design-files.md`. The overhaul plan is `docs/ship-designer-overhaul-plan.md`.
