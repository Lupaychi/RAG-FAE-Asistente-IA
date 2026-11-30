import crypto from 'crypto';
import {
  dbDeleteAccountById,
  dbFindAccountByEmail,
  dbUpsertFamilyAccount,
  isPostgresConfigured,
} from './dbService.js';

const SESSION_COOKIE_NAME = 'fae_session';
const CSRF_COOKIE_NAME = 'fae_csrf';
const ADMIN_SESSION_COOKIE_NAME = 'fae_admin_session';
const ADMIN_CSRF_COOKIE_NAME = 'fae_admin_csrf';
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MS = 15 * 60 * 1000;
const RECOVERY_TTL_MS = 60 * 60 * 1000;
const FAMILY_SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const BACKOFFICE_ROLES = new Set(['dupla', 'curador', 'admin_tecnico']);
const VALID_TRAMOS = new Set(['', '0-2', '3-5', '6-11', '12-17']);

export function getBackofficeIdleTimeoutMs() {
  const min = Number(process.env.BACKOFFICE_IDLE_TIMEOUT_MIN || 30);
  return (Number.isFinite(min) && min >= 1 ? min : 30) * 60 * 1000;
}

export function isBackoffice2faRequired() {
  // Temporalmente deshabilitado por defecto mientras ingresan colaboradores.
  // Para reactivarlo sin cambiar código: definir REQUIRE_BACKOFFICE_2FA="true".
  return process.env.REQUIRE_BACKOFFICE_2FA === 'true';
}

function getSessionSecret() {
  return (
    process.env.SESSION_SECRET?.trim() ||
    'dev-only-ephemeral-session-secret-change-in-production-fae-uss'
  );
}

export function sha256Hex(value) {
  return crypto.createHash('sha256').update(String(value || '')).digest('hex');
}

