/**
 * Script reutilizable para ingestar artículos científicos de Europe PMC (fullTextXML)
 * en el índice Pinecone del Asistente FAE Chile.
 *
 * Extrae solo título, resumen, métodos, resultados (sin tablas masivas) y conclusiones,
 * descartando referencias, biografías, notas y etiquetas XML.
 *
 * Uso:
 *   node scripts/ingestar_europe_pmc.js --pmc PMC11155225
 *   node scripts/ingestar_europe_pmc.js --pmc PMC11155225 PMC12345678
 */
import 'dotenv/config';
import OpenAI from 'openai';
import { config } from '../backend/src/config.js';
import {
  normalizarPmcId,
  obtenerArticuloEuropePmc,
  trocearArticuloEuropePmc,
} from '../backend/src/services/europePmcService.js';

const PINECONE_API_VERSION = '2026-07';

async function generarResumenBilingueEs(articulo) {
  const groqKey = process.env.GROQ_API_KEY?.trim() || config.groqApiKey;
  if (!groqKey) return '';
  try {
    const client = new OpenAI({ apiKey: groqKey, baseURL: config.groqBaseUrl });
    const completion = await client.chat.completions.create({
      model: config.groqModel,
      temperature: 0.1,
      max_tokens: 260,
      reasoning_effort: 'low',
      messages: [
        {
          role: 'system',
          content:
            'Resume en 3 líneas claras en español de Chile (sin viñetas ni Markdown) de qué trata este artículo científico en inglés, incluyendo sinónimos cotidianos en español para búsqueda semántica (ej. familias de acogida, agotamiento, burnout, fatiga por compasión, estrés traumático secundario, autocuidado).',
        },
        {
          role: 'user',
          content: `Título: ${articulo.titulo}\nAbstract:\n${(articulo.secciones.resumen || '').slice(0, 2000)}`,
        },
      ],
    });
    return completion.choices?.[0]?.message?.content?.trim() || '';
  } catch {
    return '';
  }
}

function parseArgs(argv) {
  const ids = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--pmc') {
      while (i + 1 < argv.length && !argv[i + 1].startsWith('--')) {
        i += 1;
        const norm = normalizarPmcId(argv[i]);
        if (norm) ids.push(norm);
      }
    } else {
      const norm = normalizarPmcId(argv[i]);
      if (norm) ids.push(norm);
    }
  }
  return ids.length ? [...new Set(ids)] : ['PMC11155225'];
}

async function resolvePineconeHost(apiKey) {
  const idxResp = await fetch(`https://api.pinecone.io/indexes/${encodeURIComponent(config.pineconeIndexName)}`, {
    headers: { 'Api-Key': apiKey, 'X-Pinecone-API-Version': PINECONE_API_VERSION },
  });
  if (!idxResp.ok) throw new Error(`Error resolviendo índice Pinecone: HTTP ${idxResp.status}`);
  const { host } = await idxResp.json();
  return host;
}

async function upsertBatch(host, apiKey, documents) {
  const url = `https://${host}/namespaces/${encodeURIComponent(config.pineconeNamespace)}/documents/upsert`;
  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      'Api-Key': apiKey,
      'Content-Type': 'application/json',
      'X-Pinecone-API-Version': PINECONE_API_VERSION,
    },
    body: JSON.stringify({ documents }),
  });
  if (!resp.ok) {
    const bodyTxt = await resp.text();
    throw new Error(`Error upsert Pinecone HTTP ${resp.status}: ${bodyTxt}`);
  }
}

async function main() {
  const pmcIds = parseArgs(process.argv.slice(2));
  const apiKey = process.env.PINECONE_API_KEY?.trim() || config.pineconeApiKey;
  if (!apiKey) throw new Error('PINECONE_API_KEY no configurada en .env');

  const host = await resolvePineconeHost(apiKey);

  for (const pmcId of pmcIds) {
    console.log(`Consultando Europe PMC XML para ${pmcId}...`);
    let res = null;
    for (let attempt = 1; attempt <= 3; attempt++) {
      res = await obtenerArticuloEuropePmc(pmcId, { timeoutMs: 45000, forceRefresh: true });
      if (res.ok) break;
      console.log(`  Intento ${attempt}/3 falló (${res.error}); reintentando...`);
    }
    if (!res?.ok) {
      throw new Error(res?.error || `Fallo al descargar ${pmcId}`);
    }
    const { articulo } = res;
    const resumenEs = await generarResumenBilingueEs(articulo);
    const chunks = trocearArticuloEuropePmc(articulo, { maxCharsPorChunk: 1450, overlapChars: 150 }).map((c) => ({
      ...c,
      resumen_es_generado: resumenEs,
      chunk_text: resumenEs ? `Resumen en español: ${resumenEs}\n\n${c.chunk_text}` : c.chunk_text,
    }));
    console.log(
      `  Título: ${articulo.titulo}\n  Secciones: resumen=${articulo.secciones.resumen.length}c, metodos=${articulo.secciones.metodos.length}c, resultados=${articulo.secciones.resultados.length}c, conclusiones=${articulo.secciones.conclusiones.length}c -> ${chunks.length} chunks`
    );

    // Upsert en lotes de 10 documentos para mantener latencia estable
    for (let i = 0; i < chunks.length; i += 10) {
      await upsertBatch(host, apiKey, chunks.slice(i, i + 10));
    }
    console.log(`✅ Indexado ${pmcId} (${chunks.length} fragmentos limpios) en Pinecone (${config.pineconeNamespace}).`);
  }
}

main().catch((err) => {
  console.error('❌ Error:', err.message);
  process.exit(1);
});
