/**
 * @archivo src/utils/inasistenciasRn02.ts
 * @descripción Utilidad compartida (Frontend + Backend) para la Regla de Negocio RN-02:
 * Cómputo ponderado de inasistencias sobre límite anual L=25, semáforo de riesgo de condición libre
 * (Verde = Regular, Amarillo = Preventivo, Rojo = Alerta Crítica) y validación numérica/decimal de sanciones.
 */

export const LIMITE_ANUAL_INASISTENCIAS = 25;
export const UMBRAL_PREVENTIVO_INASISTENCIAS = 15; // 60% de L=25 (15 a 19,75 faltas)
export const UMBRAL_CRITICO_INASISTENCIAS = 20; // 80% de L=25 (>= 20 faltas)

export type TipologiaAsistenciaRN02 =
  | 'Asistencia completa'
  | 'Tardanza (0,25)'
  | 'Tardanza (0,50)'
  | 'Inasistencia justificada'
  | 'Inasistencia injustificada';

export type EstadoBaseAsistencia = 'Presente' | 'Tardanza' | 'Ausente';
export type SemaforoRN02 = 'verde' | 'amarillo' | 'rojo';

export interface ConfigTipologiaAsistenciaRN02 {
  tipologia: TipologiaAsistenciaRN02;
  estadoBase: EstadoBaseAsistencia;
  peso: number;
  justificada: boolean;
  etiquetaCorta: string;
  descripcion: string;
}

export const TIPOLOGIAS_ASISTENCIA_RN02: ConfigTipologiaAsistenciaRN02[] = [
  {
    tipologia: 'Asistencia completa',
    estadoBase: 'Presente',
    peso: 0,
    justificada: false,
    etiquetaCorta: 'Asistencia completa (0)',
    descripcion: 'Asistencia completa según horario (= 0,00)',
  },
  {
    tipologia: 'Tardanza (0,25)',
    estadoBase: 'Tardanza',
    peso: 0.25,
    justificada: false,
    etiquetaCorta: 'Tardanza 0,25',
    descripcion: 'Tardanza leve según horario (hasta 15 min = 0,25)',
  },
  {
    tipologia: 'Tardanza (0,50)',
    estadoBase: 'Tardanza',
    peso: 0.5,
    justificada: false,
    etiquetaCorta: 'Tardanza 0,50',
    descripcion: 'Tardanza extendida según horario (> 15 min = 0,50)',
  },
  {
    tipologia: 'Inasistencia justificada',
    estadoBase: 'Ausente',
    peso: 1.0,
    justificada: true,
    etiquetaCorta: 'Inasistencia justificada (1,00)',
    descripcion: 'Inasistencia justificada con constancia (= 1,00)',
  },
  {
    tipologia: 'Inasistencia injustificada',
    estadoBase: 'Ausente',
    peso: 1.0,
    justificada: false,
    etiquetaCorta: 'Inasistencia injustificada (1,00)',
    descripcion: 'Inasistencia injustificada (= 1,00)',
  },
];

export function redondearDosDecimales(valor: number): number {
  if (!Number.isFinite(valor)) return 0;
  return Math.round(valor * 100) / 100;
}

export function formatearNumeroDecimalAr(valor: number | string | null | undefined): string {
  const num = typeof valor === 'number' ? valor : parseFloat(String(valor ?? '').replace(',', '.'));
  if (!Number.isFinite(num)) return '0';
  const redondeado = redondearDosDecimales(num);
  if (Number.isInteger(redondeado)) return String(redondeado);
  return redondeado.toFixed(2).replace(/0$/, '').replace('.', ',');
}

export function formatearPesoFaltaAr(peso: number): string {
  const red = redondearDosDecimales(peso);
  return red.toFixed(2).replace('.', ',');
}

/**
 * Sugiere la tipología de tardanza (0,25 vs 0,50) a partir del horario de llegada (HH:mm) y turno.
 * Horarios base institucionales: Mañana 07:30, Tarde 13:30, Noche 18:30.
 * - Demora <= 15 minutos -> 0,25
 * - Demora > 15 minutos -> 0,50
 */
export function sugerirTardanzaPorHorario(
  horarioLlegada?: string,
  turno?: string
): { tipologia: 'Tardanza (0,25)' | 'Tardanza (0,50)'; peso: 0.25 | 0.5; minutosDemora: number | null } {
  const raw = String(horarioLlegada || '').trim();
  const match = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(raw);
  if (!match) {
    return { tipologia: 'Tardanza (0,25)', peso: 0.25, minutosDemora: null };
  }

  const hh = Number(match[1]);
  const mm = Number(match[2]);
  const minLlegada = hh * 60 + mm;

  const turnoLow = String(turno || '').toLowerCase();
  let minInicio = 7 * 60 + 30; // Mañana 07:30
  if (turnoLow.includes('tarde') || hh >= 12 && hh < 18) {
    minInicio = 13 * 60 + 30; // Tarde 13:30
  } else if (turnoLow.includes('noche') || hh >= 18) {
    minInicio = 18 * 60 + 30; // Noche 18:30
  }

  const demora = Math.max(0, minLlegada - minInicio);
  if (demora > 15) {
    return { tipologia: 'Tardanza (0,50)', peso: 0.5, minutosDemora: demora };
  }
  return { tipologia: 'Tardanza (0,25)', peso: 0.25, minutosDemora: demora };
}

