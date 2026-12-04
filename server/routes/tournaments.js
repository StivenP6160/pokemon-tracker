import { Router } from 'express';
import pool from '../db.js';

const router = Router();
const MODES = ['online', 'in_person'];
const BEST_OF = [1, 3];
const GAME_RESULTS = ['win', 'loss', 'tie'];
const ROUND_TYPES = ['played', 'id', 'no_show', 'bye'];
const EMPTY_RECORD = { total: 0, wins: 0, losses: 0, ties: 0 };

// Filtro común de las estadísticas: tus torneos y, si los mandas, un torneo o un deck.
// $1 = tu usuario, $2 = id del torneo (o null), $3 = id de tu deck (o null)
const STATS_FILTER = `
  t.user_id = $1
  AND ($2::int IS NULL OR t.id = $2)
  AND ($3::int IS NULL OR t.my_deck_id = $3)
`;

// ¿Es una fecha real con formato AAAA-MM-DD? (rechaza cosas como 2026-02-30)
function isValidDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

// Convierte un id de la URL en número; si no sirve, devuelve null
function parseId(raw) {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

// Número opcional: si no viene (null o undefined) es válido y queda en null.
// Si viene, tiene que ser un entero mayor o igual a "min".
function parseOptionalInt(value, min) {
  if (value === undefined || value === null) return { ok: true, value: null };
  if (Number.isInteger(value) && value >= min) return { ok: true, value };
  return { ok: false };
}

// Agrega los porcentajes a un récord (con 1 decimal)
function withRates(record) {
  const pct = (n) => (record.total === 0 ? 0 : Math.round((n / record.total) * 1000) / 10);
  return {
    ...record,
    win_rate: pct(record.wins),
    loss_rate: pct(record.losses),
    tie_rate: pct(record.ties),
  };
}

// ¿El deck existe y es global o del usuario?
async function deckIsVisible(deckId, userId) {
  const { rows } = await pool.query(
    'SELECT id FROM decks WHERE id = $1 AND (user_id IS NULL OR user_id = $2)',
    [deckId, userId]
  );
  return rows.length > 0;
}

// Busca un torneo del usuario (solo lo necesario para validar)
async function findTournament(id, userId) {
  const { rows } = await pool.query(
    'SELECT id, best_of, finished_at FROM tournaments WHERE id = $1 AND user_id = $2',
    [id, userId]
  );
  return rows[0] ?? null;
}

// Un torneo completo: datos, rondas y juegos de cada ronda
async function loadTournament(id, userId) {
  const { rows: found } = await pool.query(
    `SELECT t.id, t.name, to_char(t.played_on, 'YYYY-MM-DD') AS played_on,
            t.mode, t.best_of, t.notes, t.finished_at, t.created_at,
            t.placement, t.players,
            t.my_deck_id, d.name AS my_deck, d.icons AS my_icons
       FROM tournaments t
       JOIN decks d ON d.id = t.my_deck_id
      WHERE t.id = $1 AND t.user_id = $2`,
    [id, userId]
  );
  const tournament = found[0];
  if (!tournament) return null;

  const { rows: rounds } = await pool.query(
    `SELECT r.id, r.round_number, r.result, r.notes,
            r.opp_deck_id, opp.name AS opp_deck, opp.icons AS opp_icons
       FROM tournament_rounds r
       LEFT JOIN decks opp ON opp.id = r.opp_deck_id
      WHERE r.tournament_id = $1
      ORDER BY r.round_number`,
    [id]
  );

  const { rows: games } = await pool.query(
    `SELECT g.id, g.round_id, g.game_number, g.result, g.went_first
       FROM round_games g
       JOIN tournament_rounds r ON r.id = g.round_id
      WHERE r.tournament_id = $1
      ORDER BY g.game_number`,
    [id]
  );

  // A cada ronda le pegamos sus juegos
  tournament.rounds = rounds.map((round) => ({
    ...round,
    games: games.filter((g) => g.round_id === round.id),
  }));

  return tournament;
}

// Resultado de la ronda según sus juegos: gana quien ganó más juegos
function roundResultFromGames(games) {
  const wins = games.filter((g) => g.result === 'win').length;
  const losses = games.filter((g) => g.result === 'loss').length;
  if (wins > losses) return 'win';
  if (losses > wins) return 'loss';
  return 'tie';
}

// Revisa los datos de una ronda. Devuelve un mensaje de error, o null si todo está bien
function validateRound({ type, opp_deck_id, games, notes }, bestOf) {
  if (!ROUND_TYPES.includes(type)) return 'El tipo de ronda debe ser played, id, no_show o bye';
  if (opp_deck_id !== null && !Number.isInteger(opp_deck_id)) return 'El deck rival no es válido';
  if (typeof notes !== 'string' || notes.length > 2000) {
    return 'Las notas deben ser texto de máximo 2000 caracteres';
  }
  if (!Array.isArray(games)) return 'Los juegos deben ser una lista';

  // ID, No show y Bye: sin juegos (y el Bye, sin rival)
  if (type !== 'played') {
    if (games.length > 0) return 'Un ID, No show o Bye no lleva juegos';
    if (type === 'bye' && opp_deck_id !== null) return 'Un Bye no tiene rival';
    return null;
  }

  // Ronda jugada: rival obligatorio y entre 1 y best_of juegos
  if (opp_deck_id === null) return 'Elige el deck rival';
  if (games.length === 0 || games.length > bestOf) return `Registra entre 1 y ${bestOf} juegos`;

  let wins = 0;
  let losses = 0;
  for (const game of games) {
    if (wins === 2 || losses === 2) return 'Sobran juegos: alguien ya había ganado 2';
    if (!GAME_RESULTS.includes(game?.result)) return 'Cada juego debe ser win, loss o tie';
    if (typeof game.went_first !== 'boolean') return 'Indica si fuiste primero o segundo en cada juego';
    if (game.result === 'win') wins++;
    if (game.result === 'loss') losses++;
  }
  return null;
}

// Validaciones comunes para crear o editar una ronda.
// Devuelve { status, error } si algo falla, o { tournament, round } si todo está bien.
async function prepareRound(req) {
  const tournamentId = parseId(req.params.id);
  if (!tournamentId) return { status: 400, error: 'Id inválido' };

  const tournament = await findTournament(tournamentId, req.user.id);
  if (!tournament) return { status: 404, error: 'Torneo no encontrado' };
  if (tournament.finished_at) {
    return { status: 409, error: 'El torneo está finalizado. Reábrelo para editar sus rondas' };
  }

  const { type, opp_deck_id = null, games = [], notes = '' } = req.body ?? {};
  const round = { type, opp_deck_id, games, notes };

  const error = validateRound(round, tournament.best_of);
  if (error) return { status: 400, error };

  if (round.opp_deck_id !== null && !(await deckIsVisible(round.opp_deck_id, req.user.id))) {
    return { status: 400, error: 'El deck rival no existe' };
  }

  round.result = round.type === 'played' ? roundResultFromGames(round.games) : round.type;
  round.notes = round.notes.trim();
  return { tournament, round };
}

// Guarda los juegos de una ronda, numerados 1, 2, 3 según su orden
async function insertGames(client, roundId, games) {
  for (const [index, game] of games.entries()) {
    await client.query(
      'INSERT INTO round_games (round_id, game_number, result, went_first) VALUES ($1, $2, $3, $4)',
      [roundId, index + 1, game.result, game.went_first]
    );
  }
}

// ---------- ESTADÍSTICAS ----------
// Va ANTES de "/:id": si no, Express creería que "stats" es el id de un torneo.

router.get('/stats', async (req, res) => {
  // Filtros opcionales de la URL: ?tournament_id=1 o ?my_deck_id=67
  const { tournament_id, my_deck_id } = req.query;
  const tournamentId = tournament_id ? parseId(tournament_id) : null;
  const myDeckId = my_deck_id ? parseId(my_deck_id) : null;

  if (tournament_id && !tournamentId) {
    return res.status(400).json({ error: 'tournament_id inválido' });
  }
  if (my_deck_id && !myDeckId) {
    return res.status(400).json({ error: 'my_deck_id inválido' });
  }

  const params = [req.user.id, tournamentId, myDeckId];

  // Las 3 consultas no dependen entre sí: las lanzamos al mismo tiempo
  const [roundsResult, turnsResult, matchupsResult] = await Promise.all([
    // 1. Récord por rondas (No show y Bye = victoria, ID = empate)
    pool.query(
      `SELECT COUNT(*)::int AS total,
              (COUNT(*) FILTER (WHERE r.result IN ('win', 'no_show', 'bye')))::int AS wins,
              (COUNT(*) FILTER (WHERE r.result = 'loss'))::int AS losses,
              (COUNT(*) FILTER (WHERE r.result IN ('tie', 'id')))::int AS ties
         FROM tournament_rounds r
         JOIN tournaments t ON t.id = r.tournament_id
        WHERE ${STATS_FILTER}`,
      params
    ),

    // 2. Yendo primero / segundo, contado por juego
    pool.query(
      `SELECT g.went_first,
              COUNT(*)::int AS total,
              (COUNT(*) FILTER (WHERE g.result = 'win'))::int AS wins,
              (COUNT(*) FILTER (WHERE g.result = 'loss'))::int AS losses,
              (COUNT(*) FILTER (WHERE g.result = 'tie'))::int AS ties
         FROM round_games g
         JOIN tournament_rounds r ON r.id = g.round_id
         JOIN tournaments t ON t.id = r.tournament_id
        WHERE ${STATS_FILTER}
        GROUP BY g.went_first`,
      params
    ),

    // 3. Matchups: solo rondas jugadas (sin ID, No show ni Bye)
    pool.query(
      `SELECT d.id AS opp_deck_id, d.name AS opp_deck, d.icons AS opp_icons,
              COUNT(*)::int AS total,
              (COUNT(*) FILTER (WHERE r.result = 'win'))::int AS wins,
              (COUNT(*) FILTER (WHERE r.result = 'loss'))::int AS losses,
              (COUNT(*) FILTER (WHERE r.result = 'tie'))::int AS ties
         FROM tournament_rounds r
         JOIN tournaments t ON t.id = r.tournament_id
         JOIN decks d ON d.id = r.opp_deck_id
        WHERE ${STATS_FILTER}
          AND r.result IN ('win', 'loss', 'tie')
        GROUP BY d.id
        ORDER BY total DESC, d.name`,
      params
    ),
  ]);

  const turns = turnsResult.rows;
  const first = turns.find((row) => row.went_first === true);
  const second = turns.find((row) => row.went_first === false);

  res.json({
    rounds: withRates(roundsResult.rows[0]),
    going_first: withRates(first ? { ...first, went_first: undefined } : EMPTY_RECORD),
    going_second: withRates(second ? { ...second, went_first: undefined } : EMPTY_RECORD),
    by_matchup: matchupsResult.rows.map(withRates),
  });
});

// ---------- TORNEOS ----------

// Lista de torneos del usuario con su récord por rondas
router.get('/', async (req, res) => {
  const { rows } = await pool.query(
    `SELECT t.id, t.name, to_char(t.played_on, 'YYYY-MM-DD') AS played_on,
            t.mode, t.best_of, t.notes, t.finished_at, t.created_at,
            t.placement, t.players,
            t.my_deck_id, d.name AS my_deck, d.icons AS my_icons,
            COUNT(r.id)::int AS rounds,
            (COUNT(r.id) FILTER (WHERE r.result IN ('win', 'no_show', 'bye')))::int AS wins,
            (COUNT(r.id) FILTER (WHERE r.result = 'loss'))::int AS losses,
            (COUNT(r.id) FILTER (WHERE r.result IN ('tie', 'id')))::int AS ties
       FROM tournaments t
       JOIN decks d ON d.id = t.my_deck_id
       LEFT JOIN tournament_rounds r ON r.tournament_id = t.id
      WHERE t.user_id = $1
      GROUP BY t.id, d.id
      ORDER BY t.played_on DESC, t.created_at DESC`,
    [req.user.id]
  );
  res.json({ tournaments: rows });
});

// Un torneo con sus rondas y juegos
router.get('/:id', async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Id inválido' });

  const tournament = await loadTournament(id, req.user.id);
  if (!tournament) return res.status(404).json({ error: 'Torneo no encontrado' });

  res.json({ tournament });
});

