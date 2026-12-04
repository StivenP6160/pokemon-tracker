import { useState } from 'react';
import { api } from '../api.js';

export default function AccountPage({ user }) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [sending, setSending] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSaved(false);

    if (!currentPassword) return setError('Escribe tu contraseña actual');
    if (newPassword.length < 8) return setError('La contraseña nueva debe tener mínimo 8 caracteres');
    if (newPassword !== confirmPassword) return setError('Las contraseñas nuevas no coinciden');
    if (newPassword === currentPassword) {
      return setError('La contraseña nueva debe ser distinta de la actual');
    }

    setSending(true);
    try {
      await api.changePassword(currentPassword, newPassword);
      setSaved(true);
      // Limpia los campos para que la contraseña no quede escrita en pantalla
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="card">
      <h2>Cuenta</h2>

      <p className="muted">
        Sesión iniciada como <strong>{user.username}</strong>
      </p>

      <form className="match-form account-form" onSubmit={handleSubmit}>
        <h3 className="subtitle">Cambiar contraseña</h3>

        <label>
          Contraseña actual
          <input
            type="password"
            autoComplete="current-password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
          />
        </label>

        <label>
          Contraseña nueva
          <input
            type="password"
            autoComplete="new-password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="Mínimo 8 caracteres"
          />
        </label>

        <label>
          Confirmar contraseña nueva
          <input
            type="password"
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
          />
        </label>

        {error && <p className="error">{error}</p>}
        {saved && <p className="form-success">✅ Contraseña actualizada</p>}

        <button type="submit" disabled={sending}>
          {sending ? 'Guardando...' : 'Cambiar contraseña'}
        </button>
      </form>
    </section>
  );
}