import React, { useEffect, useRef, useState } from 'react';
import {
  ETIQUETA_TIPO,
  buscarEstablecimientoDirecto,
  cargarEstablecimientosRegion,
  cargarIndiceRegiones,
  cargarRegistrosPorCoordenada,
  construirBusquedaMapsPorZona,
  construirEnlaceComoLlegar,
  filtrarYOrdenarEstablecimientos,
} from '../utils/geoClient.js';

/**
 * Buscador local de ayuda cercana a 2 km (HU-55, HU-54, PRI-13, ADR-09).
 * - Solicita ubicación al tocar «Usar mi ubicación ahora» (o al activarse una emergencia roja en curso).
 * - Calcula distancia con Haversine en el navegador y descarta la coordenada al instante.
 * - Muestra 131 y 133 siempre antes que cualquier listado o mapa.
 * - Nunca queda vacío en zonas rurales (muestra el más cercano + selector región/comuna).
 */
export default function NearbyHelpPanel({ radioKm = 2, contexto = 'general', autoLocate = false, onClose }) {
  const [indice, setIndice] = useState(null);
  const [regionSlug, setRegionSlug] = useState('');
  const [regionNombre, setRegionNombre] = useState('');
  const [comunas, setComunas] = useState([]);
  const [comunaSel, setComunaSel] = useState('');
  const [registrosRegion, setRegistrosRegion] = useState([]);
  const [resultados, setResultados] = useState([]);
  const [fallbackRural, setFallbackRural] = useState(false);
  const [estado, setEstado] = useState('inicial'); // inicial | ubicando | listo | error
  const [mensaje, setMensaje] = useState('');
  const autoTriggeredRef = useRef(false);

  useEffect(() => {
    cargarIndiceRegiones()
      .then((idx) => setIndice(idx))
      .catch(() => setMensaje('No se pudo cargar el índice regional sin conexión.'));
  }, []);

  useEffect(() => {
    if (autoLocate && !autoTriggeredRef.current) {
      autoTriggeredRef.current = true;
      handleLocateLocal();
    }
  }, [autoLocate]);

  const aplicarListaManual = async (slug, comuna = '') => {
    if (!slug) return;
    setEstado('ubicando');
    setMensaje('');
    try {
      const data = await cargarEstablecimientosRegion(slug);
      setRegionSlug(slug);
      setRegionNombre(data.region || slug);
      setComunas(data.comunas || []);
      setComunaSel(comuna);
      setRegistrosRegion(data.registros || []);
      const { resultados: res } = filtrarYOrdenarEstablecimientos({
        registros: data.registros || [],
        userLat: null,
        userLon: null,
        radioKm,
        contexto,
        comunaFiltro: comuna,
      });
      setResultados(res);
      setFallbackRural(false);
      setEstado('listo');
    } catch {
      setEstado('error');
      setMensaje('No fue posible cargar el listado de esta región. Usa los botones 131 o 133 arriba.');
    }
  };

  const handleLocateLocal = () => {
    if (!('geolocation' in navigator)) {
      setEstado('error');
      setMensaje('Tu navegador no admite ubicación. Elige tu región en la lista de abajo.');
      return;
    }
    setEstado('ubicando');
    setMensaje('Calculando distancia en tu dispositivo (tu ubicación nunca sale al servidor)...');

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        // Coordenadas efímeras solo en esta función; se descartan al terminar (PRI-13)
        let lat = pos.coords.latitude;
        let lon = pos.coords.longitude;
        try {
          const idx = indice || (await cargarIndiceRegiones());
          if (!indice) setIndice(idx);
          const geoData = await cargarRegistrosPorCoordenada(lat, lon, idx);
          let listaResultados = [];
          let esFallbackRural = false;

          if (contexto === 'delito') {
            // En casos de violencia/abuso infantil priorizar siempre Cuarteles de Carabineros más cercanos
            const { principales } = buscarEstablecimientoDirecto({
              registros: geoData.registrosCombinados,
              tipoPreferido: 'comisaria',
              userLat: lat,
              userLon: lon,
              limite: 5,
            });
            const dentroRadio = principales.filter((p) => p.distancia_km != null && p.distancia_km <= radioKm);
            if (dentroRadio.length > 0) {
              listaResultados = dentroRadio;
              esFallbackRural = false;
            } else {
              listaResultados = principales.slice(0, 3);
              esFallbackRural = listaResultados.length > 0;
            }
          } else {
            const calc = filtrarYOrdenarEstablecimientos({
              registros: geoData.registrosCombinados,
              userLat: lat,
              userLon: lon,
              radioKm,
              contexto,
            });
            listaResultados = calc.resultados;
            esFallbackRural = calc.fallbackRural;
          }
          setRegionSlug(geoData.regionSlug);
          setRegionNombre(geoData.regionNombre);
          setComunas(geoData.comunas);
          setComunaSel('');
          setRegistrosRegion(geoData.registrosRegion);
          setResultados(listaResultados);
          setFallbackRural(esFallbackRural);
          setEstado('listo');
          setMensaje('');
        } catch {
          setEstado('error');
          setMensaje('No pudimos cargar el catálogo de tu región. Puedes elegir tu región manualmente abajo.');
        } finally {
          lat = null;
          lon = null;
        }
      },
      () => {
        setEstado('error');
        setMensaje('No se activó el permiso de ubicación. Elige tu región y comuna abajo para ver opciones.');
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 }
    );
  };

  const handleChangeComuna = (nuevaComuna) => {
    setComunaSel(nuevaComuna);
    const { resultados: res } = filtrarYOrdenarEstablecimientos({
      registros: registrosRegion,
      userLat: null,
      userLon: null,
      radioKm,
      contexto,
      comunaFiltro: nuevaComuna,
    });
    setResultados(res);
    setFallbackRural(false);
  };

  const zonaLabel = [comunaSel, regionNombre].filter(Boolean).join(', ') || 'Chile';

  return (
    <section className="nearby-panel" aria-label="Ayuda cercana en tu dispositivo">
      <div className="nearby-head">
        <div>
          <h3 className="nearby-title">
            {contexto === 'delito'
              ? 'Cuarteles de Carabineros cercanos a tu ubicación'
              : contexto === 'salud'
                ? `Urgencias y salud cercanas (radio ${radioKm} km)`
                : `Ayuda cercana (radio ${radioKm} km)`}
          </h3>
          <p className="nearby-privacy-note">
            El cálculo se hace solo en tu navegador. Tu ubicación nunca se envía ni guarda en el servidor.
          </p>
        </div>
        {onClose && (
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Ocultar
          </button>
        )}
      </div>

      {/* HU-54: 131, 132 y 133 SIEMPRE visibles antes que cualquier listado o mapa */}
      <div className="nearby-quick-emergency" role="note">
        <strong>¿Urgencia ahora?</strong> Llama primero al{' '}
        <a href="tel:131"><strong>131</strong> (SAMU)</a>,{' '}
        <a href="tel:132"><strong>132</strong> (Bomberos)</a> o{' '}
        <a href="tel:133"><strong>133</strong> (Carabineros)</a>.
      </div>

      <div className="nearby-controls">
        <button
          type="button"
          className="btn-resume-conv nearby-locate-btn"
          onClick={handleLocateLocal}
          disabled={estado === 'ubicando'}
        >
          {estado === 'ubicando' ? 'Calculando en tu dispositivo...' : 'Usar mi ubicación ahora'}
        </button>

        <label className="nearby-select-wrap">
          <span className="skip-link">Elegir región</span>
          <select
            aria-label="Elegir región de Chile"
            className="nearby-select"
            value={regionSlug}
            onChange={(e) => aplicarListaManual(e.target.value, '')}
          >
            <option value="">O elige tu región...</option>
            {(indice?.regiones || []).map((r) => (
              <option key={r.slug} value={r.slug}>
                {r.nombre}
              </option>
            ))}
          </select>
        </label>

        {comunas.length > 0 && (
          <label className="nearby-select-wrap">
            <span className="skip-link">Elegir comuna</span>
            <select
              aria-label="Filtrar por comuna"
              className="nearby-select"
              value={comunaSel}
              onChange={(e) => handleChangeComuna(e.target.value)}
            >
              <option value="">Todas las comunas</option>
              {comunas.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {mensaje && (
        <p className="nearby-status-msg" role="status" aria-live="polite">
          {mensaje}
        </p>
      )}

      {estado === 'listo' && fallbackRural && resultados.length > 0 && (
        <div className="nearby-rural-banner" role="status">
          No encontramos establecimientos dentro de {radioKm} km en tu zona. Te mostramos el más cercano disponible en{' '}
          <strong>{regionNombre}</strong> con su distancia real:
        </div>
      )}

      {estado === 'listo' && resultados.length > 0 && (
        <div className="nearby-list">
          {resultados.map((est) => (
            <article key={est.id} className="nearby-card">
              <div className="nearby-card-top">
                <span className="nearby-type-badge">{ETIQUETA_TIPO[est.tipo] || est.tipo}</span>
                {est.distancia_km != null && (
                  <span className="nearby-dist">a {est.distancia_km.toFixed(1)} km</span>
                )}
              </div>
              <h4 className="nearby-card-name">{est.nombre}</h4>
              <p className="nearby-card-meta">
                {est.direccion}, {est.comuna} · Horario: {est.horario}
              </p>
              <div className="nearby-card-actions">
                <a
                  href={construirEnlaceComoLlegar(est)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-secondary"
                >
                  Cómo llegar (Google Maps)
                </a>
                {est.telefono && (
                  <a href={`tel:${est.telefono}`} className="btn btn-ghost">
                    Tel: {est.telefono}
                  </a>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {estado === 'listo' && resultados.length === 0 && (
        <div className="nearby-empty-catalog">
          <p>
            El catálogo oficial local para <strong>{regionNombre || 'esta región'}</strong> aún está pendiente de carga por el curador del Observatorio (sin registros inventados).
          </p>
          <p>
            Mientras tanto, puedes abrir Google Maps buscando solo por zona (sin compartir tu ubicación con este servidor):
          </p>
          <div className="nearby-maps-links">
            <a
              href={construirBusquedaMapsPorZona('urgencia hospital SAPU SAR CESFAM', zonaLabel)}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-secondary"
            >
              Urgencias y CESFAM en {zonaLabel}
            </a>
            <a
              href={construirBusquedaMapsPorZona('Comisaría Carabineros', zonaLabel)}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-secondary"
            >
              Comisarías en {zonaLabel}
            </a>
            <a
              href={construirBusquedaMapsPorZona('Cuartel PDI', zonaLabel)}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-secondary"
            >
              Cuarteles PDI en {zonaLabel}
            </a>
          </div>
        </div>
      )}
    </section>
  );
}