// Crear un torneo
router.post('/', async (req, res) => {
  const { name, played_on, mode, best_of = 3, my_deck_id, notes = '' } = req.body ?? {};

  if (typeof name !== 'string' || name.trim().length === 0 || name.trim().length > 100) {
    return res.status(400).json({ error: 'El nombre es obligatorio (máximo 100 caracteres)' });
  }
  if (played_on !== undefined && !isValidDate(played_on)) {
    return res.status(400).json({ error: 'La fecha debe tener el formato AAAA-MM-DD' });
  }
  if (!MODES.includes(mode)) {
    return res.status(400).json({ error: 'El modo debe ser online o in_person' });
  }
  if (!BEST_OF.includes(best_of)) {
    return res.status(400).json({ error: 'El formato debe ser Bo1 o Bo3' });
  }
  if (!Number.isInteger(my_deck_id)) {
    return res.status(400).json({ error: 'Debes elegir tu deck' });
  }
  if (typeof notes !== 'string' || notes.length > 2000) {
    return res.status(400).json({ error: 'Las notas deben ser texto de máximo 2000 caracteres' });
  }
  if (!(await deckIsVisible(my_deck_id, req.user.id))) {
    return res.status(400).json({ error: 'El deck no existe' });
  }

  const { rows } = await pool.query(
    `INSERT INTO tournaments (user_id, name, played_on, mode, best_of, my_deck_id, notes)
     VALUES ($1, $2, COALESCE($3::date, CURRENT_DATE), $4, $5, $6, $7)
     RETURNING id`,
    [req.user.id, name.trim(), played_on ?? null, mode, best_of, my_deck_id, notes.trim()]
  );

  // Tu deck entra en tu caja (si ya estaba, no pasa nada)
  await pool.query(
    'INSERT INTO user_decks (user_id, deck_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
    [req.user.id, my_deck_id]
  );

  res.status(201).json({ tournament: await loadTournament(rows[0].id, req.user.id) });
});

