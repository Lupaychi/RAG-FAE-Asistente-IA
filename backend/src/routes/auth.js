import { Router } from 'express';
import {
  activateFamilyByInvitation,
  authenticateCredentials,
  checkPortalProbeRateLimit,
  clearSessionCookies,
  getAdminPortalSlug,
  getAuditLog,
  hydrateAccountByEmailFromDb,
  isBackoffice2faRequired,
  issueInvitation,
  registerFamilyAccount,
  requestPasswordRecovery,
  requireRoles,
  resetPasswordWithToken,
  resolveSessionFromRequest,
  revokeSessionFromRequest,
  setSessionCookies,
  syncAccountToDb,
  verifyAdminPortalSlug,
} from '../services/authService.js';

const router = Router();

// Verificación server-side de ruta privada de administración (el slug nunca se expone en el bundle JS)
router.get('/portal-access', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
  const ip = req.headers['x-forwarded-for']?.split(',')[0]?.trim() || req.ip || 'unknown';
  const rate = checkPortalProbeRateLimit(ip);
  if (!rate.allowed) {
    return res.status(429).json({ ok: false, allowed: false });
  }
  const slug = String(req.query?.slug || '');
  if (!verifyAdminPortalSlug(slug)) {
    return res.status(404).json({ ok: false, allowed: false });
  }
  return res.json({ ok: true, allowed: true, require2fa: isBackoffice2faRequired() });
});

router.get('/me', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const rawPortal = String(req.query?.portal || '').trim().toLowerCase();
  const scope = rawPortal === 'admin' ? 'admin' : rawPortal === 'familia' ? 'familia' : 'any';
  const sess = resolveSessionFromRequest(req, Date.now(), { scope });
  if (!sess) {
    return res.json({ ok: true, authenticated: false, user: null });
  }
  return res.json({
    ok: true,
    authenticated: true,
    user: {
      id: sess.cuentaId,
      correo: sess.correo,
      nombre: sess.nombre,
      rol: sess.rol,
      context: sess.context,
      perfil: sess.perfil,
      duplaContacto: sess.duplaContacto,
      mfaVerificado: sess.mfaVerificado,
    },
  });
});

// Registro real de cuenta de familia (rol forzado a 'familia', consentimiento obligatorio PRI-03)
router.post('/register', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const {
    correo,
    password,
    nombre = '',
    tramoEdad = '',
    codigoInvitacion = '',
    consentimientoAceptado = false,
  } = req.body || {};

  try {
    await hydrateAccountByEmailFromDb(correo);
    const result = registerFamilyAccount({
      correo,
      password,
      nombre,
      tramoEdad,
      codigoInvitacion,
      consentimientoAceptado,
    });
    if (!result.ok) {
      return res.status(result.status).json({ ok: false, error: result.error });
    }

    await syncAccountToDb(result.account);
    setSessionCookies(res, result.session.rawToken, result.session.rawCsrf, result.session.ttlMs);
    return res.status(201).json({
      ok: true,
      user: {
        id: result.account.id,
        correo: result.account.correo,
        nombre: result.account.nombre,
        rol: result.account.rol,
        context: result.account.context,
        perfil: result.account.perfil,
        duplaContacto: result.account.duplaContacto,
        mfaVerificado: false,
      },
    });
  } catch (err) {
    console.error('[auth/register] Error persistiendo cuenta:', err?.message);
    return res.status(500).json({ ok: false, error: 'No se pudo guardar la cuenta en este momento.' });
  }
});

