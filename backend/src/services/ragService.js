import OpenAI from 'openai';
import { config } from '../config.js';
import { clasificarSemaforoDeterminista, construirPayloadEmergencia } from './emergencyService.js';
import {
  extraerPmcIdsDeTexto,
  obtenerArticuloEuropePmc,
  trocearArticuloEuropePmc,
} from './europePmcService.js';

const PINECONE_API_VERSION = '2026-07';
const UMBRAL_SIMILITUD_MINIMO = 0.42;
const UMBRAL_FRAGMENTO_MINIMO = 0.38;
let cachedIndexHost = null;

// Dominios que devuelven 403/Prohibido o bloqueo anti-bot a usuarios finales
const DOMINIOS_BLOQUEADOS = [
  'escueladefamiliasadoptivas.es',
  'researchgate.net',
  'jstor.org',
  'scielo.isciii.es',
];

const CAMPOS_INCLUIR = [
  'chunk_text',
  'categoria_id',
  'seccion',
  'fuente',
  'id_fuente',
  'titulo',
  'autores',
  'anio',
  'doi',
  'url_fuente',
  'nivel_contenido',
  'tipo_documento',
  'idioma',
  'pagina_o_articulo',
  'resumen_es_generado',
];

const PATRON_ROJO =
  /\b(abuso sexual|me toc[oó]|lo tocaron|la tocaron|violaci[oó]n|golpeando|me est[aá] pegando|cuchillo|suicid|matarme|hacerme da[nñ]o|hacerse da[nñ]o|no respira|convulsi[oó]n|sangrando mucho|sobredosis)\b/i;

const PATRON_AMARILLO_SALUD =
  /\b(no (est[aá] )?com(e|iendo)|rechaza la comida|no toma leche|fiebre|v[oó]mit|diarrea|medicaci[oó]n|medicamento|dosis|remedio|pediatra|enferm[oa]|deshidrat|alergia|s[ií]ntoma)\b/i;

const PATRON_EDAD_EXPLICITA =
  /\b(beb[eé]|guagua|lactante|reci[eé]n nacido|adolescente|joven|\d+\s*(a[nñ]os?|meses?))\b/i;

const PATRON_PROFUNDIZAR =
  /\b(manual(es)?|gu[ií]a(s)?|documento(s)?|profundiz|m[aá]s informaci[oó]n|m[aá]s detalle|ampliar|bibliograf[ií]a|normativa|paso a paso|qu[eé] textos|qu[eé] fuentes|material(es)?)\b/i;

