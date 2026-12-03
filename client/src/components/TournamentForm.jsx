import { useState } from 'react';
import DeckIcons from './DeckIcons.jsx';

const MODES = [
  { value: 'in_person', label: 'Presencial' },
  { value: 'online', label: 'Online' },
];

const FORMATS = [
  { value: 3, label: 'Bo3' },
  { value: 1, label: 'Bo1' },
];

// La fecha de hoy en tu zona horaria, con formato AAAA-MM-DD
function todayLocal() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export default function TournamentForm({ activeDeck, onSubmit, onCancel }) {
  const [name, setName] = useState('');
  const [playedOn, setPlayedOn] = useState(todayLocal);
  const [mode, setMode] = useState('in_person');
  const [bestOf, setBestOf] = useState(3);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');

    if (!name.trim()) return setError('Ponle un nombre al torneo');
    if (!playedOn) return setError('Elige la fecha del torneo');

    setSending(true);
    try {
      await onSubmit({
        name: name.trim(),
        played_on: playedOn,
        mode,
        best_of: bestOf,
        my_deck_id: activeDeck.id,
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
      <h3 className="subtitle">Nuevo torneo</h3>

      <div className="playing-with">
        <span className="muted">Jugando con</span>
        <span className="deck-name">
          <DeckIcons icons={activeDeck.icons} />
          <strong>{activeDeck.name}</strong>
        </span>
      </div>

      <div className="row">
        <label>
          Nombre
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ej: Regional Medellín, Liga del sábado..."
            maxLength={100}
          />
        </label>
        <label>
          Fecha
          <input type="date" value={playedOn} onChange={(e) => setPlayedOn(e.target.value)} />
        </label>
      </div>

      <div className="row">
        <fieldset>
          <legend>Modalidad</legend>
          <div className="toggle-group">
            {MODES.map((m) => (
              <button
                key={m.value}
                type="button"
                className={`toggle ${mode === m.value ? 'active' : ''}`}
                onClick={() => setMode(m.value)}
              >
                {m.label}
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend>Formato</legend>
          <div className="toggle-group">
            {FORMATS.map((f) => (
              <button
                key={f.value}
                type="button"
                className={`toggle ${bestOf === f.value ? 'active' : ''}`}
                onClick={() => setBestOf(f.value)}
              >
                {f.label}
              </button>
            ))}
          </div>
        </fieldset>
      </div>

      <label>
        Notas (opcional)
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Lista que llevaste, cambios de último momento..."
          maxLength={2000}
        />
      </label>

      {error && <p className="error">{error}</p>}

      <div className="form-actions">
        <button type="submit" disabled={sending}>
          {sending ? 'Creando...' : 'Crear torneo'}
        </button>
        <button type="button" className="btn-secondary" onClick={onCancel}>
          Cancelar
        </button>
      </div>
    </form>
  );
}