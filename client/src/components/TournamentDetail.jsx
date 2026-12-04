import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api } from '../api.js';
import DeckIcons from './DeckIcons.jsx';
import RoundForm from './RoundForm.jsx';
import TournamentStats from './TournamentStats.jsx';
import FinishForm from './FinishForm.jsx';
import {
  formatDate,
  formatPlacement,
  MODE_LABELS,
  ROUND_RESULTS,
  roundRecord,
} from '../utils/tournaments.js';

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

export default function TournamentDetail({ decks, onDeckCreated }) {
  const { id } = useParams(); // el número que viene en la URL: /torneos/5 → "5"
  const navigate = useNavigate();
  const [tournament, setTournament] = useState(null); // null = todavía cargando
  const [error, setError] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editingRound, setEditingRound] = useState(null); // null = ronda nueva
  const [busy, setBusy] = useState(false); // true mientras finaliza, reabre o borra
  const [finishing, setFinishing] = useState(false); // true = formulario de finalizar abierto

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

  function openNewRound() {
    setEditingRound(null);
    setFormOpen(true);
  }

  function openEditRound(round) {
    setEditingRound(round);
    setFormOpen(true);
  }

  function closeRoundForm() {
    setFormOpen(false);
    setEditingRound(null);
  }

  // Guarda la ronda (nueva o editada) y actualiza la pantalla con la respuesta del backend
  async function handleSaveRound({ oppIcons, ...round }) {
    let oppDeckId = null;

    // Si hay Pokémon rivales, los convertimos en un deck (lo crea si no existe)
    if (oppIcons.length > 0) {
      const opp = await api.resolveDeck(oppIcons);
      if (opp.created) onDeckCreated(opp.deck);
      oppDeckId = opp.deck.id;
    }

    const payload = { ...round, opp_deck_id: oppDeckId };
    const data = editingRound
      ? await api.updateRound(tournament.id, editingRound.id, payload)
      : await api.addRound(tournament.id, payload);

    setTournament(data.tournament);
    closeRoundForm();
  }

  async function handleDeleteRound(round) {
    if (!window.confirm(`¿Borrar la ronda ${round.round_number}?`)) return;

    try {
      const data = await api.deleteRound(tournament.id, round.id);
      setTournament(data.tournament);
    } catch (err) {
      alert(err.message);
    }
  }

    // Finaliza el torneo si está en curso, o lo reabre si ya estaba finalizado
  async function handleToggleFinished() {
    setBusy(true);
    try {
      const data = await api.setTournamentFinished(tournament.id, !tournament.finished_at);
      setTournament(data.tournament);
    } catch (err) {
      alert(err.message);
    } finally {
      setBusy(false);
    }
  }

  // Finaliza el torneo con el puesto y los jugadores del formulario
  async function handleFinish(result) {
    const data = await api.setTournamentFinished(tournament.id, true, result);
    setTournament(data.tournament);
    setFinishing(false);
  }

  async function handleDeleteTournament() {
    const ok = window.confirm(
      `¿Borrar el torneo "${tournament.name}" con todas sus rondas? Esto no se puede deshacer.`
    );
    if (!ok) return;

    setBusy(true);
    try {
      await api.deleteTournament(tournament.id);
      navigate('/torneos'); // de vuelta a la lista
    } catch (err) {
      alert(err.message);
      setBusy(false);
    }
  }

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
  const isFinished = Boolean(tournament.finished_at);
  const lastRoundId = tournament.rounds.at(-1)?.id; // solo la última ronda se puede borrar
  // El puesto solo se muestra si el torneo está finalizado
  const placementText = isFinished ? formatPlacement(tournament.placement, tournament.players) : null;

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
          {placementText && <span className="placement">{placementText}</span>}
          <span className="record-text">
            {record.wins}-{record.losses}-{record.ties}
          </span>
          <span className={`badge ${status}`}>
            {tournament.finished_at ? 'Finalizado' : 'En curso'}
          </span>
        </div>
      </div>

      {tournament.notes && <p className="match-notes">{tournament.notes}</p>}

            <div className="page-head">
        <h3 className="subtitle">Rondas</h3>
        {!isFinished && !formOpen && (
          <button type="button" onClick={openNewRound}>
            + Agregar ronda
          </button>
        )}
      </div>

      {formOpen && (
        <RoundForm
          key={editingRound?.id ?? 'new'}
          round={editingRound}
          nextNumber={tournament.rounds.length + 1}
          bestOf={tournament.best_of}
          decks={decks}
          onSubmit={handleSaveRound}
          onCancel={closeRoundForm}
        />
      )}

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
                <th></th>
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
                      {round.notes && <span className="round-notes">{round.notes}</span>}
                    </td>
                    <td>
                      <Games games={round.games} />
                    </td>
                    <td>
                      <span className={`badge ${result.className}`}>{result.label}</span>
                    </td>
                    <td>
                      {!isFinished && !formOpen && (
                        <div className="row-actions">
                          <button type="button" className="link" onClick={() => openEditRound(round)}>
                            Editar
                          </button>
                          {round.id === lastRoundId && (
                            <button
                              type="button"
                              className="link danger"
                              onClick={() => handleDeleteRound(round)}
                            >
                              Borrar
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <div className="tournament-stats">
        <h3 className="subtitle">Estadísticas del torneo</h3>
        <TournamentStats tournamentId={tournament.id} refreshKey={tournament} />
      </div>
      {!formOpen && finishing && (
        <FinishForm
          tournament={tournament}
          onSubmit={handleFinish}
          onCancel={() => setFinishing(false)}
        />
      )}

      {!formOpen && !finishing && (
        <div className="tournament-actions">
          {isFinished ? (
            <>
              <span className="muted small">
                Finalizado el{' '}
                {new Date(tournament.finished_at).toLocaleDateString('es-CO', { dateStyle: 'medium' })}
              </span>
              <button type="button" className="btn-secondary" onClick={handleToggleFinished} disabled={busy}>
                Reabrir torneo
              </button>
            </>
          ) : (
            <button type="button" onClick={() => setFinishing(true)} disabled={busy}>
              Finalizar torneo
            </button>
          )}

          <button type="button" className="link danger" onClick={handleDeleteTournament} disabled={busy}>
            Borrar torneo
          </button>
        </div>
      )}
    </section>
  );
}