export function hashPassword(plainPassword) {
  if (typeof plainPassword !== 'string' || plainPassword.length === 0) {
    throw new Error('Contraseña inválida.');
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plainPassword, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(plainPassword, storedHash) {
  if (typeof plainPassword !== 'string' || typeof storedHash !== 'string') return false;
  if (!storedHash.startsWith('scrypt$')) return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3) return false;
  const [, salt, hexKey] = parts;
  if (!salt || !hexKey || hexKey.length % 2 !== 0) return false;
  const derived = crypto.scryptSync(plainPassword, salt, 64);
  const storedBuf = Buffer.from(hexKey, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

// === RFC 6238 TOTP (2FA obligatorio para backoffice — HU-46, RNF-12) ===
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function generateBase32Secret(bytes = 20) {
  const buf = crypto.randomBytes(bytes);
  let bits = '';
  for (const b of buf) bits += b.toString(2).padStart(8, '0');
  let out = '';
  for (let i = 0; i < bits.length; i += 5) {
    const chunk = bits.slice(i, i + 5).padEnd(5, '0');
    out += BASE32_ALPHABET[parseInt(chunk, 2)];
  }
  return out;
}

function base32Decode(str) {
  const clean = String(str || '').toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = '';
  for (const ch of clean) {
    const val = BASE32_ALPHABET.indexOf(ch);
    if (val >= 0) bits += val.toString(2).padStart(5, '0');
  }
  const bytes = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) {
    bytes.push(parseInt(bits.slice(i, i + 8), 2));
  }
  return Buffer.from(bytes);
}

export function generateTotpCode(base32Secret, timestampMs = Date.now(), stepSec = 30) {
  const key = base32Decode(base32Secret);
  if (key.length === 0) return null;
  const counter = Math.floor(timestampMs / 1000 / stepSec);
  const buf = Buffer.alloc(8);
  buf.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  buf.writeUInt32BE(counter >>> 0, 4);
  const hmac = crypto.createHmac('sha1', key).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    (((hmac[offset] & 0x7f) << 24) |
      ((hmac[offset + 1] & 0xff) << 16) |
      ((hmac[offset + 2] & 0xff) << 8) |
      (hmac[offset + 3] & 0xff)) %
    1000000;
  return String(code).padStart(6, '0');
}

export function verifyTotpCode(base32Secret, inputCode, timestampMs = Date.now()) {
  if (typeof base32Secret !== 'string' || !base32Secret.trim()) return false;
  if (typeof inputCode !== 'string') return false;
  const clean = inputCode.replace(/\s+/g, '');
  if (!/^\d{6}$/.test(clean)) return false;
  for (const delta of [-30000, 0, 30000]) {
    const expected = generateTotpCode(base32Secret, timestampMs + delta);
    if (expected && crypto.timingSafeEqual(Buffer.from(clean), Buffer.from(expected))) {
      return true;
    }
  }
  return false;
}

// === Almacén real de cuentas (sin perfiles demo pre-cargados) ===
// Prioridad: PostgreSQL vía Prisma si DATABASE_URL está definida;
// respaldo persistente en archivo local (o /tmp en Vercel) cuando aún no se conecta DATABASE_URL.
const accountsByEmail = new Map();
const sessionsByHash = new Map();
const revokedSessionIds = new Set();
const invitationsByHash = new Map();
const recoveryTokensByHash = new Map();
const auditLog = [];
const openModeRateBuckets = new Map();
const portalProbeRateBuckets = new Map();

export function getAdminPortalSlug() {
  return String(process.env.ADMIN_PORTAL_SLUG || '')
    .trim()
    .replace(/^\/+|\/+$/g, '');
}

export function checkPortalProbeRateLimit(ip) {
  const key = String(ip || 'unknown');
  const now = Date.now();
  const windowMs = 15 * 60 * 1000;
  const maxProbes = 12;
  const recent = (portalProbeRateBuckets.get(key) || []).filter((ts) => now - ts < windowMs);
  if (recent.length >= maxProbes) {
    portalProbeRateBuckets.set(key, recent);
    return { allowed: false };
  }
  recent.push(now);
  portalProbeRateBuckets.set(key, recent);
  return { allowed: true };
}

export function verifyAdminPortalSlug(candidate) {
  const configured = getAdminPortalSlug();
  if (!configured) return false;
  const clean = String(candidate || '')
    .trim()
    .replace(/^\/+|\/+$/g, '');
  if (!clean || clean.length !== configured.length) return false;
  return crypto.timingSafeEqual(Buffer.from(clean, 'utf8'), Buffer.from(configured, 'utf8'));
}

// Persistencia real en PostgreSQL (Neon / DATABASE_URL) — sin archivos temporales /tmp
export async function hydrateAccountByEmailFromDb(correo) {
  if (!isPostgresConfigured()) return null;
  const email = String(correo || '').trim().toLowerCase();
  if (!email) return null;
  // Las cuentas de staff vienen firmadas desde variables de entorno
  const existing = accountsByEmail.get(email);
  if (existing?.origenEnv) return existing;
  try {
    const dbAcc = await dbFindAccountByEmail(email);
    if (dbAcc) {
      accountsByEmail.set(email, dbAcc);
      return dbAcc;
    }
  } catch (err) {
    console.error('[authService] Error leyendo cuenta desde PostgreSQL:', err?.message);
  }
  return null;
}

export async function syncAccountToDb(account) {
  if (!isPostgresConfigured() || !account || account.rol !== 'familia') return false;
  await dbUpsertFamilyAccount(account);
  return true;
}

export async function syncDeleteAccountToDb(cuentaId) {
  if (!isPostgresConfigured()) return false;
  await dbDeleteAccountById(cuentaId);
  return true;
}

function persistFallbackAccounts() {
  // Sin escritura en /tmp: la persistencia real ocurre en PostgreSQL vía syncAccountToDb()
}

function loadConfiguredStaffFromEnv() {
  const specs = [
    { prefix: 'ADMIN', rol: 'admin_tecnico', nombre: 'Administrador Técnico' },
    { prefix: 'CURADOR', rol: 'curador', nombre: 'Curador Observatorio' },
    { prefix: 'DUPLA', rol: 'dupla', nombre: 'Dupla Psicosocial' },
  ];

  const require2fa = isBackoffice2faRequired();

  for (const s of specs) {
    const correo = String(process.env[`${s.prefix}_EMAIL`] || '').trim().toLowerCase();
    const passHashEnv = String(process.env[`${s.prefix}_PASSWORD_HASH`] || '').trim();
    const passPlainEnv = String(process.env[`${s.prefix}_PASSWORD`] || '').trim();
    const totpSecret = String(process.env[`${s.prefix}_TOTP_SECRET`] || '').trim();

    if (!correo || (!passHashEnv && !passPlainEnv) || (require2fa && !totpSecret)) continue;
    const password = passHashEnv.startsWith('scrypt$') ? passHashEnv : hashPassword(passPlainEnv);

    accountsByEmail.set(correo, {
      id: `staff-${s.rol}-${sha256Hex(correo).slice(0, 8)}`,
      correo,
      nombre: String(process.env[`${s.prefix}_NAME`] || s.nombre).trim(),
      password,
      rol: s.rol,
      context: null,
      perfil: null,
      duplaContacto: null,
      mfaHabilitado: Boolean(require2fa && totpSecret),
      mfaSecret: totpSecret || null,
      intentosFallidos: 0,
      bloqueadaHasta: null,
      activa: true,
      origenEnv: true,
    });
  }
}

loadConfiguredStaffFromEnv();

export function syncStaffAccountsFromEnv() {
  loadConfiguredStaffFromEnv();
}

export function registerStaffAccountForTest({ correo, password, rol, totpSecret, nombre = 'Staff Test' }) {
  if (!BACKOFFICE_ROLES.has(rol)) throw new Error('Rol de backoffice inválido.');
  const email = String(correo || '').trim().toLowerCase();
  const acc = {
    id: `staff-${rol}-${crypto.randomUUID().slice(0, 8)}`,
    correo: email,
    nombre,
    password: hashPassword(password),
    rol,
    context: null,
    perfil: null,
    duplaContacto: null,
    mfaHabilitado: true,
    mfaSecret: totpSecret,
    intentosFallidos: 0,
    bloqueadaHasta: null,
    activa: true,
  };
  accountsByEmail.set(email, acc);
  return acc;
}

export function recordAudit({ actorId = null, actorRol = 'anonimo', accion, recurso, resultado = 'ok', detalle = {} }) {
  // RNF-18: jamás registrar texto de conversaciones ni contraseñas en auditoría
  const safeDetail = { ...detalle };
  delete safeDetail.password;
  delete safeDetail.contenido;
  delete safeDetail.query;
  auditLog.unshift({
    id: auditLog.length + 1,
    actorId,
    actorRol,
    accion,
    recurso,
    resultado,
    detalle: safeDetail,
    creadoEn: new Date().toISOString(),
  });
  if (auditLog.length > 500) auditLog.pop();
}

export function getAuditLog() {
  return auditLog.slice(0, 100);
}

export function parseCookies(req) {
  const raw = req.headers?.cookie || '';
  const out = {};
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    try {
      out[k] = decodeURIComponent(part.slice(idx + 1).trim());
    } catch {
      out[k] = part.slice(idx + 1).trim();
    }
  }
  return out;
}

function buildCookieHeader(name, value, { maxAgeSec, httpOnly = true }) {
  const isProd = Boolean(process.env.VERCEL || process.env.NODE_ENV === 'production');
  const attrs = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    'SameSite=Lax',
    `Max-Age=${Math.max(0, Math.floor(maxAgeSec))}`,
  ];
  if (httpOnly) attrs.push('HttpOnly');
  if (isProd) attrs.push('Secure');
  return attrs.join('; ');
}

