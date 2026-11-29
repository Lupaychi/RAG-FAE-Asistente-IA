import { Router } from 'express';
import { clearSessionCookies, requireRoles } from '../services/authService.js';
import {
  eliminarConversacionFamiliaPersistente,
  eliminarCuentaYConversacionesFamiliaPersistente,
  exportarDatosFamiliaPersistente,
  guardarConversacionCifradaPersistente,
  listarConversacionesFamiliaPersistente,
} from '../services/conversationService.js';

const router = Router();

// PRI-09: TODAS estas rutas aceptan EXCLUSIVAMENTE rol 'familia'.
// Cualquier rol de backoffice (dupla, curador, admin_tecnico) recibe HTTP 403.
router.use(requireRoles('familia'));

router.get('/conversaciones', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const conversaciones = await listarConversacionesFamiliaPersistente(req.sessionUser.cuentaId);
    return res.json({ ok: true, conversaciones });
  } catch (err) {
    console.error('[familia/conversaciones GET]', err?.message);
    return res.status(500).json({ ok: false, error: 'Error cargando conversaciones.' });
  }
});

router.put('/conversaciones/:id', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const convId = String(req.params.id || '').trim().slice(0, 80);
  if (!convId) return res.status(400).json({ ok: false, error: 'Identificador inválido.' });
  try {
    const saved = await guardarConversacionCifradaPersistente({
      cuentaId: req.sessionUser.cuentaId,
      convId,
      titulo: req.body?.title || 'Conversación',
      mensajes: req.body?.messages || [],
    });
    return res.json({ ok: true, conversacion: saved });
  } catch (err) {
    console.error('[familia/conversaciones PUT]', err?.message);
    return res.status(500).json({ ok: false, error: 'Error guardando conversación.' });
  }
});

router.delete('/conversaciones/:id', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    await eliminarConversacionFamiliaPersistente(req.sessionUser.cuentaId, String(req.params.id || ''));
    return res.status(204).end();
  } catch (err) {
    console.error('[familia/conversaciones DELETE]', err?.message);
    return res.status(500).json({ ok: false, error: 'Error eliminando conversación.' });
  }
});

router.get('/datos/exportar', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const payload = await exportarDatosFamiliaPersistente(req.sessionUser);
    res.setHeader('Content-Disposition', 'attachment; filename="mis-datos-fae.json"');
    return res.json(payload);
  } catch (err) {
    console.error('[familia/exportar]', err?.message);
    return res.status(500).json({ ok: false, error: 'Error exportando datos.' });
  }
});

router.delete('/cuenta', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    await eliminarCuentaYConversacionesFamiliaPersistente(req.sessionUser.cuentaId);
    clearSessionCookies(res, { scope: 'familia' });
    return res.status(204).end();
  } catch (err) {
    console.error('[familia/cuenta DELETE]', err?.message);
    return res.status(500).json({ ok: false, error: 'Error eliminando cuenta.' });
  }
});

export default router;
