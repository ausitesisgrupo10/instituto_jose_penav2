/**
 * @archivo src/controllers/alumnoController.ts
 * @descripción Controlador REST para el endpoint exclusivo del Alumno (Mi Boletín / Dashboard Alumno).
 * @reglaDeNegocio Filtra estrictamente por el alumno_id autenticado en req.usuario._id.
 */

import { Response } from 'express';
import { AuthRequest } from '../middleware/authMiddleware.js';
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

function esInasistenciaJustificada(concepto: string, observacion: string): boolean {
  const texto = `${concepto} ${observacion}`.toLowerCase();
  if (texto.includes('injustificad')) return false;
  return (
    texto.includes('justificad') ||
    texto.includes('certificado') ||
    texto.includes('médic') ||
    texto.includes('medic')
  );
}

function construirObservacionConsolidada(observaciones: string[]): string {
  const unicas = Array.from(
    new Set(observaciones.map((o) => o.trim()).filter((o) => o.length > 0))
  );
  return unicas.join(' | ').slice(0, 1000);
}

/**
 * @función obtenerMiBoletin
 * @descripción Devuelve el perfil del alumno, resumen de inasistencias (justificadas/injustificadas) con fecha, motivo y observación, sanciones y tabla académica por materia ordenada ascendentemente.
 */
