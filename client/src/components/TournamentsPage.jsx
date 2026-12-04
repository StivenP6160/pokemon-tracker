import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { api } from '../api.js';
import TournamentForm from './TournamentForm.jsx';
import TournamentStats from './TournamentStats.jsx';
import { formatDate, formatPlacement, MODE_LABELS } from '../utils/tournaments.js';

// Del más reciente al más viejo (y si tienen la misma fecha, el último creado primero)
function sortTournaments(list) {
  return [...list].sort(
    (a, b) => b.played_on.localeCompare(a.played_on) || b.created_at.localeCompare(a.created_at)
  );
}

export default function TournamentsPage({ activeDeck }) {
  const [tournaments, setTournaments] = useState(null); // null = todavía cargando
  const [error, setError] = useState('');
  const [showForm, setShowForm] = useState(false);

  // Al abrir la página, pide tus torneos al backend
  useEffect(() => {
    let active = true;

    api
      .getTournaments()
      .then((data) => {
        if (active) setTournaments(data.tournaments);
      })
      .catch((err) => {
        if (active) setError(err.message);
      });

    return () => {
      active = false;
    };
  }, []);

  async function handleCreate(data) {
    const { tournament } = await api.createTournament(data);

    // El torneo nuevo no tiene rondas todavía: su récord empieza en 0-0-0
    const newItem = { ...tournament, rounds: 0, wins: 0, losses: 0, ties: 0 };
    setTournaments((prev) => sortTournaments([newItem, ...prev]));
    setShowForm(false);
  }

  if (!activeDeck) {
    return (
      <section className="card">
        <h2>Torneos</h2>
        <p className="muted">Elige o crea tu deck en el selector de arriba para ver tus torneos.</p>
      </section>
    );
  }

  // Solo los torneos jugados con el deck activo
  const deckTournaments = (tournaments ?? []).filter((t) => t.my_deck_id === activeDeck.id);

  return (
    <section className="card">
      <div className="page-head">
        <h2>Torneos · {activeDeck.name}</h2>
        {tournaments && !showForm && (
          <button type="button" onClick={() => setShowForm(true)}>
            + Nuevo torneo
          </button>
        )}
      </div>

      {showForm && (
        <TournamentForm
          activeDeck={activeDeck}
          onSubmit={handleCreate}
          onCancel={() => setShowForm(false)}
        />
      )}

      {error && <p className="error">{error}</p>}
      {!tournaments && !error && <p className="muted">Cargando torneos...</p>}

      {tournaments && deckTournaments.length === 0 && !showForm && (
        <p className="muted">Aún no tienes torneos con este deck. Crea el primero con «+ Nuevo torneo».</p>
      )}

      {deckTournaments.length > 0 && (
        <ul className="tournament-list">
          {deckTournaments.map((t) => (
            <li key={t.id}>
              <Link to={`/torneos/${t.id}`} className="tournament-item">
                <div className="tournament-info">
                  <span className="tournament-name">{t.name}</span>
                  <span className="tournament-meta">
                    <span>{formatDate(t.played_on)}</span>
                    <span>{MODE_LABELS[t.mode]}</span>
                    <span>Bo{t.best_of}</span>
                    <span>{t.rounds} ronda(s)</span>
                  </span>
                </div>

                <div className="tournament-record">
                  <span className="record-text">
                  {t.finished_at && t.placement && (
                    <span className="placement">{formatPlacement(t.placement, t.players)}</span>
                  )}
                    {t.wins}-{t.losses}-{t.ties}
                  </span>
                  <span className={`badge ${t.finished_at ? 'finished' : 'in-progress'}`}>
                    {t.finished_at ? 'Finalizado' : 'En curso'}
                  </span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {deckTournaments.length > 0 && (
        <div className="tournament-stats">
          <h3 className="subtitle">Resumen de tus torneos con este deck</h3>
          <TournamentStats key={activeDeck.id} deckId={activeDeck.id} />
        </div>
      )}
    </section>
  );
}