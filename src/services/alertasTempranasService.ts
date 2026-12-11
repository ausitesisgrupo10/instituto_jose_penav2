/**
 * @archivo src/services/alertasTempranasService.ts
 * @descripción Servicio de detección automática de Alertas Tempranas (Directiva y Preceptoría):
 * 1. Alumnos con promedio trimestral desaprobado (< 4,00).
 * 2. Alumnos según Regla RN-02 de Cómputo de Inasistencias (L = 25):
 *    - Verde (< 15): Regular (Normal)
 *    - Amarillo (15 a 19,75 — 60% a 79%): Alerta Preventiva -> notifica a Equipo Directivo y Preceptoría
 *    - Rojo (>= 20 — >= 80%): Alerta Crítica (Riesgo de Libre) -> citación formal a padres/tutores o solicitud de reincorporación
 * 3. Alumnos con acumulación de cantidad de sanciones (> 3).
 */

import { User } from '../models/User.js';
import { Curso } from '../models/Curso.js';
import { Seccion } from '../models/Seccion.js';
import { Parentesco } from '../models/Parentesco.js';
import { RegistroAcademico } from '../models/RegistroAcademico.js';
import { Asistencia } from '../models/Asistencia.js';
import { evaluarEstadoPromedio } from '../utils/estadoPromedio.js';
import {
  evaluarEstadoInasistenciasRN02,
  evaluarEstadoSancionesRN02,
  formatearNumeroDecimalAr,
  LIMITE_ANUAL_INASISTENCIAS,
  redondearDosDecimales,
  resolverPesoYTipologiaAsistencia,
  SemaforoRN02,
  UMBRAL_CRITICO_INASISTENCIAS,
  UMBRAL_PREVENTIVO_INASISTENCIAS,
} from '../utils/inasistenciasRn02.js';
import {
  EstadoConvivenciaAlumno,
  evaluarResumenConvivenciaRN03,
  resolverGravedadSancionRN03,
} from '../utils/sancionesRn03.js';

export type CategoriaAlertaTemprana =
  | 'promedio_desaprobado'
  | 'inasistencias_riesgo'
  | 'sanciones_acumuladas'
  | 'condicionalidad_convivencia';

export interface AlertaTempranaItem {
  id: string;
  categoria: CategoriaAlertaTemprana;
  tituloCategoria: string;
  severidad: 'critica' | 'alta';
  semaforo?: SemaforoRN02;
  estadoEtiqueta?: string;
  requiereCitacion?: boolean;
  estadoConvivencia?: EstadoConvivenciaAlumno;
  requiereGabinete?: boolean;
  estadoGabinete?: string;
  requiereFirmaTutor?: boolean;
  estadoNotificacionTutor?: string;
  alumnoId: string;
  dni: string;
  apellido: string;
  nombre: string;
  nombreCompleto: string;
  cursoDivision: string;
  turno: string;
  tutorPadre: string;
  trimestre?: number;
  valorPrincipal: string;
  valorNumerico: number;
  umbralTexto: string;
  detalle: string;
  rutaDestino: 'registros' | 'asistencias' | 'abm_alumnos';
}

export interface ResumenAlertasTempranas {
  totalAlertas: number;
  resumen: {
    promedioDesaprobado: number;
    inasistenciasRiesgo: number;
    inasistenciasPreventivas: number;
    inasistenciasCriticas: number;
    sancionesAcumuladas: number;
    condicionalesConvivencia: number;
    alumnosUnicosEnRiesgo: number;
  };
  reglas: {
    promedioMenorA: number;
    inasistenciasMayorA: number;
    inasistenciasLimiteAnual: number;
    inasistenciasPreventivoDesde: number;
    inasistenciasCriticoDesde: number;
    sancionesMayorA: number;
  };
  generadoEn: string;
  alertas: AlertaTempranaItem[];
}

export interface ResumenInasistenciasAlumnoRN02 {
  acumulado: number;
  acumuladoTexto: string;
  justificadas: number;
  injustificadas: number;
  tardanzas: number;
  ultimaFecha: string;
  evaluacion: ReturnType<typeof evaluarEstadoInasistenciasRN02>;
}

function formatearPersona(u?: { nombre?: string; apellido?: string } | null): string {
  if (!u) return '-';
  if (u.nombre === 'Tutor/Padre') {
    return `${u.nombre} ${u.apellido || ''}`.trim();
  }
  return [u.apellido, u.nombre].filter(Boolean).join(', ') || '-';
}

