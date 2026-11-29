/**
 * Motor geográfico 100 % en el navegador (HU-55, HU-54, PRI-13, ADR-09).
 * INVARIANTE DE PRIVACIDAD (PRI-13):
 * - Las coordenadas del usuario jamás se envían al servidor, ni se guardan en
 *   perfil, historial, localStorage, sessionStorage ni logs.
 * - Solo se solicita un archivo JSON estático por región (/data/establecimientos/<slug>.json).
 * - Los enlaces «Cómo llegar» de Google Maps envían únicamente el destino, nunca el origen.
 */

const RADIO_TIERRA_KM = 6371;

const PRIORIDAD_TIPO = {
  salud: { hospital: 1, sar: 2, sapu: 3, sur: 4, cesfam: 5, cecosf: 6, servicio_proteccion: 7, opd: 8, comisaria: 9, pdi: 10 },
  delito: { comisaria: 1, pdi: 2, servicio_proteccion: 3, opd: 4, hospital: 5, sar: 6, sapu: 7, sur: 8, cesfam: 9, cecosf: 10 },
  general: { hospital: 1, sar: 2, sapu: 3, sur: 4, comisaria: 5, servicio_proteccion: 6, pdi: 7, cesfam: 8, cecosf: 9, opd: 10 },
};

export const ETIQUETA_TIPO = {
  hospital: 'Hospital con urgencia',
  sar: 'SAR (Urgencia)',
  sapu: 'SAPU (Urgencia)',
  sur: 'SUR (Urgencia rural)',
  cesfam: 'CESFAM',
  cecosf: 'CECOSF',
  comisaria: 'Carabineros',
  pdi: 'Cuartel PDI',
  opd: 'OPD',
  programa_fae: 'Programa FAE',
  servicio_proteccion: 'Mejor Niñez (Protección)',
};

const ETIQUETA_CONSULTA = {
  cesfam: 'CESFAM',
  cecosf: 'CECOSF',
  sapu: 'SAPU',
  sar: 'SAR',
  sur: 'centro de urgencia rural (SUR)',
  hospital: 'hospital',
  urgencia: 'centro de urgencia',
  salud: 'centro de salud',
  comisaria: 'comisaría de Carabineros',
  pdi: 'cuartel PDI',
  servicio_proteccion: 'Servicio de Protección Especializada a la Niñez (Mejor Niñez)',
};

const TIPOS_POR_PREFERENCIA = {
  cesfam: ['cesfam', 'cecosf'],
  cecosf: ['cecosf', 'cesfam'],
  sapu: ['sapu', 'sar', 'sur'],
  sar: ['sar', 'sapu', 'hospital'],
  sur: ['sur', 'sapu', 'sar'],
  hospital: ['hospital'],
  urgencia: ['sar', 'sapu', 'hospital', 'sur'],
  salud: ['cesfam', 'sapu', 'sar', 'hospital', 'cecosf', 'sur'],
  comisaria: ['comisaria'],
  pdi: ['pdi'],
  servicio_proteccion: ['servicio_proteccion', 'opd', 'programa_fae'],
};

