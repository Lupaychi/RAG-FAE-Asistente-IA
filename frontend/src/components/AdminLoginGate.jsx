import React, { useState } from 'react';
import BrandLogo from './BrandLogo.jsx';

/**
 * Ruta privada secreta de acceso a Administración (validada en servidor vía ADMIN_PORTAL_SLUG).
 * - Sin perfiles demo ni códigos de prueba expuestos.
 * - Exige correo institucional, contraseña y código 2FA TOTP de 6 dígitos (RFC 6238).
 * - Enruta automáticamente según rol (admin_tecnico, curador o dupla) bajo matriz RBAC.
 */
export default function AdminLoginGate({ portalSlug = '', onEnter, onOpenHelp, theme, onToggleTheme }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    if (!email.trim() || !password || totpCode.trim().length !== 6) {
      setErrorMsg('Completa tu correo institucional, contraseña y código 2FA de 6 dígitos.');
      return;
    }
    setBusy(true);
    try {
      const resp = await fetch('/api/auth/login', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          correo: email.trim(),
          password,
          portal: 'admin',
          portalSlug,
          totpCode: totpCode.trim(),
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok) {
        setErrorMsg(data.error || 'Credenciales o código 2FA inválidos.');
        return;
      }
      const u = data.user;
      onEnter({
        mode: 'backoffice',
        id: u.id,
        rol: u.rol,
        name: u.nombre,
        email: u.correo,
        context: null,
        perfil: null,
      });
    } catch {
      setErrorMsg('Error de conexión con el servicio de autenticación.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="ed-gate">
      <header className="ed-masthead">
        <div className="ed-masthead-left">
          <BrandLogo onGoHome={() => { window.location.href = '/'; }} />
        </div>
        <nav className="ed-masthead-right" aria-label="Acciones rápidas">
          <a href="/" className="btn-home-nav">
            Volver al asistente
          </a>
          <button
            type="button"
            className="icon-btn"
            aria-label="Cambiar tema día o noche"
            onClick={onToggleTheme}
          >
            {theme === 'sand' ? '☾' : '☀'}
          </button>
          <button type="button" className="btn btn-help" onClick={onOpenHelp}>
            <span>Ayuda <span className="hide-xs">131 / 132 / 133</span></span>
          </button>
        </nav>
      </header>

      <main className="admin-login-main">
        <section className="ed-right-card admin-login-card" aria-labelledby="admin-login-title">
          <div className="ed-card-top">
            <span className="bo-role-badge">Acceso restringido · Ruta privada</span>
            <h1 id="admin-login-title" className="ed-form-heading" style={{ marginTop: 8 }}>
              Administración FAE Chile
            </h1>
            <p className="ed-form-sub">
              Ingreso exclusivo para equipo autorizado (administrador técnico, curador del Observatorio y dupla psicosocial) con verificación en dos pasos (2FA).
            </p>
          </div>

          <form className="ed-form" onSubmit={handleSubmit} noValidate>
            <div className="ed-field">
              <label htmlFor="admin-email">Correo institucional</label>
              <input
                id="admin-email"
                type="email"
                placeholder="nombre@uss.cl"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="username"
                required
              />
            </div>

            <div className="ed-field">
              <label htmlFor="admin-pass">Contraseña</label>
              <input
                id="admin-pass"
                type="password"
                placeholder="••••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                required
              />
            </div>

            <div className="ed-field">
              <label htmlFor="admin-totp">Código 2FA (6 dígitos de tu app autenticadora)</label>
              <input
                id="admin-totp"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                placeholder="000000"
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                required
              />
            </div>

            {errorMsg && <p className="auth-err" role="alert">{errorMsg}</p>}

            <button type="submit" className="ed-submit guest-primary-btn" disabled={busy}>
              {busy ? 'Verificando credenciales y 2FA...' : 'Ingresar a Administración'}
            </button>
          </form>

          <p className="ed-footnote">
            Protegido con bloqueo por fuerza bruta, cookies HttpOnly y cierre automático tras 30 minutos de inactividad. Ningún rol accede a conversaciones de familias (PRI-09).
          </p>
        </section>
      </main>
    </div>
  );
}
