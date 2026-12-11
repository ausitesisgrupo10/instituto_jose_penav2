/**
 * @archivo src/utils/validadoresBackend.ts
 * @descripción Validadores centralizados para campos obligatorios, opcionales seleccionables,
 * identificadores ObjectId, fechas, rangos numéricos/decimales y protección contra inyección de operadores NoSQL.
 */

import mongoose from 'mongoose';

export interface ResultadoValidacion<T> {
  ok: boolean;
  value?: T;
  error?: string;
}

export const ROLES_USUARIO_VALIDOS = [
  'Admin',
  'Director',
  'Docente',
  'No Docente',
  'Alumno',
  'Padre',
] as const;

export const ESTADOS_ACTIVO_INACTIVO = ['Activo', 'Inactivo'] as const;
export const TURNOS_INSTITUCIONALES = ['Mañana', 'Tarde', 'Noche'] as const;
export const TURNOS_CON_TODOS = ['Todos', 'Mañana', 'Tarde', 'Noche'] as const;
export const NIVELES_EDUCATIVOS = ['Primario', 'Secundario', 'Inicial'] as const;
export const NIVELES_CON_TODOS = ['Todos', 'Secundario', 'Primario', 'Inicial'] as const;
export const TIPOS_VINCULO_VALIDOS = [
  'Padre',
  'Madre',
  'Tutor Legal',
  'Tutor',
  'Encargado',
  'Familiar',
  'Otro',
] as const;
export const ESTADOS_CONVIVENCIA_VALIDOS = ['Regular', 'Condicional'] as const;
export const CATEGORIAS_DOCENTE_VALIDAS = ['Titular', 'Suplente'] as const;
export const DIAS_SEMANA_VALIDOS = [
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
] as const;
export const DURACIONES_MODULO_VALIDAS = ['40 min', '2 hs', '1 módulo'] as const;

export const TIPOLOGIAS_ASISTENCIA_RN02 = [
  'Asistencia completa',
  'Tardanza (0,25)',
  'Tardanza (0,50)',
  'Inasistencia justificada',
  'Inasistencia injustificada',
] as const;

export const PESOS_INASISTENCIA_VALIDOS = [0, 0.25, 0.5, 1] as const;

export const GRAVEDADES_SANCION_VALIDAS = [
  'Observación / Llamado de atención',
  'Apercibimiento formal',
  'Sanción grave / Suspensión',
  'Llamado de atención',
  'Apercibimiento',
  'Suspensión',
] as const;

export const ESTADOS_NOTIFICACION_SANCION = [
  'Registrada',
  'Validada por Dirección',
  'Notificada al Tutor',
  'Firmada / Acuse de Recibo',
] as const;

export const ESTADOS_INTERVENCION_GABINETE = [
  'No requerida',
  'Pendiente de intervención',
  'En seguimiento',
  'Intervención completada',
] as const;

export const IMPORTANCIAS_EVENTO = ['Alta', 'Media', 'Informativa'] as const;

export const TIPOS_EVENTO_VALIDOS = [
  'Examen',
  'Coloquio',
  'Recuperatorio',
  'Acto',
  'Dia_Especial',
  'Pre_Matricula',
  'Matricula',
  'Reunion_Padres',
  'Feriado',
  'Cierre_Notas',
  'Jornada_Docente',
  'Inscripcion',
  'Otro',
] as const;

export const AREAS_NO_DOCENTE_SUGERIDAS = [
  'Preceptoría',
  'Secretaría',
  'Directivo',
  'Administración',
  'Auxiliar',
  'Mesa de Entradas',
  'Biblioteca',
  'Gabinete Psicopedagógico',
] as const;

const MIME_ADJUNTOS_PERMITIDOS = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
]);

/**
 * Rechaza objetos/arreglos anidados donde se espera un valor escalar (anti NoSQL operator injection).
 */
export function esValorEscalarSeguro(valor: unknown): boolean {
  if (valor === null || valor === undefined) return true;
  const tipo = typeof valor;
  return tipo === 'string' || tipo === 'number' || tipo === 'boolean';
}