export function normalizarTextoGeo(valor) {
  return String(valor || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Detecta si la pregunta en el chat busca ubicar un CESFAM/SAPU/SAR/Hospital/Carabineros/Mejor Niñez cercano.
 * No intercepta dudas informativas o de trámites (ej. «¿cómo inscribir en el CESFAM?»).
 */
export function detectarConsultaUbicacionCercana(query) {
  const norm = normalizarTextoGeo(query);
  if (!norm || norm.length > 240) return { esConsultaGeo: false };

  // Descartar preguntas claramente informativas / de trámite que no piden ubicación
  const esPreguntaTramite =
    /\b(como inscrib|requisitos|que vacunas|vacunacion|control sano|que es un|que hace|horario de atencion general|programa de salud infantil|sacar hora|pedir hora|inscribir al nino|registrar al nino|postular|etapas del proceso)\b/i.test(
      norm
    );

  let tipoPreferido = null;
  if (/\bcesfam\b/.test(norm)) tipoPreferido = 'cesfam';
  else if (/\bcecosf\b/.test(norm)) tipoPreferido = 'cecosf';
  else if (/\bsapu\b/.test(norm)) tipoPreferido = 'sapu';
  else if (/\bsar\b/.test(norm)) tipoPreferido = 'sar';
  else if (/\bhospital(es)?\b/.test(norm)) tipoPreferido = 'hospital';
  else if (/\b(consultorio|centro de salud|posta)\b/.test(norm)) tipoPreferido = 'cesfam';
  else if (/\b(urgencia|servicio de urgencia|emergencia medica)\b/.test(norm)) tipoPreferido = 'urgencia';
  else if (/\b(comisaria|subcomisaria|carabineros?|tenencia|reten|cuartel policial|policia)\b/.test(norm)) tipoPreferido = 'comisaria';
  else if (/\b(pdi|cuartel pdi|policia de investigaciones)\b/.test(norm)) tipoPreferido = 'pdi';
  else if (
    /\b(servicio de proteccion|proteccion de menores|proteccion a la ninez|mejor ninez|mejor nines|sename|oirs mejor ninez|direccion regional.*ninez|opd|oficina de proteccion)\b/.test(
      norm
    )
  ) {
    tipoPreferido = 'servicio_proteccion';
  }

  if (!tipoPreferido) return { esConsultaGeo: false };

  const tieneIntencionUbicacion =
    /\b(cerca|cercan[oa]s?|ceracan[oa]s?|cercn[oa]s?|sercan[oa]s?|proxim[oa]s?|donde (hay|queda|esta|encuentro|ir|puedo ir|acudir|atienden)|ubicacion|direccion|oficina|sede|sucursal|establecimiento|como llegar|mapa|maps|google maps|buscar|encuentr[ae]|necesito un|cual es (el|la|mi) (cesfam|sapu|sar|hospital|consultorio|centro|comisaria|carabineros|oficina|sede)|en [a-z]{3,})\b/i.test(
      norm
    );

  const esConsultaCortaDirecta =
    tipoPreferido !== 'servicio_proteccion' && norm.split(' ').length <= 4 && !esPreguntaTramite;

  if (!tieneIntencionUbicacion && !esConsultaCortaDirecta) {
    return { esConsultaGeo: false };
  }
  if (
    esPreguntaTramite &&
    !/\b(cerca|cercan[oa]|ceracan[oa]|donde queda|donde esta|como llegar|direccion|oficina|sede|maps|mapa|ubicacion)\b/i.test(norm)
  ) {
    return { esConsultaGeo: false };
  }

  return {
    esConsultaGeo: true,
    tipoPreferido,
    etiqueta: ETIQUETA_CONSULTA[tipoPreferido] || 'centro de salud',
    contexto: tipoPreferido === 'comisaria' || tipoPreferido === 'pdi' ? 'delito' : 'salud',
  };
}

/**
 * Busca si la consulta nombra explícitamente una comuna presente en el índice oficial.
 */
export function buscarComunaEnIndice(query, regionesIndex) {
  const normQuery = ` ${normalizarTextoGeo(query).replace(/[^a-z0-9\s]/g, ' ')} `;
  const candidatos = [];
  for (const r of regionesIndex?.regiones || []) {
    for (const comuna of r.comunas || []) {
      const normComuna = normalizarTextoGeo(comuna);
      if (normComuna.length >= 4) {
        candidatos.push({ region: r, comuna, normComuna });
      }
    }
  }
  // Priorizar nombres compuestos más largos (ej. "Puente Alto" antes que "Alto")
  candidatos.sort((a, b) => b.normComuna.length - a.normComuna.length);
  for (const c of candidatos) {
    if (normQuery.includes(` ${c.normComuna} `)) {
      return { region: c.region, comuna: c.comuna };
    }
  }
  return null;
}

/**
 * Encuentra directamente los establecimientos más cercanos del tipo solicitado (ej. CESFAM)
 * ordenados por distancia Haversine real en el navegador (PRI-13).
 */
export function buscarEstablecimientoDirecto({
  registros,
  tipoPreferido = 'cesfam',
  userLat = null,
  userLon = null,
  comunaFiltro = '',
  limite = 3,
}) {
  const tiposAceptados = TIPOS_POR_PREFERENCIA[tipoPreferido] || TIPOS_POR_PREFERENCIA.salud;
  const tieneCoords = typeof userLat === 'number' && typeof userLon === 'number';
  const normComuna = normalizarTextoGeo(comunaFiltro);

  const filtrarPorTipos = (lista, tipos) =>
    lista
      .filter((r) => tipos.includes(r.tipo))
      .filter((r) => !normComuna || normalizarTextoGeo(r.comuna) === normComuna)
      .map((r) => ({
        ...r,
        distancia_km: tieneCoords
          ? calcularDistanciaHaversineKm(userLat, userLon, Number(r.latitud), Number(r.longitud))
          : null,
      }));

  // 1) Priorizar tipo exacto pedido (ej. 'cesfam' antes que 'cecosf')
  let encontrados = filtrarPorTipos(registros || [], [tiposAceptados[0]]);
  if (encontrados.length === 0 && tiposAceptados.length > 1) {
    encontrados = filtrarPorTipos(registros || [], tiposAceptados);
  }
  // Para oficinas regionales (Mejor Niñez) o comunas sin coincidencia exacta, mostrar la sede regional
  if (encontrados.length === 0 && normComuna && tipoPreferido === 'servicio_proteccion') {
    encontrados = (registros || [])
      .filter((r) => tiposAceptados.includes(r.tipo))
      .map((r) => ({ ...r, distancia_km: null }));
  }
  // Si pidió CESFAM por GPS pero el más cercano exacto está lejos (>5 km), incluir también secundarios para ordenar
  if (tieneCoords && tiposAceptados.length > 1) {
    const todosTipo = filtrarPorTipos(registros || [], tiposAceptados);
    if (encontrados.length > 0) {
      encontrados.sort((a, b) => a.distancia_km - b.distancia_km);
      if (encontrados[0].distancia_km > 5 && todosTipo.length > 0) {
        encontrados = todosTipo;
      }
    }
  }

  encontrados.sort((a, b) => {
    if (a.distancia_km != null && b.distancia_km != null) return a.distancia_km - b.distancia_km;
    return String(a.nombre || '').localeCompare(String(b.nombre || ''), 'es-CL');
  });

  // Urgencia 24h más cercana complementaria cuando pidió CESFAM
  let urgenciaCercana = null;
  if (tipoPreferido === 'cesfam' && tieneCoords) {
    const urgencias = filtrarPorTipos(registros || [], ['sar', 'sapu', 'hospital', 'sur']).sort(
      (a, b) => a.distancia_km - b.distancia_km
    );
    if (urgencias.length > 0) {
      urgenciaCercana = urgencias[0];
    }
  }

  return {
    principales: encontrados.slice(0, limite),
    urgenciaCercana,
  };
}

/**
 * Solicita una lectura efímera de ubicación en el navegador (PRI-13).
 */
export function obtenerUbicacionEfimeraNavegador(timeoutMs = 7000) {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      resolve({ ok: false, motivo: 'unsupported' });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          ok: true,
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
        });
      },
      (err) => {
        const motivo = err?.code === 1 ? 'denied' : err?.code === 3 ? 'timeout' : 'unavailable';
        resolve({ ok: false, motivo });
      },
      { enableHighAccuracy: false, timeout: timeoutMs, maximumAge: 60000 }
    );
  });
}