/**
 * Resuelve de manera unificada y retrocompatible la tipología, estado base y peso reglamentario RN-02
 * a partir de registros nuevos o históricos de Asistencia y RegistroAcademico.
 */
export function resolverPesoYTipologiaAsistencia(input: {
  tipologia?: string | null;
  tipologiaAsistencia?: string | null;
  estado?: string | null;
  valor?: string | null;
  peso_falta?: number | string | null;
  horario_llegada?: string | null;
  horarioRegistro?: string | null;
  turno?: string | null;
  comentario?: string | null;
  observacion?: string | null;
}): {
  tipologia: TipologiaAsistenciaRN02;
  estadoBase: EstadoBaseAsistencia;
  peso: number;
  justificada: boolean;
} {
  const tipRaw = String(input.tipologia || input.tipologiaAsistencia || '').trim();
  const estadoRaw = String(input.estado || '').trim();
  const valorRaw = String(input.valor || '').trim();
  const comentarioRaw = String(input.comentario || input.observacion || '').trim();
  const horarioRaw = String(input.horario_llegada || input.horarioRegistro || '').trim();
  const textoCombinado = `${tipRaw} ${estadoRaw} ${valorRaw}`.toLowerCase();
  const pesoExplicito =
    input.peso_falta !== undefined && input.peso_falta !== null && input.peso_falta !== ''
      ? Number(String(input.peso_falta).replace(',', '.'))
      : NaN;

  const esJustificadaTexto = (txt: string): boolean => {
    const low = txt.toLowerCase();
    if (low.includes('injustificad')) return false;
    return (
      low.includes('justificad') ||
      low.includes('certificad') ||
      low.includes('médic') ||
      low.includes('medic') ||
      low.includes('aprobada')
    );
  };

  if (
    tipRaw === 'Asistencia completa' ||
    textoCombinado.includes('asistencia completa') ||
    valorRaw.toLowerCase() === 'presente' ||
    (estadoRaw === 'Presente' && (!tipRaw || tipRaw === 'Asistencia completa'))
  ) {
    return {
      tipologia: 'Asistencia completa',
      estadoBase: 'Presente',
      peso: 0,
      justificada: false,
    };
  }

  if (
    tipRaw === 'Tardanza (0,50)' ||
    textoCombinado.includes('0,50') ||
    textoCombinado.includes('0.50') ||
    textoCombinado.includes('0,5') ||
    textoCombinado.includes('0.5') ||
    textoCombinado.includes('media falta')
  ) {
    return {
      tipologia: 'Tardanza (0,50)',
      estadoBase: 'Tardanza',
      peso: 0.5,
      justificada: false,
    };
  }

  if (
    tipRaw === 'Tardanza (0,25)' ||
    textoCombinado.includes('0,25') ||
    textoCombinado.includes('0.25')
  ) {
    return {
      tipologia: 'Tardanza (0,25)',
      estadoBase: 'Tardanza',
      peso: 0.25,
      justificada: false,
    };
  }

  if (estadoRaw === 'Tardanza' || textoCombinado.includes('tardanza')) {
    if (!Number.isNaN(pesoExplicito) && (pesoExplicito === 0.25 || pesoExplicito === 0.5)) {
      return {
        tipologia: pesoExplicito === 0.5 ? 'Tardanza (0,50)' : 'Tardanza (0,25)',
        estadoBase: 'Tardanza',
        peso: pesoExplicito,
        justificada: false,
      };
    }
    const sugerida = sugerirTardanzaPorHorario(horarioRaw, input.turno || undefined);
    return {
      tipologia: sugerida.tipologia,
      estadoBase: 'Tardanza',
      peso: sugerida.peso,
      justificada: false,
    };
  }

  if (
    tipRaw === 'Inasistencia justificada' ||
    esJustificadaTexto(`${tipRaw} ${valorRaw} ${comentarioRaw}`)
  ) {
    return {
      tipologia: 'Inasistencia justificada',
      estadoBase: 'Ausente',
      peso: !Number.isNaN(pesoExplicito) && pesoExplicito > 0 ? redondearDosDecimales(pesoExplicito) : 1.0,
      justificada: true,
    };
  }

  return {
    tipologia: 'Inasistencia injustificada',
    estadoBase: 'Ausente',
    peso: !Number.isNaN(pesoExplicito) && pesoExplicito >= 0 ? redondearDosDecimales(pesoExplicito) : 1.0,
    justificada: false,
  };
}

