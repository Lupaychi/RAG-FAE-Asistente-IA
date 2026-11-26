/**
 * Extracción anónima de palabras clave y nube de preguntas (HU-60, HU-61, PRI-06, PRI-07, ADR-13).
 * INVARIANTES ESTRICTAS:
 * 1. Antes de extraer cualquier término se eliminan datos personales (RUT, teléfonos, correos, direcciones, nombres).
 * 2. Las consultas de nivel ROJO jamás generan términos: solo incrementan el contador agregado de casos rojo.
 * 3. Jamás se guarda texto completo identificado ni referencia a cuenta/conversación.
 * 4. La nube y la exportación CSV aplican estrictamente el umbral mínimo de 5 consultas (PRI-07).
 */

const UMBRAL_MINIMO_PRIVACIDAD = 5;

const STOPWORDS_ES = new Set([
  'a', 'al', 'algo', 'alguien', 'algun', 'alguna', 'algunas', 'alguno', 'algunos',
  'ante', 'antes', 'aqui', 'asi', 'aun', 'bajo', 'bien', 'cada', 'casi', 'como', 'con',
  'contra', 'cual', 'cuales', 'cuando', 'cuanto', 'de', 'del', 'desde', 'donde', 'dos',
  'el', 'ella', 'ellas', 'ello', 'ellos', 'en', 'entre', 'era', 'eres', 'es', 'esa',
  'esas', 'ese', 'eso', 'esos', 'esta', 'estaba', 'estado', 'estan', 'estar', 'estas',
  'este', 'esto', 'estos', 'estoy', 'fue', 'fueron', 'ha', 'haber', 'habia', 'hace',
  'hacer', 'hacia', 'han', 'hasta', 'hay', 'he', 'hola', 'hoy', 'la', 'las', 'le',
  'les', 'lo', 'los', 'mas', 'me', 'mi', 'mis', 'mucha', 'muchas', 'mucho', 'muchos',
  'muy', 'nada', 'ni', 'no', 'nos', 'nosotros', 'nuestra', 'nuestro', 'o', 'otra',
  'otro', 'otros', 'para', 'pero', 'poco', 'poder', 'por', 'porque', 'puede', 'puedo',
  'que', 'quien', 'quiere', 'quiero', 'se', 'sea', 'ser', 'si', 'sido', 'siempre',
  'sin', 'sobre', 'solo', 'somos', 'son', 'soy', 'su', 'sus', 'tambien', 'tan', 'tanto',
  'te', 'tengo', 'tiene', 'tienen', 'tipo', 'todo', 'todos', 'tu', 'tus', 'un', 'una',
  'unas', 'uno', 'unos', 'usted', 'ustedes', 'va', 'vamos', 'van', 'ver', 'vez', 'y', 'ya', 'yo',
]);

// Lematización y normalización de dominio FAE Chile (ADR-13)
const FRASES_DOMINIO = [
  { regex: /\b(?:familia\s+de\s+acogida|postul\w*\s+(?:a\s+)?fae|requisitos?\s+(?:para\s+)?(?:ser\s+)?familia)\b/i, termino: 'postulación familia de acogida' },
  { regex: /\b(?:dupla\s+psicosocial|equipo\s+t[eé]cnico)\b/i, termino: 'dupla psicosocial' },
  { regex: /\b(?:familia\s+de\s+origen|visitas?\s+(?:con|de)\s+(?:la\s+)?familia)\b/i, termino: 'familia de origen y visitas' },
  { regex: /\b(?:historia\s+de\s+vida|contarle\s+su\s+historia)\b/i, termino: 'historia de vida' },
  { regex: /\b(?:apego\s+seguro|v[ií]nculo\s+afectivo|fortalecer\s+el\s+v[ií]nculo)\b/i, termino: 'apego y vínculo' },
  { regex: /\b(?:ley\s*21\.?302|ley\s*21\.?760|marco\s+legal|derechos?\s+del\s+ni[nñ]o)\b/i, termino: 'marco legal y derechos' },
  { regex: /\b(?:desgaste\s+emocional|autocuidado|salud\s+mental\s+del\s+cuidador)\b/i, termino: 'autocuidado del cuidador' },
  { regex: /\b(?:transici[oó]n|egreso|despedida|reunificaci[oó]n)\b/i, termino: 'transición y egreso' },
  { regex: /\b(?:miedo\s+nocturno|dormir\s+solo|pesadillas?|rutina\s+de\s+sue[nñ]o|insomnio)\b/i, termino: 'sueño y miedo nocturno' },
];

