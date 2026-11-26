import crypto from 'crypto';
import { deleteAccountById, recordAudit, syncDeleteAccountToDb } from './authService.js';
import {
  dbDeleteConversation,
  dbListConversations,
  dbUpsertConversation,
  isPostgresConfigured,
} from './dbService.js';

const MS_POR_DIA = 24 * 60 * 60 * 1000;
let runtimeRetentionDays = null;

// Almacén en memoria cifrado en reposo (AES-256-GCM) por cuenta familia
// Estructura: cuentaId -> Map(convId -> registro cifrado)
const storeByAccount = new Map();

export function getRetentionDays() {
  if (runtimeRetentionDays != null) return runtimeRetentionDays;
  const fromEnv = Number(process.env.CONVERSATION_RETENTION_DAYS || 90);
  return Number.isFinite(fromEnv) && fromEnv >= 1 && fromEnv <= 365 ? fromEnv : 90;
}

export function setRetentionDays(days) {
  const n = Number(days);
  if (!Number.isFinite(n) || n < 1 || n > 365) {
    throw new Error('Los días de retención deben estar entre 1 y 365.');
  }
  runtimeRetentionDays = Math.round(n);
  return runtimeRetentionDays;
}

function getEncryptionKey() {
  const raw =
    process.env.CONVERSATION_ENC_KEY?.trim() ||
    'dev-only-conversation-aes256-key-change-in-production-fae-uss';
  return crypto.createHash('sha256').update(raw).digest();
}

