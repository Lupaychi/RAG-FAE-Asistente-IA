import React, { useEffect, useRef, useState } from 'react';
import {
  CATEGORIAS_FILTRO_GEO,
  ETIQUETA_TIPO,
  calcularDistanciaHaversineKm,
  cargarEstablecimientosRegion,
  cargarIndiceRegiones,
  cargarRegistrosPorCoordenada,
  construirBusquedaMapsPorZona,
  construirEnlaceComoLlegar,
  filtrarYOrdenarEstablecimientos,
} from '../utils/geoClient.js';

function categoriaInicialPorContexto(contexto) {
  if (contexto === 'delito') return 'carabineros';
  if (contexto === 'salud') return 'urgencias';
  return 'urgencias';
}

const FILTROS_PANEL = [
  CATEGORIAS_FILTRO_GEO.carabineros,
  CATEGORIAS_FILTRO_GEO.urgencias,
  CATEGORIAS_FILTRO_GEO.cesfam,
  CATEGORIAS_FILTRO_GEO.proteccion,
];

/**
 * Buscador local de ayuda cercana a 2 km (HU-55, HU-54, PRI-13, ADR-09).
 * - Filtra estrictamente por necesidad/urgencia (Carabineros, Urgencias, CESFAM, Mejor Niñez)
 *   sin mezclar establecimientos ajenos al tipo seleccionado.
 * - Calcula distancia con Haversine en el navegador y descarta la coordenada al instante.
 * - Muestra 131, 132 y 133 siempre antes que cualquier listado o mapa.
 */
