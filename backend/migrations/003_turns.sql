CREATE TABLE game_states (
  game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  year INTEGER NOT NULL,
  state_version INTEGER NOT NULL,
  state_json TEXT NOT NULL,
  rules_version TEXT NOT NULL,
  PRIMARY KEY (game_id, year)
);

CREATE TABLE game_orders (
  game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  year INTEGER NOT NULL,
  seat INTEGER NOT NULL,
  orders_json TEXT NOT NULL,
  submitted INTEGER NOT NULL,
  draft_version INTEGER NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (game_id, year, seat)
);

CREATE TABLE game_views (
  game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  year INTEGER NOT NULL,
  seat INTEGER NOT NULL,
  view_json TEXT NOT NULL,
  PRIMARY KEY (game_id, year, seat)
);

CREATE TABLE game_events (
  game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  year INTEGER NOT NULL,
  seq INTEGER NOT NULL,
  event_json TEXT NOT NULL,
  PRIMARY KEY (game_id, year, seq)
);

CREATE TABLE game_battles (
  game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  year INTEGER NOT NULL,
  battle_id TEXT NOT NULL,
  battle_json TEXT NOT NULL,
  PRIMARY KEY (game_id, battle_id)
);

CREATE TABLE ai_memory (
  game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  seat INTEGER NOT NULL,
  memory_json TEXT NOT NULL,
  PRIMARY KEY (game_id, seat)
);
