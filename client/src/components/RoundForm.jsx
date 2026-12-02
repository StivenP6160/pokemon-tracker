import { useState } from 'react';
import DeckPicker from './DeckPicker.jsx';
import { ROUND_RESULTS, roundResultFromGames } from '../utils/tournaments.js';

const ROUND_TYPES = [
  { value: 'played', label: 'Jugada' },
  { value: 'id', label: 'ID' },
  { value: 'no_show', label: 'No show' },
  { value: 'bye', label: 'Bye' },
];

const GAME_RESULTS = [
  { value: 'win', label: 'W' },
  { value: 'loss', label: 'L' },
  { value: 'tie', label: 'T' },
];

const EMPTY_GAME = { result: null, went_first: null };

// Valores iniciales: vacíos para una ronda nueva, o los de la ronda que se edita
function initialValues(round) {
  if (!round) {
    return { type: 'played', oppIcons: ['', ''], games: [EMPTY_GAME], notes: '' };
  }

  const played = ['win', 'loss', 'tie'].includes(round.result);
  return {
    type: played ? 'played' : round.result,
    oppIcons: [round.opp_icons?.[0] ?? '', round.opp_icons?.[1] ?? ''],
    games: played
      ? round.games.map((g) => ({ result: g.result, went_first: g.went_first }))
      : [EMPTY_GAME],
    notes: round.notes ?? '',
  };
}

// ¿Se puede agregar otro juego? (sin pasarse del Bo y sin que nadie tenga ya 2 victorias)
function canAddGame(games, bestOf) {
  if (games.length >= bestOf) return false;
  const wins = games.filter((g) => g.result === 'win').length;
  const losses = games.filter((g) => g.result === 'loss').length;
  return wins < 2 && losses < 2;
}

export default function RoundForm({ round, nextNumber, bestOf, decks, onSubmit, onCancel }) {
  const start = initialValues(round);
  const [type, setType] = useState(start.type);
  const [oppIcons, setOppIcons] = useState(start.oppIcons);
  const [games, setGames] = useState(start.games);
  const [notes, setNotes] = useState(start.notes);
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);

  // Cambia un dato (result o went_first) de un juego, sin tocar los demás
  function updateGame(index, field, value) {
    setGames((prev) => prev.map((g, i) => (i === index ? { ...g, [field]: value } : g)));
  }

  function addGame() {
    setGames((prev) => [...prev, EMPTY_GAME]);
  }

  function removeLastGame() {
    setGames((prev) => prev.slice(0, -1));
  }

  // Vista previa del resultado: solo cuando todos los juegos tienen W/L/T
  const allMarked = games.every((g) => g.result !== null);
  const preview =
    type === 'played' && allMarked ? ROUND_RESULTS[roundResultFromGames(games)] : null;
  const score = `${games.filter((g) => g.result === 'win').length}-${
    games.filter((g) => g.result === 'loss').length
  }`;

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');

    const chosen = oppIcons.filter(Boolean);

    if (type === 'played') {
      if (chosen.length === 0) return setError('Elige el deck rival');
      if (!allMarked) return setError('Marca W, L o T en cada juego');
      if (games.some((g) => g.went_first === null)) return setError('Marca 1st o 2nd en cada juego');
    }

    setSending(true);
    try {
      await onSubmit({
        type,
        oppIcons: type === 'bye' ? [] : chosen, // un Bye no tiene rival
        games: type === 'played' ? games : [], // ID, No show y Bye no llevan juegos
        notes,
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <form className="tournament-form" onSubmit={handleSubmit}>
      <h3 className="subtitle">{round ? `Editar ronda ${round.round_number}` : `Ronda ${nextNumber}`}</h3>

      <fieldset>
        <legend>Tipo de ronda</legend>
        <div className="toggle-group">
          {ROUND_TYPES.map((t) => (
            <button
              key={t.value}
              type="button"
              className={`toggle ${type === t.value ? 'active' : ''}`}
              onClick={() => setType(t.value)}
            >
              {t.label}
            </button>
          ))}
        </div>
      </fieldset>

      {type !== 'bye' && (
        <DeckPicker
          label={type === 'played' ? 'Deck rival' : 'Deck rival (opcional)'}
          icons={oppIcons}
          onChange={setOppIcons}
          decks={decks}
        />
      )}

      {type === 'played' && (
        <fieldset>
          <legend>Juegos</legend>

          <div className="games-editor">
            {games.map((game, index) => (
              <div key={index} className="game-row">
                <span className="game-label">Juego {index + 1}</span>

                <div className="toggle-group">
                  {GAME_RESULTS.map((r) => (
                    <button
                      key={r.value}
                      type="button"
                      className={`toggle ${game.result === r.value ? `active ${r.value}` : ''}`}
                      onClick={() => updateGame(index, 'result', r.value)}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>

                <div className="toggle-group">
                  <button
                    type="button"
                    className={`toggle ${game.went_first === true ? 'active' : ''}`}
                    onClick={() => updateGame(index, 'went_first', true)}
                  >
                    1st
                  </button>
                  <button
                    type="button"
                    className={`toggle ${game.went_first === false ? 'active' : ''}`}
                    onClick={() => updateGame(index, 'went_first', false)}
                  >
                    2nd
                  </button>
                </div>

                {index > 0 && index === games.length - 1 && (
                  <button type="button" className="link danger" onClick={removeLastGame} title="Quitar juego">
                    ✕
                  </button>
                )}
              </div>
            ))}
          </div>

          {canAddGame(games, bestOf) && (
            <button type="button" className="btn-secondary" onClick={addGame}>
              + Agregar juego
            </button>
          )}
        </fieldset>
      )}

      {preview && (
        <p className="round-preview">
          Resultado de la ronda: <span className={`badge ${preview.className}`}>{preview.label}</span>
          <span className="num">({score})</span>
        </p>
      )}

      <label>
        Notas (opcional)
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Cómo fue la ronda, jugadas clave, el rival..."
          maxLength={2000}
        />
      </label>

      {error && <p className="error">{error}</p>}

      <div className="form-actions">
        <button type="submit" disabled={sending}>
          {sending ? 'Guardando...' : 'Guardar ronda'}
        </button>
        <button type="button" className="btn-secondary" onClick={onCancel}>
          Cancelar
        </button>
      </div>
    </form>
  );
}