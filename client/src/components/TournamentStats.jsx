import { useEffect, useState } from 'react';
import { api } from '../api.js';
import DeckIcons from './DeckIcons.jsx';
import { RecordBar, StatTile } from './StatsPanel.jsx';

// Estadísticas de torneos. Con tournamentId: las de un torneo.
// Con deckId: las de todos tus torneos con ese deck.
// refreshKey: cuando cambia, vuelve a pedir los datos.
export default function TournamentStats({ tournamentId, deckId, refreshKey }) {
  const [stats, setStats] = useState(null); // null = todavía cargando
  const [error, setError] = useState('');

  useEffect(() => {
    const filters = {};
    if (tournamentId) filters.tournament_id = tournamentId;
    if (deckId) filters.my_deck_id = deckId;

    let active = true;

    api
      .getTournamentStats(filters)
      .then((data) => {
        if (active) {
          setStats(data);
          setError('');
        }
      })
      .catch((err) => {
        if (active) setError(err.message);
      });

    return () => {
      active = false;
    };
  }, [tournamentId, deckId, refreshKey]);

  if (error) return <p className="error">{error}</p>;
  if (!stats) return <p className="muted">Cargando estadísticas...</p>;
  if (stats.rounds.total === 0) {
    return <p className="muted">Todavía no hay rondas para calcular estadísticas.</p>;
  }

  return (
    <>
      <div className="legend">
        <span><i className="swatch win" /> Victoria</span>
        <span><i className="swatch loss" /> Derrota</span>
        <span><i className="swatch tie" /> Empate</span>
      </div>

      <div className="stat-tiles">
        <StatTile title="Rondas · % victorias" stats={stats.rounds} />
        <StatTile title="Yendo primero · por juego" stats={stats.going_first} />
        <StatTile title="Yendo segundo · por juego" stats={stats.going_second} />
      </div>

      <h4 className="subtitle">Matchups</h4>

      {stats.by_matchup.length === 0 ? (
        <p className="muted">Sin rondas jugadas todavía (ID, No show y Bye no cuentan aquí).</p>
      ) : (
        <div className="table-wrap">
          <table className="matchup-table">
            <thead>
              <tr>
                <th>Rival</th>
                <th>Rondas</th>
                <th>V-D-E</th>
                <th>% Victorias</th>
              </tr>
            </thead>
            <tbody>
              {stats.by_matchup.map((m) => (
                <tr key={m.opp_deck_id}>
                  <td>
                    <span className="deck-name">
                      <DeckIcons icons={m.opp_icons} />
                      {m.opp_deck}
                    </span>
                  </td>
                  <td className="num">{m.total}</td>
                  <td className="num">
                    {m.wins}-{m.losses}-{m.ties}
                  </td>
                  <td>
                    <div className="rate-cell">
                      <RecordBar stats={m} />
                      <span className="num">{m.win_rate}%</span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}