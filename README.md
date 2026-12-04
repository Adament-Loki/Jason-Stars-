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
- `engine` — pure generator, no I/O
- `backend` — HTTP API and the committed universe
- `web` — React map
- `tech-tree/scale42` — 42-level research tech tree (250 components, 41 hulls). Build spec: `docs/research-tree-cursor-prompt.md`. Validate with `python3 tech-tree/scale42/validate_scale42.py`.

The client does not import the engine. Accounts, WebSockets, and PostgreSQL are not part of this slice.