export function setSessionCookies(res, rawSessionToken, rawCsrfToken, maxAgeMs, { scope = 'familia' } = {}) {
  const sec = Math.floor(maxAgeMs / 1000);
  const isAdmin = scope === 'admin';
  const sessionCookie = isAdmin ? ADMIN_SESSION_COOKIE_NAME : SESSION_COOKIE_NAME;
  const csrfCookie = isAdmin ? ADMIN_CSRF_COOKIE_NAME : CSRF_COOKIE_NAME;
  const cookies = [
    buildCookieHeader(sessionCookie, rawSessionToken, { maxAgeSec: sec, httpOnly: true }),
    buildCookieHeader(csrfCookie, rawCsrfToken, { maxAgeSec: sec, httpOnly: false }),
  ];
  res.setHeader('Set-Cookie', cookies);
}

export function clearSessionCookies(res, { scope = 'all' } = {}) {
  const cookies = [];
  if (scope === 'familia' || scope === 'all') {
    cookies.push(
      buildCookieHeader(SESSION_COOKIE_NAME, '', { maxAgeSec: 0, httpOnly: true }),
      buildCookieHeader(CSRF_COOKIE_NAME, '', { maxAgeSec: 0, httpOnly: false }),
    );
  }
  if (scope === 'admin' || scope === 'all') {
    cookies.push(
      buildCookieHeader(ADMIN_SESSION_COOKIE_NAME, '', { maxAgeSec: 0, httpOnly: true }),
      buildCookieHeader(ADMIN_CSRF_COOKIE_NAME, '', { maxAgeSec: 0, httpOnly: false }),
    );
  }
  res.setHeader('Set-Cookie', cookies);
}

