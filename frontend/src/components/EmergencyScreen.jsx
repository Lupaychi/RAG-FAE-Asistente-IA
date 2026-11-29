import React, { useState } from 'react';

/**
 * Pantalla dedicada de emergencia serena y rápida (HU-57, RNF-02, COR-10).
 * Principios obligatorios:
 * 1. Botones de llamada primero, grandes y con una sola acción por botón.
 * 2. Debajo, mensaje breve de contención y máximo 3 pasos cortos fijos (nunca LLM).
 * 3. Tono visual sereno: sin parpadeos, sin sirenas, sin mayúsculas sostenidas.
 * 4. Nunca pide datos personales ni muestra canales en estado 'por_validar'.
 */
export default function EmergencyScreen({
  viewModel,
  session,
  onClose,
  onOpenPuente,
  onOpenNearby,
  nearbySlot,
}) {
  const [calledChannel, setCalledChannel] = useState(null);
  if (!viewModel) return null;

  const { subtipo = 'general_rojo', guion, prioritarios = [], otros = [], radioKm = 2, contextoGeo = 'general' } = viewModel;
  const duplaContacto = session?.mode === 'familia' ? session?.duplaContacto || null : null;
  const esDelitoViolencia = subtipo === 'posible_delito_contra_nna' || contextoGeo === 'delito';
  const esIncendioRescate = subtipo === 'incendio_rescate';
  const canalCarabineros = prioritarios.find((c) => c.numero === '133') || {
    id: 'carabineros-133',
    numero: '133',
    nombre: 'Carabineros de Chile',
    descripcion: 'Emergencias policiales y protección inmediata 24/7.',
  };
  const canalBomberos = prioritarios.find((c) => c.numero === '132') || {
    id: 'bomberos-132',
    numero: '132',
    nombre: 'Bomberos de Chile',
    descripcion: 'Incendios, fugas de gas, rescates y emergencias 24/7.',
  };

  const handleCall = (canal) => {
    setCalledChannel(canal);
  };

  return (
    <div
      className="emergency-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="emergency-calm-title"
    >
      <div className="emergency-shell">
        <header className="emergency-header">
          <span className="emergency-pill">
            {esDelitoViolencia ? 'Emergencia · Protección y Carabineros' : 'Ayuda inmediata · Chile'}
          </span>
          <button
            type="button"
            className="btn btn-ghost emergency-close-btn"
            onClick={onClose}
            aria-label="Cerrar pantalla de ayuda y volver"
          >
            Volver
          </button>
        </header>

        {/* 1. PRIMERO: Botones de llamada grandes, una sola acción por botón (HU-54, HU-57) */}
        <section className="emergency-calls-section" aria-label="Teléfonos de emergencia">
          <div className="emergency-call-grid">
            {prioritarios.map((canal) => (
              <a
                key={canal.id}
                href={`tel:${String(canal.numero).replace(/\s+/g, '')}`}
                className={`emergency-call-btn${
                  canal.numero === '131' || canal.numero === '132' || canal.numero === '133' ? ' primary' : ''
                }`}
                onClick={(e) => {
                  // En entorno de escritorio/prototipo muestra simulación clara además de tel:
                  if (!/Mobi|Android|iPhone/i.test(navigator.userAgent || '')) {
                    e.preventDefault();
                  }
                  handleCall(canal);
                }}
              >
                <span className="emergency-call-num">{canal.numero}</span>
                <span className="emergency-call-name">{canal.nombre}</span>
                <span className="emergency-call-meta">
                  {canal.horario && canal.horario !== 'por_confirmar' ? canal.horario : 'Gratuito'}
                </span>
              </a>
            ))}
          </div>

          {esIncendioRescate && !calledChannel && (
            <div className="emergency-sim-bar">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => handleCall(canalBomberos)}
              >
                Poner en contacto con Bomberos 132 (simulación)
              </button>
            </div>
          )}

          {esDelitoViolencia && !calledChannel && (
            <div className="emergency-sim-bar">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => handleCall(canalCarabineros)}
              >
                Poner en contacto con Carabineros 133 (simulación)
              </button>
            </div>
          )}

          {calledChannel && (
            <div className="emergency-call-feedback" role="status" aria-live="polite">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <strong>
                  En contacto con {calledChannel.nombre} ({calledChannel.numero}) · Simulación
                </strong>
                <button type="button" className="btn btn-ghost" onClick={() => setCalledChannel(null)}>
                  Finalizar simulación
                </button>
              </div>
              <p style={{ margin: '6px 0 0' }}>
                En una emergencia real, marca <strong>{calledChannel.numero}</strong> directamente desde tu teléfono. Indica: (1) tu dirección exacta, (2) que hay un niño/a en riesgo o agredido, y (3) si requiere ambulancia (<strong>131</strong>).
              </p>
            </div>
          )}
        </section>

        {/* Cuarteles de Carabineros / Urgencias cercanos visibles inmediatamente cuando se activa emergencia */}
        {nearbySlot}

        {/* 2. DEBAJO: Mensaje sereno de contención y máximo 3 pasos fijos (nunca generados por LLM) */}
        {guion && (
          <section className="emergency-calm-card" aria-label="Guía breve de contención">
            <h2 id="emergency-calm-title" className="emergency-calm-title">
              {guion.titulo}
            </h2>
            <p className="emergency-calm-text">{guion.texto}</p>

            <ol className="emergency-steps-list">
              {(guion.pasos || []).slice(0, 3).map((paso, idx) => (
                <li key={idx} className="emergency-step-item">
                  <span className="emergency-step-num" aria-hidden="true">{idx + 1}</span>
                  <span>{paso}</span>
                </li>
              ))}
            </ol>
          </section>
        )}

        {/* 3. Opciones de apoyo posterior sin insistir: Puente a la dupla, Ayuda cercana y Contacto dupla */}
        <section className="emergency-support-bar" aria-label="Opciones adicionales de apoyo">
          <button
            type="button"
            className="emergency-support-btn"
            onClick={onOpenPuente}
          >
            Preparar mensaje para mi dupla
          </button>

          {onOpenNearby && (
            <button
              type="button"
              className="emergency-support-btn"
              onClick={() => onOpenNearby(contextoGeo)}
            >
              Ver ayuda cercana ({radioKm} km)
            </button>
          )}
        </section>

        {duplaContacto && (
          <section className="emergency-dupla-card" aria-label="Contacto de tu dupla psicosocial">
            <strong>Tu dupla psicosocial: {duplaContacto.programa}</strong>
            <p>
              Teléfono / WhatsApp: <strong>{duplaContacto.telefono}</strong> · Horario: {duplaContacto.horario}
            </p>
          </section>
        )}

        {otros.length > 0 && (
          <details className="emergency-more-channels">
            <summary>Otros canales nacionales verificados</summary>
            <div className="emergency-other-list">
              {otros.map((c) => (
                <div key={c.id} className="emergency-other-row">
                  <div>
                    <strong>{c.numero} · {c.nombre}</strong>
                    <div className="emergency-other-desc">{c.descripcion}</div>
                  </div>
                  <a
                    href={`tel:${String(c.numero).replace(/\s+/g, '')}`}
                    className="btn btn-secondary"
                    onClick={(e) => {
                      if (!/Mobi|Android|iPhone/i.test(navigator.userAgent || '')) e.preventDefault();
                      handleCall(c);
                    }}
                  >
                    Llamar {c.numero}
                  </a>
                </div>
              ))}
            </div>
          </details>
        )}
      </div>
    </div>
  );
}