/**
 * Calcula en tiempo real el acumulado ponderado RN-02 por alumno activo combinando RegistroAcademico y Asistencia.
 */
export async function calcularMapaInasistenciasRN02PorAlumno(
  alumnoIds?: string[]
): Promise<Map<string, ResumenInasistenciasAlumnoRN02>> {
  const filtroReg: Record<string, any> = {
    tipo: 'inasistencia',
    estado: { $ne: 'Inactivo' },
  };
  const filtroAsist: Record<string, any> = {
    tipo_persona: 'Alumno',
    estado: { $in: ['Ausente', 'Tardanza'] },
  };

  if (alumnoIds && alumnoIds.length > 0) {
    filtroReg.alumno_id = { $in: alumnoIds };
    filtroAsist.persona_id = { $in: alumnoIds };
  }

  const [registrosInas, asistencias] = await Promise.all([
    RegistroAcademico.find(filtroReg).select(
      'alumno_id valor tipologiaAsistencia peso_falta horarioRegistro observacion fecha'
    ),
    Asistencia.find(filtroAsist).select(
      'persona_id estado tipologia peso_falta horario_llegada comentario fecha'
    ),
  ]);

  const acumulados = new Map<
    string,
    { acumulado: number; justificadas: number; injustificadas: number; tardanzas: number; ultimaFecha: string }
  >();

  const acumular = (
    aid: string,
    fecha: Date | undefined,
    res: { peso: number; estadoBase: string; justificada: boolean }
  ) => {
    if (res.peso <= 0) return;
    const actual = acumulados.get(aid) || {
      acumulado: 0,
      justificadas: 0,
      injustificadas: 0,
      tardanzas: 0,
      ultimaFecha: '',
    };
    actual.acumulado = redondearDosDecimales(actual.acumulado + res.peso);
    if (res.estadoBase === 'Tardanza') {
      actual.tardanzas = redondearDosDecimales(actual.tardanzas + res.peso);
    } else if (res.justificada) {
      actual.justificadas = redondearDosDecimales(actual.justificadas + res.peso);
    } else {
      actual.injustificadas = redondearDosDecimales(actual.injustificadas + res.peso);
    }
    const fechaISO = fecha ? new Date(fecha).toISOString().split('T')[0] : '';
    if (fechaISO && (!actual.ultimaFecha || fechaISO > actual.ultimaFecha)) {
      actual.ultimaFecha = fechaISO;
    }
    acumulados.set(aid, actual);
  };

  for (const r of registrosInas as any[]) {
    const aid = String(r.alumno_id || '');
    if (!aid) continue;
    const res = resolverPesoYTipologiaAsistencia({
      tipologiaAsistencia: r.tipologiaAsistencia,
      valor: r.valor,
      peso_falta: r.peso_falta,
      horarioRegistro: r.horarioRegistro,
      observacion: r.observacion,
    });
    acumular(aid, r.fecha, res);
  }

  for (const a of asistencias as any[]) {
    const aid = String(a.persona_id || '');
    if (!aid) continue;
    const res = resolverPesoYTipologiaAsistencia({
      tipologia: a.tipologia,
      estado: a.estado,
      peso_falta: a.peso_falta,
      horario_llegada: a.horario_llegada,
      comentario: a.comentario,
    });
    acumular(aid, a.fecha, res);
  }

  const mapaResultado = new Map<string, ResumenInasistenciasAlumnoRN02>();
  for (const [aid, info] of acumulados.entries()) {
    const evaluacion = evaluarEstadoInasistenciasRN02(info.acumulado);
    mapaResultado.set(aid, {
      acumulado: evaluacion.acumulado,
      acumuladoTexto: evaluacion.acumuladoTexto,
      justificadas: info.justificadas,
      injustificadas: info.injustificadas,
      tardanzas: info.tardanzas,
      ultimaFecha: info.ultimaFecha,
      evaluacion,
    });
  }

  return mapaResultado;
}