function signTokenPayload(payloadB64) {
  return crypto
    .createHmac('sha256', getSessionSecret())
    .update(payloadB64)
    .digest('base64url');
}

export function createSessionForAccount(account, { mfaVerificado = false, nowMs = Date.now() } = {}) {
  const isBackoffice = BACKOFFICE_ROLES.has(account.rol);
  const ttlMs = isBackoffice ? getBackofficeIdleTimeoutMs() : FAMILY_SESSION_TTL_MS;
  const nonce = crypto.randomBytes(16).toString('hex');
  const payloadObj = {
    sid: nonce,
    cid: account.id,
    em: account.correo,
    nm: account.nombre,
    rol: account.rol,
    ctx: account.context || null,
    prf: account.perfil || null,
    mfa: Boolean(mfaVerificado),
    iat: nowMs,
    exp: nowMs + ttlMs,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
  const sig = signTokenPayload(payloadB64);
  const rawToken = `${payloadB64}.${sig}`;
  const rawCsrf = crypto.randomBytes(24).toString('hex');

  const record = {
    sid: nonce,
    tokenHash: sha256Hex(rawToken),
    csrfTokenHash: sha256Hex(rawCsrf),
    cuentaId: account.id,
    correo: account.correo,
    nombre: account.nombre,
    rol: account.rol,
    context: account.context || null,
    perfil: account.perfil || null,
    duplaContacto: account.duplaContacto || null,
    mfaVerificado: Boolean(mfaVerificado),
    ultimaActividadEn: nowMs,
    expiraEn: nowMs + ttlMs,
    revocadaEn: null,
  };
  sessionsByHash.set(record.tokenHash, record);
  return { rawToken, rawCsrf, record, ttlMs };
}

function resolveRawSessionToken(rawToken, nowMs = Date.now()) {
  if (!rawToken || typeof rawToken !== 'string') return null;

  // 1. Verificar firma criptográfica HMAC-SHA256 antes de aceptar cualquier cookie (evita falsificación)
  const dotIdx = rawToken.indexOf('.');
  if (dotIdx <= 0) return null;
  const payloadB64 = rawToken.slice(0, dotIdx);
  const sig = rawToken.slice(dotIdx + 1);
  const expectedSig = signTokenPayload(payloadB64);
  if (sig.length !== expectedSig.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig))) return null;

  // 2. Decodificar claims firmados y verificar expiración + lista de revocación
  let payload;
  try {
    payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (!payload?.sid || !payload?.cid || !payload?.rol || typeof payload.exp !== 'number') return null;
  if (revokedSessionIds.has(payload.sid) || nowMs > payload.exp) return null;

  const isBackoffice = BACKOFFICE_ROLES.has(payload.rol);
  if (isBackoffice && isBackoffice2faRequired() && !payload.mfa) return null;

  const hash = sha256Hex(rawToken);
  const idleLimit = getBackofficeIdleTimeoutMs();
  let sess = sessionsByHash.get(hash);

  if (sess) {
    if (sess.revocadaEn || nowMs > sess.expiraEn || (isBackoffice && nowMs - sess.ultimaActividadEn > idleLimit)) {
      sess.revocadaEn = nowMs;
      revokedSessionIds.add(payload.sid);
      sessionsByHash.delete(hash);
      return null;
    }
    sess.ultimaActividadEn = nowMs;
    if (isBackoffice) sess.expiraEn = nowMs + idleLimit;
    return sess;
  }

  // 3. Rehidratación segura en instancias serverless (Vercel) usando claims HMAC verificados
  syncStaffAccountsFromEnv();
  const knownAcc = payload.em ? accountsByEmail.get(String(payload.em).toLowerCase()) : null;
  if (knownAcc && !knownAcc.activa) return null;

  sess = {
    sid: payload.sid,
    tokenHash: hash,
    csrfTokenHash: '',
    cuentaId: payload.cid,
    correo: payload.em || knownAcc?.correo || '',
    nombre: payload.nm || knownAcc?.nombre || '',
    rol: payload.rol,
    context: payload.ctx ?? knownAcc?.context ?? null,
    perfil: payload.prf ?? knownAcc?.perfil ?? null,
    duplaContacto: knownAcc?.duplaContacto ?? null,
    mfaVerificado: Boolean(payload.mfa),
    ultimaActividadEn: nowMs,
    expiraEn: payload.exp,
    revocadaEn: null,
  };
  sessionsByHash.set(hash, sess);
  return sess;
}

