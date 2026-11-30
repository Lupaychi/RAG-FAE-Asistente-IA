import React, { useEffect, useState } from 'react';
import BrandLogo from './BrandLogo.jsx';

const CAT_LABELS = {
  'CAT-01': 'Normativa y derechos',
  'CAT-02': 'Vínculo y salud mental',
  'CAT-03': 'Transiciones y egreso',
  'CAT-04': 'Crianza y formación',
  'CAT-05': 'Autocuidado',
};

const TRAMO_LABELS = {
  '0-2': '0–2 años',
  '3-5': '3–5 años',
  '6-11': '6–11 años',
  '12-17': '12–17 años',
};

/**
 * Dashboard de Administración — Estética minimalista neutra (independiente del chat de familias).
 * - PRI-09: Ningún rol tiene acceso a conversaciones privadas de familias.
 * - HU-61: Nube de preguntas accesible (con tabla alternativa y CSV) bajo umbral >= 5 (PRI-07).
 * - HU-48 / HU-55: Radio de búsqueda configurable para admin_tecnico.
 * - HU-44: Emisión de invitaciones de un solo uso para dupla.
 */
export default function BackofficePanel({ session, theme, onToggleTheme, onLogout }) {
  const rol = session?.rol;
  const canSeeCloud = rol === 'curador' || rol === 'admin_tecnico';
  const isAdmin = rol === 'admin_tecnico';
  const isDupla = rol === 'dupla';

  const [activeTab, setActiveTab] = useState(isDupla ? 'invitaciones' : 'analitica');
  const [cloud, setCloud] = useState({
    umbral_minimo: 5,
    contador_casos_rojo: 0,
    total_terminos_visibles: 0,
    resumen: {
      total_consultas_visibles: 0,
      total_sin_evidencia: 0,
      porcentaje_cobertura: 100,
      por_categoria: [],
      por_tramo: [],
    },
    terminos: [],
  });
  const [selectedTerm, setSelectedTerm] = useState(null);
  const [fCat, setFCat] = useState('');
  const [fTramo, setFTramo] = useState('');
  const [fNivel, setFNivel] = useState('');
  const [viewMode, setViewMode] = useState('nube'); // 'nube' | 'tabla'

  const [radioKm, setRadioKm] = useState(2);
  const [paramMsg, setParamMsg] = useState('');
  const [auditEvents, setAuditEvents] = useState([]);
  const [inviteProg, setInviteProg] = useState('FAE PRO Puerto Montt');
  const [generatedInvite, setGeneratedInvite] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [loadingCloud, setLoadingCloud] = useState(false);

  const loadCloud = async () => {
    if (!canSeeCloud) return;
    setLoadingCloud(true);
    setErrorMsg('');
    const params = new URLSearchParams();
    if (fCat) params.set('categoria', fCat);
    if (fTramo) params.set('tramo_edad', fTramo);
    if (fNivel) params.set('nivel', fNivel);
    const qs = params.toString();
    try {
      const r = await fetch(`/api/backoffice/nube-palabras${qs ? `?${qs}` : ''}`, { credentials: 'include' });
      const d = await r.json();
      if (r.ok && d.ok) {
        setCloud(d);
        setSelectedTerm((prev) => d.terminos.find((t) => t.termino === prev?.termino) || d.terminos[0] || null);
      } else {
        setErrorMsg(d.error || 'No se pudo cargar la analítica.');
      }
    } catch {
      setErrorMsg('No se pudo conectar con el servidor.');
    } finally {
      setLoadingCloud(false);
    }
  };

  useEffect(() => {
    if (canSeeCloud) loadCloud();
  }, [canSeeCloud, fCat, fTramo, fNivel]);

  useEffect(() => {
    fetch('/api/emergencia/contenidos')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d?.radio_busqueda_km) setRadioKm(d.radio_busqueda_km); })
      .catch(() => {});

    if (isAdmin) {
      fetch('/api/auth/auditoria', { credentials: 'include' })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => { if (d?.ok) setAuditEvents(d.eventos || []); })
        .catch(() => {});
    }
  }, [isAdmin]);

  const handleSaveRadio = async (e) => {
    e.preventDefault();
    setParamMsg('');
    try {
      const r = await fetch('/api/backoffice/parametros', {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ radio_busqueda_km: Number(radioKm) }),
      });
      const d = await r.json();
      if (r.ok && d.ok) {
        setParamMsg(`Guardado: radio activo en ${d.parametros.radio_busqueda_km} km.`);
      } else {
        setParamMsg(d.error || 'No se pudo guardar.');
      }
    } catch {
      setParamMsg('Error de conexión.');
    }
  };

  const handleGenerateInvite = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    try {
      const r = await fetch('/api/auth/invitaciones', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ programa: inviteProg }),
      });
      const d = await r.json();
      if (r.ok && d.ok) setGeneratedInvite(d.token);
      else setErrorMsg(d.error || 'No se pudo generar la invitación.');
    } catch {
      setErrorMsg('Error de conexión.');
    }
  };

  const terminos = cloud.terminos || [];
  const maxCount = Math.max(1, ...terminos.map((t) => t.conteo));
  const totalConsultas = cloud.resumen?.total_consultas_visibles ?? terminos.reduce((s, t) => s + t.conteo, 0);
  const cobertura = cloud.resumen?.porcentaje_cobertura ?? 100;
  const sinEvidenciaTotal = cloud.resumen?.total_sin_evidencia ?? 0;
  const categoriasTop = cloud.resumen?.por_categoria || [];
  const maxCatCount = Math.max(1, ...categoriasTop.map((c) => c.conteo));

  const exportCsvUrl = (() => {
    const p = new URLSearchParams();
    if (fCat) p.set('categoria', fCat);
    if (fTramo) p.set('tramo_edad', fTramo);
    if (fNivel) p.set('nivel', fNivel);
    const qs = p.toString();
    return `/api/backoffice/nube-palabras/exportar.csv${qs ? `?${qs}` : ''}`;
  })();

  const roleLabel =
    rol === 'admin_tecnico' ? 'Administrador Técnico' : rol === 'curador' ? 'Curador Observatorio' : 'Dupla Psicosocial';

  return (
    <div className={`adm-app${theme === 'navy' ? ' adm-dark' : ' adm-light'}`}>
      {/* Barra lateral minimalista independiente del chat */}
      <aside className="adm-sidebar" aria-label="Navegación de administración">
        <div className="adm-brand">
          <BrandLogo compact onGoHome={() => { window.location.href = '/'; }} />
          <span className="adm-console-tag">Consola · {roleLabel}</span>
        </div>

        <nav className="adm-nav">
          {canSeeCloud && (
            <button
              type="button"
              className={`adm-nav-item${activeTab === 'analitica' ? ' active' : ''}`}
              onClick={() => setActiveTab('analitica')}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 3v18h18"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/></svg>
              <span>Analítica y nube</span>
            </button>
          )}
          {isAdmin && (
            <>
              <button
                type="button"
                className={`adm-nav-item${activeTab === 'parametros' ? ' active' : ''}`}
                onClick={() => setActiveTab('parametros')}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/></svg>
                <span>Parámetros</span>
              </button>
              <button
                type="button"
                className={`adm-nav-item${activeTab === 'auditoria' ? ' active' : ''}`}
                onClick={() => setActiveTab('auditoria')}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/></svg>
                <span>Auditoría</span>
                <span className="adm-nav-count">{auditEvents.length}</span>
              </button>
            </>
          )}
          {isDupla && (
            <button
              type="button"
              className={`adm-nav-item${activeTab === 'invitaciones' ? ' active' : ''}`}
              onClick={() => setActiveTab('invitaciones')}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><line x1="19" y1="8" x2="19" y2="14"/><line x1="22" y1="11" x2="16" y2="11"/></svg>
              <span>Invitaciones</span>
            </button>
          )}
        </nav>

        <div className="adm-sidebar-foot">
          <div className="adm-user-box">
            <span className="adm-user-email">{session?.email}</span>
            <span className="adm-user-meta">
              {session?.mfaVerificado ? '2FA activo' : '2FA temporalmente desactivado'} · PRI-09 · 30 min
            </span>
          </div>
          <div className="adm-foot-actions">
            <button type="button" className="adm-ghost-btn" onClick={onToggleTheme}>
              {theme === 'navy' ? 'Tema claro' : 'Tema oscuro'}
            </button>
            <button type="button" className="adm-ghost-btn" onClick={onLogout}>
              Cerrar sesión
            </button>
          </div>
        </div>
      </aside>

      {/* Contenido principal limpio */}
      <main className="adm-main" role="main">
        {errorMsg && (
          <div className="adm-alert" role="alert">
            <span>{errorMsg}</span>
            <button type="button" className="adm-link-btn" onClick={loadCloud}>Reintentar</button>
          </div>
        )}

        {canSeeCloud && activeTab === 'analitica' && (
          <>
            <header className="adm-page-head">
              <div>
                <h1 className="adm-h1">Observatorio de Consultas</h1>
                <p className="adm-subtitle">
                  Métricas anónimas y agregadas (umbral mínimo ≥ {cloud.umbral_minimo}). Sin acceso a conversaciones privadas.
                </p>
              </div>
              <div className="adm-head-right">
                <div className="adm-seg" role="group" aria-label="Cambiar vista">
                  <button type="button" className={`adm-seg-item${viewMode === 'nube' ? ' active' : ''}`} onClick={() => setViewMode('nube')}>
                    Nube
                  </button>
                  <button type="button" className={`adm-seg-item${viewMode === 'tabla' ? ' active' : ''}`} onClick={() => setViewMode('tabla')}>
                    Tabla
                  </button>
                </div>
                <a href={exportCsvUrl} className="adm-primary-btn" download>
                  Exportar CSV
                </a>
              </div>
            </header>

            {/* 4 KPIs minimalistas */}
            <section className="adm-kpis" aria-label="Resumen cuantitativo">
              <div className="adm-kpi">
                <span className="adm-kpi-k">Consultas agregadas</span>
                <strong className="adm-kpi-v">{totalConsultas}</strong>
                <span className="adm-kpi-s">Nivel verde y amarillo</span>
              </div>
              <div className="adm-kpi">
                <span className="adm-kpi-k">Temas sobre umbral</span>
                <strong className="adm-kpi-v">{terminos.length}</strong>
                <span className="adm-kpi-s">Mínimo {cloud.umbral_minimo} menciones</span>
              </div>
              <div className="adm-kpi">
                <span className="adm-kpi-k">Cobertura del corpus</span>
                <strong className="adm-kpi-v">{cobertura}%</strong>
                <span className="adm-kpi-s">{sinEvidenciaTotal} consultas sin evidencia</span>
              </div>
              <div className="adm-kpi">
                <span className="adm-kpi-k">Alertas rojo</span>
                <strong className="adm-kpi-v">{cloud.contador_casos_rojo}</strong>
                <span className="adm-kpi-s">Solo contador · 0 términos</span>
              </div>
            </section>

            {/* Filtros sobrios */}
            <section className="adm-filters" role="group" aria-label="Filtros">
              <select aria-label="Filtrar por categoría" className="adm-select" value={fCat} onChange={(e) => setFCat(e.target.value)}>
                <option value="">Todas las áreas</option>
                {Object.entries(CAT_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>{lbl}</option>
                ))}
              </select>
              <select aria-label="Filtrar por tramo de edad" className="adm-select" value={fTramo} onChange={(e) => setFTramo(e.target.value)}>
                <option value="">Todas las edades</option>
                {Object.entries(TRAMO_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>{lbl}</option>
                ))}
              </select>
              <select aria-label="Filtrar por nivel de semáforo" className="adm-select" value={fNivel} onChange={(e) => setFNivel(e.target.value)}>
                <option value="">Verde y amarillo</option>
                <option value="verde">Solo verde</option>
                <option value="amarillo">Solo amarillo</option>
              </select>
              {(fCat || fTramo || fNivel) && (
                <button type="button" className="adm-link-btn" onClick={() => { setFCat(''); setFTramo(''); setFNivel(''); }}>
                  Restablecer
                </button>
              )}
              {loadingCloud && <span className="adm-loading-lbl">Actualizando…</span>}
            </section>

            {/* Grid principal 2 columnas */}
            <div className="adm-grid">
              <section className="adm-card" aria-labelledby="adm-cloud-heading">
                <div className="adm-card-head">
                  <h2 id="adm-cloud-heading" className="adm-h2">Frecuencia de temas</h2>
                  <span className="adm-caption">Selecciona un término para inspeccionar</span>
                </div>

                {terminos.length === 0 ? (
                  <p className="adm-empty">
                    Sin términos con {cloud.umbral_minimo} o más consultas para estos filtros.
                  </p>
                ) : viewMode === 'nube' ? (
                  <>
                    <div className="adm-cloud" role="list" aria-label="Nube visual de palabras clave">
                      {terminos.map((t) => {
                        const ratio = t.conteo / maxCount;
                        const size = (0.86 + ratio * 0.56).toFixed(2);
                        return (
                          <button
                            key={t.termino}
                            type="button"
                            role="listitem"
                            className={`adm-tag${selectedTerm?.termino === t.termino ? ' active' : ''}`}
                            style={{ fontSize: `${size}rem` }}
                            onClick={() => setSelectedTerm(t)}
                          >
                            <span>{t.termino}</span>
                            <em>{t.conteo}</em>
                          </button>
                        );
                      })}
                    </div>

                    <div className="adm-rank">
                      {terminos.map((t) => {
                        const pct = totalConsultas > 0 ? Math.round((t.conteo / totalConsultas) * 100) : 0;
                        const w = Math.max(6, Math.round((t.conteo / maxCount) * 100));
                        return (
                          <button
                            key={t.termino}
                            type="button"
                            className={`adm-rank-row${selectedTerm?.termino === t.termino ? ' active' : ''}`}
                            onClick={() => setSelectedTerm(t)}
                          >
                            <div className="adm-rank-top">
                              <span className="adm-rank-name">{t.termino}</span>
                              <span className="adm-rank-num">{t.conteo} <small>({pct}%)</small></span>
                            </div>
                            <div className="adm-bar-bg">
                              <div className="adm-bar-fg" style={{ width: `${w}%` }} />
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </>
                ) : null}

                {/* Tabla accesible siempre presente para lectores de pantalla y visible en modo Tabla */}
                <div className={viewMode === 'tabla' ? 'adm-table-wrap' : 'sr-only'}>
                  <table className="adm-table">
                    <caption>Términos más consultados ordenados por frecuencia (mínimo {cloud.umbral_minimo} consultas)</caption>
                    <thead>
                      <tr>
                        <th scope="col">Término</th>
                        <th scope="col">Consultas</th>
                        <th scope="col">Peso</th>
                        <th scope="col">Sin evidencia</th>
                        <th scope="col">Área</th>
                      </tr>
                    </thead>
                    <tbody>
                      {terminos.map((t) => {
                        const pct = totalConsultas > 0 ? Math.round((t.conteo / totalConsultas) * 100) : 0;
                        return (
                          <tr key={t.termino}>
                            <td>
                              <button type="button" className="adm-link-btn" onClick={() => setSelectedTerm(t)}>
                                {t.termino}
                              </button>
                            </td>
                            <td>{t.conteo}</td>
                            <td>{pct}%</td>
                            <td>{t.conteo_sin_evidencia}</td>
                            <td>{t.categorias.map((c) => CAT_LABELS[c] || c).join(', ') || 'General'}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>

              <aside className="adm-side">
                <section className="adm-card" aria-live="polite">
                  <div className="adm-card-head">
                    <h2 className="adm-h2">Inspector</h2>
                  </div>

                  {selectedTerm ? (
                    <div className="adm-detail">
                      <div className="adm-detail-title">{selectedTerm.termino}</div>
                      <div className="adm-detail-sub">
                        {selectedTerm.conteo} consultas ·{' '}
                        {totalConsultas > 0 ? Math.round((selectedTerm.conteo / totalConsultas) * 100) : 0}% del volumen visible
                      </div>

                      <div className="adm-pills">
                        {(selectedTerm.categorias || []).map((c) => (
                          <span key={c} className="adm-pill accent">{CAT_LABELS[c] || c}</span>
                        ))}
                        {(selectedTerm.tramos || []).map((tr) => (
                          <span key={tr} className="adm-pill">{TRAMO_LABELS[tr] || tr}</span>
                        ))}
                      </div>

                      {selectedTerm.tendencia_semanal?.length > 0 && (
                        <div>
                          <div className="adm-label">Tendencia semanal</div>
                          <div className="adm-spark">
                            {selectedTerm.tendencia_semanal.map((s) => {
                              const mx = Math.max(1, ...selectedTerm.tendencia_semanal.map((x) => x.total));
                              const h = Math.max(14, Math.round((s.total / mx) * 52));
                              return (
                                <div key={s.semana} className="adm-spark-col">
                                  <span className="adm-spark-val">{s.total}</span>
                                  <div className="adm-spark-bar" style={{ height: `${h}px` }} />
                                  <span className="adm-spark-lbl">{s.semana.slice(-3)}</span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      <div>
                        <div className="adm-label">Brechas sin evidencia (HU-52)</div>
                        {selectedTerm.preguntas_sin_respuesta?.length > 0 ? (
                          <ul className="adm-gaps">
                            {selectedTerm.preguntas_sin_respuesta.map((p, idx) => (
                              <li key={idx}>
                                <span>{p.consulta_anonimizada}</span>
                                <strong>{p.frecuencia}</strong>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="adm-empty-sm">Sin brechas sobre umbral ({cloud.umbral_minimo}).</p>
                        )}
                      </div>
                    </div>
                  ) : (
                    <p className="adm-empty-sm">Selecciona un término de la lista.</p>
                  )}
                </section>

                {categoriasTop.length > 0 && (
                  <section className="adm-card">
                    <div className="adm-card-head">
                      <h2 className="adm-h2">Distribución por área</h2>
                    </div>
                    <div className="adm-rank">
                      {categoriasTop.map((c) => (
                        <div key={c.categoria_id} className="adm-cat-item">
                          <div className="adm-rank-top">
                            <span className="adm-rank-name">{CAT_LABELS[c.categoria_id] || c.categoria_id}</span>
                            <span className="adm-rank-num">{c.conteo}</span>
                          </div>
                          <div className="adm-bar-bg">
                            <div className="adm-bar-fg muted" style={{ width: `${Math.max(8, Math.round((c.conteo / maxCatCount) * 100))}%` }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                )}
              </aside>
            </div>
          </>
        )}

        {isAdmin && activeTab === 'parametros' && (
          <section className="adm-card adm-narrow" aria-labelledby="adm-param-h">
            <h1 id="adm-param-h" className="adm-h1">Parámetros del sistema</h1>
            <p className="adm-subtitle">
              Ajustes en vivo sin redesplegar código (HU-48). El cálculo geográfico permanece 100 % en el navegador (PRI-13).
            </p>
            <form className="adm-form" onSubmit={handleSaveRadio}>
              <label className="adm-field">
                <span>Radio de búsqueda local (km)</span>
                <input
                  type="number"
                  step="0.5"
                  min="0.5"
                  max="50"
                  value={radioKm}
                  onChange={(e) => setRadioKm(e.target.value)}
                />
              </label>
              <button type="submit" className="adm-primary-btn">Guardar cambio</button>
              {paramMsg && <p className="adm-ok-msg" role="status">{paramMsg}</p>}
            </form>
          </section>
        )}

        {isAdmin && activeTab === 'auditoria' && (
          <section className="adm-card" aria-labelledby="adm-audit-h">
            <div className="adm-card-head">
              <div>
                <h1 id="adm-audit-h" className="adm-h1">Registro de auditoría</h1>
                <p className="adm-subtitle">Eventos de autenticación y administración sin texto de conversaciones (RNF-18).</p>
              </div>
            </div>
            <div className="adm-table-wrap">
              <table className="adm-table">
                <caption>Auditoría técnica inmutable</caption>
                <thead>
                  <tr>
                    <th scope="col">Evento</th>
                    <th scope="col">Rol</th>
                    <th scope="col">Recurso</th>
                    <th scope="col">Estado</th>
                    <th scope="col">Fecha</th>
                  </tr>
                </thead>
                <tbody>
                  {auditEvents.length === 0 ? (
                    <tr><td colSpan={5} className="adm-empty-sm">Sin eventos recientes en esta instancia.</td></tr>
                  ) : (
                    auditEvents.slice(0, 30).map((ev) => (
                      <tr key={ev.id}>
                        <td><strong>{ev.accion}</strong></td>
                        <td>{ev.actorRol}</td>
                        <td>{ev.recurso}</td>
                        <td><span className={`adm-status ${ev.resultado}`}>{ev.resultado}</span></td>
                        <td>{new Date(ev.creadoEn).toLocaleString('es-CL')}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {isDupla && activeTab === 'invitaciones' && (
          <section className="adm-card adm-narrow" aria-labelledby="adm-dup-h">
            <h1 id="adm-dup-h" className="adm-h1">Invitaciones de un solo uso</h1>
            <p className="adm-subtitle">
              Emite códigos de 30 días para vincular familias a tu programa. Ninguna dupla puede leer conversaciones privadas (PRI-09).
            </p>
            <form className="adm-form" onSubmit={handleGenerateInvite}>
              <label className="adm-field">
                <span>Nombre del programa FAE</span>
                <input type="text" value={inviteProg} onChange={(e) => setInviteProg(e.target.value)} required />
              </label>
              <button type="submit" className="adm-primary-btn">Generar código</button>
            </form>
            {generatedInvite && (
              <div className="adm-ok-msg" role="status">
                Código generado: <strong>{generatedInvite}</strong>
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
