import cors from 'cors';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { ROOT_DIR } from './config.js';
import apiRoutes from './routes/api.js';
import authRoutes from './routes/auth.js';
import familiaRoutes from './routes/familia.js';
import { attachSession } from './services/authService.js';

const app = express();

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '64kb' }));
app.use(attachSession);

app.use('/api/auth', authRoutes);
app.use('/api/v1/auth', authRoutes);
app.use('/api/familia', familiaRoutes);
app.use('/api/v1/familia', familiaRoutes);
app.use('/api', apiRoutes);

// Ocultar rutas predecibles de administración (/admin, /backoffice, /wp-admin) con 404 real y noindex
app.all(['/admin', '/admin/*', '/backoffice', '/backoffice/*', '/wp-admin', '/wp-admin/*'], (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
  return res.status(404).type('text/plain').send('Not Found');
});

// En desarrollo local (fuera de Vercel), sirve el build de React desde public/ si existe
if (!process.env.VERCEL) {
  const publicDir = path.join(ROOT_DIR, 'public');
  if (fs.existsSync(publicDir)) {
    app.use(express.static(publicDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) return next();
      return res.sendFile(path.join(publicDir, 'index.html'));
    });
  }
}

export default app;