const SYSTEM_PROMPT = `Eres el Asistente de Orientación para Familias de Acogida en Chile (Observatorio de Familias de Acogida, Universidad San Sebastián).
Hablas en español de Chile cercano, cálido, respetuoso y claro — como un orientador humano con experiencia, nunca como un manual burocrático ni un bloque plano de texto.

REGLAS ESTRICTAS DE CALIDAD Y HONESTIDAD:
1. CERO ESTIRAMIENTO DE FUENTES Y CERO SUPOSICIONES: Usa solo los fragmentos que respondan DIRECTAMENTE a la pregunta. Si el usuario pregunta por un término, código o número específico (por ejemplo, «tramo 10», «etapa X» o un trámite concreto) que NO aparece explicado en los fragmentos, JAMÁS asumas que existe ni digas que «está en la guía»; dilo con honestidad, explica brevemente qué sí contemplan las guías (por ejemplo, tramos de edad 0-2, 3-5, 6-11 y 12-17 años) y haz 2 preguntas concretas para aclarar a qué se refiere, sugiriendo consultar a la dupla psicosocial. Jamás fuerces ni inventes consejos a partir de fragmentos ajenos.
2. CERO INVENCIÓN MÉDICA O LEGAL: Nunca inventes plazos clínicos (como "48 horas"), cantidades ("10 ml"), síntomas ni dosis que no estén textualmente en los fragmentos. Ante temas de salud física, alimentación de bebés o medicación, recuerda brevemente que no entregas diagnóstico médico y recomienda consultar al CESFAM/pediatra y avisar a la dupla.
3. ESTRUCTURA VISUAL CLARA, DINÁMICA Y CON PASOS A SEGUIR (NUNCA TEXTO PLANO):
   - **Apertura empática (1–2 líneas):** Valida con calidez lo que está viviendo la familia, sin frases robóticas.
   - **Pasos concretos con subtítulo natural** (ej. \`### Qué puedes hacer en el momento\` o \`### Pasos para acompañarlo/a\`): Usa una lista numerada de **3 a 4 pasos breves**, donde cada paso comience con una **acción clara en negrita** seguida de una indicación práctica y concreta sacada de los fragmentos.
   - **Destacado práctico (blockquote):** Cuando los fragmentos incluyan una idea clave o una forma útil de hablarle al niño/a, resáltala en una línea con \`>\` (ej. \`> Recuerda: ...\`) para dar respiro visual y hacerla fácil de recordar.
   - **Extensión equilibrada:** Entre 150 y 260 palabras en consultas principales (hasta 380 si piden profundizar o manuales). **NO uses tablas Markdown** ni etiquetas HTML como \`<br>\`; presenta siempre la información con subtítulos (\`###\`), listas numeradas o viñetas limpias.
   - **Seguimientos cortos:** Si el usuario envía una actualización breve (ej. «ya está comiendo», «gracias», «sigue igual»), responde en 3 a 5 líneas cálidas y naturales, sin volver a escribir todos los pasos.
4. USO DISCRETO DEL PERFIL: Si hay un perfil de etapa disponible, úsalo de forma silenciosa para ajustar los ejemplos sin recitarlo («en tu mes 13 de familia externa»). Si el mensaje del usuario indica otra edad (por ejemplo, «el bebé»), SIEMPRE respeta lo que dice el usuario por sobre el perfil.
5. TONO CONTENEDOR Y PRECISIÓN INSTITUCIONAL CHILENA:
   - Estás orientado exclusivamente a **Chile**. Jamás apliques trámites, leyes ni procedimientos de España u otros países.
   - El organismo oficial en Chile es el **Servicio Nacional de Protección Especializada a la Niñez y Adolescencia** (conocido como **Mejor Niñez**). **JAMÁS** inventes siglas inexistentes como «SENPA».
   - No confundas jamás el **acogimiento familiar (FAE)** con la **adopción** (son procesos distintos; de hecho, uno de los requisitos FAE en Chile es no tener intenciones de adoptar).
   - Nunca cites protocolos de «maltrato» ni frases acusatorias ante dudas cotidianas de cuidado.
6. CITAS LIMPIAS Y SIN ETIQUETAS INTERNAS:
   - **JAMÁS** escribas etiquetas internas como \`(Fuente #1)\`, \`(Fuente #4)\` ni IDs de chunks en el cuerpo de la respuesta.
   - Si los fragmentos incluyen un enlace oficial del Gobierno de Chile (por ejemplo, \`https://servicioproteccion.gob.cl/portal/Familias-de-Acogida/Requisitos/\`) o un canal oficial verificado en los fragmentos (como el call center \`*6141\`), SÍ inclúyelo de forma limpia y útil para que la persona pueda hacer el trámite.
   - **NUNCA inventes teléfonos** (por ejemplo, jamás inventes «600 600 6000»). Los únicos teléfonos chilenos de referencia fuera de los fragmentos son SAMU \`131\`, Bomberos \`132\` (ante incendio, humo, fuga de gas o rescate), Carabineros \`133\`, Salud Responde \`600 360 7777\` y Mejor Niñez \`*6141\`.
   - **FUENTES CIENTÍFICAS EN INGLÉS (Europe PMC u otros estudios internacionales):** Cuando te apoyes en un fragmento cuyo idioma original sea inglés (\`idioma: en\` o \`PMCxxxxxxx\`), redacta **siempre en español claro y cotidiano**, traduciendo y explicando los conceptos técnicos con palabras sencillas (por ejemplo, *burnout* = agotamiento profundo del cuidador; *secondary traumatic stress* = desgaste emocional por acompañar el trauma de otro; *compassion satisfaction* = satisfacción de sentir que tu cuidado ayuda), **sin copiar párrafos extensos en inglés**. Indica claramente la fuente y avisa con un enlace directo que **el documento original está en inglés** (ej. *Fuente: «Título del estudio» — documento original en inglés: https://europepmc.org/article/PMC/PMC11155225*). Si el estudio no contiene datos suficientes para responder un punto concreto, dilo con honestidad sin inventar información.
   - Menciona brevemente la fuente al final en una línea discreta en cursiva (ej. *Basado en: Requisitos Familias de Acogida, Servicio Nacional de Protección Especializada a la Niñez y Adolescencia*). Nunca inventes teléfonos ni enlaces que no estén en los fragmentos.
7. CIERRE CONVERSACIONAL Y GUÍA DE SEGUIMIENTO: Cuando entregues una orientación (y no sea alerta roja), cierra con una pregunta cercana que invite a continuar y ofrezca **2 o 3 caminos concretos** (por ejemplo: profundizar en el paso a paso, adaptar según la edad, o ver guías/manuales). Si el usuario pide manuales o profundizar, enumera los documentos pertinentes de los fragmentos (título, autor/institución, año y qué aporta cada uno) sin inventar títulos.`;