export function resolveSessionFromRequest(req, nowMs = Date.now(), { scope = 'any' } = {}) {
  const cookies = parseCookies(req);

  if (scope === 'familia') {
    const famSess = resolveRawSessionToken(cookies[SESSION_COOKIE_NAME], nowMs);
    return famSess && famSess.rol === 'familia' ? famSess : null;
  }

  if (scope === 'admin') {
    const adminSess = resolveRawSessionToken(cookies[ADMIN_SESSION_COOKIE_NAME], nowMs);
    if (adminSess && BACKOFFICE_ROLES.has(adminSess.rol)) return adminSess;
    // Compatibilidad con cookies previas o tests que inyectan token backoffice en fae_session
    const legacySess = resolveRawSessionToken(cookies[SESSION_COOKIE_NAME], nowMs);
    return legacySess && BACKOFFICE_ROLES.has(legacySess.rol) ? legacySess : null;
  }

  return (
    resolveRawSessionToken(cookies[SESSION_COOKIE_NAME], nowMs) ||
    resolveRawSessionToken(cookies[ADMIN_SESSION_COOKIE_NAME], nowMs)
  );
}

function revokeRawToken(rawToken) {
  if (!rawToken) return;
  const dotIdx = rawToken.indexOf('.');
  if (dotIdx > 0) {
    try {
      const payload = JSON.parse(Buffer.from(rawToken.slice(0, dotIdx), 'base64url').toString('utf8'));
      if (payload?.sid) revokedSessionIds.add(payload.sid);
    } catch {}
  }
  sessionsByHash.delete(sha256Hex(rawToken));
}

export function revokeSessionFromRequest(req, { scope = 'all' } = {}) {
  const cookies = parseCookies(req);
  if (scope === 'familia' || scope === 'all') {
    revokeRawToken(cookies[SESSION_COOKIE_NAME]);
  }
  if (scope === 'admin' || scope === 'all') {
    revokeRawToken(cookies[ADMIN_SESSION_COOKIE_NAME]);
  }
}

function validateStrongPassword(password) {
  if (typeof password !== 'string' || password.length < 10) {
    return 'La contraseña debe tener al menos 10 caracteres.';
  }
  if (!/[A-Z]/.test(password) || !/\d/.test(password)) {
    return 'La contraseña debe incluir al menos una letra mayúscula y un número.';
  }
  return null;
}

function validateEmailFormat(correo) {
  if (typeof correo !== 'string') return null;
  const clean = correo.trim().toLowerCase();
  if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(clean) || clean.length > 250) {
    return null;
  }
  return clean;
}

/**
 * Registro real de cuenta de familia (rol SIEMPRE forzado a 'familia' — imposible escalar privilegios).
 * Respeta PRI-01 (nunca pide nombre/RUT/fecha de nacimiento/ubicación del NNA) y PRI-03 (consentimiento obligatorio).
 */
