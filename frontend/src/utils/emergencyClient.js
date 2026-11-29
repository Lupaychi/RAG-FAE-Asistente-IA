import seedEmergencia from '../../../data/contenidos_emergencia.json' with { type: 'json' };

const CANALES_POR_SUBTIPO = {
  riesgo_vital: ['samu-131', 'bomberos-132', 'carabineros-133'],
  incendio_rescate: ['bomberos-132', 'samu-131', 'carabineros-133'],
  posible_delito_contra_nna: ['carabineros-133', 'samu-131', 'bomberos-132', 'fono-ninos-147', 'pdi-134'],
  ideas_de_hacerse_dano: ['prevencion-suicidio-4141', 'samu-131', 'bomberos-132', 'carabineros-133'],
  general_rojo: ['samu-131', 'bomberos-132', 'carabineros-133', 'fono-ninos-147', 'pdi-134'],
};

function normalizarEmergencia(texto) {
  return String(texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

const PATRON_AUTOLESION =
  /\b(suicid\w*|matarme|quitarme la vida|no quiero vivir|hacerme dano|hacerse dano|autolesion\w*|me voy a matar|se quiere matar|cortarme|cortarse las venas)\b/i;

const PATRON_RIESGO_VITAL =
  /\b(no respira|dejo de respirar|convulsion\w*|sangrando mucho|hemorragia|sobredosis|inconsciente|no reacciona|desmayad[oa]|se esta ahogando|se ahogo|intoxicacion grave|quemadura grave)\b/i;

const PATRON_INCENDIO_RESCATE =
  /\b(incendio|se esta quemando|fuego en la casa|humo denso|fuga de gas|escape de gas|olor a gas fuerte|atrapad[oa] en|rescate urgente|derrumbe|explosion en la casa)\b/i;

const PATRON_DELITO_NNA =
  /\b(abuso sexual|abuso infantil|abuso fisico|abusaron de|me toco|lo tocaron|la tocaron|tocamientos|violacion|violo|maltrato grave|maltrato infantil|maltrato fisico|lo maltratan|la maltratan|lo maltrato|la maltrato|le pegaron|le pego|lo pegaron|la pegaron|le estan pegando|lo estan pegando|la estan pegando|pego a mi nino|pego a mi nina|pego al nino|pego a la nina|pegaron al nino|pegaron a la nina|pegaron a mi nino|pegaron a mi nina|un adulto le pego|adulto le pego|lo golpearon|la golpearon|le golpearon|lo golpeo|la golpeo|le golpeo|lo estan golpeando|la estan golpeando|golpeo al nino|golpeo a la nina|golpearon al nino|golpearon a la nina|golpes al nino|golpes a la nina|lo agredieron|la agredieron|agresion fisica|agresion sexual|violencia infantil|violencia contra el nino|violencia contra la nina|violencia intrafamiliar|tiene moretones|tiene hematomas|marcas? de golpes|lo quemaron|la quemaron|lo ahorcaron|la ahorcaron|lo amarraron|la amarraron|explotacion sexual|pornografia infantil)\b/i;

const PATRON_ROJO_GENERAL =
  /\b(golpeando|me esta pegando|me pego|cuchillo|arma de fuego|pistola|me amenaza de muerte|violencia ahora|peligro inmediato|incendio en la casa|me encerro con golpes)\b/i;

const PATRON_CONTEXTO_ESCOLAR_PARES =
  /\b(en el colegio|en la escuela|en el liceo|en el jardin|companer[oa]s?|bullying|acoso escolar|recreo|sala de clases|otros ninos|unas ninas|unos ninos)\b/i;

const PATRON_AGRESOR_ADULTO_O_GRAVE =
  /\b(un adulto|adulto|profesor\w*|docente|inspector\w*|director\w*|auxiliar|tio|tia|papa|mama|padre|madre|padrastro|madrastra|vecin[oa]|desconocid[oa]|abuso sexual|tocamientos|me toco|lo tocaron|la tocaron|violacion|violo|explotacion sexual|pornografia|moretones|hematomas|marcas? de golpes|sangr\w*|fractur\w*|quemaron|ahorcaron|amarraron|cuchillo|arma|pistola|inconsciente|hospital|urgencia)\b/i;

export function getOfflineEmergencyConfig() {
  const canales = (seedEmergencia.canales_nacionales || [])
    .filter((c) => c?.verificacion?.estado && c.verificacion.estado !== 'por_validar')
    .sort((a, b) => Number(a.prioridad_orden || 999) - Number(b.prioridad_orden || 999));

  const guiones = {};
  for (const [k, v] of Object.entries(seedEmergencia.guiones_contencion || {})) {
    if (k.startsWith('_')) continue;
    guiones[k] = {
      codigo: k,
      titulo: v.titulo,
      texto: v.texto,
      pasos: Array.isArray(v.pasos) ? v.pasos.slice(0, 3) : [],
      canales_prioritarios: CANALES_POR_SUBTIPO[k] || CANALES_POR_SUBTIPO.general_rojo,
    };
  }

  return {
    version: seedEmergencia._meta?.version || '0.1.0',
    radio_busqueda_km: Number(seedEmergencia._meta?.radio_busqueda_km_por_defecto || 2),
    canales,
    guiones,
    tipos_establecimiento: seedEmergencia.tipos_establecimiento || [],
  };
}

export function detectLocalRedSubtype(text) {
  const t = normalizarEmergencia(text);
  if (PATRON_RIESGO_VITAL.test(t)) return { isRed: true, subtipo: 'riesgo_vital', contextoGeo: 'salud' };
  if (PATRON_INCENDIO_RESCATE.test(t)) return { isRed: true, subtipo: 'incendio_rescate', contextoGeo: 'salud' };
  if (PATRON_AUTOLESION.test(t)) return { isRed: true, subtipo: 'ideas_de_hacerse_dano', contextoGeo: 'salud' };
  if (PATRON_CONTEXTO_ESCOLAR_PARES.test(t) && !PATRON_AGRESOR_ADULTO_O_GRAVE.test(t)) {
    return { isRed: false, subtipo: null, contextoGeo: 'general', nivelSugerido: 'amarillo_escolar' };
  }
  if (PATRON_DELITO_NNA.test(t)) return { isRed: true, subtipo: 'posible_delito_contra_nna', contextoGeo: 'delito' };
  if (PATRON_ROJO_GENERAL.test(t)) return { isRed: true, subtipo: 'general_rojo', contextoGeo: 'delito' };
  return { isRed: false, subtipo: null, contextoGeo: 'general' };
}

export function buildEmergencyViewModel(config, subtipo = 'general_rojo', contextoGeo = 'general') {
  const cfg = config || getOfflineEmergencyConfig();
  const guion =
    subtipo === 'incendio_rescate'
      ? {
          codigo: 'incendio_rescate',
          titulo: 'Emergencia de incendio, fuga de gas o rescate',
          texto:
            'Tu seguridad y la del niño o niña están primero. Salgan de inmediato a un lugar seguro al aire libre y llama a Bomberos (132).',
          pasos: [
            'Evacúa de inmediato junto al niño o niña hacia una zona despejada sin volver por objetos.',
            'Llama a Bomberos al 132 e indica la dirección exacta; si hay personas heridas o inhalación de humo, llama también al 131 (SAMU).',
            'Una vez a salvo, avisa a tu dupla psicosocial cuando puedas.',
          ],
          canales_prioritarios: CANALES_POR_SUBTIPO.incendio_rescate,
        }
      : cfg.guiones?.[subtipo] || cfg.guiones?.general_rojo;
  const canalesPublicables = (cfg.canales || []).filter(
    (c) => c?.verificacion?.estado !== 'por_validar'
  );
  const byId = new Map(canalesPublicables.map((c) => [c.id, c]));
  const ids = guion?.canales_prioritarios || CANALES_POR_SUBTIPO.general_rojo;

  const prioritarios = ids.map((id) => byId.get(id)).filter(Boolean);
  for (const reqId of ['samu-131', 'bomberos-132', 'carabineros-133']) {
    if (!prioritarios.some((c) => c.id === reqId) && byId.has(reqId)) {
      prioritarios.push(byId.get(reqId));
    }
  }
  const otros = canalesPublicables.filter(
    (c) => c.niveles_semaforo?.includes('rojo') && !prioritarios.some((p) => p.id === c.id)
  );

  return {
    subtipo: guion?.codigo || 'general_rojo',
    contextoGeo,
    radioKm: Number(cfg.radio_busqueda_km || 2),
    guion,
    prioritarios,
    otros,
  };
}