export function calcularDistanciaHaversineKm(lat1, lon1, lat2, lon2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return RADIO_TIERRA_KM * c;
}

/**
 * Retorna TODAS las regiones cuyas cajas envolventes contienen (lat, lon).
 * Esto resuelve solapamientos reales entre regiones vecinas (ej. Valparaíso / RM / O'Higgins)
 * para garantizar que siempre se encuentre el establecimiento verdaderamente más cercano (PRI-13).
 */
export function inferirRegionesCandidatasPorCoordenada(lat, lon, regionesIndex) {
  const regiones = regionesIndex?.regiones || [];
  const candidatas = [];
  for (const r of regiones) {
    const [latMin, latMax, lonMin, lonMax] = r.bbox || [];
    if (lat >= latMin && lat <= latMax && lon >= lonMin && lon <= lonMax) {
      const cLat = (latMin + latMax) / 2;
      const cLon = (lonMin + lonMax) / 2;
      candidatas.push({ region: r, distCentro: calcularDistanciaHaversineKm(lat, lon, cLat, cLon) });
    }
  }
  if (candidatas.length > 0) {
    candidatas.sort((a, b) => a.distCentro - b.distCentro);
    return candidatas.map((c) => c.region);
  }
  // Si cae fuera de todas las cajas, elegir la región cuyo centro esté más cerca
  let mejor = null;
  let mejorDist = Infinity;
  for (const r of regiones) {
    const [latMin, latMax, lonMin, lonMax] = r.bbox || [];
    const cLat = (latMin + latMax) / 2;
    const cLon = (lonMin + lonMax) / 2;
    const d = calcularDistanciaHaversineKm(lat, lon, cLat, cLon);
    if (d < mejorDist) {
      mejorDist = d;
      mejor = r;
    }
  }
  return mejor ? [mejor] : [];
}