export default function NearbyHelpPanel({ radioKm = 2, contexto = 'general', autoLocate = false, onClose }) {
  const [indice, setIndice] = useState(null);
  const [categoriaSel, setCategoriaSel] = useState(() => categoriaInicialPorContexto(contexto));
  const [regionSlug, setRegionSlug] = useState('');
  const [regionNombre, setRegionNombre] = useState('');
  const [comunas, setComunas] = useState([]);
  const [comunaSel, setComunaSel] = useState('');
  const [registrosRegion, setRegistrosRegion] = useState([]);
  // Si el usuario usó GPS, conservamos los registros ya con distancia_km calculada localmente
  // (sin guardar jamás las coordenadas del usuario — PRI-13) para poder cambiar de filtro al instante.
  const [registrosConDistLocal, setRegistrosConDistLocal] = useState([]);
  const [modoUbicacion, setModoUbicacion] = useState(false);
  const [resultados, setResultados] = useState([]);
  const [fallbackRural, setFallbackRural] = useState(false);
  const [estado, setEstado] = useState('inicial'); // inicial | ubicando | listo | error
  const [mensaje, setMensaje] = useState('');
  const autoTriggeredRef = useRef(false);

  useEffect(() => {
    setCategoriaSel(categoriaInicialPorContexto(contexto));
  }, [contexto]);

  useEffect(() => {
    cargarIndiceRegiones()
      .then((idx) => setIndice(idx))
      .catch(() => setMensaje('No se pudo cargar el índice regional sin conexión.'));
  }, []);

  const recalcularDesdeDistancias = (itemsConDist, categoria) => {
    const tipos = CATEGORIAS_FILTRO_GEO[categoria]?.tipos || null;
    const filtrados = (itemsConDist || [])
      .filter((r) => !tipos || tipos.includes(r.tipo))
      .sort((a, b) => (a.distancia_km ?? 9999) - (b.distancia_km ?? 9999));

    const dentroRadio = filtrados.filter((r) => r.distancia_km != null && r.distancia_km <= radioKm);
    if (dentroRadio.length > 0) {
      setResultados(dentroRadio.slice(0, 8));
      setFallbackRural(false);
    } else {
      const top = filtrados.slice(0, categoria === 'proteccion' ? 1 : 3);
      setResultados(top);
      setFallbackRural(top.length > 0);
    }
  };

  useEffect(() => {
    if (autoLocate && !autoTriggeredRef.current) {
      autoTriggeredRef.current = true;
      handleLocateLocal(categoriaInicialPorContexto(contexto));
    }
  }, [autoLocate]);

  const aplicarListaManual = async (slug, comuna = '', categoriaOverride = null) => {
    if (!slug) return;
    const catActiva = categoriaOverride || categoriaSel;
    setEstado('ubicando');
    setMensaje('');
    setModoUbicacion(false);
    setRegistrosConDistLocal([]);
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
        categoriaFiltro: catActiva,
      });
      setResultados(res);
      setFallbackRural(false);
      setEstado('listo');
    } catch {
      setEstado('error');
      setMensaje('No fue posible cargar el listado de esta región. Usa los botones 131, 132 o 133 arriba.');
    }
  };

  const handleLocateLocal = (categoriaOverride = null) => {
    const catActiva = typeof categoriaOverride === 'string' ? categoriaOverride : categoriaSel;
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

          // Precalcular solo la distancia numérica en RAM (0 coordenadas guardadas — PRI-13)
          const distList = geoData.registrosCombinados.map((r) => ({
            ...r,
            distancia_km: calcularDistanciaHaversineKm(lat, lon, Number(r.latitud), Number(r.longitud)),
          }));

          setRegionSlug(geoData.regionSlug);
          setRegionNombre(geoData.regionNombre);
          setComunas(geoData.comunas);
          setComunaSel('');
          setRegistrosRegion(geoData.registrosRegion);
          setRegistrosConDistLocal(distList);
          setModoUbicacion(true);
          recalcularDesdeDistancias(distList, catActiva);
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
    setModoUbicacion(false);
    const { resultados: res } = filtrarYOrdenarEstablecimientos({
      registros: registrosRegion,
      userLat: null,
      userLon: null,
      radioKm,
      contexto,
      comunaFiltro: nuevaComuna,
      categoriaFiltro: categoriaSel,
    });
    setResultados(res);
    setFallbackRural(false);
  };

  const handleChangeCategoria = (nuevaCat) => {
    setCategoriaSel(nuevaCat);
    if (estado !== 'listo') return;
    if (modoUbicacion && registrosConDistLocal.length > 0) {
      recalcularDesdeDistancias(registrosConDistLocal, nuevaCat);
      return;
    }
    const { resultados: res } = filtrarYOrdenarEstablecimientos({
      registros: registrosRegion,
      userLat: null,
      userLon: null,
      radioKm,
      contexto,
      comunaFiltro: comunaSel,
      categoriaFiltro: nuevaCat,
    });
    setResultados(res);
    setFallbackRural(false);
  };

  const zonaLabel = [comunaSel, regionNombre].filter(Boolean).join(', ') || 'Chile';
  const tituloPanel =
    categoriaSel === 'carabineros'
      ? 'Cuarteles de Carabineros cercanos'
      : categoriaSel === 'urgencias'
        ? `Urgencias (Hospital / SAR / SAPU) — ${radioKm} km`
        : categoriaSel === 'cesfam'
          ? 'CESFAM y CECOSF cercanos'
          : 'Oficina Regional Mejor Niñez';

  return (
    <section className="nearby-panel" aria-label="Ayuda cercana en tu dispositivo">
      <div className="nearby-head">
        <div>
          <h3 className="nearby-title">{tituloPanel}</h3>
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

      {/* Filtro explícito por necesidad/urgencia: muestra únicamente el tipo seleccionado */}
      <div className="nearby-filter-pills" role="tablist" aria-label="Filtrar por tipo de ayuda">
        {FILTROS_PANEL.map((f) => (
          <button
            key={f.id}
            type="button"
            role="tab"
            aria-selected={categoriaSel === f.id}
            className={`nearby-filter-pill${categoriaSel === f.id ? ' active' : ''}`}
            onClick={() => handleChangeCategoria(f.id)}
          >
            {f.label}
          </button>
        ))}
      </div>

      <div className="nearby-controls">
        <button
          type="button"
          className="btn-resume-conv nearby-locate-btn"
          onClick={() => handleLocateLocal()}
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
