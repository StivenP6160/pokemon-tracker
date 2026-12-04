// Textos de la modalidad
export const MODE_LABELS = { in_person: 'Presencial', online: 'Online' };

// Cómo se muestra cada resultado de ronda (texto y color de la etiqueta)
export const ROUND_RESULTS = {
  win: { label: 'Victoria', className: 'win' },
  loss: { label: 'Derrota', className: 'loss' },
  tie: { label: 'Empate', className: 'tie' },
  id: { label: 'ID', className: 'tie' },
  no_show: { label: 'No show', className: 'win' },
  bye: { label: 'Bye', className: 'win' },
};

// "2026-11-28" → "28 nov 2026"
// Le agregamos la hora para que JavaScript la lea en tu zona horaria y no se corra un día
export function formatDate(isoDate) {
  return new Date(`${isoDate}T00:00:00`).toLocaleDateString('es-CO', { dateStyle: 'medium' });
}

// Récord V-D-E de un torneo a partir de sus rondas
// (No show y Bye cuentan como victoria, ID como empate: igual que en el backend)
export function roundRecord(rounds) {
  return {
    wins: rounds.filter((r) => ['win', 'no_show', 'bye'].includes(r.result)).length,
    losses: rounds.filter((r) => r.result === 'loss').length,
    ties: rounds.filter((r) => ['tie', 'id'].includes(r.result)).length,
  };
}

// Resultado de la ronda según sus juegos: gana quien ganó más juegos
// (la misma regla del backend, para mostrar el resultado antes de guardar)
export function roundResultFromGames(games) {
  const wins = games.filter((g) => g.result === 'win').length;
  const losses = games.filter((g) => g.result === 'loss').length;
  if (wins > losses) return 'win';
  if (losses > wins) return 'loss';
  return 'tie';
}

// Puesto para mostrar: "3° de 64", o solo "3°" si no se sabe cuántos jugadores había.
// Si no hay puesto, devuelve null (no se muestra nada).
export function formatPlacement(placement, players) {
  if (!placement) return null;
  return players ? `${placement}° de ${players}` : `${placement}°`;
}