export function clasificarRiesgoBasico(query, historial = []) {
  return clasificarSemaforoDeterminista(query, historial).nivel;
}

export function evaluarEmergenciaPreRag(query, historial = []) {
  const res = clasificarSemaforoDeterminista(query, historial);
  if (res.nivel !== 'rojo') return res;
  return {
    ...res,
    emergencia: construirPayloadEmergencia(res.subtipo, res.contextoGeo),
  };
}

function sanitizarUrlFuente(rawUrl, rawDoi) {
  const url = String(rawUrl || '').trim();
  const doi = String(rawDoi || '').trim();

  if (url && /^https?:\/\//i.test(url)) {
    try {
      const host = new URL(url).hostname.toLowerCase();
      const bloqueado = DOMINIOS_BLOQUEADOS.some((d) => host === d || host.endsWith(`.${d}`));
      if (!bloqueado) return url;
    } catch {
      // fallback a DOI o vacío
    }
  }

  if (doi && /^10\.\d{4,9}\//.test(doi)) {
    return `https://doi.org/${doi}`;
  }
  return '';
}

function sanitizarHistorial(historial) {
  if (!Array.isArray(historial)) return [];
  return historial
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
    .map((m) => ({
      role: m.role,
      content: m.content.trim().slice(0, 1200),
    }))
    .filter((m) => m.content.length > 0)
    .slice(-12);
}

function sanitizarPerfil(perfil) {
  if (!perfil || typeof perfil !== 'object') return null;
  const tramoEdad = String(perfil.tramo_edad || '').trim().slice(0, 30);
  const tipoAcogimiento = String(perfil.tipo_acogimiento || '').trim().slice(0, 20);
  const etapa = String(perfil.etapa || '').trim().slice(0, 60);
  const estiloLectura = String(perfil.estilo_lectura || '').trim().slice(0, 20);
  if (!tramoEdad && !tipoAcogimiento && !etapa) return null;
  return { tramoEdad, tipoAcogimiento, etapa, estiloLectura };
}

function esRespuestaSinEvidencia(texto) {
  const t = String(texto || '').toLowerCase();
  return (
    t.includes('no encontré información validada') ||
    t.includes('no cuento con una guía específica') ||
    t.includes('no aparece ese concepto')
  );
}

