/**
 * @archivo src/utils/sancionesRn03.ts
 * @descripción Utilidad compartida (Frontend + Backend) para la Regla de Negocio RN-03:
 * Régimen Disciplinario y Condicionalidad conforme al Acuerdo Escolar de Convivencia (AEC)
 * del Instituto "José Peña" en 3 niveles de gravedad progresiva.
 */

export type GravedadSancionCanonRN03 =
  | 'Observación / Llamado de atención'
  | 'Apercibimiento formal'
  | 'Sanción grave / Suspensión';

export type GravedadSancionLegacy =
  | 'Llamado de atención'
  | 'Apercibimiento'
  | 'Suspensión';

export type GravedadSancionCualquiera = GravedadSancionCanonRN03 | GravedadSancionLegacy;

export type EstadoConvivenciaAlumno = 'Regular' | 'Condicional';

export type EstadoIntervencionGabinete =
  | 'No requerida'
  | 'Pendiente de intervención'
  | 'En seguimiento'
  | 'Intervención completada';

export interface ConfigNivelGravedadRN03 {
  nivel: 1 | 2 | 3;
  gravedad: GravedadSancionCanonRN03;
  etiquetaCorta: string;
  pesoNumerico: number;
  computaNumericamente: boolean;
  esGrave: boolean;
  cambiaEstadoACondicional: boolean;
  disparaAlertaDirectiva: boolean;
  requiereGabinetePsicopedagogico: boolean;
  requiereFirmaTutor: boolean;
  requiereNotificacionEscrita: boolean;
  descripcionReglamentaria: string;
  semaforo: 'verde' | 'amarillo' | 'rojo';
  badgeClass: string;
  alertCardClass: string;
}

export const NIVELES_GRAVEDAD_RN03: ConfigNivelGravedadRN03[] = [
  {
    nivel: 1,
    gravedad: 'Observación / Llamado de atención',
    etiquetaCorta: 'Nivel 1 · Observación / Llamado de atención (sin cómputo)',
    pesoNumerico: 0,
    computaNumericamente: false,
    esGrave: false,
    cambiaEstadoACondicional: false,
    disparaAlertaDirectiva: false,
    requiereGabinetePsicopedagogico: false,
    requiereFirmaTutor: false,
    requiereNotificacionEscrita: false,
    descripcionReglamentaria:
      'Registro preventivo conforme al AEC sin cómputo numérico de sanción en el legajo.',
    semaforo: 'verde',
    badgeClass: 'bg-slate-100 text-slate-800 border-slate-300',
    alertCardClass: 'bg-slate-50 border-slate-200 text-slate-700',
  },
  {
    nivel: 2,
    gravedad: 'Apercibimiento formal',
    etiquetaCorta: 'Nivel 2 · Apercibimiento formal (1,00 · legajo)',
    pesoNumerico: 1,
    computaNumericamente: true,
    esGrave: false,
    cambiaEstadoACondicional: false,
    disparaAlertaDirectiva: false,
    requiereGabinetePsicopedagogico: false,
    requiereFirmaTutor: false,
    requiereNotificacionEscrita: true,
    descripcionReglamentaria:
      'Notificación escrita asentada formalmente en el legajo disciplinario del estudiante (computa 1 sanción).',
    semaforo: 'amarillo',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-300',
    alertCardClass: 'bg-amber-50/70 border-amber-200 text-amber-900',
  },
  {
    nivel: 3,
    gravedad: 'Sanción grave / Suspensión',
    etiquetaCorta: 'Nivel 3 · Sanción grave / Suspensión (Condicional)',
    pesoNumerico: 1,
    computaNumericamente: true,
    esGrave: true,
    cambiaEstadoACondicional: true,
    disparaAlertaDirectiva: true,
    requiereGabinetePsicopedagogico: true,
    requiereFirmaTutor: true,
    requiereNotificacionEscrita: true,
    descripcionReglamentaria:
      'Dispara alerta automática en Panel Directivo, cambia el estado de convivencia a "Condicional" y requiere intervención del Gabinete Psicopedagógico y firma del tutor.',
    semaforo: 'rojo',
    badgeClass: 'bg-[#f8d7da] text-[#842029] border-[#f5c2c7]',
    alertCardClass: 'bg-[#f8d7da]/55 border-[#f5c2c7] text-[#842029]',
  },
];

export const ESTADOS_GABINETE_OPCIONES: EstadoIntervencionGabinete[] = [
  'No requerida',
  'Pendiente de intervención',
  'En seguimiento',
  'Intervención completada',
];

/**
 * Resuelve de manera unificada y retrocompatible el nivel progresivo RN-03
 * a partir de `gravedad` o `valor` de una incidencia disciplinaria.
 */
