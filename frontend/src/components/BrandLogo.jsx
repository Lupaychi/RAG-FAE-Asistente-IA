import React, { useState } from 'react';

const CANDIDATE_LOGOS = ['/branding/logo-uss.svg', '/branding/logo-uss.png'];

/**
 * Logo oficial de la Universidad San Sebastián (HU-59).
 * Carga el archivo oficial desde assets/branding/ -> public/branding/.
 * Si aún no ha sido provisto por la universidad, muestra un marcador de posición
 * claramente identificado (sin recrear ni descargar el logo).
 */
export default function BrandLogo({ onGoHome, compact = false }) {
  const [srcIndex, setSrcIndex] = useState(0);
  const hasLogoFile = srcIndex < CANDIDATE_LOGOS.length;

  const content = hasLogoFile ? (
    <img
      src={CANDIDATE_LOGOS[srcIndex]}
      alt="Universidad San Sebastián — Asistente FAE Chile"
      className={`uss-logo-img${compact ? ' compact' : ''}`}
      onError={() => setSrcIndex((prev) => prev + 1)}
    />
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
