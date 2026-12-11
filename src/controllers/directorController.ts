/**
 * @archivo src/controllers/directorController.ts
 * @descripción Controlador REST para el Rol Director (Tablero Directivo y Reportes Consolidados)
 * cruzando en tiempo real la información de todos los roles cargados (Admin, Docente, No Docente, Alumno y Padre).
 */

import { Response } from 'express';
import { AuthRequest } from '../middleware/authMiddleware.js';
import { User } from '../models/User.js';
import { Curso } from '../models/Curso.js';
import { Seccion } from '../models/Seccion.js';
import { Materia } from '../models/Materia.js';
import { Parentesco } from '../models/Parentesco.js';
import { RegistroAcademico } from '../models/RegistroAcademico.js';
import { Asistencia } from '../models/Asistencia.js';
import { AsistenciaDocente } from '../models/AsistenciaDocente.js';
import { calcularAlertasTempranasDirectivas } from '../services/alertasTempranasService.js';
import {
  evaluarEstadoInasistenciasRN02,
  evaluarEstadoSancionesRN02,
  redondearDosDecimales,
  resolverPesoYTipologiaAsistencia,
} from '../utils/inasistenciasRn02.js';
import {
  evaluarResumenConvivenciaRN03,
  resolverGravedadSancionRN03,
} from '../utils/sancionesRn03.js';
import {
  validarEnum,
  validarFechaStringYYYYMMDD,
  validarObjectId,
  validarTexto,
} from '../utils/validadoresBackend.js';

const MESES_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

function formatearPersonaDirector(u?: { nombre?: string; apellido?: string } | null): string {
  if (!u) return '-';
  if (u.nombre === 'Tutor/Padre') {
    return `${u.nombre} ${u.apellido || ''}`.trim();
  }
  return [u.apellido, u.nombre].filter(Boolean).join(', ') || '-';
}

function esInasistenciaJustificada(texto: string): boolean {
  const t = texto.toLowerCase();
  if (t.includes('injustificad')) return false;
  return (
    t.includes('justificad') ||
    t.includes('certificado') ||
    t.includes('médic') ||
    t.includes('medic') ||
    t.includes('aprobada')
  );
}

/**
 * @función obtenerResumenDirectivo
 * @descripción Calcula indicadores institucionales consolidados en tiempo real junto con las grillas
 * detalladas de cada ítem ordenadas del mayor al menor valor numérico.
 */
