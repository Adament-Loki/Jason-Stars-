CREATE TABLE games (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  status TEXT NOT NULL,
  year INTEGER NOT NULL,
  settings_json TEXT NOT NULL,
  universe_json TEXT NOT NULL,
  diplomacy_json TEXT NOT NULL,
  rules_version TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  last_opened_at TEXT
);

CREATE TABLE game_seats (
  game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  num INTEGER NOT NULL,
  kind TEXT NOT NULL,
  ai_json TEXT,
  race_snapshot_json TEXT NOT NULL,
  race_meta_json TEXT NOT NULL,
  race_source_json TEXT NOT NULL,
  team TEXT,
  alliance TEXT,
  color TEXT NOT NULL,
  PRIMARY KEY (game_id, num)
);

CREATE UNIQUE INDEX game_one_human ON game_seats(game_id) WHERE kind = 'human';

CREATE TABLE races (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  plural TEXT NOT NULL,
  prt TEXT NOT NULL,
  portrait INTEGER NOT NULL,
  sigil INTEGER NOT NULL,
  handicap_points INTEGER NOT NULL,
  locked INTEGER NOT NULL,
  envelope_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE app_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