export async function obtenerMiBoletin(req: AuthRequest, res: Response): Promise<void> {
  try {
    if (!req.usuario) {
      res.status(401).json({ error: 'Usuario no autenticado.' });
      return;
    }

    const { fechaDesde, fechaHasta } = req.query as Record<string, string | undefined>;
    const desdeTrim = String(fechaDesde || '').trim();
    const hastaTrim = String(fechaHasta || '').trim();
    if (desdeTrim && hastaTrim && desdeTrim > hastaTrim) {
      res.status(400).json({ error: 'La "Fecha Desde" no puede ser mayor que la "Fecha Hasta".' });
      return;
    }

    let fechaQuery: Record<string, Date> | null = null;
    if (desdeTrim || hastaTrim) {
      const rango: Record<string, Date> = {};
      if (/^\d{4}-\d{2}-\d{2}$/.test(desdeTrim)) {
        rango.$gte = new Date(`${desdeTrim}T00:00:00.000Z`);
      }
      if (/^\d{4}-\d{2}-\d{2}$/.test(hastaTrim)) {
        rango.$lte = new Date(`${hastaTrim}T23:59:59.999Z`);
      }
      if (Object.keys(rango).length > 0) {
        fechaQuery = rango;
      }
    }

    const alumnoId = req.usuario._id;

    // 1. Datos de Perfil (Año/Curso, Sección, Turno)
    let curso = req.usuario.perfil_metadata?.curso || '1° Año';
    let seccion = req.usuario.perfil_metadata?.seccion || 'División A';
    let turno = req.usuario.perfil_metadata?.turno || 'Mañana';

    const seccionId = req.usuario.perfil_metadata?.seccion_id || req.usuario.seccion_id;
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
      id: req.usuario._id,
      nombre: req.usuario.nombre,
      apellido: req.usuario.apellido,
      dni: req.usuario.dni,
      legajo: req.usuario.perfil_metadata?.legajo || 'ALU-2026-001',
      curso,
      seccion,
      turno,
    };

    // 2. Inasistencias (RegistroAcademico + Asistencia diaria, filtradas estrictamente por alumnoId, cómputo ponderado RN-02)
    const [inasistenciasDocs, asistenciasAusentesDocs] = await Promise.all([
      RegistroAcademico.find({
        alumno_id: alumnoId,
        tipo: 'inasistencia',
        estado: { $ne: 'Inactivo' },
        ...(fechaQuery ? { fecha: fechaQuery } : {}),
      })
        .populate('materia_id')
        .sort({ fecha: -1 }),
      Asistencia.find({
        persona_id: alumnoId,
        estado: { $in: ['Ausente', 'Tardanza'] },
        ...(fechaQuery ? { fecha: fechaQuery } : {}),
      })
        .populate('materia_id')
        .sort({ fecha: -1 }),
    ]);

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
          const matNombre = (doc.materia_id as any)?.nombre_materia || 'General';
          const observacion = doc.observacion || '';
          const justificada = resRn02.justificada || esInasistenciaJustificada(resRn02.tipologia, observacion);
          return {
            id: String(doc._id),
            fecha: doc.fecha ? doc.fecha.toISOString().split('T')[0] : '',
            materia_id: matId,
            materia: matNombre,
            concepto: resRn02.tipologia,
            tipologia: resRn02.tipologia,
            peso_falta: resRn02.peso,
            horario_llegada: doc.horarioRegistro || '',
            justificada,
            motivo: `${resRn02.tipologia} — ${matNombre}`,
            observacion,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null),
      ...asistenciasAusentesDocs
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
          const observacion = a.comentario || '';
          const justificada = resRn02.justificada || esInasistenciaJustificada(resRn02.tipologia, observacion);
          return {
            id: String(a._id),
            fecha: a.fecha ? a.fecha.toISOString().split('T')[0] : '',
            materia_id: matId,
            materia: matNombre,
            concepto: resRn02.tipologia,
            tipologia: resRn02.tipologia,
            peso_falta: resRn02.peso,
            horario_llegada: a.horario_llegada || '',
            justificada,
            motivo: `${resRn02.tipologia} — ${matNombre}`,
            observacion,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null),
    ].sort((a, b) => b.fecha.localeCompare(a.fecha));

    const inasistenciasTotalPonderado = redondearDosDecimales(
      inasistenciasListado.reduce((acc, i) => acc + (Number(i.peso_falta) || 0), 0)
    );
    const inasistenciasJustificadasTotal = redondearDosDecimales(
      inasistenciasListado
        .filter((i) => i.justificada)
        .reduce((acc, i) => acc + (Number(i.peso_falta) || 0), 0)
    );
    const inasistenciasInjustificadasTotal = redondearDosDecimales(
      Math.max(0, inasistenciasTotalPonderado - inasistenciasJustificadasTotal)
    );
    const inasistenciasRn02 = evaluarEstadoInasistenciasRN02(inasistenciasTotalPonderado);

    // 3. Sanciones (Filtradas estrictamente por alumnoId, tipificadas según RN-03 AEC)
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
      const matNombre = (doc.materia_id as any)?.nombre_materia || 'General';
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
      return {
        id: String(doc._id),
        fecha: doc.fecha ? doc.fecha.toISOString().split('T')[0] : '',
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
        motivo: `${cfg.gravedad} — ${matNombre}`,
        observacion: doc.observacion || '',
      };
    });

    const resumenConvivencia = evaluarResumenConvivenciaRN03(
      sancionesDocs as any[],
      req.usuario.perfil_metadata?.estado_convivencia
    );
    const metaSancNum = parseFloat(String(req.usuario.perfil_metadata?.sanciones ?? 0).replace(',', '.'));
    const totalSancionesFinal = redondearDosDecimales(
      Math.max(resumenConvivencia.pesoNumericoComputado, Number.isFinite(metaSancNum) ? metaSancNum : 0)
    );
    const sancionesEvaluacion = evaluarEstadoSancionesRN02(totalSancionesFinal);

    // 4. Notas Académicas por Materia (Notas de los 3 Trimestres + Promedio Final + Sanciones + Inasistencias + Observación)
    let materiasQuery: any = {};
    if (seccionId) {
      materiasQuery = { seccion_id: seccionId };
    }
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

        const observacion = construirObservacionConsolidada([
          ...obsNotas,
          ...sancionesMat.map((s) => s.observacion),
          ...inasistenciasMat.map((i) => i.observacion),
        ]);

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
          observacion,
        };
      })
      .sort((a, b) => a.materia.localeCompare(b.materia, 'es', { sensitivity: 'base' }));

    res.json({
      perfil: {
        ...perfil,
        estado_convivencia: resumenConvivencia.estadoConvivencia,
      },
      inasistencias: {
        total: inasistenciasTotalPonderado,
        justificadas: inasistenciasJustificadasTotal,
        injustificadas: inasistenciasInjustificadasTotal,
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
  } catch (error) {
    console.error('❌ Error al obtener boletín del alumno:', error);
    res.status(500).json({ error: 'Error interno al consultar el boletín del alumno.' });
  }
}
