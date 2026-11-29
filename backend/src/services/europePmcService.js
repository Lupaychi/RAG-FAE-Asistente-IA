/**
 * Servicio reutilizable de integración con Europe PMC REST API (fullTextXML).
 *
 * - Generalizable a cualquier identificador PMC válido (ej. PMC11155225).
 * - Extrae únicamente secciones relevantes: título, resumen (abstract), métodos,
 *   resultados (sin tablas extensas) y conclusiones/discusión.
 * - Descarta referencias bibliográficas (<ref-list>, <back>), notas al pie (<fn-group>),
 *   biografías (<bio>), tablas masivas (<table-wrap>), figuras y etiquetas XML.
 * - Implementa timeout controlado (AbortController), manejo seguro de errores
 *   y caché en memoria con TTL para evitar consultas repetidas en cada mensaje.
 */

const EUROPE_PMC_REST_BASE = 'https://www.ebi.ac.uk/europepmc/webservices/rest';
const DEFAULT_TIMEOUT_MS = Number(process.env.EUROPE_PMC_TIMEOUT_MS || 8000);
const DEFAULT_CACHE_TTL_MS = Number(process.env.EUROPE_PMC_CACHE_TTL_MS || 24 * 60 * 60 * 1000);

// Caché en memoria con TTL: pmcid -> { data, expiresAt }
const articleCache = new Map();

export function normalizarPmcId(input) {
  const raw = String(input || '').trim().toUpperCase();
  const m = raw.match(/PMC\d{4,12}/);
  return m ? m[0] : null;
}

export function extraerPmcIdsDeTexto(texto) {
  const matches = String(texto || '').toUpperCase().match(/\bPMC\d{4,12}\b/g) || [];
  return [...new Set(matches)];
}

export function construirUrlXmlEuropePmc(pmcId) {
  const id = normalizarPmcId(pmcId);
  if (!id) throw new Error('Identificador PMC inválido.');
  return `${EUROPE_PMC_REST_BASE}/${encodeURIComponent(id)}/fullTextXML`;
}

export function construirUrlLecturaEuropePmc(pmcId) {
  const id = normalizarPmcId(pmcId);
  if (!id) throw new Error('Identificador PMC inválido.');
  return `https://europepmc.org/article/PMC/${encodeURIComponent(id)}`;
}

function decodificarEntidadesXml(str) {
  return String(str || '')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;|&#39;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : ' ';
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : ' ';
    });
}

