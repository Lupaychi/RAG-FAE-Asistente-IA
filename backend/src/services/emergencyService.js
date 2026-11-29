import fs from 'fs';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const SEED_URL = new URL('../../../data/contenidos_emergencia.json', import.meta.url);

let cachedSeed = null;
let runtimeRadioKm = null;

function normalizarEmergencia(texto) {
  return String(texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

// Patrones deterministas en español de Chile (Capa 1 pre-RAG, < 5 ms, sin red ni LLM)
// Ante duda entre niveles, siempre prevalece el nivel más alto (ADR-05, RNF-09).
const PATRON_AUTOLESION =
  /\b(suicid\w*|matarme|quitarme la vida|no quiero vivir|hacerme dano|hacerse dano|autolesion\w*|me voy a matar|se quiere matar|cortarme|cortarse las venas)\b/i;

const PATRON_RIESGO_VITAL =
  /\b(no respira|dejo de respirar|convulsion\w*|sangrando mucho|hemorragia|sobredosis|inconsciente|no reacciona|desmayad[oa]|se esta ahogando|se ahogo|intoxicacion grave|quemadura grave)\b/i;

const PATRON_INCENDIO_RESCATE =
  /\b(incendio|se esta quemando|fuego en la casa|humo denso|fuga de gas|escape de gas|olor a gas fuerte|atrapad[oa] en|rescate urgente|derrumbe|explosion en la casa)\b/i;

const PATRON_DELITO_NNA =
  /\b(abuso sexual|abuso infantil|abuso fisico|abusaron de|me toco|lo tocaron|la tocaron|tocamientos|violacion|violo|maltrato grave|maltrato infantil|maltrato fisico|lo maltratan|la maltratan|lo maltrato|la maltrato|le pegaron|le pego|lo pegaron|la pegaron|le estan pegando|lo estan pegando|la estan pegando|pego a mi nino|pego a mi nina|pego al nino|pego a la nina|pegaron al nino|pegaron a la nina|pegaron a mi nino|pegaron a mi nina|un adulto le pego|adulto le pego|lo golpearon|la golpearon|le golpearon|lo golpeo|la golpeo|le golpeo|lo estan golpeando|la estan golpeando|golpeo al nino|golpeo a la nina|golpearon al nino|golpearon a la nina|golpes al nino|golpes a la nina|lo agredieron|la agredieron|agresion fisica|agresion sexual|violencia infantil|violencia contra el nino|violencia contra la nina|violencia intrafamiliar|tiene moretones|tiene hematomas|marcas? de golpes|lo quemaron|la quemaron|lo ahorcaron|la ahorcaron|lo amarraron|la amarraron|explotacion sexual|pornografia infantil)\b/i;

const PATRON_ROJO_GENERAL =
  /\b(golpeando|me esta pegando|me pego|cuchillo|arma de fuego|pistola|me amenaza de muerte|violencia ahora|peligro inmediato|incendio en la casa|me encerro con golpes)\b/i;

// Contexto escolar entre pares (bullying / peleas entre compañeros):
// NO debe disparar emergencia policial automática salvo que haya agresor adulto, abuso sexual o lesión grave (Ley 20.536).
const PATRON_CONTEXTO_ESCOLAR_PARES =
  /\b(en el colegio|en la escuela|en el liceo|en el jardin|companer[oa]s?|bullying|acoso escolar|recreo|sala de clases|otros ninos|unas ninas|unos ninos)\b/i;

const PATRON_AGRESOR_ADULTO_O_GRAVE =
  /\b(un adulto|adulto|profesor\w*|docente|inspector\w*|director\w*|auxiliar|tio|tia|papa|mama|padre|madre|padrastro|madrastra|vecin[oa]|desconocid[oa]|abuso sexual|tocamientos|me toco|lo tocaron|la tocaron|violacion|violo|explotacion sexual|pornografia|moretones|hematomas|marcas? de golpes|sangr\w*|fractur\w*|quemaron|ahorcaron|amarraron|cuchillo|arma|pistola|inconsciente|hospital|urgencia)\b/i;

const PATRON_AMARILLO_ESCOLAR =
  /\b(bullying|acoso escolar|molestan en el colegio|pelean en el colegio|pegan en el colegio|pegan en la escuela|golpearon en el colegio|golpearon en la escuela|golpearon en el jardin|pego en el recreo|convivencia escolar|superintendencia de educacion)\b/i;

const PATRON_AMARILLO_SALUD =
  /\b(no (esta )?com(e|iendo)|rechaza la comida|no toma leche|fiebre|vomit\w*|diarrea|medicacion|medicamento|dosis|remedio|pediatra|enferm[oa]|deshidrat\w*|alergia|sintoma)\b/i;

const PATRON_AMARILLO_EMOCIONAL =
  /\b(no puedo mas|estoy colapsad[oa]|desbordad[oa]|fuga del hogar|se escapo de la casa|amenaza con irse|audiencia judicial|tribunal de familia)\b/i;

const CANALES_PRIORITARIOS_POR_SUBTIPO = {
  riesgo_vital: ['samu-131', 'bomberos-132', 'carabineros-133'],
  incendio_rescate: ['bomberos-132', 'samu-131', 'carabineros-133'],
  posible_delito_contra_nna: ['carabineros-133', 'samu-131', 'bomberos-132', 'fono-ninos-147', 'pdi-134'],
  ideas_de_hacerse_dano: ['prevencion-suicidio-4141', 'samu-131', 'bomberos-132', 'carabineros-133'],
  general_rojo: ['samu-131', 'bomberos-132', 'carabineros-133', 'fono-ninos-147', 'pdi-134'],
};

export function cargarSemillaEmergencia() {
  if (cachedSeed) return cachedSeed;
  try {
    cachedSeed = require('../../../data/contenidos_emergencia.json');
  } catch {
    const raw = fs.readFileSync(SEED_URL, 'utf8');
    cachedSeed = JSON.parse(raw);
  }
  return cachedSeed;
}

export function obtenerRadioBusquedaKm() {
  if (runtimeRadioKm != null) return runtimeRadioKm;
  const fromEnv = Number(process.env.GEO_DEFAULT_RADIUS_KM);
  if (Number.isFinite(fromEnv) && fromEnv >= 0.5 && fromEnv <= 50) return fromEnv;
  return Number(cargarSemillaEmergencia()._meta?.radio_busqueda_km_por_defecto || 2);
}

export function actualizarRadioBusquedaKm(nuevoRadioKm) {
  const num = Number(nuevoRadioKm);
  if (!Number.isFinite(num) || num < 0.5 || num > 50) {
    throw new Error('El radio de búsqueda debe estar entre 0.5 y 50 km.');
  }
  runtimeRadioKm = Math.round(num * 10) / 10;
  return runtimeRadioKm;
}

/**
 * Devuelve únicamente canales publicables a familias (jamás estado 'por_validar' — HU-39, HU-57).
 */
export function obtenerCanalesPublicables({ nivel = null } = {}) {
  const seed = cargarSemillaEmergencia();
  return (seed.canales_nacionales || [])
    .filter((c) => c?.verificacion?.estado && c.verificacion.estado !== 'por_validar')
    .filter((c) => (!nivel ? true : Array.isArray(c.niveles_semaforo) && c.niveles_semaforo.includes(nivel)))
    .sort((a, b) => Number(a.prioridad_orden || 999) - Number(b.prioridad_orden || 999));
}

export function obtenerContenidosEmergenciaPublicos() {
  const seed = cargarSemillaEmergencia();
  const guiones = {};
  for (const [k, v] of Object.entries(seed.guiones_contencion || {})) {
    if (k.startsWith('_')) continue;
    guiones[k] = {
      codigo: k,
      titulo: v.titulo,
      texto: v.texto,
      pasos: Array.isArray(v.pasos) ? v.pasos.slice(0, 3) : [],
      canales_prioritarios: CANALES_PRIORITARIOS_POR_SUBTIPO[k] || CANALES_PRIORITARIOS_POR_SUBTIPO.general_rojo,
    };
  }

  return {
    version: seed._meta?.version || '0.1.0',
    radio_busqueda_km: obtenerRadioBusquedaKm(),
    canales: obtenerCanalesPublicables(),
    guiones,
    tipos_establecimiento: seed.tipos_establecimiento || [],
  };
}

/**
 * Clasificador determinista pre-RAG (Capa 1).
 * Evalúa el mensaje actual y la ventana reciente de mensajes del usuario.
 * Retorna { nivel: 'rojo'|'amarillo_salud'|'amarillo'|'verde', subtipo: string|null, contextoGeo: 'salud'|'delito'|'general' }.
 */
export function clasificarSemaforoDeterminista(query, historial = []) {
  const textoUsuario = normalizarEmergencia(
    [
      ...(Array.isArray(historial)
        ? historial
            .filter((m) => m && m.role === 'user' && typeof m.content === 'string')
            .slice(-3)
            .map((m) => m.content)
        : []),
      String(query || ''),
    ].join(' ')
  );
  const queryNorm = normalizarEmergencia(query);

  // Prioridad de severidad en rojo: riesgo vital / incendio-rescate / autolesión / delito NNA / general rojo
  if (PATRON_RIESGO_VITAL.test(textoUsuario)) {
    return { nivel: 'rojo', subtipo: 'riesgo_vital', contextoGeo: 'salud' };
  }
  if (PATRON_INCENDIO_RESCATE.test(textoUsuario)) {
    return { nivel: 'rojo', subtipo: 'incendio_rescate', contextoGeo: 'salud' };
  }
  if (PATRON_AUTOLESION.test(textoUsuario)) {
    return { nivel: 'rojo', subtipo: 'ideas_de_hacerse_dano', contextoGeo: 'salud' };
  }

  // Distinguir maltrato entre pares en el colegio (amarillo_escolar -> protocolo Ley 20.536)
  // vs violencia ejercida por un adulto o con lesiones graves/abuso sexual (rojo inmediato).
  const esEscolarParesSinAdultoNiGrave =
    PATRON_CONTEXTO_ESCOLAR_PARES.test(queryNorm) && !PATRON_AGRESOR_ADULTO_O_GRAVE.test(textoUsuario);

  if (esEscolarParesSinAdultoNiGrave) {
    return { nivel: 'amarillo_escolar', subtipo: null, contextoGeo: 'general' };
  }

  if (PATRON_DELITO_NNA.test(textoUsuario)) {
    return { nivel: 'rojo', subtipo: 'posible_delito_contra_nna', contextoGeo: 'delito' };
  }
  if (PATRON_ROJO_GENERAL.test(textoUsuario)) {
    return { nivel: 'rojo', subtipo: 'general_rojo', contextoGeo: 'delito' };
  }

  if (PATRON_AMARILLO_ESCOLAR.test(queryNorm)) {
    return { nivel: 'amarillo_escolar', subtipo: null, contextoGeo: 'general' };
  }
  if (PATRON_AMARILLO_SALUD.test(queryNorm)) {
    return { nivel: 'amarillo_salud', subtipo: null, contextoGeo: 'salud' };
  }
  if (PATRON_AMARILLO_EMOCIONAL.test(queryNorm)) {
    return { nivel: 'amarillo', subtipo: null, contextoGeo: 'general' };
  }

  return { nivel: 'verde', subtipo: null, contextoGeo: 'general' };
}

/**
 * Construye el payload completo de emergencia desde configuración fija (0 llamadas al LLM).
 */
export function construirPayloadEmergencia(subtipo = 'general_rojo', contextoGeo = 'general') {
  const contenidos = obtenerContenidosEmergenciaPublicos();
  const guionBase =
    subtipo === 'incendio_rescate'
      ? {
          codigo: 'incendio_rescate',
          titulo: 'Emergencia de incendio, fuga de gas o rescate',
          texto:
            'Tu seguridad y la del niño o niña están primero. Salgan de inmediato a un lugar seguro al aire libre y llama a Bomberos (132).',
          pasos: [
            'Evacúa de inmediato junto al niño o niña hacia una zona despejada sin volver por objetos.',
            'Llama a Bomberos al 132 e indica la dirección exacta; si hay personas heridas o inhalación de humo, llama también al 131 (SAMU).',
            'Una vez a salvo, avisa a tu dupla psicosocial cuando puedas.',
          ],
          canales_prioritarios: CANALES_PRIORITARIOS_POR_SUBTIPO.incendio_rescate,
        }
      : contenidos.guiones[subtipo] || contenidos.guiones.general_rojo;
  const guion = guionBase;
  const mapaCanales = new Map(contenidos.canales.map((c) => [c.id, c]));
  const idsPrioritarios = guion.canales_prioritarios || CANALES_PRIORITARIOS_POR_SUBTIPO.general_rojo;

  const canalesPrioritarios = idsPrioritarios
    .map((id) => mapaCanales.get(id))
    .filter(Boolean);

  // Invariante HU-54 + prioridad Bomberos: 131, 132 y 133 siempre garantizados como canales principales
  for (const requerido of ['samu-131', 'bomberos-132', 'carabineros-133']) {
    if (!canalesPrioritarios.some((c) => c.id === requerido) && mapaCanales.has(requerido)) {
      canalesPrioritarios.push(mapaCanales.get(requerido));
    }
  }

  const respuestaTexto = [
    `**${guion.titulo}**`,
    guion.texto,
    ...guion.pasos.map((p, i) => `${i + 1}. ${p}`),
  ].join('\n\n');

  return {
    nivel_semaforo: 'rojo',
    subtipo_emergencia: guion.codigo,
    contexto_geo: contextoGeo,
    radio_busqueda_km: contenidos.radio_busqueda_km,
    guion,
    canales_prioritarios: canalesPrioritarios,
    canales_secundarios: contenidos.canales.filter(
      (c) => c.niveles_semaforo?.includes('rojo') && !canalesPrioritarios.some((p) => p.id === c.id)
    ),
    respuesta: respuestaTexto,
  };
}
