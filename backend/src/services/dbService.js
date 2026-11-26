import pg from 'pg';

const { Pool } = pg;

let pool = null;
let schemaReadyPromise = null;

function getDatabaseUrl() {
  if (process.env.NODE_ENV === 'test') return '';
  return String(
    process.env.DATABASE_URL ||
      process.env.POSTGRES_URL ||
      process.env.POSTGRES_PRISMA_URL ||
      ''
  ).trim();
}

export function isPostgresConfigured() {
  return Boolean(getDatabaseUrl());
}

function getPool() {
  if (pool) return pool;
  const connStr = getDatabaseUrl();
  if (!connStr) return null;

  const isLocal = /localhost|127\.0\.0\.1/i.test(connStr);
  pool = new Pool({
    connectionString: connStr,
    max: 5,
    idleTimeoutMillis: 15000,
    connectionTimeoutMillis: 8000,
    ssl: isLocal ? false : { rejectUnauthorized: false },
  });
  pool.on('error', () => {
    // Evita caída no controlada si Neon cierra una conexión ociosa
  });
  return pool;
}

export async function ensureDbSchema() {
  const p = getPool();
  if (!p) return false;
  if (!schemaReadyPromise) {
    schemaReadyPromise = (async () => {
      // PRI-01: Cero columnas para nombre, RUT, fecha de nacimiento ni ubicación del NNA.
      await p.query(`
        CREATE TABLE IF NOT EXISTS fae_cuentas (
          id TEXT PRIMARY KEY,
          correo TEXT UNIQUE NOT NULL,
          nombre TEXT NOT NULL,
          password_hash TEXT NOT NULL,
          rol TEXT NOT NULL DEFAULT 'familia',
          context TEXT,
          perfil_json JSONB,
          dupla_contacto_json JSONB,
          consentimiento_version TEXT,
          consentimiento_aceptado_en TIMESTAMPTZ,
          intentos_fallidos INTEGER NOT NULL DEFAULT 0,
          bloqueada_hasta BIGINT,
          activa BOOLEAN NOT NULL DEFAULT TRUE,
          creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await p.query(`
        CREATE TABLE IF NOT EXISTS fae_conversaciones (
          id TEXT NOT NULL,
          cuenta_id TEXT NOT NULL REFERENCES fae_cuentas(id) ON DELETE CASCADE,
          titulo_cifrado TEXT NOT NULL,
          mensajes_cifrados_json JSONB NOT NULL,
          nivel_max_semaforo TEXT NOT NULL DEFAULT 'verde',
          creado_en_ms BIGINT NOT NULL,
          actualizado_en_ms BIGINT NOT NULL,
          expira_en_ms BIGINT NOT NULL,
          PRIMARY KEY (cuenta_id, id)
        );
      `);
      await p.query(`
        CREATE INDEX IF NOT EXISTS idx_fae_conv_expira ON fae_conversaciones (expira_en_ms);
      `);
      return true;
    })().catch((err) => {
      schemaReadyPromise = null;
      throw err;
    });
  }
  return schemaReadyPromise;
}

export async function dbFindAccountByEmail(correo) {
  const p = getPool();
  if (!p) return null;
  await ensureDbSchema();
  const { rows } = await p.query(
    `SELECT id, correo, nombre, password_hash, rol, context, perfil_json, dupla_contacto_json,
            consentimiento_version, consentimiento_aceptado_en, intentos_fallidos, bloqueada_hasta, activa
     FROM fae_cuentas
     WHERE correo = $1
     LIMIT 1`,
    [String(correo || '').trim().toLowerCase()]
  );
  if (!rows.length) return null;
  const r = rows[0];
  return {
    id: r.id,
    correo: r.correo,
    nombre: r.nombre,
    password: r.password_hash,
    rol: r.rol,
    context: r.context || null,
    perfil: r.perfil_json || null,
    duplaContacto: r.dupla_contacto_json || null,
    consentimientoVersion: r.consentimiento_version || '1.0',
    consentimientoAceptadoEn: r.consentimiento_aceptado_en
      ? new Date(r.consentimiento_aceptado_en).toISOString()
      : null,
    mfaHabilitado: false,
    mfaSecret: null,
    intentosFallidos: Number(r.intentos_fallidos || 0),
    bloqueadaHasta: r.bloqueada_hasta ? Number(r.bloqueada_hasta) : null,
    activa: Boolean(r.activa),
  };
}

export async function dbUpsertFamilyAccount(account) {
  const p = getPool();
  if (!p || !account || account.rol !== 'familia') return false;
  await ensureDbSchema();
  await p.query(
    `INSERT INTO fae_cuentas (
      id, correo, nombre, password_hash, rol, context, perfil_json, dupla_contacto_json,
      consentimiento_version, consentimiento_aceptado_en, intentos_fallidos, bloqueada_hasta, activa, actualizado_en
    ) VALUES ($1,$2,$3,$4,'familia',$5,$6,$7,$8,$9,$10,$11,$12,NOW())
    ON CONFLICT (correo) DO UPDATE SET
      nombre = EXCLUDED.nombre,
      password_hash = EXCLUDED.password_hash,
      context = EXCLUDED.context,
      perfil_json = EXCLUDED.perfil_json,
      dupla_contacto_json = EXCLUDED.dupla_contacto_json,
      intentos_fallidos = EXCLUDED.intentos_fallidos,
      bloqueada_hasta = EXCLUDED.bloqueada_hasta,
      activa = EXCLUDED.activa,
      actualizado_en = NOW()`,
    [
      account.id,
      account.correo.toLowerCase(),
      account.nombre,
      account.password,
      account.context || null,
      account.perfil ? JSON.stringify(account.perfil) : null,
      account.duplaContacto ? JSON.stringify(account.duplaContacto) : null,
      account.consentimientoVersion || '1.0',
      account.consentimientoAceptadoEn || new Date().toISOString(),
      Number(account.intentosFallidos || 0),
      account.bloqueadaHasta ? Number(account.bloqueadaHasta) : null,
      account.activa !== false,
    ]
  );
  return true;
}

export async function dbDeleteAccountById(cuentaId) {
  const p = getPool();
  if (!p) return false;
  await ensureDbSchema();
  await p.query('DELETE FROM fae_cuentas WHERE id = $1', [String(cuentaId)]);
  return true;
}

export async function dbUpsertConversation(record) {
  const p = getPool();
  if (!p || !record) return false;
  await ensureDbSchema();
  await p.query(
    `INSERT INTO fae_conversaciones (
      id, cuenta_id, titulo_cifrado, mensajes_cifrados_json, nivel_max_semaforo,
      creado_en_ms, actualizado_en_ms, expira_en_ms
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
    ON CONFLICT (cuenta_id, id) DO UPDATE SET
      titulo_cifrado = EXCLUDED.titulo_cifrado,
      mensajes_cifrados_json = EXCLUDED.mensajes_cifrados_json,
      nivel_max_semaforo = EXCLUDED.nivel_max_semaforo,
      actualizado_en_ms = EXCLUDED.actualizado_en_ms,
      expira_en_ms = EXCLUDED.expira_en_ms`,
    [
      record.id,
      record.cuentaId,
      record.tituloCifrado,
      JSON.stringify(record.mensajes || []),
      record.nivelMaxSemaforo || 'verde',
      Number(record.creadoEnMs),
      Number(record.actualizadoEnMs),
      Number(record.expiraEnMs),
    ]
  );
  return true;
}

export async function dbListConversations(cuentaId, nowMs = Date.now()) {
  const p = getPool();
  if (!p) return null;
  await ensureDbSchema();
  await p.query('DELETE FROM fae_conversaciones WHERE expira_en_ms <= $1', [Number(nowMs)]);
  const { rows } = await p.query(
    `SELECT id, cuenta_id, titulo_cifrado, mensajes_cifrados_json, nivel_max_semaforo,
            creado_en_ms, actualizado_en_ms, expira_en_ms
     FROM fae_conversaciones
     WHERE cuenta_id = $1 AND expira_en_ms > $2
     ORDER BY actualizado_en_ms DESC
     LIMIT 30`,
    [String(cuentaId), Number(nowMs)]
  );
  return rows.map((r) => ({
    id: r.id,
    cuentaId: r.cuenta_id,
    tituloCifrado: r.titulo_cifrado,
    cifradoEnReposo: true,
    nivelMaxSemaforo: r.nivel_max_semaforo || 'verde',
    creadoEnMs: Number(r.creado_en_ms),
    actualizadoEnMs: Number(r.actualizado_en_ms),
    expiraEnMs: Number(r.expira_en_ms),
    mensajes: Array.isArray(r.mensajes_cifrados_json) ? r.mensajes_cifrados_json : [],
  }));
}

export async function dbDeleteConversation(cuentaId, convId) {
  const p = getPool();
  if (!p) return false;
  await ensureDbSchema();
  await p.query('DELETE FROM fae_conversaciones WHERE cuenta_id = $1 AND id = $2', [
    String(cuentaId),
    String(convId),
  ]);
  return true;
}
