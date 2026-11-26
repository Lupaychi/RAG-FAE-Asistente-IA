import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

dotenv.config({ path: path.join(ROOT_DIR, '.env') });

const SEED_PATH = path.join(ROOT_DIR, 'data', 'contenidos_emergencia.json');

const CANALES_POR_GUION = {
  general_rojo: ['carabineros-133', 'samu-131', 'fono-ninos-147'],
  riesgo_vital: ['samu-131', 'carabineros-133'],
  posible_delito_contra_nna: ['fono-ninos-147', 'pdi-134', 'carabineros-133'],
  ideas_de_hacerse_dano: ['prevencion-suicidio-4141', 'samu-131'],
};

export function cargarYValidarSemilla(seedPath = SEED_PATH) {
  const raw = fs.readFileSync(seedPath, 'utf8');
  const data = JSON.parse(raw);

  const estadosValidos = new Set(data._meta?.estados_verificacion || []);
  const errores = [];

  if (!Array.isArray(data.tipos_establecimiento) || data.tipos_establecimiento.length === 0) {
    errores.push('tipos_establecimiento está vacío o ausente.');
  }
  if (!Array.isArray(data.canales_nacionales) || data.canales_nacionales.length === 0) {
    errores.push('canales_nacionales está vacío o ausente.');
  }
  for (const c of data.canales_nacionales || []) {
    if (!c.id || !c.nombre || !c.numero) {
      errores.push(`Canal incompleto: ${JSON.stringify(c)}`);
    }
    if (!estadosValidos.has(c.verificacion?.estado)) {
      errores.push(`Estado de verificación inválido en canal ${c.id}: ${c.verificacion?.estado}`);
    }
  }
  for (const key of ['general_rojo', 'riesgo_vital', 'posible_delito_contra_nna', 'ideas_de_hacerse_dano']) {
    const g = data.guiones_contencion?.[key];
    if (!g || !g.titulo || !g.texto || !Array.isArray(g.pasos) || g.pasos.length === 0 || g.pasos.length > 3) {
      errores.push(`Guion inválido o con más de 3 pasos: ${key}`);
    }
  }
  if (!Array.isArray(data.establecimientos?.registros)) {
    errores.push('establecimientos.registros debe ser un arreglo.');
  }
  if (errores.length > 0) {
    throw new Error(`Validación de contenidos_emergencia.json fallida:\n- ${errores.join('\n- ')}`);
  }
  return data;
}

