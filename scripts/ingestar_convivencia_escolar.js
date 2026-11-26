/**
 * Ingesta de normativa oficial chilena de Convivencia Escolar y Maltrato entre Estudiantes
 * (Ley N.° 20.536 sobre Violencia Escolar — BCN, y Superintendencia de Educación de Chile)
 * en el índice Pinecone del Asistente FAE Chile.
 *
 * Uso: node scripts/ingestar_convivencia_escolar.js
 */
import 'dotenv/config';
import { config } from '../backend/src/config.js';

const PINECONE_API_VERSION = '2026-07';

const REGISTROS_OFICIALES = [
  {
    _id: 'OFICIAL-CL-CONVIVENCIA-ESCOLAR-01',
    id_fuente: 'OFICIAL-CL-LEY-20536',
    categoria_id: 'CAT-05',
    seccion: 'Convivencia escolar y acoso entre pares (Ley 20.536)',
    fuente: 'Ley N.° 20.536 sobre Violencia Escolar (BCN Chile)',
    titulo: 'Ley N.° 20.536 sobre Violencia Escolar — Protocolos y Encargado de Convivencia Escolar',
    autores: 'Biblioteca del Congreso Nacional de Chile / Ministerio de Educación',
    anio: '2011',
    url_fuente: 'https://www.bcn.cl/leychile/navegar?idNorma=1030087',
    nivel_contenido: 'normativa_oficial_chile',
    tipo_documento: 'Ley de la República de Chile',
    idioma: 'es',
    pagina_o_articulo: 'Artículos 16 A–16 E, LGE',
    chunk_text:
      'En Chile, la Ley N.° 20.536 sobre Violencia Escolar define el acoso escolar (bullying) como toda acción u omisión constitutiva de agresión u hostigamiento reiterado, realizada fuera o dentro del establecimiento educacional por estudiantes que atenten contra otro estudiante, provocándole maltrato, humillación o temor fundado. Todos los colegios, escuelas, liceos y jardines reconocidos por el Estado están obligados a contar con un Reglamento Interno, un Protocolo de Actuación frente a situaciones de maltrato o violencia escolar y un Encargado de Convivencia Escolar. Cuando a un niño o niña de acogida le pegan o lo molestan compañeros en el colegio, el primer paso formal es informar por escrito a la dirección o al Encargado de Convivencia Escolar para activar el protocolo interno y exigir medidas concretas de protección y acompañamiento pedagógico. La misma ley establece que si la violencia física o psicológica es ejercida por un ADULTO de la comunidad educativa (profesor, inspector, director o asistente), reviste especial gravedad y obliga a denunciar de inmediato a las autoridades competentes.',
  },
  {
    _id: 'OFICIAL-CL-SUPEREDUC-DENUNCIA-02',
    id_fuente: 'OFICIAL-CL-SUPEREDUC',
    categoria_id: 'CAT-05',
    seccion: 'Denuncias ante Superintendencia de Educación por maltrato escolar',
    fuente: 'Superintendencia de Educación de Chile (Supereduc)',
    titulo: 'Cómo denunciar maltrato o acoso escolar cuando el establecimiento no activa el protocolo',
    autores: 'Superintendencia de Educación, Gobierno de Chile',
    anio: '2025',
    url_fuente: 'https://denuncias.supereduc.cl/',
    nivel_contenido: 'guia_oficial_chile',
    tipo_documento: 'Guía oficial de atención ciudadana',
    idioma: 'es',
    pagina_o_articulo: 'Portal de Denuncias Supereduc',
    chunk_text:
      'Qué hacer si a un niño o niña le están pegando compañeros en el colegio y el establecimiento no actúa o no activa su protocolo de convivencia escolar en Chile: 1) Primero deja constancia formal por escrito (correo electrónico o carta firmada con fecha) dirigida al director/a y al Encargado de Convivencia Escolar, detallando fechas, hechos y solicitando activación del protocolo de maltrato entre estudiantes y resguardo en recreos y salas. 2) Guarda todos los respaldos (correos enviados, respuestas del colegio, cuaderno de comunicaciones o certificados médicos si hubo atención en CESFAM). 3) Informa de inmediato a tu dupla psicosocial del programa FAE para que te acompañe en las reuniones con el colegio y coordine apoyo emocional. 4) Si el establecimiento no activa el protocolo, actúa con negligencia o no protege al estudiante, puedes ingresar una denuncia formal gratuita en la Superintendencia de Educación en https://denuncias.supereduc.cl/ o llamar a su línea de orientación y seguimiento 600 3600 390. Si existen lesiones físicas evidentes, acude al CESFAM o SAPU para constatar lesiones; y si el agresor es un adulto o hay peligro grave inmediato, llama a Carabineros al 133.',
  },
  {
    _id: 'OFICIAL-CL-ACOMP-BULLYING-FAE-03',
    id_fuente: 'OFICIAL-CL-FAE-CONVIVENCIA',
    categoria_id: 'CAT-04',
    seccion: 'Acompañamiento emocional a NNA en acogimiento frente a agresiones escolares',
    fuente: 'Orientaciones FAE Chile — Buen Trato y Convivencia Escolar',
    titulo: 'Cómo acompañar a un niño, niña o adolescente de acogida cuando sufre golpes o bullying en el colegio',
    autores: 'Servicio Nacional de Protección Especializada a la Niñez y Adolescencia / MINEDUC',
    anio: '2024',
    url_fuente: 'https://www.supereduc.cl/',
    nivel_contenido: 'orientacion_practica_chile',
    tipo_documento: 'Guía práctica para familias cuidadoras',
    idioma: 'es',
    pagina_o_articulo: 'Acompañamiento escolar FAE',
    chunk_text:
      'Cuando un niño, niña o adolescente en familia de acogida cuenta que le están pegando o molestando en el colegio: 1) Escúchalo con calma y valida lo que siente sin restarle importancia ni presionarlo a «defenderse pegando»; asegúrale que no es su culpa y que tú y su equipo lo van a proteger. 2) Pregunta con delicadeza quién lo agredió (para distinguir si fueron compañeros o un adulto), dónde ocurrió (sala, recreo, salida) y si tiene dolor o marcas físicas. 3) Registra brevemente fecha, lugar y relato sin interrogarlo repetidamente, y avisa ese mismo día a tu dupla psicosocial FAE para actuar coordinados con el colegio sin exponer la situación legal o privada de acogimiento del niño frente al curso. 4) Solicita reunión con el Encargado de Convivencia Escolar del establecimiento y acuerda medidas concretas de supervisión y acompañamiento mientras se aplica el protocolo.',
  },
];