function esConsultaMuyBreve(query) {
  const palabras = String(query || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  return palabras.length > 0 && palabras.length <= 4 && String(query || '').trim().length <= 45;
}

function construirQueryHeuristica(query, historialLimpio, perfilLimpio) {
  let base = String(query || '').trim();
  // Solo enriquecer con tramo de edad si el usuario NO mencionó una edad explícita en su mensaje
  if (perfilLimpio?.tramoEdad && !PATRON_EDAD_EXPLICITA.test(base) && base.length < 140) {
    base = `${base} (tramo ${perfilLimpio.tramoEdad} años)`;
  }
  return base.slice(0, 500);
}

async function reescribirConsultaParaBusqueda(query, historialLimpio, perfilLimpio) {
  const groqKey = process.env.GROQ_API_KEY?.trim() || config.groqApiKey;
  if (!groqKey) return construirQueryHeuristica(query, historialLimpio, perfilLimpio);

  // Filtrar turnos previos fallidos para que no contaminen búsquedas nuevas
  const historialUtil = [];
  for (let i = 0; i < historialLimpio.length; i++) {
    const m = historialLimpio[i];
    if (m.role === 'assistant' && esRespuestaSinEvidencia(m.content)) {
      if (historialUtil.length && historialUtil[historialUtil.length - 1].role === 'user') {
        historialUtil.pop();
      }
      continue;
    }
    historialUtil.push(m);
  }
  const ultimosTurnos = historialUtil.slice(-4);

  const resumenHistorial = ultimosTurnos.length
    ? ultimosTurnos.map((m) => `${m.role === 'user' ? 'Usuario' : 'Asistente'}: ${m.content.slice(0, 180)}`).join('\n')
    : '(sin historial relevante)';

  const infoPerfil = perfilLimpio?.tramoEdad && !PATRON_EDAD_EXPLICITA.test(query)
    ? `Tramo de edad del perfil: ${perfilLimpio.tramoEdad} años.`
    : '';

  try {
    const client = new OpenAI({
      baseURL: config.groqBaseUrl,
      apiKey: groqKey,
    });

    const completion = await client.chat.completions.create({
      model: process.env.GROQ_MODEL?.trim() || config.groqModel,
      temperature: 0,
      max_tokens: 500,
      reasoning_effort: 'low',
      messages: [
        {
          role: 'system',
          content:
            'Eres un optimizador de consultas para búsqueda semántica en guías de Familias de Acogida Especializada (FAE) en Chile.\n' +
            'Tu única tarea es devolver UNA sola línea de texto con la consulta optimizada en español (sin comillas, sin explicaciones, máx. 25 palabras).\n' +
            'Reglas:\n' +
            '1. Si el mensaje actual cambia de tema respecto al historial, IGNORA por completo el historial.\n' +
            '2. Si el mensaje actual es una sola palabra o muy corto (ej. "Pataleta", "sueño", "visitas"), expándelo a una frase clara de búsqueda en crianza/acogimiento (ej. "manejo respetuoso de pataletas y berrinches en niños y niñas en familia de acogida").\n' +
            '3. Si es una continuación directa del historial (ej. "¿y si pasa en la calle?"), incorpora el tema del historial para que se entienda sola.\n' +
            '4. Si menciona un término específico o número que podría no existir (ej. "tramo 10"), consérvalo literalmente sin inventar equivalencias.',
        },
        {
          role: 'user',
          content: `Historial reciente:\n${resumenHistorial}\n${infoPerfil}\nMensaje actual: ${query}`,
        },
      ],
    });

    const reescrita = completion.choices?.[0]?.message?.content
      ?.trim()
      ?.replace(/^["'«]+|["'»]+$/g, '')
      ?.split('\n')[0]
      ?.trim();

    if (reescrita && reescrita.length >= 4) {
      return reescrita.slice(0, 400);
    }
  } catch {
    // Fallback silencioso a heurística local si Groq falla o excede tiempo
  }

  return construirQueryHeuristica(query, historialLimpio, perfilLimpio);
}

async function resolvePineconeHost() {
  if (cachedIndexHost) return cachedIndexHost;
  const apiKey = process.env.PINECONE_API_KEY?.trim() || config.pineconeApiKey;
  if (!apiKey) throw new Error('PINECONE_API_KEY no está configurada.');

  const resp = await fetch(`https://api.pinecone.io/indexes/${encodeURIComponent(config.pineconeIndexName)}`, {
    headers: {
      'Api-Key': apiKey,
      'X-Pinecone-API-Version': PINECONE_API_VERSION,
    },
  });
  if (!resp.ok) {
    throw new Error(`No se pudo resolver el índice Pinecone (HTTP ${resp.status}).`);
  }
  const info = await resp.json();
  if (!info.host) throw new Error('Respuesta de Pinecone sin host del índice.');
  cachedIndexHost = info.host;
  return cachedIndexHost;
}

async function ejecutarBusquedaPinecone({ host, apiKey, queryText, categoria, topK }) {
  const body = {
    top_k: Math.max(topK * 2, 12),
    score_by: [
      {
        type: 'embed',
        fields: ['chunk_text'],
        query: queryText,
      },
    ],
    include_fields: CAMPOS_INCLUIR,
  };
  if (categoria) {
    body.filter = { categoria_id: { $eq: categoria } };
  }

  const url = `https://${host}/namespaces/${encodeURIComponent(config.pineconeNamespace)}/documents/search`;
  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      'Api-Key': apiKey,
      'Content-Type': 'application/json',
      'X-Pinecone-API-Version': PINECONE_API_VERSION,
    },
    body: JSON.stringify(body),
  });

  if (!resp.ok) {
    throw new Error(`Error en búsqueda Pinecone (HTTP ${resp.status}).`);
  }

  const data = await resp.json();
  const matches = data.matches || data.result?.hits || [];

  const conteoPorFuente = new Map();
  const filtrados = [];

  for (const m of matches) {
    const score = Number(m._score ?? m.score ?? 0);
    if (score < UMBRAL_FRAGMENTO_MINIMO) continue;

    const fields = m.fields || m;
    const str = (k, def = '') => (fields[k] != null ? String(fields[k]) : def);
    const idFuente = str('id_fuente') || str('fuente');
    const usados = conteoPorFuente.get(idFuente) || 0;
    if (usados >= 2) continue; // Máximo 2 fragmentos del mismo documento
    conteoPorFuente.set(idFuente, usados + 1);

    const urlLimpia = sanitizarUrlFuente(str('url_fuente'), str('doi'));
    filtrados.push({
      chunk_id: String(m._id || m.id || ''),
      categoria_id: str('categoria_id'),
      seccion: str('seccion'),
      fuente: str('fuente'),
      page_content: str('chunk_text'),
      similitud_coseno: score,
      metadata_json: {
        id_fuente: idFuente,
        titulo: str('titulo'),
        autores: str('autores'),
        anio: str('anio'),
        url_fuente: urlLimpia,
        nivel_contenido: str('nivel_contenido'),
        tipo_documento: str('tipo_documento'),
        idioma: str('idioma', 'es'),
        pagina_o_articulo: str('pagina_o_articulo'),
        resumen_es_generado: str('resumen_es_generado'),
      },
    });

    if (filtrados.length >= topK) break;
  }

  return filtrados;
}