export interface EvaluacionInasistenciasRN02 {
  acumulado: number;
  acumuladoTexto: string;
  limite: number;
  porcentajeLimite: number;
  porcentajeTexto: string;
  faltantesParaPreventivo: number;
  faltantesParaCritico: number;
  faltantesParaLimite: number;
  semaforo: SemaforoRN02;
  estado: 'regular' | 'preventivo' | 'critico';
  label: 'Regular' | 'Preventivo' | 'Alerta Crítica';
  descripcion: string;
  accionRequerida: string;
  badgeClass: string;
  dotClass: string;
  textClass: string;
  cardClass: string;
  requiereNotificacionPreventiva: boolean;
  requiereCitacionCritica: boolean;
}

/**
 * Clasifica el acumulado anual de inasistencias según RN-02 (L = 25):
 * - Verde (Regular): < 15 faltas (< 60% del límite)
 * - Amarillo (Preventivo): 15 a 19,75 faltas (60% a 79% del límite) -> Notifica a Dirección y Preceptoría
 * - Rojo (Alerta Crítica): >= 20 faltas (>= 80% del límite) -> Citación formal de padres/tutores o solicitud de reincorporación
 */
export function evaluarEstadoInasistenciasRN02(
  acumuladoRaw: number | string | null | undefined
): EvaluacionInasistenciasRN02 {
  const num =
    typeof acumuladoRaw === 'number'
      ? acumuladoRaw
      : parseFloat(String(acumuladoRaw ?? '0').replace(',', '.'));
  const acumulado = redondearDosDecimales(Number.isFinite(num) ? Math.max(0, num) : 0);
  const limite = LIMITE_ANUAL_INASISTENCIAS;
  const porcentajeLimite = Math.min(999, Math.round((acumulado / limite) * 1000) / 10);
  const porcentajeTexto = `${porcentajeLimite.toFixed(porcentajeLimite % 1 === 0 ? 0 : 1).replace('.', ',')}%`;
  const acumuladoTexto = formatearNumeroDecimalAr(acumulado);

  const faltantesParaPreventivo = redondearDosDecimales(
    Math.max(0, UMBRAL_PREVENTIVO_INASISTENCIAS - acumulado)
  );
  const faltantesParaCritico = redondearDosDecimales(
    Math.max(0, UMBRAL_CRITICO_INASISTENCIAS - acumulado)
  );
  const faltantesParaLimite = redondearDosDecimales(Math.max(0, limite - acumulado));

  if (acumulado >= UMBRAL_CRITICO_INASISTENCIAS) {
    return {
      acumulado,
      acumuladoTexto,
      limite,
      porcentajeLimite,
      porcentajeTexto,
      faltantesParaPreventivo,
      faltantesParaCritico,
      faltantesParaLimite,
      semaforo: 'rojo',
      estado: 'critico',
      label: 'Alerta Crítica',
      descripcion: 'Alerta Crítica (Riesgo de Libre — ≥ 80% del límite)',
      accionRequerida:
        acumulado >= limite
          ? 'Límite anual alcanzado (≥ 25): requiere solicitud de reincorporación y citación formal a padres/tutores.'
          : 'Riesgo de condición libre (≥ 20 faltas): citación formal de padres/tutores o solicitud de reincorporación.',
      badgeClass: 'bg-[#f8d7da] text-[#842029] border-[#f5c2c7]',
      dotClass: 'bg-[#842029]',
      textClass: 'text-[#842029]',
      cardClass: 'bg-[#f8d7da]/45 border-[#f5c2c7]',
      requiereNotificacionPreventiva: true,
      requiereCitacionCritica: true,
    };
  }

  if (acumulado >= UMBRAL_PREVENTIVO_INASISTENCIAS) {
    return {
      acumulado,
      acumuladoTexto,
      limite,
      porcentajeLimite,
      porcentajeTexto,
      faltantesParaPreventivo,
      faltantesParaCritico,
      faltantesParaLimite,
      semaforo: 'amarillo',
      estado: 'preventivo',
      label: 'Preventivo',
      descripcion: 'Alerta Preventiva (Riesgo Moderado — 60% a 79% del límite)',
      accionRequerida:
        'Notificación preventiva automática al equipo directivo y preceptoría para seguimiento.',
      badgeClass: 'bg-amber-50 text-amber-800 border-amber-300',
      dotClass: 'bg-amber-600',
      textClass: 'text-amber-800',
      cardClass: 'bg-amber-50/70 border-amber-200',
      requiereNotificacionPreventiva: true,
      requiereCitacionCritica: false,
    };
  }

  return {
    acumulado,
    acumuladoTexto,
    limite,
    porcentajeLimite,
    porcentajeTexto,
    faltantesParaPreventivo,
    faltantesParaCritico,
    faltantesParaLimite,
    semaforo: 'verde',
    estado: 'regular',
    label: 'Regular',
    descripcion: 'Estado Regular (Normal — < 60% del límite)',
    accionRequerida: 'Trayectoria de asistencia dentro de los parámetros reglamentarios.',
    badgeClass: 'bg-[#d1e7dd] text-[#0f5132] border-[#badbcc]',
    dotClass: 'bg-[#0f5132]',
    textClass: 'text-[#0f5132]',
    cardClass: 'bg-[#d1e7dd]/35 border-[#badbcc]',
    requiereNotificacionPreventiva: false,
    requiereCitacionCritica: false,
  };
}

