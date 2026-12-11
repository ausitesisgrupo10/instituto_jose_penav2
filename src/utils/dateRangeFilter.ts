/**
 * @archivo src/utils/dateRangeFilter.ts
 * @descripción Utilidades compartidas para validación y filtrado de rangos Fecha Desde / Fecha Hasta.
 */

export const ERROR_RANGO_FECHAS =
  'La "Fecha Desde" no puede ser mayor que la "Fecha Hasta".';

export function validarRangoFechas(
  fechaDesde?: string | null,
  fechaHasta?: string | null
): string | null {
  const desde = String(fechaDesde || '').trim();
  const hasta = String(fechaHasta || '').trim();
  if (desde && hasta && desde > hasta) {
    return ERROR_RANGO_FECHAS;
  }
  return null;
}

export function extraerFechaIso(raw?: string | Date | null): string {
  if (!raw) return '';
  if (raw instanceof Date) {
    return isNaN(raw.getTime()) ? '' : raw.toISOString().split('T')[0];
  }
  const texto = String(raw).trim();
  if (!texto) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(texto)) {
    return texto.slice(0, 10);
  }
  const dmyMatch = texto.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (dmyMatch) {
    return `${dmyMatch[3]}-${dmyMatch[2]}-${dmyMatch[1]}`;
  }
  const d = new Date(texto);
  return isNaN(d.getTime()) ? '' : d.toISOString().split('T')[0];
}

export function fechaEnRango(
  raw: string | Date | undefined | null,
  fechaDesde?: string | null,
  fechaHasta?: string | null
): boolean {
  const desde = String(fechaDesde || '').trim();
  const hasta = String(fechaHasta || '').trim();
  if (!desde && !hasta) return true;

  const iso = extraerFechaIso(raw);
  if (!iso) return false;
  if (desde && iso < desde) return false;
  if (hasta && iso > hasta) return false;
  return true;
}