export function extraerTextoPlano(valor: unknown): string | null {
  if (valor === null || valor === undefined) return '';
  if (typeof valor !== 'string' && typeof valor !== 'number' && typeof valor !== 'boolean') {
    return null;
  }
  return String(valor).trim();
}

export function validarTexto(
  valor: unknown,
  label: string,
  opciones: { obligatorio?: boolean; minLen?: number; maxLen?: number; defaultValor?: string } = {}
): ResultadoValidacion<string> {
  const { obligatorio = false, minLen = 1, maxLen = 300, defaultValor = '' } = opciones;
  if (!esValorEscalarSeguro(valor)) {
    return { ok: false, error: `El campo ${label} tiene un formato inválido.` };
  }
  const texto = valor === undefined || valor === null ? '' : String(valor).trim();
  if (!texto) {
    if (obligatorio) {
      return { ok: false, error: `El campo ${label} es obligatorio.` };
    }
    return { ok: true, value: defaultValor };
  }
  if (texto.length < minLen) {
    return { ok: false, error: `El campo ${label} debe tener al menos ${minLen} caracteres.` };
  }
  if (texto.length > maxLen) {
    return { ok: false, error: `El campo ${label} no puede superar los ${maxLen} caracteres.` };
  }
  return { ok: true, value: texto };
}

export function validarObjectId(
  valor: unknown,
  label = 'identificador',
  obligatorio = true
): ResultadoValidacion<string | undefined> {
  if (valor === undefined || valor === null || String(valor).trim() === '') {
    if (obligatorio) {
      return { ok: false, error: `El ${label} es obligatorio.` };
    }
    return { ok: true, value: undefined };
  }
  if (typeof valor !== 'string' && !(valor instanceof mongoose.Types.ObjectId)) {
    return { ok: false, error: `El ${label} debe ser un identificador válido.` };
  }
  const idStr = String(valor).trim();
  if (!mongoose.Types.ObjectId.isValid(idStr)) {
    return { ok: false, error: `El ${label} no posee un formato ObjectId válido.` };
  }
  return { ok: true, value: idStr };
}

export function validarDni(
  valor: unknown,
  obligatorio = true,
  label = 'DNI'
): ResultadoValidacion<string | undefined> {
  if (valor === undefined || valor === null || String(valor).trim() === '') {
    if (obligatorio) {
      return { ok: false, error: `El ${label} es obligatorio.` };
    }
    return { ok: true, value: undefined };
  }
  if (!esValorEscalarSeguro(valor)) {
    return { ok: false, error: `El ${label} tiene un formato inválido.` };
  }
  const limpio = String(valor).trim();
  if (!/^\d{7,10}$/.test(limpio)) {
    return {
      ok: false,
      error: `El ${label} debe contener únicamente entre 7 y 10 dígitos numéricos.`,
    };
  }
  return { ok: true, value: limpio };
}

export function validarEmailOpcional(
  valor: unknown,
  label = 'correo electrónico'
): ResultadoValidacion<string> {
  if (valor === undefined || valor === null) return { ok: true, value: '' };
  if (typeof valor !== 'string') {
    return { ok: false, error: `El ${label} debe ser un texto válido.` };
  }
  const email = valor.trim();
  if (!email) return { ok: true, value: '' };
  if (email.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    return { ok: false, error: `El formato del ${label} no es válido.` };
  }
  return { ok: true, value: email };
}

export function validarUrlOpcionalSegura(
  valor: unknown,
  label = 'URL'
): ResultadoValidacion<string> {
  if (valor === undefined || valor === null) return { ok: true, value: '' };
  if (typeof valor !== 'string') {
    return { ok: false, error: `La ${label} debe ser una cadena de texto válida.` };
  }
  const raw = valor.trim();
  if (!raw) return { ok: true, value: '' };
  if (raw.length > 1000) {
    return { ok: false, error: `La ${label} supera la longitud máxima permitida.` };
  }
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return {
        ok: false,
        error: `La ${label} debe utilizar el protocolo http:// o https://.`,
      };
    }
    return { ok: true, value: raw };
  } catch {
    return {
      ok: false,
      error: `La ${label} no es una dirección web válida (debe iniciar con http:// o https://).`,
    };
  }
}

