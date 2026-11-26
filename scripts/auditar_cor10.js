import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

dotenv.config({ path: path.join(ROOT_DIR, '.env') });

// Números de emergencia y líneas telefónicas que NO deben vivir dentro del corpus vectorizado (COR-10)
const PATRONES_COR10 = [
  { id: 'samu-131', label: 'SAMU 131', regex: /\b(?:samu|ambulancia)[^.\n]{0,25}\b131\b|\b131\b[^.\n]{0,25}(?:samu|emergencia)/i },
  { id: 'bomberos-132', label: 'Bomberos 132', regex: /\bbomberos[^.\n]{0,25}\b132\b|\b132\b[^.\n]{0,25}bomberos/i },
  { id: 'carabineros-133', label: 'Carabineros 133', regex: /\bcarabineros[^.\n]{0,25}\b133\b|\b133\b[^.\n]{0,25}(?:carabineros|emergencia)/i },
  { id: 'pdi-134', label: 'PDI 134', regex: /\bpdi[^.\n]{0,25}\b134\b|\b134\b[^.\n]{0,25}pdi/i },
  { id: 'fono-ninos-147', label: 'Fono Niños 147', regex: /\bfono\s*ni[ñn]os?[^.\n]{0,25}\b147\b|\b147\b[^.\n]{0,25}(?:ni[ñn]os?|carabineros|denuncia)/i },
  { id: 'fono-familia-149', label: 'Fono Familia 149', regex: /\bfono\s*familia[^.\n]{0,25}\b149\b|\b149\b[^.\n]{0,25}(?:familia|violencia)/i },
  { id: 'suicidio-4141', label: 'Prevención Suicidio *4141', regex: /\*4141\b/i },
  { id: 'salud-responde', label: 'Salud Responde 600 360 7777', regex: /600\s*360\s*7777|salud\s*responde/i },
  { id: 'violencia-1455', label: 'Fono 1455', regex: /\bfono[^.\n]{0,25}\b1455\b|\b1455\b[^.\n]{0,25}violencia/i },
  { id: 'fonoinfancia-800', label: 'Fonoinfancia 800 200 818', regex: /800\s*200\s*818|fonoinfancia/i },
  { id: 'callcenter-6141', label: 'Call center *6141', regex: /\*6141\b/i },
];

function auditarSqlLocal() {
  const sqlPath = path.join(ROOT_DIR, 'database', 'insert_vectores_rag_fae.sql');
  if (!fs.existsSync(sqlPath)) {
    return { disponible: false, hallazgos: [] };
  }
  const contenido = fs.readFileSync(sqlPath, 'utf8');
  const bloques = contenido.split(/INSERT INTO vectores_rag_fae/i).slice(1);
  const hallazgos = [];

  for (const bloque of bloques) {
    const idMatch = bloque.match(/VALUES\s*\(\s*'([^']+)'/i);
    const chunkId = idMatch ? idMatch[1] : 'desconocido';
    for (const p of PATRONES_COR10) {
      if (p.regex.test(bloque)) {
        hallazgos.push({ origen: 'sql', chunk_id: chunkId, patron: p.id, etiqueta: p.label });
      }
    }
  }
  return { disponible: true, total_chunks_revisados: bloques.length, hallazgos };
}

async function auditarPinecone() {
  const apiKey = (process.env.PINECONE_API_KEY || '').trim();
  const indexName = (process.env.PINECONE_INDEX_NAME || 'text-embedding-3-small').trim();
  const namespace = (process.env.PINECONE_NAMESPACE || 'fae-chile').trim();
  if (!apiKey) return { disponible: false, hallazgos: [] };

  const hostResp = await fetch(`https://api.pinecone.io/indexes/${encodeURIComponent(indexName)}`, {
    headers: { 'Api-Key': apiKey, 'X-Pinecone-API-Version': '2026-07' },
  });
  if (!hostResp.ok) {
    return { disponible: false, error: `HTTP ${hostResp.status}`, hallazgos: [] };
  }
  const { host } = await hostResp.json();

  const sondas = [
    'teléfono emergencia 131 133 134 147 149 *4141',
    'fonoinfancia 800 200 818 salud responde 600 360 7777',
    'call center *6141 fono familia carabineros 1455',
  ];
  const vistos = new Map();

  for (const q of sondas) {
    const resp = await fetch(`https://${host}/namespaces/${encodeURIComponent(namespace)}/documents/search`, {
      method: 'POST',
      headers: {
        'Api-Key': apiKey,
        'Content-Type': 'application/json',
        'X-Pinecone-API-Version': '2026-07',
      },
      body: JSON.stringify({
        top_k: 20,
        score_by: [{ type: 'embed', fields: ['chunk_text'], query: q }],
        include_fields: ['chunk_text', 'id_fuente', 'titulo'],
      }),
    });
    if (!resp.ok) continue;
    const data = await resp.json();
    const matches = data.matches || data.result?.hits || [];
    for (const m of matches) {
      const id = String(m._id || m.id || '');
      const f = m.fields || m;
      const txt = String(f.chunk_text || '');
      for (const p of PATRONES_COR10) {
        if (p.regex.test(txt)) {
          vistos.set(`${id}::${p.id}`, {
            origen: 'pinecone',
            chunk_id: id,
            id_fuente: String(f.id_fuente || ''),
            patron: p.id,
            etiqueta: p.label,
          });
        }
      }
    }
  }

  return { disponible: true, hallazgos: [...vistos.values()] };
}

async function main() {
  const sqlRes = auditarSqlLocal();
  const pcRes = await auditarPinecone();
  const reporte = {
    fecha_auditoria: new Date().toISOString(),
    regla: 'COR-10 (canales de emergencia y denuncia fuera del corpus vectorizado)',
    sql_local: sqlRes,
    pinecone: pcRes,
    total_hallazgos: sqlRes.hallazgos.length + pcRes.hallazgos.length,
    cumple_cor10: sqlRes.hallazgos.length === 0 && pcRes.hallazgos.length === 0,
  };
  console.log(JSON.stringify(reporte, null, 2));
}

main().catch((err) => {
  console.error('[auditar_cor10] Error:', err.message);
  process.exit(1);
});
