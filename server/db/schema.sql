-- USUARIOS
CREATE TABLE IF NOT EXISTS users (
  id            SERIAL PRIMARY KEY,
  username      TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- DECKS (user_id vacío = deck global del meta; con user_id = deck propio de alguien)
CREATE TABLE IF NOT EXISTS decks (
  id         SERIAL PRIMARY KEY,
  name       TEXT NOT NULL,
  format     TEXT NOT NULL DEFAULT 'TEF-30C',
  user_id    INTEGER REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE NULLS NOT DISTINCT (name, format, user_id)
);

-- PARTIDAS
CREATE TABLE IF NOT EXISTS matches (
  id          SERIAL PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  my_deck_id  INTEGER NOT NULL REFERENCES decks(id),
  opp_deck_id INTEGER NOT NULL REFERENCES decks(id),
  went_first  BOOLEAN NOT NULL,
  result      TEXT NOT NULL CHECK (result IN ('win', 'loss', 'tie')),
  notes       TEXT NOT NULL DEFAULT '',
  played_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS matches_user_idx ON matches (user_id, played_at DESC);

-- Íconos de cada deck (nombres de Pokémon) y el id del deck en Limitless
ALTER TABLE decks ADD COLUMN IF NOT EXISTS icons TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE decks ADD COLUMN IF NOT EXISTS limitless_id TEXT UNIQUE;

-- Matchups del meta calculados desde Limitless.
-- Cada partida se guarda en las dos direcciones: A vs B y B vs A.
CREATE TABLE IF NOT EXISTS meta_matchups (
  deck_a     TEXT NOT NULL,
  deck_b     TEXT NOT NULL,
  wins       INTEGER NOT NULL DEFAULT 0,
  losses     INTEGER NOT NULL DEFAULT 0,
  ties       INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (deck_a, deck_b)
);

-- Los decks que juega cada usuario (su "caja de decks")
CREATE TABLE IF NOT EXISTS user_decks (
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  deck_id    INTEGER NOT NULL REFERENCES decks(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, deck_id)
);

-- Todo deck con el que el usuario ya registró partidas, entra en su caja
INSERT INTO user_decks (user_id, deck_id)
SELECT DISTINCT user_id, my_deck_id FROM matches
ON CONFLICT DO NOTHING;

-- ============================================================
-- TORNEOS (fase D). Las partidas de testeo siguen en "matches".
-- ============================================================

-- Un torneo: nombre, fecha, online/presencial, tu deck y si es Bo1 o Bo3
CREATE TABLE IF NOT EXISTS tournaments (
  id          SERIAL PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  played_on   DATE NOT NULL DEFAULT CURRENT_DATE,
  mode        TEXT NOT NULL CHECK (mode IN ('online', 'in_person')),
  best_of     INTEGER NOT NULL DEFAULT 3 CHECK (best_of IN (1, 3)),
  my_deck_id  INTEGER NOT NULL REFERENCES decks(id),
  notes       TEXT NOT NULL DEFAULT '',
  finished_at TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS tournaments_user_idx ON tournaments (user_id, played_on DESC);

-- Cada ronda de un torneo.
-- id = Intentional Draw, no_show = el rival no se presentó, bye = ronda libre.
CREATE TABLE IF NOT EXISTS tournament_rounds (
  id            SERIAL PRIMARY KEY,
  tournament_id INTEGER NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
  round_number  INTEGER NOT NULL CHECK (round_number > 0),
  opp_deck_id   INTEGER REFERENCES decks(id),
  result        TEXT NOT NULL CHECK (result IN ('win', 'loss', 'tie', 'id', 'no_show', 'bye')),
  notes         TEXT NOT NULL DEFAULT '',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tournament_id, round_number),
  -- Si la ronda se jugó (win/loss/tie), el deck rival es obligatorio
  CHECK (result NOT IN ('win', 'loss', 'tie') OR opp_deck_id IS NOT NULL)
);

-- Cada juego dentro de una ronda (hasta 3 en un Bo3)
CREATE TABLE IF NOT EXISTS round_games (
  id          SERIAL PRIMARY KEY,
  round_id    INTEGER NOT NULL REFERENCES tournament_rounds(id) ON DELETE CASCADE,
  game_number INTEGER NOT NULL CHECK (game_number BETWEEN 1 AND 3),
  result      TEXT NOT NULL CHECK (result IN ('win', 'loss', 'tie')),
  went_first  BOOLEAN NOT NULL,
  UNIQUE (round_id, game_number)
);

-- Puesto final en el torneo y cuántos jugadores había (los dos son opcionales)
ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS placement INTEGER CHECK (placement > 0);
ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS players   INTEGER CHECK (players > 1);