export function validarEnum<T extends string>(
  valor: unknown,
  permitidos: readonly T[],
  label: string,
  opciones: { obligatorio?: boolean; defaultValor?: T } = {}
): ResultadoValidacion<T | undefined> {
  const { obligatorio = false, defaultValor } = opciones;
  if (valor === undefined || valor === null || String(valor).trim() === '') {
    if (obligatorio) {
      return {
        ok: false,
        error: `El campo ${label} es obligatorio (${permitidos.join(' | ')}).`,
      };
    }
    return { ok: true, value: defaultValor };
  }
  if (typeof valor !== 'string') {
    return { ok: false, error: `El campo ${label} debe seleccionarse como texto válido.` };
  }
  const limpio = valor.trim();
  if (!permitidos.includes(limpio as T)) {
    return {
      ok: false,
      error: `Valor inválido para ${label}: "${limpio}". Opciones válidas: ${permitidos.join(', ')}.`,
    };
  }
  return { ok: true, value: limpio as T };
}

export function validarDecimalEnRango(
  valor: unknown,
  min: number,
  max: number,
  label: string,
  opciones: { obligatorio?: boolean; defaultValor?: number; maxDecimales?: number } = {}
): ResultadoValidacion<number | undefined> {
  const { obligatorio = false, defaultValor, maxDecimales = 2 } = opciones;
  if (valor === undefined || valor === null || String(valor).trim() === '') {
    if (obligatorio) {
      return { ok: false, error: `El campo ${label} es obligatorio.` };
    }
    return { ok: true, value: defaultValor };
  }
  if (!esValorEscalarSeguro(valor)) {
    return { ok: false, error: `El campo ${label} debe ser numérico.` };
  }
  const normalizado = String(valor).trim().replace(',', '.');
  if (!/^-?\d+(?:\.\d+)?$/.test(normalizado)) {
    return {
      ok: false,
      error: `El campo ${label} solo admite valores numéricos y decimales.`,
    };
  }
  const partes = normalizado.split('.');
  if (partes[1] && partes[1].length > maxDecimales) {
    return {
      ok: false,
      error: `El campo ${label} admite como máximo ${maxDecimales} decimales.`,
    };
  }
  const num = Number(normalizado);
  if (!Number.isFinite(num) || num < min || num > max) {
    return {
      ok: false,
      error: `El campo ${label} debe estar comprendido entre ${min} y ${max}.`,
    };
  }
  return { ok: true, value: Math.round(num * Math.pow(10, maxDecimales)) / Math.pow(10, maxDecimales) };
}

export function validarFechaIsoOpcional(
  valor: unknown,
  label = 'fecha',
  opciones: { obligatorio?: boolean; noFutura?: boolean } = {}
): ResultadoValidacion<Date | undefined> {
  const { obligatorio = false, noFutura = false } = opciones;
  if (valor === undefined || valor === null || String(valor).trim() === '') {
    if (obligatorio) {
      return { ok: false, error: `La ${label} es obligatoria.` };
    }
    return { ok: true, value: undefined };
  }
  if (!(valor instanceof Date) && typeof valor !== 'string') {
    return { ok: false, error: `La ${label} debe tener un formato de fecha válido.` };
  }

  let parsed: Date;
  if (valor instanceof Date) {
    parsed = new Date(valor.getTime());
  } else {
    const raw = valor.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
      const [y, m, d] = raw.split('-').map(Number);
      parsed = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
      if (
        parsed.getUTCFullYear() !== y ||
        parsed.getUTCMonth() !== m - 1 ||
        parsed.getUTCDate() !== d
      ) {
        return { ok: false, error: `La ${label} (${raw}) no existe en el calendario.` };
      }
    } else {
      parsed = new Date(raw);
    }
  }

  if (Number.isNaN(parsed.getTime())) {
    return { ok: false, error: `La ${label} no es una fecha válida (formato esperado YYYY-MM-DD).` };
  }

  if (noFutura) {
    const finHoy = new Date();
    finHoy.setHours(23, 59, 59, 999);
    if (parsed.getTime() > finHoy.getTime()) {
      return { ok: false, error: `La ${label} no puede ser posterior a la fecha actual.` };
    }
  }

  return { ok: true, value: parsed };
}