// Finalizar o reabrir un torneo.
// body { finished: true, placement?, players? } → finaliza y guarda el puesto (opcionales)
// body { finished: false }                     → reabre (el puesto se conserva)
router.patch('/:id', async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Id inválido' });

  const { finished, placement, players } = req.body ?? {};
  if (typeof finished !== 'boolean') {
    return res.status(400).json({ error: 'Indica finished: true o false' });
  }

  const place = parseOptionalInt(placement, 1);
  const total = parseOptionalInt(players, 2);
  if (!place.ok) return res.status(400).json({ error: 'El puesto debe ser un número entero desde 1' });
  if (!total.ok) return res.status(400).json({ error: 'Los jugadores deben ser un número entero desde 2' });
  if (place.value !== null && total.value !== null && place.value > total.value) {
    return res.status(400).json({ error: 'El puesto no puede ser mayor que el número de jugadores' });
  }

  const { rowCount } = await pool.query(
    `UPDATE tournaments
        SET finished_at = CASE WHEN $1 THEN COALESCE(finished_at, now()) ELSE NULL END,
            placement   = CASE WHEN $1 THEN $4::int ELSE placement END,
            players     = CASE WHEN $1 THEN $5::int ELSE players END
      WHERE id = $2 AND user_id = $3`,
    [finished, id, req.user.id, place.value, total.value]
  );
  if (rowCount === 0) return res.status(404).json({ error: 'Torneo no encontrado' });

  res.json({ tournament: await loadTournament(id, req.user.id) });
});

