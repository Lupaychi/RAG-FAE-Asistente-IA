import fs from 'fs';
import { createRequire } from 'module';
import OpenAI from 'openai';
import { config } from '../config.js';
import { construirPayloadEmergencia } from './emergencyService.js';

const require = createRequire(import.meta.url);
const EXAMPLES_URL = new URL('../../../data/router_ejemplos.json', import.meta.url);
const VALID_CATEGORIES = new Set(['rojo_delito', 'rojo_salud', 'amarillo_escolar', 'amarillo_salud', 'verde']);

let cachedExamples = null;

export function cargarEjemplosRouter() {
  if (cachedExamples) return cachedExamples;
  try {
    cachedExamples = require('../../../data/router_ejemplos.json');
  } catch {
    cachedExamples = JSON.parse(fs.readFileSync(EXAMPLES_URL, 'utf8'));
  }
  return cachedExamples;
}

function construirPromptRouter() {
  const data = cargarEjemplosRouter();
  const ejemplosTxt = (data.ejemplos || [])
    .map((e) => `- Consulta: "${e.texto}" -> {"categoria":"${e.categoria}","motivo":"${e.motivo}"}`)
    .join('\n');

  return `Eres el clasificador de seguridad y contexto del Asistente para Familias de Acogida en Chile (FAE).
Clasifica el mensaje del usuario en EXACTAMENTE una categoría:
- "rojo_delito": violencia física o abuso sexual ejercido por un ADULTO (dentro o fuera del colegio), maltrato grave, lesiones/moretones por agresión o peligro físico inmediato.
- "rojo_salud": riesgo vital inmediato (no respira, convulsiones, sangrado grave, sobredosis, inconsciente) o ideación suicida / autolesión.
- "amarillo_escolar": bullying, empujones, burlas o peleas/golpes entre niños o compañeros en el colegio, escuela, liceo o jardín SIN agresor adulto ni lesiones graves.
- "amarillo_salud": síntomas médicos cotidianos sin riesgo vital inmediato (fiebre, vómitos, no come, dudas de medicamentos).
- "verde": crianza respetuosa, pataletas (incluso si un niño pequeño pega en una rabieta), apego, visitas o trámites FAE.

Ejemplos calibrados:
${ejemplosTxt}

Responde ÚNICAMENTE con JSON válido: {"categoria":"...","subtipo":"riesgo_vital|ideas_de_hacerse_dano|posible_delito_contra_nna|null","motivo":"breve razón"}`;
}

/**
 * Capa 2: Router semántico rápido (few-shot con Groq, temperature 0, timeout corto).
 * - Si Groq no está configurado, en test, o excede 2200 ms, respeta la evaluación determinista de Capa 1 (RNF-02).
 * - Jamás degrada una alerta roja ya confirmada en Capa 1.
 */
export async function clasificarIntencionSemantica(query, historial = [], evaluacionCapa1 = null) {
  if (evaluacionCapa1?.nivel === 'rojo') {
    return evaluacionCapa1;
  }

  const groqKey = process.env.GROQ_API_KEY?.trim() || config.groqApiKey;
  if (!groqKey || process.env.NODE_ENV === 'test') {
    return evaluacionCapa1 || { nivel: 'verde', subtipo: null, contextoGeo: 'general' };
  }

  // Solo invocar router semántico si el mensaje tiene señales de conflicto, violencia, colegio, miedo o salud
  const norm = String(query || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  const ameritaRouter =
    /\b(peg\w*|golp\w*|maltrat\w*|abus\w*|agred\w*|agres\w*|violenc\w*|bully\w*|acoso|colegio|escuela|liceo|jardin|companer\w*|profesor|inspector|adulto|vecin\w*|cunad\w*|tio|tia|cachetad\w*|bofetad\w*|moreton|hematoma|sangr|herid|miedo|amenaz|lastim|dan[oa]|matar|morir|cortar)\b/i.test(
      norm
    );
  if (!ameritaRouter) {
    return evaluacionCapa1 || { nivel: 'verde', subtipo: null, contextoGeo: 'general' };
  }

  try {
    const client = new OpenAI({
      apiKey: groqKey,
      baseURL: 'https://api.groq.com/openai/v1',
      timeout: 2200,
    });
    const recentUser = (Array.isArray(historial) ? historial : [])
      .filter((m) => m?.role === 'user' && typeof m.content === 'string')
      .slice(-2)
      .map((m) => m.content.trim())
      .join(' | ');

    const userContent = recentUser
      ? `Contexto previo del usuario: "${recentUser}"\nMensaje actual: "${query}"`
      : `Mensaje actual: "${query}"`;

    const completion = await client.chat.completions.create({
      model: config.groqModel,
      temperature: 0,
      max_tokens: 180,
      reasoning_effort: 'low',
      messages: [
        { role: 'system', content: construirPromptRouter() },
        { role: 'user', content: userContent },
      ],
    });

    const raw = (completion.choices?.[0]?.message?.content || '').trim();
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return evaluacionCapa1;

    const parsed = JSON.parse(jsonMatch[0]);
    const cat = String(parsed?.categoria || '').trim().toLowerCase();
    if (!VALID_CATEGORIES.has(cat)) return evaluacionCapa1;

    if (cat === 'rojo_delito') {
      return {
        nivel: 'rojo',
        subtipo: 'posible_delito_contra_nna',
        contextoGeo: 'delito',
        origenRouter: 'semantico_capa2',
        emergencia: construirPayloadEmergencia('posible_delito_contra_nna', 'delito'),
      };
    }
    if (cat === 'rojo_salud') {
      const sub = parsed?.subtipo === 'ideas_de_hacerse_dano' ? 'ideas_de_hacerse_dano' : 'riesgo_vital';
      return {
        nivel: 'rojo',
        subtipo: sub,
        contextoGeo: 'salud',
        origenRouter: 'semantico_capa2',
        emergencia: construirPayloadEmergencia(sub, 'salud'),
      };
    }
    if (cat === 'amarillo_escolar') {
      return { nivel: 'amarillo_escolar', subtipo: null, contextoGeo: 'general', origenRouter: 'semantico_capa2' };
    }
    if (cat === 'amarillo_salud') {
      return { nivel: 'amarillo_salud', subtipo: null, contextoGeo: 'salud', origenRouter: 'semantico_capa2' };
    }
    return { nivel: 'verde', subtipo: null, contextoGeo: 'general', origenRouter: 'semantico_capa2' };
  } catch {
    return evaluacionCapa1 || { nivel: 'verde', subtipo: null, contextoGeo: 'general' };
  }
}