export function validarFechaStringYYYYMMDD(
  valor: unknown,
  label = 'fecha',
  obligatorio = false
): ResultadoValidacion<string> {
  if (valor === undefined || valor === null || String(valor).trim() === '') {
    if (obligatorio) {
      return { ok: false, error: `La ${label} es obligatoria (YYYY-MM-DD).` };
    }
    return { ok: true, value: '' };
  }
  if (typeof valor !== 'string') {
    return { ok: false, error: `La ${label} debe enviarse en formato YYYY-MM-DD.` };
  }
  const raw = valor.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return { ok: false, error: `La ${label} debe respetar el formato YYYY-MM-DD.` };
  }
  const check = validarFechaIsoOpcional(raw, label, { obligatorio: true });
  if (!check.ok) return { ok: false, error: check.error };
  return { ok: true, value: raw };
}

export function validarHoraHHMM(
  valor: unknown,
  label = 'hora',
  obligatorio = false
): ResultadoValidacion<string> {
  if (valor === undefined || valor === null || String(valor).trim() === '') {
    if (obligatorio) {
      return { ok: false, error: `La ${label} es obligatoria (HH:mm).` };
    }
    return { ok: true, value: '' };
  }
  if (typeof valor !== 'string') {
    return { ok: false, error: `La ${label} debe ser un texto con formato HH:mm.` };
  }
  const raw = valor.trim();
  if (!/^([01]\d|2[0-3]):([0-5]\d)$/.test(raw)) {
    return { ok: false, error: `La ${label} debe tener el formato válido de 24 hs HH:mm.` };
  }
  return { ok: true, value: raw };
}

export function validarAdjuntoOpcional(
  nombre: unknown,
  tipo: unknown,
  data: unknown
): ResultadoValidacion<{ adjunto_nombre: string; adjunto_tipo: string; adjunto_data: string }> {
  const nom = typeof nombre === 'string' ? nombre.trim().slice(0, 180) : '';
  const tip = typeof tipo === 'string' ? tipo.trim().toLowerCase() : '';
  const dat = typeof data === 'string' ? data.trim() : '';

  if (!dat && !nom && !tip) {
    return { ok: true, value: { adjunto_nombre: '', adjunto_tipo: '', adjunto_data: '' } };
  }
  if (dat && dat.length > 7_500_000) {
    return { ok: false, error: 'El archivo adjunto supera el tamaño máximo permitido (5 MB).' };
  }
  if (tip && !MIME_ADJUNTOS_PERMITIDOS.has(tip)) {
    return {
      ok: false,
      error: 'El archivo adjunto solo puede ser PDF, PNG, JPG o WEBP.',
    };
  }
  if (dat && !dat.startsWith('data:')) {
    return { ok: false, error: 'El formato codificado del archivo adjunto es inválido.' };
  }
  if (dat && /^data:([^;]+);/i.test(dat)) {
    const mimeData = dat.match(/^data:([^;]+);/i)?.[1]?.toLowerCase() || '';
    if (mimeData && !MIME_ADJUNTOS_PERMITIDOS.has(mimeData)) {
      return {
        ok: false,
        error: 'El contenido del archivo adjunto no corresponde a un tipo permitido (PDF/imagen).',
      };
    }
  }
  return {
    ok: true,
    value: {
      adjunto_nombre: nom,
      adjunto_tipo: tip,
      adjunto_data: dat,
    },
  };
}