async function run() {
  const dryRun = process.argv.includes('--dry-run') || !process.env.DATABASE_URL?.trim();
  const data = cargarYValidarSemilla();

  const resumen = {
    tipos_establecimiento: data.tipos_establecimiento.length,
    canales_nacionales: data.canales_nacionales.length,
    canales_por_validar: (data.canales_por_validar || []).length,
    guiones_contencion: Object.keys(data.guiones_contencion).filter((k) => !k.startsWith('_')).length,
    establecimientos_registros: data.establecimientos.registros.length,
    radio_busqueda_km_por_defecto: data._meta.radio_busqueda_km_por_defecto,
  };

  if (dryRun) {
    console.log('[seed_emergencia] Validación completada en modo dry-run (sin DATABASE_URL o con --dry-run):');
    console.log(JSON.stringify(resumen, null, 2));
    return;
  }

  const { PrismaClient } = await import('@prisma/client');
  const prisma = new PrismaClient();
  try {
    // 1. Tipos de establecimiento
    for (const t of data.tipos_establecimiento) {
      await prisma.tipoEstablecimiento.upsert({
        where: { id: t.id },
        update: {
          nombre: t.nombre,
          nivelesSemaforo: t.nivel_semaforo || [],
          atiendeUrgenciaVital: Boolean(t.atiende_urgencia_vital),
          nota: t.nota || null,
        },
        create: {
          id: t.id,
          nombre: t.nombre,
          nivelesSemaforo: t.nivel_semaforo || [],
          atiendeUrgenciaVital: Boolean(t.atiende_urgencia_vital),
          nota: t.nota || null,
        },
      });
    }

    // 2. Canales nacionales verificados / secundarios
    for (const c of data.canales_nacionales) {
      await prisma.canalDerivacion.upsert({
        where: { codigo: c.id },
        update: {
          nombre: c.nombre,
          telefono: c.numero,
          alcance: 'nacional',
          tipoCanal: c.niveles_semaforo?.includes('rojo') ? 'emergencia' : 'orientacion',
          descripcionSimple: c.descripcion,
          horario: c.horario,
          gratuito: Boolean(c.gratuito),
          nivelesSemaforo: c.niveles_semaforo || [],
          usoRecomendado: c.uso_recomendado || null,
          estadoVerificacion: c.verificacion.estado,
          fuenteVerificacion: c.verificacion.fuente || null,
          notaVerificacion: c.verificacion.nota || null,
          ordenPrioridad: c.prioridad_orden,
          activo: c.verificacion.estado !== 'por_validar',
        },
        create: {
          codigo: c.id,
          nombre: c.nombre,
          telefono: c.numero,
          alcance: 'nacional',
          tipoCanal: c.niveles_semaforo?.includes('rojo') ? 'emergencia' : 'orientacion',
          descripcionSimple: c.descripcion,
          horario: c.horario,
          gratuito: Boolean(c.gratuito),
          nivelesSemaforo: c.niveles_semaforo || [],
          usoRecomendado: c.uso_recomendado || null,
          estadoVerificacion: c.verificacion.estado,
          fuenteVerificacion: c.verificacion.fuente || null,
          notaVerificacion: c.verificacion.nota || null,
          ordenPrioridad: c.prioridad_orden,
          activo: c.verificacion.estado !== 'por_validar',
        },
      });
    }

    // 3. Canales pendientes de validar (se cargan con estado 'por_validar' y activo = false; jamás visibles a familias)
    for (let i = 0; i < (data.canales_por_validar || []).length; i++) {
      const p = data.canales_por_validar[i];
      const codigo = `por-validar-${i + 1}`;
      await prisma.canalDerivacion.upsert({
        where: { codigo },
        update: {
          nombre: p.nombre,
          descripcionSimple: p.motivo,
          horario: 'por_confirmar',
          estadoVerificacion: 'por_validar',
          activo: false,
        },
        create: {
          codigo,
          nombre: p.nombre,
          alcance: 'nacional',
          tipoCanal: 'pendiente',
          descripcionSimple: p.motivo,
          horario: 'por_confirmar',
          estadoVerificacion: 'por_validar',
          ordenPrioridad: 200 + i,
          activo: false,
        },
      });
    }

    // 4. Guiones de contención fijos
    for (const [codigo, g] of Object.entries(data.guiones_contencion)) {
      if (codigo.startsWith('_')) continue;
      await prisma.guionContencion.upsert({
        where: { codigo },
        update: {
          titulo: g.titulo,
          texto: g.texto,
          pasosJson: g.pasos,
          canalesIds: CANALES_POR_GUION[codigo] || ['carabineros-133', 'samu-131'],
          activo: true,
        },
        create: {
          codigo,
          titulo: g.titulo,
          texto: g.texto,
          pasosJson: g.pasos,
          canalesIds: CANALES_POR_GUION[codigo] || ['carabineros-133', 'samu-131'],
          activo: true,
        },
      });
    }

    // 5. Parámetros del sistema por defecto
    const parametrosDefault = [
      {
        clave: 'radio_busqueda_km',
        valor: String(data._meta.radio_busqueda_km_por_defecto ?? 2),
        descripcion: 'Radio de búsqueda local en kilómetros para establecimientos cercanos (HU-55, HU-48)',
      },
      {
        clave: 'retencion_conversaciones_dias',
        valor: '90',
        descripcion: 'Días de retención máxima de conversaciones guardadas en modo familia (PRI-05, HU-24)',
      },
      {
        clave: 'umbral_minimo_nube',
        valor: '5',
        descripcion: 'Umbral mínimo de consultas agregadas para mostrar un término en la nube (PRI-07, HU-61)',
      },
    ];
    for (const param of parametrosDefault) {
      await prisma.parametroSistema.upsert({
        where: { clave: param.clave },
        update: {},
        create: param,
      });
    }

    console.log('[seed_emergencia] Carga inicial en PostgreSQL completada con éxito:', JSON.stringify(resumen));
  } finally {
    await prisma.$disconnect();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  run().catch((err) => {
    console.error('[seed_emergencia] Error:', err.message);
    process.exit(1);
  });
}
