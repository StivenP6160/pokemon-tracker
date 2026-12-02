import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { api } from '../api.js';
import DeckIcons from './DeckIcons.jsx';
import { formatDate, MODE_LABELS, ROUND_RESULTS, roundRecord } from '../utils/tournaments.js';

const GAME_LETTERS = { win: 'W', loss: 'L', tie: 'T' };

// Los juegos de una ronda: un cuadrito W/L/T por juego, con 1st/2nd debajo
function Games({ games }) {
  if (games.length === 0) return <span className="muted">—</span>;

  return (
    <div className="games">
      {games.map((g) => (
        <div key={g.id} className="game">
          <span className={`game-result ${g.result}`}>{GAME_LETTERS[g.result]}</span>
          <span className="game-turn">{g.went_first ? '1st' : '2nd'}</span>
        </div>
      ))}
    </div>
  );
}

export default function TournamentDetail() {
  const { id } = useParams(); // el número que viene en la URL: /torneos/5 → "5"
  const [tournament, setTournament] = useState(null); // null = todavía cargando
  const [error, setError] = useState('');

  // Pide el torneo al backend cada vez que cambia el id de la URL
  useEffect(() => {
    let active = true;

    api
      .getTournament(id)
      .then((data) => {
        if (active) setTournament(data.tournament);
      })
      .catch((err) => {
        if (active) setError(err.message);
      });

    return () => {
      active = false;
    };
  }, [id]);

  if (error) {
    return (
      <section className="card">
        <Link to="/torneos" className="back-link">← Volver a torneos</Link>
        <p className="error">{error}</p>
      </section>
    );
  }

  if (!tournament) {
    return (
      <section className="card">
        <p className="muted">Cargando torneo...</p>
      </section>
    );
  }

  const record = roundRecord(tournament.rounds);
  const status = tournament.finished_at ? 'finished' : 'in-progress';

  return (
    <section className="card">
      <Link to="/torneos" className="back-link">← Volver a torneos</Link>

      <div className="tournament-header">
        <div className="tournament-info">
          <h2>{tournament.name}</h2>
          <span className="tournament-meta">
            <span>{formatDate(tournament.played_on)}</span>
            <span>{MODE_LABELS[tournament.mode]}</span>
            <span>Bo{tournament.best_of}</span>
            <span className="deck-name">
              <DeckIcons icons={tournament.my_icons} />
              {tournament.my_deck}
            </span>
          </span>
        </div>

        <div className="tournament-record">
          <span className="record-text">
            {record.wins}-{record.losses}-{record.ties}
          </span>
          <span className={`badge ${status}`}>
            {tournament.finished_at ? 'Finalizado' : 'En curso'}
          </span>
        </div>
      </div>

      {tournament.notes && <p className="match-notes">{tournament.notes}</p>}

      <h3 className="subtitle">Rondas</h3>

      {tournament.rounds.length === 0 ? (
        <p className="muted">Aún no hay rondas en este torneo.</p>
      ) : (
        <div className="table-wrap">
          <table className="matchup-table">
            <thead>
              <tr>
                <th>Ronda</th>
                <th>Rival</th>
                <th>Juegos</th>
                <th>Resultado</th>
              </tr>
            </thead>
            <tbody>
              {tournament.rounds.map((round) => {
                const result = ROUND_RESULTS[round.result];
                return (
                  <tr key={round.id}>
                    <td className="num">R{round.round_number}</td>
                    <td>
                      {round.opp_deck ? (
                        <span className="deck-name">
                          <DeckIcons icons={round.opp_icons} />
                          {round.opp_deck}
                        </span>
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </td>
                    <td>
                      <Games games={round.games} />
                    </td>
                    <td>
                      <span className={`badge ${result.className}`}>{result.label}</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}