export async function obtenerResumenDirectivo(_req: AuthRequest, res: Response): Promise<void> {
  try {
    const [
      alumnosActivos,
      docentesActivos,
      noDocentesTodos,
      materiasDocs,
      parentescosDocs,
      registrosAcademicos,
      asistenciasDiarias,
      asistenciasDocentes,
      seccionesDocs,
      cursosDocs,
    ] = await Promise.all([
      User.find({ rol: 'Alumno', estado: 'Activo' })
        .select('-passwordHash')
        .populate('curso_id', 'nombre_curso nivel')
        .populate({
          path: 'seccion_id',
          select: 'nombre_seccion turno curso_id',
          populate: { path: 'curso_id', select: 'nombre_curso nivel' },
        }),
      User.find({ rol: 'Docente', estado: 'Activo' }).select('-passwordHash'),
      User.find({ rol: 'No Docente' }).select('_id nombre apellido dni rol turno perfil_metadata'),
      Materia.find({}).populate({
        path: 'seccion_id',
        select: 'nombre_seccion turno curso_id',
        populate: { path: 'curso_id', select: 'nombre_curso' },
      }),
      Parentesco.find({}).populate('padre_id', 'nombre apellido dni'),
      RegistroAcademico.find({ estado: { $ne: 'Inactivo' } })
        .populate('materia_id', 'nombre_materia')
        .sort({ fecha: -1 }),
      Asistencia.find({})
        .populate({
          path: 'persona_id',
          select: 'nombre apellido dni rol turno curso_id seccion_id perfil_metadata',
          populate: [
            { path: 'curso_id', select: 'nombre_curso' },
            {
              path: 'seccion_id',
              select: 'nombre_seccion turno curso_id',
              populate: { path: 'curso_id', select: 'nombre_curso' },
            },
          ],
        })
        .populate('materia_id', 'nombre_materia')
        .sort({ fecha: -1 }),
      AsistenciaDocente.find({}).select('estado'),
      Seccion.find({}).populate('curso_id', 'nombre_curso'),
      Curso.find({}),
    ]);

    const mapaSecciones = new Map<string, any>();
    for (const s of seccionesDocs) mapaSecciones.set(String(s._id), s);
    const mapaCursos = new Map<string, any>();
    for (const c of cursosDocs) mapaCursos.set(String(c._id), c);

    const resolverCursoDivAlumno = (alu: any) => {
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
        (meta.curso ? (String(meta.curso).includes('Año') || String(meta.curso).includes('Grado') || String(meta.curso).includes('Sala') ? String(meta.curso) : `${meta.curso}° Año`) : 'Sin asignar');
      const divLabel =
        secObj?.nombre_seccion ||
        (meta.division ? `División ${String(meta.division).replace(/divisi[oó]n/i, '').trim()}` : meta.seccion || '');
      const cursoDivision = divLabel ? `${cursoLabel} - ${divLabel}` : cursoLabel;
      const turno = alu?.turno || secObj?.turno || meta.turno || 'Mañana';
      return { cursoLabel, divLabel, cursoDivision, turno };
    };

    // Mapear tutores por alumno_id
    const mapaTutoresPorAlumno = new Map<string, string[]>();
    for (const p of parentescosDocs as any[]) {
      if (!p.alumno_id || !p.padre_id) continue;
      const aid = String(p.alumno_id);
      const lista = mapaTutoresPorAlumno.get(aid) || [];
      const nombreTutor = formatearPersonaDirector(p.padre_id);
      if (!lista.includes(nombreTutor)) lista.push(nombreTutor);
      mapaTutoresPorAlumno.set(aid, lista);
    }

    // Mapear materias por docente_id
    const mapaMateriasDocente = new Map<string, string[]>();
    for (const m of materiasDocs as any[]) {
      if (!m.docente_id) continue;
      const did = String(m.docente_id);
      const lista = mapaMateriasDocente.get(did) || [];
      const secTxt = m.seccion_id
        ? `${m.seccion_id.curso_id?.nombre_curso || ''} ${m.seccion_id.nombre_seccion || ''}`.trim()
        : '';
      lista.push(secTxt ? `${m.nombre_materia} (${secTxt})` : m.nombre_materia);
      mapaMateriasDocente.set(did, lista);
    }

    // Agrupar registros académicos por alumno_id
    const mapaNotasPorAlumno = new Map<string, Array<{ valor: number; materia: string; fecha: string }>>();
    const mapaSancionesPorAlumno = new Map<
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
    const mapaInasistenciasPorPersona = new Map<
      string,
      {
        dni: string;
        nombreCompleto: string;
        rol: string;
        cursoArea: string;
        justificadas: number;
        injustificadas: number;
        cantidad: number;
        ultimaFecha: string;
        detalles: string[];
      }
    >();

    const registrarInasistenciaPersona = (params: {
      personaId: string;
      dni: string;
      nombreCompleto: string;
      rol: string;
      cursoArea: string;
      justificada: boolean;
      peso?: number;
      fechaISO: string;
      detalle: string;
    }) => {
      const peso = params.peso !== undefined ? params.peso : 1;
      if (peso <= 0) return;
      const actual = mapaInasistenciasPorPersona.get(params.personaId) || {
        dni: params.dni,
        nombreCompleto: params.nombreCompleto,
        rol: params.rol,
        cursoArea: params.cursoArea,
        justificadas: 0,
        injustificadas: 0,
        cantidad: 0,
        ultimaFecha: params.fechaISO,
        detalles: [],
      };
      if (params.justificada) actual.justificadas = redondearDosDecimales(actual.justificadas + peso);
      else actual.injustificadas = redondearDosDecimales(actual.injustificadas + peso);
      actual.cantidad = redondearDosDecimales(actual.cantidad + peso);
      if (params.fechaISO && (!actual.ultimaFecha || params.fechaISO > actual.ultimaFecha)) {
        actual.ultimaFecha = params.fechaISO;
      }
      if (params.detalle && !actual.detalles.includes(params.detalle) && actual.detalles.length < 4) {
        actual.detalles.push(params.detalle);
      }
      mapaInasistenciasPorPersona.set(params.personaId, actual);
    };

    // Mapear alumnos activos por id para cruzar rápido
    const mapaAlumnosById = new Map<string, any>();
    for (const alu of alumnosActivos as any[]) {
      mapaAlumnosById.set(String(alu._id), alu);
    }
    const mapaDocentesById = new Map<string, any>();
    for (const doc of docentesActivos as any[]) {
      mapaDocentesById.set(String(doc._id), doc);
    }
    const mapaNoDocentesById = new Map<string, any>();
    for (const nd of noDocentesTodos as any[]) {
      mapaNoDocentesById.set(String(nd._id), nd);
    }

    for (const r of registrosAcademicos as any[]) {
      const aid = String(r.alumno_id);
      const fechaISO = r.fecha ? new Date(r.fecha).toISOString().split('T')[0] : '';
      const matNombre = r.materia_id?.nombre_materia || 'General';

      if (r.tipo === 'nota') {
        const val = parseFloat(r.valor);
        if (!isNaN(val)) {
          const arr = mapaNotasPorAlumno.get(aid) || [];
          arr.push({ valor: val, materia: matNombre, fecha: fechaISO });
          mapaNotasPorAlumno.set(aid, arr);
        }
      } else if (r.tipo === 'sancion') {
        const cfg = resolverGravedadSancionRN03(r.gravedad, r.valor);
        const arr = mapaSancionesPorAlumno.get(aid) || [];
        arr.push({
          gravedad: cfg.gravedad,
          valor: r.valor || cfg.gravedad,
          pesoSancion: r.pesoSancion,
          estadoNotificacion: r.estadoNotificacion || 'Registrada',
          intervencionGabineteEstado: r.intervencionGabineteEstado || (cfg.requiereGabinetePsicopedagogico ? 'Pendiente de intervención' : 'No requerida'),
          observacion: r.observacion || '',
          materia: matNombre,
          fecha: fechaISO,
        });
        mapaSancionesPorAlumno.set(aid, arr);
      } else if (r.tipo === 'inasistencia') {
        const alu = mapaAlumnosById.get(aid);
        if (alu) {
          const cd = resolverCursoDivAlumno(alu);
          const resRn02 = resolverPesoYTipologiaAsistencia({
            tipologiaAsistencia: r.tipologiaAsistencia,
            valor: r.valor,
            peso_falta: r.peso_falta,
            horarioRegistro: r.horarioRegistro,
            observacion: r.observacion,
          });
          if (resRn02.peso > 0) {
            const texto = `${resRn02.tipologia} ${r.observacion || ''}`.trim();
            registrarInasistenciaPersona({
              personaId: aid,
              dni: alu.dni || '-',
              nombreCompleto: formatearPersonaDirector(alu),
              rol: 'Alumno',
              cursoArea: cd.cursoDivision,
              justificada: resRn02.justificada || esInasistenciaJustificada(texto),
              peso: resRn02.peso,
              fechaISO,
              detalle: r.observacion || resRn02.tipologia || matNombre,
            });
          }
        }
      }
    }

    // Procesar Asistencias Diarias (Ausentes y Tardanzas ponderadas RN-02 de Alumno, Docente, No Docente)
    const mapaAusenciasDocente = new Map<string, number>();
    for (const a of asistenciasDiarias as any[]) {
      if ((a.estado !== 'Ausente' && a.estado !== 'Tardanza') || !a.persona_id) continue;
      const pObj = typeof a.persona_id === 'object' ? a.persona_id : null;
      const pid = pObj ? String(pObj._id) : String(a.persona_id);
      const fechaISO = a.fecha ? new Date(a.fecha).toISOString().split('T')[0] : '';
      const rolPersona = a.tipo_persona || pObj?.rol || 'Alumno';

      const resRn02 = resolverPesoYTipologiaAsistencia({
        tipologia: a.tipologia,
        estado: a.estado,
        peso_falta: a.peso_falta,
        horario_llegada: a.horario_llegada,
        comentario: a.comentario,
      });

      if (rolPersona === 'Docente' && a.estado === 'Ausente') {
        mapaAusenciasDocente.set(pid, (mapaAusenciasDocente.get(pid) || 0) + 1);
      }

      if (resRn02.peso <= 0) continue;

      let cursoArea = '-';
      if (rolPersona === 'Alumno') {
        const refAlu = pObj || mapaAlumnosById.get(pid);
        cursoArea = refAlu ? resolverCursoDivAlumno(refAlu).cursoDivision : '-';
      } else if (rolPersona === 'Docente') {
        const refDoc = pObj || mapaDocentesById.get(pid);
        const metaDoc = refDoc?.perfil_metadata || {};
        cursoArea = metaDoc.asignatura || 'Docencia';
      } else {
        const refNd = pObj || mapaNoDocentesById.get(pid);
        const metaNd = refNd?.perfil_metadata || {};
        cursoArea = metaNd.cargo_sector || metaNd.cargo || 'Administración';
      }

      const personaRef = pObj || mapaAlumnosById.get(pid) || mapaDocentesById.get(pid) || mapaNoDocentesById.get(pid);
      const comentario = a.comentario || '';

      registrarInasistenciaPersona({
        personaId: pid,
        dni: personaRef?.dni || '-',
        nombreCompleto: formatearPersonaDirector(personaRef),
        rol: rolPersona,
        cursoArea,
        justificada: resRn02.justificada || esInasistenciaJustificada(comentario),
        peso: rolPersona === 'Alumno' ? resRn02.peso : 1,
        fechaISO,
        detalle: comentario || resRn02.tipologia || 'Ausencia diaria registrada',
      });
    }

    // 1. Grilla Cantidad de Alumnos (ordenada de mayor a menor promedio / registros)
    const alumnosDetalle = (alumnosActivos as any[])
      .map((alu) => {
        const aid = String(alu._id);
        const meta = alu.perfil_metadata || {};
        const cd = resolverCursoDivAlumno(alu);
        const tutores = mapaTutoresPorAlumno.get(aid) || [];
        const notasAlu = mapaNotasPorAlumno.get(aid) || [];
        const sancionesReg = mapaSancionesPorAlumno.get(aid) || [];
        const inasInfo = mapaInasistenciasPorPersona.get(aid);

        const promedioCalc =
          notasAlu.length > 0
            ? Number((notasAlu.reduce((s, n) => s + n.valor, 0) / notasAlu.length).toFixed(2))
            : Number(meta.promedio_general || 0);

        const resumenConv = evaluarResumenConvivenciaRN03(sancionesReg, meta.estado_convivencia);
        const metaSanciones = parseFloat(String(meta.sanciones ?? 0).replace(',', '.'));
        const cantSanciones = redondearDosDecimales(
          Math.max(resumenConv.pesoNumericoComputado, isNaN(metaSanciones) ? 0 : metaSanciones)
        );
        const cantInasistencias = redondearDosDecimales(inasInfo ? inasInfo.cantidad : 0);

        return {
          id: aid,
          dni: alu.dni || '-',
          nombreCompleto: formatearPersonaDirector(alu),
          cursoDivision: cd.cursoDivision,
          turno: cd.turno,
          tutorPadre: tutores.length > 0 ? tutores.join(' / ') : 'Sin tutor vinculado',
          inasistencias: cantInasistencias,
          inasistencias_rn02: evaluarEstadoInasistenciasRN02(cantInasistencias),
          sanciones: cantSanciones,
          sanciones_rn02: evaluarEstadoSancionesRN02(cantSanciones),
          estado_convivencia: resumenConv.estadoConvivencia,
          convivencia_rn03: resumenConv,
          promedio: isNaN(promedioCalc) ? 0 : promedioCalc,
          estado: alu.estado || 'Activo',
        };
      })
      .sort((a, b) => b.promedio - a.promedio || a.nombreCompleto.localeCompare(b.nombreCompleto, 'es'));

    // 2. Grilla Plantel Docente (ordenada de mayor a menor cantidad de materias asignadas y luego inasistencias)
    const docentesDetalle = (docentesActivos as any[])
      .map((doc) => {
        const did = String(doc._id);
        const meta = doc.perfil_metadata || {};
        const mats = mapaMateriasDocente.get(did) || [];
        const ausencias = mapaAusenciasDocente.get(did) || 0;
        return {
          id: did,
          legajo: meta.legajo || `DOC-${String(doc.dni || '').slice(-4)}`,
          dni: doc.dni || '-',
          nombreCompleto: formatearPersonaDirector(doc),
          categoria: meta.categoria || 'Titular',
          asignatura: meta.asignatura || '-',
          turno: doc.turno || meta.turno || 'Mañana',
          materiasAsignadas: mats.length > 0 ? mats.join(', ') : meta.asignatura || 'Sin asignar',
          cantMaterias: mats.length,
          inasistencias: ausencias,
          estado: doc.estado || 'Activo',
        };
      })
      .sort(
        (a, b) =>
          b.cantMaterias - a.cantMaterias ||
          b.inasistencias - a.inasistencias ||
          a.nombreCompleto.localeCompare(b.nombreCompleto, 'es')
      );

    // 3. Grilla Inasistencias General (ordenada de mayor a menor cantidad de inasistencias)
    const inasistenciasDetalle = Array.from(mapaInasistenciasPorPersona.entries())
      .map(([personaId, info]) => ({
        id: personaId,
        dni: info.dni,
        nombreCompleto: info.nombreCompleto,
        rol: info.rol,
        cursoArea: info.cursoArea,
        justificadas: info.justificadas,
        injustificadas: info.injustificadas,
        cantidad: info.cantidad,
        rn02: info.rol === 'Alumno' ? evaluarEstadoInasistenciasRN02(info.cantidad) : null,
        ultimaFecha: info.ultimaFecha || '-',
        detalle: info.detalles.join(' | ') || 'Sin observaciones',
      }))
      .sort((a, b) => b.cantidad - a.cantidad || a.nombreCompleto.localeCompare(b.nombreCompleto, 'es'));

    const inasistenciasGeneral = redondearDosDecimales(
      inasistenciasDetalle.reduce((acc, item) => acc + item.cantidad, 0)
    );

    // 4. Grilla Sanciones General (ordenada de mayor a menor cantidad de sanciones computables / condicionalidad)
    const sancionesDetalle = (alumnosActivos as any[])
      .map((alu) => {
        const aid = String(alu._id);
        const meta = alu.perfil_metadata || {};
        const cd = resolverCursoDivAlumno(alu);
        const tutores = mapaTutoresPorAlumno.get(aid) || [];
        const regList = mapaSancionesPorAlumno.get(aid) || [];
        const resumenConv = evaluarResumenConvivenciaRN03(regList, meta.estado_convivencia);
        const metaSanciones = parseFloat(String(meta.sanciones ?? 0).replace(',', '.'));
        const cantidad = redondearDosDecimales(
          Math.max(resumenConv.pesoNumericoComputado, isNaN(metaSanciones) ? 0 : metaSanciones)
        );
        if (cantidad <= 0 && regList.length === 0 && !resumenConv.esCondicional) return null;

        const detalleTexto =
          regList.length > 0
            ? regList
                .map((s) => `${s.gravedad}${s.observacion ? ` (${s.observacion})` : ''}`)
                .join(' | ')
            : resumenConv.esCondicional
              ? 'Estado Condicional registrado en legajo institucional'
              : 'Registro disciplinario institucional en legajo';

        return {
          id: aid,
          dni: alu.dni || '-',
          nombreCompleto: formatearPersonaDirector(alu),
          cursoDivision: cd.cursoDivision,
          turno: cd.turno,
          tutorPadre: tutores.length > 0 ? tutores.join(' / ') : 'Sin tutor vinculado',
          cantidad,
          rn02: evaluarEstadoSancionesRN02(cantidad),
          estado_convivencia: resumenConv.estadoConvivencia,
          convivencia_rn03: resumenConv,
          ultimaFecha: regList[0]?.fecha || '-',
          detalle: detalleTexto,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort((a, b) => b.cantidad - a.cantidad || a.nombreCompleto.localeCompare(b.nombreCompleto, 'es'));

    const sancionesGeneral = redondearDosDecimales(
      sancionesDetalle.reduce((acc, item) => acc + item.cantidad, 0)
    );

    // 5 & 6 & 7. Desaprobados General, Aprobados General y Promedio Académico
    const desaprobadosDetalle: Array<{
      id: string;
      dni: string;
      nombreCompleto: string;
      cursoDivision: string;
      turno: string;
      materiasDetalle: string;
      cantidad: number;
      menorNota: number;
      promedio: number;
    }> = [];

    const aprobadosDetalle: Array<{
      id: string;
      dni: string;
      nombreCompleto: string;
      cursoDivision: string;
      turno: string;
      materiasDetalle: string;
      cantidad: number;
      mayorNota: number;
      promedio: number;
    }> = [];

    const promediosDetalle: Array<{
      id: string;
      dni: string;
      nombreCompleto: string;
      cursoDivision: string;
      turno: string;
      notasCargadas: number;
      aprobadas: number;
      desaprobadas: number;
      promedio: number;
    }> = [];

    for (const alu of alumnosActivos as any[]) {
      const aid = String(alu._id);
      const meta = alu.perfil_metadata || {};
      const cd = resolverCursoDivAlumno(alu);
      const nombreCompleto = formatearPersonaDirector(alu);
      const notasAlu = mapaNotasPorAlumno.get(aid) || [];
      const metaProm = Number(meta.promedio_general || 0);

      let promedioAlu = 0;
      let aprobadasCount = 0;
      let desaprobadasCount = 0;
      let notasCargadas = 0;

      if (notasAlu.length > 0) {
        notasCargadas = notasAlu.length;
        promedioAlu = Number((notasAlu.reduce((s, n) => s + n.valor, 0) / notasAlu.length).toFixed(2));
        const aprob = notasAlu.filter((n) => n.valor >= 6);
        const desap = notasAlu.filter((n) => n.valor < 6);
        aprobadasCount = aprob.length;
        desaprobadasCount = desap.length;

        if (aprob.length > 0) {
          aprobadosDetalle.push({
            id: aid,
            dni: alu.dni || '-',
            nombreCompleto,
            cursoDivision: cd.cursoDivision,
            turno: cd.turno,
            materiasDetalle: Array.from(new Set(aprob.map((n) => `${n.materia} (${n.valor.toFixed(2)})`))).join(', '),
            cantidad: aprob.length,
            mayorNota: Math.max(...aprob.map((n) => n.valor)),
            promedio: promedioAlu,
          });
        }
        if (desap.length > 0) {
          desaprobadosDetalle.push({
            id: aid,
            dni: alu.dni || '-',
            nombreCompleto,
            cursoDivision: cd.cursoDivision,
            turno: cd.turno,
            materiasDetalle: Array.from(new Set(desap.map((n) => `${n.materia} (${n.valor.toFixed(2)})`))).join(', '),
            cantidad: desap.length,
            menorNota: Math.min(...desap.map((n) => n.valor)),
            promedio: promedioAlu,
          });
        }
      } else if (!isNaN(metaProm) && metaProm > 0) {
        notasCargadas = 1;
        promedioAlu = Number(metaProm.toFixed(2));
        if (promedioAlu >= 6) {
          aprobadasCount = 1;
          aprobadosDetalle.push({
            id: aid,
            dni: alu.dni || '-',
            nombreCompleto,
            cursoDivision: cd.cursoDivision,
            turno: cd.turno,
            materiasDetalle: 'Rendimiento general aprobado (Legajo)',
            cantidad: 1,
            mayorNota: promedioAlu,
            promedio: promedioAlu,
          });
        } else {
          desaprobadasCount = 1;
          desaprobadosDetalle.push({
            id: aid,
            dni: alu.dni || '-',
            nombreCompleto,
            cursoDivision: cd.cursoDivision,
            turno: cd.turno,
            materiasDetalle: 'Rendimiento general desaprobado (< 6.00)',
            cantidad: 1,
            menorNota: promedioAlu,
            promedio: promedioAlu,
          });
        }
      }

      promediosDetalle.push({
        id: aid,
        dni: alu.dni || '-',
        nombreCompleto,
        cursoDivision: cd.cursoDivision,
        turno: cd.turno,
        notasCargadas,
        aprobadas: aprobadasCount,
        desaprobadas: desaprobadasCount,
        promedio: promedioAlu,
      });
    }

    desaprobadosDetalle.sort(
      (a, b) => b.cantidad - a.cantidad || a.menorNota - b.menorNota || a.nombreCompleto.localeCompare(b.nombreCompleto, 'es')
    );
    aprobadosDetalle.sort(
      (a, b) => b.cantidad - a.cantidad || b.promedio - a.promedio || a.nombreCompleto.localeCompare(b.nombreCompleto, 'es')
    );
    promediosDetalle.sort(
      (a, b) => b.promedio - a.promedio || b.aprobadas - a.aprobadas || a.nombreCompleto.localeCompare(b.nombreCompleto, 'es')
    );

    const desaprobadosGeneral = desaprobadosDetalle.reduce((acc, item) => acc + item.cantidad, 0);
    const aprobadosGeneral = aprobadosDetalle.reduce((acc, item) => acc + item.cantidad, 0);

    const alumnosConPromedio = promediosDetalle.filter((p) => p.promedio > 0);
    const promedioAcademico =
      alumnosConPromedio.length > 0
        ? Number((alumnosConPromedio.reduce((s, p) => s + p.promedio, 0) / alumnosConPromedio.length).toFixed(2))
        : 0;

    // Porcentaje de Asistencia General (se conserva por compatibilidad)
    const presentesDiarias = asistenciasDiarias.filter((a) => a.estado === 'Presente').length;
    const totalDiarias = asistenciasDiarias.length;
    const presentesDoc = asistenciasDocentes.filter((a) => a.estado === 'Presente').length;
    const totalDoc = asistenciasDocentes.filter((a) => a.estado !== 'Pendiente').length;
    const totalEventosAsistencia = totalDiarias + totalDoc + inasistenciasGeneral;
    const totalPresentes = presentesDiarias + presentesDoc;

    let asistenciaGeneral = 100;
    if (totalEventosAsistencia > 0) {
      if (totalPresentes === 0 && inasistenciasGeneral > 0 && alumnosActivos.length > 0) {
        const baseDias = alumnosActivos.length * 20;
        asistenciaGeneral = Number(Math.max(0, ((baseDias - inasistenciasGeneral) / baseDias) * 100).toFixed(1));
      } else {
        asistenciaGeneral = Number(((totalPresentes / totalEventosAsistencia) * 100).toFixed(1));
      }
    }

    const mesActual = MESES_ES[new Date().getMonth()];

    res.json({
      matriculaTotal: alumnosActivos.length,
      cantidadAlumnos: alumnosActivos.length,
      plantelDocente: docentesActivos.length,
      inasistenciasGeneral,
      sancionesGeneral,
      desaprobadosGeneral,
      aprobadosGeneral,
      promedioAcademico,
      asistenciaGeneral,
      mesActual,
      detalles: {
        alumnos: alumnosDetalle,
        docentes: docentesDetalle,
        inasistencias: inasistenciasDetalle,
        sanciones: sancionesDetalle,
        desaprobados: desaprobadosDetalle,
        aprobados: aprobadosDetalle,
        promedios: promediosDetalle,
      },
    });
  } catch (error: any) {
    console.error('❌ Error al obtener resumen directivo:', error);
    res.status(500).json({ error: 'Error al calcular indicadores del tablero directivo.', detalle: error.message });
  }
}

/**
 * @función obtenerReportesDirectivo
 * @descripción Consolida registros filtrables por Curso/División, rango de fechas (Desde/Hasta) y Tipo de Registro
 * (Todos, Asistencias, Calificaciones, Sanciones), combinando RegistroAcademico y Asistencia de todos los roles.
 */
export async function obtenerReportesDirectivo(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { cursoDivision, fechaDesde, fechaHasta, tipo } = req.query as Record<string, string | undefined>;

    const desdeTrim = String(fechaDesde || '').trim();
    const hastaTrim = String(fechaHasta || '').trim();
    if (desdeTrim) {
      const vDesde = validarFechaStringYYYYMMDD(desdeTrim, 'Fecha Desde', true);
      if (!vDesde.ok) {
        res.status(400).json({ error: vDesde.error });
        return;
      }
    }
    if (hastaTrim) {
      const vHasta = validarFechaStringYYYYMMDD(hastaTrim, 'Fecha Hasta', true);
      if (!vHasta.ok) {
        res.status(400).json({ error: vHasta.error });
        return;
      }
    }
    if (desdeTrim && hastaTrim && desdeTrim > hastaTrim) {
      res.status(400).json({ error: 'La "Fecha Desde" no puede ser mayor que la "Fecha Hasta".' });
      return;
    }
    if (tipo && tipo !== 'Todos') {
      const vTipo = validarEnum(tipo, ['Todos', 'Asistencias', 'Calificaciones', 'Sanciones'] as const, 'tipo de reporte');
      if (!vTipo.ok) {
        res.status(400).json({ error: vTipo.error });
        return;
      }
    }

    const [secciones, cursos, registrosAcademicos, asistenciasDiarias] = await Promise.all([
      Seccion.find({}).populate('curso_id', 'nombre_curso nivel'),
      Curso.find({}),
      RegistroAcademico.find({ estado: { $ne: 'Inactivo' } })
        .populate({
          path: 'alumno_id',
          select: '_id nombre apellido dni curso_id seccion_id perfil_metadata',
          populate: [
            { path: 'curso_id', select: 'nombre_curso' },
            { path: 'seccion_id', select: 'nombre_seccion curso_id', populate: { path: 'curso_id', select: 'nombre_curso' } },
          ],
        })
        .populate({
          path: 'materia_id',
          select: '_id nombre_materia seccion_id',
          populate: {
            path: 'seccion_id',
            select: 'nombre_seccion curso_id',
            populate: { path: 'curso_id', select: 'nombre_curso' },
          },
        })
        .sort({ fecha: -1 }),
      Asistencia.find({ tipo_persona: 'Alumno' })
        .populate({
          path: 'persona_id',
          select: '_id nombre apellido dni curso_id seccion_id perfil_metadata',
          populate: [
            { path: 'curso_id', select: 'nombre_curso' },
            { path: 'seccion_id', select: 'nombre_seccion curso_id', populate: { path: 'curso_id', select: 'nombre_curso' } },
          ],
        })
        .populate({
          path: 'seccion_id',
          select: 'nombre_seccion curso_id',
          populate: { path: 'curso_id', select: 'nombre_curso' },
        })
        .populate('materia_id', 'nombre_materia')
        .sort({ fecha: -1 }),
    ]);

    const mapaSecciones = new Map<string, any>();
    for (const s of secciones) mapaSecciones.set(String(s._id), s);
    const mapaCursos = new Map<string, any>();
    for (const c of cursos) mapaCursos.set(String(c._id), c);

    const formatearCursoDivision = (cursoNombre?: string, divisionNombre?: string): string => {
      if (cursoNombre && divisionNombre) return `${cursoNombre} - ${divisionNombre}`;
      if (cursoNombre) return cursoNombre;
      if (divisionNombre) return divisionNombre;
      return 'Sin asignar';
    };

    const cursosDivisionesDisponibles = Array.from(
      new Set(
        secciones.map((s: any) => formatearCursoDivision(s.curso_id?.nombre_curso, s.nombre_seccion))
      )
    ).sort((a, b) => a.localeCompare(b));

    interface RegistroConsolidado {
      id: string;
      alumno: string;
      dni: string;
      cursoDivision: string;
      fechaISO: string;
      fechaDisplay: string;
      tipo: 'Asistencia' | 'Calificación' | 'Sanción';
      estadoCalificacion: string;
      observaciones: string;
    }

    const consolidados: RegistroConsolidado[] = [];

    // 1. Mapear RegistroAcademico (Calificaciones, Inasistencias, Sanciones)
    for (const r of registrosAcademicos as any[]) {
      const alu = r.alumno_id;
      const mat = r.materia_id;
      const secMat = mat?.seccion_id;
      const secAlu =
        alu?.seccion_id ||
        (alu?.perfil_metadata?.seccion_id ? mapaSecciones.get(String(alu.perfil_metadata.seccion_id)) : null);
      const curAlu =
        alu?.curso_id ||
        (alu?.perfil_metadata?.curso_id ? mapaCursos.get(String(alu.perfil_metadata.curso_id)) : null);

      const cursoNombre =
        secMat?.curso_id?.nombre_curso || curAlu?.nombre_curso || secAlu?.curso_id?.nombre_curso || '';
      const divisionNombre = secMat?.nombre_seccion || secAlu?.nombre_seccion || '';

      const fechaRaw = r.fecha ? new Date(r.fecha) : new Date();
      const fechaObj = isNaN(fechaRaw.getTime()) ? new Date() : fechaRaw;
      const fechaISO = fechaObj.toISOString().split('T')[0];
      const fechaDisplay = fechaObj.toLocaleDateString('es-AR', {
        timeZone: 'UTC',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      });

      const tipoLabel: 'Asistencia' | 'Calificación' | 'Sanción' =
        r.tipo === 'nota' ? 'Calificación' : r.tipo === 'sancion' ? 'Sanción' : 'Asistencia';

      const obsTexto = r.observacion
        ? mat?.nombre_materia
          ? `${mat.nombre_materia} — ${r.observacion}`
          : r.observacion
        : mat?.nombre_materia || '-';

      consolidados.push({
        id: `reg_${r._id}`,
        alumno: alu ? `${alu.apellido}, ${alu.nombre}` : 'Estudiante',
        dni: alu?.dni || '-',
        cursoDivision: formatearCursoDivision(cursoNombre, divisionNombre),
        fechaISO,
        fechaDisplay,
        tipo: tipoLabel,
        estadoCalificacion:
          r.tipo === 'nota' && !isNaN(parseFloat(r.valor)) ? parseFloat(r.valor).toFixed(2) : r.valor || '-',
        observaciones: obsTexto,
      });
    }

    // 2. Mapear Asistencias Diarias (cargadas por No Docente / Preceptoría)
    for (const a of asistenciasDiarias as any[]) {
      const alu = a.persona_id;
      const secAsis = a.seccion_id;
      const secAlu =
        alu?.seccion_id ||
        (alu?.perfil_metadata?.seccion_id ? mapaSecciones.get(String(alu.perfil_metadata.seccion_id)) : null);
      const curAlu =
        alu?.curso_id ||
        (alu?.perfil_metadata?.curso_id ? mapaCursos.get(String(alu.perfil_metadata.curso_id)) : null);

      const cursoNombre =
        secAsis?.curso_id?.nombre_curso || curAlu?.nombre_curso || secAlu?.curso_id?.nombre_curso || '';
      const divisionNombre = secAsis?.nombre_seccion || secAlu?.nombre_seccion || '';

      const fechaRaw = a.fecha ? new Date(a.fecha) : new Date();
      const fechaObj = isNaN(fechaRaw.getTime()) ? new Date() : fechaRaw;
      const fechaISO = fechaObj.toISOString().split('T')[0];
      const fechaDisplay = fechaObj.toLocaleDateString('es-AR', {
        timeZone: 'UTC',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      });

      const resAsisRn02 = resolverPesoYTipologiaAsistencia({
        tipologia: a.tipologia,
        estado: a.estado,
        peso_falta: a.peso_falta,
        horario_llegada: a.horario_llegada,
        comentario: a.comentario,
      });

      consolidados.push({
        id: `asis_${a._id}`,
        alumno: alu ? `${alu.apellido}, ${alu.nombre}` : 'Estudiante',
        dni: alu?.dni || '-',
        cursoDivision: formatearCursoDivision(cursoNombre, divisionNombre),
        fechaISO,
        fechaDisplay,
        tipo: 'Asistencia',
        estadoCalificacion: resAsisRn02.tipologia || a.estado || 'Presente',
        observaciones: a.comentario || '-',
      });
    }

    // Ordenar por fecha descendente
    consolidados.sort((x, y) => y.fechaISO.localeCompare(x.fechaISO));

    // Aplicar filtros solicitados
    const filtrados = consolidados.filter((item) => {
      if (cursoDivision && cursoDivision !== 'Todos' && item.cursoDivision !== cursoDivision) {
        return false;
      }
      if (desdeTrim && item.fechaISO < desdeTrim) {
        return false;
      }
      if (hastaTrim && item.fechaISO > hastaTrim) {
        return false;
      }
      if (tipo && tipo !== 'Todos') {
        if (tipo === 'Asistencias' && item.tipo !== 'Asistencia') return false;
        if (tipo === 'Calificaciones' && item.tipo !== 'Calificación') return false;
        if (tipo === 'Sanciones' && item.tipo !== 'Sanción') return false;
      }
      return true;
    });

    res.json({
      total: filtrados.length,
      cursosDivisionesDisponibles,
      registros: filtrados,
    });
  } catch (error: any) {
    console.error('❌ Error al generar reportes directivos:', error);
    res.status(500).json({ error: 'Error al consultar reportes directivos.', detalle: error.message });
  }
}

/**
 * @función obtenerNotificacionesInasistencias
 * @descripción Devuelve al Director las solicitudes de inasistencia pendientes (y resueltas recientes)
 * enviadas por personal Docente y No Docente para su aprobación o desaprobación.
 */
export async function obtenerNotificacionesInasistencias(_req: AuthRequest, res: Response): Promise<void> {
  try {
    const solicitudes = await AsistenciaDocente.find({
      estado: { $in: ['Pendiente', 'Aprobada', 'Desaprobada'] },
    })
      .populate('docente_id', 'nombre apellido dni rol')
      .populate('revisado_por', 'nombre apellido rol')
      .sort({ createdAt: -1 });

    const mapSolicitud = (s: any) => ({
      id: String(s._id),
      solicitante: s.docente_id
        ? {
            id: String(s.docente_id._id),
            nombre: s.docente_id.nombre || '',
            apellido: s.docente_id.apellido || '',
            dni: s.docente_id.dni || '',
            rol: s.docente_id.rol || 'Docente',
          }
        : {
            id: '',
            nombre: 'Personal',
            apellido: 'Institucional',
            dni: '-',
            rol: 'Docente',
          },
      fecha: s.fecha ? new Date(s.fecha).toISOString().split('T')[0] : '',
      estado: s.estado,
      motivo: s.motivo || 'Sin motivo especificado',
      observacion: s.observacion || '',
      motivo_rechazo: s.motivo_rechazo || '',
      revisado_por: s.revisado_por
        ? `${s.revisado_por.nombre} ${s.revisado_por.apellido}`
        : '',
      fecha_revision: s.fecha_revision ? new Date(s.fecha_revision).toISOString() : '',
      adjunto_nombre: s.adjunto_nombre || '',
      adjunto_tipo: s.adjunto_tipo || '',
      adjunto_data: s.adjunto_data || '',
      createdAt: s.createdAt ? new Date(s.createdAt).toISOString() : '',
    });

    const todas = solicitudes.map(mapSolicitud);
    const pendientes = todas.filter((s) => s.estado === 'Pendiente');
    const historial = todas.filter((s) => s.estado !== 'Pendiente').slice(0, 20);

    res.json({
      pendientesCount: pendientes.length,
      pendientes,
      historial,
    });
  } catch (error: any) {
    console.error('❌ Error al obtener notificaciones de inasistencias:', error);
    res.status(500).json({
      error: 'Error al consultar las notificaciones de inasistencias.',
      detalle: error.message,
    });
  }
}

/**
 * @función resolverSolicitudInasistencia
 * @descripción Permite al Director aprobar o desaprobar una solicitud de inasistencia de un Docente o No Docente.
 * Si desaprueba, exige obligatoriamente indicar el motivo de desaprobación.
 */
export async function resolverSolicitudInasistencia(req: AuthRequest, res: Response): Promise<void> {
  try {
    if (!req.usuario) {
      res.status(401).json({ error: 'Usuario no autenticado.' });
      return;
    }

    const vId = validarObjectId(req.params.id, 'ID de solicitud');
    if (!vId.ok) {
      res.status(400).json({ error: vId.error });
      return;
    }

    const { accion, motivo_rechazo } = req.body as {
      accion?: 'aprobar' | 'desaprobar';
      motivo_rechazo?: string;
    };

    if (accion !== 'aprobar' && accion !== 'desaprobar') {
      res.status(400).json({ error: 'Acción inválida. Debe indicar "aprobar" o "desaprobar".' });
      return;
    }

    let motivoRechazoLimpio = '';
    if (accion === 'desaprobar') {
      const vMotivo = validarTexto(motivo_rechazo, 'motivo de desaprobación', {
        obligatorio: true,
        minLen: 2,
        maxLen: 500,
      });
      if (!vMotivo.ok) {
        res.status(400).json({ error: vMotivo.error });
        return;
      }
      motivoRechazoLimpio = vMotivo.value!;
    }

    const solicitud: any = await AsistenciaDocente.findById(vId.value).populate('docente_id', 'nombre apellido dni rol');
    if (!solicitud) {
      res.status(404).json({ error: 'Solicitud de inasistencia no encontrada.' });
      return;
    }

    solicitud.estado = accion === 'aprobar' ? 'Aprobada' : 'Desaprobada';
    solicitud.motivo_rechazo = accion === 'desaprobar' ? motivoRechazoLimpio : '';
    solicitud.revisado_por = req.usuario._id;
    solicitud.fecha_revision = new Date();
    solicitud.notificacion_leida = true;
    await solicitud.save();

    // Si el Director aprueba la inasistencia, reflejarla en Control de Asistencias para el rol correspondiente
    if (accion === 'aprobar' && solicitud.docente_id) {
      const rolSolicitante = solicitud.docente_id.rol;
      if (rolSolicitante === 'Docente' || rolSolicitante === 'No Docente') {
        const fechaBase = solicitud.fecha ? new Date(solicitud.fecha) : new Date();
        const inicioDia = new Date(fechaBase);
        inicioDia.setUTCHours(0, 0, 0, 0);
        const finDia = new Date(fechaBase);
        finDia.setUTCHours(23, 59, 59, 999);

        const existente = await Asistencia.findOne({
          persona_id: solicitud.docente_id._id,
          fecha: { $gte: inicioDia, $lte: finDia },
        });

        const comentarioAprobado = `Inasistencia aprobada por Dirección — Motivo: ${solicitud.motivo || 'Justificado'}${
          solicitud.observacion ? ` (${solicitud.observacion})` : ''
        }`;

        if (!existente) {
          await Asistencia.create({
            persona_id: solicitud.docente_id._id,
            tipo_persona: rolSolicitante,
            fecha: fechaBase,
            estado: 'Ausente',
            comentario: comentarioAprobado,
          });
        } else {
          existente.estado = 'Ausente';
          existente.comentario = comentarioAprobado;
          await existente.save();
        }
      }
    }

    res.json({
      id: String(solicitud._id),
      estado: solicitud.estado,
      motivo_rechazo: solicitud.motivo_rechazo || '',
      fecha_revision: solicitud.fecha_revision,
    });
  } catch (error: any) {
    console.error('❌ Error al resolver solicitud de inasistencia:', error);
    res.status(500).json({
      error: 'Error al procesar la resolución de la solicitud.',
      detalle: error.message,
    });
  }
}

/**
 * @función obtenerAlertasTempranasDirectivas
 * @descripción Devuelve al Director el panel centralizado de Alertas Tempranas detectadas automáticamente:
 * - Promedio trimestral desaprobado (< 4,00)
 * - Inasistencias mayores a 10 (riesgo de condición libre)
 * - Acumulación de sanciones mayor a 3
 */
export async function obtenerAlertasTempranasDirectivas(
  _req: AuthRequest,
  res: Response
): Promise<void> {
  try {
    const resultado = await calcularAlertasTempranasDirectivas();
    res.json(resultado);
  } catch (error: any) {
    console.error('❌ Error al calcular alertas tempranas directivas:', error);
    res.status(500).json({
      error: 'Error al consultar las alertas tempranas directivas.',
      detalle: error.message,
    });
  }
}