export function inferirRegionPorCoordenada(lat, lon, regionesIndex) {
  return inferirRegionesCandidatasPorCoordenada(lat, lon, regionesIndex)[0] || null;
}

/**
 * Carga localmente (sin enviar jamás coordenadas al servidor, PRI-13) todas las regiones
 * candidatas que solapan (lat, lon) y combina sus registros para encontrar el punto más cercano real.
 */
export async function cargarRegistrosPorCoordenada(lat, lon, regionesIndex) {
  const candidatas = inferirRegionesCandidatasPorCoordenada(lat, lon, regionesIndex);
  if (candidatas.length === 0) {
    throw new Error('Región no identificada');
  }
  const datasets = await Promise.all(
    candidatas.map((reg) =>
      cargarEstablecimientosRegion(reg.slug)
        .then((data) => ({ reg, data }))
        .catch(() => null)
    )
  );
  const validos = datasets.filter(Boolean);
  if (validos.length === 0) {
    throw new Error('No se pudo cargar el catálogo regional.');
  }

  const registrosCombinados = [];
  for (const { reg, data } of validos) {
    for (const item of data.registros || []) {
      registrosCombinados.push({
        ...item,
        _region_slug: reg.slug,
        _region_nombre: data.region || reg.nombre,
      });
    }
  }

  // Determinar la región real según el establecimiento más cercano de todos los combinados
  let regionPrincipal = validos[0];
  let menorDist = Infinity;
  for (const item of registrosCombinados) {
    const d = calcularDistanciaHaversineKm(lat, lon, Number(item.latitud), Number(item.longitud));
    if (d < menorDist) {
      menorDist = d;
      const match = validos.find((v) => v.reg.slug === item._region_slug);
      if (match) regionPrincipal = match;
    }
  }

  return {
    regionSlug: regionPrincipal.reg.slug,
    regionNombre: regionPrincipal.data.region || regionPrincipal.reg.nombre,
    comunas: regionPrincipal.data.comunas || [],
    registrosRegion: regionPrincipal.data.registros || [],
    registrosCombinados,
  };
}

export const CATEGORIAS_FILTRO_GEO = {
  carabineros: {
    id: 'carabineros',
    label: 'Carabineros',
    tipos: ['comisaria', 'pdi'],
  },
  urgencias: {
    id: 'urgencias',
    label: 'Urgencias',
    tipos: ['hospital', 'sar', 'sapu', 'sur'],
  },
  cesfam: {
    id: 'cesfam',
    label: 'CESFAM',
    tipos: ['cesfam', 'cecosf'],
  },
  proteccion: {
    id: 'proteccion',
    label: 'Mejor Niñez',
    tipos: ['servicio_proteccion', 'opd', 'programa_fae'],
  },
};

/**
 * Ordena y filtra establecimientos según necesidad/urgencia (categoriaFiltro),
 * contexto (salud vs. delito) y distancia real.
 * Si ninguno cae dentro de radioKm (zonas rurales), retorna fallbackRural=true
 * con el más cercano disponible de esa misma categoría para que nunca mezcle rubros distintos (HU-55).
 */
