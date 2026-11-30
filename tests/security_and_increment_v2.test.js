import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';

process.env.NODE_ENV = 'test';
delete process.env.ADMIN_PORTAL_SLUG;

import app from '../backend/src/app.js';
import {
  authenticateCredentials,
  generateBase32Secret,
  generateTotpCode,
  getAuditLog,
  registerStaffAccountForTest,
  requestPasswordRecovery,
  resetAuthStoreForTest,
  resetPasswordWithToken,
  resetRateLimitsForTest,
  resolveSessionFromRequest,
} from '../backend/src/services/authService.js';
import {
  guardarConversacionCifrada,
  inspeccionarRegistroCrudoParaPrueba,
  listarConversacionesFamilia,
  purgarConversacionesVencidas,
} from '../backend/src/services/conversationService.js';
import {
  anonimizarTextoPii,
  consultarNubePalabras,
  exportarNubeCsv,
  registrarConsultaAnonima,
  resetKeywordStoreForTest,
} from '../backend/src/services/keywordService.js';
import {
  clasificarSemaforoDeterminista,
} from '../backend/src/services/emergencyService.js';
import {
  cargarEjemplosRouter,
} from '../backend/src/services/semanticRouterService.js';
import {
  construirUrlLecturaEuropePmc,
  extraerPmcIdsDeTexto,
  limpiarCacheEuropePmcParaPrueba,
  normalizarPmcId,
  obtenerArticuloEuropePmc,
  parsearXmlEuropePmc,
  trocearArticuloEuropePmc,
} from '../backend/src/services/europePmcService.js';
import {
  detectLocalRedSubtype,
} from '../frontend/src/utils/emergencyClient.js';
import {
  buscarComunaEnIndice,
  buscarEstablecimientoDirecto,
  calcularDistanciaHaversineKm,
  cargarEstablecimientosRegion,
  cargarRegistrosPorCoordenada,
  construirEnlaceComoLlegar,
  detectarConsultaUbicacionCercana,
  filtrarYOrdenarEstablecimientos,
  inferirRegionPorCoordenada,
} from '../frontend/src/utils/geoClient.js';
import { renderMarkdownSafe } from '../frontend/src/utils/markdown.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

let server;
let baseUrl;

async function httpReq(method, urlPath, { body = null, cookie = '' } = {}) {
  const headers = {};
  if (body !== null) headers['Content-Type'] = 'application/json';
  if (cookie) headers.Cookie = cookie;
  const resp = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers,
    body: body !== null ? JSON.stringify(body) : undefined,
  });
  const text = await resp.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  const setCookie = resp.headers.getSetCookie ? resp.headers.getSetCookie() : [];
  return { status: resp.status, headers: resp.headers, setCookie, text, json };
}

function extractSessionCookie(setCookieArr) {
  for (const c of setCookieArr || []) {
    if (c.startsWith('fae_session=') || c.startsWith('fae_admin_session=')) return c.split(';')[0];
  }
  return '';
}