export interface EvaluacionSancionesRN02 {
  cantidad: number;
  cantidadTexto: string;
  semaforo: SemaforoRN02;
  estado: 'regular' | 'preventivo' | 'critico';
  label: 'Regular' | 'Preventivo' | 'Alerta Crítica';
  badgeClass: string;
  dotClass: string;
  textClass: string;
}

/**
 * Clasificación visual consistente de cantidad de sanciones para todos los roles:
 * - Verde (Regular): 0 sanciones
 * - Amarillo (Preventivo): > 0 y <= 3 sanciones
 * - Rojo (Alerta Crítica): > 3 sanciones
 */
export function evaluarEstadoSancionesRN02(
  cantidadRaw: number | string | null | undefined
): EvaluacionSancionesRN02 {
  const num =
    typeof cantidadRaw === 'number'
      ? cantidadRaw
      : parseFloat(String(cantidadRaw ?? '0').replace(',', '.'));
  const cantidad = redondearDosDecimales(Number.isFinite(num) ? Math.max(0, num) : 0);
  const cantidadTexto = formatearNumeroDecimalAr(cantidad);

  if (cantidad > 3) {
    return {
      cantidad,
      cantidadTexto,
      semaforo: 'rojo',
      estado: 'critico',
      label: 'Alerta Crítica',
      badgeClass: 'bg-[#f8d7da] text-[#842029] border-[#f5c2c7]',
      dotClass: 'bg-[#842029]',
      textClass: 'text-[#842029]',
    };
  }

  if (cantidad > 0) {
    return {
      cantidad,
      cantidadTexto,
      semaforo: 'amarillo',
      estado: 'preventivo',
      label: 'Preventivo',
      badgeClass: 'bg-amber-50 text-amber-800 border-amber-300',
      dotClass: 'bg-amber-600',
      textClass: 'text-amber-800',
    };
  }

  return {
    cantidad,
    cantidadTexto,
    semaforo: 'verde',
    estado: 'regular',
    label: 'Regular',
    badgeClass: 'bg-[#d1e7dd] text-[#0f5132] border-[#badbcc]',
    dotClass: 'bg-[#0f5132]',
    textClass: 'text-[#0f5132]',
  };
}

/**
 * Sanitiza en tiempo real la entrada de un campo numérico/decimal (Cantidad de Sanciones).
 * Solo permite dígitos (0-9) y como máximo un separador decimal ('.' o ','), hasta 2 decimales.
 */
export function sanitizarInputDecimalNumerico(raw: string): string {
  const normalizado = String(raw || '').replace(/,/g, '.');
  let limpio = '';
  let tienePunto = false;
  let decimales = 0;

  for (const ch of normalizado) {
    if (ch >= '0' && ch <= '9') {
      if (tienePunto) {
        if (decimales >= 2) continue;
        decimales++;
      }
      limpio += ch;
    } else if (ch === '.' && !tienePunto) {
      tienePunto = true;
      limpio += limpio === '' ? '0.' : '.';
    }
  }

  return limpio;
}

/**
 * Valida estrictamente que Cantidad de Sanciones sea exclusivamente numérico entero o decimal (>= 0).
 */
export function validarCantidadSancionesNumerica(raw: unknown): {
  ok: boolean;
  valor: number;
  error?: string;
} {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return { ok: true, valor: 0 };
  }

  const texto = String(raw).trim().replace(',', '.');
  if (!/^\d+(?:\.\d{1,2})?$/.test(texto)) {
    return {
      ok: false,
      valor: 0,
      error:
        'En el campo Cantidad de Sanciones solamente se permite formato numérico entero o decimal (ej: 0, 1, 2.5).',
    };
  }

  const num = Number(texto);
  if (!Number.isFinite(num) || num < 0) {
    return {
      ok: false,
      valor: 0,
      error:
        'La Cantidad de Sanciones debe ser un valor numérico o decimal mayor o igual a 0.',
    };
  }

  return { ok: true, valor: redondearDosDecimales(num) };
}
