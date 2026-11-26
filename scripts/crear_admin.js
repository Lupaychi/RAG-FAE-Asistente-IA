#!/usr/bin/env node
/**
 * Utilidad CLI para generar credenciales seguras de Administración (admin_tecnico, curador o dupla)
 * con hash scrypt y secreto 2FA TOTP (RFC 6238) compatible con Google Authenticator / Authy / Bitwarden.
 *
 * Uso:
 *   node scripts/crear_admin.js --email admin@tudominio.cl --password "TuClaveSegura2026!" --rol ADMIN
 *   (--rol puede ser ADMIN, CURADOR o DUPLA)
 */

import { generateBase32Secret, generateTotpCode, hashPassword } from '../backend/src/services/authService.js';

function getArg(flag, fallback = '') {
  const idx = process.argv.indexOf(flag);
  if (idx >= 0 && process.argv[idx + 1]) return process.argv[idx + 1];
  return fallback;
}

const email = getArg('--email').trim().toLowerCase();
const password = getArg('--password');
const rol = getArg('--rol', 'ADMIN').trim().toUpperCase();

if (!email || !email.includes('@') || !password || password.length < 10 || !['ADMIN', 'CURADOR', 'DUPLA'].includes(rol)) {
  console.error('Uso: node scripts/crear_admin.js --email admin@ejemplo.cl --password "MiClaveSegura2026!" [--rol ADMIN|CURADOR|DUPLA]');
  console.error('La contraseña debe tener al menos 10 caracteres, una mayúscula y un número.');
  process.exit(1);
}

const hash = hashPassword(password);
const totpSecret = generateBase32Secret(20);
const currentCode = generateTotpCode(totpSecret);
const issuer = encodeURIComponent('Asistente FAE Chile');
const label = encodeURIComponent(`Asistente FAE Chile:${email}`);
const otpauthUri = `otpauth://totp/${label}?secret=${totpSecret}&issuer=${issuer}&algorithm=SHA1&digits=6&period=30`;

console.log('\n=== Variables de entorno para .env y Vercel (sin guardar secretos en Git) ===');
console.log(`${rol}_EMAIL="${email}"`);
console.log(`${rol}_PASSWORD_HASH="${hash}"`);
console.log(`${rol}_TOTP_SECRET="${totpSecret}"`);
console.log('\n=== Configuración 2FA (Google Authenticator / Authy / Bitwarden) ===');
console.log(`Clave manual (Base32): ${totpSecret}`);
console.log(`URI otpauth:// :       ${otpauthUri}`);
console.log(`Código TOTP actual:    ${currentCode} (solo para verificar sincronía)`);
console.log('\nLuego ingresa en: https://asistente-rag-fae.vercel.app/admin\n');