// Borrar un torneo (sus rondas y juegos se borran solos por el CASCADE)
router.delete('/:id', async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Id inválido' });

  const { rowCount } = await pool.query(
    'DELETE FROM tournaments WHERE id = $1 AND user_id = $2',
    [id, req.user.id]
  );
  if (rowCount === 0) {
    return res.status(404).json({ error: 'Torneo no encontrado' });
  }
  res.status(204).end();
});

// ---------- RONDAS ----------

// Agregar una ronda al final del torneo
router.post('/:id/rounds', async (req, res) => {
  const prep = await prepareRound(req);
  if (prep.error) return res.status(prep.status).json({ error: prep.error });
  const { tournament, round } = prep;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const { rows } = await client.query(
      `INSERT INTO tournament_rounds (tournament_id, round_number, opp_deck_id, result, notes)
       VALUES (
         $1,
         (SELECT COALESCE(MAX(round_number), 0) + 1 FROM tournament_rounds WHERE tournament_id = $1),
         $2, $3, $4
       )
       RETURNING id`,
      [tournament.id, round.opp_deck_id, round.result, round.notes]
    );
    await insertGames(client, rows[0].id, round.games);

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  res.status(201).json({ tournament: await loadTournament(tournament.id, req.user.id) });
});

// Editar una ronda: cambia sus datos y reemplaza todos sus juegos
router.put('/:id/rounds/:roundId', async (req, res) => {
  const roundId = parseId(req.params.roundId);
  if (!roundId) return res.status(400).json({ error: 'Id de ronda inválido' });

  const prep = await prepareRound(req);
  if (prep.error) return res.status(prep.status).json({ error: prep.error });
  const { tournament, round } = prep;

  let found = true;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const { rowCount } = await client.query(
      `UPDATE tournament_rounds
          SET opp_deck_id = $1, result = $2, notes = $3
        WHERE id = $4 AND tournament_id = $5`,
      [round.opp_deck_id, round.result, round.notes, roundId, tournament.id]
    );

    if (rowCount === 0) {
      found = false;
      await client.query('ROLLBACK');
    } else {
      await client.query('DELETE FROM round_games WHERE round_id = $1', [roundId]);
      await insertGames(client, roundId, round.games);
      await client.query('COMMIT');
    }
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  if (!found) return res.status(404).json({ error: 'Ronda no encontrada' });
  res.json({ tournament: await loadTournament(tournament.id, req.user.id) });
});