function limpiarTextoXml(fragmentoXml) {
  const sinRuido = String(fragmentoXml || '')
    // Descartar bloques no narrativos o metadatos ruidosos
    .replace(/<(table-wrap|table|fig|graphic|media|xref|sup|ref-list|back|fn-group|bio|supplementary-material|ack|notes|glossary|disp-formula|inline-formula)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<(table-wrap|fig|graphic|media|xref)\b[^>]*\/>/gi, ' ')
    // Quitar etiquetas XML restantes conservando separación natural entre párrafos
    .replace(/<\/(p|title|sec|li)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');

  return decodificarEntidadesXml(sinRuido)
    .replace(/\(\s*[,;\s]*\)/g, '')
    .replace(/\[\s*[,;\s-]*\]/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function clasificarSeccionRelevante(tituloRaw, secTypeRaw = '') {
  const t = `${tituloRaw} ${secTypeRaw}`.toLowerCase().trim();
  if (!t) return null;
  if (/(method|methodology|material|search strategy|study design|inclusion|data extraction)/i.test(t)) {
    return 'metodos';
  }
  if (/(result|finding|outcome)/i.test(t)) {
    return 'resultados';
  }
  if (/(conclusion|discussion|implication|summary|recommendation|practice)/i.test(t)) {
    return 'conclusiones';
  }
  if (/(reference|bibliograph|biograph|footnote|supplemental|associated data|acknowledg|conflict|funding|limitation)/i.test(t)) {
    return null;
  }
  return null;
}

/**
 * Extrae las secciones top-level <sec> dentro de <body> sin depender de librerías pesadas,
 * manejando correctamente etiquetas <sec> anidadas por profundidad.
 */
function extraerSeccionesTopLevelBody(bodyXml) {
  const secciones = [];
  const tokenRegex = /<sec\b([^>]*)>|<\/sec>/gi;
  let depth = 0;
  let startAttrs = '';
  let contentStart = -1;
  let match;

  while ((match = tokenRegex.exec(bodyXml)) !== null) {
    const isClose = match[0].startsWith('</');
    if (!isClose) {
      if (depth === 0) {
        startAttrs = match[1] || '';
        contentStart = tokenRegex.lastIndex;
      }
      depth += 1;
    } else if (depth > 0) {
      depth -= 1;
      if (depth === 0 && contentStart >= 0) {
        const inner = bodyXml.slice(contentStart, match.index);
        const titleMatch = inner.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
        const rawTitle = titleMatch ? limpiarTextoXml(titleMatch[1]) : '';
        const secTypeMatch = startAttrs.match(/sec-type\s*=\s*["']([^"']+)["']/i);
        const secType = secTypeMatch ? secTypeMatch[1] : '';
        const bodySinTitulo = titleMatch
          ? inner.slice(0, titleMatch.index) + inner.slice(titleMatch.index + titleMatch[0].length)
          : inner;
        secciones.push({
          titulo: rawTitle,
          secType,
          texto: limpiarTextoXml(bodySinTitulo),
        });
        contentStart = -1;
      }
    }
  }
  return secciones;
}

/**
 * Parsea un documento fullTextXML de Europe PMC y extrae solo las secciones útiles.
 */
export function parsearXmlEuropePmc(xmlString, pmcIdInput = '') {
  const xml = String(xmlString || '');
  if (!xml || !/<article\b/i.test(xml)) {
    throw new Error('El contenido recibido desde Europe PMC no corresponde a un artículo XML válido.');
  }

  const pmcMatch = xml.match(/<article-id\b[^>]*pub-id-type\s*=\s*["']pmcid["'][^>]*>([^<]+)<\/article-id>/i);
  const pmcId = normalizarPmcId(pmcIdInput || pmcMatch?.[1] || '') || 'PMC_DESCONOCIDO';

  const titleMatch = xml.match(/<title-group\b[^>]*>[\s\S]*?<article-title\b[^>]*>([\s\S]*?)<\/article-title>/i);
  const journalMatch = xml.match(/<journal-title\b[^>]*>([\s\S]*?)<\/journal-title>/i);
  const yearMatch = xml.match(/<pub-date\b[^>]*>[\s\S]*?<year\b[^>]*>(\d{4})<\/year>/i);
  const abstractMatch = xml.match(/<abstract\b[^>]*>([\s\S]*?)<\/abstract>/i);

  // Extraer autores principales (máx. 4 para cita limpia)
  const autores = [];
  const contribMatches = xml.matchAll(/<contrib\b[^>]*contrib-type\s*=\s*["']author["'][^>]*>([\s\S]*?)<\/contrib>/gi);
  for (const cm of contribMatches) {
    const surname = cm[1].match(/<surname\b[^>]*>([\s\S]*?)<\/surname>/i)?.[1];
    const given = cm[1].match(/<given-names\b[^>]*>([\s\S]*?)<\/given-names>/i)?.[1];
    if (surname) {
      autores.push(limpiarTextoXml(given ? `${surname}, ${given}` : surname));
    }
    if (autores.length >= 4) break;
  }

  // Quitar <back> completamente para asegurar 0 referencias, biografías ni notas al pie
  const sinBack = xml.replace(/<back\b[^>]*>[\s\S]*?<\/back>/gi, '');
  const bodyMatch = sinBack.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);
  const bodyXml = bodyMatch ? bodyMatch[1] : '';

  const titulo = limpiarTextoXml(titleMatch?.[1] || '').replace(/\s+/g, ' ');
  const revista = limpiarTextoXml(journalMatch?.[1] || '').replace(/\s+/g, ' ');
  const anio = yearMatch?.[1] || '';
  const resumen = limpiarTextoXml(abstractMatch?.[1] || '').replace(/^Abstract\s*/i, '').trim();

  const buckets = {
    metodos: [],
    resultados: [],
    conclusiones: [],
  };

  for (const sec of extraerSeccionesTopLevelBody(bodyXml)) {
    const clave = clasificarSeccionRelevante(sec.titulo, sec.secType);
    if (clave && sec.texto && sec.texto.length >= 40) {
      buckets[clave].push(sec.titulo ? `${sec.titulo}: ${sec.texto}` : sec.texto);
    }
  }

  return {
    pmcId,
    titulo: titulo || `Artículo científico ${pmcId}`,
    revista,
    anio,
    autores: autores.length ? (autores.length >= 4 ? `${autores.slice(0, 3).join('; ')} et al.` : autores.join('; ')) : 'Europe PMC',
    idioma: 'en',
    urlXml: pmcId !== 'PMC_DESCONOCIDO' ? construirUrlXmlEuropePmc(pmcId) : '',
    urlLectura: pmcId !== 'PMC_DESCONOCIDO' ? construirUrlLecturaEuropePmc(pmcId) : '',
    secciones: {
      resumen,
      metodos: buckets.metodos.join('\n\n'),
      resultados: buckets.resultados.join('\n\n'),
      conclusiones: buckets.conclusiones.join('\n\n'),
    },
  };
}

/**
 * Divide un artículo ya limpio en fragmentos (chunks) óptimos para Pinecone / RAG.
 */
export function trocearArticuloEuropePmc(articulo, { maxCharsPorChunk = 1500, overlapChars = 160 } = {}) {
  const chunks = [];
  const defs = [
    { key: 'resumen', label: 'Resumen (Abstract)' },
    { key: 'metodos', label: 'Métodos (Methods)' },
    { key: 'resultados', label: 'Resultados (Results)' },
    { key: 'conclusiones', label: 'Discusión y Conclusiones (Conclusions)' },
  ];

  let idxGlobal = 1;
  for (const def of defs) {
    const texto = String(articulo?.secciones?.[def.key] || '').trim();
    if (!texto) continue;

    // Partir por párrafos manteniendo bloques legibles
    const parrafos = texto.split(/\n+/).map((p) => p.trim()).filter(Boolean);
    let actual = '';

    const pushChunk = (contenido) => {
      const limpio = contenido.trim();
      if (limpio.length < 60) return;
      chunks.push({
        _id: `EUROPEPMC-${articulo.pmcId}-${def.key.toUpperCase()}-${String(idxGlobal).padStart(2, '0')}`,
        id_fuente: `EUROPEPMC-${articulo.pmcId}`,
        categoria_id: 'CAT-02',
        seccion: `${def.label} — ${articulo.pmcId}`,
        fuente: `${articulo.titulo} (${articulo.pmcId}, inglés)`,
        titulo: `${articulo.titulo} [Original en inglés — ${articulo.pmcId}]`,
        autores: `${articulo.autores}${articulo.revista ? ` · ${articulo.revista}` : ''}`,
        anio: articulo.anio || '',
        url_fuente: articulo.urlLectura,
        nivel_contenido: 'articulo_cientifico_en',
        tipo_documento: 'Artículo científico Europe PMC (original en inglés)',
        idioma: 'en',
        pagina_o_articulo: `${articulo.pmcId} · ${def.label}`,
        chunk_text: `Title: ${articulo.titulo}\nSection (${def.label}):\n${limpio}`,
      });
      idxGlobal += 1;
    };

    for (const p of parrafos) {
      if (actual.length + p.length + 1 <= maxCharsPorChunk) {
        actual = actual ? `${actual}\n${p}` : p;
      } else {
        if (actual) {
          pushChunk(actual);
          const cola = actual.slice(-overlapChars);
          actual = p.length > maxCharsPorChunk ? p.slice(0, maxCharsPorChunk) : `${cola}\n${p}`;
        } else {
          // Párrafo muy largo: dividir por oraciones
          let pos = 0;
          while (pos < p.length) {
            pushChunk(p.slice(pos, pos + maxCharsPorChunk));
            pos += Math.max(200, maxCharsPorChunk - overlapChars);
          }
          actual = '';
        }
      }
    }
    if (actual) pushChunk(actual);
  }

  return chunks;
}

/**
 * Obtiene y parsea cualquier artículo de Europe PMC con caché TTL y timeout seguro.
 */
export async function obtenerArticuloEuropePmc(
  pmcIdInput,
  { timeoutMs = DEFAULT_TIMEOUT_MS, ttlMs = DEFAULT_CACHE_TTL_MS, fetchImpl = fetch, forceRefresh = false } = {}
) {
  const pmcId = normalizarPmcId(pmcIdInput);
  if (!pmcId) {
    return { ok: false, error: 'Identificador PMC inválido (ejemplo esperado: PMC11155225).' };
  }

  const ahora = Date.now();
  const cached = articleCache.get(pmcId);
  if (!forceRefresh && cached && cached.expiresAt > ahora) {
    return { ok: true, fromCache: true, articulo: cached.data };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const url = construirUrlXmlEuropePmc(pmcId);
    const resp = await fetchImpl(url, {
      method: 'GET',
      headers: {
        Accept: 'application/xml, text/xml',
        'User-Agent': 'AsistenteFAE-USS/2.0',
      },
      signal: controller.signal,
    });

    if (!resp.ok) {
      return { ok: false, status: resp.status, error: `Europe PMC respondió HTTP ${resp.status} para ${pmcId}.` };
    }

    const xml = await resp.text();
    const articulo = parsearXmlEuropePmc(xml, pmcId);
    articleCache.set(pmcId, { data: articulo, expiresAt: ahora + ttlMs });
    return { ok: true, fromCache: false, articulo };
  } catch (err) {
    const isTimeout = err?.name === 'AbortError';
    return {
      ok: false,
      timeout: isTimeout,
      error: isTimeout
        ? `Tiempo de espera agotado al consultar Europe PMC (${pmcId}).`
        : `No fue posible consultar Europe PMC (${pmcId}).`,
    };
  } finally {
    clearTimeout(timer);
  }
}

export function limpiarCacheEuropePmcParaPrueba() {
  articleCache.clear();
}
