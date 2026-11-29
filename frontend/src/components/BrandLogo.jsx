import React, { useState } from 'react';

const LIGHT_LOGOS = ['/branding/logo-uss.svg', '/branding/logo-uss.png'];
const DARK_LOGOS = ['/branding/logo-uss-white.png', '/branding/logo-uss.png'];
const SEAL_LOGOS = ['/branding/logo-uss-seal.png', '/branding/favicon-uss.png'];

/**
 * Logo oficial de la Universidad San Sebastián (HU-59).
 * - Usa logo-uss.png (texto azul marino) en fondo claro y logo-uss-white.png (texto blanco)
 *   en fondo oscuro o barra lateral navy, manteniendo exactamente el mismo tamaño en ambos modos.
 * - En móvil compacto muestra el escudo circular oficial (logo-uss-seal.png) sin deformarse.
 */
export default function BrandLogo({ onGoHome, compact = false, variant = 'auto' }) {
  const [lightIdx, setLightIdx] = useState(0);
  const [darkIdx, setDarkIdx] = useState(0);
  const [sealIdx, setSealIdx] = useState(0);
  const hasLight = lightIdx < LIGHT_LOGOS.length;
  const hasDark = darkIdx < DARK_LOGOS.length;
  const hasSeal = sealIdx < SEAL_LOGOS.length;

  const mediaClass = `uss-logo-media${compact ? ' compact' : ''}${variant === 'dark' ? ' on-dark' : ''}`;

  const content =
    hasLight || hasDark || hasSeal ? (
      <span className={mediaClass}>
        {hasLight && (
          <img
            src={LIGHT_LOGOS[lightIdx]}
            alt="Logo oficial de la Universidad San Sebastián"
            className="uss-logo-img uss-logo-full uss-logo-light"
            onError={() => setLightIdx((prev) => prev + 1)}
          />
        )}
        {hasDark && (
          <img
            src={DARK_LOGOS[darkIdx]}
            alt="Logo oficial de la Universidad San Sebastián"
            className="uss-logo-img uss-logo-full uss-logo-dark"
            onError={() => setDarkIdx((prev) => prev + 1)}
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
