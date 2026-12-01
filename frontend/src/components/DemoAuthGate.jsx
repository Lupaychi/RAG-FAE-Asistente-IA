import React, { useState } from 'react';
import BrandLogo from './BrandLogo.jsx';

/**
 * Pantalla principal de acceso para familias y visitantes (/).
 * - Entrada «Invitado» como opción más visible (HU-16, sin cuenta ni datos personales).
 * - Pestañas reales y funcionales de «Iniciar sesión» y «Crear cuenta» para familias (sin perfiles demo).
 * - El acceso de Administración/Backoffice vive separado en su propia ruta privada validada en servidor.
 */
export default function DemoAuthGate({ onEnter, onOpenHelp, theme, onToggleTheme }) {
  const [mode, setMode] = useState('login'); // 'login' | 'register' | 'recuperar'

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [showRegConfirm, setShowRegConfirm] = useState(false);
  const [nombre, setNombre] = useState('');
  const [tramoEdad, setTramoEdad] = useState('');
  const [codigoInvitacion, setCodigoInvitacion] = useState('');
  const [consentAccepted, setConsentAccepted] = useState(false);

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  const switchMode = (nextMode) => {
    setMode(nextMode);
    setErrorMsg('');
    setInfoMsg('');
    setPassword('');
    setConfirmPassword('');
    setShowLoginPassword(false);
    setShowRegPassword(false);
    setShowRegConfirm(false);
  };

  const renderEyeIcon = (visible) =>
    visible ? (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
        <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
        <line x1="1" y1="1" x2="23" y2="23" />
      </svg>
    ) : (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
        <circle cx="12" cy="12" r="3" />
      </svg>
    );

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');
    if (!email.trim() || !password) {
      setErrorMsg('Ingresa tu correo y contraseña.');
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
          portal: 'familia',
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok) {
        setErrorMsg(data.error || 'Correo o contraseña incorrectos.');
        return;
      }
      const u = data.user;
      onEnter({
        mode: 'familia',
        id: u.id,
        rol: u.rol,
        name: u.nombre,
        email: u.correo,
        context: u.context,
        perfil: u.perfil,
        duplaContacto: u.duplaContacto,
      });
    } catch {
      setErrorMsg('No fue posible conectar con el servidor.');
    } finally {
      setBusy(false);
    }
  };

  const handleRegisterSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');

    if (!email.trim() || !password) {
      setErrorMsg('Completa tu correo y contraseña.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('Las contraseñas no coinciden.');
      return;
    }
    if (password.length < 10 || !/[A-Z]/.test(password) || !/\d/.test(password)) {
      setErrorMsg('La contraseña debe tener al menos 10 caracteres, una letra mayúscula y un número.');
      return;
    }
    if (!consentAccepted) {
      setErrorMsg('Debes aceptar el consentimiento informado para crear tu cuenta.');
      return;
    }

    setBusy(true);
    try {
      const resp = await fetch('/api/auth/register', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          correo: email.trim(),
          password,
          nombre: nombre.trim(),
          tramoEdad,
          codigoInvitacion: codigoInvitacion.trim(),
          consentimientoAceptado: consentAccepted,
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok) {
        setErrorMsg(data.error || 'No se pudo crear la cuenta.');
        return;
      }
      const u = data.user;
      onEnter({
        mode: 'familia',
        id: u.id,
        rol: u.rol,
        name: u.nombre,
        email: u.correo,
        context: u.context,
        perfil: u.perfil,
        duplaContacto: u.duplaContacto,
      });
    } catch {
      setErrorMsg('Error de conexión al crear la cuenta.');
    } finally {
      setBusy(false);
    }
  };

  const handleRecoverSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');
    if (!email.trim()) {
      setErrorMsg('Ingresa tu correo registrado.');
      return;
    }
    setBusy(true);
    try {
      const resp = await fetch('/api/auth/recuperar-clave', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ correo: email.trim() }),
      });
      const data = await resp.json();
      setInfoMsg(
        `${data.mensaje || 'Si el correo está registrado, enviamos un enlace válido por 60 minutos.'} (Esto es una simulación solamente: no se envían correos reales.)`,
      );
    } catch {
      setErrorMsg('No se pudo procesar la solicitud.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="ed-gate">
      <header className="ed-masthead">
        <div className="ed-masthead-left">
          <BrandLogo />
        </div>

        <nav className="ed-masthead-right" aria-label="Acciones rápidas">
          <button
            type="button"
            className="icon-btn"
            title="Cambiar entre modo Sand (día) y Navy (noche)"
            aria-label="Cambiar tema día o noche"
            onClick={onToggleTheme}
          >
            {theme === 'sand' ? (
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" /></svg>
            ) : (
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 2v2" /><path d="M12 20v2" /><path d="m4.93 4.93 1.41 1.41" /><path d="m17.66 17.66 1.41 1.41" /><path d="M2 12h2" /><path d="M20 12h2" /><path d="m6.34 17.66-1.41 1.41" /><path d="m19.07 4.93-1.41 1.41" /></svg>
            )}
          </button>

          <button type="button" className="btn btn-help" onClick={onOpenHelp}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
            </svg>
            <span>Ayuda <span className="hide-xs">131 / 132 / 133</span></span>
          </button>
        </nav>
      </header>

      <main className="ed-main">
        <section className="ed-left" aria-label="Presentación">
          <h1 className="ed-headline">
            Un espacio sereno para acompañar, <em>a cualquier hora.</em>
          </h1>
          <p className="ed-prose">
            Cuando surge una duda de crianza, un desborde nocturno o una pregunta sobre derechos fuera del horario de tu dupla psicosocial, el asistente responde en lenguaje claro respaldado en normativa chilena y guías oficiales.
          </p>

          <dl className="ed-ledger">
            <div className="ed-ledger-row">
              <dt>Disponibilidad</dt>
              <dd>24 horas · 7 días</dd>
            </div>
            <div className="ed-ledger-row">
              <dt>Respaldo documental</dt>
              <dd>99+ fuentes oficiales y académicas citadas</dd>
            </div>
            <div className="ed-ledger-row">
              <dt>Privacidad</dt>
              <dd>Sin datos identificatorios del NNA (Ley 21.719)</dd>
            </div>
          </dl>
        </section>

        <section className="ed-right-card" aria-label="Acceso de familias e invitados">
          {/* HU-16: Entrada Invitado es la opción más visible, sin cuenta ni datos personales */}
          <div className="guest-hero-box">
            <h2 className="ed-form-heading">Entrar como Invitado</h2>
            <p className="ed-form-sub">
              Explora requisitos, dudas de crianza y ayuda cercana sin crear cuenta ni entregar datos personales.
            </p>
            <button
              type="button"
              className="ed-submit guest-primary-btn"
              onClick={() => onEnter({ mode: 'abierto', rol: 'invitado', name: null, email: null, context: null, perfil: null })}
            >
              <span>Continuar como Invitado (sin cuenta)</span>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <line x1="5" y1="12" x2="19" y2="12" /><polyline points="12 5 19 12 12 19" />
              </svg>
            </button>
          </div>

          <div className="auth-divider"><span>Cuenta de Familia</span></div>

          <div className="ed-segmented auth-role-tabs" role="tablist" aria-label="Acciones de cuenta familia">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              className={`ed-seg-btn${mode === 'login' ? ' active' : ''}`}
              onClick={() => switchMode('login')}
            >
              <span className="ed-seg-name">Iniciar sesión</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'register'}
              className={`ed-seg-btn${mode === 'register' ? ' active' : ''}`}
              onClick={() => switchMode('register')}
            >
              <span className="ed-seg-name">Crear cuenta</span>
            </button>
          </div>

          {mode === 'login' && (
            <>
              <form className="ed-form" onSubmit={handleLoginSubmit} noValidate>
                <div className="ed-field">
                  <label htmlFor="fam-login-email">Correo electrónico</label>
                  <input
                    id="fam-login-email"
                    type="email"
                    placeholder="tucorreo@ejemplo.cl"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    autoComplete="email"
                    required
                  />
                </div>
                <div className="ed-field">
                  <label htmlFor="fam-login-pass">Contraseña</label>
                  <div className="password-input-wrap">
                    <input
                      id="fam-login-pass"
                      type={showLoginPassword ? 'text' : 'password'}
                      placeholder="••••••••••"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      autoComplete="current-password"
                      required
                    />
                    <button
                      type="button"
                      className="password-toggle-btn"
                      onClick={() => setShowLoginPassword((prev) => !prev)}
                      aria-label={showLoginPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                      aria-pressed={showLoginPassword}
                      title={showLoginPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                    >
                      {renderEyeIcon(showLoginPassword)}
                    </button>
                  </div>
                </div>
                {errorMsg && <p className="auth-err" role="alert">{errorMsg}</p>}
                {infoMsg && <p className="auth-info" role="status">{infoMsg}</p>}
                <button type="submit" className="ed-open-btn family-submit-btn" disabled={busy}>
                  {busy ? 'Ingresando...' : 'Iniciar sesión'}
                </button>
              </form>

              <div className="auth-sublinks">
                <button type="button" className="auth-link-btn" onClick={() => switchMode('register')}>
                  ¿Primera vez? Crear cuenta
                </button>
                <button type="button" className="auth-link-btn" onClick={() => switchMode('recuperar')}>
                  Olvidé mi contraseña
                </button>
              </div>
            </>
          )}

          {mode === 'register' && (
            <form className="ed-form" onSubmit={handleRegisterSubmit} noValidate>
              <div className="ed-field">
                <label htmlFor="fam-reg-name">Tu nombre o alias (opcional)</label>
                <input
                  id="fam-reg-name"
                  type="text"
                  maxLength={60}
                  placeholder="Ej. María (nunca ingreses el nombre del niño/a)"
                  value={nombre}
                  onChange={(e) => setNombre(e.target.value)}
                  autoComplete="given-name"
                />
              </div>

              <div className="ed-field">
                <label htmlFor="fam-reg-email">Correo electrónico</label>
                <input
                  id="fam-reg-email"
                  type="email"
                  placeholder="tucorreo@ejemplo.cl"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                  required
                />
              </div>

              <div className="ed-field">
                <label htmlFor="fam-reg-pass">Contraseña (mín. 10 caracteres, 1 mayúscula y 1 número)</label>
                <div className="password-input-wrap">
                  <input
                    id="fam-reg-pass"
                    type={showRegPassword ? 'text' : 'password'}
                    placeholder="Ej. FamiliaSegura2026"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="new-password"
                    required
                  />
                  <button
                    type="button"
                    className="password-toggle-btn"
                    onClick={() => setShowRegPassword((prev) => !prev)}
                    aria-label={showRegPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                    aria-pressed={showRegPassword}
                    title={showRegPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  >
                    {renderEyeIcon(showRegPassword)}
                  </button>
                </div>
              </div>

              <div className="ed-field">
                <label htmlFor="fam-reg-pass2">Confirmar contraseña</label>
                <div className="password-input-wrap">
                  <input
                    id="fam-reg-pass2"
                    type={showRegConfirm ? 'text' : 'password'}
                    placeholder="Repite tu contraseña"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    autoComplete="new-password"
                    required
                  />
                  <button
                    type="button"
                    className="password-toggle-btn"
                    onClick={() => setShowRegConfirm((prev) => !prev)}
                    aria-label={showRegConfirm ? 'Ocultar confirmación de contraseña' : 'Mostrar confirmación de contraseña'}
                    aria-pressed={showRegConfirm}
                    title={showRegConfirm ? 'Ocultar confirmación de contraseña' : 'Mostrar confirmación de contraseña'}
                  >
                    {renderEyeIcon(showRegConfirm)}
                  </button>
                </div>
              </div>

              <div className="ed-field">
                <label htmlFor="fam-reg-tramo">Edad del niño/a de acogida (opcional)</label>
                <select
                  id="fam-reg-tramo"
                  className="nearby-select"
                  value={tramoEdad}
                  onChange={(e) => setTramoEdad(e.target.value)}
                >
                  <option value="">Prefiero no indicarlo ahora</option>
                  <option value="0-2">Niño/a de acogida: 0 a 2 años</option>
                  <option value="3-5">Niño/a de acogida: 3 a 5 años</option>
                  <option value="6-11">Niño/a de acogida: 6 a 11 años</option>
                  <option value="12-17">Niño/a de acogida: 12 a 17 años</option>
                </select>
              </div>

              <div className="ed-field">
                <label htmlFor="fam-reg-inv">Código de invitación de tu dupla (opcional)</label>
                <input
                  id="fam-reg-inv"
                  type="text"
                  placeholder="Si tu dupla te entregó un código, ingrésalo aquí"
                  value={codigoInvitacion}
                  onChange={(e) => setCodigoInvitacion(e.target.value)}
                />
              </div>

              <label className="auth-consent-check">
                <input
                  type="checkbox"
                  checked={consentAccepted}
                  onChange={(e) => setConsentAccepted(e.target.checked)}
                />
                <span>
                  Acepto el consentimiento informado (v1.0): mis conversaciones se guardan cifradas por 90 días, puedo descargarlas o borrarlas cuando quiera y ningún administrador puede leerlas (Ley 21.719).
                </span>
              </label>

              {errorMsg && <p className="auth-err" role="alert">{errorMsg}</p>}
              <button type="submit" className="ed-open-btn family-submit-btn" disabled={busy}>
                {busy ? 'Creando cuenta...' : 'Crear cuenta'}
              </button>
            </form>
          )}

          {mode === 'recuperar' && (
            <form className="ed-form" onSubmit={handleRecoverSubmit} noValidate>
              <p className="auth-info" role="note">
                <strong>Aviso:</strong> Esto es una simulación solamente (no envía correos reales).
              </p>
              <p className="ed-form-sub">
                Ingresa tu correo registrado para simular la solicitud de un enlace de recuperación de un solo uso válido por 60 minutos.
              </p>
              <div className="ed-field">
                <label htmlFor="rec-email">Correo registrado</label>
                <input
                  id="rec-email"
                  type="email"
                  placeholder="tucorreo@ejemplo.cl"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
              {errorMsg && <p className="auth-err" role="alert">{errorMsg}</p>}
              {infoMsg && <p className="auth-info" role="status">{infoMsg}</p>}
              <button type="submit" className="ed-open-btn family-submit-btn" disabled={busy}>
                {busy ? 'Enviando...' : 'Solicitar enlace (60 min)'}
              </button>
              <button type="button" className="auth-link-btn" onClick={() => switchMode('login')}>
                Volver a iniciar sesión
              </button>
            </form>
          )}
        </section>
      </main>

      <footer className="ed-footer">
        <span>Universidad San Sebastián · Ingeniería Civil en Informática</span>
        <span>Herramienta de orientación · No sustituye a tu dupla psicosocial</span>
      </footer>
    </div>
  );
}