async function main() {
  const apiKey = process.env.PINECONE_API_KEY?.trim() || config.pineconeApiKey;
  if (!apiKey) throw new Error('PINECONE_API_KEY no configurada en .env');

  const idxResp = await fetch(`https://api.pinecone.io/indexes/${encodeURIComponent(config.pineconeIndexName)}`, {
    headers: { 'Api-Key': apiKey, 'X-Pinecone-API-Version': PINECONE_API_VERSION },
  });
  if (!idxResp.ok) throw new Error(`Error resolviendo índice Pinecone: HTTP ${idxResp.status}`);
  const { host } = await idxResp.json();

  const url = `https://${host}/namespaces/${encodeURIComponent(config.pineconeNamespace)}/documents/upsert`;
  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      'Api-Key': apiKey,
      'Content-Type': 'application/json',
      'X-Pinecone-API-Version': PINECONE_API_VERSION,
    },
    body: JSON.stringify({
      documents: REGISTROS_OFICIALES,
    }),
  });

  if (!resp.ok) {
    const bodyTxt = await resp.text();
    throw new Error(`Error upsert Pinecone HTTP ${resp.status}: ${bodyTxt}`);
  }

  console.log(`✅ Upsert exitoso de ${REGISTROS_OFICIALES.length} documentos oficiales de Convivencia Escolar en Pinecone (${config.pineconeNamespace}).`);
}

main().catch((err) => {
  console.error('❌ Error:', err.message);
  process.exit(1);
});