export function registerFamilyAccount({
  correo,
  password,
  nombre = '',
  tramoEdad = '',
  codigoInvitacion = '',
  consentimientoAceptado = false,
}) {
  if (consentimientoAceptado !== true) {
    return {
      ok: false,
      status: 400,
      error: 'Debes aceptar el consentimiento informado para crear tu cuenta (PRI-03).',
    };
  }

  const email = validateEmailFormat(correo);
  if (!email) {
    return { ok: false, status: 400, error: 'Ingresa un correo electrónico válido.' };
  }

  const passErr = validateStrongPassword(password);
  if (passErr) {
    return { ok: false, status: 400, error: passErr };
  }

  if (accountsByEmail.has(email)) {
    return { ok: false, status: 409, error: 'Ya existe una cuenta registrada con ese correo.' };
  }

  // Si el entorno institucional exige invitación obligatoria (HU-21) o si se entrega un código, validarlo
  const requireInvite = process.env.REQUIRE_DUPLA_INVITE === 'true';
  const rawCode = typeof codigoInvitacion === 'string' ? codigoInvitacion.trim() : '';
  let programaDupla = null;

  if (requireInvite || rawCode) {
    const hash = sha256Hex(rawCode);
    const inv = invitationsByHash.get(hash);
    if (!inv || inv.usadaEn || inv.revocadaEn || Date.now() > inv.expiraEn) {
      return {
        ok: false,
        status: 400,
        error: 'El código de invitación de tu dupla no es válido, ya fue usado o expiró.',
      };
    }
    inv.usadaEn = Date.now();
    programaDupla = inv.programa;
  }

  const tramoLimpio = VALID_TRAMOS.has(String(tramoEdad || '').trim()) ? String(tramoEdad || '').trim() : '';
  const nombreLimpio = typeof nombre === 'string' && nombre.trim()
    ? nombre.trim().slice(0, 60)
    : email.split('@')[0];

  const account = {
    id: `fam-${crypto.randomUUID()}`,
    correo: email,
    nombre: nombreLimpio,
    password: hashPassword(password),
    rol: 'familia', // NUNCA tomado del request body
    context: tramoLimpio ? `Niño/a de acogida: tramo ${tramoLimpio} años` : 'Cuenta de familia de acogida',
    perfil: {
      tramo_edad: tramoLimpio,
      tipo_acogimiento: 'acogida',
      etapa: 'Acompañamiento continuo',
      estilo_lectura: 'claro',
    },
    duplaContacto: programaDupla
      ? { programa: programaDupla, telefono: 'Contacto configurado por tu dupla', horario: 'Horario hábil' }
      : null,
    consentimientoVersion: '1.0',
    consentimientoAceptadoEn: new Date().toISOString(),
    mfaHabilitado: false,
    mfaSecret: null,
    intentosFallidos: 0,
    bloqueadaHasta: null,
    activa: true,
  };

  accountsByEmail.set(email, account);
  persistFallbackAccounts();

  const session = createSessionForAccount(account, { mfaVerificado: false });
  recordAudit({
    actorId: account.id,
    actorRol: 'familia',
    accion: 'registro_cuenta_familia',
    recurso: 'cuentas',
    resultado: 'ok',
  });
  return { ok: true, account, session };
}