export function encryptAtRest(plainText) {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([cipher.update(String(plainText || ''), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `aes256gcm$${iv.toString('base64')}$${tag.toString('base64')}$${enc.toString('base64')}`;
}

export function decryptAtRest(cipherText) {
  if (!cipherText || !String(cipherText).startsWith('aes256gcm$')) {
    return String(cipherText || '');
  }
  const [, ivB64, tagB64, dataB64] = String(cipherText).split('$');
  const key = getEncryptionKey();
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64'));
  decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
  const dec = Buffer.concat([decipher.update(Buffer.from(dataB64, 'base64')), decipher.final()]);
  return dec.toString('utf8');
}

function getAccountMap(cuentaId) {
  if (!storeByAccount.has(cuentaId)) {
    storeByAccount.set(cuentaId, new Map());
  }
  return storeByAccount.get(cuentaId);
}

export function guardarConversacionCifrada({
  cuentaId,
  convId,
  titulo,
  mensajes,
  nowMs = Date.now(),
}) {
  const map = getAccountMap(cuentaId);
  const existing = map.get(convId);
  const createdMs = existing?.creadoEnMs || nowMs;
  const expiraEnMs = createdMs + getRetentionDays() * MS_POR_DIA;

  const niveles = { verde: 1, amarillo: 2, amarillo_salud: 2, rojo: 3 };
  let maxNivel = 'verde';

  const mensajesCifrados = (Array.isArray(mensajes) ? mensajes : []).map((m) => {
    const nivel = m.nivel_semaforo || m.nivelSemaforo || 'verde';
    if ((niveles[nivel] || 1) > (niveles[maxNivel] || 1)) maxNivel = nivel;
    return {
      id: String(m.id || crypto.randomUUID()),
      role: m.role === 'user' ? 'user' : 'assistant',
      contenidoCifrado: encryptAtRest(m.role === 'user' ? m.text || m.contenido || '' : m.plain || m.contenido || ''),
      htmlCifrado: m.html ? encryptAtRest(m.html) : null,
      geoCardCifrada: m.geoCard ? encryptAtRest(JSON.stringify(m.geoCard)) : null,
      queryCifrada: m.query ? encryptAtRest(m.query) : null,
      nivel_semaforo: nivel,
      citas: Array.isArray(m.fuentes) ? m.fuentes : Array.isArray(m.citas) ? m.citas : [],
      calificacion: m.rating || m.calificacion || null,
      creadoEn: m.creadoEn || new Date(nowMs).toISOString(),
    };
  });

  const record = {
    id: String(convId),
    cuentaId,
    tituloCifrado: encryptAtRest(String(titulo || 'Conversación').slice(0, 120)),
    cifradoEnReposo: true,
    nivelMaxSemaforo: maxNivel,
    creadoEnMs: createdMs,
    actualizadoEnMs: nowMs,
    expiraEnMs,
    mensajes: mensajesCifrados,
  };
  map.set(record.id, record);
  return descifrarConversacion(record);
}

function descifrarConversacion(record) {
  return {
    id: record.id,
    title: decryptAtRest(record.tituloCifrado),
    cifradoEnReposo: record.cifradoEnReposo,
    nivelMaxSemaforo: record.nivelMaxSemaforo,
    createdAt: record.creadoEnMs,
    updatedAt: record.actualizadoEnMs,
    expiresAt: record.expiraEnMs,
    messages: record.mensajes.map((m) => {
      const texto = decryptAtRest(m.contenidoCifrado);
      if (m.role === 'user') {
        return {
          id: m.id,
          role: 'user',
          text: texto,
          nivel_semaforo: m.nivel_semaforo,
          creadoEn: m.creadoEn,
        };
      }
      let geoCard = null;
      if (m.geoCardCifrada) {
        try {
          geoCard = JSON.parse(decryptAtRest(m.geoCardCifrada));
        } catch {}
      }
      return {
        id: m.id,
        role: 'assistant',
        query: m.queryCifrada ? decryptAtRest(m.queryCifrada) : '',
        plain: texto,
        html: m.htmlCifrado ? decryptAtRest(m.htmlCifrado) : `<p>${texto}</p>`,
        ...(geoCard ? { geoCard } : {}),
        nivel_semaforo: m.nivel_semaforo,
        fuentes: m.citas || [],
        rating: m.calificacion || null,
        creadoEn: m.creadoEn,
      };
    }),
  };
}

export function listarConversacionesFamilia(cuentaId, nowMs = Date.now()) {
  purgarConversacionesVencidas(nowMs);
  const map = storeByAccount.get(cuentaId);
  if (!map) return [];
  return [...map.values()]
    .sort((a, b) => b.actualizadoEnMs - a.actualizadoEnMs)
    .map(descifrarConversacion);
}

export function eliminarConversacionFamilia(cuentaId, convId) {
  const map = storeByAccount.get(cuentaId);
  if (!map || !map.has(convId)) return false;
  map.delete(convId);
  recordAudit({
    actorId: cuentaId,
    actorRol: 'familia',
    accion: 'eliminar_conversacion',
    recurso: 'conversaciones',
    resultado: 'ok',
  });
  return true;
}

export function exportarDatosFamilia(sessionUser, nowMs = Date.now()) {
  const conversaciones = listarConversacionesFamilia(sessionUser.cuentaId, nowMs);
  recordAudit({
    actorId: sessionUser.cuentaId,
    actorRol: 'familia',
    accion: 'exportar_datos_titular',
    recurso: 'familia',
    resultado: 'ok',
  });
  return {
    exportado_en: new Date(nowMs).toISOString(),
    ley_referencia: 'Ley N.° 21.719 (derecho de acceso y portabilidad)',
    retencion_dias: getRetentionDays(),
    cuenta: {
      correo: sessionUser.correo,
      nombre: sessionUser.nombre,
      perfil_etapa: sessionUser.perfil || null,
    },
    total_conversaciones: conversaciones.length,
    conversaciones,
  };
}

export function eliminarCuentaYConversacionesFamilia(cuentaId) {
  storeByAccount.delete(cuentaId);
  deleteAccountById(cuentaId);
  recordAudit({
    actorId: null,
    actorRol: 'familia',
    accion: 'eliminar_cuenta_definitiva',
    recurso: 'cuentas',
    resultado: 'ok',
  });
  return true;
}

/**
 * Tarea programada de retención a 90 días (PRI-05, HU-24).
 * Elimina definitivamente toda conversación cuyo plazo expiraEnMs <= nowMs.
 */
export function purgarConversacionesVencidas(nowMs = Date.now()) {
  let eliminadas = 0;
  for (const [cuentaId, map] of storeByAccount.entries()) {
    for (const [convId, rec] of map.entries()) {
      if (rec.expiraEnMs <= nowMs) {
        map.delete(convId);
        eliminadas++;
      }
    }
    if (map.size === 0) storeByAccount.delete(cuentaId);
  }
  if (eliminadas > 0) {
    recordAudit({
      actorRol: 'sistema',
      accion: 'purga_automatica_90d',
      recurso: 'conversaciones',
      resultado: 'ok',
      detalle: { eliminadas },
    });
  }
  return eliminadas;
}

export function inspeccionarRegistroCrudoParaPrueba(cuentaId, convId) {
  return storeByAccount.get(cuentaId)?.get(convId) || null;
}

// === Operaciones persistentes en PostgreSQL (sin /tmp, cifradas AES-256-GCM en reposo) ===
export async function guardarConversacionCifradaPersistente(params) {
  const saved = guardarConversacionCifrada(params);
  if (isPostgresConfigured()) {
    const rawRecord = storeByAccount.get(params.cuentaId)?.get(String(params.convId));
    if (rawRecord) {
      await dbUpsertConversation(rawRecord);
    }
  }
  return saved;
}

export async function listarConversacionesFamiliaPersistente(cuentaId, nowMs = Date.now()) {
  if (isPostgresConfigured()) {
    const rows = await dbListConversations(cuentaId, nowMs);
    if (Array.isArray(rows)) {
      const map = getAccountMap(cuentaId);
      map.clear();
      for (const rec of rows) map.set(rec.id, rec);
      return rows.map(descifrarConversacion);
    }
  }
  return listarConversacionesFamilia(cuentaId, nowMs);
}

export async function eliminarConversacionFamiliaPersistente(cuentaId, convId) {
  const ok = eliminarConversacionFamilia(cuentaId, convId);
  if (isPostgresConfigured()) {
    await dbDeleteConversation(cuentaId, convId);
  }
  return ok;
}

export async function exportarDatosFamiliaPersistente(sessionUser, nowMs = Date.now()) {
  const conversaciones = await listarConversacionesFamiliaPersistente(sessionUser.cuentaId, nowMs);
  recordAudit({
    actorId: sessionUser.cuentaId,
    actorRol: 'familia',
    accion: 'exportar_datos_titular',
    recurso: 'familia',
    resultado: 'ok',
  });
  return {
    exportado_en: new Date(nowMs).toISOString(),
    ley_referencia: 'Ley N.° 21.719 (derecho de acceso y portabilidad)',
    retencion_dias: getRetentionDays(),
    cuenta: {
      correo: sessionUser.correo,
      nombre: sessionUser.nombre,
      perfil_etapa: sessionUser.perfil || null,
    },
    total_conversaciones: conversaciones.length,
    conversaciones,
  };
}

export async function eliminarCuentaYConversacionesFamiliaPersistente(cuentaId) {
  eliminarCuentaYConversacionesFamilia(cuentaId);
  await syncDeleteAccountToDb(cuentaId);
  return true;
}

// Programar purga automática diaria (unref para no bloquear cierre del proceso)
const purgeTimer = setInterval(() => {
  purgarConversacionesVencidas();
}, 12 * 60 * 60 * 1000);
if (typeof purgeTimer.unref === 'function') purgeTimer.unref();
