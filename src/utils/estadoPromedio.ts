/**
 * @archivo src/utils/estadoPromedio.ts
 * @descripción Regla institucional unificada de semáforo, porcentaje y estado para Promedio General en todos los roles.
 *
 * Fórmula oficial:
 * - Gris (Sin evaluar): si N = null
 * - Verde (Aprobado): si 7,00 <= N <= 10,00 (70% - 100%)
 * - Amarillo (En proceso / Recuperación): si 4,00 <= N < 7,00 (40% - 69,99%)
 * - Rojo (Desaprobado): si 1,00 <= N < 4,00 (< 40%, incluye < 4,00 si N !== null)
 */

export type ColorPromedioKey = 'gris' | 'verde' | 'amarillo' | 'rojo';
export type SemaforoPromedio = ColorPromedioKey;
export type EstadoPromedioTexto =
  | 'Sin evaluar'
  | 'Aprobado'
  | 'En proceso / Recuperación'
  | 'Desaprobado';

export interface ResultadoEstadoPromedio {
  valor: number | null;
  notaTexto: string;
  notaTextoComa: string;
  porcentaje: number | null;
  porcentajeTexto: string;
  colorKey: ColorPromedioKey;
  semaforo: SemaforoPromedio;
  estadoLabel: EstadoPromedioTexto;
  badgeClass: string;
  pillClass: string;
  cardClass: string;
  textClass: string;
  dotClass: string;
}

export function formatearPorcentajePromedio(valor: number | null): {
  porcentaje: number | null;
  porcentajeTexto: string;
} {
  if (valor === null || isNaN(valor)) {
    return { porcentaje: null, porcentajeTexto: '--' };
  }
  const porcentaje = Number((valor * 10).toFixed(2));
  const porcentajeTexto = Number.isInteger(porcentaje)
    ? `${porcentaje}%`
    : `${porcentaje.toFixed(1).replace('.', ',')}%`;
  return { porcentaje, porcentajeTexto };
}

export function parsearPromedioNumerico(
  valorRaw: number | string | null | undefined,
  opciones?: { tratarCeroComoSinEvaluar?: boolean }
): number | null {
  if (valorRaw === null || valorRaw === undefined) return null;
  if (typeof valorRaw === 'number') {
    if (isNaN(valorRaw)) return null;
    if (opciones?.tratarCeroComoSinEvaluar && valorRaw <= 0) return null;
    return valorRaw;
  }
  const limpio = String(valorRaw).trim();
  if (!limpio) return null;
  const low = limpio.toLowerCase();
  if (low === '-' || low === '--' || low === 'sin nota' || low === 'sin notas' || low === 'n/a' || low === 'sin evaluar') {
    return null;
  }
  const num = parseFloat(limpio.replace(',', '.'));
  if (isNaN(num)) return null;
  if (opciones?.tratarCeroComoSinEvaluar && num <= 0) return null;
  return num;
}

export function evaluarEstadoPromedio(
  valorRaw: number | string | null | undefined,
  opciones?: { tratarCeroComoSinEvaluar?: boolean }
): ResultadoEstadoPromedio {
  const valor = parsearPromedioNumerico(valorRaw, opciones);

  if (valor === null) {
    return {
      valor: null,
      notaTexto: 'Sin evaluar',
      notaTextoComa: 'Sin evaluar',
      porcentaje: null,
      porcentajeTexto: '--',
      colorKey: 'gris',
      semaforo: 'gris',
      estadoLabel: 'Sin evaluar',
      badgeClass: 'bg-slate-100 text-slate-600 border-slate-300',
      pillClass: 'bg-slate-100 text-slate-600 border-slate-300',
      cardClass: 'bg-slate-50 text-slate-700 border-slate-200',
      textClass: 'text-slate-600',
      dotClass: 'bg-slate-400',
    };
  }

  const notaTexto = valor.toFixed(2);
  const notaTextoComa = notaTexto.replace('.', ',');
  const { porcentaje, porcentajeTexto } = formatearPorcentajePromedio(valor);

  if (valor >= 7.0) {
    return {
      valor,
      notaTexto,
      notaTextoComa,
      porcentaje,
      porcentajeTexto,
      colorKey: 'verde',
      semaforo: 'verde',
      estadoLabel: 'Aprobado',
      badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-300',
      pillClass: 'bg-[#d1e7dd] text-[#0f5132] border-[#badbcc]',
      cardClass: 'bg-emerald-50/70 text-emerald-900 border-emerald-200',
      textClass: 'text-[#0f5132]',
      dotClass: 'bg-emerald-500',
    };
  }

  if (valor >= 4.0) {
    return {
      valor,
      notaTexto,
      notaTextoComa,
      porcentaje,
      porcentajeTexto,
      colorKey: 'amarillo',
      semaforo: 'amarillo',
      estadoLabel: 'En proceso / Recuperación',
      badgeClass: 'bg-amber-50 text-amber-800 border-amber-300',
      pillClass: 'bg-amber-100 text-amber-900 border-amber-300',
      cardClass: 'bg-amber-50/80 text-amber-900 border-amber-200',
      textClass: 'text-amber-700',
      dotClass: 'bg-amber-500',
    };
  }

  return {
    valor,
    notaTexto,
    notaTextoComa,
    porcentaje,
    porcentajeTexto,
    colorKey: 'rojo',
    semaforo: 'rojo',
    estadoLabel: 'Desaprobado',
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-300',
    pillClass: 'bg-[#f8d7da] text-[#842029] border-[#f5c2c7]',
    cardClass: 'bg-rose-50/80 text-rose-900 border-rose-200',
    textClass: 'text-[#a4161a]',
    dotClass: 'bg-rose-600',
  };
}