router.post('/login', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const { correo, password, portal = 'familia', totpCode = null, portalSlug = '' } = req.body || {};
  if (portal === 'admin' && getAdminPortalSlug()) {
    const candidateSlug = String(portalSlug || req.headers['x-admin-portal'] || '');
    if (!verifyAdminPortalSlug(candidateSlug)) {
      res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
      return res.status(404).json({ ok: false, error: 'Recurso no encontrado.' });
    }
  }
  try {
    await hydrateAccountByEmailFromDb(correo);
    const result = authenticateCredentials({ correo, password, portal, totpCode });
    if (result.account && result.account.rol === 'familia') {
      await syncAccountToDb(result.account).catch(() => {});
    }
    if (!result.ok) {
      return res.status(result.status).json({
        ok: false,
        require2fa: Boolean(result.require2fa),
        error: result.error,
      });
    }

    const cookieScope = result.account.rol === 'familia' ? 'familia' : 'admin';
    setSessionCookies(res, result.session.rawToken, result.session.rawCsrf, result.session.ttlMs, { scope: cookieScope });
    return res.json({
      ok: true,
      user: {
        id: result.account.id,
        correo: result.account.correo,
        nombre: result.account.nombre,
        rol: result.account.rol,
        context: result.account.context || null,
        perfil: result.account.perfil || null,
        duplaContacto: result.account.duplaContacto || null,
        mfaVerificado: result.session.record.mfaVerificado,
      },
    });
  } catch (err) {
    console.error('[auth/login] Error consultando cuenta:', err?.message);
    return res.status(500).json({ ok: false, error: 'Error temporal de autenticación.' });
  }
});

router.post('/logout', (req, res) => {
  const rawPortal = String(req.body?.portal || req.query?.portal || '').trim().toLowerCase();
  const scope = rawPortal === 'admin' ? 'admin' : rawPortal === 'familia' ? 'familia' : 'all';
  revokeSessionFromRequest(req, { scope });
  clearSessionCookies(res, { scope });
  res.setHeader('Cache-Control', 'no-store');
  return res.json({ ok: true });
});

// HU-21: Activación con código de invitación de dupla
router.post('/activar-invitacion', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const { token, correo, password, nombre = '', tramoEdad = '', consentimientoAceptado } = req.body || {};
  try {
    await hydrateAccountByEmailFromDb(correo);
    const result = activateFamilyByInvitation({
      token,
      correo,
      password,
      nombre,
      tramoEdad,
      consentimientoAceptado,
    });
    if (!result.ok) {
      return res.status(result.status).json({ ok: false, error: result.error });
    }
    await syncAccountToDb(result.account);
    setSessionCookies(res, result.session.rawToken, result.session.rawCsrf, result.session.ttlMs);
    return res.status(201).json({
      ok: true,
      user: {
        id: result.account.id,
        correo: result.account.correo,
        nombre: result.account.nombre,
        rol: result.account.rol,
        context: result.account.context,
        perfil: result.account.perfil,
        duplaContacto: result.account.duplaContacto,
      },
    });
  } catch (err) {
    console.error('[auth/activar-invitacion]', err?.message);
    return res.status(500).json({ ok: false, error: 'No se pudo activar la invitación en este momento.' });
  }
});

// HU-23: Recuperación de contraseña con enlace de un solo uso válido 60 minutos
router.post('/recuperar-clave', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  await hydrateAccountByEmailFromDb(req.body?.correo).catch(() => {});
  const out = requestPasswordRecovery(req.body?.correo);
  return res.status(202).json({
    ok: true,
    mensaje: 'Si el correo corresponde a una cuenta registrada, enviamos un enlace de un solo uso válido por 60 minutos.',
    expiresInMinutes: out.expiresInMinutes,
    ...(out.debugToken ? { debugToken: out.debugToken } : {}),
  });
});

router.post('/restablecer-clave', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const result = resetPasswordWithToken({
      token: req.body?.token,
      newPassword: req.body?.newPassword,
    });
    if (!result.ok) return res.status(result.status).json({ ok: false, error: result.error });
    if (result.account) await syncAccountToDb(result.account);
    return res.json({ ok: true, mensaje: 'Contraseña actualizada con éxito.' });
  } catch (err) {
    console.error('[auth/restablecer-clave]', err?.message);
    return res.status(500).json({ ok: false, error: 'No se pudo actualizar la contraseña.' });
  }
});

// Dupla emite invitación de un solo uso (HU-44)
router.post('/invitaciones', requireRoles('dupla'), (req, res) => {
  const token = issueInvitation({
    duplaId: req.sessionUser.cuentaId,
    programa: String(req.body?.programa || 'Programa FAE').slice(0, 120),
  });
  return res.status(201).json({ ok: true, token, expiraEnDias: 30 });
});

// Admin técnico consulta auditoría inmutable sin contenido de chat (HU-47, RNF-18)
router.get('/auditoria', requireRoles('admin_tecnico'), (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  return res.json({ ok: true, eventos: getAuditLog() });
});

export default router;