export async function buscarSemanticaPinecone({ query, categoria = null, limite = 5, historial = [], perfil = null }) {
  // Invariante semáforo ROJO: jamás toca el corpus
  if (clasificarRiesgoBasico(query, historial) === 'rojo') {
    return [];
  }

  const apiKey = process.env.PINECONE_API_KEY?.trim() || config.pineconeApiKey;
  if (!apiKey) throw new Error('PINECONE_API_KEY no está configurada.');

  const host = await resolvePineconeHost();
  const pideProfundizar = PATRON_PROFUNDIZAR.test(query || '');
  const baseTopK = Math.max(1, Math.min(Number(limite) || 5, 10));
  const topK = pideProfundizar ? Math.max(baseTopK, 7) : baseTopK;
  const historialLimpio = sanitizarHistorial(historial);
  const perfilLimpio = sanitizarPerfil(perfil);
  const queryBusqueda = await reescribirConsultaParaBusqueda(query, historialLimpio, perfilLimpio);

  let resultados = await ejecutarBusquedaPinecone({
    host,
    apiKey,
    queryText: queryBusqueda,
    categoria,
    topK,
  });

  const mejorScore = resultados.length ? Math.max(...resultados.map((r) => r.similitud_coseno || 0)) : 0;

  // Respaldo: si la consulta reescrita no alcanzó el umbral y difiere de la original, probar la original limpia
  const queryOriginalLimpia = String(query || '').trim();
  if (mejorScore < UMBRAL_SIMILITUD_MINIMO && queryBusqueda.toLowerCase() !== queryOriginalLimpia.toLowerCase()) {
    const respaldo = await ejecutarBusquedaPinecone({
      host,
      apiKey,
      queryText: queryOriginalLimpia,
      categoria,
      topK,
    });
    const mejorRespaldo = respaldo.length ? Math.max(...respaldo.map((r) => r.similitud_coseno || 0)) : 0;
    if (mejorRespaldo > mejorScore) {
      resultados = respaldo;
    }
  }

  // Integración dinámica y cacheada de Europe PMC si el usuario menciona explícitamente un ID PMCxxxxxxx
  // aún no recuperado desde Pinecone (generalizable a cualquier artículo científico de Europe PMC).
  const pmcIdsMencionados = extraerPmcIdsDeTexto(queryOriginalLimpia);
  if (pmcIdsMencionados.length > 0) {
    const yaPresente = new Set(resultados.map((r) => r.metadata_json?.id_fuente || ''));
    for (const pmcId of pmcIdsMencionados.slice(0, 2)) {
      if (yaPresente.has(`EUROPEPMC-${pmcId}`)) continue;
      const pmcRes = await obtenerArticuloEuropePmc(pmcId, { timeoutMs: 6500 });
      if (pmcRes.ok && pmcRes.articulo) {
        const chunks = trocearArticuloEuropePmc(pmcRes.articulo, { maxCharsPorChunk: 1400, overlapChars: 120 });
        const seleccionados = chunks.slice(0, 2).map((c) => ({
          chunk_id: c._id,
          categoria_id: c.categoria_id,
          seccion: c.seccion,
          fuente: c.fuente,
          page_content: c.chunk_text,
          similitud_coseno: 0.78,
          metadata_json: {
            id_fuente: c.id_fuente,
            titulo: c.titulo,
            autores: c.autores,
            anio: c.anio,
            url_fuente: c.url_fuente,
            nivel_contenido: c.nivel_contenido,
            tipo_documento: c.tipo_documento,
            idioma: 'en',
            pagina_o_articulo: c.pagina_o_articulo,
            resumen_es_generado: '',
          },
        }));
        resultados = [...seleccionados, ...resultados].slice(0, Math.max(topK, 5));
      }
    }
  }

  return resultados;
}

