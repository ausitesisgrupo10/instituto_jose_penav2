/**
 * @archivo src/controllers/tutorController.ts
 * @descripción Controlador REST para el rol Padre / Tutor del Instituto José Peña.
 * @reglaDeNegocio Ofrece los endpoints para consultar los estudiantes asociados a un tutor y obtener sus boletines completos con notas trimestrales, inasistencias y sanciones.
 */

import { Response } from 'express';
import { AuthRequest } from '../middleware/authMiddleware.js';
import { Parentesco } from '../models/Parentesco.js';
import { User } from '../models/User.js';
import { RegistroAcademico } from '../models/RegistroAcademico.js';
import { Materia } from '../models/Materia.js';
import { Seccion } from '../models/Seccion.js';
import { Asistencia } from '../models/Asistencia.js';
import {
  evaluarEstadoInasistenciasRN02,
  evaluarEstadoSancionesRN02,
  redondearDosDecimales,
  resolverPesoYTipologiaAsistencia,
} from '../utils/inasistenciasRn02.js';
import {
  evaluarResumenConvivenciaRN03,
  obtenerPesoSancionRN03,
  resolverGravedadSancionRN03,
} from '../utils/sancionesRn03.js';
import {
  validarFechaStringYYYYMMDD,
  validarObjectId,
} from '../utils/validadoresBackend.js';

/**
 * @función obtenerHijosDelTutor
 * @descripción Obtiene la lista de todos los alumnos vinculados activamente al tutor logueado a través de la colección 'parentescos'.
 * @param {AuthRequest} req - Solicitud HTTP Express con req.usuario autenticado.
 * @param {Response} res - Respuesta HTTP con el listado de hijos (id, nombre, apellido, dni, curso, seccion).
 * @reglaDeNegocio Filtra estrictamente por padre_id == req.usuario._id.
 */
export async function obtenerHijosDelTutor(req: AuthRequest, res: Response): Promise<void> {
  try {
    if (!req.usuario) {
      res.status(401).json({ error: 'Usuario no autenticado.' });
      return;
    }

    const desdeCheck = validarFechaStringYYYYMMDD(req.query.fechaDesde, 'Fecha Desde', false);
    if (!desdeCheck.ok) {
      res.status(400).json({ error: desdeCheck.error });
      return;
    }
    const hastaCheck = validarFechaStringYYYYMMDD(req.query.fechaHasta, 'Fecha Hasta', false);
    if (!hastaCheck.ok) {
      res.status(400).json({ error: hastaCheck.error });
      return;
    }
    const desdeTrim = desdeCheck.value || '';
    const hastaTrim = hastaCheck.value || '';
    if (desdeTrim && hastaTrim && desdeTrim > hastaTrim) {
      res.status(400).json({ error: 'La "Fecha Desde" no puede ser mayor que la "Fecha Hasta".' });
      return;
    }

    const padreId = req.usuario._id;

    // Buscar relaciones en la colección parentescos
    const relaciones = await Parentesco.find({ padre_id: padreId }).populate({
      path: 'alumno_id',
      select: 'nombre apellido dni rol estado seccion_id curso_id perfil_metadata',
    });

    const todasLasMaterias = await Materia.find({})
      .select('nombre_materia seccion_id')
      .sort({ nombre_materia: 1 });

    const hijos = await Promise.all(
      relaciones.map(async (rel) => {
        const alumno = rel.alumno_id as any;
        if (!alumno) return null;

        let curso = alumno.perfil_metadata?.curso || '1° Año';
        let seccion = alumno.perfil_metadata?.seccion || 'División A';
        let turno = alumno.perfil_metadata?.turno || 'Mañana';
        const seccionId = alumno.perfil_metadata?.seccion_id || alumno.seccion_id;

        if (seccionId) {
          const seccionDoc = await Seccion.findById(seccionId).populate('curso_id');
          if (seccionDoc) {
            seccion = seccionDoc.nombre_seccion;
            turno = seccionDoc.turno;
            if (seccionDoc.curso_id && (seccionDoc.curso_id as any).nombre_curso) {
              curso = (seccionDoc.curso_id as any).nombre_curso;
            }
          }
        }

        const materiasSeccion = seccionId
          ? todasLasMaterias.filter((m) => String(m.seccion_id) === String(seccionId))
          : [];
        const materiasAlumno = (materiasSeccion.length > 0 ? materiasSeccion : todasLasMaterias).map(
          (m) => ({
            materia_id: String(m._id),
            nombre_materia: m.nombre_materia,
          })
        );

        return {
          _id: alumno._id,
          nombre: alumno.nombre,
          apellido: alumno.apellido,
          dni: alumno.dni,
          tipo_vinculo: rel.tipo_vinculo,
          curso,
          seccion,
          turno,
          materias: materiasAlumno,
        };
      })
    );

    // Filtrar nulos si hubiese alumnos eliminados
    const hijosValidos = hijos.filter((h) => h !== null);

    res.json(hijosValidos);
  } catch (error: any) {
    console.error('❌ Error al obtener lista de hijos del tutor:', error);
    res.status(500).json({ error: 'Error al consultar estudiantes a cargo.', detalle: error.message });
  }
}