// Borrar una ronda (solo la última, para que no queden huecos en la numeración)
router.delete('/:id/rounds/:roundId', async (req, res) => {
  const tournamentId = parseId(req.params.id);
  const roundId = parseId(req.params.roundId);
  if (!tournamentId || !roundId) return res.status(400).json({ error: 'Id inválido' });

  const tournament = await findTournament(tournamentId, req.user.id);
  if (!tournament) return res.status(404).json({ error: 'Torneo no encontrado' });
  if (tournament.finished_at) {
    return res.status(409).json({ error: 'El torneo está finalizado. Reábrelo para editar sus rondas' });
  }

  const { rows } = await pool.query(
    `SELECT r.round_number,
            (SELECT MAX(round_number) FROM tournament_rounds WHERE tournament_id = $2) AS last_number
       FROM tournament_rounds r
      WHERE r.id = $1 AND r.tournament_id = $2`,
    [roundId, tournament.id]
  );
  const target = rows[0];
  if (!target) return res.status(404).json({ error: 'Ronda no encontrada' });
  if (target.round_number !== target.last_number) {
    return res.status(409).json({ error: 'Solo puedes borrar la última ronda. Para corregir otra, edítala' });
  }

  await pool.query('DELETE FROM tournament_rounds WHERE id = $1', [roundId]);
  res.json({ tournament: await loadTournament(tournament.id, req.user.id) });
});

export default router;