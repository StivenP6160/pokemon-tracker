import { useEffect, useState } from 'react';
import { api } from '../api.js';

export default function TournamentsPage({ activeDeck }) {
  const [tournaments, setTournaments] = useState(null); // null = todavía cargando
  const [error, setError] = useState('');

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
      <h2>Torneos · {activeDeck.name}</h2>

      {error && <p className="error">{error}</p>}
      {!tournaments && !error && <p className="muted">Cargando torneos...</p>}

      {tournaments && (
        <>
          <p className="muted">Tienes {deckTournaments.length} torneo(s) con este deck.</p>
          <ul>
            {deckTournaments.map((t) => (
              <li key={t.id}>
                {t.name} · {t.played_on} · {t.wins}-{t.losses}-{t.ties}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}