const LEMAS_DOMINIO = {
  pataletas: 'pataleta',
  pataleta: 'pataleta',
  berrinche: 'pataleta',
  berrinches: 'pataleta',
  rabieta: 'pataleta',
  rabietas: 'pataleta',
  desregulacion: 'desregulación emocional',
  desborde: 'desregulación emocional',
  llanto: 'llanto y consuelo',
  llorando: 'llanto y consuelo',
  llora: 'llanto y consuelo',
  agresivo: 'agresividad y límites',
  agresividad: 'agresividad y límites',
  limites: 'agresividad y límites',
  normas: 'agresividad y límites',
  requisitos: 'requisitos fae',
  requisito: 'requisitos fae',
  postular: 'requisitos fae',
  postulacion: 'requisitos fae',
  habilitar: 'requisitos fae',
  habilitacion: 'requisitos fae',
  adopcion: 'adopción y acogimiento',
  adoptar: 'adopción y acogimiento',
  colegio: 'escuela y aprendizaje',
  escuela: 'escuela y aprendizaje',
  jardin: 'escuela y aprendizaje',
  alimentacion: 'alimentación y salud',
  comida: 'alimentación y salud',
  fiebre: 'alimentación y salud',
  pediatra: 'alimentación y salud',
  cesfam: 'alimentación y salud',
  apego: 'apego y vínculo',
  vinculo: 'apego y vínculo',
  duelo: 'duelo y despedida',
  despedida: 'duelo y despedida',
  egreso: 'transición y egreso',
  visitas: 'familia de origen y visitas',
  visita: 'familia de origen y visitas',
  adolescente: 'adolescencia',
  adolescentes: 'adolescencia',
  bebe: 'primera infancia',
  lactante: 'primera infancia',
  guagua: 'primera infancia',
};

/**
 * Remueve PII chileno antes de cualquier extracción o agregación (PRI-06).
 */