export function filtrarYOrdenarEstablecimientos({
  registros,
  userLat,
  userLon,
  radioKm = 2,
  contexto = 'general',
  comunaFiltro = '',
  categoriaFiltro = '',
}) {
  const pesos = PRIORIDAD_TIPO[contexto] || PRIORIDAD_TIPO.general;
  const tiposPermitidos = CATEGORIAS_FILTRO_GEO[categoriaFiltro]?.tipos || null;
  const normComuna = normalizarTextoGeo(comunaFiltro);

  const filtrarBase = (ignorarComuna = false) =>
    (registros || [])
      .filter((r) => !tiposPermitidos || tiposPermitidos.includes(r.tipo))
      .filter((r) => ignorarComuna || !normComuna || normalizarTextoGeo(r.comuna) === normComuna)
      .map((r) => {
        const dist =
          typeof userLat === 'number' && typeof userLon === 'number'
            ? calcularDistanciaHaversineKm(userLat, userLon, Number(r.latitud), Number(r.longitud))
            : null;
        return { ...r, distancia_km: dist };
      });

  let conDistancia = filtrarBase(false);
  // Para Mejor Niñez (sede regional única por región), si la comuna elegida no tiene sede propia,
  // mostrar la Dirección Regional correspondiente a esa región en lugar de vacío.
  if (conDistancia.length === 0 && normComuna && categoriaFiltro === 'proteccion') {
    conDistancia = filtrarBase(true);
  }

  const ordenar = (a, b) => {
    const pa = pesos[a.tipo] ?? 99;
    const pb = pesos[b.tipo] ?? 99;
    if (pa !== pb) return pa - pb;
    if (a.distancia_km != null && b.distancia_km != null) return a.distancia_km - b.distancia_km;
    return String(a.nombre || '').localeCompare(String(b.nombre || ''), 'es-CL');
  };

  if (typeof userLat !== 'number' || typeof userLon !== 'number') {
    return {
      resultados: conDistancia.sort(ordenar).slice(0, 12),
      fallbackRural: false,
      totalRegion: conDistancia.length,
    };
  }

  const dentroDeRadio = conDistancia
    .filter((r) => r.distancia_km != null && r.distancia_km <= radioKm)
    .sort(ordenar);

  if (dentroDeRadio.length > 0) {
    return {
      resultados: dentroDeRadio.slice(0, 10),
      fallbackRural: false,
      totalRegion: conDistancia.length,
    };
  }

  // Fallback rural: mostrar el más cercano disponible ordenando primero por distancia real
  const masCercanos = [...conDistancia]
    .filter((r) => r.distancia_km != null)
    .sort((a, b) => a.distancia_km - b.distancia_km)
    .slice(0, 3);

  return {
    resultados: masCercanos,
    fallbackRural: masCercanos.length > 0,
    totalRegion: conDistancia.length,
  };
}

/**
 * Enlace de Google Maps enviando EXCLUSIVAMENTE el destino (PRI-13: jamás el origen del usuario).
 */
export function construirEnlaceComoLlegar(establecimiento) {
  if (establecimiento?.latitud != null && establecimiento?.longitud != null) {
    return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
      `${establecimiento.latitud},${establecimiento.longitud}`
    )}`;
  }
  const dest = [establecimiento?.nombre, establecimiento?.direccion, establecimiento?.comuna, 'Chile']
    .filter(Boolean)
    .join(', ');
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(dest)}`;
}

/**
 * Búsqueda segura en Google Maps solo por tipo + comuna/región (jamás incluye coordenadas del usuario).
 */
export function construirBusquedaMapsPorZona(tipoTexto, zonaTexto) {
  const q = [tipoTexto, zonaTexto, 'Chile'].filter(Boolean).join(' ');
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
}

export async function cargarIndiceRegiones() {
  const resp = await fetch('/data/establecimientos/regiones_index.json');
  if (!resp.ok) throw new Error('No se pudo cargar el índice de regiones.');
  return resp.json();
}

export async function cargarEstablecimientosRegion(slugRegion) {
  const safeSlug = String(slugRegion || '').replace(/[^a-z0-9-]/gi, '');
  const resp = await fetch(`/data/establecimientos/${safeSlug}.json`);
  if (!resp.ok) throw new Error('No se pudo cargar el listado de esta región.');
  return resp.json();
}
