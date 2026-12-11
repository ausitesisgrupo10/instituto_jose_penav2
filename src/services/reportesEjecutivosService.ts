/**
 * @archivo src/services/reportesEjecutivosService.ts
 * @descripción Servicio consolidado de generación de datos y KPIs para los 6 Reportes Ejecutivos
 * en PDF de Gestión Directiva del Instituto "José Peña" (Nivel Secundario).
 */

import { User } from '../models/User.js';
import { Curso } from '../models/Curso.js';
import { Seccion } from '../models/Seccion.js';
import { Materia } from '../models/Materia.js';
import { RegistroAcademico } from '../models/RegistroAcademico.js';
import { Asistencia } from '../models/Asistencia.js';
import { AsistenciaDocente } from '../models/AsistenciaDocente.js';
import { RegistroDocente } from '../models/RegistroDocente.js';
import { PeriodoTrimestre } from '../models/PeriodoTrimestre.js';
import { AuditLog } from '../models/AuditLog.js';
import { calcularAlertasTempranasDirectivas } from './alertasTempranasService.js';
import { evaluarEstadoPromedio } from '../utils/estadoPromedio.js';
import {
  evaluarEstadoInasistenciasRN02,
  formatearNumeroDecimalAr,
  LIMITE_ANUAL_INASISTENCIAS,
  redondearDosDecimales,
  resolverPesoYTipologiaAsistencia,
} from '../utils/inasistenciasRn02.js';
import { resolverGravedadSancionRN03 } from '../utils/sancionesRn03.js';
import {
  formatearFechaDDMMAAAA,
  formatearFechaHoraDDMMAAAAHHMM,
  obtenerTextoFechaHora,
} from '../utils/fechaHoraPdf.js';

export const TIPOS_REPORTE_EJECUTIVO = [
  'rendimiento_semaforo',
  'alertas_tempranas',
  'asistencias_consolidado',
  'convivencia_sanciones',
  'personal_novedades',
  'auditoria_cierre',
] as const;

export type TipoReporteEjecutivo = (typeof TIPOS_REPORTE_EJECUTIVO)[number];

export interface FiltrosReporteEjecutivo {
  tipoReporte: TipoReporteEjecutivo;
  cursoDivision?: string;
  trimestre?: 'todos' | '1' | '2' | '3';
  fechaDesde?: string;
  fechaHasta?: string;
  soloRiesgo?: boolean;
  semaforo?: 'todos' | 'verde' | 'amarillo' | 'rojo' | 'gris';
  categoria?: string;
  nivelGravedad?: 'todos' | '1' | '2' | '3';
  rolPersonal?: 'Todos' | 'Docente' | 'No Docente';
  estado?: string;
  search?: string;
}

export interface ReporteKPI {
  id: string;
  label: string;
  valor: string | number;
  sublabel?: string;
  tono: 'neutral' | 'verde' | 'amarillo' | 'rojo' | 'navy';
}

export interface ReporteColumna {
  key: string;
  label: string;
  align?: 'left' | 'center' | 'right';
  tipo?: 'texto' | 'numero' | 'fecha' | 'semaforo' | 'estado';
  anchoPdf?: number;
}

export interface ReporteFila {
  id: string;
  celdas: Record<string, string | number>;
  semaforo?: 'verde' | 'amarillo' | 'rojo' | 'gris';
  tonoFila?: 'normal' | 'preventivo' | 'critico';
}

export interface PeriodoTrimestreResumen {
  trimestre: number;
  anioLectivo: number;
  estado: string;
  actualizadoPorNombre: string;
  fechaCambioTexto: string;
}

export interface ReporteEjecutivoPayload {
  tipoReporte: TipoReporteEjecutivo;
  titulo: string;
  subtitulo: string;
  proposito: string;
  nombreArchivoBase: string;
  orientacionPdf: 'portrait' | 'landscape';
  cicloLectivo: number;
  emitidoEnTexto: string;
  filtrosAplicados: Array<{ label: string; valor: string }>;
  opcionesFiltro: {
    cursosDivisiones: string[];
    periodosTrimestre?: PeriodoTrimestreResumen[];
  };
  kpis: ReporteKPI[];
  columnas: ReporteColumna[];
  filas: ReporteFila[];
  totalRegistros: number;
  notaMetodologica: string;
}