/**
 * @función obtenerBoletinHijo
 * @descripción Devuelve el expediente académico completo de un hijo específico (perfil, notas trimestrales por materia, promedio final, inasistencias acumuladas y sanciones).
 * @param {AuthRequest} req - Solicitud Express con req.usuario (Tutor) y req.params.alumnoId.
 * @param {Response} res - Objeto Express que retorna el JSON estructurado para las tarjetas, tablas y exportación PDF.
 * @reglaDeNegocio La ruta utiliza previamente el middleware 'validarVinculoParentesco' para asegurar la tutoría legal del estudiante.
 */
function esInasistenciaJustificadaTutor(concepto: string, observacion: string): boolean {
  const texto = `${concepto} ${observacion}`.toLowerCase();
  if (texto.includes('injustificad')) return false;
  return (
    texto.includes('justificad') ||
    texto.includes('certificado') ||
    texto.includes('médic') ||
    texto.includes('medic')
  );
}

export async function obtenerBoletinHijo(req: AuthRequest, res: Response): Promise<void> {
  try {
    const alumnoIdCheck = validarObjectId(req.params.alumnoId, 'ID de alumno', true);
    if (!alumnoIdCheck.ok || !alumnoIdCheck.value) {
      res.status(400).json({ error: alumnoIdCheck.error });
      return;
    }
    const alumnoId = alumnoIdCheck.value;

    const desdeCheck = validarFechaStringYYYYMMDD(req.query.fechaDesde, 'Fecha Desde', false);
    if (!desdeCheck.ok) {
      res.status(400).json({ error: desdeCheck.error });
      return;
    }
    const hastaCheck = validarFechaStringYYYYMMDD(req.query.fechaHasta, 'Fecha Hasta', false);
    if (!hastaCheck.ok) {
      res.status(400).json({ error: hastaCheck.error });
      return;
    }

    const desdeTrim = desdeCheck.value || '';
    const hastaTrim = hastaCheck.value || '';
    if (desdeTrim && hastaTrim && desdeTrim > hastaTrim) {
      res.status(400).json({ error: 'La "Fecha Desde" no puede ser mayor que la "Fecha Hasta".' });
      return;
    }

    let fechaQuery: Record<string, Date> | null = null;
    if (desdeTrim || hastaTrim) {
      const rango: Record<string, Date> = {};
      if (desdeTrim) {
        rango.$gte = new Date(`${desdeTrim}T00:00:00.000Z`);
      }
      if (hastaTrim) {
        rango.$lte = new Date(`${hastaTrim}T23:59:59.999Z`);
      }
      if (Object.keys(rango).length > 0) {
        fechaQuery = rango;
      }
    }

    const alumno = await User.findById(alumnoId).select('-passwordHash');
    if (!alumno || alumno.rol !== 'Alumno') {
      res.status(404).json({ error: 'Estudiante no encontrado en el sistema.' });
      return;
    }

    // 1. Datos de Perfil Institucional
    let curso = alumno.perfil_metadata?.curso || '1° Año';
    let seccion = alumno.perfil_metadata?.seccion || 'División A';
    let turno = alumno.perfil_metadata?.turno || 'Mañana';
    const seccionId = alumno.perfil_metadata?.seccion_id || alumno.seccion_id;

    if (seccionId) {
      const seccionDoc = await Seccion.findById(seccionId).populate('curso_id');
      if (seccionDoc) {
        seccion = seccionDoc.nombre_seccion;
        turno = seccionDoc.turno;
        if (seccionDoc.curso_id && (seccionDoc.curso_id as any).nombre_curso) {
          curso = (seccionDoc.curso_id as any).nombre_curso;
        }
      }
    }

    const perfil = {
      id: alumno._id,
      nombre: alumno.nombre,
      apellido: alumno.apellido,
      dni: alumno.dni,
      legajo: alumno.perfil_metadata?.legajo || `ALU-2026-${alumno.dni.substring(0, 3)}`,
      curso,
      seccion,
      turno,
    };

    // 2. Registros de Inasistencias (RegistroAcademico y Asistencia, cómputo ponderado RN-02)
    const inasistenciasDocs = await RegistroAcademico.find({
      alumno_id: alumnoId,
      tipo: 'inasistencia',
      estado: { $ne: 'Inactivo' },
      ...(fechaQuery ? { fecha: fechaQuery } : {}),
    })
      .populate('materia_id')
      .sort({ fecha: -1 });

    const asistenciasGeneralesInasistentes = await Asistencia.find({
      persona_id: alumnoId,
      estado: { $in: ['Ausente', 'Tardanza'] },
      ...(fechaQuery ? { fecha: fechaQuery } : {}),
    })
      .populate('materia_id')
      .sort({ fecha: -1 });

    const inasistenciasListado = [
      ...inasistenciasDocs
        .map((doc: any) => {
          const resRn02 = resolverPesoYTipologiaAsistencia({
            tipologiaAsistencia: doc.tipologiaAsistencia,
            valor: doc.valor,
            peso_falta: doc.peso_falta,
            horarioRegistro: doc.horarioRegistro,
            observacion: doc.observacion,
          });
          if (resRn02.peso <= 0) return null;
          const matId = (doc.materia_id as any)?._id ? String((doc.materia_id as any)._id) : null;
          const matNombre = (doc.materia_id as any)?.nombre_materia || 'General Preceptoría';
          const observacion = doc.observacion || '';
          const justificada = resRn02.justificada || esInasistenciaJustificadaTutor(resRn02.tipologia, observacion);
          const adjuntoNombre = (doc as any).adjunto_nombre || '';
          const adjuntoTipo = (doc as any).adjunto_tipo || '';
          const adjuntoData = (doc as any).adjunto_data || '';
          const motivoTexto = observacion.trim() || `${resRn02.tipologia} — ${matNombre}`;

          return {
            id: String(doc._id),
            fecha: doc.fecha ? new Date(doc.fecha).toLocaleDateString('es-AR') : '-',
            fechaISO: doc.fecha ? new Date(doc.fecha).toISOString().split('T')[0] : '',
            materia_id: matId,
            materia: matNombre,
            concepto: resRn02.tipologia,
            tipologia: resRn02.tipologia,
            peso_falta: resRn02.peso,
            horario_llegada: doc.horarioRegistro || '',
            justificada,
            tipo_inasistencia:
              resRn02.estadoBase === 'Tardanza'
                ? resRn02.tipologia
                : justificada
                  ? 'Justificada'
                  : 'Injustificada',
            motivo: motivoTexto,
            observacion,
            adjunto_nombre: adjuntoNombre,
            adjunto_tipo: adjuntoTipo,
            adjunto_data: adjuntoData,
            certificado_cargado: Boolean(adjuntoData || adjuntoNombre),
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null),
      ...asistenciasGeneralesInasistentes
        .map((a: any) => {
          const resRn02 = resolverPesoYTipologiaAsistencia({
            tipologia: a.tipologia,
            estado: a.estado,
            peso_falta: a.peso_falta,
            horario_llegada: a.horario_llegada,
            comentario: a.comentario,
          });
          if (resRn02.peso <= 0) return null;
          const matId = (a.materia_id as any)?._id ? String((a.materia_id as any)._id) : null;
          const matNombre = (a.materia_id as any)?.nombre_materia || 'Asistencia Diaria';
          const observacion = a.comentario ? String(a.comentario).trim() : '';
          const justificada = resRn02.justificada || esInasistenciaJustificadaTutor(resRn02.tipologia, observacion);
          const adjuntoNombre = (a as any).adjunto_nombre || '';
          const adjuntoTipo = (a as any).adjunto_tipo || '';
          const adjuntoData = (a as any).adjunto_data || '';
          const motivoTexto = observacion || `${resRn02.tipologia} — ${matNombre}`;

          return {
            id: String(a._id),
            fecha: a.fecha ? new Date(a.fecha).toLocaleDateString('es-AR') : '-',
            fechaISO: a.fecha ? new Date(a.fecha).toISOString().split('T')[0] : '',
            materia_id: matId,
            materia: matNombre,
            concepto: resRn02.tipologia,
            tipologia: resRn02.tipologia,
            peso_falta: resRn02.peso,
            horario_llegada: a.horario_llegada || '',
            justificada,
            tipo_inasistencia:
              resRn02.estadoBase === 'Tardanza'
                ? resRn02.tipologia
                : justificada
                  ? 'Justificada'
                  : 'Injustificada',
            motivo: motivoTexto,
            observacion,
            adjunto_nombre: adjuntoNombre,
            adjunto_tipo: adjuntoTipo,
            adjunto_data: adjuntoData,
            certificado_cargado: Boolean(adjuntoData || adjuntoNombre),
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null),
    ].sort((a, b) => b.fechaISO.localeCompare(a.fechaISO));

    const totalInasistencias = redondearDosDecimales(
      inasistenciasListado.reduce((acc, i) => acc + (Number(i.peso_falta) || 0), 0)
    );
    const inasistenciasJustTotal = redondearDosDecimales(
      inasistenciasListado
        .filter((i) => i.justificada)
        .reduce((acc, i) => acc + (Number(i.peso_falta) || 0), 0)
    );
    const inasistenciasInjustTotal = redondearDosDecimales(
      Math.max(0, totalInasistencias - inasistenciasJustTotal)
    );
    const inasistenciasRn02 = evaluarEstadoInasistenciasRN02(totalInasistencias);

    // 3. Sanciones Disciplinarias (Regla RN-03 AEC)
    const sancionesDocs = await RegistroAcademico.find({
      alumno_id: alumnoId,
      tipo: 'sancion',
      estado: { $ne: 'Inactivo' },
      ...(fechaQuery ? { fecha: fechaQuery } : {}),
    })
      .populate('materia_id')
      .sort({ fecha: -1 });

    const sancionesListado = sancionesDocs.map((doc: any) => {
      const matId = (doc.materia_id as any)?._id ? String((doc.materia_id as any)._id) : null;
      const matNombre = (doc.materia_id as any)?.nombre_materia || 'Conducta / Preceptoría';
      const cfg = resolverGravedadSancionRN03(doc.gravedad, doc.valor);
      const peso = obtenerPesoSancionRN03({
        gravedad: doc.gravedad,
        valor: doc.valor,
        pesoSancion: doc.pesoSancion,
      });
      const estadoGab = cfg.requiereGabinetePsicopedagogico
        ? doc.intervencionGabineteEstado && doc.intervencionGabineteEstado !== 'No requerida'
          ? doc.intervencionGabineteEstado
          : 'Pendiente de intervención'
        : 'No requerida';
      const motivoTexto = (doc.observacion || '').trim() || matNombre;
      return {
        id: String(doc._id),
        fecha: doc.fecha ? new Date(doc.fecha).toLocaleDateString('es-AR') : '-',
        fechaISO: doc.fecha ? new Date(doc.fecha).toISOString().split('T')[0] : '',
        materia_id: matId,
        materia: matNombre,
        sancion: cfg.gravedad,
        gravedad: cfg.gravedad,
        nivel_gravedad: cfg.nivel,
        peso_sancion: peso,
        computa_numerico: cfg.computaNumericamente,
        articulo_aec: doc.articuloAEC || '',
        descargo_alumno: doc.descargoAlumno || '',
        estado_notificacion: doc.estadoNotificacion || 'Registrada',
        requiere_gabinete: cfg.requiereGabinetePsicopedagogico,
        intervencion_gabinete_estado: estadoGab,
        intervencion_gabinete_observacion: doc.intervencionGabineteObservacion || '',
        requiere_firma_tutor: cfg.requiereFirmaTutor,
        tipo_sancion: cfg.gravedad,
        motivo: motivoTexto,
        observacion: doc.observacion || '',
      };
    });

    const resumenConvivencia = evaluarResumenConvivenciaRN03(
      sancionesDocs as any[],
      alumno.perfil_metadata?.estado_convivencia
    );
    const metaSancNum = parseFloat(String(alumno.perfil_metadata?.sanciones ?? 0).replace(',', '.'));
    const totalSancionesFinal = redondearDosDecimales(
      Math.max(resumenConvivencia.pesoNumericoComputado, Number.isFinite(metaSancNum) ? metaSancNum : 0)
    );
    const sancionesEvaluacion = evaluarEstadoSancionesRN02(totalSancionesFinal);

    // 4. Tabla de Rendimiento por Materias (Trimestres 1, 2, 3 y Promedio Final)
    let materiasQuery: any = {};
    if (seccionId) materiasQuery = { seccion_id: seccionId };

    let materias = await Materia.find(materiasQuery);
    if (materias.length === 0) {
      materias = await Materia.find({});
    }

    const notasDocs = await RegistroAcademico.find({
      alumno_id: alumnoId,
      tipo: 'nota',
      estado: { $ne: 'Inactivo' },
      ...(fechaQuery ? { fecha: fechaQuery } : {}),
    }).populate('materia_id');

    const tablaAcademica = materias
      .map((mat) => {
        const matIdStr = mat._id.toString();
        const notasMateria = notasDocs.filter(
          (n) => n.materia_id && (n.materia_id as any)._id.toString() === matIdStr
        );

        let n1: number | null = null;
        let n2: number | null = null;
        let n3: number | null = null;
        const obsNotas: string[] = [];

        notasMateria.forEach((n) => {
          if (n.observacion && n.observacion.trim()) {
            obsNotas.push(n.observacion.trim());
          }
          const valNum = parseFloat(n.valor);
          if (isNaN(valNum)) return;

          if (n.trimestre === 1 || (!n.trimestre && n.observacion && n.observacion.includes('1°'))) {
            n1 = valNum;
          } else if (n.trimestre === 2 || (!n.trimestre && n.observacion && n.observacion.includes('2°'))) {
            n2 = valNum;
          } else if (n.trimestre === 3 || (!n.trimestre && n.observacion && n.observacion.includes('3°'))) {
            n3 = valNum;
          } else {
            if (n1 === null) n1 = valNum;
            else if (n2 === null) n2 = valNum;
            else if (n3 === null) n3 = valNum;
          }
        });

        const notasValidas = [n1, n2, n3].filter((val): val is number => val !== null);
        let promedioFinal = 'Sin nota';

        if (notasValidas.length > 0) {
          const suma = notasValidas.reduce((acc, curr) => acc + curr, 0);
          const prom = suma / notasValidas.length;
          promedioFinal = prom.toFixed(2);
        }

        const sancionesMat = sancionesListado.filter((s) => s.materia_id === matIdStr);
        const inasistenciasMat = inasistenciasListado.filter((i) => i.materia_id === matIdStr);
        const inasistenciasJust = redondearDosDecimales(
          inasistenciasMat
            .filter((i) => i.justificada)
            .reduce((acc, i) => acc + (Number(i.peso_falta) || 0), 0)
        );
        const inasistenciasInjust = redondearDosDecimales(
          inasistenciasMat
            .filter((i) => !i.justificada)
            .reduce((acc, i) => acc + (Number(i.peso_falta) || 0), 0)
        );
        const inasistenciasTotal = redondearDosDecimales(inasistenciasJust + inasistenciasInjust);

        const obsUnicas = Array.from(
          new Set(
            [
              ...obsNotas,
              ...sancionesMat.map((s) => s.observacion),
              ...inasistenciasMat.map((i) => i.observacion),
            ]
              .map((o) => o.trim())
              .filter(Boolean)
          )
        );

        return {
          materia_id: matIdStr,
          materia: mat.nombre_materia,
          t1: n1 !== null ? n1.toFixed(2) : 'Sin nota',
          t2: n2 !== null ? n2.toFixed(2) : 'Sin nota',
          t3: n3 !== null ? n3.toFixed(2) : 'Sin nota',
          promedioFinal,
          sanciones: redondearDosDecimales(
            sancionesMat.reduce((acc, s) => acc + (Number(s.peso_sancion) || 0), 0)
          ),
          inasistenciasJust,
          inasistenciasInjust,
          inasistenciasTotal,
          observacion: obsUnicas.join(' | ').slice(0, 1000),
        };
      })
      .sort((a, b) => a.materia.localeCompare(b.materia, 'es', { sensitivity: 'base' }));

    res.json({
      institucion: 'Instituto José Peña',
      ciclo_lectivo: '2026',
      perfil: {
        ...perfil,
        estado_convivencia: resumenConvivencia.estadoConvivencia,
      },
      inasistencias: {
        total: totalInasistencias,
        justificadas: inasistenciasJustTotal,
        injustificadas: inasistenciasInjustTotal,
        rn02: inasistenciasRn02,
        listado: inasistenciasListado,
      },
      sanciones: {
        total: totalSancionesFinal,
        evaluacion: sancionesEvaluacion,
        convivenciaRN03: resumenConvivencia,
        listado: sancionesListado,
      },
      tablaAcademica,
    });
  } catch (error: any) {
    console.error('❌ Error al obtener boletín del estudiante para el tutor:', error);
    res.status(500).json({ error: 'Error al procesar el expediente del alumno.', detalle: error.message });
  }
}
