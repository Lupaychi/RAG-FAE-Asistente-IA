import React, { useState } from 'react';

const FULL_LOGOS = ['/branding/logo-uss.svg', '/branding/logo-uss.png'];
const SEAL_LOGOS = ['/branding/logo-uss-seal.png', '/branding/favicon-uss.png'];

/**
 * Logo oficial de la Universidad San Sebastián (HU-59).
 * - En escritorio muestra el imagotipo horizontal completo (logo-uss.png/svg).
 * - En móvil compacto muestra el escudo circular oficial (logo-uss-seal.png) sin deformarse.
 * - Si los archivos no existieran, mantiene el marcador de posición accesible.
 */
export default function BrandLogo({ onGoHome, compact = false }) {
  const [fullIdx, setFullIdx] = useState(0);
  const [sealIdx, setSealIdx] = useState(0);
  const hasFull = fullIdx < FULL_LOGOS.length;
  const hasSeal = sealIdx < SEAL_LOGOS.length;

  const content =
    hasFull || hasSeal ? (
      <span className={`uss-logo-media${compact ? ' compact' : ''}`}>
        {hasFull && (
          <img
            src={FULL_LOGOS[fullIdx]}
            alt="Logo oficial de la Universidad San Sebastián"
            className="uss-logo-img uss-logo-full"
            onError={() => setFullIdx((prev) => prev + 1)}
          />
        )}
        {hasSeal && (
          <img
            src={SEAL_LOGOS[sealIdx]}
            alt="Escudo oficial de la Universidad San Sebastián"
            className="uss-logo-img uss-logo-seal"
            onError={() => setSealIdx((prev) => prev + 1)}
          />
        )}
      </span>
    ) : (
      <span className={`uss-logo-placeholder${compact ? ' compact' : ''}`}>
        <span className="uss-logo-slot" aria-hidden="true">LOGO USS</span>
        <span className="uss-logo-text">
          <strong>Asistente FAE</strong>
          {!compact && <small>Observatorio FAE · USS</small>}
        </span>
      </span>
    );

  if (onGoHome) {
    return (
      <button
        type="button"
        className="uss-brand-link"
        onClick={onGoHome}
        aria-label="Universidad San Sebastián — Ir al inicio"
        title="Ir al inicio"
      >
        {content}
      </button>
    );
  }

  return (
    <a href="#inicio" className="uss-brand-link" aria-label="Universidad San Sebastián — Asistente FAE Chile">
      {content}
    </a>
  );
}
