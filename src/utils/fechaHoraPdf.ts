/**
 * @archivo src/utils/fechaHoraPdf.ts
 * @descripción Utilidades compartidas para estandarizar Fecha y Hora (dd-mm-aaaa hh:mm)
 * en los reportes PDF y nombres de archivo descargados desde el Instituto José Peña.
 */

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/**
 * Devuelve fecha local en formato dd-mm-aaaa.
 */
export function obtenerTextoFecha(fecha: Date = new Date()): string {
  const f = Number.isNaN(fecha.getTime()) ? new Date() : fecha;
  return `${pad2(f.getDate())}-${pad2(f.getMonth() + 1)}-${f.getFullYear()}`;
}

/**
 * Devuelve hora local en formato hh:mm (24 hs).
 */
export function obtenerTextoHora(fecha: Date = new Date()): string {
  const f = Number.isNaN(fecha.getTime()) ? new Date() : fecha;
  return `${pad2(f.getHours())}:${pad2(f.getMinutes())}`;
}

/**
 * Devuelve fecha y hora local legible para encabezados y pies de página PDF: dd-mm-aaaa hh:mm
 */
export function obtenerTextoFechaHora(fecha: Date = new Date()): string {
  return `${obtenerTextoFecha(fecha)} ${obtenerTextoHora(fecha)}`;
}

/**
 * Devuelve fecha y hora local formateada para nombres de archivo seguros: dd-mm-aaaa_hh-mm
 * (mantiene correspondencia exacta con dd-mm-aaaa hh:mm evitando ':' inválido en sistemas de archivos).
 */
export function obtenerSelloFechaHoraArchivo(fecha: Date = new Date()): string {
  const f = Number.isNaN(fecha.getTime()) ? new Date() : fecha;
  const dia = pad2(f.getDate());
  const mes = pad2(f.getMonth() + 1);
  const anio = f.getFullYear();
  const horas = pad2(f.getHours());
  const minutos = pad2(f.getMinutes());
  return `${dia}-${mes}-${anio}_${horas}-${minutos}`;
}

/**
 * Formatea una fecha YYYY-MM-DD, ISO o Date a dd-mm-aaaa sin desplazamiento de huso horario en fechas puras.
 */
export function formatearFechaDDMMAAAA(valor?: Date | string | null): string {
  if (!valor) return '-';
  if (typeof valor === 'string') {
    const raw = valor.trim();
    const matchSoloFecha = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
    if (matchSoloFecha) {
      return `${matchSoloFecha[3]}-${matchSoloFecha[2]}-${matchSoloFecha[1]}`;
    }
    const parsed = new Date(raw);
    if (Number.isNaN(parsed.getTime())) return raw;
    if (raw.endsWith('T00:00:00.000Z') || raw.endsWith('T12:00:00.000Z')) {
      return `${pad2(parsed.getUTCDate())}-${pad2(parsed.getUTCMonth() + 1)}-${parsed.getUTCFullYear()}`;
    }
    return obtenerTextoFecha(parsed);
  }
  if (Number.isNaN(valor.getTime())) return '-';
  return obtenerTextoFecha(valor);
}

/**
 * Formatea una marca temporal Date o ISO string a dd-mm-aaaa hh:mm.
 */
export function formatearFechaHoraDDMMAAAAHHMM(valor?: Date | string | null): string {
  if (!valor) return '-';
  const parsed = valor instanceof Date ? valor : new Date(valor);
  if (Number.isNaN(parsed.getTime())) return String(valor);
  return obtenerTextoFechaHora(parsed);
}

/**
 * Construye el nombre de archivo PDF final combinando el nombre del reporte + dd-mm-aaaa_hh-mm.
 */
export function construirNombreArchivoPdf(nombreBase: string, fecha: Date = new Date()): string {
  const limpio = nombreBase
    .replace(/\.pdf$/i, '')
    .replace(/[^\w\-áéíóúÁÉÍÓÚñÑ]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return `${limpio}_${obtenerSelloFechaHoraArchivo(fecha)}.pdf`;
}
