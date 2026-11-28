import { Router } from 'express';
import pool from '../db.js';

const router = Router();
const MODES = ['online', 'in_person'];
const BEST_OF = [1, 3];

// ¿Es una fecha real con formato AAAA-MM-DD? (rechaza cosas como 2026-02-30)
function isValidDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

// Convierte el :id de la URL en número; si no sirve, devuelve null
function parseId(raw) {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

// Lista de torneos del usuario con su récord por rondas
router.get('/', async (req, res) => {
  const { rows } = await pool.query(
    `SELECT t.id, t.name, to_char(t.played_on, 'YYYY-MM-DD') AS played_on,
            t.mode, t.best_of, t.notes, t.finished_at, t.created_at,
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

// Un torneo con sus rondas, y cada ronda con sus juegos
router.get('/:id', async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Id inválido' });

  const { rows: found } = await pool.query(
    `SELECT t.id, t.name, to_char(t.played_on, 'YYYY-MM-DD') AS played_on,
            t.mode, t.best_of, t.notes, t.finished_at, t.created_at,
            t.my_deck_id, d.name AS my_deck, d.icons AS my_icons
       FROM tournaments t
       JOIN decks d ON d.id = t.my_deck_id
      WHERE t.id = $1 AND t.user_id = $2`,
    [id, req.user.id]
  );
  const tournament = found[0];
  if (!tournament) return res.status(404).json({ error: 'Torneo no encontrado' });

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

  // El deck tiene que existir y ser global o tuyo
  const { rows: visible } = await pool.query(
    'SELECT id FROM decks WHERE id = $1 AND (user_id IS NULL OR user_id = $2)',
    [my_deck_id, req.user.id]
  );
  if (visible.length === 0) {
    return res.status(400).json({ error: 'El deck no existe' });
  }

  const { rows } = await pool.query(
    `INSERT INTO tournaments (user_id, name, played_on, mode, best_of, my_deck_id, notes)
     VALUES ($1, $2, COALESCE($3::date, CURRENT_DATE), $4, $5, $6, $7)
     RETURNING id, name, to_char(played_on, 'YYYY-MM-DD') AS played_on,
               mode, best_of, my_deck_id, notes, finished_at, created_at`,
    [req.user.id, name.trim(), played_on ?? null, mode, best_of, my_deck_id, notes.trim()]
  );

  // Tu deck entra en tu caja (si ya estaba, no pasa nada)
  await pool.query(
    'INSERT INTO user_decks (user_id, deck_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
    [req.user.id, my_deck_id]
  );

  res.status(201).json({ tournament: rows[0] });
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

export default router;