function normalizarTextoBusqueda(txt?: string): string {
  return String(txt || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function formatearNombrePersona(u?: { nombre?: string; apellido?: string } | null): string {
  if (!u) return '-';
  const ap = String(u.apellido || '').trim();
  const nom = String(u.nombre || '').trim();
  if (ap && nom) return `${ap}, ${nom}`;
  return ap || nom || '-';
}

function formatearDniLegajo(u?: { dni?: string; legajo?: string; perfil_metadata?: any } | null): string {
  if (!u) return '-';
  const dni = String(u.dni || '').trim();
  const leg = String(u.legajo || u.perfil_metadata?.legajo || '').trim();
  if (dni && leg && leg !== dni) return `${dni} · Leg. ${leg}`;
  return dni || leg || '-';
}

function extraerFechaISO(fechaRaw?: Date | string | null): string {
  if (!fechaRaw) return '';
  if (typeof fechaRaw === 'string') {
    const raw = fechaRaw.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
    const d = new Date(raw);
    return Number.isNaN(d.getTime()) ? '' : d.toISOString().split('T')[0];
  }
  const d = new Date(fechaRaw);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString().split('T')[0];
}

function fechaEnRangoISO(fechaISO: string, desde?: string, hasta?: string): boolean {
  if (!desde && !hasta) return true;
  if (!fechaISO) return false;
  if (desde && fechaISO < desde) return false;
  if (hasta && fechaISO > hasta) return false;
  return true;
}

function resolverCursoDivisionAlumno(
  alu: any,
  mapaSecciones: Map<string, any>,
  mapaCursos: Map<string, any>,
  secExplicita?: any
): { cursoDivision: string; turno: string } {
  const meta = alu?.perfil_metadata || {};
  const secObj =
    (secExplicita && typeof secExplicita === 'object' ? secExplicita : null) ||
    (alu?.seccion_id && typeof alu.seccion_id === 'object' ? alu.seccion_id : null) ||
    (meta.seccion_id ? mapaSecciones.get(String(meta.seccion_id)) : null);

  const curObj =
    (secObj?.curso_id && typeof secObj.curso_id === 'object' ? secObj.curso_id : null) ||
    (alu?.curso_id && typeof alu.curso_id === 'object' ? alu.curso_id : null) ||
    (secObj?.curso_id ? mapaCursos.get(String(secObj.curso_id)) : null) ||
    (meta.curso_id ? mapaCursos.get(String(meta.curso_id)) : null);

  const cursoLabel =
    curObj?.nombre_curso ||
    (meta.curso
      ? String(meta.curso).includes('Año') ||
        String(meta.curso).includes('Grado') ||
        String(meta.curso).includes('Sala')
        ? String(meta.curso)
        : `${meta.curso}° Año`
      : '');

  const divLabel =
    secObj?.nombre_seccion ||
    (meta.division
      ? `División ${String(meta.division).replace(/divisi[oó]n/i, '').trim()}`
      : meta.seccion || '');

  let cursoDivision = 'Sin asignar';
  if (cursoLabel && divLabel) cursoDivision = `${cursoLabel} - ${divLabel}`;
  else if (cursoLabel) cursoDivision = cursoLabel;
  else if (divLabel) cursoDivision = divLabel;

  const turno = alu?.turno || secObj?.turno || meta.turno || 'Mañana';
  return { cursoDivision, turno };
}

async function obtenerCatalogoSeccionesYCursos() {
  const [seccionesDocs, cursosDocs] = await Promise.all([
    Seccion.find({}).populate('curso_id', 'nombre_curso nivel orden'),
    Curso.find({}).sort({ orden: 1, nombre_curso: 1 }),
  ]);

  const mapaSecciones = new Map<string, any>();
  for (const s of seccionesDocs) mapaSecciones.set(String(s._id), s);
  const mapaCursos = new Map<string, any>();
  for (const c of cursosDocs) mapaCursos.set(String(c._id), c);

  const cursosDivisiones = Array.from(
    new Set(
      (seccionesDocs as any[]).map((s) => {
        const cur = s.curso_id?.nombre_curso || '';
        const div = s.nombre_seccion || '';
        if (cur && div) return `${cur} - ${div}`;
        return cur || div || 'Sin asignar';
      })
    )
  ).sort((a, b) => a.localeCompare(b, 'es'));

  return { seccionesDocs, cursosDocs, mapaSecciones, mapaCursos, cursosDivisiones };
}

function construirFiltrosAplicadosTexto(
  filtros: FiltrosReporteEjecutivo,
  incluirExtras: Array<{ label: string; valor: string }> = []
): Array<{ label: string; valor: string }> {
  const lista: Array<{ label: string; valor: string }> = [{ label: 'Ciclo Lectivo', valor: '2026' }];
  if (filtros.cursoDivision && filtros.cursoDivision !== 'Todos') {
    lista.push({ label: 'Curso / División', valor: filtros.cursoDivision });
  } else {
    lista.push({ label: 'Curso / División', valor: 'Todos los cursos y divisiones' });
  }
  if (filtros.fechaDesde || filtros.fechaHasta) {
    const d = filtros.fechaDesde ? formatearFechaDDMMAAAA(filtros.fechaDesde) : 'Inicio';
    const h = filtros.fechaHasta ? formatearFechaDDMMAAAA(filtros.fechaHasta) : 'Actualidad';
    lista.push({ label: 'Período', valor: `${d} al ${h}` });
  }
  for (const ex of incluirExtras) {
    lista.push(ex);
  }
  if (filtros.search && filtros.search.trim()) {
    lista.push({ label: 'Búsqueda', valor: filtros.search.trim() });
  }
  return lista;
}

/**
 * 1. Reporte de Rendimiento Académico y Semáforo por Curso/División/Trimestre (RN-01)
 */
async function construirReporteRendimientoSemaforo(
  filtros: FiltrosReporteEjecutivo
): Promise<ReporteEjecutivoPayload> {
  const { mapaSecciones, mapaCursos, cursosDivisiones } = await obtenerCatalogoSeccionesYCursos();
  const [{ default: _unused }, alumnos, notasDocs] = await Promise.all([
    Promise.resolve({ default: null }),
    User.find({ rol: 'Alumno', estado: 'Activo', activo: { $ne: false } })
      .select('nombre apellido dni legajo turno curso_id seccion_id perfil_metadata')
      .populate('curso_id', 'nombre_curso')
      .populate({
        path: 'seccion_id',
        select: 'nombre_seccion turno curso_id',
        populate: { path: 'curso_id', select: 'nombre_curso' },
      }),
    RegistroAcademico.find({ tipo: 'nota', estado: { $ne: 'Inactivo' }, activo: { $ne: false } })
      .populate({
        path: 'materia_id',
        select: 'nombre_materia seccion_id',
        populate: {
          path: 'seccion_id',
          select: 'nombre_seccion curso_id',
          populate: { path: 'curso_id', select: 'nombre_curso' },
        },
      })
      .sort({ fecha: 1 }),
  ]);

  const mapaAlumnos = new Map<string, any>();
  for (const a of alumnos as any[]) mapaAlumnos.set(String(a._id), a);

  interface GrupoNotaMateria {
    alumnoId: string;
    alu: any;
    cursoDivision: string;
    materiaNombre: string;
    t1: number[];
    t2: number[];
    t3: number[];
    ultimaFechaISO: string;
  }

  const grupos = new Map<string, GrupoNotaMateria>();

  for (const r of notasDocs as any[]) {
    const aid = String(r.alumno_id || '');
    const alu = mapaAlumnos.get(aid);
    if (!alu) continue;

    const fechaISO = extraerFechaISO(r.fecha);
    if (!fechaEnRangoISO(fechaISO, filtros.fechaDesde, filtros.fechaHasta)) continue;

    const mat = r.materia_id;
    const matNombre = mat?.nombre_materia || 'Materia General';
    const { cursoDivision } = resolverCursoDivisionAlumno(
      alu,
      mapaSecciones,
      mapaCursos,
      mat?.seccion_id
    );

    const key = `${aid}::${mat?._id ? String(mat._id) : matNombre}`;
    const actual = grupos.get(key) || {
      alumnoId: aid,
      alu,
      cursoDivision,
      materiaNombre: matNombre,
      t1: [],
      t2: [],
      t3: [],
      ultimaFechaISO: '',
    };

    const valNum = parseFloat(String(r.valor ?? '').replace(',', '.'));
    if (!Number.isNaN(valNum)) {
      const trim = [1, 2, 3].includes(Number(r.trimestre)) ? Number(r.trimestre) : 1;
      if (trim === 1) actual.t1.push(valNum);
      else if (trim === 2) actual.t2.push(valNum);
      else actual.t3.push(valNum);
    }
    if (fechaISO && (!actual.ultimaFechaISO || fechaISO > actual.ultimaFechaISO)) {
      actual.ultimaFechaISO = fechaISO;
    }

    grupos.set(key, actual);
  }

  const promedioArr = (arr: number[]): number | null => {
    if (!arr.length) return null;
    return Number((arr.reduce((acc, v) => acc + v, 0) / arr.length).toFixed(2));
  };

  const formatearNotaCelda = (val: number | null): string =>
    val === null ? '-' : val.toFixed(2).replace('.', ',');

  const trimestreSel = filtros.trimestre && ['1', '2', '3'].includes(filtros.trimestre)
    ? Number(filtros.trimestre)
    : null;

  const querySearch = normalizarTextoBusqueda(filtros.search);

  interface ItemRendimiento {
    id: string;
    alumnoId: string;
    estudiante: string;
    dniLegajo: string;
    cursoDivision: string;
    materia: string;
    t1Num: number | null;
    t2Num: number | null;
    t3Num: number | null;
    promedioNum: number | null;
    evalProm: ReturnType<typeof evaluarEstadoPromedio>;
  }

  const items: ItemRendimiento[] = [];

  for (const [key, g] of grupos.entries()) {
    if (
      filtros.cursoDivision &&
      filtros.cursoDivision !== 'Todos' &&
      g.cursoDivision !== filtros.cursoDivision
    ) {
      continue;
    }

    const t1Num = promedioArr(g.t1);
    const t2Num = promedioArr(g.t2);
    const t3Num = promedioArr(g.t3);

    let notasCalculo: number[] = [];
    if (trimestreSel === 1) notasCalculo = t1Num !== null ? [t1Num] : [];
    else if (trimestreSel === 2) notasCalculo = t2Num !== null ? [t2Num] : [];
    else if (trimestreSel === 3) notasCalculo = t3Num !== null ? [t3Num] : [];
    else {
      notasCalculo = [t1Num, t2Num, t3Num].filter((v): v is number => v !== null);
    }

    // Si se filtró un trimestre específico y no tiene notas cargadas en ese trimestre, mostrar como Sin evaluar (Gris)
    // salvo que no corresponda si se filtró por otro semáforo.
    const promNum = notasCalculo.length > 0 ? promedioArr(notasCalculo) : null;
    const evalProm = evaluarEstadoPromedio(promNum);

    if (filtros.semaforo && filtros.semaforo !== 'todos' && evalProm.semaforo !== filtros.semaforo) {
      continue;
    }
    if (filtros.soloRiesgo && evalProm.semaforo !== 'amarillo' && evalProm.semaforo !== 'rojo') {
      continue;
    }

    const estudiante = formatearNombrePersona(g.alu);
    const dniLegajo = formatearDniLegajo(g.alu);

    if (querySearch) {
      const hay = normalizarTextoBusqueda(
        `${estudiante} ${dniLegajo} ${g.cursoDivision} ${g.materiaNombre} ${evalProm.estadoLabel}`
      );
      if (!hay.includes(querySearch)) continue;
    }

    items.push({
      id: key,
      alumnoId: g.alumnoId,
      estudiante,
      dniLegajo,
      cursoDivision: g.cursoDivision,
      materia: g.materiaNombre,
      t1Num,
      t2Num,
      t3Num,
      promedioNum: promNum,
      evalProm,
    });
  }

  // Si un curso tiene alumnos sin notas registradas todavía y no se activó soloRiesgo, incluir estado Gris para visibilidad
  if (!filtros.soloRiesgo && (!filtros.semaforo || filtros.semaforo === 'todos' || filtros.semaforo === 'gris')) {
    const alumnosConNotas = new Set(items.map((i) => i.alumnoId));
    for (const a of alumnos as any[]) {
      const aid = String(a._id);
      if (alumnosConNotas.has(aid)) continue;
      // verificar si tenía notas antes de filtros de curso/búsqueda:
      const tieneAlgunaNota = Array.from(grupos.values()).some((g) => g.alumnoId === aid);
      if (tieneAlgunaNota) continue;

      const { cursoDivision } = resolverCursoDivisionAlumno(a, mapaSecciones, mapaCursos);
      if (
        filtros.cursoDivision &&
        filtros.cursoDivision !== 'Todos' &&
        cursoDivision !== filtros.cursoDivision
      ) {
        continue;
      }
      const estudiante = formatearNombrePersona(a);
      const dniLegajo = formatearDniLegajo(a);
      if (querySearch) {
        const hay = normalizarTextoBusqueda(`${estudiante} ${dniLegajo} ${cursoDivision} sin evaluar`);
        if (!hay.includes(querySearch)) continue;
      }
      const evalGris = evaluarEstadoPromedio(null);
      items.push({
        id: `${aid}::sin_evaluar`,
        alumnoId: aid,
        estudiante,
        dniLegajo,
        cursoDivision,
        materia: 'Sin materias evaluadas',
        t1Num: null,
        t2Num: null,
        t3Num: null,
        promedioNum: null,
        evalProm: evalGris,
      });
    }
  }

  // Ordenar priorizando casos en riesgo / desaprobados o alfabéticamente por curso y alumno
  items.sort((a, b) => {
    const prio = (s: string) => (s === 'rojo' ? 0 : s === 'amarillo' ? 1 : s === 'verde' ? 2 : 3);
    if (filtros.soloRiesgo && prio(a.evalProm.semaforo) !== prio(b.evalProm.semaforo)) {
      return prio(a.evalProm.semaforo) - prio(b.evalProm.semaforo);
    }
    return (
      a.cursoDivision.localeCompare(b.cursoDivision, 'es') ||
      a.estudiante.localeCompare(b.estudiante, 'es') ||
      a.materia.localeCompare(b.materia, 'es')
    );
  });

  const verdes = items.filter((i) => i.evalProm.semaforo === 'verde').length;
  const amarillos = items.filter((i) => i.evalProm.semaforo === 'amarillo').length;
  const rojos = items.filter((i) => i.evalProm.semaforo === 'rojo').length;
  const grises = items.filter((i) => i.evalProm.semaforo === 'gris').length;
  const alumnosUnicos = new Set(items.map((i) => i.alumnoId)).size;
  const evaluados = items.filter((i) => i.promedioNum !== null);
  const promedioCorte =
    evaluados.length > 0
      ? (evaluados.reduce((acc, i) => acc + (i.promedioNum || 0), 0) / evaluados.length)
          .toFixed(2)
          .replace('.', ',')
      : '--';

  const etiquetaSemaforo = (s: string): string => {
    if (s === 'verde') return 'Verde · Aprobado';
    if (s === 'amarillo') return 'Amarillo · En proceso / Recup.';
    if (s === 'rojo') return 'Rojo · Desaprobado';
    return 'Gris · Sin evaluar';
  };

  const filas: ReporteFila[] = items.map((i) => ({
    id: i.id,
    semaforo: i.evalProm.semaforo,
    tonoFila:
      i.evalProm.semaforo === 'rojo'
        ? 'critico'
        : i.evalProm.semaforo === 'amarillo'
          ? 'preventivo'
          : 'normal',
    celdas: {
      estudiante: i.estudiante,
      dniLegajo: i.dniLegajo,
      cursoDivision: i.cursoDivision,
      materia: i.materia,
      t1: formatearNotaCelda(i.t1Num),
      t2: formatearNotaCelda(i.t2Num),
      t3: formatearNotaCelda(i.t3Num),
      promedio: i.promedioNum !== null ? i.evalProm.notaTextoComa : '--',
      porcentaje: i.evalProm.porcentajeTexto,
      semaforoLabel: etiquetaSemaforo(i.evalProm.semaforo),
    },
  }));

  const extras: Array<{ label: string; valor: string }> = [
    {
      label: 'Trimestre',
      valor: trimestreSel ? `${trimestreSel}° Trimestre` : 'Todos los trimestres (T1–T3)',
    },
  ];
  if (filtros.soloRiesgo) {
    extras.push({ label: 'Foco de Gestión', valor: 'Solo estudiantes en Recuperación / Desaprobados (< 7,00)' });
  } else if (filtros.semaforo && filtros.semaforo !== 'todos') {
    extras.push({ label: 'Semáforo', valor: filtros.semaforo.toUpperCase() });
  }

  return {
    tipoReporte: 'rendimiento_semaforo',
    titulo: 'Reporte de Rendimiento Académico y Semáforo',
    subtitulo: 'Seguimiento trimestral por estudiante, materia, promedio general y semáforo institucional',
    proposito: 'Reuniones de cierre de trimestre (junio, septiembre, diciembre) y detección de materias en recuperación.',
    nombreArchivoBase: 'Reporte_Rendimiento_Academico_Semaforo',
    orientacionPdf: 'landscape',
    cicloLectivo: 2026,
    emitidoEnTexto: obtenerTextoFechaHora(new Date()),
    filtrosAplicados: construirFiltrosAplicadosTexto(filtros, extras),
    opcionesFiltro: { cursosDivisiones },
    kpis: [
      { id: 'total', label: 'Registros / Materias', valor: items.length, sublabel: `${alumnosUnicos} alumnos únicos`, tono: 'navy' },
      { id: 'verde', label: 'Semáforo Verde (≥ 7,00)', valor: verdes, sublabel: 'Aprobados', tono: 'verde' },
      { id: 'amarillo', label: 'Semáforo Amarillo (4–6,99)', valor: amarillos, sublabel: 'En recuperación', tono: 'amarillo' },
      { id: 'rojo', label: 'Semáforo Rojo (< 4,00)', valor: rojos, sublabel: 'Desaprobados', tono: 'rojo' },
      { id: 'promedio', label: 'Promedio del Corte', valor: promedioCorte, sublabel: `${grises} sin evaluar`, tono: 'neutral' },
    ],
    columnas: [
      { key: 'estudiante', label: 'Estudiante', align: 'left', tipo: 'texto', anchoPdf: 44 },
      { key: 'dniLegajo', label: 'DNI / Legajo', align: 'left', tipo: 'numero', anchoPdf: 26 },
      { key: 'cursoDivision', label: 'Curso / División', align: 'left', tipo: 'texto', anchoPdf: 34 },
      { key: 'materia', label: 'Materia', align: 'left', tipo: 'texto', anchoPdf: 42 },
      { key: 't1', label: 'T1', align: 'right', tipo: 'numero', anchoPdf: 14 },
      { key: 't2', label: 'T2', align: 'right', tipo: 'numero', anchoPdf: 14 },
      { key: 't3', label: 'T3', align: 'right', tipo: 'numero', anchoPdf: 14 },
      { key: 'promedio', label: 'Prom. (P)', align: 'right', tipo: 'numero', anchoPdf: 18 },
      { key: 'porcentaje', label: '%', align: 'right', tipo: 'numero', anchoPdf: 16 },
      { key: 'semaforoLabel', label: 'Estado Semáforo', align: 'left', tipo: 'semaforo', anchoPdf: 48 },
    ],
    filas,
    totalRegistros: filas.length,
    notaMetodologica:
      'Criterio institucional: Verde ≥ 7,00 (Aprobado) · Amarillo 4,00 a 6,99 (En proceso / Recuperación) · Rojo < 4,00 (Desaprobado) · Gris (Sin evaluar). Promedio calculado sobre trimestres evaluados.',
  };
}

/**
 * 2. Reporte de Alertas Tempranas (Académicas, Inasistencias y Convivencia)
 */
async function construirReporteAlertasTempranas(
  filtros: FiltrosReporteEjecutivo
): Promise<ReporteEjecutivoPayload> {
  const [{ cursosDivisiones }, alertasFull] = await Promise.all([
    obtenerCatalogoSeccionesYCursos(),
    calcularAlertasTempranasDirectivas(),
  ]);

  const querySearch = normalizarTextoBusqueda(filtros.search);

  const filtradas = alertasFull.alertas.filter((a) => {
    if (
      filtros.cursoDivision &&
      filtros.cursoDivision !== 'Todos' &&
      a.cursoDivision !== filtros.cursoDivision
    ) {
      return false;
    }
    if (filtros.categoria && filtros.categoria !== 'todas' && a.categoria !== filtros.categoria) {
      return false;
    }
    if (filtros.soloRiesgo && a.severidad !== 'critica') {
      return false;
    }
    if (filtros.semaforo && filtros.semaforo !== 'todos' && a.semaforo !== filtros.semaforo) {
      return false;
    }
    if (querySearch) {
      const hay = normalizarTextoBusqueda(
        `${a.nombreCompleto} ${a.dni} ${a.cursoDivision} ${a.tituloCategoria} ${a.tutorPadre} ${a.detalle}`
      );
      if (!hay.includes(querySearch)) return false;
    }
    return true;
  });

  const alumnosUnicos = new Set(filtradas.map((a) => a.alumnoId)).size;
  const preventivasInas = filtradas.filter(
    (a) => a.categoria === 'inasistencias_riesgo' && a.semaforo === 'amarillo'
  ).length;
  const criticasInas = filtradas.filter(
    (a) => a.categoria === 'inasistencias_riesgo' && a.semaforo === 'rojo'
  ).length;
  const promDesaprobados = filtradas.filter((a) => a.categoria === 'promedio_desaprobado').length;
  const convivenciaCritica = filtradas.filter(
    (a) => a.categoria === 'condicionalidad_convivencia' || a.categoria === 'sanciones_acumuladas'
  ).length;

  const filas: ReporteFila[] = filtradas.map((a) => ({
    id: a.id,
    semaforo: a.semaforo || (a.severidad === 'critica' ? 'rojo' : 'amarillo'),
    tonoFila: a.severidad === 'critica' ? 'critico' : 'preventivo',
    celdas: {
      estudiante: a.nombreCompleto,
      dniLegajo: a.dni || '-',
      cursoDivision: a.cursoDivision,
      categoriaLabel: a.tituloCategoria,
      indicador: a.valorPrincipal,
      semaforoLabel: a.severidad === 'critica' ? `Crítica · ${a.estadoEtiqueta || 'Riesgo'}` : `Preventiva · ${a.estadoEtiqueta || 'Atención'}`,
      tutorPadre: a.tutorPadre,
      accionDetalle: `${a.umbralTexto}. ${a.detalle}`,
    },
  }));

  const extras: Array<{ label: string; valor: string }> = [];
  if (filtros.categoria && filtros.categoria !== 'todas') {
    const labelsCat: Record<string, string> = {
      promedio_desaprobado: 'Promedios Desaprobados (< 4,00)',
      inasistencias_riesgo: 'Inasistencias en Riesgo (≥ 15 / L=25)',
      sanciones_acumuladas: 'Acumulación de Sanciones (> 3)',
      condicionalidad_convivencia: 'Estado Condicional / Sanción Grave',
    };
    extras.push({ label: 'Eje de Alerta', valor: labelsCat[filtros.categoria] || filtros.categoria });
  }
  if (filtros.soloRiesgo) {
    extras.push({ label: 'Severidad', valor: 'Solo Alertas Críticas' });
  }

  return {
    tipoReporte: 'alertas_tempranas',
    titulo: 'Reporte de Alertas Tempranas (Académicas, Inasistencias y Convivencia)',
    subtitulo: 'Detección preventiva de estudiantes en Alerta Preventiva (15–19,75), Crítica (≥ 20), Desaprobados o Condicionales',
    proposito: 'Gestión preventiva para evitar deserción, condición libre o cierre trimestral adverso sin intervención oportuna.',
    nombreArchivoBase: 'Reporte_Alertas_Tempranas',
    orientacionPdf: 'landscape',
    cicloLectivo: 2026,
    emitidoEnTexto: obtenerTextoFechaHora(new Date()),
    filtrosAplicados: construirFiltrosAplicadosTexto(filtros, extras),
    opcionesFiltro: { cursosDivisiones },
    kpis: [
      { id: 'unicos', label: 'Alumnos Únicos en Riesgo', valor: alumnosUnicos, sublabel: `${filtradas.length} alertas activas`, tono: 'navy' },
      { id: 'prev', label: 'Inasist. Preventivas (15–19,75)', valor: preventivasInas, sublabel: '60%–79% del límite', tono: 'amarillo' },
      { id: 'crit', label: 'Inasist. Críticas (≥ 20 / L=25)', valor: criticasInas, sublabel: 'Requiere citación tutor', tono: 'rojo' },
      { id: 'prom', label: 'Promedios Críticos (< 4,00)', valor: promDesaprobados, sublabel: 'Riesgo académico', tono: 'rojo' },
      { id: 'conv', label: 'Sanciones Graves / Condicional', valor: convivenciaCritica, sublabel: 'Convivencia y AEC', tono: 'amarillo' },
    ],
    columnas: [
      { key: 'estudiante', label: 'Estudiante', align: 'left', tipo: 'texto', anchoPdf: 36 },
      { key: 'dniLegajo', label: 'DNI', align: 'left', tipo: 'numero', anchoPdf: 20 },
      { key: 'cursoDivision', label: 'Curso / División', align: 'left', tipo: 'texto', anchoPdf: 28 },
      { key: 'categoriaLabel', label: 'Área / Alerta', align: 'left', tipo: 'texto', anchoPdf: 38 },
      { key: 'indicador', label: 'Indicador Calculado', align: 'left', tipo: 'numero', anchoPdf: 30 },
      { key: 'semaforoLabel', label: 'Nivel de Riesgo', align: 'left', tipo: 'semaforo', anchoPdf: 30 },
      { key: 'tutorPadre', label: 'Tutor / Padre', align: 'left', tipo: 'texto', anchoPdf: 32 },
      { key: 'accionDetalle', label: 'Umbral y Acción Sugerida', align: 'left', tipo: 'texto', anchoPdf: 58 },
    ],
    filas,
    totalRegistros: filas.length,
    notaMetodologica:
      'Umbrales vigentes: Inasistencias Preventivas 15 a 19,75 (Amarillo) y Críticas ≥ 20 sobre L=25 (Rojo) · Promedio desaprobado < 4,00 · Acumulación > 3 sanciones computables · Nivel 3 AEC pasa a estado Condicional.',
  };
}

/**
 * 3. Reporte Consolidado de Asistencias y Ausentismo (RN-02)
 */
async function construirReporteAsistenciasConsolidado(
  filtros: FiltrosReporteEjecutivo
): Promise<ReporteEjecutivoPayload> {
  const { mapaSecciones, mapaCursos, cursosDivisiones } = await obtenerCatalogoSeccionesYCursos();
  const [alumnos, regInas, asistenciasDiarias] = await Promise.all([
    User.find({ rol: 'Alumno', estado: 'Activo', activo: { $ne: false } })
      .select('nombre apellido dni legajo turno curso_id seccion_id perfil_metadata')
      .populate('curso_id', 'nombre_curso')
      .populate({
        path: 'seccion_id',
        select: 'nombre_seccion turno curso_id',
        populate: { path: 'curso_id', select: 'nombre_curso' },
      }),
    RegistroAcademico.find({ tipo: 'inasistencia', estado: { $ne: 'Inactivo' }, activo: { $ne: false } }).select(
      'alumno_id valor tipologiaAsistencia peso_falta horarioRegistro observacion fecha'
    ),
    Asistencia.find({ tipo_persona: 'Alumno' }).select(
      'persona_id estado tipologia peso_falta horario_llegada comentario fecha'
    ),
  ]);

  const hayRangoFechas = Boolean(filtros.fechaDesde || filtros.fechaHasta);

  interface AcumuladoAlumno {
    asistenciasCompletas: number;
    tardanzas025Cant: number;
    tardanzas050Cant: number;
    tardanzasPeso: number;
    justificadasPeso: number;
    injustificadasPeso: number;
    totalPesoEventos: number;
    ultimaFechaISO: string;
  }

  const mapaAcum = new Map<string, AcumuladoAlumno>();
  const getAcum = (aid: string): AcumuladoAlumno => {
    const ex = mapaAcum.get(aid);
    if (ex) return ex;
    const nuevo: AcumuladoAlumno = {
      asistenciasCompletas: 0,
      tardanzas025Cant: 0,
      tardanzas050Cant: 0,
      tardanzasPeso: 0,
      justificadasPeso: 0,
      injustificadasPeso: 0,
      totalPesoEventos: 0,
      ultimaFechaISO: '',
    };
    mapaAcum.set(aid, nuevo);
    return nuevo;
  };

  const acumularEvento = (
    aid: string,
    fechaRaw: Date | undefined,
    res: { peso: number; estadoBase: string; justificada: boolean }
  ) => {
    const fechaISO = extraerFechaISO(fechaRaw);
    if (!fechaEnRangoISO(fechaISO, filtros.fechaDesde, filtros.fechaHasta)) return;

    const ac = getAcum(aid);
    if (res.peso === 0) {
      ac.asistenciasCompletas++;
      return;
    }
    ac.totalPesoEventos = redondearDosDecimales(ac.totalPesoEventos + res.peso);
    if (res.estadoBase === 'Tardanza') {
      ac.tardanzasPeso = redondearDosDecimales(ac.tardanzasPeso + res.peso);
      if (res.peso >= 0.5) ac.tardanzas050Cant++;
      else ac.tardanzas025Cant++;
    } else if (res.justificada) {
      ac.justificadasPeso = redondearDosDecimales(ac.justificadasPeso + res.peso);
    } else {
      ac.injustificadasPeso = redondearDosDecimales(ac.injustificadasPeso + res.peso);
    }
    if (fechaISO && (!ac.ultimaFechaISO || fechaISO > ac.ultimaFechaISO)) {
      ac.ultimaFechaISO = fechaISO;
    }
  };

  for (const r of regInas as any[]) {
    const aid = String(r.alumno_id || '');
    if (!aid) continue;
    const res = resolverPesoYTipologiaAsistencia({
      tipologiaAsistencia: r.tipologiaAsistencia,
      valor: r.valor,
      peso_falta: r.peso_falta,
      horarioRegistro: r.horarioRegistro,
      observacion: r.observacion,
    });
    acumularEvento(aid, r.fecha, res);
  }

  for (const a of asistenciasDiarias as any[]) {
    const aid = String(a.persona_id || '');
    if (!aid) continue;
    const res = resolverPesoYTipologiaAsistencia({
      tipologia: a.tipologia,
      estado: a.estado,
      peso_falta: a.peso_falta,
      horario_llegada: a.horario_llegada,
      comentario: a.comentario,
    });
    acumularEvento(aid, a.fecha, res);
  }

  const querySearch = normalizarTextoBusqueda(filtros.search);

  interface FilaAsis {
    id: string;
    estudiante: string;
    dniLegajo: string;
    cursoDivision: string;
    asist0: number;
    tard025: number;
    tard050: number;
    justif: number;
    injustif: number;
    acumulado: number;
    evalRn02: ReturnType<typeof evaluarEstadoInasistenciasRN02>;
    ultimaFecha: string;
  }

  const listado: FilaAsis[] = [];

  for (const alu of alumnos as any[]) {
    const aid = String(alu._id);
    const { cursoDivision } = resolverCursoDivisionAlumno(alu, mapaSecciones, mapaCursos);
    if (
      filtros.cursoDivision &&
      filtros.cursoDivision !== 'Todos' &&
      cursoDivision !== filtros.cursoDivision
    ) {
      continue;
    }

    const ac = mapaAcum.get(aid) || {
      asistenciasCompletas: 0,
      tardanzas025Cant: 0,
      tardanzas050Cant: 0,
      tardanzasPeso: 0,
      justificadasPeso: 0,
      injustificadasPeso: 0,
      totalPesoEventos: 0,
      ultimaFechaISO: '',
    };

    const metaInas = Number(String(alu.perfil_metadata?.inasistencias || 0).replace(',', '.'));
    const acumulado = hayRangoFechas
      ? ac.totalPesoEventos
      : redondearDosDecimales(Math.max(ac.totalPesoEventos, Number.isNaN(metaInas) ? 0 : metaInas));

    const evalRn02 = evaluarEstadoInasistenciasRN02(acumulado);

    if (filtros.semaforo && filtros.semaforo !== 'todos' && evalRn02.semaforo !== filtros.semaforo) {
      continue;
    }
    if (filtros.soloRiesgo && evalRn02.semaforo === 'verde') {
      continue;
    }

    const estudiante = formatearNombrePersona(alu);
    const dniLegajo = formatearDniLegajo(alu);
    if (querySearch) {
      const hay = normalizarTextoBusqueda(
        `${estudiante} ${dniLegajo} ${cursoDivision} ${evalRn02.label}`
      );
      if (!hay.includes(querySearch)) continue;
    }

    listado.push({
      id: aid,
      estudiante,
      dniLegajo,
      cursoDivision,
      asist0: ac.asistenciasCompletas,
      tard025: ac.tardanzas025Cant,
      tard050: ac.tardanzas050Cant,
      justif: ac.justificadasPeso,
      injustif: ac.injustificadasPeso,
      acumulado,
      evalRn02,
      ultimaFecha: ac.ultimaFechaISO ? formatearFechaDDMMAAAA(ac.ultimaFechaISO) : '-',
    });
  }

  // Ordenar de mayor acumulado a menor para decisión rápida directiva
  listado.sort((a, b) => b.acumulado - a.acumulado || a.estudiante.localeCompare(b.estudiante, 'es'));

  const regulares = listado.filter((l) => l.evalRn02.semaforo === 'verde').length;
  const preventivos = listado.filter((l) => l.evalRn02.semaforo === 'amarillo').length;
  const criticos = listado.filter((l) => l.evalRn02.semaforo === 'rojo').length;
  const promedioFaltas =
    listado.length > 0
      ? formatearNumeroDecimalAr(
          redondearDosDecimales(
            listado.reduce((acc, l) => acc + l.acumulado, 0) / listado.length
          )
        )
      : '0';

  const filas: ReporteFila[] = listado.map((l) => ({
    id: l.id,
    semaforo: l.evalRn02.semaforo,
    tonoFila:
      l.evalRn02.semaforo === 'rojo'
        ? 'critico'
        : l.evalRn02.semaforo === 'amarillo'
          ? 'preventivo'
          : 'normal',
    celdas: {
      estudiante: l.estudiante,
      dniLegajo: l.dniLegajo,
      cursoDivision: l.cursoDivision,
      tardanzas025: l.tard025,
      tardanzas050: l.tard050,
      faltasJustificadas: formatearNumeroDecimalAr(l.justif),
      faltasInjustificadas: formatearNumeroDecimalAr(l.injustif),
      totalAcumulado: `${l.evalRn02.acumuladoTexto} / ${LIMITE_ANUAL_INASISTENCIAS}`,
      porcentajeLimite: l.evalRn02.porcentajeTexto,
      semaforoLabel:
        l.evalRn02.semaforo === 'rojo'
          ? 'Rojo · Alerta Crítica (≥ 20)'
          : l.evalRn02.semaforo === 'amarillo'
            ? 'Amarillo · Preventiva (15–19,75)'
            : 'Verde · Regular (< 15)',
    },
  }));

  const extras: Array<{ label: string; valor: string }> = [
    { label: 'Límite Anual (L)', valor: `${LIMITE_ANUAL_INASISTENCIAS} faltas` },
  ];
  if (filtros.soloRiesgo) {
    extras.push({ label: 'Foco', valor: 'Solo Alerta Preventiva y Crítica (≥ 15)' });
  } else if (filtros.semaforo && filtros.semaforo !== 'todos') {
    extras.push({ label: 'Estado Asistencia', valor: filtros.semaforo.toUpperCase() });
  }

  return {
    tipoReporte: 'asistencias_consolidado',
    titulo: 'Reporte Consolidado de Asistencias y Ausentismo',
    subtitulo: 'Cómputo fraccionado oficial (0 / 0,25 / 0,50 / 1,00), porcentaje respecto del límite anual (L=25) y riesgo de condición libre',
    proposito: 'Detectar cursos o períodos con ausentismo elevado y respaldar citaciones formales a familias o pedidos de reincorporación.',
    nombreArchivoBase: 'Reporte_Consolidado_Asistencias_Ausentismo',
    orientacionPdf: 'landscape',
    cicloLectivo: 2026,
    emitidoEnTexto: obtenerTextoFechaHora(new Date()),
    filtrosAplicados: construirFiltrosAplicadosTexto(filtros, extras),
    opcionesFiltro: { cursosDivisiones },
    kpis: [
      { id: 'total', label: 'Estudiantes Relevados', valor: listado.length, sublabel: 'Matrícula filtrada', tono: 'navy' },
      { id: 'regulares', label: 'Regular (< 15 faltas)', valor: regulares, sublabel: '< 60% límite', tono: 'verde' },
      { id: 'preventivo', label: 'Preventivo (15–19,75)', valor: preventivos, sublabel: '60%–79% límite', tono: 'amarillo' },
      { id: 'critico', label: 'Crítico (≥ 20 faltas)', valor: criticos, sublabel: 'Riesgo de Libre', tono: 'rojo' },
      { id: 'prom', label: 'Promedio Ausentismo', valor: `${promedioFaltas} / 25`, sublabel: 'Faltas por alumno', tono: 'neutral' },
    ],
    columnas: [
      { key: 'estudiante', label: 'Estudiante', align: 'left', tipo: 'texto', anchoPdf: 42 },
      { key: 'dniLegajo', label: 'DNI / Legajo', align: 'left', tipo: 'numero', anchoPdf: 26 },
      { key: 'cursoDivision', label: 'Curso / División', align: 'left', tipo: 'texto', anchoPdf: 34 },
      { key: 'tardanzas025', label: 'Tard. 0,25', align: 'right', tipo: 'numero', anchoPdf: 18 },
      { key: 'tardanzas050', label: 'Tard. 0,50', align: 'right', tipo: 'numero', anchoPdf: 18 },
      { key: 'faltasJustificadas', label: 'Justif. (1,00)', align: 'right', tipo: 'numero', anchoPdf: 22 },
      { key: 'faltasInjustificadas', label: 'Injust. (1,00)', align: 'right', tipo: 'numero', anchoPdf: 22 },
      { key: 'totalAcumulado', label: 'Total / Límite', align: 'right', tipo: 'numero', anchoPdf: 26 },
      { key: 'porcentajeLimite', label: '% Límite', align: 'right', tipo: 'numero', anchoPdf: 20 },
      { key: 'semaforoLabel', label: 'Estado Actual', align: 'left', tipo: 'semaforo', anchoPdf: 44 },
    ],
    filas,
    totalRegistros: filas.length,
    notaMetodologica:
      'Criterio institucional: Asistencia completa = 0 · Tardanza leve = 0,25 · Tardanza extendida = 0,50 · Inasistencia Justificada/Injustificada = 1,00. Preventivo ≥ 15 (60%) · Alerta Crítica ≥ 20 (80% de L=25).',
  };
}

/**
 * 4. Reporte de Convivencia, Sanciones e Intervenciones (RN-03)
 */
async function construirReporteConvivenciaSanciones(
  filtros: FiltrosReporteEjecutivo
): Promise<ReporteEjecutivoPayload> {
  const [{ mapaSecciones, mapaCursos, cursosDivisiones }, sancionesDocs] = await Promise.all([
    obtenerCatalogoSeccionesYCursos(),
    RegistroAcademico.find({ tipo: 'sancion', estado: { $ne: 'Inactivo' }, activo: { $ne: false } })
      .populate({
        path: 'alumno_id',
        select: 'nombre apellido dni legajo turno estado activo curso_id seccion_id perfil_metadata',
        populate: [
          { path: 'curso_id', select: 'nombre_curso' },
          { path: 'seccion_id', select: 'nombre_seccion turno curso_id', populate: { path: 'curso_id', select: 'nombre_curso' } },
        ],
      })
      .populate({
        path: 'materia_id',
        select: 'nombre_materia seccion_id',
        populate: { path: 'seccion_id', select: 'nombre_seccion curso_id', populate: { path: 'curso_id', select: 'nombre_curso' } },
      })
      .sort({ fecha: -1 }),
  ]);

  const querySearch = normalizarTextoBusqueda(filtros.search);

  interface SancionItem {
    id: string;
    fechaISO: string;
    fechaTexto: string;
    estudiante: string;
    dniLegajo: string;
    cursoDivision: string;
    nivel: 1 | 2 | 3;
    gravedad: string;
    condicionalidad: string;
    notificacionTutor: string;
    motivoDetalle: string;
    semaforo: 'verde' | 'amarillo' | 'rojo';
  }

  const items: SancionItem[] = [];

  for (const s of sancionesDocs as any[]) {
    const alu = s.alumno_id;
    if (!alu || alu.estado === 'Inactivo' || alu.activo === false) continue;

    const fechaISO = extraerFechaISO(s.fecha);
    if (!fechaEnRangoISO(fechaISO, filtros.fechaDesde, filtros.fechaHasta)) continue;

    const { cursoDivision } = resolverCursoDivisionAlumno(
      alu,
      mapaSecciones,
      mapaCursos,
      s.materia_id?.seccion_id
    );
    if (
      filtros.cursoDivision &&
      filtros.cursoDivision !== 'Todos' &&
      cursoDivision !== filtros.cursoDivision
    ) {
      continue;
    }

    const cfg = resolverGravedadSancionRN03(s.gravedad, s.valor);
    if (filtros.nivelGravedad && filtros.nivelGravedad !== 'todos' && String(cfg.nivel) !== filtros.nivelGravedad) {
      continue;
    }

    const esCondicional =
      cfg.cambiaEstadoACondicional ||
      s.estadoConvivenciaAplicado === 'Condicional' ||
      String(alu.perfil_metadata?.estado_convivencia || '').toLowerCase() === 'condicional';

    const condicionalidad = esCondicional ? 'Condicional' : 'Regular';
    const notificacionTutor = s.estadoNotificacion || 'Registrada';

    if (filtros.estado && filtros.estado !== 'todos') {
      if (filtros.estado === 'condicional' && !esCondicional) continue;
      if (filtros.estado === 'pendiente_firma' && notificacionTutor === 'Firmada / Acuse de Recibo') continue;
    }

    if (filtros.soloRiesgo && cfg.nivel < 3 && !esCondicional) {
      continue;
    }

    const estudiante = formatearNombrePersona(alu);
    const dniLegajo = formatearDniLegajo(alu);
    const materiaNombre = s.materia_id?.nombre_materia ? `[${s.materia_id.nombre_materia}] ` : '';
    const art = s.articuloAEC ? `Art. AEC ${s.articuloAEC} · ` : '';
    const motivoDetalle = `${art}${materiaNombre}${s.observacion || s.valor || '-'}`.trim();

    if (querySearch) {
      const hay = normalizarTextoBusqueda(
        `${estudiante} ${dniLegajo} ${cursoDivision} ${cfg.gravedad} ${notificacionTutor} ${motivoDetalle}`
      );
      if (!hay.includes(querySearch)) continue;
    }

    items.push({
      id: String(s._id),
      fechaISO,
      fechaTexto: formatearFechaDDMMAAAA(fechaISO || s.fecha),
      estudiante,
      dniLegajo,
      cursoDivision,
      nivel: cfg.nivel,
      gravedad: `Nivel ${cfg.nivel} · ${cfg.gravedad}`,
      condicionalidad,
      notificacionTutor,
      motivoDetalle,
      semaforo: cfg.semaforo,
    });
  }

  const nivel1 = items.filter((i) => i.nivel === 1).length;
  const nivel2 = items.filter((i) => i.nivel === 2).length;
  const nivel3 = items.filter((i) => i.nivel === 3).length;
  const condicionales = items.filter((i) => i.condicionalidad === 'Condicional').length;

  const filas: ReporteFila[] = items.map((i) => ({
    id: i.id,
    semaforo: i.semaforo,
    tonoFila: i.nivel === 3 ? 'critico' : i.nivel === 2 ? 'preventivo' : 'normal',
    celdas: {
      fecha: i.fechaTexto,
      estudiante: i.estudiante,
      dniLegajo: i.dniLegajo,
      cursoDivision: i.cursoDivision,
      nivelSancion: i.gravedad,
      condicionalidad: i.condicionalidad,
      notificacionTutor: i.notificacionTutor,
      motivoDetalle: i.motivoDetalle,
    },
  }));

  const extras: Array<{ label: string; valor: string }> = [];
  if (filtros.nivelGravedad && filtros.nivelGravedad !== 'todos') {
    extras.push({ label: 'Nivel AEC', valor: `Nivel ${filtros.nivelGravedad}` });
  }
  if (filtros.estado && filtros.estado !== 'todos') {
    extras.push({ label: 'Estado Seguimiento', valor: filtros.estado });
  }

  return {
    tipoReporte: 'convivencia_sanciones',
    titulo: 'Reporte de Convivencia, Sanciones e Intervenciones (AEC)',
    subtitulo: 'Seguimiento del Acuerdo Escolar de Convivencia: niveles progresivos, condicionalidad y notificación a familias',
    proposito: 'Revisar el clima escolar y el seguimiento formal del AEC con respaldo institucional unificado.',
    nombreArchivoBase: 'Reporte_Convivencia_Sanciones_Intervenciones',
    orientacionPdf: 'landscape',
    cicloLectivo: 2026,
    emitidoEnTexto: obtenerTextoFechaHora(new Date()),
    filtrosAplicados: construirFiltrosAplicadosTexto(filtros, extras),
    opcionesFiltro: { cursosDivisiones },
    kpis: [
      { id: 'total', label: 'Incidencias Registradas', valor: items.length, sublabel: 'Activas en período', tono: 'navy' },
      { id: 'n1', label: 'Nivel 1 · Observación', valor: nivel1, sublabel: 'Sin cómputo numérico', tono: 'verde' },
      { id: 'n2', label: 'Nivel 2 · Apercibimiento', valor: nivel2, sublabel: 'Notificación escrita', tono: 'amarillo' },
      { id: 'n3', label: 'Nivel 3 · Sanción Grave', valor: nivel3, sublabel: `${condicionales} en Condicional`, tono: 'rojo' },
    ],
    columnas: [
      { key: 'fecha', label: 'Fecha', align: 'left', tipo: 'fecha', anchoPdf: 22 },
      { key: 'estudiante', label: 'Estudiante', align: 'left', tipo: 'texto', anchoPdf: 38 },
      { key: 'dniLegajo', label: 'DNI / Legajo', align: 'left', tipo: 'numero', anchoPdf: 24 },
      { key: 'cursoDivision', label: 'Curso / Div.', align: 'left', tipo: 'texto', anchoPdf: 28 },
      { key: 'nivelSancion', label: 'Nivel / Sanción AEC', align: 'left', tipo: 'semaforo', anchoPdf: 42 },
      { key: 'condicionalidad', label: 'Condicionalidad', align: 'left', tipo: 'estado', anchoPdf: 24 },
      { key: 'notificacionTutor', label: 'Notificación Tutor', align: 'left', tipo: 'estado', anchoPdf: 32 },
      { key: 'motivoDetalle', label: 'Detalle / Art. AEC', align: 'left', tipo: 'texto', anchoPdf: 62 },
    ],
    filas,
    totalRegistros: filas.length,
    notaMetodologica:
      'Acuerdo Escolar de Convivencia: Nivel 1 Observación (sin cómputo) · Nivel 2 Apercibimiento formal (computa 1) · Nivel 3 Sanción grave/Suspensión (cambia a estado Condicional y exige notificación/firma del tutor).',
  };
}

/**
 * 5. Reporte de Inasistencias y Novedades del Personal (Docente y No Docente)
 */
async function construirReportePersonalNovedades(
  filtros: FiltrosReporteEjecutivo
): Promise<ReporteEjecutivoPayload> {
  const [{ cursosDivisiones }, solPersonal, asistenciasPersonal, registrosDocentes] = await Promise.all([
    obtenerCatalogoSeccionesYCursos(),
    AsistenciaDocente.find({})
      .populate('docente_id', 'nombre apellido dni legajo rol cargo asignatura perfil_metadata')
      .populate('revisado_por', 'nombre apellido dni rol')
      .sort({ fecha: -1 }),
    Asistencia.find({ tipo_persona: { $in: ['Docente', 'No Docente'] } })
      .populate('persona_id', 'nombre apellido dni legajo rol cargo asignatura perfil_metadata')
      .sort({ fecha: -1 }),
    RegistroDocente.find({})
      .populate('docente_id', 'nombre apellido dni legajo rol cargo asignatura perfil_metadata')
      .sort({ fecha: -1 }),
  ]);

  interface NovedadPersonalItem {
    id: string;
    fechaISO: string;
    fechaTexto: string;
    agente: string;
    dniLegajo: string;
    rol: string;
    rolCargo: string;
    novedadTipo: string;
    estadoConfirmacion: string;
    revisadoPor: string;
    justificacionMotivo: string;
    semaforo: 'verde' | 'amarillo' | 'rojo';
  }

  const items: NovedadPersonalItem[] = [];

  // 1. Solicitudes / registros en AsistenciaDocente
  for (const s of solPersonal as any[]) {
    const ag = s.docente_id;
    if (!ag) continue;
    const fechaISO = extraerFechaISO(s.fecha || s.createdAt);
    if (!fechaEnRangoISO(fechaISO, filtros.fechaDesde, filtros.fechaHasta)) continue;

    const rol = ag.rol || 'Docente';
    const cargoArea = ag.cargo || ag.perfil_metadata?.cargo || (rol === 'Docente' ? ag.asignatura || 'Docente' : 'Personal Administrativo');
    const rev = s.revisado_por ? `${formatearNombrePersona(s.revisado_por)} (${s.revisado_por.rol || 'Director'})` : '-';

    const estado = s.estado || 'Pendiente';
    const novedadTipo =
      estado === 'Pendiente' || estado === 'Aprobada' || estado === 'Desaprobada'
        ? 'Solicitud de Inasistencia / Licencia'
        : `Control Diario (${estado})`;

    const semaforo: 'verde' | 'amarillo' | 'rojo' =
      estado === 'Presente' || estado === 'Aprobada'
        ? 'verde'
        : estado === 'Ausente' || estado === 'Desaprobada'
          ? 'rojo'
          : 'amarillo';

    const partesMotivo = [s.motivo, s.observacion, s.motivo_rechazo ? `Motivo rechazo: ${s.motivo_rechazo}` : '']
      .filter(Boolean)
      .join(' · ');

    items.push({
      id: `ad_${s._id}`,
      fechaISO,
      fechaTexto: formatearFechaDDMMAAAA(fechaISO || s.fecha),
      agente: formatearNombrePersona(ag),
      dniLegajo: formatearDniLegajo(ag),
      rol,
      rolCargo: `${rol} · ${cargoArea}`,
      novedadTipo,
      estadoConfirmacion: estado,
      revisadoPor: rev !== '-' ? rev : estado === 'Pendiente' ? 'Pendiente de Dirección' : 'Control Institucional',
      justificacionMotivo: partesMotivo || (s.adjunto_nombre ? `Adjunto: ${s.adjunto_nombre}` : '-'),
      semaforo,
    });
  }

  // 2. Asistencias diarias cargadas en colección Asistencia para Docente / No Docente
  for (const a of asistenciasPersonal as any[]) {
    const ag = a.persona_id;
    if (!ag) continue;
    const fechaISO = extraerFechaISO(a.fecha);
    if (!fechaEnRangoISO(fechaISO, filtros.fechaDesde, filtros.fechaHasta)) continue;

    const rol = a.tipo_persona || ag.rol || 'Docente';
    const cargoArea = ag.cargo || ag.perfil_metadata?.cargo || rol;
    const estado = a.estado || 'Presente';
    const semaforo: 'verde' | 'amarillo' | 'rojo' =
      estado === 'Presente' ? 'verde' : estado === 'Tardanza' ? 'amarillo' : 'rojo';

    items.push({
      id: `as_${a._id}`,
      fechaISO,
      fechaTexto: formatearFechaDDMMAAAA(fechaISO || a.fecha),
      agente: formatearNombrePersona(ag),
      dniLegajo: formatearDniLegajo(ag),
      rol,
      rolCargo: `${rol} · ${cargoArea}`,
      novedadTipo: a.tipologia || `Parte Diario (${estado})`,
      estadoConfirmacion: estado,
      revisadoPor: 'Preceptoría / Secretaría',
      justificacionMotivo: a.comentario || (a.horario_llegada ? `Ingreso: ${a.horario_llegada}` : '-'),
      semaforo,
    });
  }

  // 3. Actas e inasistencias formales en RegistroDocente
  for (const r of registrosDocentes as any[]) {
    const ag = r.docente_id;
    if (!ag) continue;
    const fechaISO = extraerFechaISO(r.fecha);
    if (!fechaEnRangoISO(fechaISO, filtros.fechaDesde, filtros.fechaHasta)) continue;

    const rol = ag.rol || 'Docente';
    const cargoArea = ag.cargo || ag.perfil_metadata?.cargo || ag.asignatura || rol;
    const esActa = r.tipo === 'acta';

    items.push({
      id: `rd_${r._id}`,
      fechaISO,
      fechaTexto: formatearFechaDDMMAAAA(fechaISO || r.fecha),
      agente: formatearNombrePersona(ag),
      dniLegajo: formatearDniLegajo(ag),
      rol,
      rolCargo: `${rol} · ${cargoArea}`,
      novedadTipo: esActa ? 'Acta Administrativa' : 'Inasistencia Formal',
      estadoConfirmacion: esActa ? 'Acta Registrada' : 'Ausente',
      revisadoPor: 'Equipo Directivo / Preceptoría',
      justificacionMotivo: r.motivo_observacion || '-',
      semaforo: esActa ? 'amarillo' : 'rojo',
    });
  }

  const querySearch = normalizarTextoBusqueda(filtros.search);
  const filtrados = items.filter((item) => {
    if (filtros.rolPersonal && filtros.rolPersonal !== 'Todos' && item.rol !== filtros.rolPersonal) {
      return false;
    }
    if (filtros.estado && filtros.estado !== 'todos' && item.estadoConfirmacion !== filtros.estado) {
      return false;
    }
    if (filtros.soloRiesgo && item.estadoConfirmacion === 'Presente') {
      return false;
    }
    if (querySearch) {
      const hay = normalizarTextoBusqueda(
        `${item.agente} ${item.dniLegajo} ${item.rolCargo} ${item.novedadTipo} ${item.estadoConfirmacion} ${item.justificacionMotivo}`
      );
      if (!hay.includes(querySearch)) return false;
    }
    return true;
  });

  filtrados.sort((a, b) => b.fechaISO.localeCompare(a.fechaISO) || a.agente.localeCompare(b.agente, 'es'));

  const pendientes = filtrados.filter((i) => i.estadoConfirmacion === 'Pendiente').length;
  const aprobadas = filtrados.filter((i) => i.estadoConfirmacion === 'Aprobada' || i.estadoConfirmacion === 'Presente').length;
  const ausenciasLic = filtrados.filter((i) =>
    ['Ausente', 'Licencia', 'Tardanza', 'Desaprobada'].includes(i.estadoConfirmacion)
  ).length;
  const cantDocentes = filtrados.filter((i) => i.rol === 'Docente').length;
  const cantNoDocentes = filtrados.filter((i) => i.rol === 'No Docente').length;

  const filas: ReporteFila[] = filtrados.map((i) => ({
    id: i.id,
    semaforo: i.semaforo,
    tonoFila: i.semaforo === 'rojo' ? 'critico' : i.semaforo === 'amarillo' ? 'preventivo' : 'normal',
    celdas: {
      fecha: i.fechaTexto,
      agente: i.agente,
      dniLegajo: i.dniLegajo,
      rolCargo: i.rolCargo,
      novedadTipo: i.novedadTipo,
      estadoConfirmacion: i.estadoConfirmacion,
      revisadoPor: i.revisadoPor,
      justificacionMotivo: i.justificacionMotivo,
    },
  }));

  const extras: Array<{ label: string; valor: string }> = [
    { label: 'Rol Personal', valor: filtros.rolPersonal || 'Todos (Docente y No Docente)' },
  ];
  if (filtros.estado && filtros.estado !== 'todos') {
    extras.push({ label: 'Estado', valor: filtros.estado });
  }

  return {
    tipoReporte: 'personal_novedades',
    titulo: 'Reporte de Inasistencias y Novedades del Personal (Docente y No Docente)',
    subtitulo: 'Control operativo de cobertura de cursos/áreas, solicitudes de licencia, actas y confirmación directiva',
    proposito: 'Organización operativa cotidiana, reemplazos docentes y control administrativo de asistencia del personal.',
    nombreArchivoBase: 'Reporte_Personal_Inasistencias_Novedades',
    orientacionPdf: 'landscape',
    cicloLectivo: 2026,
    emitidoEnTexto: obtenerTextoFechaHora(new Date()),
    filtrosAplicados: construirFiltrosAplicadosTexto(
      { ...filtros, cursoDivision: undefined },
      extras
    ),
    opcionesFiltro: { cursosDivisiones },
    kpis: [
      { id: 'total', label: 'Total Novedades', valor: filtrados.length, sublabel: `${cantDocentes} Doc. · ${cantNoDocentes} No Doc.`, tono: 'navy' },
      { id: 'pend', label: 'Pendientes de Revisión', valor: pendientes, sublabel: 'Requiere resolución', tono: 'amarillo' },
      { id: 'aprob', label: 'Aprobadas / Presentes', valor: aprobadas, sublabel: 'Confirmadas', tono: 'verde' },
      { id: 'aus', label: 'Ausencias / Lic. / Tard.', valor: ausenciasLic, sublabel: 'Impactan cobertura', tono: 'rojo' },
    ],
    columnas: [
      { key: 'fecha', label: 'Período / Fecha', align: 'left', tipo: 'fecha', anchoPdf: 22 },
      { key: 'agente', label: 'Agente (Apellido, Nombre)', align: 'left', tipo: 'texto', anchoPdf: 36 },
      { key: 'dniLegajo', label: 'DNI / Legajo', align: 'left', tipo: 'numero', anchoPdf: 24 },
      { key: 'rolCargo', label: 'Rol / Área', align: 'left', tipo: 'texto', anchoPdf: 34 },
      { key: 'novedadTipo', label: 'Tipo de Novedad', align: 'left', tipo: 'texto', anchoPdf: 38 },
      { key: 'estadoConfirmacion', label: 'Confirmación', align: 'left', tipo: 'semaforo', anchoPdf: 26 },
      { key: 'revisadoPor', label: 'Revisado / Confirmado por', align: 'left', tipo: 'texto', anchoPdf: 34 },
      { key: 'justificacionMotivo', label: 'Justificación Asociada', align: 'left', tipo: 'texto', anchoPdf: 58 },
    ],
    filas,
    totalRegistros: filas.length,
    notaMetodologica:
      'Consolida solicitudes de inasistencia/licencia revisadas por Dirección, registros diarios de asistencia del personal y actas administrativas de preceptoría.',
  };
}

/**
 * 6. Reporte de Auditoría y Cierre Trimestral
 */
async function construirReporteAuditoriaCierre(
  filtros: FiltrosReporteEjecutivo
): Promise<ReporteEjecutivoPayload> {
  const [{ cursosDivisiones }, periodosDocs, auditDocs, rectificacionesDocs] = await Promise.all([
    obtenerCatalogoSeccionesYCursos(),
    PeriodoTrimestre.find({}).sort({ trimestre: 1 }),
    AuditLog.find({}).sort({ createdAt: -1 }).limit(350),
    RegistroAcademico.find({
      tipo: 'nota',
      'historialCambios.0': { $exists: true },
    })
      .populate('alumno_id', 'nombre apellido dni')
      .populate('materia_id', 'nombre_materia')
      .sort({ updatedAt: -1 }),
  ]);

  const periodosMap = new Map<number, PeriodoTrimestreResumen>();
  for (const t of [1, 2, 3]) {
    const doc = (periodosDocs as any[]).find((p) => Number(p.trimestre) === t);
    periodosMap.set(t, {
      trimestre: t,
      anioLectivo: doc?.anioLectivo || 2026,
      estado: doc?.estado || 'abierto',
      actualizadoPorNombre: doc?.actualizadoPorNombre || 'Sin modificaciones',
      fechaCambioTexto: doc?.fechaCambio ? formatearFechaHoraDDMMAAAAHHMM(doc.fechaCambio) : '-',
    });
  }
  const periodosTrimestre = Array.from(periodosMap.values());

  interface EventoAuditReporte {
    id: string;
    fechaOrdenMs: number;
    fechaHoraTexto: string;
    fechaISO: string;
    ticket: string;
    categoriaKey: string;
    categoriaLabel: string;
    accionDetalle: string;
    afectado: string;
    responsable: string;
    trimestreMeta?: number | null;
    semaforo: 'verde' | 'amarillo' | 'rojo';
  }

  const eventos: EventoAuditReporte[] = [];
  const labelCat: Record<string, string> = {
    calificacion: 'Calificación',
    asistencia: 'Asistencia',
    sancion: 'Sanción / Convivencia',
    usuario_vinculo: 'Usuarios, Roles y Bajas',
  };

  for (const log of auditDocs as any[]) {
    const dt = log.createdAt ? new Date(log.createdAt) : new Date();
    const fechaISO = extraerFechaISO(dt);
    if (!fechaEnRangoISO(fechaISO, filtros.fechaDesde, filtros.fechaHasta)) continue;

    const trimMeta = log.metadata?.trimestre ? Number(log.metadata.trimestre) : null;
    if (filtros.trimestre && filtros.trimestre !== 'todos' && trimMeta && String(trimMeta) !== filtros.trimestre) {
      continue;
    }

    const actor = [log.actor_apellido, log.actor_nombre].filter(Boolean).join(', ') || 'Sistema';
    const responsable = `${actor} (${log.actor_dni || '-'} · ${log.actor_rol || '-'})`;
    const objNombre = [log.objetivo_apellido, log.objetivo_nombre].filter(Boolean).join(', ');
    const afectado = objNombre ? `${objNombre} (DNI ${log.objetivo_dni || '-'})` : log.entidad || '-';

    const accionTxt = `${log.accion}${log.detalle ? ` — ${log.detalle}` : ''}`;
    const esSensibleRojo =
      String(log.accion).toLowerCase().includes('baja') ||
      String(log.accion).toLowerCase().includes('cerrad') ||
      String(log.accion).toLowerCase().includes('condicional') ||
      String(log.accion).toLowerCase().includes('rectif');

    eventos.push({
      id: `log_${log._id}`,
      fechaOrdenMs: dt.getTime(),
      fechaHoraTexto: formatearFechaHoraDDMMAAAAHHMM(dt),
      fechaISO,
      ticket: log.ticket || '-',
      categoriaKey: log.categoria || 'usuario_vinculo',
      categoriaLabel: labelCat[log.categoria] || log.categoria,
      accionDetalle: accionTxt,
      afectado,
      responsable,
      trimestreMeta: trimMeta,
      semaforo: esSensibleRojo ? 'rojo' : log.categoria === 'calificacion' ? 'amarillo' : 'verde',
    });
  }

  // Incluir rectificaciones de notas registradas en historialCambios (para respaldo completo de cierre trimestral)
  for (const reg of rectificacionesDocs as any[]) {
    const cambios = Array.isArray(reg.historialCambios) ? reg.historialCambios : [];
    const alu = reg.alumno_id;
    const matNombre = reg.materia_id?.nombre_materia || 'Materia';
    const trimReg = reg.trimestre ? Number(reg.trimestre) : null;

    if (filtros.trimestre && filtros.trimestre !== 'todos' && trimReg && String(trimReg) !== filtros.trimestre) {
      continue;
    }

    cambios.forEach((c: any, idx: number) => {
      const dt = c.fecha ? new Date(c.fecha) : new Date(reg.updatedAt || Date.now());
      const fechaISO = extraerFechaISO(dt);
      if (!fechaEnRangoISO(fechaISO, filtros.fechaDesde, filtros.fechaHasta)) return;

      eventos.push({
        id: `rect_${reg._id}_${idx}`,
        fechaOrdenMs: dt.getTime(),
        fechaHoraTexto: formatearFechaHoraDDMMAAAAHHMM(dt),
        fechaISO,
        ticket: `RECT-T${trimReg || '?'}-${String(reg._id).slice(-5).toUpperCase()}`,
        categoriaKey: 'calificacion',
        categoriaLabel: 'Rectificación de Nota',
        accionDetalle: `${matNombre} (T${trimReg || '-'}): ${c.notaAnterior} → ${c.notaNueva} · Motivo: ${c.motivo}`,
        afectado: alu ? `${alu.apellido}, ${alu.nombre} (DNI ${alu.dni || '-'})` : 'Estudiante',
        responsable: `${c.usuarioNombre || 'Dirección'} (Autorización Directiva)`,
        trimestreMeta: trimReg,
        semaforo: 'rojo',
      });
    });
  }

  const querySearch = normalizarTextoBusqueda(filtros.search);
  const filtrados = eventos.filter((ev) => {
    if (filtros.categoria && filtros.categoria !== 'todas' && ev.categoriaKey !== filtros.categoria) {
      return false;
    }
    if (filtros.soloRiesgo && ev.semaforo === 'verde') {
      return false;
    }
    if (querySearch) {
      const hay = normalizarTextoBusqueda(
        `${ev.ticket} ${ev.categoriaLabel} ${ev.accionDetalle} ${ev.afectado} ${ev.responsable}`
      );
      if (!hay.includes(querySearch)) return false;
    }
    return true;
  });

  filtrados.sort((a, b) => b.fechaOrdenMs - a.fechaOrdenMs);

  const califCount = filtrados.filter((e) => e.categoriaKey === 'calificacion').length;
  const asisSancCount = filtrados.filter(
    (e) => e.categoriaKey === 'asistencia' || e.categoriaKey === 'sancion'
  ).length;
  const usuCount = filtrados.filter((e) => e.categoriaKey === 'usuario_vinculo').length;
  const cerradosCount = periodosTrimestre.filter((p) => p.estado === 'cerrado').length;
  const estadoPeriodosTxt = periodosTrimestre
    .map((p) => `T${p.trimestre}: ${p.estado === 'cerrado' ? 'Cerrado' : 'Abierto'}`)
    .join(' · ');

  const filas: ReporteFila[] = filtrados.map((ev) => ({
    id: ev.id,
    semaforo: ev.semaforo,
    tonoFila: ev.semaforo === 'rojo' ? 'critico' : ev.semaforo === 'amarillo' ? 'preventivo' : 'normal',
    celdas: {
      fechaHora: ev.fechaHoraTexto,
      ticket: ev.ticket,
      categoriaLabel: ev.categoriaLabel,
      accionDetalle: ev.accionDetalle,
      afectado: ev.afectado,
      responsable: ev.responsable,
    },
  }));

  const extras: Array<{ label: string; valor: string }> = [
    { label: 'Trimestres', valor: estadoPeriodosTxt },
  ];
  if (filtros.trimestre && filtros.trimestre !== 'todos') {
    extras.push({ label: 'Trimestre Auditado', valor: `${filtros.trimestre}° Trimestre` });
  }
  if (filtros.categoria && filtros.categoria !== 'todas') {
    extras.push({ label: 'Categoría', valor: labelCat[filtros.categoria] || filtros.categoria });
  }

  return {
    tipoReporte: 'auditoria_cierre',
    titulo: 'Reporte de Auditoría y Cierre Trimestral',
    subtitulo: 'Respaldo institucional inmutable con tickets correlativos (TKT), rectificaciones en período cerrado y trazabilidad de cambios sensibles',
    proposito: 'Respaldar el cierre oficial de trimestre (T1/T2/T3) y auditar modificaciones académicas, disciplinarias o de legajo.',
    nombreArchivoBase: 'Reporte_Auditoria_Cierre_Trimestral',
    orientacionPdf: 'landscape',
    cicloLectivo: 2026,
    emitidoEnTexto: obtenerTextoFechaHora(new Date()),
    filtrosAplicados: construirFiltrosAplicadosTexto({ ...filtros, cursoDivision: undefined }, extras),
    opcionesFiltro: {
      cursosDivisiones,
      periodosTrimestre,
    },
    kpis: [
      { id: 'total', label: 'Eventos Auditados', valor: filtrados.length, sublabel: 'Trazabilidad activa', tono: 'navy' },
      { id: 'periodos', label: 'Trimestres Cerrados', valor: `${cerradosCount} / 3`, sublabel: estadoPeriodosTxt, tono: cerradosCount > 0 ? 'verde' : 'neutral' },
      { id: 'calif', label: 'Calificaciones / Rectif.', valor: califCount, sublabel: 'Notas y rectificaciones', tono: 'amarillo' },
      { id: 'asis', label: 'Asistencias / Sanciones', valor: asisSancCount, sublabel: 'Asistencia y convivencia', tono: 'rojo' },
      { id: 'usu', label: 'Usuarios / Vínculos / Bajas', valor: usuCount, sublabel: 'Identidad y bajas lógicas', tono: 'neutral' },
    ],
    columnas: [
      { key: 'fechaHora', label: 'Fecha y Hora', align: 'left', tipo: 'fecha', anchoPdf: 30 },
      { key: 'ticket', label: 'N° Ticket', align: 'left', tipo: 'numero', anchoPdf: 30 },
      { key: 'categoriaLabel', label: 'Categoría', align: 'left', tipo: 'semaforo', anchoPdf: 34 },
      { key: 'accionDetalle', label: 'Acción / Cambio Auditado', align: 'left', tipo: 'texto', anchoPdf: 76 },
      { key: 'afectado', label: 'Sujeto Afectado', align: 'left', tipo: 'texto', anchoPdf: 48 },
      { key: 'responsable', label: 'Usuario Responsable', align: 'left', tipo: 'texto', anchoPdf: 54 },
    ],
    filas,
    totalRegistros: filas.length,
    notaMetodologica: `Estado de Períodos Trimestrales: ${periodosTrimestre
      .map((p) => `T${p.trimestre} (${p.estado.toUpperCase()} — ${p.actualizadoPorNombre})`)
      .join(' | ')}. Todos los eventos preservan ticket correlativo, usuario responsable y marca temporal.`,
  };
}

export async function generarPayloadReporteEjecutivo(
  filtros: FiltrosReporteEjecutivo
): Promise<ReporteEjecutivoPayload> {
  switch (filtros.tipoReporte) {
    case 'rendimiento_semaforo':
      return construirReporteRendimientoSemaforo(filtros);
    case 'alertas_tempranas':
      return construirReporteAlertasTempranas(filtros);
    case 'asistencias_consolidado':
      return construirReporteAsistenciasConsolidado(filtros);
    case 'convivencia_sanciones':
      return construirReporteConvivenciaSanciones(filtros);
    case 'personal_novedades':
      return construirReportePersonalNovedades(filtros);
    case 'auditoria_cierre':
      return construirReporteAuditoriaCierre(filtros);
    default:
      return construirReporteRendimientoSemaforo(filtros);
  }
}
