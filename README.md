# Jason-Stars-

A modern take on an old game.

This repository is the game platform. The first playable slice is the universe: a seeded map of planets. The server generates that map and is the system of record. The browser draws what the server returns.

## Run

```bash
npm install
npm test
npm run dev
```

Vite serves the map and proxies `/api` to the backend on port 3001.

```bash
npm run typecheck
npm run build
npm start
```

`npm start` builds the client and serves it, with the API, from one Node process.

## Layout

- `contracts` — universe JSON documents
- `engine` — pure generator and research rules, no I/O
- `backend` — HTTP API, the committed universe, and research state
- `web` — React map, race wizard, and research screen
- `tech-tree/scale42` — 42-level research tech tree (250 components, 41 hulls). Player docs: `docs/research-tree.md`. Validate with `npm run validate-tech`.
- `race-icons` — 25 original race portraits and matching sigils. Players name their own races.

The web client imports `@jason-stars/engine/race` and `@jason-stars/engine/research/client` only. Accounts, WebSockets, and PostgreSQL are not part of this slice.
