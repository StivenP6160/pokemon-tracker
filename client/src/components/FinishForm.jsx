import { useState } from 'react';

// Convierte el texto del campo en número: "" → null (vacío), "3" → 3.
// Si no es un entero (ej. "3.5" o "abc"), devuelve NaN para que la validación lo rechace.
function toOptionalInt(text) {
  if (text.trim() === '') return null;
  const n = Number(text);
  return Number.isInteger(n) ? n : NaN;
}

export default function FinishForm({ tournament, onSubmit, onCancel }) {
  // Si el torneo ya tenía puesto (porque lo reabriste), el formulario arranca con esos datos
  const [placement, setPlacement] = useState(tournament.placement?.toString() ?? '');
  const [players, setPlayers] = useState(tournament.players?.toString() ?? '');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');

    const place = toOptionalInt(placement);
    const total = toOptionalInt(players);

    if (Number.isNaN(place) || (place !== null && place < 1)) {
      return setError('El puesto debe ser un número entero desde 1');
    }
    if (Number.isNaN(total) || (total !== null && total < 2)) {
      return setError('Los jugadores deben ser un número entero desde 2');
    }
    if (place !== null && total !== null && place > total) {
      return setError('El puesto no puede ser mayor que el número de jugadores');
    }

    setSending(true);
    try {
      await onSubmit({ placement: place, players: total });
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <form className="tournament-form finish-form" onSubmit={handleSubmit}>
      <h3 className="subtitle">Finalizar torneo</h3>
      <p className="muted small">Los dos campos son opcionales: puedes dejarlos vacíos.</p>

      <div className="row">
        <label>
          Puesto final
          <input
            type="number"
            min="1"
            inputMode="numeric"
            value={placement}
            onChange={(e) => setPlacement(e.target.value)}
            placeholder="Ej: 3"
          />
        </label>
        <label>
          Jugadores
          <input
            type="number"
            min="2"
            inputMode="numeric"
            value={players}
            onChange={(e) => setPlayers(e.target.value)}
            placeholder="Ej: 64"
          />
        </label>
      </div>

      {error && <p className="error">{error}</p>}

      <div className="form-actions">
        <button type="submit" disabled={sending}>
          {sending ? 'Finalizando...' : 'Finalizar torneo'}
        </button>
        <button type="button" className="btn-secondary" onClick={onCancel}>
          Cancelar
        </button>
      </div>
    </form>
  );
}