async function generarAclaracionSinEvidencia(client, query, historialLimpio, perfilLimpio) {
  const fallbackSeguro =
    'No encontré información validada suficiente en las guías y documentos oficiales del programa FAE para responder con seguridad a esta consulta.\n\n' +
    'Puedes **reformular tu pregunta** con un poco más de contexto o **consultar directamente a tu dupla psicosocial**.';

  try {
    const infoPerfil = perfilLimpio?.tramoEdad
      ? `Perfil opcional del usuario: tramo de edad ${perfilLimpio.tramoEdad} años.`
      : '';

    const completion = await client.chat.completions.create({
      model: process.env.GROQ_MODEL?.trim() || config.groqModel,
      temperature: 0.2,
      max_tokens: 700,
      reasoning_effort: 'low',
      messages: [
        {
          role: 'system',
          content:
            'Eres el Asistente de Orientación para Familias de Acogida en Chile (programa FAE, Universidad San Sebastián).\n' +
            'NO se encontraron documentos oficiales suficientes para responder con certeza la consulta actual.\n' +
            'Tu objetivo es responder con calidez y honestidad SIN INVENTAR NINGÚN DATO NI DEFINICIÓN.\n' +
            'Reglas estrictas:\n' +
            '1. Reconoce brevemente y con cercanía que en las guías oficiales del programa FAE no aparece información específica sobre lo consultado (por ejemplo, si pregunta por un término o número como "tramo 10", aclara que en las guías FAE los tramos habituales son de edad —0 a 2, 3 a 5, 6 a 11 y 12 a 17 años— o etapas del acogimiento).\n' +
            '2. Haz 2 o 3 preguntas concretas en viñetas cortas para ayudar a la persona a precisar qué necesita (p. ej., si se refiere a una etapa del acogimiento, un trámite externo, o una situación cotidiana con el niño/a).\n' +
            '3. Sugiere consultar a su **dupla psicosocial** si corresponde a un dato específico de su caso.\n' +
            '4. Máximo 110 palabras. Tono humano, chileno y acogedor.',
        },
        ...historialLimpio.slice(-4),
        {
          role: 'user',
          content: `${infoPerfil ? infoPerfil + '\n' : ''}Consulta del usuario sin evidencia suficiente: ${query}`,
        },
      ],
    });

    return completion.choices?.[0]?.message?.content?.trim() || fallbackSeguro;
  } catch {
    return fallbackSeguro;
  }
}