export function anonimizarTextoPii(texto) {
  return String(texto || '')
    // RUT chileno (12.345.678-9 o 12345678-K)
    .replace(/\b\d{1,2}\.?\d{3}\.?\d{3}-[\dkK]\b/g, ' ')
    // Teléfonos chilenos (+56 9 XXXX XXXX, 9 XXXX XXXX, 22 XXX XXXX)
    .replace(/(?:\+?56\s*)?(?:9\s*\d{4}\s*\d{4}|2\s*\d{4}\s*\d{4})\b/g, ' ')
    // Correos electrónicos
    .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, ' ')
    // Direcciones postales
    .replace(/\b(?:calle|av\.?|avenida|pasaje|pje\.?|villa|poblaci[oó]n)\s+[A-Za-zÁÉÍÓÚÑáéíóúñ0-9\s]{2,40}?\s*(?:#|n[°º]?\s*)?\d{1,5}\b/gi, ' ')
    // Nombres propios tras marcadores explícitos (respetando mayúscula inicial de la frase)
    .replace(/\b(?:[Mm]e llamo|[Ss]oy|[Mm]i hij[oa]|[Ee]l ni[nñ]o|[Ll]a ni[nñ]a|[Ss]e llama)\s+[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+(?:\s+[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+)?/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function quitarTildes(s) {
  return String(s || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '');
}

function lematizarToken(raw) {
  const norm = quitarTildes(raw).toLowerCase().replace(/[^a-z0-9]/g, '');
  if (norm.length < 3 || /^\d+$/.test(norm) || STOPWORDS_ES.has(norm)) return null;
  if (LEMAS_DOMINIO[norm]) return LEMAS_DOMINIO[norm];
  // Lematización ligera en español para plurales regulares
  if (norm.length > 5 && norm.endsWith('es') && !norm.endsWith('tes')) {
    const base = norm.slice(0, -2);
    if (LEMAS_DOMINIO[base]) return LEMAS_DOMINIO[base];
  }
  if (norm.length > 4 && norm.endsWith('s')) {
    const base = norm.slice(0, -1);
    if (LEMAS_DOMINIO[base]) return LEMAS_DOMINIO[base];
    return base;
  }
  return norm;
}

export function obtenerSemanaIso(date = new Date()) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

/**
 * Extrae términos clave anonimizados de una consulta verde o amarilla (HU-60).
 * Devuelve arreglo vacío si el nivel es rojo.
 */
export function extraerPalabrasClave(query, nivelSemaforo = 'verde') {
  if (nivelSemaforo === 'rojo') return [];
  const limpio = anonimizarTextoPii(query);
  const encontrados = new Set();

  for (const f of FRASES_DOMINIO) {
    if (f.regex.test(limpio)) {
      encontrados.add(f.termino);
    }
  }

  const tokens = limpio.split(/[\s.,;:!?¿¡()[\]"'«»/\\-]+/).filter(Boolean);
  for (const tok of tokens) {
    const lema = lematizarToken(tok);
    if (lema) encontrados.add(lema);
  }

  return [...encontrados].slice(0, 8);
}

// === Almacén agregado en memoria (espejo de tabla palabras_clave_agregadas) ===
// Clave: termino|categoria|tramo|semana|nivel
const agregados = new Map();
const brechasAnonimasPorTermino = new Map(); // termino -> Map(textoAnon -> conteo)
let contadorCasosRojo = 0;

function seedBaselineAggregates() {
  if (agregados.size > 0) return;
  // Métricas agregadas iniciales de ejemplo (solo conteos sintéticos agregados de pruebas piloto, 0 PII)
  const semanaActual = obtenerSemanaIso();
  const base = [
    ['pataleta', 'CAT-04', '3-5', semanaActual, 'verde', 12, 0],
    ['requisitos fae', 'CAT-01', 'no_definido', semanaActual, 'verde', 9, 0],
    ['sueño y miedo nocturno', 'CAT-04', '3-5', semanaActual, 'verde', 8, 0],
    ['apego y vínculo', 'CAT-02', '0-2', semanaActual, 'verde', 7, 0],
    ['transición y egreso', 'CAT-03', '6-11', semanaActual, 'verde', 6, 0],
    ['alimentación y salud', 'CAT-04', '0-2', semanaActual, 'amarillo', 5, 0],
  ];
  for (const [termino, categoriaId, tramoEdad, semanaIso, nivelSemaforo, conteo, sinEv] of base) {
    const k = `${termino}|${categoriaId}|${tramoEdad}|${semanaIso}|${nivelSemaforo}`;
    agregados.set(k, {
      termino,
      categoriaId,
      tramoEdad,
      semanaIso,
      nivelSemaforo,
      conteo,
      conteoSinEvidencia: sinEv,
    });
  }
}
seedBaselineAggregates();

export function registrarConsultaAnonima({
  query,
  nivelSemaforo = 'verde',
  categoriaId = 'SIN_CAT',
  tramoEdad = 'no_definido',
  sinEvidencia = false,
  fecha = new Date(),
}) {
  // Invariante HU-60: las consultas ROJO jamás aportan términos, solo incrementan el contador rojo
  if (nivelSemaforo === 'rojo') {
    contadorCasosRojo += 1;
    return { nivel: 'rojo', terminosRegistrados: [] };
  }

  const nivelNorm = nivelSemaforo.startsWith('amarillo') ? 'amarillo' : 'verde';
  const catNorm = String(categoriaId || 'SIN_CAT').trim() || 'SIN_CAT';
  const tramoNorm = String(tramoEdad || 'no_definido').trim() || 'no_definido';
  const semanaIso = obtenerSemanaIso(fecha);
  const terminos = extraerPalabrasClave(query, nivelNorm);
  const textoAnon = sinEvidencia ? anonimizarTextoPii(query).slice(0, 140) : null;

  for (const termino of terminos) {
    const key = `${termino}|${catNorm}|${tramoNorm}|${semanaIso}|${nivelNorm}`;
    const prev = agregados.get(key) || {
      termino,
      categoriaId: catNorm,
      tramoEdad: tramoNorm,
      semanaIso,
      nivelSemaforo: nivelNorm,
      conteo: 0,
      conteoSinEvidencia: 0,
    };
    prev.conteo += 1;
    if (sinEvidencia) prev.conteoSinEvidencia += 1;
    agregados.set(key, prev);

    if (sinEvidencia && textoAnon) {
      if (!brechasAnonimasPorTermino.has(termino)) {
        brechasAnonimasPorTermino.set(termino, new Map());
      }
      const m = brechasAnonimasPorTermino.get(termino);
      m.set(textoAnon, (m.get(textoAnon) || 0) + 1);
    }
  }

  return { nivel: nivelNorm, terminosRegistrados: terminos };
}

/**
 * Consulta agregada para la nube de preguntas (HU-61, PRI-07).
 * Suprime ESTRICTAMENTE cualquier término con conteo < 5.
 */
export function consultarNubePalabras({
  categoria = null,
  tramoEdad = null,
  nivelSemaforo = null,
  semanaDesde = null,
  semanaHasta = null,
  umbralMinimo = UMBRAL_MINIMO_PRIVACIDAD,
} = {}) {
  const umbralEfectivo = Math.max(UMBRAL_MINIMO_PRIVACIDAD, Number(umbralMinimo) || UMBRAL_MINIMO_PRIVACIDAD);
  const porTermino = new Map();
  const porCategoria = new Map();
  const porTramo = new Map();

  for (const row of agregados.values()) {
    if (categoria && row.categoriaId !== categoria) continue;
    if (tramoEdad && row.tramoEdad !== tramoEdad) continue;
    if (nivelSemaforo && row.nivelSemaforo !== nivelSemaforo) continue;
    if (semanaDesde && row.semanaIso < semanaDesde) continue;
    if (semanaHasta && row.semanaIso > semanaHasta) continue;

    if (row.categoriaId && row.categoriaId !== 'SIN_CAT') {
      porCategoria.set(row.categoriaId, (porCategoria.get(row.categoriaId) || 0) + row.conteo);
    }
    if (row.tramoEdad && row.tramoEdad !== 'no_definido') {
      porTramo.set(row.tramoEdad, (porTramo.get(row.tramoEdad) || 0) + row.conteo);
    }

    const acc = porTermino.get(row.termino) || {
      termino: row.termino,
      conteo: 0,
      conteo_sin_evidencia: 0,
      categorias: new Set(),
      tramos: new Set(),
      niveles: new Set(),
      por_semana: {},
    };
    acc.conteo += row.conteo;
    acc.conteo_sin_evidencia += row.conteoSinEvidencia;
    if (row.categoriaId !== 'SIN_CAT') acc.categorias.add(row.categoriaId);
    if (row.tramoEdad !== 'no_definido') acc.tramos.add(row.tramoEdad);
    acc.niveles.add(row.nivelSemaforo);
    acc.por_semana[row.semanaIso] = (acc.por_semana[row.semanaIso] || 0) + row.conteo;
    porTermino.set(row.termino, acc);
  }

  const terminos = [...porTermino.values()]
    // PRI-07: umbral mínimo estricto de 5 consultas
    .filter((t) => t.conteo >= umbralEfectivo)
    .map((t) => {
      const brechasMap = brechasAnonimasPorTermino.get(t.termino);
      const preguntasSinRespuesta =
        t.conteo_sin_evidencia >= umbralEfectivo && brechasMap
          ? [...brechasMap.entries()]
              .sort((a, b) => b[1] - a[1])
              .slice(0, 5)
              .map(([texto, n]) => ({ consulta_anonimizada: texto, frecuencia: n }))
          : [];
      return {
        termino: t.termino,
        conteo: t.conteo,
        conteo_sin_evidencia: t.conteo_sin_evidencia >= umbralEfectivo ? t.conteo_sin_evidencia : 0,
        categorias: [...t.categorias],
        tramos: [...t.tramos],
        niveles: [...t.niveles],
        tendencia_semanal: Object.entries(t.por_semana)
          .sort((a, b) => a[0].localeCompare(b[0]))
          .map(([semana, total]) => ({ semana, total })),
        preguntas_sin_respuesta: preguntasSinRespuesta,
      };
    })
    .sort((a, b) => b.conteo - a.conteo);

  const totalConsultasVisibles = terminos.reduce((acc, t) => acc + t.conteo, 0);
  const totalSinEvidencia = terminos.reduce((acc, t) => acc + t.conteo_sin_evidencia, 0);
  const porcentajeCobertura =
    totalConsultasVisibles > 0
      ? Math.round(((totalConsultasVisibles - totalSinEvidencia) / totalConsultasVisibles) * 100)
      : 100;

  return {
    umbral_minimo: umbralEfectivo,
    contador_casos_rojo: contadorCasosRojo,
    total_terminos_visibles: terminos.length,
    resumen: {
      total_consultas_visibles: totalConsultasVisibles,
      total_sin_evidencia: totalSinEvidencia,
      porcentaje_cobertura: porcentajeCobertura,
      por_categoria: [...porCategoria.entries()]
        .filter(([, n]) => n >= umbralEfectivo)
        .sort((a, b) => b[1] - a[1])
        .map(([categoria_id, conteo]) => ({ categoria_id, conteo })),
      por_tramo: [...porTramo.entries()]
        .filter(([, n]) => n >= umbralEfectivo)
        .sort((a, b) => b[1] - a[1])
        .map(([tramo, conteo]) => ({ tramo, conteo })),
    },
    terminos,
  };
}

export function exportarNubeCsv(filtros = {}) {
  const data = consultarNubePalabras(filtros);
  const header = 'termino,conteo,conteo_sin_evidencia,categorias';
  const rows = data.terminos.map((t) => {
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    return [esc(t.termino), t.conteo, t.conteo_sin_evidencia, esc(t.categorias.join(';'))].join(',');
  });
  return [header, ...rows].join('\n');
}

export function resetKeywordStoreForTest() {
  agregados.clear();
  brechasAnonimasPorTermino.clear();
  contadorCasosRojo = 0;
}