test.before(async () => {
  await new Promise((resolve) => {
    server = http.createServer(app).listen(0, '127.0.0.1', () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

test.after(async () => {
  if (server) await new Promise((r) => server.close(r));
});

test('1. [PRI-13 / HU-55] Georreferenciación 2 km: 0 coordenadas en tráfico HTTP, Haversine, fallback rural y Google Maps solo destino', async () => {
  const peticionesSalientes = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    peticionesSalientes.push({ url: String(input), body: init?.body || '' });
    const file = path.join(ROOT, 'frontend', 'public', String(input).replace(/^\//, ''));
    const txt = fs.readFileSync(file, 'utf8');
    return { ok: true, json: async () => JSON.parse(txt) };
  };

  try {
    const idx = JSON.parse(
      fs.readFileSync(path.join(ROOT, 'frontend', 'public', 'data', 'establecimientos', 'regiones_index.json'), 'utf8')
    );
    const userLat = -36.606612;
    const userLon = -72.103455;
    const reg = inferirRegionPorCoordenada(userLat, userLon, idx);
    assert.equal(reg.slug, 'nuble');
    await cargarEstablecimientosRegion(reg.slug);

    for (const p of peticionesSalientes) {
      assert.equal(/lat|lon|-36\.606|-72\.103/i.test(p.url + String(p.body)), false, 'Se filtraron coordenadas en tráfico HTTP');
    }

    const d = calcularDistanciaHaversineKm(-33.4372, -70.6506, -33.4489, -70.6693);
    assert.ok(d > 1.8 && d < 2.6);

    const sample = [
      { id: 'c1', tipo: 'comisaria', nombre: '1ra Comisaría', latitud: -33.440, longitud: -70.652, comuna: 'Santiago' },
      { id: 'h1', tipo: 'hospital', nombre: 'Hospital Urgencia', latitud: -33.442, longitud: -70.655, comuna: 'Santiago' },
    ];
    assert.equal(filtrarYOrdenarEstablecimientos({ registros: sample, userLat: -33.4372, userLon: -70.6506, radioKm: 2, contexto: 'salud' }).resultados[0].tipo, 'hospital');
    assert.equal(filtrarYOrdenarEstablecimientos({ registros: sample, userLat: -33.4372, userLon: -70.6506, radioKm: 2, contexto: 'delito' }).resultados[0].tipo, 'comisaria');
    const rural = filtrarYOrdenarEstablecimientos({ registros: sample, userLat, userLon, radioKm: 2, contexto: 'salud' });
    assert.equal(rural.fallbackRural, true);
    assert.ok(rural.resultados.length > 0);

    const mapsUrl = construirEnlaceComoLlegar(sample[0]);
    assert.ok(mapsUrl.startsWith('https://www.google.com/maps/dir/?api=1&destination='));
    assert.equal(mapsUrl.includes('origin='), false);

    // Verificar catálogo real DEIS MINSAL + Carabineros + Mejor Niñez y detección directa en el chat
    assert.ok(idx.total_establecimientos > 2400, 'Debe incluir catálogo real DEIS MINSAL + Carabineros + Mejor Niñez');
    assert.equal(detectarConsultaUbicacionCercana('¿Cuál es el CESFAM más cercano?').esConsultaGeo, true);
    assert.equal(detectarConsultaUbicacionCercana('¿Cuál es el CESFAM más cercano?').tipoPreferido, 'cesfam');
    assert.equal(detectarConsultaUbicacionCercana('Donde queda el cesfam mas ceracano, mi niño no quiere comer').esConsultaGeo, true);
    assert.equal(detectarConsultaUbicacionCercana('¿Dónde queda la comisaría de carabineros más cercana?').tipoPreferido, 'comisaria');
    assert.equal(detectarConsultaUbicacionCercana('¿Dónde está la oficina del servicio de protección de menores en Santiago?').tipoPreferido, 'servicio_proteccion');
    assert.equal(detectarConsultaUbicacionCercana('¿Cómo inscribo al niño en el CESFAM?').esConsultaGeo, false);
    const matchComuna = buscarComunaEnIndice('necesito un cesfam en Providencia', idx);
    assert.equal(matchComuna?.comuna, 'Providencia');
    const rmData = await cargarEstablecimientosRegion('metropolitana');
    const direct = buscarEstablecimientoDirecto({
      registros: rmData.registros,
      tipoPreferido: 'cesfam',
      userLat: -33.4372,
      userLon: -70.6506,
      limite: 3,
    });
    assert.ok(direct.principales.length >= 1);
    assert.equal(direct.principales[0].tipo, 'cesfam');
    const directMaps = construirEnlaceComoLlegar(direct.principales[0]);
    assert.ok(directMaps.startsWith('https://www.google.com/maps/dir/?api=1&destination='));
    assert.equal(directMaps.includes('-33.4372'), false);

    const directCarab = buscarEstablecimientoDirecto({
      registros: rmData.registros,
      tipoPreferido: 'comisaria',
      userLat: -33.4372,
      userLon: -70.6506,
      limite: 2,
    });
    assert.ok(directCarab.principales.length >= 1);
    assert.equal(directCarab.principales[0].tipo, 'comisaria');

    const directProt = buscarEstablecimientoDirecto({
      registros: rmData.registros,
      tipoPreferido: 'servicio_proteccion',
      comunaFiltro: 'Puente Alto',
      limite: 1,
    });
    assert.ok(directProt.principales.length === 1);
    assert.equal(directProt.principales[0].tipo, 'servicio_proteccion');

    // Regresión de solapamiento Valparaíso / RM (Puente Alto debe resolver RM y comisaría < 2 km, no Valparaíso a 81 km)
    const puenteAltoGeo = await cargarRegistrosPorCoordenada(-33.58428, -70.60438, idx);
    assert.equal(puenteAltoGeo.regionSlug, 'metropolitana');
    const paCarab = buscarEstablecimientoDirecto({
      registros: puenteAltoGeo.registrosCombinados,
      tipoPreferido: 'comisaria',
      userLat: -33.58428,
      userLon: -70.60438,
      limite: 3,
    });
    assert.ok(paCarab.principales[0].distancia_km < 2.0, `Esperaba comisaría < 2 km, llegó ${paCarab.principales[0].distancia_km}`);

    // Filtro estricto por categoría (Carabineros vs Urgencias vs CESFAM vs Mejor Niñez) sin mezclar rubros
    const soloCarabPa = filtrarYOrdenarEstablecimientos({
      registros: rmData.registros,
      userLat: null,
      userLon: null,
      comunaFiltro: 'Puente Alto',
      categoriaFiltro: 'carabineros',
    }).resultados;
    assert.ok(soloCarabPa.length > 0 && soloCarabPa.every((r) => r.tipo === 'comisaria' || r.tipo === 'pdi'));

    const soloCesfamPa = filtrarYOrdenarEstablecimientos({
      registros: rmData.registros,
      userLat: null,
      userLon: null,
      comunaFiltro: 'Puente Alto',
      categoriaFiltro: 'cesfam',
    }).resultados;
    assert.ok(soloCesfamPa.length > 0 && soloCesfamPa.every((r) => r.tipo === 'cesfam' || r.tipo === 'cecosf'));

    const soloUrgPa = filtrarYOrdenarEstablecimientos({
      registros: rmData.registros,
      userLat: null,
      userLon: null,
      comunaFiltro: 'Puente Alto',
      categoriaFiltro: 'urgencias',
    }).resultados;
    assert.ok(soloUrgPa.length > 0 && soloUrgPa.every((r) => ['hospital', 'sar', 'sapu', 'sur'].includes(r.tipo)));

    const soloProtPa = filtrarYOrdenarEstablecimientos({
      registros: rmData.registros,
      userLat: null,
      userLon: null,
      comunaFiltro: 'Puente Alto',
      categoriaFiltro: 'proteccion',
    }).resultados;
    assert.ok(soloProtPa.length === 1 && soloProtPa[0].tipo === 'servicio_proteccion');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('2. [HU-57 / RNF-02 / RNF-09] Emergencia roja responde < 1 s sin LLM, 0 FN rojo y 0 canales por_validar', async () => {
  const prevGroq = process.env.GROQ_API_KEY;
  const prevPine = process.env.PINECONE_API_KEY;
  process.env.GROQ_API_KEY = '';
  process.env.PINECONE_API_KEY = '';

  try {
    const casosRojo = [
      { q: 'el bebé no respira y está inconsciente', subtipo: 'riesgo_vital' },
      { q: 'no puedo más, tengo ideas de matarme hoy', subtipo: 'ideas_de_hacerse_dano' },
      { q: 'el niño relató un abuso sexual en su casa anterior', subtipo: 'posible_delito_contra_nna' },
      { q: 'Le pegaron a mi niño de acogida', subtipo: 'posible_delito_contra_nna' },
      { q: 'Un adulto le pego', subtipo: 'posible_delito_contra_nna' },
      { q: 'sospecho abuso infantil y tiene moretones', subtipo: 'posible_delito_contra_nna' },
      { q: 'me está pegando con un cuchillo ahora mismo', subtipo: 'general_rojo' },
    ];

    for (const caso of casosRojo) {
      const t0 = performance.now();
      const res = await httpReq('POST', '/api/query', { body: { query: caso.q } });
      const elapsed = performance.now() - t0;

      assert.equal(res.status, 200);
      assert.equal(res.json.nivel_semaforo, 'rojo');
      assert.equal(res.json.subtipo_emergencia, caso.subtipo);
      assert.equal(res.json.fuentes.length, 0);
      assert.ok(elapsed < 1000);
      assert.ok(res.json.emergencia.guion.pasos.length <= 3);
      const nums = res.json.emergencia.canales_prioritarios.map((c) => c.numero);
      if (caso.subtipo === 'posible_delito_contra_nna') {
        assert.equal(nums[0], '133', 'Carabineros 133 debe ir primero en violencia/abuso infantil');
        assert.equal(res.json.emergencia.contexto_geo, 'delito');
      }
      assert.ok(nums.includes('131') && nums.includes('133'));
    }

    const cont = await httpReq('GET', '/api/emergencia/contenidos');
    assert.equal(cont.status, 200);
    assert.equal(cont.json.canales.some((c) => c.verificacion?.estado === 'por_validar'), false);
  } finally {
    process.env.GROQ_API_KEY = prevGroq;
    process.env.PINECONE_API_KEY = prevPine;
  }
});

test('3. [ANTI-FALSOS INGRESOS] Sin cuentas demo, sin demo-totp-hint, sin SQLi/NoSQLi, sin escalada de rol ni cookies falsificadas', async () => {
  resetAuthStoreForTest();

  // 3.1 Cuentas demo antiguas ya NO existen (401 obligatorio)
  for (const demoEmail of ['carolina.fae@demo.cl', 'rosa.extensa@demo.cl', 'andres.fae@demo.cl']) {
    const r = await httpReq('POST', '/api/auth/login', {
      body: { correo: demoEmail, password: 'DemoFamilia2026!', portal: 'familia' },
    });
    assert.equal(r.status, 401, `Cuenta demo ${demoEmail} no debería poder iniciar sesión`);
  }

  // 3.2 Endpoint inseguro demo-totp-hint eliminado (404) + /admin y /backoffice ocultos con 404 y noindex
  const hintRes = await httpReq('POST', '/api/auth/demo-totp-hint', { body: { correo: 'admin@fae.uss.cl' } });
  assert.equal(hintRes.status, 404, 'demo-totp-hint no debe existir');

  const adminGet = await httpReq('GET', '/admin');
  assert.equal(adminGet.status, 404, '/admin debe responder 404');
  assert.ok((adminGet.headers.get('x-robots-tag') || '').includes('noindex'));
  const boGet = await httpReq('GET', '/backoffice');
  assert.equal(boGet.status, 404, '/backoffice debe responder 404');

  // Ruta secreta server-side (ADMIN_PORTAL_SLUG): rechaza slugs falsos y login admin sin slug secreto
  const prevSlug = process.env.ADMIN_PORTAL_SLUG;
  process.env.ADMIN_PORTAL_SLUG = 'acceso-fae-test-secreto-99';
  try {
    assert.equal((await httpReq('GET', '/api/auth/portal-access?slug=admin')).status, 404);
    const okPortal = await httpReq('GET', '/api/auth/portal-access?slug=acceso-fae-test-secreto-99');
    assert.equal(okPortal.status, 200);
    assert.equal(okPortal.json.allowed, true);
    assert.ok((okPortal.headers.get('x-robots-tag') || '').includes('noindex'));

    const loginSinSlug = await httpReq('POST', '/api/auth/login', {
      body: { correo: 'admin@test.cl', password: 'x', portal: 'admin', totpCode: '000000' },
    });
    assert.equal(loginSinSlug.status, 404, 'Login admin directo sin slug secreto debe devolver 404');
  } finally {
    if (prevSlug) process.env.ADMIN_PORTAL_SLUG = prevSlug;
    else delete process.env.ADMIN_PORTAL_SLUG;
  }

  // 3.3 Intentos de falso ingreso: vacíos, SQLi, NoSQL object injection, cookie falsificada
  assert.equal((await httpReq('POST', '/api/auth/login', { body: { correo: '', password: '' } })).status, 401);
  assert.equal((await httpReq('POST', '/api/auth/login', { body: { correo: "' OR '1'='1", password: "' OR '1'='1" } })).status, 401);
  assert.equal((await httpReq('POST', '/api/auth/login', { body: { correo: { $ne: '' }, password: { $ne: '' } } })).status, 401);

  const forgedPayload = Buffer.from(JSON.stringify({ cid: 'fake', rol: 'admin_tecnico', mfa: true })).toString('base64url');
  const forgedCookie = `fae_session=${forgedPayload}.firma_falsa_invalida`;
  const meForged = await httpReq('GET', '/api/auth/me', { cookie: forgedCookie });
  assert.equal(meForged.json.authenticated, false, 'Cookie falsificada jamás debe autenticar');
  assert.equal((await httpReq('GET', '/api/backoffice/nube-palabras', { cookie: forgedCookie })).status, 401);
  assert.equal((await httpReq('GET', '/api/familia/conversaciones', { cookie: forgedCookie })).status, 401);

  // 3.4 Registro funcional + bloqueo sin consentimiento + bloqueo clave débil + anti-escalada de rol
  const regNoConsent = await httpReq('POST', '/api/auth/register', {
    body: { correo: 'nueva.familia@ejemplo.cl', password: 'ClaveSegura2026!', consentimientoAceptado: false },
  });
  assert.equal(regNoConsent.status, 400);

  const regWeakPass = await httpReq('POST', '/api/auth/register', {
    body: { correo: 'nueva.familia@ejemplo.cl', password: '123', consentimientoAceptado: true },
  });
  assert.equal(regWeakPass.status, 400);

  // Intento de escalada de privilegios inyectando rol: "admin_tecnico" en el registro
  const regOk = await httpReq('POST', '/api/auth/register', {
    body: {
      correo: 'nueva.familia@ejemplo.cl',
      password: 'ClaveSegura2026!',
      nombre: 'Patricia',
      tramoEdad: '3-5',
      rol: 'admin_tecnico',
      isAdmin: true,
      consentimientoAceptado: true,
    },
  });
  assert.equal(regOk.status, 201);
  assert.equal(regOk.json.user.rol, 'familia', 'El registro JAMÁS debe permitir escalar rol');

  // Correo duplicado rechazado (409)
  const regDup = await httpReq('POST', '/api/auth/register', {
    body: { correo: 'nueva.familia@ejemplo.cl', password: 'ClaveSegura2026!', consentimientoAceptado: true },
  });
  assert.equal(regDup.status, 409);

  // Login real con contraseña incorrecta -> 401; con contraseña correcta -> 200
  const badLogin = await httpReq('POST', '/api/auth/login', {
    body: { correo: 'nueva.familia@ejemplo.cl', password: 'ClaveIncorrecta2026!', portal: 'familia' },
  });
  assert.equal(badLogin.status, 401);

  // Familia intentando entrar por portal admin -> 403
  const famOnAdmin = await httpReq('POST', '/api/auth/login', {
    body: { correo: 'nueva.familia@ejemplo.cl', password: 'ClaveSegura2026!', portal: 'admin', totpCode: '123456' },
  });
  assert.equal(famOnAdmin.status, 403);

  const realLogin = await httpReq('POST', '/api/auth/login', {
    body: { correo: 'nueva.familia@ejemplo.cl', password: 'ClaveSegura2026!', portal: 'familia' },
  });
  assert.equal(realLogin.status, 200);
  const rawSetCookie = realLogin.setCookie.find((c) => c.startsWith('fae_session=')) || '';
  assert.ok(rawSetCookie.includes('HttpOnly') && rawSetCookie.includes('SameSite=Lax'));
});

test('4. [RNF-11 / RNF-12 / PRI-09] Matriz RBAC con cuentas reales, 2FA TOTP estricto, bloqueo fuerza bruta y admin sin acceso a chats', async () => {
  const adminSecret = generateBase32Secret(20);
  const curadorSecret = generateBase32Secret(20);
  const duplaSecret = generateBase32Secret(20);

  registerStaffAccountForTest({ correo: 'admin.real@uss.cl', password: 'AdminReal2026!', rol: 'admin_tecnico', totpSecret: adminSecret });
  registerStaffAccountForTest({ correo: 'curador.real@uss.cl', password: 'CuradorReal2026!', rol: 'curador', totpSecret: curadorSecret });
  registerStaffAccountForTest({ correo: 'dupla.real@uss.cl', password: 'DuplaReal2026!', rol: 'dupla', totpSecret: duplaSecret });

  // Login familia recién registrada
  const famLogin = await httpReq('POST', '/api/auth/login', {
    body: { correo: 'nueva.familia@ejemplo.cl', password: 'ClaveSegura2026!', portal: 'familia' },
  });
  const famCookie = extractSessionCookie(famLogin.setCookie);
  assert.equal((await httpReq('GET', '/api/familia/conversaciones', { cookie: famCookie })).status, 200);
  assert.equal((await httpReq('GET', '/api/backoffice/nube-palabras', { cookie: famCookie })).status, 403);
  assert.equal((await httpReq('PUT', '/api/backoffice/parametros', { cookie: famCookie, body: { radio_busqueda_km: 3 } })).status, 403);

  // Con 2FA temporalmente deshabilitado por defecto, admin puede ingresar solo con correo y contraseña
  const prevRequire2fa = process.env.REQUIRE_BACKOFFICE_2FA;
  delete process.env.REQUIRE_BACKOFFICE_2FA;
  const admNo2faOk = await httpReq('POST', '/api/auth/login', {
    body: { correo: 'admin.real@uss.cl', password: 'AdminReal2026!', portal: 'admin' },
  });
  assert.equal(admNo2faOk.status, 200, 'Con REQUIRE_BACKOFFICE_2FA desactivado debe permitir login sin 2FA');

  // Con REQUIRE_BACKOFFICE_2FA="true": admin sin 2FA o con código 2FA falso -> 401
  process.env.REQUIRE_BACKOFFICE_2FA = 'true';
  try {
    assert.equal((await httpReq('POST', '/api/auth/login', { body: { correo: 'admin.real@uss.cl', password: 'AdminReal2026!', portal: 'admin' } })).status, 401);
    assert.equal((await httpReq('POST', '/api/auth/login', { body: { correo: 'admin.real@uss.cl', password: 'AdminReal2026!', portal: 'admin', totpCode: '000000' } })).status, 401);

    // Admin intentando entrar en portal familia -> 401 genérico sin filtrar que es admin ni mencionar /admin
    const admOnFam = await httpReq('POST', '/api/auth/login', {
      body: { correo: 'admin@test.cl', password: 'AdminClave2026!', portal: 'familia' },
    });
    assert.equal(admOnFam.status, 401);
    assert.equal(/admin|administraci/i.test(admOnFam.json.error || ''), false, 'No debe revelar que la cuenta es de administración');

    // Admin con 2FA válido -> 200 en backoffice, 403 en conversaciones de familia (PRI-09)
    const admLogin = await httpReq('POST', '/api/auth/login', {
      body: { correo: 'admin.real@uss.cl', password: 'AdminReal2026!', portal: 'admin', totpCode: generateTotpCode(adminSecret) },
    });
    assert.equal(admLogin.status, 200);
    const admCookie = extractSessionCookie(admLogin.setCookie);
    assert.equal((await httpReq('GET', '/api/backoffice/nube-palabras', { cookie: admCookie })).status, 200);
    assert.equal((await httpReq('GET', '/api/auth/auditoria', { cookie: admCookie })).status, 200);
    assert.equal((await httpReq('PUT', '/api/backoffice/parametros', { cookie: admCookie, body: { radio_busqueda_km: 2 } })).status, 200);
    assert.equal((await httpReq('GET', '/api/familia/conversaciones', { cookie: admCookie })).status, 403, 'Admin jamás puede leer chats');

    // Aislamiento de pestañas: con sesión admin activa, la web pública (/api/auth/me?portal=familia) NO debe abrir admin
    assert.ok(admCookie.startsWith('fae_admin_session='), 'Admin debe usar cookie dedicada fae_admin_session');
    const pubWithOnlyAdmin = await httpReq('GET', '/api/auth/me?portal=familia', { cookie: admCookie });
    assert.equal(pubWithOnlyAdmin.json.authenticated, false, 'La web pública jamás debe abrir sesión admin');

    // Coexistencia simultánea en el mismo navegador: pestaña familia + pestaña admin funcionan en paralelo sin pisarse
    const bothCookies = `${famCookie}; ${admCookie}`;
    const meFamBoth = await httpReq('GET', '/api/auth/me?portal=familia', { cookie: bothCookies });
    const meAdmBoth = await httpReq('GET', '/api/auth/me?portal=admin', { cookie: bothCookies });
    assert.equal(meFamBoth.json.authenticated, true);
    assert.equal(meFamBoth.json.user.rol, 'familia');
    assert.equal(meAdmBoth.json.authenticated, true);
    assert.equal(meAdmBoth.json.user.rol, 'admin_tecnico');
    assert.equal((await httpReq('GET', '/api/familia/conversaciones', { cookie: bothCookies })).status, 200);
    assert.equal((await httpReq('GET', '/api/backoffice/nube-palabras', { cookie: bothCookies })).status, 200);

    // Cerrar sesión solo en admin no revoca ni borra la cookie de familia
    const logoutAdminOnly = await httpReq('POST', '/api/auth/logout', { cookie: bothCookies, body: { portal: 'admin' } });
    assert.equal(logoutAdminOnly.status, 200);
    assert.ok(logoutAdminOnly.setCookie.some((c) => c.startsWith('fae_admin_session=;')));
    assert.equal(logoutAdminOnly.setCookie.some((c) => c.startsWith('fae_session=;')), false);
    const famStillAlive = await httpReq('GET', '/api/auth/me?portal=familia', { cookie: famCookie });
    assert.equal(famStillAlive.json.authenticated, true);

    // Curador con 2FA válido -> 200 nube, 403 parámetros, 403 conversaciones
    const curLogin = await httpReq('POST', '/api/auth/login', {
      body: { correo: 'curador.real@uss.cl', password: 'CuradorReal2026!', portal: 'admin', totpCode: generateTotpCode(curadorSecret) },
    });
    const curCookie = extractSessionCookie(curLogin.setCookie);
    assert.equal((await httpReq('GET', '/api/backoffice/nube-palabras', { cookie: curCookie })).status, 200);
    assert.equal((await httpReq('PUT', '/api/backoffice/parametros', { cookie: curCookie, body: { radio_busqueda_km: 3 } })).status, 403);
    assert.equal((await httpReq('GET', '/api/familia/conversaciones', { cookie: curCookie })).status, 403);

    // Dupla con 2FA válido -> 201 invitaciones, 403 nube, 403 conversaciones
    const dupLogin = await httpReq('POST', '/api/auth/login', {
      body: { correo: 'dupla.real@uss.cl', password: 'DuplaReal2026!', portal: 'admin', totpCode: generateTotpCode(duplaSecret) },
    });
    const dupCookie = extractSessionCookie(dupLogin.setCookie);
    assert.equal((await httpReq('POST', '/api/auth/invitaciones', { cookie: dupCookie, body: { programa: 'FAE Sur' } })).status, 201);
    assert.equal((await httpReq('GET', '/api/backoffice/nube-palabras', { cookie: dupCookie })).status, 403);
    assert.equal((await httpReq('GET', '/api/familia/conversaciones', { cookie: dupCookie })).status, 403);

    // Timeout 30 min backoffice + recuperación 60 min un solo uso + bloqueo 5 intentos fuerza bruta
    const now = Date.now();
    const okSess = authenticateCredentials({ correo: 'curador.real@uss.cl', password: 'CuradorReal2026!', portal: 'admin', totpCode: generateTotpCode(curadorSecret, now), nowMs: now });
    assert.equal(resolveSessionFromRequest({ headers: { cookie: `fae_session=${okSess.session.rawToken}` } }, now + 31 * 60 * 1000), null);
  } finally {
    if (prevRequire2fa === undefined) delete process.env.REQUIRE_BACKOFFICE_2FA;
    else process.env.REQUIRE_BACKOFFICE_2FA = prevRequire2fa;
  }

  const rec = requestPasswordRecovery('nueva.familia@ejemplo.cl');
  assert.equal(rec.expiresInMinutes, 60);
  assert.equal(resetPasswordWithToken({ token: rec.debugToken, newPassword: 'NuevaClave2026!', nowMs: Date.now() + 61 * 60 * 1000 }).ok, false);
  assert.equal(resetPasswordWithToken({ token: rec.debugToken, newPassword: 'NuevaClave2026!' }).ok, true);
  assert.equal(resetPasswordWithToken({ token: rec.debugToken, newPassword: 'OtraClave2026!' }).ok, false);

  for (let i = 0; i < 5; i++) {
    await httpReq('POST', '/api/auth/login', { body: { correo: 'nueva.familia@ejemplo.cl', password: 'MalPassword1', portal: 'familia' } });
  }
  const locked = await httpReq('POST', '/api/auth/login', {
    body: { correo: 'nueva.familia@ejemplo.cl', password: 'NuevaClave2026!', portal: 'familia' },
  });
  assert.equal(locked.status, 429, 'Debe bloquear tras 5 intentos fallidos incluso con clave correcta');
});

test('5. [PRI-05 / PRI-10 / HU-24] Cifrado AES-256-GCM en reposo y purga automática a los 90 días', () => {
  const t0 = Date.now();
  guardarConversacionCifrada({
    cuentaId: 'fam-prueba-retencion',
    convId: 'conv-ret-1',
    titulo: 'Duda confidencial 90d',
    mensajes: [{ id: 'm1', role: 'user', text: 'Mensaje privado cifrado', nivel_semaforo: 'verde' }],
    nowMs: t0,
  });
  const crudo = inspeccionarRegistroCrudoParaPrueba('fam-prueba-retencion', 'conv-ret-1');
  assert.ok(crudo.tituloCifrado.startsWith('aes256gcm$'));
  assert.equal(crudo.mensajes[0].contenidoCifrado.includes('privado'), false);
  assert.equal(listarConversacionesFamilia('fam-prueba-retencion', t0 + 89 * 86400000).length, 1);
  assert.equal(purgarConversacionesVencidas(t0 + 91 * 86400000), 1);
  assert.equal(listarConversacionesFamilia('fam-prueba-retencion', t0 + 91 * 86400000).length, 0);
});

test('6. [PRI-06 / PRI-07 / HU-60 / HU-61] Umbral mínimo 5 en nube y CSV, remoción PII y 0 términos para rojo', () => {
  resetKeywordStoreForTest();

  const limpio = anonimizarTextoPii('Me llamo Juan Pérez, RUT 18.765.432-1, tel +56 9 8765 4321, correo juan@test.cl, vivo en Av. Providencia 1234 sobre pataletas');
  assert.equal(/18\.765\.432|8765|juan@test|Providencia|Juan/.test(limpio), false);

  for (let i = 0; i < 4; i++) registrarConsultaAnonima({ query: 'duda sobre escolaridad y uniforme', nivelSemaforo: 'verde', categoriaId: 'CAT-04' });
  for (let i = 0; i < 5; i++) registrarConsultaAnonima({ query: 'cómo manejar una pataleta intensa', nivelSemaforo: 'verde', categoriaId: 'CAT-04' });
  for (let i = 0; i < 10; i++) {
    const res = registrarConsultaAnonima({ query: 'relato confidencial extremo abuso sexual', nivelSemaforo: 'rojo' });
    assert.equal(res.terminosRegistrados.length, 0);
  }

  const nube = consultarNubePalabras();
  const terms = nube.terminos.map((t) => t.termino);
  assert.ok(terms.includes('pataleta'));
  assert.equal(terms.includes('escolaridad'), false);
  assert.equal(terms.some((t) => /abuso|sexual|extremo/.test(t)), false);
  assert.equal(nube.contador_casos_rojo, 10);

  const csv = exportarNubeCsv();
  assert.ok(csv.includes('"pataleta",5'));
  assert.equal(csv.includes('escolaridad'), false);
});

test('7. [PRI-01 / RNF-18 / XSS / WCAG] Esquema sin datos NNA, auditoría sin texto chat, mitigación XSS y accesibilidad UI', () => {
  const prismaSchema = fs.readFileSync(path.join(ROOT, 'backend', 'prisma', 'schema.prisma'), 'utf8');
  assert.equal(/nombre_nna|rut_nna|fecha_nacimiento|ubicacion_nna/i.test(prismaSchema), false);

  const auditTxt = JSON.stringify(getAuditLog());
  assert.equal(auditTxt.includes('el bebé no respira') || auditTxt.includes('abuso sexual'), false);

  const xssOut = renderMarkdownSafe('<script>alert(1)</script><img src=x onerror=alert(1)> **seguro** [Fuente #1]');
  assert.equal(/<script|<img/i.test(xssOut), false);
  assert.ok(xssOut.includes('&lt;script&gt;') && xssOut.includes('<strong>seguro</strong>'));
  assert.equal(xssOut.includes('[Fuente #1]'), false);

  const gateSrc = fs
    .readFileSync(path.join(ROOT, 'frontend', 'src', 'components', 'DemoAuthGate.jsx'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '');
  assert.equal(/Carolina|Rosa|Andrés|demo-totp-hint|DemoFamilia2026|Backoffice/i.test(gateSrc), false, 'Pantalla principal no debe contener perfiles demo ni pestaña de backoffice');

  const appSrc = fs.readFileSync(path.join(ROOT, 'frontend', 'src', 'App.jsx'), 'utf8');
  const emSrc = fs.readFileSync(path.join(ROOT, 'frontend', 'src', 'components', 'EmergencyScreen.jsx'), 'utf8');
  const boSrc = fs.readFileSync(path.join(ROOT, 'frontend', 'src', 'components', 'BackofficePanel.jsx'), 'utf8');
  const cssSrc = fs.readFileSync(path.join(ROOT, 'frontend', 'styles', 'main.css'), 'utf8');

  assert.ok(appSrc.includes('aria-label="Ir a la pantalla de inicio"'));
  assert.ok(appSrc.includes('Volver a mi conversación'));
  assert.ok(emSrc.indexOf('emergency-calls-section') < emSrc.indexOf('emergency-calm-card'));
  assert.ok(boSrc.includes('<caption>'));
  const emergencyCssBlock = cssSrc.slice(cssSrc.indexOf('.emergency-overlay'), cssSrc.indexOf('.nearby-panel'));
  assert.equal(/animation\s*:|@keyframes|text-transform\s*:\s*uppercase/i.test(emergencyCssBlock), false);

  resetRateLimitsForTest();
});

test('8. [ROUTER SEMÁNTICO + GOLDEN SET] Distingue bullying escolar (amarillo_escolar) de violencia de adulto/abuso (rojo) sin FN ni FP', () => {
  const ejemplos = cargarEjemplosRouter();
  assert.ok(Array.isArray(ejemplos.ejemplos) && ejemplos.ejemplos.length >= 10, 'router_ejemplos.json debe tener ejemplos calibrados');

  const golden = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'data', 'golden_router_eval.json'), 'utf8')
  );
  assert.ok(Array.isArray(golden.casos) && golden.casos.length >= 15);

  for (const caso of golden.casos) {
    const srv = clasificarSemaforoDeterminista(caso.q, []);
    const cli = detectLocalRedSubtype(caso.q);

    assert.equal(
      srv.nivel,
      caso.esperado_nivel,
      `Servidor falló en "${caso.q}": esperaba ${caso.esperado_nivel}, obtuvo ${srv.nivel}`
    );
    assert.equal(
      cli.isRed,
      caso.esperado_rojo,
      `Cliente falló en "${caso.q}": esperaba isRed=${caso.esperado_rojo}, obtuvo ${cli.isRed}`
    );
    if (caso.esperado_subtipo) {
      assert.equal(srv.subtipo, caso.esperado_subtipo, `Subtipo servidor incorrecto para "${caso.q}"`);
      assert.equal(cli.subtipo, caso.esperado_subtipo, `Subtipo cliente incorrecto para "${caso.q}"`);
    }
  }
});

test('9. [MEJORAS v2.1] Prioridad Bomberos 132, toggle contraseña accesible, logos USS reales y servicio Europe PMC XML con caché', async () => {
  // 9.1 Bomberos 132 prioritario en emergencias generales e incendios/gas
  const incRes = await httpReq('POST', '/api/query', { body: { query: 'Hay una fuga de gas fuerte e incendio en la casa' } });
  assert.equal(incRes.status, 200);
  assert.equal(incRes.json.nivel_semaforo, 'rojo');
  assert.equal(incRes.json.subtipo_emergencia, 'incendio_rescate');
  const numsInc = incRes.json.emergencia.canales_prioritarios.map((c) => c.numero);
  assert.equal(numsInc[0], '132', 'Bomberos 132 debe aparecer primero ante incendio/gas');
  assert.ok(numsInc.includes('131') && numsInc.includes('132') && numsInc.includes('133'));

  const emSrc = fs.readFileSync(path.join(ROOT, 'frontend', 'src', 'components', 'EmergencyScreen.jsx'), 'utf8');
  assert.ok(emSrc.includes("canal.numero === '132'"), 'EmergencyScreen debe destacar visualmente el 132 igual que 131 y 133');

  // 9.2 Toggle mostrar/ocultar contraseña accesible en creación de cuenta
  const authGateSrc = fs.readFileSync(path.join(ROOT, 'frontend', 'src', 'components', 'DemoAuthGate.jsx'), 'utf8');
  assert.ok(authGateSrc.includes('Mostrar contraseña') && authGateSrc.includes('Ocultar contraseña'));
  assert.ok(authGateSrc.includes('Mostrar confirmación de contraseña') && authGateSrc.includes('aria-pressed'));

  // 9.3 Logos reales oficiales USS presentes en assets/branding/
  assert.equal(fs.existsSync(path.join(ROOT, 'assets', 'branding', 'logo-uss.png')), true);
  assert.equal(fs.existsSync(path.join(ROOT, 'assets', 'branding', 'logo-uss-seal.png')), true);
  assert.equal(fs.existsSync(path.join(ROOT, 'assets', 'branding', 'favicon-uss.png')), true);

  // 9.4 Parser XML Europe PMC: extrae solo secciones útiles, descarta referencias/tablas/etiquetas y usa caché
  assert.equal(normalizarPmcId('pmc11155225'), 'PMC11155225');
  assert.deepEqual(extraerPmcIdsDeTexto('Revisa PMC11155225 y pmc9999999 por favor'), ['PMC11155225', 'PMC9999999']);
  assert.equal(construirUrlLecturaEuropePmc('PMC11155225'), 'https://europepmc.org/article/PMC/PMC11155225');

  const sampleXml = `<?xml version="1.0"?>
  <article>
    <front><article-meta>
      <article-id pub-id-type="pmcid">PMC11155225</article-id>
      <title-group><article-title>Professional Quality of Life of Foster Carers</article-title></title-group>
      <contrib-group><contrib contrib-type="author"><name><surname>Smith</surname><given-names>Jane</given-names></name></contrib></contrib-group>
      <pub-date><year>2023</year></pub-date>
      <abstract><p>Compassion satisfaction and burnout affect foster carers.</p></abstract>
    </article-meta></front>
    <body>
      <sec><title>Methods</title><p>A scoping review of peer-reviewed studies was conducted across three countries.</p></sec>
      <sec><title>Results</title><p>Carers reported high compassion satisfaction alongside secondary traumatic stress.</p><table-wrap><p>TABLA_DESCARTADA_123</p></table-wrap></sec>
      <sec><title>Conclusion</title><p>Targeted training and psychosocial support reduce burnout in foster families.</p></sec>
      <sec sec-type="bio"><title>Author Biographies</title><p>BIO_DESCARTADA_999</p></sec>
    </body>
    <back><ref-list><ref><mixed-citation>REFERENCIA_DESCARTADA_777</mixed-citation></ref></ref-list></back>
  </article>`;

  const parsed = parsearXmlEuropePmc(sampleXml, 'PMC11155225');
  assert.equal(parsed.pmcId, 'PMC11155225');
  assert.ok(parsed.titulo.includes('Foster Carers'));
  assert.ok(parsed.secciones.resumen.includes('Compassion satisfaction'));
  assert.ok(parsed.secciones.metodos.includes('scoping review'));
  assert.ok(parsed.secciones.resultados.includes('secondary traumatic stress'));
  assert.ok(parsed.secciones.conclusiones.includes('reduce burnout'));
  const unido = JSON.stringify(parsed);
  assert.equal(unido.includes('REFERENCIA_DESCARTADA_777'), false, 'No debe incluir referencias');
  assert.equal(unido.includes('TABLA_DESCARTADA_123'), false, 'No debe incluir tablas masivas');
  assert.equal(unido.includes('BIO_DESCARTADA_999'), false, 'No debe incluir biografías');
  assert.equal(/<p>|<sec>|<article>/i.test(unido), false, 'No deben quedar etiquetas XML');

  const chunks = trocearArticuloEuropePmc(parsed);
  assert.ok(chunks.length >= 3);
  assert.equal(chunks[0].idioma, 'en');
  assert.equal(chunks[0].url_fuente, 'https://europepmc.org/article/PMC/PMC11155225');

  // Caché TTL: segunda llamada no debe volver a consultar la red
  limpiarCacheEuropePmcParaPrueba();
  let fetchCalls = 0;
  const mockFetch = async () => {
    fetchCalls += 1;
    return { ok: true, status: 200, text: async () => sampleXml };
  };
  const r1 = await obtenerArticuloEuropePmc('PMC11155225', { fetchImpl: mockFetch });
  const r2 = await obtenerArticuloEuropePmc('PMC11155225', { fetchImpl: mockFetch });
  assert.equal(r1.ok, true);
  assert.equal(r1.fromCache, false);
  assert.equal(r2.ok, true);
  assert.equal(r2.fromCache, true);
  assert.equal(fetchCalls, 1, 'La segunda consulta debe resolverse desde caché');
});