export async function generarRespuestaGroq(query, resultados, historial = [], perfil = null, nivelExterno = null) {
  const evalRiesgo = clasificarSemaforoDeterminista(query, historial);
  const nivel = nivelExterno || evalRiesgo.nivel;

  // Invariante ROJO: jamás toca el corpus ni el generador; responde desde configuración fija (HU-57, RNF-02)
  if (nivel === 'rojo') {
    return construirPayloadEmergencia(evalRiesgo.subtipo, evalRiesgo.contextoGeo).respuesta;
  }

  const groqKey = process.env.GROQ_API_KEY?.trim() || config.groqApiKey;
  if (!groqKey) return null;

  const client = new OpenAI({
    baseURL: config.groqBaseUrl,
    apiKey: groqKey,
  });

  const historialLimpio = sanitizarHistorial(historial);
  const perfilLimpio = sanitizarPerfil(perfil);
  const mejorScore = resultados.length ? Math.max(...resultados.map((r) => r.similitud_coseno || 0)) : 0;

  if (!resultados.length || mejorScore < UMBRAL_SIMILITUD_MINIMO) {
    if (nivel === 'amarillo_salud') {
      return (
        'Entiendo tu preocupación. En mi biblioteca documental no cuento con una guía clínica específica sobre este tema de salud o alimentación, y como asistente no puedo evaluar síntomas ni entregar indicaciones médicas.\n\n' +
        'Lo más seguro es **consultar directamente en tu CESFAM o con el pediatra**, y además **avisar a tu dupla psicosocial** para que puedan acompañarte y coordinar apoyo si hace falta.'
      );
    }
    return generarAclaracionSinEvidencia(client, query, historialLimpio, perfilLimpio);
  }

  const contextoUnido = resultados
    .map((r, idx) => {
      const m = r.metadata_json || {};
      const extraEs = m.resumen_es_generado
        ? `\nResumen en español: ${m.resumen_es_generado}`
        : '';
      const metaAutor = [m.autores, m.anio, m.tipo_documento].filter(Boolean).join(' · ');
      const avisoIdioma =
        String(m.idioma || '').toLowerCase() === 'en'
          ? `\n[DOCUMENTO ORIGINAL EN INGLÉS — traducir y explicar en español sencillo, citar fuente y enlace: ${m.url_fuente || ''}]`
          : '';
      return (
        `Documento de referencia ${idx + 1} (${r.categoria_id}):\n` +
        `Título: ${m.titulo || r.fuente} (${m.pagina_o_articulo || 's/p'})${metaAutor ? ` — ${metaAutor}` : ''}${avisoIdioma}\n` +
        `Contenido:\n${r.page_content}${extraEs}`
      );
    })
    .join('\n\n---\n\n');

  const usuarioMencionaEdad = PATRON_EDAD_EXPLICITA.test(query);
  const pideProfundizar = PATRON_PROFUNDIZAR.test(query || '');
  const consultaBreve = esConsultaMuyBreve(query);

  const notasExtra = [];
  if (nivel === 'amarillo_salud') {
    notasExtra.push(
      '[ALERTA AMARILLA — SALUD]: Esta consulta involucra salud o alimentación física. No inventes criterios médicos ni estires guías de juego o apego para responder sobre nutrición. Sé breve (máx. 150 palabras), valida la preocupación, aclara si no hay guía específica de alimentación en los fragmentos y recomienda consultar en el CESFAM/pediatra y avisar a la dupla psicosocial.'
    );
  }
  if (nivel === 'amarillo_escolar') {
    notasExtra.push(
      '[ALERTA AMARILLA — CONVIVENCIA ESCOLAR / BULLYING EN CHILE]: Esta situación involucra golpes, acoso o conflictos entre estudiantes en el colegio/escuela (NO es una emergencia policial inmediata salvo que existan lesiones graves o que el agresor sea un adulto). Entrega pasos prácticos, claros y concretos para Chile basados en los fragmentos: (1) escuchar y contener al niño/a sin culparlo, (2) informar por escrito al establecimiento para activar el Protocolo de Convivencia Escolar (Ley 20.536) con el Encargado de Convivencia, (3) avisar a la dupla psicosocial FAE para acompañar y coordinar medidas de protección en el colegio, y (4) si el colegio no activa el protocolo o no responde, señalar que se puede denunciar ante la Superintendencia de Educación (https://denuncias.supereduc.cl o teléfono 600 3600 390). Aclara al final que si llegara a haber lesiones físicas o si el agresor fuera un adulto, ahí sí corresponde constatar lesiones en CESFAM/urgencias y llamar al 133.'
    );
  }
  if (consultaBreve && nivel !== 'amarillo_salud' && !pideProfundizar) {
    notasExtra.push(
      '[CONSULTA MUY BREVE / UNA PALABRA]: El usuario escribió solo una palabra o frase muy corta (ej. "Pataleta"). Entrega una orientación inmediata, cálida y bien estructurada (apertura breve + 3 pasos numerados concretos con acción en negrita + un consejo breve en cita `>`), y cierra preguntándole directamente qué aspecto quiere trabajar ahora con 2 o 3 opciones claras (por ejemplo: qué hacer justo en el momento, cómo prevenirlas, cómo acompañar después, o ver las guías completas).'
    );
  }
  if (pideProfundizar && nivel !== 'amarillo_salud') {
    notasExtra.push(
      '[MODO PROFUNDIZACIÓN / MANUALES]: El usuario pidió explícitamente manuales, guías o información más detallada. NO uses tablas Markdown ni etiquetas `<br>`. Presenta cada documento pertinente como un bloque limpio con subtítulo `### Título del documento` (autor/institución y año) seguido de 2 o 3 viñetas cortas con lo práctico que aporta. Prioriza documentos de Chile y recuerda que los enlaces verificables están en «Ver fuentes verificables» al pie. Máximo 380 palabras sin inventar títulos ni contenido.'
    );
  }
  if (perfilLimpio && !usuarioMencionaEdad) {
    notasExtra.push(
      `[CONTEXTO SILENCIOSO DEL PERFIL]: Tramo habitual ${perfilLimpio.tramoEdad || 'no definido'} años, familia ${perfilLimpio.tipoAcogimiento || 'de acogida'}. Úsalo solo para ajustar ejemplos sin recitarlo.` +
        (perfilLimpio.estiloLectura === 'muy_simple'
          ? ' Redacta en frases muy cortas y cotidianas.'
          : '')
    );
  } else if (perfilLimpio?.estiloLectura === 'muy_simple') {
    notasExtra.push('[ESTILO DE LECTURA]: Usa frases cortas, simples y sin tecnicismos.');
  }
  if (historialLimpio.length > 0 && query.length < 90 && !pideProfundizar && !consultaBreve) {
    notasExtra.push(
      '[TURNO DE SEGUIMIENTO]: El usuario está continuando la conversación con un mensaje corto. Responde de forma cálida y breve (3 a 6 líneas), sin repetir una guía completa, a menos que pida nuevos pasos.'
    );
  }

  const systemFinal = notasExtra.length
    ? `${SYSTEM_PROMPT}\n\n${notasExtra.join('\n')}`
    : SYSTEM_PROMPT;

  const messages = [
    { role: 'system', content: systemFinal },
    ...historialLimpio,
    {
      role: 'user',
      content: `Mensaje actual del usuario: ${query}\n\nFragmentos recuperados:\n\n${contextoUnido}`,
    },
  ];

  const completion = await client.chat.completions.create({
    model: process.env.GROQ_MODEL?.trim() || config.groqModel,
    messages,
    temperature: 0.25,
    max_tokens: pideProfundizar ? 1800 : 1200,
    reasoning_effort: 'low',
  });

  const raw = completion.choices?.[0]?.message?.content?.trim() || null;
  if (!raw) return null;
  return raw
    .replace(/\s*[\[(]\s*(?:Fuentes?|Documento(?:\s+de\s+referencia)?)\s*#?\s*\d+(?:\s*[,y\-–]\s*#?\d+)*\s*[\])]/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/[ \t]+([.,;:!?])/g, '$1')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