export async function calcularAlertasTempranasDirectivas(): Promise<ResumenAlertasTempranas> {
  const [
    alumnosActivos,
    parentescosDocs,
    registrosAcademicos,
    asistenciasAlumno,
    seccionesDocs,
    cursosDocs,
  ] = await Promise.all([
    User.find({ rol: 'Alumno', estado: 'Activo' })
      .select('nombre apellido dni turno curso_id seccion_id perfil_metadata')
      .populate('curso_id', 'nombre_curso')
      .populate({
        path: 'seccion_id',
        select: 'nombre_seccion turno curso_id',
        populate: { path: 'curso_id', select: 'nombre_curso' },
      }),
    Parentesco.find({}).populate('padre_id', 'nombre apellido dni'),
    RegistroAcademico.find({ estado: { $ne: 'Inactivo' } })
      .populate('materia_id', 'nombre_materia')
      .sort({ fecha: -1 }),
    Asistencia.find({
      tipo_persona: 'Alumno',
      estado: { $in: ['Ausente', 'Tardanza'] },
    }).sort({ fecha: -1 }),
    Seccion.find({}).populate('curso_id', 'nombre_curso'),
    Curso.find({}),
  ]);

  const mapaSecciones = new Map<string, any>();
  for (const s of seccionesDocs) mapaSecciones.set(String(s._id), s);
  const mapaCursos = new Map<string, any>();
  for (const c of cursosDocs) mapaCursos.set(String(c._id), c);

  const resolverCursoDiv = (alu: any) => {
    const meta = alu?.perfil_metadata || {};
    const secObj =
      alu?.seccion_id && typeof alu.seccion_id === 'object'
        ? alu.seccion_id
        : meta.seccion_id
          ? mapaSecciones.get(String(meta.seccion_id))
          : null;
    const curObj =
      alu?.curso_id && typeof alu.curso_id === 'object'
        ? alu.curso_id
        : secObj?.curso_id && typeof secObj.curso_id === 'object'
          ? secObj.curso_id
          : meta.curso_id
            ? mapaCursos.get(String(meta.curso_id))
            : null;

    const cursoLabel =
      curObj?.nombre_curso ||
      (meta.curso
        ? String(meta.curso).includes('Año') ||
          String(meta.curso).includes('Grado') ||
          String(meta.curso).includes('Sala')
          ? String(meta.curso)
          : `${meta.curso}° Año`
        : 'Sin asignar');
    const divLabel =
      secObj?.nombre_seccion ||
      (meta.division
        ? `División ${String(meta.division).replace(/divisi[oó]n/i, '').trim()}`
        : meta.seccion || '');
    const cursoDivision = divLabel ? `${cursoLabel} - ${divLabel}` : cursoLabel;
    const turno = alu?.turno || secObj?.turno || meta.turno || 'Mañana';
    return { cursoDivision, turno };
  };

  // Mapear tutores por alumno
  const mapaTutoresPorAlumno = new Map<string, string[]>();
  for (const p of parentescosDocs as any[]) {
    if (!p.alumno_id || !p.padre_id) continue;
    const aid = String(p.alumno_id);
    const lista = mapaTutoresPorAlumno.get(aid) || [];
    const nombreTutor = formatearPersona(p.padre_id);
    if (!lista.includes(nombreTutor)) lista.push(nombreTutor);
    mapaTutoresPorAlumno.set(aid, lista);
  }

  // Agrupar notas por (alumnoId, trimestre), inasistencias ponderadas RN-02 y sanciones
  const notasPorAlumnoTrimestre = new Map<
    string,
    Map<number, Array<{ valor: number; materia: string }>>
  >();
  const inasistenciasPorAlumno = new Map<
    string,
    { total: number; justificadas: number; injustificadas: number; tardanzas: number; ultimaFecha: string }
  >();
  const sancionesPorAlumno = new Map<
    string,
    Array<{
      gravedad: string;
      valor: string;
      pesoSancion?: number;
      estadoNotificacion?: string;
      intervencionGabineteEstado?: string;
      observacion: string;
      materia: string;
      fecha: string;
    }>
  >();

  for (const r of registrosAcademicos as any[]) {
    const aid = String(r.alumno_id);
    const fechaISO = r.fecha ? new Date(r.fecha).toISOString().split('T')[0] : '';
    const matNombre = r.materia_id?.nombre_materia || 'General';

    if (r.tipo === 'nota') {
      const val = parseFloat(String(r.valor ?? '').replace(',', '.'));
      if (!isNaN(val)) {
        const trimNum = [1, 2, 3].includes(Number(r.trimestre)) ? Number(r.trimestre) : 1;
        let mapTrim = notasPorAlumnoTrimestre.get(aid);
        if (!mapTrim) {
          mapTrim = new Map();
          notasPorAlumnoTrimestre.set(aid, mapTrim);
        }
        const lista = mapTrim.get(trimNum) || [];
        lista.push({ valor: val, materia: matNombre });
        mapTrim.set(trimNum, lista);
      }
    } else if (r.tipo === 'inasistencia') {
      const res = resolverPesoYTipologiaAsistencia({
        tipologiaAsistencia: r.tipologiaAsistencia,
        valor: r.valor,
        peso_falta: r.peso_falta,
        horarioRegistro: r.horarioRegistro,
        observacion: r.observacion,
      });
      if (res.peso <= 0) continue;

      const actual = inasistenciasPorAlumno.get(aid) || {
        total: 0,
        justificadas: 0,
        injustificadas: 0,
        tardanzas: 0,
        ultimaFecha: '',
      };
      actual.total = redondearDosDecimales(actual.total + res.peso);
      if (res.estadoBase === 'Tardanza') {
        actual.tardanzas = redondearDosDecimales(actual.tardanzas + res.peso);
      } else if (res.justificada) {
        actual.justificadas = redondearDosDecimales(actual.justificadas + res.peso);
      } else {
        actual.injustificadas = redondearDosDecimales(actual.injustificadas + res.peso);
      }
      if (fechaISO && (!actual.ultimaFecha || fechaISO > actual.ultimaFecha)) {
        actual.ultimaFecha = fechaISO;
      }
      inasistenciasPorAlumno.set(aid, actual);
    } else if (r.tipo === 'sancion') {
      const cfg = resolverGravedadSancionRN03(r.gravedad, r.valor);
      const lista = sancionesPorAlumno.get(aid) || [];
      lista.push({
        gravedad: cfg.gravedad,
        valor: r.valor || cfg.gravedad,
        pesoSancion: r.pesoSancion,
        estadoNotificacion: r.estadoNotificacion || 'Registrada',
        intervencionGabineteEstado: r.intervencionGabineteEstado || (cfg.requiereGabinetePsicopedagogico ? 'Pendiente de intervención' : 'No requerida'),
        observacion: r.observacion || '',
        materia: matNombre,
        fecha: fechaISO,
      });
      sancionesPorAlumno.set(aid, lista);
    }
  }

  for (const a of asistenciasAlumno as any[]) {
    if (!a.persona_id) continue;
    const aid = String(a.persona_id);
    const fechaISO = a.fecha ? new Date(a.fecha).toISOString().split('T')[0] : '';
    const res = resolverPesoYTipologiaAsistencia({
      tipologia: a.tipologia,
      estado: a.estado,
      peso_falta: a.peso_falta,
      horario_llegada: a.horario_llegada,
      comentario: a.comentario,
    });
    if (res.peso <= 0) continue;

    const actual = inasistenciasPorAlumno.get(aid) || {
      total: 0,
      justificadas: 0,
      injustificadas: 0,
      tardanzas: 0,
      ultimaFecha: '',
    };
    actual.total = redondearDosDecimales(actual.total + res.peso);
    if (res.estadoBase === 'Tardanza') {
      actual.tardanzas = redondearDosDecimales(actual.tardanzas + res.peso);
    } else if (res.justificada) {
      actual.justificadas = redondearDosDecimales(actual.justificadas + res.peso);
    } else {
      actual.injustificadas = redondearDosDecimales(actual.injustificadas + res.peso);
    }
    if (fechaISO && (!actual.ultimaFecha || fechaISO > actual.ultimaFecha)) {
      actual.ultimaFecha = fechaISO;
    }
    inasistenciasPorAlumno.set(aid, actual);
  }

  const alertasPromedio: AlertaTempranaItem[] = [];
  const alertasInasistencias: AlertaTempranaItem[] = [];
  const alertasSanciones: AlertaTempranaItem[] = [];
  const alertasCondicionalidad: AlertaTempranaItem[] = [];

  for (const alu of alumnosActivos as any[]) {
    const aid = String(alu._id);
    const meta = alu.perfil_metadata || {};
    const { cursoDivision, turno } = resolverCursoDiv(alu);
    const nombreCompleto = formatearPersona(alu);
    const tutores = mapaTutoresPorAlumno.get(aid) || [];
    const tutorPadre = tutores.length > 0 ? tutores.join(' / ') : 'Sin tutor vinculado';

    // 1. Regla: Promedio trimestral desaprobado (< 4,00)
    const mapTrim = notasPorAlumnoTrimestre.get(aid);
    if (mapTrim && mapTrim.size > 0) {
      for (const [trim, notas] of mapTrim.entries()) {
        if (notas.length === 0) continue;
        const prom = Number((notas.reduce((acc, n) => acc + n.valor, 0) / notas.length).toFixed(2));
        if (prom < 4.0) {
          const ep = evaluarEstadoPromedio(prom);
          const detalleMats = notas
            .slice(0, 4)
            .map((n) => `${n.materia}: ${n.valor.toFixed(2).replace('.', ',')}`)
            .join(' · ');
          alertasPromedio.push({
            id: `prom-${aid}-T${trim}`,
            categoria: 'promedio_desaprobado',
            tituloCategoria: 'Promedio trimestral desaprobado',
            severidad: 'critica',
            semaforo: 'rojo',
            estadoEtiqueta: 'Desaprobado',
            alumnoId: aid,
            dni: alu.dni || '-',
            apellido: alu.apellido || '',
            nombre: alu.nombre || '',
            nombreCompleto,
            cursoDivision,
            turno,
            tutorPadre,
            trimestre: trim,
            valorPrincipal: `${ep.notaTextoComa} (${ep.porcentajeTexto})`,
            valorNumerico: prom,
            umbralTexto: `${trim}° Trimestre · Menor a 4,00`,
            detalle: detalleMats || `Promedio calculado sobre ${notas.length} evaluación(es)`,
            rutaDestino: 'registros',
          });
        }
      }
    } else {
      const metaProm = Number(meta.promedio_general || 0);
      if (!isNaN(metaProm) && metaProm > 0 && metaProm < 4.0) {
        const ep = evaluarEstadoPromedio(metaProm);
        alertasPromedio.push({
          id: `prom-${aid}-legajo`,
          categoria: 'promedio_desaprobado',
          tituloCategoria: 'Promedio trimestral desaprobado',
          severidad: 'critica',
          semaforo: 'rojo',
          estadoEtiqueta: 'Desaprobado',
          alumnoId: aid,
          dni: alu.dni || '-',
          apellido: alu.apellido || '',
          nombre: alu.nombre || '',
          nombreCompleto,
          cursoDivision,
          turno,
          tutorPadre,
          valorPrincipal: `${ep.notaTextoComa} (${ep.porcentajeTexto})`,
          valorNumerico: Number(metaProm.toFixed(2)),
          umbralTexto: 'Promedio registrado < 4,00',
          detalle: 'Promedio académico institucional en legajo por debajo de 4,00',
          rutaDestino: 'registros',
        });
      }
    }

    // 2. Regla RN-02: Inasistencias sobre L = 25 (Preventivo >= 15 [Amarillo], Crítico >= 20 [Rojo])
    const inasInfo = inasistenciasPorAlumno.get(aid);
    const metaInas = Number(String(meta.inasistencias || 0).replace(',', '.'));
    const totalInasistencias = redondearDosDecimales(
      Math.max(inasInfo?.total || 0, isNaN(metaInas) ? 0 : metaInas)
    );
    const evalRn02 = evaluarEstadoInasistenciasRN02(totalInasistencias);

    if (evalRn02.requiereNotificacionPreventiva) {
      const esCritica = evalRn02.requiereCitacionCritica;
      const partesDesglose = inasInfo
        ? [
            `${formatearNumeroDecimalAr(inasInfo.injustificadas)} injustif.`,
            `${formatearNumeroDecimalAr(inasInfo.justificadas)} justif.`,
            inasInfo.tardanzas > 0 ? `${formatearNumeroDecimalAr(inasInfo.tardanzas)} en tardanzas` : '',
            inasInfo.ultimaFecha ? `Última: ${inasInfo.ultimaFecha}` : '',
          ]
            .filter(Boolean)
            .join(' · ')
        : 'Inasistencias acumuladas en legajo';

      alertasInasistencias.push({
        id: `inas-${aid}`,
        categoria: 'inasistencias_riesgo',
        tituloCategoria: esCritica
          ? 'Alerta Crítica — Riesgo de Condición Libre'
          : 'Alerta Preventiva de Inasistencias',
        severidad: esCritica ? 'critica' : 'alta',
        semaforo: evalRn02.semaforo,
        estadoEtiqueta: evalRn02.label,
        requiereCitacion: esCritica,
        alumnoId: aid,
        dni: alu.dni || '-',
        apellido: alu.apellido || '',
        nombre: alu.nombre || '',
        nombreCompleto,
        cursoDivision,
        turno,
        tutorPadre,
        valorPrincipal: `${evalRn02.acumuladoTexto} / ${evalRn02.limite} (${evalRn02.porcentajeTexto})`,
        valorNumerico: evalRn02.acumulado,
        umbralTexto: esCritica
          ? `≥ ${UMBRAL_CRITICO_INASISTENCIAS} faltas (≥ 80% de L=${LIMITE_ANUAL_INASISTENCIAS}) · Citación formal / Reincorporación`
          : `${UMBRAL_PREVENTIVO_INASISTENCIAS} a 19,75 faltas (60%–79% de L=${LIMITE_ANUAL_INASISTENCIAS})`,
        detalle: esCritica
          ? `${evalRn02.accionRequerida} (${partesDesglose})`
          : `${partesDesglose} — Notificación preventiva a Dirección y Preceptoría.`,
        rutaDestino: 'asistencias',
      });
    }

    // 3. Regla: Acumulación de sanciones computable > 3 (Nivel 1 Observación = 0, no computa numéricamente)
    const sancList = sancionesPorAlumno.get(aid) || [];
    const resumenConv = evaluarResumenConvivenciaRN03(sancList, meta.estado_convivencia);
    const metaSanc = parseFloat(String(meta.sanciones ?? 0).replace(',', '.'));
    const totalSanciones = redondearDosDecimales(
      Math.max(resumenConv.pesoNumericoComputado, isNaN(metaSanc) ? 0 : metaSanc)
    );
    const evalSanc = evaluarEstadoSancionesRN02(totalSanciones);
    if (totalSanciones > 3) {
      const computables = sancList.filter(
        (s) => resolverGravedadSancionRN03(s.gravedad, s.valor).computaNumericamente
      );
      const detalleSanc =
        computables.length > 0
          ? computables
              .slice(0, 3)
              .map((s) => `${s.gravedad}${s.observacion ? ` (${s.observacion})` : ''}`)
              .join(' · ')
          : `${evalSanc.cantidadTexto} sanciones registradas en legajo institucional`;
      alertasSanciones.push({
        id: `sanc-${aid}`,
        categoria: 'sanciones_acumuladas',
        tituloCategoria: 'Acumulación de sanciones',
        severidad: 'alta',
        semaforo: evalSanc.semaforo,
        estadoEtiqueta: evalSanc.label,
        estadoConvivencia: resumenConv.estadoConvivencia,
        alumnoId: aid,
        dni: alu.dni || '-',
        apellido: alu.apellido || '',
        nombre: alu.nombre || '',
        nombreCompleto,
        cursoDivision,
        turno,
        tutorPadre,
        valorPrincipal: `${evalSanc.cantidadTexto} sanciones`,
        valorNumerico: totalSanciones,
        umbralTexto: '> 3 sanciones computables',
        detalle: detalleSanc,
        rutaDestino: 'registros',
      });
    }

    // 4. Regla RN-03: Sanción grave / Suspensión -> Alerta automática + Estado "Condicional" + Gabinete + Firma Tutor
    if (resumenConv.esCondicional) {
      const gravesList = sancList.filter(
        (s) => resolverGravedadSancionRN03(s.gravedad, s.valor).cambiaEstadoACondicional
      );
      const ultimaGrave = gravesList[0];
      const estadoGab = ultimaGrave?.intervencionGabineteEstado || 'Pendiente de intervención';
      const estadoFirma = ultimaGrave?.estadoNotificacion || 'Registrada';
      const gabResuelto = resumenConv.pendientesGabinete === 0 && gravesList.length > 0;
      const firmaResuelta = resumenConv.pendientesFirmaTutor === 0 && gravesList.length > 0;

      const partesRequeridas = [
        `Gabinete Psicopedagógico: ${gabResuelto ? 'Intervención completada' : estadoGab}`,
        `Firma del Tutor: ${firmaResuelta ? 'Firmada / Acuse de Recibo' : `${estadoFirma} (pendiente firma)`}`,
      ];
      if (ultimaGrave?.observacion) {
        partesRequeridas.push(`Motivo: ${ultimaGrave.observacion}`);
      }

      alertasCondicionalidad.push({
        id: `cond-${aid}`,
        categoria: 'condicionalidad_convivencia',
        tituloCategoria: 'Sanción Grave / Estado Condicional (RN-03)',
        severidad: 'critica',
        semaforo: 'rojo',
        estadoEtiqueta: 'Condicional',
        requiereCitacion: true,
        estadoConvivencia: 'Condicional',
        requiereGabinete: true,
        estadoGabinete: gabResuelto ? 'Intervención completada' : estadoGab,
        requiereFirmaTutor: true,
        estadoNotificacionTutor: firmaResuelta ? 'Firmada / Acuse de Recibo' : estadoFirma,
        alumnoId: aid,
        dni: alu.dni || '-',
        apellido: alu.apellido || '',
        nombre: alu.nombre || '',
        nombreCompleto,
        cursoDivision,
        turno,
        tutorPadre,
        valorPrincipal:
          gravesList.length > 0
            ? `${gravesList.length} grave(s) · Condicional`
            : 'Estado Condicional',
        valorNumerico: Math.max(1, gravesList.length),
        umbralTexto: 'Nivel 3 AEC · Gabinete Psicopedagógico y Firma del Tutor',
        detalle: partesRequeridas.join(' · '),
        rutaDestino: 'registros',
      });
    }
  }

  alertasCondicionalidad.sort(
    (a, b) => b.valorNumerico - a.valorNumerico || a.nombreCompleto.localeCompare(b.nombreCompleto, 'es')
  );
  alertasPromedio.sort(
    (a, b) => a.valorNumerico - b.valorNumerico || a.nombreCompleto.localeCompare(b.nombreCompleto, 'es')
  );
  alertasInasistencias.sort(
    (a, b) => b.valorNumerico - a.valorNumerico || a.nombreCompleto.localeCompare(b.nombreCompleto, 'es')
  );
  alertasSanciones.sort(
    (a, b) => b.valorNumerico - a.valorNumerico || a.nombreCompleto.localeCompare(b.nombreCompleto, 'es')
  );

  const inasistenciasPreventivas = alertasInasistencias.filter((a) => a.semaforo === 'amarillo').length;
  const inasistenciasCriticas = alertasInasistencias.filter((a) => a.semaforo === 'rojo').length;

  const todas = [
    ...alertasCondicionalidad,
    ...alertasPromedio,
    ...alertasInasistencias,
    ...alertasSanciones,
  ];
  const alumnosUnicosEnRiesgo = new Set(todas.map((a) => a.alumnoId)).size;

  return {
    totalAlertas: todas.length,
    resumen: {
      promedioDesaprobado: alertasPromedio.length,
      inasistenciasRiesgo: alertasInasistencias.length,
      inasistenciasPreventivas,
      inasistenciasCriticas,
      sancionesAcumuladas: alertasSanciones.length,
      condicionalesConvivencia: alertasCondicionalidad.length,
      alumnosUnicosEnRiesgo,
    },
    reglas: {
      promedioMenorA: 4,
      inasistenciasMayorA: UMBRAL_PREVENTIVO_INASISTENCIAS,
      inasistenciasLimiteAnual: LIMITE_ANUAL_INASISTENCIAS,
      inasistenciasPreventivoDesde: UMBRAL_PREVENTIVO_INASISTENCIAS,
      inasistenciasCriticoDesde: UMBRAL_CRITICO_INASISTENCIAS,
      sancionesMayorA: 3,
    },
    generadoEn: new Date().toISOString(),
    alertas: todas,
  };
}

/**
 * Devuelve alertas RN-02 destinadas específicamente a Preceptoría (No Docente) y Equipo Directivo.
 */
export async function obtenerAlertasInasistenciasPreceptoria() {
  const full = await calcularAlertasTempranasDirectivas();
  const alertasRn02 = full.alertas.filter((a) => a.categoria === 'inasistencias_riesgo');
  return {
    total: alertasRn02.length,
    preventivas: full.resumen.inasistenciasPreventivas,
    criticas: full.resumen.inasistenciasCriticas,
    limiteAnual: LIMITE_ANUAL_INASISTENCIAS,
    umbralPreventivo: UMBRAL_PREVENTIVO_INASISTENCIAS,
    umbralCritico: UMBRAL_CRITICO_INASISTENCIAS,
    generadoEn: full.generadoEn,
    alertas: alertasRn02,
  };
}
