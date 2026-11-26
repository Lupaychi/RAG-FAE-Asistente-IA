import React, { useEffect, useState } from 'react';
import {
  ETIQUETA_TIPO,
  buscarEstablecimientoDirecto,
  cargarEstablecimientosRegion,
  cargarIndiceRegiones,
  cargarRegistrosPorCoordenada,
  construirBusquedaMapsPorZona,
  construirEnlaceComoLlegar,
  obtenerUbicacionEfimeraNavegador,
} from '../utils/geoClient.js';

/**
 * Tarjeta directa de establecimiento cercano dentro del chat (HU-55, PRI-13).
 * - Responde de forma concisa y directa con enlace a Google Maps (solo destino).
 * - Todo cálculo de distancia ocurre exclusivamente en el navegador.
 * - Si la ubicación no fue activada todavía, permite activarla o elegir comuna en el mismo mensaje.
 */
export default function ChatGeoCard({ initialData, onResolved }) {
  const [data, setData] = useState(initialData);
  const [indice, setIndice] = useState(null);
  const [regionSlug, setRegionSlug] = useState(initialData?.regionSlug || '');
  const [comunas, setComunas] = useState([]);
  const [comunaSel, setComunaSel] = useState(initialData?.comuna || '');
  const [locating, setLocating] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(
    !initialData?.principales?.length || initialData?.requiereUbicacion
  );
  const [statusNote, setStatusNote] = useState(initialData?.nota || '');

  useEffect(() => {
    setData(initialData);
  }, [initialData]);

  useEffect(() => {
    if (!pickerOpen || indice) return;
    cargarIndiceRegiones()
      .then((idx) => {
        setIndice(idx);
        if (regionSlug) {
          const reg = (idx.regiones || []).find((r) => r.slug === regionSlug);
          if (reg?.comunas) setComunas(reg.comunas);
        }
      })
      .catch(() => {});
  }, [pickerOpen, indice, regionSlug]);

  const tipoPreferido = data?.tipoPreferido || 'cesfam';
  const etiqueta = data?.etiqueta || 'CESFAM';
  const esPolicial = tipoPreferido === 'comisaria' || tipoPreferido === 'pdi';
  const esProteccion = tipoPreferido === 'servicio_proteccion';

  const handleUseLocation = async () => {
    setLocating(true);
    setStatusNote('Calculando el más cercano en tu dispositivo...');
    const geo = await obtenerUbicacionEfimeraNavegador(8000);
    if (!geo.ok) {
      setLocating(false);
      setPickerOpen(true);
      setStatusNote(
        geo.motivo === 'denied'
          ? 'Permiso de ubicación desactivado. Elige tu región y comuna abajo para ver el enlace de Maps.'
          : 'No pudimos leer tu GPS. Elige tu región y comuna abajo para ver el enlace de Maps.'
      );
      return;
    }

    let lat = geo.lat;
    let lon = geo.lon;
    try {
      const idx = indice || (await cargarIndiceRegiones());
      if (!indice) setIndice(idx);
      const geoData = await cargarRegistrosPorCoordenada(lat, lon, idx);
      const { principales, urgenciaCercana } = buscarEstablecimientoDirecto({
        registros: geoData.registrosCombinados,
        tipoPreferido,
        userLat: lat,
        userLon: lon,
        limite: 3,
      });

      const nextData = {
        ...data,
        regionSlug: geoData.regionSlug,
        regionNombre: geoData.regionNombre,
        comuna: principales[0]?.comuna || '',
        principales,
        urgenciaCercana,
        porUbicacion: true,
        requiereUbicacion: false,
        nota: '',
      };
      setRegionSlug(geoData.regionSlug);
      setComunas(geoData.comunas);
      setComunaSel(principales[0]?.comuna || '');
      setData(nextData);
      setPickerOpen(false);
      setStatusNote('');
      onResolved?.(nextData);
    } catch {
      setStatusNote('No se pudo cargar el listado regional. Puedes abrir Google Maps directo abajo.');
      setPickerOpen(true);
    } finally {
      // PRI-13: descartar coordenadas inmediatamente
      lat = null;
      lon = null;
      setLocating(false);
    }
  };

  const handleSelectRegion = async (slug) => {
    setRegionSlug(slug);
    setComunaSel('');
    if (!slug) {
      setComunas([]);
      return;
    }
    const idx = indice || (await cargarIndiceRegiones());
    const regMeta = (idx.regiones || []).find((r) => r.slug === slug);
    setComunas(regMeta?.comunas || []);
  };

  const handleSelectComuna = async (nuevaComuna) => {
    setComunaSel(nuevaComuna);
    if (!regionSlug || !nuevaComuna) return;
    setLocating(true);
    try {
      const regData = await cargarEstablecimientosRegion(regionSlug);
      const { principales } = buscarEstablecimientoDirecto({
        registros: regData.registros || [],
        tipoPreferido,
        comunaFiltro: nuevaComuna,
        limite: 3,
      });
      const nextData = {
        ...data,
        regionSlug,
        regionNombre: regData.region || '',
        comuna: nuevaComuna,
        principales,
        urgenciaCercana: null,
        porUbicacion: false,
        requiereUbicacion: false,
        nota: '',
      };
      setData(nextData);
      setPickerOpen(false);
      setStatusNote('');
      onResolved?.(nextData);
    } catch {
      setStatusNote('No fue posible cargar esa comuna en este momento.');
    } finally {
      setLocating(false);
    }
  };

  const principal = data?.principales?.[0] || null;
  const alternativos = (data?.principales || []).slice(1, 3);
  const zonaTexto = [comunaSel || data?.comuna, data?.regionNombre].filter(Boolean).join(', ') || 'Chile';

  return (
    <div className="chat-geo-wrap">
      {principal ? (
        <>
          <p className="chat-geo-lead">
            {esProteccion ? (
              <>
                Okey, aquí está la sede del <strong>{etiqueta}</strong> correspondiente a tu zona. También puedes llamar al call center oficial{' '}
                <a href="tel:*6141"><strong>*6141</strong></a> o ante emergencias al{' '}
                <a href="tel:131"><strong>131</strong></a> / <a href="tel:133"><strong>133</strong></a>.
              </>
            ) : esPolicial ? (
              <>
                Okey, aquí está la <strong>{etiqueta}</strong> más cercana para lo que necesites. Recuerda que ante una emergencia puedes llamar directo al{' '}
                <a href="tel:133"><strong>133</strong></a> (Carabineros, 24 horas) o{' '}
                <a href="tel:134"><strong>134</strong></a> (PDI).
              </>
            ) : (
              <>
                Okey, aquí está el <strong>{etiqueta}</strong> más cercano para lo que necesites. Recuerda que puedes acudir por emergencias o llamar al{' '}
                <a href="tel:131"><strong>131</strong></a> (SAMU) si es urgente.
              </>
            )}
          </p>

          <article className="chat-geo-primary">
            <div className="chat-geo-primary-top">
              <span className="nearby-type-badge">{ETIQUETA_TIPO[principal.tipo] || etiqueta}</span>
              {principal.distancia_km != null && (
                <span className="nearby-dist">a {principal.distancia_km.toFixed(1).replace('.', ',')} km</span>
              )}
            </div>
            <h4 className="chat-geo-name">{principal.nombre}</h4>
            <p className="chat-geo-addr">
              {principal.direccion}, {principal.comuna}
            </p>
            {principal.horario && (
              <p className="chat-geo-horario">Horario: {principal.horario}</p>
            )}
            <div className="chat-geo-actions">
              <a
                href={construirEnlaceComoLlegar(principal)}
                target="_blank"
                rel="noopener noreferrer"
                className="chat-geo-maps-btn"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                  <circle cx="12" cy="10" r="3" />
                </svg>
                <span>Abrir en Google Maps</span>
              </a>
              {principal.telefono && (
                <a href={`tel:${principal.telefono}`} className="chat-geo-tel-btn">
                  Tel: {principal.telefono}
                </a>
              )}
            </div>
          </article>

          {alternativos.length > 0 && (
            <div className="chat-geo-more">
              <span className="chat-geo-more-label">Otras opciones cercanas:</span>
              <ul className="chat-geo-more-list">
                {alternativos.map((alt) => (
                  <li key={alt.id} className="chat-geo-more-item">
                    <span>
                      <strong>{alt.nombre}</strong>
                      {alt.distancia_km != null ? ` (${alt.distancia_km.toFixed(1).replace('.', ',')} km)` : ''} · {alt.direccion}
                    </span>
                    <a
                      href={construirEnlaceComoLlegar(alt)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="chat-geo-inline-link"
                    >
                      Ver en Maps
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {data?.urgenciaCercana && data.urgenciaCercana.id !== principal.id && (
            <div className="chat-geo-urgencia-note">
              <span>
                Urgencia más cercana:{' '}
                <strong>{data.urgenciaCercana.nombre}</strong> (a{' '}
                {data.urgenciaCercana.distancia_km.toFixed(1).replace('.', ',')} km) ·{' '}
              </span>
              <a
                href={construirEnlaceComoLlegar(data.urgenciaCercana)}
                target="_blank"
                rel="noopener noreferrer"
                className="chat-geo-inline-link"
              >
                Cómo llegar en Maps
              </a>
            </div>
          )}

          <div className="chat-geo-foot">
            <button
              type="button"
              className="chat-geo-switch-btn"
              onClick={() => setPickerOpen((v) => !v)}
            >
              {pickerOpen ? 'Ocultar selector' : 'Buscar en otra comuna o actualizar ubicación'}
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="chat-geo-lead">
            Okey, para mostrarte el <strong>{etiqueta}</strong> más cercano con enlace directo a Google Maps, activa tu ubicación o elige tu comuna.{' '}
            Recuerda que ante cualquier emergencia puedes llamar al{' '}
            <a href="tel:131"><strong>131</strong></a> (SAMU) o{' '}
            <a href="tel:133"><strong>133</strong></a> (Carabineros).
          </p>
        </>
      )}

      {statusNote && (
        <p className="chat-geo-status" role="status">
          {statusNote}
        </p>
      )}

      {pickerOpen && (
        <div className="chat-geo-picker">
          <div className="chat-geo-picker-row">
            <button
              type="button"
              className="chat-geo-maps-btn"
              onClick={handleUseLocation}
              disabled={locating}
            >
              {locating ? 'Buscando en tu dispositivo...' : 'Usar mi ubicación ahora'}
            </button>

            <a
              href={construirBusquedaMapsPorZona(etiqueta, zonaTexto)}
              target="_blank"
              rel="noopener noreferrer"
              className="chat-geo-tel-btn"
            >
              Buscar {etiqueta} en Google Maps
            </a>
          </div>

          <div className="chat-geo-picker-selects">
            <select
              aria-label="Elegir región"
              className="nearby-select"
              value={regionSlug}
              onChange={(e) => handleSelectRegion(e.target.value)}
            >
              <option value="">O elige tu región...</option>
              {(indice?.regiones || []).map((r) => (
                <option key={r.slug} value={r.slug}>
                  {r.nombre}
                </option>
              ))}
            </select>

            {comunas.length > 0 && (
              <select
                aria-label="Elegir comuna"
                className="nearby-select"
                value={comunaSel}
                onChange={(e) => handleSelectComuna(e.target.value)}
              >
                <option value="">Elige tu comuna...</option>
                {comunas.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            )}
          </div>
          <p className="chat-geo-privacy">
            Tu ubicación se calcula solo en tu navegador y nunca se envía ni guarda en el servidor.
          </p>
        </div>
      )}
    </div>
  );
}