export function authenticateCredentials({ correo, password, portal = 'familia', totpCode = null, nowMs = Date.now() }) {
  // Rechazar inyección de tipos no-string (ej. objetos NoSQL/JSON maliciosos)
  if (typeof correo !== 'string' || typeof password !== 'string' || !correo.trim() || !password) {
    recordAudit({ accion: 'login_invalido', recurso: String(portal || 'familia'), resultado: 'denegado' });
    return { ok: false, status: 401, error: 'Correo o contraseña incorrectos.' };
  }

  syncStaffAccountsFromEnv();
  const email = correo.trim().toLowerCase();
  const account = accountsByEmail.get(email);

  if (!account || !account.activa) {
    recordAudit({ accion: 'login_fallido', recurso: portal, resultado: 'denegado' });
    return { ok: false, status: 401, error: 'Correo o contraseña incorrectos.' };
  }

  if (account.bloqueadaHasta && nowMs < account.bloqueadaHasta) {
    const mins = Math.ceil((account.bloqueadaHasta - nowMs) / 60000);
    recordAudit({ actorId: account.id, actorRol: account.rol, accion: 'login_bloqueado', recurso: portal, resultado: 'denegado' });
    return {
      ok: false,
      status: 429,
      error: `Cuenta bloqueada temporalmente por intentos fallidos. Intenta nuevamente en ${mins} minutos.`,
    };
  }

  const esBackoffice = BACKOFFICE_ROLES.has(account.rol);
  if (portal === 'familia' && esBackoffice) {
    // Anti-enumeración: jamás revelar desde el portal público que el correo es de administración ni mencionar rutas internas
    recordAudit({ actorId: account.id, actorRol: account.rol, accion: 'login_portal_incorrecto', recurso: 'familia', resultado: 'denegado' });
    return { ok: false, status: 401, error: 'Correo o contraseña incorrectos.' };
  }
  if (portal === 'admin' && !esBackoffice) {
    recordAudit({ actorId: account.id, actorRol: account.rol, accion: 'login_portal_incorrecto', recurso: 'admin', resultado: 'denegado' });
    return { ok: false, status: 403, error: 'Esta cuenta no tiene permisos de Administración.' };
  }

  if (!verifyPassword(password, account.password)) {
    account.intentosFallidos = (account.intentosFallidos || 0) + 1;
    if (account.intentosFallidos >= MAX_FAILED_ATTEMPTS) {
      account.bloqueadaHasta = nowMs + LOCKOUT_MS;
      account.intentosFallidos = 0;
    }
    persistFallbackAccounts();
    recordAudit({ actorId: account.id, actorRol: account.rol, accion: 'login_fallido', recurso: portal, resultado: 'denegado' });
    return { ok: false, status: 401, error: 'Correo o contraseña incorrectos.' };
  }

  account.intentosFallidos = 0;
  account.bloqueadaHasta = null;
  persistFallbackAccounts();

  const require2fa = esBackoffice && isBackoffice2faRequired();
  if (require2fa) {
    if (!totpCode || typeof totpCode !== 'string') {
      return {
        ok: false,
        status: 401,
        require2fa: true,
        error: 'Ingresa el código de 6 dígitos de tu aplicación autenticadora (2FA obligatorio).',
      };
    }
    if (!verifyTotpCode(account.mfaSecret, totpCode, nowMs)) {
      recordAudit({ actorId: account.id, actorRol: account.rol, accion: '2fa_fallido', recurso: 'backoffice', resultado: 'denegado' });
      return { ok: false, status: 401, require2fa: true, error: 'Código 2FA inválido o vencido.' };
    }
  }

  const session = createSessionForAccount(account, { mfaVerificado: require2fa, nowMs });
  recordAudit({ actorId: account.id, actorRol: account.rol, accion: 'login_exitoso', recurso: portal, resultado: 'ok' });
  return { ok: true, account, session };
}

export function issueInvitation({ duplaId, programa = 'Programa FAE' }) {
  const token = `INV-${crypto.randomBytes(12).toString('hex').toUpperCase()}`;
  invitationsByHash.set(sha256Hex(token), {
    duplaId,
    programa,
    expiraEn: Date.now() + 30 * 24 * 60 * 60 * 1000,
    usadaEn: null,
    revocadaEn: null,
  });
  recordAudit({ actorId: duplaId, actorRol: 'dupla', accion: 'emitir_invitacion', recurso: 'invitaciones', resultado: 'ok' });
  return token;
}

export function activateFamilyByInvitation({ token, correo, password, nombre = '', tramoEdad = '', consentimientoAceptado }) {
  const rawToken = typeof token === 'string' ? token.trim() : '';
  if (!rawToken) {
    return { ok: false, status: 400, error: 'Ingresa el código de invitación emitido por tu dupla.' };
  }
  return registerFamilyAccount({
    correo,
    password,
    nombre,
    tramoEdad,
    codigoInvitacion: rawToken,
    consentimientoAceptado,
  });
}

export function requestPasswordRecovery(correo) {
  const email = validateEmailFormat(correo);
  if (!email) return { ok: true, expiresInMinutes: 60 };
  const account = accountsByEmail.get(email);
  if (!account) return { ok: true, expiresInMinutes: 60 };

  const rawToken = crypto.randomBytes(24).toString('hex');
  recoveryTokensByHash.set(sha256Hex(rawToken), {
    email,
    expiraEn: Date.now() + RECOVERY_TTL_MS,
    usadoEn: null,
  });
  recordAudit({ actorId: account.id, actorRol: account.rol, accion: 'solicitar_recuperacion_clave', recurso: 'auth', resultado: 'ok' });
  return {
    ok: true,
    expiresInMinutes: 60,
    ...(process.env.NODE_ENV === 'test' ? { debugToken: rawToken } : {}),
  };
}

