// Función base: hace el pedido a la API y maneja los errores
async function request(path, { method = 'GET', body } = {}) {
  const res = await fetch(`/api${path}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });

  if (res.status === 204) return null; // respuesta sin contenido (ej. al borrar)

  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    throw new Error(data.error ?? `Error ${res.status} en ${path}`);
  }
  return data;
}

// Funciones listas para usar desde los componentes
export const api = {
  me: () => request('/auth/me'),
  register: (username, password) =>
    request('/auth/register', { method: 'POST', body: { username, password } }),
  login: (username, password) =>
    request('/auth/login', { method: 'POST', body: { username, password } }),
  logout: () => request('/auth/logout', { method: 'POST' }),
  changePassword: (currentPassword, newPassword) =>
    request('/auth/password', { method: 'PUT', body: { currentPassword, newPassword } }),
  getDecks: () => request('/decks'),
  resolveDeck: (icons) => request('/decks/resolve', { method: 'POST', body: { icons } }),
  getMyDecks: () => request('/my-decks'),
  addMyDeck: (deckId) => request('/my-decks', { method: 'POST', body: { deck_id: deckId } }),
  removeMyDeck: (deckId) => request(`/my-decks/${deckId}`, { method: 'DELETE' }),
  getMatches: () => request('/matches'),
  createMatch: (match) => request('/matches', { method: 'POST', body: match }),
  deleteMatch: (id) => request(`/matches/${id}`, { method: 'DELETE' }),
  resetMatches: (deckId) => request(`/matches?my_deck_id=${deckId}`, { method: 'DELETE' }),
  getStats: (filters = {}) => request(`/stats?${new URLSearchParams(filters)}`),

  // ---------- Torneos ----------
  getTournaments: () => request('/tournaments'),
  getTournament: (id) => request(`/tournaments/${id}`),
  createTournament: (tournament) => request('/tournaments', { method: 'POST', body: tournament }),
  deleteTournament: (id) => request(`/tournaments/${id}`, { method: 'DELETE' }),
  setTournamentFinished: (id, finished, extra = {}) =>
    request(`/tournaments/${id}`, { method: 'PATCH', body: { finished, ...extra } }),
  getTournamentStats: (filters = {}) =>
    request(`/tournaments/stats?${new URLSearchParams(filters)}`),

  // ---------- Rondas ----------
  addRound: (tournamentId, round) =>
    request(`/tournaments/${tournamentId}/rounds`, { method: 'POST', body: round }),
  updateRound: (tournamentId, roundId, round) =>
    request(`/tournaments/${tournamentId}/rounds/${roundId}`, { method: 'PUT', body: round }),
  deleteRound: (tournamentId, roundId) =>
    request(`/tournaments/${tournamentId}/rounds/${roundId}`, { method: 'DELETE' }),
};