export function resolverGravedadSancionRN03(
  gravedadRaw?: string | null,
  valorRaw?: string | null
): ConfigNivelGravedadRN03 {
  const texto = `${String(gravedadRaw || '').trim()} ${String(valorRaw || '').trim()}`
    .toLowerCase()
    .trim();

  if (
    texto.includes('susp') ||
    texto.includes('grave') ||
    texto.includes('nivel 3') ||
    texto.includes('condicional')
  ) {
    return NIVELES_GRAVEDAD_RN03[2];
  }

  if (
    texto.includes('apercib') ||
    texto.includes('amonest') ||
    texto.includes('formal') ||
    texto.includes('nivel 2')
  ) {
    return NIVELES_GRAVEDAD_RN03[1];
  }

  return NIVELES_GRAVEDAD_RN03[0];
}

/**
 * Calcula el peso numérico de una sanción según RN-03:
 * - Nivel 1 (Observación / Llamado de atención): 0 (sin cómputo numérico)
 * - Nivel 2 (Apercibimiento formal) y Nivel 3 (Sanción grave / Suspensión): >= 1 (por defecto 1)
 */
export function obtenerPesoSancionRN03(input: {
  gravedad?: string | null;
  valor?: string | null;
  pesoSancion?: number | null;
}): number {
  const cfg = resolverGravedadSancionRN03(input.gravedad, input.valor);
  if (!cfg.computaNumericamente) {
    return 0;
  }
  if (
    input.pesoSancion !== undefined &&
    input.pesoSancion !== null &&
    Number.isFinite(Number(input.pesoSancion)) &&
    Number(input.pesoSancion) > 0
  ) {
    return Math.round(Number(input.pesoSancion) * 100) / 100;
  }
  return cfg.pesoNumerico;
}

export interface ResumenConvivenciaRN03 {
  estadoConvivencia: EstadoConvivenciaAlumno;
  esCondicional: boolean;
  totalIncidencias: number;
  observacionesPreventivas: number;
  apercibimientosFormales: number;
  sancionesGraves: number;
  pesoNumericoComputado: number;
  requiereGabinetePsicopedagogico: boolean;
  pendientesGabinete: number;
  requiereFirmaTutor: boolean;
  pendientesFirmaTutor: number;
  badgeClass: string;
  label: string;
}

/**
 * Evalúa el resumen disciplinario integral RN-03 de un estudiante a partir de sus registros activos.
 */
export function evaluarResumenConvivenciaRN03(
  sancionesDocs: Array<{
    gravedad?: string | null;
    valor?: string | null;
    pesoSancion?: number | null;
    estadoNotificacion?: string | null;
    intervencionGabineteEstado?: string | null;
    requiereGabinetePsicopedagogico?: boolean | null;
    requiereFirmaTutor?: boolean | null;
  }>,
  estadoConvivenciaMetadata?: string | null
): ResumenConvivenciaRN03 {
  let observacionesPreventivas = 0;
  let apercibimientosFormales = 0;
  let sancionesGraves = 0;
  let pesoNumericoComputado = 0;
  let pendientesGabinete = 0;
  let pendientesFirmaTutor = 0;

  for (const s of sancionesDocs) {
    const cfg = resolverGravedadSancionRN03(s.gravedad, s.valor);
    const peso = obtenerPesoSancionRN03(s);
    pesoNumericoComputado = Math.round((pesoNumericoComputado + peso) * 100) / 100;

    if (cfg.nivel === 1) {
      observacionesPreventivas++;
    } else if (cfg.nivel === 2) {
      apercibimientosFormales++;
    } else {
      sancionesGraves++;
      const gabEstado = s.intervencionGabineteEstado || 'Pendiente de intervención';
      if (gabEstado !== 'Intervención completada') {
        pendientesGabinete++;
      }
      if ((s.estadoNotificacion || 'Registrada') !== 'Firmada / Acuse de Recibo') {
        pendientesFirmaTutor++;
      }
    }
  }

  const esCondicional =
    sancionesGraves > 0 ||
    String(estadoConvivenciaMetadata || '').trim().toLowerCase() === 'condicional';

  const estadoConvivencia: EstadoConvivenciaAlumno = esCondicional ? 'Condicional' : 'Regular';

  return {
    estadoConvivencia,
    esCondicional,
    totalIncidencias: sancionesDocs.length,
    observacionesPreventivas,
    apercibimientosFormales,
    sancionesGraves,
    pesoNumericoComputado,
    requiereGabinetePsicopedagogico: sancionesGraves > 0,
    pendientesGabinete,
    requiereFirmaTutor: sancionesGraves > 0,
    pendientesFirmaTutor,
    badgeClass: esCondicional
      ? 'bg-[#f8d7da] text-[#842029] border-[#f5c2c7]'
      : 'bg-[#d1e7dd] text-[#0f5132] border-[#badbcc]',
    label: esCondicional ? 'Condicional (RN-03)' : 'Regular',
  };
}
