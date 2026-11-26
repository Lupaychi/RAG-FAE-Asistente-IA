import { Router } from 'express';
import { config } from '../config.js';
import { checkOpenModeRateLimit, requireRoles } from '../services/authService.js';
import { isPostgresConfigured } from '../services/dbService.js';
import {
  actualizarRadioBusquedaKm,
  obtenerContenidosEmergenciaPublicos,
  obtenerRadioBusquedaKm,
} from '../services/emergencyService.js';
import {
  consultarNubePalabras,
  exportarNubeCsv,
  registrarConsultaAnonima,
} from '../services/keywordService.js';
import { buscarSemanticaPinecone, evaluarEmergenciaPreRag, generarRespuestaGroq } from '../services/ragService.js';
import { clasificarIntencionSemantica } from '../services/semanticRouterService.js';

const router = Router();

router.get('/health', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    ok: true,
    engine: 'Node + Express + Prisma + Pinecone + Groq RAG FAE',
    index: config.pineconeIndexName,
    namespace: config.pineconeNamespace,
    configured: {
      pinecone: Boolean((process.env.PINECONE_API_KEY || config.pineconeApiKey).trim()),
      groq: Boolean((process.env.GROQ_API_KEY || config.groqApiKey).trim()),
      postgres: isPostgresConfigured(),
    },
  });
});

// HU-57, RNF-02, COR-10: contenidos fijos de emergencia (sin LLM, sin canales 'por_validar')
router.get(['/emergencia/contenidos', '/v1/emergencia/contenidos'], (_req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=300');
  return res.json({
    ok: true,
    ...obtenerContenidosEmergenciaPublicos(),
  });
});

// HU-48, HU-55: Administrador técnico edita parámetros del sistema (radio de búsqueda km)
router.put(['/backoffice/parametros', '/v1/backoffice/parametros'], requireRoles('admin_tecnico'), (req, res) => {
  try {
    if (req.body?.radio_busqueda_km !== undefined) {
      actualizarRadioBusquedaKm(req.body.radio_busqueda_km);
    }
    return res.json({
      ok: true,
      parametros: {
        radio_busqueda_km: obtenerRadioBusquedaKm(),
      },
    });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message });
  }
});

// HU-61, PRI-07, RNF-11: Nube de palabras clave para curador y administrador técnico (umbral >= 5)
router.get(['/backoffice/nube-palabras', '/v1/backoffice/nube-palabras'], requireRoles('curador', 'admin_tecnico'), (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const data = consultarNubePalabras({
    categoria: req.query?.categoria ? String(req.query.categoria) : null,
    tramoEdad: req.query?.tramo_edad ? String(req.query.tramo_edad) : null,
    nivelSemaforo: req.query?.nivel ? String(req.query.nivel) : null,
    semanaDesde: req.query?.desde ? String(req.query.desde) : null,
    semanaHasta: req.query?.hasta ? String(req.query.hasta) : null,
  });
  return res.json({ ok: true, ...data });
});

router.get(['/backoffice/nube-palabras/exportar.csv', '/v1/backoffice/nube-palabras/exportar.csv'], requireRoles('curador', 'admin_tecnico'), (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="nube-preguntas-fae-anonima.csv"');
  const csv = exportarNubeCsv({
    categoria: req.query?.categoria ? String(req.query.categoria) : null,
    tramoEdad: req.query?.tramo_edad ? String(req.query.tramo_edad) : null,
    nivelSemaforo: req.query?.nivel ? String(req.query.nivel) : null,
  });
  return res.send(csv);
});

router.post('/query', async (req, res) => {
  try {
    const query = String(req.body?.query || '').trim();
    const categoria = String(req.body?.categoria || '').trim() || null;
    const limite = Number(req.body?.limite || 5);
    const historial = Array.isArray(req.body?.historial) ? req.body.historial : [];
    const perfil = req.body?.perfil && typeof req.body.perfil === 'object' ? req.body.perfil : null;

    if (!query) {
      return res.status(400).json({ ok: false, error: 'La consulta está vacía.' });
    }
    if (query.length > 2000) {
      return res.status(400).json({ ok: false, error: 'La consulta supera el máximo de 2000 caracteres.' });
    }

    // Capa 1 (determinista pre-RAG): si es ROJO jamás toca Pinecone ni Groq ni se bloquea por rate-limit (< 15 ms, RNF-02, HU-57)
    const evaluacionCapa1 = evaluarEmergenciaPreRag(query, historial);
    if (evaluacionCapa1.nivel === 'rojo') {
      // HU-60: consulta rojo nunca genera términos clave, solo incrementa contador agregado
      registrarConsultaAnonima({ query, nivelSemaforo: 'rojo' });
      res.setHeader('Cache-Control', 'no-store');
      return res.json({
        ok: true,
        query,
        categoria: null,
        nivel_semaforo: 'rojo',
        subtipo_emergencia: evaluacionCapa1.subtipo,
        emergencia: evaluacionCapa1.emergencia,
        respuesta: evaluacionCapa1.emergencia.respuesta,
        fuentes: [],
      });
    }

    // Capa 2 (Router semántico few-shot): analiza casos ambiguos (ej. bullying escolar vs agresión sutil de un adulto)
    const evaluacion = await clasificarIntencionSemantica(query, historial, evaluacionCapa1);
    if (evaluacion.nivel === 'rojo' && evaluacion.emergencia) {
      registrarConsultaAnonima({ query, nivelSemaforo: 'rojo' });
      res.setHeader('Cache-Control', 'no-store');
      return res.json({
        ok: true,
        query,
        categoria: null,
        nivel_semaforo: 'rojo',
        subtipo_emergencia: evaluacion.subtipo,
        emergencia: evaluacion.emergencia,
        respuesta: evaluacion.emergencia.respuesta,
        fuentes: [],
      });
    }

    // RNF-14: Límite de consultas por hora en modo abierto (sin sesión autenticada)
    if (!req.sessionUser) {
      const rl = checkOpenModeRateLimit(req);
      if (!rl.allowed) {
        return res.status(429).json({
          ok: false,
          error: 'Alcanzaste el límite temporal de consultas en modo invitado. Intenta más tarde o ingresa con tu cuenta de familia.',
        });
      }
    }

    const fuentes = await buscarSemanticaPinecone({ query, categoria, limite, historial, perfil });
    const respuesta = await generarRespuestaGroq(query, fuentes, historial, perfil, evaluacion.nivel);

    // HU-60: registrar solo palabras clave anonimizadas (verde/amarillo) sin vínculo a cuenta
    const topCat = categoria || fuentes[0]?.categoria_id || 'SIN_CAT';
    registrarConsultaAnonima({
      query,
      nivelSemaforo: evaluacion.nivel,
      categoriaId: topCat,
      tramoEdad: perfil?.tramo_edad || 'no_definido',
      sinEvidencia: !fuentes.length,
    });

    res.setHeader('Cache-Control', 'no-store');
    return res.json({
      ok: true,
      query,
      categoria,
      nivel_semaforo: evaluacion.nivel,
      respuesta: respuesta || 'No se pudo generar síntesis con Groq; revisa las fuentes recuperadas.',
      fuentes,
    });
  } catch (err) {
    // RNF-18: registrar solo tipo de error técnico, nunca el texto de la consulta
    console.error(`[api/query] Error técnico: ${err?.name || 'Error'}`);
    return res.status(500).json({ ok: false, error: 'Error interno al procesar la consulta.' });
  }
});

export default router;