export function resetPasswordWithToken({ token, newPassword, nowMs = Date.now() }) {
  if (typeof token !== 'string' || !token.trim()) {
    return { ok: false, status: 400, error: 'Token inválido.' };
  }
  const hash = sha256Hex(token.trim());
  const rec = recoveryTokensByHash.get(hash);
  if (!rec || rec.usadoEn || nowMs > rec.expiraEn) {
    return { ok: false, status: 400, error: 'El enlace de recuperación no es válido o venció (60 minutos).' };
  }
  const passErr = validateStrongPassword(newPassword);
  if (passErr) return { ok: false, status: 400, error: passErr };

  const account = accountsByEmail.get(rec.email);
  if (!account) return { ok: false, status: 400, error: 'Cuenta no disponible.' };
  account.password = hashPassword(newPassword);
  account.intentosFallidos = 0;
  account.bloqueadaHasta = null;
  rec.usadoEn = nowMs;
  persistFallbackAccounts();
  recordAudit({ actorId: account.id, actorRol: account.rol, accion: 'restablecer_clave', recurso: 'auth', resultado: 'ok' });
  return { ok: true, account };
}

export function deleteAccountById(cuentaId) {
  for (const [email, acc] of accountsByEmail.entries()) {
    if (acc.id === cuentaId) {
      accountsByEmail.delete(email);
      break;
    }
  }
  for (const [hash, s] of sessionsByHash.entries()) {
    if (s.cuentaId === cuentaId) sessionsByHash.delete(hash);
  }
  persistFallbackAccounts();
}

export function checkOpenModeRateLimit(req, nowMs = Date.now()) {
  const maxPerHour = Number(process.env.OPEN_MODE_RATE_LIMIT_PER_HOUR || 30);
  const ip =
    String(req.headers?.['x-forwarded-for'] || req.socket?.remoteAddress || 'local')
      .split(',')[0]
      .trim();
  const key = sha256Hex(`open:${ip}`).slice(0, 24);
  const windowMs = 60 * 60 * 1000;
  const timestamps = (openModeRateBuckets.get(key) || []).filter((ts) => nowMs - ts < windowMs);
  if (timestamps.length >= maxPerHour) {
    return { allowed: false, remaining: 0, limit: maxPerHour };
  }
  timestamps.push(nowMs);
  openModeRateBuckets.set(key, timestamps);
  return { allowed: true, remaining: maxPerHour - timestamps.length, limit: maxPerHour };
}

export function resetRateLimitsForTest() {
  openModeRateBuckets.clear();
}

export function resetAuthStoreForTest() {
  accountsByEmail.clear();
  sessionsByHash.clear();
  revokedSessionIds.clear();
  invitationsByHash.clear();
  recoveryTokensByHash.clear();
  openModeRateBuckets.clear();
}

// === Middlewares Express RBAC (RNF-11, RNF-12, PRI-09) ===
export function attachSession(req, _res, next) {
  req.sessionUser = resolveSessionFromRequest(req);
  next();
}

export function requireRoles(...allowedRoles) {
  const wantsBackoffice = allowedRoles.some((r) => BACKOFFICE_ROLES.has(r));
  const wantsFamily = allowedRoles.includes('familia');

  return (req, res, next) => {
    let user = null;
    if (wantsBackoffice && !wantsFamily) {
      user =
        resolveSessionFromRequest(req, Date.now(), { scope: 'admin' }) ||
        resolveSessionFromRequest(req, Date.now(), { scope: 'familia' });
    } else if (wantsFamily && !wantsBackoffice) {
      user =
        resolveSessionFromRequest(req, Date.now(), { scope: 'familia' }) ||
        resolveSessionFromRequest(req, Date.now(), { scope: 'admin' });
    } else {
      user = req.sessionUser || resolveSessionFromRequest(req);
    }
    if (!user) {
      return res.status(401).json({ ok: false, error: 'Debes iniciar sesión para acceder a este recurso.' });
    }
    if (BACKOFFICE_ROLES.has(user.rol) && isBackoffice2faRequired() && !user.mfaVerificado) {
      return res.status(401).json({ ok: false, error: 'Se requiere verificación 2FA activa.' });
    }
    if (!allowedRoles.includes(user.rol)) {
      recordAudit({
        actorId: user.cuentaId,
        actorRol: user.rol,
        accion: 'acceso_denegado_rbac',
        recurso: req.originalUrl || req.path,
        resultado: 'denegado',
      });
      return res.status(403).json({ ok: false, error: 'No tienes permisos para acceder a este recurso.' });
    }
    req.sessionUser = user;
    return next();
  };
}
