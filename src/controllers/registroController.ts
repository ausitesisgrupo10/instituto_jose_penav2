/**
 * @archivo src/controllers/registroController.ts
 * @descripción Controlador REST para la gestión de Registros Académicos (Notas, Inasistencias, Sanciones) del Instituto José Peña.
 * @reglaDeNegocio Gestiona auditoría e inmutabilidad de notas por trimestre, cálculo de semáforo/condición DGIPE y flujo legal de convivencia (AEC).
 */

import { Response } from 'express';
import {
  RegistroAcademico,
  calcularSemaforoYCondicion,
  EstadoNotificacionSancion,
  GravedadSancion,
  SemaforoNota,
  CondicionNota,
} from '../models/RegistroAcademico.js';
import { PeriodoTrimestre, EstadoPeriodoTrimestre } from '../models/PeriodoTrimestre.js';
import { Parentesco } from '../models/Parentesco.js';
import { User } from '../models/User.js';
import { Materia } from '../models/Materia.js';
import { AuthRequest } from '../middleware/authMiddleware.js';
import { NotificacionAcademica } from '../models/NotificacionAcademica.js';
import {
  evaluarYNotificarInasistenciasAlumno,
  evaluarYNotificarPromedioMateria,
  notificarSancionAPadre,
} from '../services/notificacionPromedioService.js';
import { registrarAuditoria } from '../services/auditoriaService.js';
import {
  evaluarEstadoInasistenciasRN02,
  resolverPesoYTipologiaAsistencia,
} from '../utils/inasistenciasRn02.js';
import {
  EstadoIntervencionGabinete,
  evaluarResumenConvivenciaRN03,
  obtenerPesoSancionRN03,
  resolverGravedadSancionRN03,
} from '../utils/sancionesRn03.js';
import {
  ESTADOS_INTERVENCION_GABINETE,
  ESTADOS_NOTIFICACION_SANCION,
  GRAVEDADES_SANCION_VALIDAS,
  PESOS_INASISTENCIA_VALIDOS,
  TIPOLOGIAS_ASISTENCIA_RN02,
  validarAdjuntoOpcional,
  validarDecimalEnRango,
  validarEnum,
  validarFechaIsoOpcional,
  validarFechaStringYYYYMMDD,
  validarHoraHHMM,
  validarObjectId,
  validarTexto,
} from '../utils/validadoresBackend.js';
import { validarCantidadSancionesNumerica } from '../utils/inasistenciasRn02.js';

const ESTADOS_NOTIFICACION_VALIDOS: EstadoNotificacionSancion[] = [
  'Registrada',
  'Validada por Dirección',
  'Notificada al Tutor',
  'Firmada / Acuse de Recibo',
];

async function sincronizarContadorSancionesAlumno(alumnoId: unknown): Promise<void> {
  if (!alumnoId) return;
  try {
    const sancionesActivas = await RegistroAcademico.find({
      alumno_id: alumnoId as any,
      tipo: 'sancion',
      estado: { $ne: 'Inactivo' },
    }).select(
      'gravedad valor pesoSancion estadoNotificacion intervencionGabineteEstado requiereGabinetePsicopedagogico requiereFirmaTutor'
    );

    const resumen = evaluarResumenConvivenciaRN03(sancionesActivas as any[]);

    await User.findByIdAndUpdate(alumnoId, {
      $set: {
        estado_convivencia: resumen.estadoConvivencia,
        'perfil_metadata.sanciones': resumen.pesoNumericoComputado,
        'perfil_metadata.estado_convivencia': resumen.estadoConvivencia,
        'perfil_metadata.requiere_gabinete_psicopedagogico': resumen.requiereGabinetePsicopedagogico,
        'perfil_metadata.requiere_firma_tutor_sancion': resumen.requiereFirmaTutor,
      },
    });
  } catch (err) {
    console.warn('No se pudo sincronizar contador y convivencia RN-03 del alumno:', err);
  }
}

function validarYNormalizarNota(valorRaw: unknown): { ok: boolean; valorNormalizado?: string; error?: string } {
  const limpio = String(valorRaw ?? '').trim().replace(',', '.');
  if (!/^\d{1,2}(\.\d{1,2})?$/.test(limpio)) {
    return {
      ok: false,
      error: 'La calificación debe ser un número decimal con hasta dos dígitos antes y después de la coma (ej: 8,50 o 10,00).',
    };
  }
  const num = parseFloat(limpio);
  if (isNaN(num) || num < 0 || num > 10) {
    return {
      ok: false,
      error: 'La calificación debe estar comprendida entre 0,00 y 10,00.',
    };
  }
  return { ok: true, valorNormalizado: num.toFixed(2) };
}

async function obtenerEstadoTrimestreActual(trimestre: number): Promise<EstadoPeriodoTrimestre> {
  const trimNorm = [1, 2, 3].includes(trimestre) ? (trimestre as 1 | 2 | 3) : 1;
  let doc = await PeriodoTrimestre.findOne({ trimestre: trimNorm });
  if (!doc) {
    doc = await PeriodoTrimestre.create({ trimestre: trimNorm, anioLectivo: 2026, estado: 'abierto' });
  }
  return doc.estado;
}

async function poblarRegistroPorId(id: unknown) {
  return RegistroAcademico.findById(id)
    .populate('alumno_id')
    .populate({
      path: 'materia_id',
      populate: {
        path: 'seccion_id',
        populate: { path: 'curso_id' },
      },
    })
    .populate('creadoPor', 'nombre apellido rol dni')
    .populate('actualizadoPor', 'nombre apellido rol dni')
    .populate('validadoPor', 'nombre apellido rol dni')
    .populate('historialCambios.usuarioAutorizo', 'nombre apellido rol dni');
}

function enriquecerCamposDerivados(reg: any, mapaPeriodos?: Map<number, EstadoPeriodoTrimestre>) {
  const obj = typeof reg.toObject === 'function' ? reg.toObject() : { ...reg };
  if (obj.tipo === 'nota') {
    const calc = calcularSemaforoYCondicion(obj.valor);
    obj.semaforo = obj.semaforo || calc.semaforo;
    obj.condicion = obj.condicion || calc.condicion;
    const trimNum = Number(obj.trimestre || 1);
    const estadoPer = mapaPeriodos?.get(trimNum);
    obj.estadoTrimestre = obj.estadoTrimestre || estadoPer || 'abierto';
    obj.tipoEvaluacion = obj.tipoEvaluacion || 'Evaluación';
  } else if (obj.tipo === 'sancion') {
    const cfg = resolverGravedadSancionRN03(obj.gravedad, obj.valor);
    obj.gravedad = cfg.gravedad;
    obj.nivelGravedadRN03 = cfg.nivel;
    obj.pesoSancion = obtenerPesoSancionRN03(obj);
    obj.requiereGabinetePsicopedagogico = cfg.requiereGabinetePsicopedagogico;
    obj.requiereFirmaTutor = cfg.requiereFirmaTutor;
    obj.estadoConvivenciaAplicado = cfg.cambiaEstadoACondicional ? 'Condicional' : 'Regular';
    obj.intervencionGabineteEstado = cfg.requiereGabinetePsicopedagogico
      ? obj.intervencionGabineteEstado && obj.intervencionGabineteEstado !== 'No requerida'
        ? obj.intervencionGabineteEstado
        : 'Pendiente de intervención'
      : 'No requerida';
    obj.estadoNotificacion = obj.estadoNotificacion || 'Registrada';
  } else if (obj.tipo === 'inasistencia') {
    const resRn02 = resolverPesoYTipologiaAsistencia({
      tipologiaAsistencia: obj.tipologiaAsistencia,
      valor: obj.valor,
      peso_falta: obj.peso_falta,
      horarioRegistro: obj.horarioRegistro,
      observacion: obj.observacion,
    });
    obj.tipologiaAsistencia = obj.tipologiaAsistencia || resRn02.tipologia;
    obj.peso_falta = obj.peso_falta !== undefined && obj.peso_falta !== null ? Number(obj.peso_falta) : resRn02.peso;
  }
  return obj;
}

/**
 * @función listarPeriodosTrimestre
 * @descripción Devuelve el estado (abierto/cerrado) de los 3 trimestres del ciclo lectivo actual.
 */
export async function listarPeriodosTrimestre(_req: AuthRequest, res: Response): Promise<void> {
  try {
    const periodos = [];
    for (const trim of [1, 2, 3] as const) {
      let p = await PeriodoTrimestre.findOne({ trimestre: trim });
      if (!p) {
        p = await PeriodoTrimestre.create({ trimestre: trim, anioLectivo: 2026, estado: 'abierto' });
      }
      periodos.push(p);
    }
    res.json(periodos);
  } catch (error: any) {
    console.error('❌ Error en listarPeriodosTrimestre:', error);
    res.status(500).json({ error: 'Error al consultar períodos trimestrales.', detalle: error.message });
  }
}

/**
 * @función cambiarEstadoPeriodoTrimestre
 * @descripción Permite únicamente al Director / Admin cerrar o reabrir un trimestre académico.
 */
export async function cambiarEstadoPeriodoTrimestre(req: AuthRequest, res: Response): Promise<void> {
  try {
    if (!req.usuario || (req.usuario.rol !== 'Director' && req.usuario.rol !== 'Admin')) {
      res.status(403).json({ error: 'Solo Dirección o Administración puede cerrar o reabrir trimestres.' });
      return;
    }

    const trimNum = Number(req.params.trimestre);
    if (![1, 2, 3].includes(trimNum)) {
      res.status(400).json({ error: 'El trimestre debe ser 1, 2 o 3.' });
      return;
    }

    const { estado } = req.body as { estado?: string };
    if (estado !== 'abierto' && estado !== 'cerrado') {
      res.status(400).json({ error: 'El estado debe ser "abierto" o "cerrado".' });
      return;
    }

    const nombreAutoridad = `${req.usuario.apellido || ''}, ${req.usuario.nombre || ''}`.trim();
    const actualizado = await PeriodoTrimestre.findOneAndUpdate(
      { trimestre: trimNum as 1 | 2 | 3 },
      {
        $set: {
          estado,
          anioLectivo: 2026,
          actualizadoPor: req.usuario._id,
          actualizadoPorNombre: nombreAutoridad,
          fechaCambio: new Date(),
        },
      },
      { upsert: true, new: true }
    );

    await RegistroAcademico.updateMany(
      { tipo: 'nota', trimestre: trimNum, estado: { $ne: 'Inactivo' } },
      { $set: { estadoTrimestre: estado } }
    );

    await registrarAuditoria({
      categoria: 'calificacion',
      accion:
        estado === 'cerrado'
          ? `Cierre del ${trimNum}° Trimestre académico`
          : `Reapertura del ${trimNum}° Trimestre académico`,
      entidad: 'PeriodoTrimestre',
      entidadId: actualizado?._id,
      actor: req.usuario,
      detalle: `Período ${trimNum}° Trimestre 2026 cambiado a estado "${estado}"`,
      metadata: { trimestre: trimNum, estado },
    });

    res.json(actualizado);
  } catch (error: any) {
    console.error('❌ Error en cambiarEstadoPeriodoTrimestre:', error);
    res.status(500).json({ error: 'Error al cambiar el estado del trimestre.', detalle: error.message });
  }
}

/**
 * @función registrarCalificacion
 * @descripción Registra un nuevo registro académico (nota, inasistencia o sanción) con semáforo/condición y flujo legal.
 */
export async function registrarCalificacion(req: AuthRequest, res: Response): Promise<void> {
  try {
    const {
      alumno_id,
      materia_id,
      tipo,
      valor,
      fecha,
      observacion,
      trimestre,
      tipoEvaluacion,
      adjunto_nombre,
      adjunto_tipo,
      adjunto_data,
      gravedad,
      articuloAEC,
      descargoAlumno,
      estadoNotificacion,
      fechaNotificacionTutor,
      intervencionGabineteEstado,
      intervencionGabineteObservacion,
      fechaIntervencionGabinete,
      tipologiaAsistencia,
      peso_falta,
      horarioRegistro,
      pesoSancion,
    } = req.body;

    const alumnoIdCheck = validarObjectId(alumno_id, 'ID de alumno', true);
    if (!alumnoIdCheck.ok) {
      res.status(400).json({ error: alumnoIdCheck.error });
      return;
    }
    const materiaIdCheck = validarObjectId(materia_id, 'ID de materia', true);
    if (!materiaIdCheck.ok) {
      res.status(400).json({ error: materiaIdCheck.error });
      return;
    }
    const tipoCheck = validarEnum(tipo, ['nota', 'inasistencia', 'sancion'] as const, 'tipo de registro', {
      obligatorio: true,
    });
    if (!tipoCheck.ok) {
      res.status(400).json({ error: tipoCheck.error });
      return;
    }

    const esAutoridad = req.usuario?.rol === 'Director' || req.usuario?.rol === 'Admin';
    const valorEntrada =
      valor !== undefined && valor !== null && String(valor).trim() !== ''
        ? String(valor).trim()
        : tipoCheck.value === 'sancion' && gravedad
          ? String(gravedad).trim()
          : tipoCheck.value === 'inasistencia' && tipologiaAsistencia
            ? String(tipologiaAsistencia).trim()
            : '';

    if (!valorEntrada) {
      res.status(400).json({ error: 'Faltan campos obligatorios (alumno_id, materia_id, tipo, valor).' });
      return;
    }

    const fechaCheck = validarFechaIsoOpcional(fecha, 'fecha del registro');
    if (!fechaCheck.ok) {
      res.status(400).json({ error: fechaCheck.error });
      return;
    }

    const obsCheck = validarTexto(observacion, 'observación', { maxLen: 1000 });
    if (!obsCheck.ok) {
      res.status(400).json({ error: obsCheck.error });
      return;
    }

    const adjCheck = validarAdjuntoOpcional(adjunto_nombre, adjunto_tipo, adjunto_data);
    if (!adjCheck.ok) {
      res.status(400).json({ error: adjCheck.error });
      return;
    }

    const [alumnoExiste, materiaExiste] = await Promise.all([
      User.findOne({ _id: alumnoIdCheck.value, rol: 'Alumno' }).select('_id'),
      Materia.findById(materiaIdCheck.value).select('_id'),
    ]);
    if (!alumnoExiste) {
      res.status(404).json({ error: 'El alumno seleccionado no existe en el sistema.' });
      return;
    }
    if (!materiaExiste) {
      res.status(404).json({ error: 'La materia seleccionada no existe en el sistema.' });
      return;
    }

    let valorFinal = valorEntrada;
    let semaforo: SemaforoNota | undefined;
    let condicion: CondicionNota | undefined;
    let estadoTrimestreFinal: EstadoPeriodoTrimestre = 'abierto';
    let trimNum: number | undefined;
    let tipoEvalFinal: string | undefined;

    if (tipoCheck.value === 'nota') {
      if (trimestre !== undefined && trimestre !== null && String(trimestre).trim() !== '') {
        const trimParsed = Number(trimestre);
        if (![1, 2, 3].includes(trimParsed)) {
          res.status(400).json({ error: 'El trimestre seleccionado debe ser 1, 2 o 3.' });
          return;
        }
        trimNum = trimParsed;
      } else {
        trimNum = 1;
      }

      const evalCheck = validarTexto(tipoEvaluacion, 'tipo de evaluación', {
        maxLen: 80,
        defaultValor: 'Evaluación',
      });
      if (!evalCheck.ok) {
        res.status(400).json({ error: evalCheck.error });
        return;
      }
      tipoEvalFinal = evalCheck.value || 'Evaluación';

      const validacion = validarYNormalizarNota(valorFinal);
      if (!validacion.ok) {
        res.status(400).json({ error: validacion.error });
        return;
      }
      valorFinal = validacion.valorNormalizado!;
      const calc = calcularSemaforoYCondicion(valorFinal);
      semaforo = calc.semaforo;
      condicion = calc.condicion;

      estadoTrimestreFinal = await obtenerEstadoTrimestreActual(trimNum);
      if (estadoTrimestreFinal === 'cerrado' && req.usuario?.rol === 'Docente') {
        res.status(403).json({
          error: `El ${trimNum}° Trimestre se encuentra cerrado. Solo Dirección puede cargar o rectificar notas en un período cerrado.`,
        });
        return;
      }
    }

    const observacionFinal = obsCheck.value || '';

    let gravedadFinal: GravedadSancion | undefined;
    let pesoSancionFinal: number | undefined;
    let estadoNotifFinal: EstadoNotificacionSancion | undefined;
    let fechaNotifFinal: Date | null = null;
    let validadoPorFinal: any = null;
    let fechaValidacionFinal: Date | null = null;
    let requiereGabineteFinal = false;
    let gabEstadoFinal: EstadoIntervencionGabinete | undefined;
    let gabObsFinal = '';
    let fechaGabFinal: Date | null = null;
    let requiereFirmaTutorFinal = false;
    let estadoConvivenciaAplicadoFinal: 'Regular' | 'Condicional' | undefined;
    let articuloAecFinal = '';
    let descargoFinal = '';

    if (tipoCheck.value === 'sancion') {
      const gravCheck = validarEnum(gravedad, GRAVEDADES_SANCION_VALIDAS, 'nivel de gravedad');
      if (!gravCheck.ok) {
        res.status(400).json({ error: gravCheck.error });
        return;
      }

      if (pesoSancion !== undefined && pesoSancion !== null && String(pesoSancion).trim() !== '') {
        const pesoSancCheck = validarCantidadSancionesNumerica(pesoSancion);
        if (!pesoSancCheck.ok) {
          res.status(400).json({ error: pesoSancCheck.error });
          return;
        }
      }

      const estNotifCheck = validarEnum(
        estadoNotificacion,
        ESTADOS_NOTIFICACION_SANCION,
        'estado de notificación de sanción'
      );
      if (!estNotifCheck.ok) {
        res.status(400).json({ error: estNotifCheck.error });
        return;
      }

      const gabEstCheck = validarEnum(
        intervencionGabineteEstado,
        ESTADOS_INTERVENCION_GABINETE,
        'estado de intervención del Gabinete Psicopedagógico'
      );
      if (!gabEstCheck.ok) {
        res.status(400).json({ error: gabEstCheck.error });
        return;
      }

      const fechaNotifCheck = validarFechaIsoOpcional(fechaNotificacionTutor, 'fecha de notificación al tutor');
      if (!fechaNotifCheck.ok) {
        res.status(400).json({ error: fechaNotifCheck.error });
        return;
      }

      const fechaGabCheck = validarFechaIsoOpcional(fechaIntervencionGabinete, 'fecha de intervención de gabinete');
      if (!fechaGabCheck.ok) {
        res.status(400).json({ error: fechaGabCheck.error });
        return;
      }

      const artCheck = validarTexto(articuloAEC, 'artículo AEC', { maxLen: 120 });
      if (!artCheck.ok) {
        res.status(400).json({ error: artCheck.error });
        return;
      }
      const descCheck = validarTexto(descargoAlumno, 'descargo del alumno', { maxLen: 1000 });
      if (!descCheck.ok) {
        res.status(400).json({ error: descCheck.error });
        return;
      }
      const gabObsCheck = validarTexto(intervencionGabineteObservacion, 'observación de gabinete', {
        maxLen: 1000,
      });
      if (!gabObsCheck.ok) {
        res.status(400).json({ error: gabObsCheck.error });
        return;
      }

      articuloAecFinal = artCheck.value || '';
      descargoFinal = descCheck.value || '';

      const cfg = resolverGravedadSancionRN03(gravCheck.value, valorFinal);
      gravedadFinal = cfg.gravedad;
      pesoSancionFinal = cfg.pesoNumerico;
      requiereGabineteFinal = cfg.requiereGabinetePsicopedagogico;
      requiereFirmaTutorFinal = cfg.requiereFirmaTutor;
      estadoConvivenciaAplicadoFinal = cfg.cambiaEstadoACondicional ? 'Condicional' : 'Regular';

      if (
        !valor ||
        String(valor).trim() === '' ||
        String(valor).trim().toLowerCase() === String(gravedad || '').trim().toLowerCase()
      ) {
        valorFinal = cfg.gravedad;
      }

      if (estNotifCheck.value) {
        estadoNotifFinal = esAutoridad ? estNotifCheck.value : 'Registrada';
      } else {
        estadoNotifFinal = esAutoridad ? 'Validada por Dirección' : 'Registrada';
      }

      if (estadoNotifFinal !== 'Registrada') {
        validadoPorFinal = req.usuario?._id || null;
        fechaValidacionFinal = new Date();
      }
      if (estadoNotifFinal === 'Notificada al Tutor' || estadoNotifFinal === 'Firmada / Acuse de Recibo') {
        fechaNotifFinal = fechaNotifCheck.value || new Date();
      }

      if (cfg.requiereGabinetePsicopedagogico) {
        const gabCandidate = gabEstCheck.value;
        if (esAutoridad && gabCandidate && gabCandidate !== 'No requerida') {
          gabEstadoFinal = gabCandidate;
        } else {
          gabEstadoFinal = 'Pendiente de intervención';
        }
        gabObsFinal = esAutoridad ? gabObsCheck.value || '' : '';
        if (gabEstadoFinal === 'Intervención completada') {
          fechaGabFinal = fechaGabCheck.value || new Date();
        }
      } else {
        gabEstadoFinal = 'No requerida';
      }
    }

    let tipologiaInasFinal: string | undefined;
    let pesoFaltaFinal: number | undefined;
    let horarioRegistroFinal: string | undefined;

    if (tipoCheck.value === 'inasistencia') {
      const tipCheck = validarEnum(
        tipologiaAsistencia,
        TIPOLOGIAS_ASISTENCIA_RN02,
        'tipología de asistencia'
      );
      if (!tipCheck.ok) {
        res.status(400).json({ error: tipCheck.error });
        return;
      }

      let pesoNumValidado: number | undefined;
      if (peso_falta !== undefined && peso_falta !== null && String(peso_falta).trim() !== '') {
        const pesoCheck = validarDecimalEnRango(peso_falta, 0, 1, 'peso de falta');
        if (!pesoCheck.ok || !PESOS_INASISTENCIA_VALIDOS.includes(pesoCheck.value as any)) {
          res.status(400).json({
            error: 'El peso de inasistencia debe corresponder a 0, 0,25, 0,50 o 1,00.',
          });
          return;
        }
        pesoNumValidado = pesoCheck.value;
      }

      const horaCheck = validarHoraHHMM(horarioRegistro, 'horario de registro');
      if (!horaCheck.ok) {
        res.status(400).json({ error: horaCheck.error });
        return;
      }

      const resRn02 = resolverPesoYTipologiaAsistencia({
        tipologiaAsistencia: tipCheck.value,
        valor: valorFinal,
        peso_falta: pesoNumValidado,
        horarioRegistro: horaCheck.value,
        observacion: observacionFinal,
      });
      tipologiaInasFinal = resRn02.tipologia;
      pesoFaltaFinal = resRn02.peso;
      horarioRegistroFinal = horaCheck.value || '';
      valorFinal = resRn02.tipologia;
    }

    const registro = await RegistroAcademico.create({
      alumno_id: alumnoIdCheck.value,
      materia_id: materiaIdCheck.value,
      tipo: tipoCheck.value,
      trimestre: trimNum,
      tipoEvaluacion: tipoCheck.value === 'nota' ? tipoEvalFinal : undefined,
      valor: valorFinal,
      fecha: fechaCheck.value || new Date(),
      observacion: observacionFinal,
      adjunto_nombre: adjCheck.value!.adjunto_nombre,
      adjunto_tipo: adjCheck.value!.adjunto_tipo,
      adjunto_data: adjCheck.value!.adjunto_data,
      estado: 'Activo',
      activo: true,
      estadoTrimestre: tipoCheck.value === 'nota' ? estadoTrimestreFinal : undefined,
      semaforo,
      condicion,
      gravedad: gravedadFinal,
      pesoSancion: pesoSancionFinal,
      articuloAEC: tipoCheck.value === 'sancion' ? articuloAecFinal : '',
      descargoAlumno: tipoCheck.value === 'sancion' ? descargoFinal : '',
      estadoNotificacion: tipoCheck.value === 'sancion' ? estadoNotifFinal : undefined,
      fechaNotificacionTutor: tipoCheck.value === 'sancion' ? fechaNotifFinal : null,
      requiereGabinetePsicopedagogico: tipoCheck.value === 'sancion' ? requiereGabineteFinal : false,
      intervencionGabineteEstado: tipoCheck.value === 'sancion' ? gabEstadoFinal : undefined,
      intervencionGabineteObservacion: tipoCheck.value === 'sancion' ? gabObsFinal : '',
      fechaIntervencionGabinete: tipoCheck.value === 'sancion' ? fechaGabFinal : null,
      requiereFirmaTutor: tipoCheck.value === 'sancion' ? requiereFirmaTutorFinal : false,
      estadoConvivenciaAplicado: tipoCheck.value === 'sancion' ? estadoConvivenciaAplicadoFinal : undefined,
      tipologiaAsistencia: tipologiaInasFinal,
      peso_falta: pesoFaltaFinal,
      horarioRegistro: horarioRegistroFinal,
      creadoPor: req.usuario?._id || null,
      actualizadoPor: req.usuario?._id || null,
      validadoPor: validadoPorFinal,
      fechaValidacion: fechaValidacionFinal,
    });

    if (tipo === 'sancion') {
      await sincronizarContadorSancionesAlumno(alumno_id);
    } else if (tipo === 'nota') {
      await evaluarYNotificarPromedioMateria(alumno_id, materia_id, { origenMutacion: true });
    } else if (tipo === 'inasistencia') {
      await evaluarYNotificarInasistenciasAlumno(alumno_id, { origenMutacion: true });
    }

    const poblado: any = await poblarRegistroPorId(registro._id);
    if (tipo === 'sancion') {
      await notificarSancionAPadre(poblado || registro, { origenMutacion: true });
    }

    const aluObj = poblado?.alumno_id || {};
    const matNombre = poblado?.materia_id?.nombre_materia || 'General';
    if (tipo === 'nota') {
      const esRecup = /recuperatorio|coloquio/i.test(String(registro.tipoEvaluacion || ''));
      await registrarAuditoria({
        categoria: 'calificacion',
        accion: esRecup
          ? `Carga de instancia recuperatoria / coloquio (${matNombre})`
          : `Alta de calificación trimestral (${matNombre})`,
        entidad: 'RegistroAcademico',
        entidadId: registro._id,
        actor: req.usuario,
        objetivo: {
          apellido: aluObj.apellido,
          nombre: aluObj.nombre,
          dni: aluObj.dni,
          rol: 'Alumno',
        },
        detalle: `${registro.trimestre || 1}° Trimestre · ${registro.tipoEvaluacion || 'Evaluación'} · Nota: ${valorFinal} · Semáforo: ${semaforo || 'gris'} (${condicion || ''})`,
        metadata: {
          tipo: 'nota',
          trimestre: registro.trimestre,
          tipoEvaluacion: registro.tipoEvaluacion,
          valor: valorFinal,
          semaforo,
          condicion,
          materia: matNombre,
        },
      });
    } else if (tipo === 'inasistencia') {
      await registrarAuditoria({
        categoria: 'asistencia',
        accion: `Registro de inasistencia/tardanza académica (${matNombre})`,
        entidad: 'RegistroAcademico',
        entidadId: registro._id,
        actor: req.usuario,
        objetivo: {
          apellido: aluObj.apellido,
          nombre: aluObj.nombre,
          dni: aluObj.dni,
          rol: 'Alumno',
        },
        detalle: `Tipología: ${tipologiaInasFinal || valorFinal} · Peso RN-02: ${pesoFaltaFinal ?? 1}${observacionFinal ? ` · Obs: ${observacionFinal}` : ''}`,
        metadata: {
          tipo: 'inasistencia',
          tipologiaAsistencia: tipologiaInasFinal,
          peso_falta: pesoFaltaFinal,
          horarioRegistro: horarioRegistroFinal,
          materia: matNombre,
        },
      });
    } else if (tipo === 'sancion') {
      const cfgSanc = resolverGravedadSancionRN03(gravedadFinal, valorFinal);
      await registrarAuditoria({
        categoria: 'sancion',
        accion: `Alta de sanción Nivel ${cfgSanc.nivel} (${cfgSanc.gravedad})`,
        entidad: 'RegistroAcademico',
        entidadId: registro._id,
        actor: req.usuario,
        objetivo: {
          apellido: aluObj.apellido,
          nombre: aluObj.nombre,
          dni: aluObj.dni,
          rol: 'Alumno',
        },
        detalle: `Materia: ${matNombre} · Peso: ${pesoSancionFinal ?? cfgSanc.pesoNumerico} · Estado convivencia: ${estadoConvivenciaAplicadoFinal || 'Regular'}${requiereGabineteFinal ? ` · Gabinete Psicopedagógico: ${gabEstadoFinal}` : ''}${observacionFinal ? ` · Obs: ${observacionFinal}` : ''}`,
        metadata: {
          tipo: 'sancion',
          nivel: cfgSanc.nivel,
          gravedad: gravedadFinal,
          pesoSancion: pesoSancionFinal,
          estadoConvivenciaAplicado: estadoConvivenciaAplicadoFinal,
          requiereGabinetePsicopedagogico: requiereGabineteFinal,
          intervencionGabineteEstado: gabEstadoFinal,
          estadoNotificacion: estadoNotifFinal,
        },
      });
    }

    res.status(201).json(enriquecerCamposDerivados(poblado));
  } catch (error: any) {
    console.error('❌ Error en registrarCalificacion:', error);
    res.status(500).json({ error: 'Error al registrar calificación o asistencia.', detalle: error.message });
  }
}

/**
 * @función listarRegistros
 * @descripción Lista los registros académicos aplicando filtros opcionales y devolviendo trazabilidad completa.
 */
export async function listarRegistros(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { tipo, tipos, alumno_id, materia_id, dni, fecha, fechaDesde, fechaHasta, soloMisMaterias, orden, trimestre } =
      req.query as Record<string, string | undefined>;

    const desdeCheck = validarFechaStringYYYYMMDD(fechaDesde, 'Fecha Desde');
    if (!desdeCheck.ok) {
      res.status(400).json({ error: desdeCheck.error });
      return;
    }
    const hastaCheck = validarFechaStringYYYYMMDD(fechaHasta, 'Fecha Hasta');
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

    const fechaPuntualCheck = validarFechaIsoOpcional(fecha, 'fecha');
    if (!fechaPuntualCheck.ok) {
      res.status(400).json({ error: fechaPuntualCheck.error });
      return;
    }

    const alumnoQCheck = validarObjectId(alumno_id, 'ID de alumno', false);
    if (!alumnoQCheck.ok) {
      res.status(400).json({ error: alumnoQCheck.error });
      return;
    }
    const materiaQCheck = validarObjectId(materia_id, 'ID de materia', false);
    if (!materiaQCheck.ok) {
      res.status(400).json({ error: materiaQCheck.error });
      return;
    }

    const ordenCheck = validarEnum(orden, ['asc', 'desc'] as const, 'orden de listado');
    if (!ordenCheck.ok) {
      res.status(400).json({ error: ordenCheck.error });
      return;
    }

    const filtro: any = { estado: { $ne: 'Inactivo' } };

    if (tipos && tipos.trim() !== '') {
      const listaTipos = tipos
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      for (const tItem of listaTipos) {
        if (!['nota', 'inasistencia', 'sancion'].includes(tItem)) {
          res.status(400).json({ error: `Tipo de registro inválido en filtro: "${tItem}".` });
          return;
        }
      }
      if (listaTipos.length > 0) {
        filtro.tipo = { $in: listaTipos };
      }
    } else if (tipo && tipo !== 'todos') {
      const tipoFiltroCheck = validarEnum(tipo, ['nota', 'inasistencia', 'sancion'] as const, 'tipo');
      if (!tipoFiltroCheck.ok) {
        res.status(400).json({ error: tipoFiltroCheck.error });
        return;
      }
      filtro.tipo = tipoFiltroCheck.value;
    }

    if (trimestre && String(trimestre).trim() !== '' && trimestre !== 'todos') {
      if (!['1', '2', '3'].includes(String(trimestre).trim())) {
        res.status(400).json({ error: 'El filtro trimestre debe ser 1, 2 o 3.' });
        return;
      }
      filtro.trimestre = Number(trimestre);
    }

    if (materiaQCheck.value) {
      filtro.materia_id = materiaQCheck.value;
    } else if (soloMisMaterias === 'true' && req.usuario?.rol === 'Docente') {
      const misMaterias = await Materia.find({ docente_id: req.usuario._id }).select('_id');
      filtro.materia_id = { $in: misMaterias.map((m) => m._id) };
    }

    if (desdeTrim || hastaTrim) {
      const rango: Record<string, Date> = {};
      if (desdeTrim) {
        rango.$gte = new Date(`${desdeTrim}T00:00:00.000Z`);
      }
      if (hastaTrim) {
        rango.$lte = new Date(`${hastaTrim}T23:59:59.999Z`);
      }
      if (Object.keys(rango).length > 0) {
        filtro.fecha = rango;
      }
    } else if (fechaPuntualCheck.value) {
      const baseIso = fechaPuntualCheck.value.toISOString().split('T')[0];
      filtro.fecha = {
        $gte: new Date(`${baseIso}T00:00:00.000Z`),
        $lte: new Date(`${baseIso}T23:59:59.999Z`),
      };
    }

    if (req.usuario.rol === 'Alumno') {
      filtro.alumno_id = req.usuario._id;
    } else if (req.usuario.rol === 'Padre') {
      const parentescos = await Parentesco.find({ padre_id: req.usuario._id } as any);
      const listaHijosIds = parentescos.map((p) => p.alumno_id);

      if (alumnoQCheck.value && listaHijosIds.some((h) => String(h) === String(alumnoQCheck.value))) {
        filtro.alumno_id = alumnoQCheck.value;
      } else {
        filtro.alumno_id = { $in: listaHijosIds };
      }
    } else if (alumnoQCheck.value) {
      filtro.alumno_id = alumnoQCheck.value;
    } else if (dni && dni.replace(/\D/g, '').trim() !== '') {
      const dniLimpio = dni.replace(/\D/g, '').trim();
      const alumnosMatch = await User.find({
        rol: 'Alumno',
        dni: { $regex: dniLimpio, $options: 'i' },
      }).select('_id');
      filtro.alumno_id = { $in: alumnosMatch.map((a) => a._id) };
    }

    const sortDir = orden === 'asc' ? 1 : -1;

    const [registros, periodos] = await Promise.all([
      RegistroAcademico.find(filtro)
        .populate('alumno_id')
        .populate({
          path: 'materia_id',
          populate: {
            path: 'seccion_id',
            populate: { path: 'curso_id' },
          },
        })
        .populate('creadoPor', 'nombre apellido rol dni')
        .populate('actualizadoPor', 'nombre apellido rol dni')
        .populate('validadoPor', 'nombre apellido rol dni')
        .populate('historialCambios.usuarioAutorizo', 'nombre apellido rol dni')
        .sort({ fecha: sortDir, createdAt: sortDir }),
      PeriodoTrimestre.find({}),
    ]);

    const mapaPeriodos = new Map<number, EstadoPeriodoTrimestre>();
    periodos.forEach((p) => mapaPeriodos.set(p.trimestre, p.estado));

    const enriquecidos = registros.map((r) => enriquecerCamposDerivados(r, mapaPeriodos));

    if (orden === 'asc') {
      enriquecidos.sort((a: any, b: any) => {
        const fa = a.fecha ? new Date(a.fecha).toISOString().split('T')[0] : '';
        const fb = b.fecha ? new Date(b.fecha).toISOString().split('T')[0] : '';
        if (fa !== fb) return fa.localeCompare(fb);
        const dniA = String(a.alumno_id?.dni || '');
        const dniB = String(b.alumno_id?.dni || '');
        return dniA.localeCompare(dniB);
      });
    }

    res.json(enriquecidos);
  } catch (error: any) {
    console.error('❌ Error en listarRegistros:', error);
    res.status(500).json({ error: 'Error al obtener registros académicos.', detalle: error.message });
  }
}

/**
 * @función actualizarRegistro
 * @descripción Modifica un registro académico respetando bloqueo de trimestre cerrado, registrando historial de cambios y flujo legal de convivencia.
 */
export async function actualizarRegistro(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { id } = req.params;
    const idCheck = validarObjectId(id, 'ID de registro', true);
    if (!idCheck.ok) {
      res.status(400).json({ error: idCheck.error });
      return;
    }

    const {
      valor,
      fecha,
      observacion,
      tipo,
      trimestre,
      tipoEvaluacion,
      alumno_id,
      materia_id,
      adjunto_nombre,
      adjunto_tipo,
      adjunto_data,
      motivo,
      motivoRectificacion,
      gravedad,
      articuloAEC,
      descargoAlumno,
      estadoNotificacion,
      fechaNotificacionTutor,
      intervencionGabineteEstado,
      intervencionGabineteObservacion,
      fechaIntervencionGabinete,
      tipologiaAsistencia,
      peso_falta,
      horarioRegistro,
    } = req.body;

    const alumnoUpdCheck = validarObjectId(alumno_id, 'ID de alumno', false);
    if (!alumnoUpdCheck.ok) {
      res.status(400).json({ error: alumnoUpdCheck.error });
      return;
    }
    const materiaUpdCheck = validarObjectId(materia_id, 'ID de materia', false);
    if (!materiaUpdCheck.ok) {
      res.status(400).json({ error: materiaUpdCheck.error });
      return;
    }
    const tipoUpdCheck = validarEnum(tipo, ['nota', 'inasistencia', 'sancion'] as const, 'tipo de registro');
    if (!tipoUpdCheck.ok) {
      res.status(400).json({ error: tipoUpdCheck.error });
      return;
    }
    const fechaUpdCheck = validarFechaIsoOpcional(fecha, 'fecha del registro');
    if (!fechaUpdCheck.ok) {
      res.status(400).json({ error: fechaUpdCheck.error });
      return;
    }

    if (adjunto_data !== undefined || adjunto_tipo !== undefined || adjunto_nombre !== undefined) {
      const adjCheck = validarAdjuntoOpcional(adjunto_nombre, adjunto_tipo, adjunto_data);
      if (!adjCheck.ok) {
        res.status(400).json({ error: adjCheck.error });
        return;
      }
    }

    const previo = await RegistroAcademico.findById(idCheck.value);
    if (!previo || previo.estado === 'Inactivo') {
      res.status(404).json({ error: 'Registro académico no encontrado.' });
      return;
    }

    if (alumnoUpdCheck.value) {
      const aluOk = await User.findOne({ _id: alumnoUpdCheck.value, rol: 'Alumno' }).select('_id');
      if (!aluOk) {
        res.status(404).json({ error: 'El alumno seleccionado no existe.' });
        return;
      }
    }
    if (materiaUpdCheck.value) {
      const matOk = await Materia.findById(materiaUpdCheck.value).select('_id');
      if (!matOk) {
        res.status(404).json({ error: 'La materia seleccionada no existe.' });
        return;
      }
    }

    const alumnoIdAnterior = previo.alumno_id;
    const materiaIdAnterior = previo.materia_id;
    const tipoAnterior = previo.tipo;
    const valorPrevio = previo.valor;
    const semaforoPrevio = previo.semaforo;
    const gravedadPrevia = previo.gravedad;
    const gabPrevio = previo.intervencionGabineteEstado;
    const estadoConvPrevio = previo.estadoConvivenciaAplicado;
    const tipologiaPrevia = previo.tipologiaAsistencia;
    const pesoFaltaPrevio = previo.peso_falta;
    const esAutoridad = req.usuario?.rol === 'Director' || req.usuario?.rol === 'Admin';
    const tipoFinal = tipoUpdCheck.value || previo.tipo;

    let trimEfectivo = Number(previo.trimestre ?? 1);
    if (trimestre !== undefined && trimestre !== null && String(trimestre).trim() !== '') {
      const parsedTrim = Number(trimestre);
      if (![1, 2, 3].includes(parsedTrim)) {
        res.status(400).json({ error: 'El trimestre debe ser 1, 2 o 3.' });
        return;
      }
      trimEfectivo = parsedTrim;
    }

    if (previo.tipo === 'nota' || tipoFinal === 'nota') {
      const estadoPeriodo = await obtenerEstadoTrimestreActual(trimEfectivo);
      const estaCerrado = previo.estadoTrimestre === 'cerrado' || estadoPeriodo === 'cerrado';

      if (estaCerrado && !esAutoridad) {
        res.status(403).json({
          error: `El ${trimEfectivo}° Trimestre está cerrado. Un docente no puede editar calificaciones cerradas; solo Dirección puede rectificarlas.`,
        });
        return;
      }

      if (valor !== undefined) {
        const validacion = validarYNormalizarNota(valor);
        if (!validacion.ok) {
          res.status(400).json({ error: validacion.error });
          return;
        }
        const nuevaNota = validacion.valorNormalizado!;
        const cambioNota = nuevaNota !== previo.valor;
        const motCheck = validarTexto(motivoRectificacion || motivo, 'motivo de rectificación', {
          maxLen: 500,
        });
        if (!motCheck.ok) {
          res.status(400).json({ error: motCheck.error });
          return;
        }
        const motivoStr = motCheck.value || '';

        if (estaCerrado && cambioNota && !motivoStr) {
          res.status(400).json({
            error: 'Para rectificar una calificación en un trimestre cerrado debe especificar el motivo de rectificación.',
          });
          return;
        }

        if (cambioNota) {
          previo.historialCambios = previo.historialCambios || [];
          previo.historialCambios.push({
            notaAnterior: previo.valor,
            notaNueva: nuevaNota,
            motivo: motivoStr || (estaCerrado ? 'Rectificación autorizada por Dirección' : 'Actualización de calificación'),
            usuarioAutorizo: req.usuario?._id || null,
            usuarioNombre: req.usuario ? `${req.usuario.apellido}, ${req.usuario.nombre}` : 'Dirección',
            fecha: new Date(),
          });
        }

        previo.valor = nuevaNota;
        const calc = calcularSemaforoYCondicion(nuevaNota);
        previo.semaforo = calc.semaforo;
        previo.condicion = calc.condicion;
      }

      previo.trimestre = trimEfectivo;
      if (tipoEvaluacion !== undefined) {
        const evalCheck = validarTexto(tipoEvaluacion, 'tipo de evaluación', {
          maxLen: 80,
          defaultValor: 'Evaluación',
        });
        if (!evalCheck.ok) {
          res.status(400).json({ error: evalCheck.error });
          return;
        }
        previo.tipoEvaluacion = evalCheck.value || 'Evaluación';
      }
      previo.estadoTrimestre = estaCerrado ? 'cerrado' : 'abierto';
    } else {
      if (valor !== undefined || tipologiaAsistencia !== undefined) {
        const vStr = String(valor ?? tipologiaAsistencia ?? '').trim();
        if (!vStr) {
          res.status(400).json({ error: 'El concepto o valor no puede quedar vacío.' });
          return;
        }
        previo.valor = vStr;
      }

      if (tipoFinal === 'inasistencia') {
        const tipCheck = validarEnum(
          tipologiaAsistencia,
          TIPOLOGIAS_ASISTENCIA_RN02,
          'tipología de asistencia'
        );
        if (!tipCheck.ok) {
          res.status(400).json({ error: tipCheck.error });
          return;
        }

        let pesoValidado: number | undefined = previo.peso_falta;
        if (peso_falta !== undefined && peso_falta !== null && String(peso_falta).trim() !== '') {
          const pesoCheck = validarDecimalEnRango(peso_falta, 0, 1, 'peso de falta');
          if (!pesoCheck.ok || !PESOS_INASISTENCIA_VALIDOS.includes(pesoCheck.value as any)) {
            res.status(400).json({
              error: 'El peso de inasistencia debe corresponder a 0, 0,25, 0,50 o 1,00.',
            });
            return;
          }
          pesoValidado = pesoCheck.value;
        }

        const horaCheck = validarHoraHHMM(horarioRegistro, 'horario de registro');
        if (!horaCheck.ok) {
          res.status(400).json({ error: horaCheck.error });
          return;
        }

        const resRn02 = resolverPesoYTipologiaAsistencia({
          tipologiaAsistencia: tipCheck.value ?? previo.tipologiaAsistencia,
          valor: valor ?? tipCheck.value ?? previo.valor,
          peso_falta: pesoValidado,
          horarioRegistro: horaCheck.value || previo.horarioRegistro,
          observacion: observacion ?? previo.observacion,
        });
        previo.tipologiaAsistencia = resRn02.tipologia;
        previo.peso_falta = resRn02.peso;
        previo.valor = resRn02.tipologia;
        if (horarioRegistro !== undefined) {
          previo.horarioRegistro = horaCheck.value || '';
        }
      }
    }

    if (alumnoUpdCheck.value) previo.alumno_id = alumnoUpdCheck.value as any;
    if (materiaUpdCheck.value) previo.materia_id = materiaUpdCheck.value as any;
    if (fechaUpdCheck.value) previo.fecha = fechaUpdCheck.value;
    if (observacion !== undefined) {
      const obsCheck = validarTexto(observacion, 'observación', { maxLen: 1000 });
      if (!obsCheck.ok) {
        res.status(400).json({ error: obsCheck.error });
        return;
      }
      previo.observacion = obsCheck.value || '';
    }
    if (tipoUpdCheck.value) previo.tipo = tipoUpdCheck.value;

    if (adjunto_nombre !== undefined) previo.adjunto_nombre = String(adjunto_nombre || '').slice(0, 180);
    if (adjunto_tipo !== undefined) previo.adjunto_tipo = String(adjunto_tipo || '');
    if (adjunto_data !== undefined) previo.adjunto_data = String(adjunto_data || '');

    if (tipoFinal === 'sancion') {
      const gravCheck = validarEnum(gravedad, GRAVEDADES_SANCION_VALIDAS, 'nivel de gravedad');
      if (!gravCheck.ok) {
        res.status(400).json({ error: gravCheck.error });
        return;
      }
      const estNotifCheck = validarEnum(
        estadoNotificacion,
        ESTADOS_NOTIFICACION_SANCION,
        'estado de notificación de sanción'
      );
      if (!estNotifCheck.ok) {
        res.status(400).json({ error: estNotifCheck.error });
        return;
      }
      const gabEstCheck = validarEnum(
        intervencionGabineteEstado,
        ESTADOS_INTERVENCION_GABINETE,
        'estado de intervención del Gabinete Psicopedagógico'
      );
      if (!gabEstCheck.ok) {
        res.status(400).json({ error: gabEstCheck.error });
        return;
      }
      const fechaNotifCheck = validarFechaIsoOpcional(fechaNotificacionTutor, 'fecha de notificación al tutor');
      if (!fechaNotifCheck.ok) {
        res.status(400).json({ error: fechaNotifCheck.error });
        return;
      }
      const fechaGabCheck = validarFechaIsoOpcional(fechaIntervencionGabinete, 'fecha de intervención de gabinete');
      if (!fechaGabCheck.ok) {
        res.status(400).json({ error: fechaGabCheck.error });
        return;
      }
      const artCheck = validarTexto(articuloAEC, 'artículo AEC', { maxLen: 120 });
      if (!artCheck.ok) {
        res.status(400).json({ error: artCheck.error });
        return;
      }
      const descCheck = validarTexto(descargoAlumno, 'descargo del alumno', { maxLen: 1000 });
      if (!descCheck.ok) {
        res.status(400).json({ error: descCheck.error });
        return;
      }
      const gabObsCheck = validarTexto(intervencionGabineteObservacion, 'observación de gabinete', {
        maxLen: 1000,
      });
      if (!gabObsCheck.ok) {
        res.status(400).json({ error: gabObsCheck.error });
        return;
      }

      const cfg = resolverGravedadSancionRN03(
        gravCheck.value !== undefined ? gravCheck.value : previo.gravedad,
        valor !== undefined ? valor : previo.valor
      );
      previo.gravedad = cfg.gravedad;
      previo.pesoSancion = cfg.pesoNumerico;
      previo.requiereGabinetePsicopedagogico = cfg.requiereGabinetePsicopedagogico;
      previo.requiereFirmaTutor = cfg.requiereFirmaTutor;
      previo.estadoConvivenciaAplicado = cfg.cambiaEstadoACondicional ? 'Condicional' : 'Regular';

      if (gravedad !== undefined && (valor === undefined || String(valor).trim() === '')) {
        previo.valor = cfg.gravedad;
      } else if (valor !== undefined) {
        previo.valor = cfg.gravedad;
      }

      if (articuloAEC !== undefined) {
        previo.articuloAEC = artCheck.value || '';
      }
      if (descargoAlumno !== undefined) {
        previo.descargoAlumno = descCheck.value || '';
      }
      if (estNotifCheck.value) {
        if (estNotifCheck.value !== 'Registrada' && !esAutoridad) {
          res.status(403).json({ error: 'Solo Dirección puede validar sanciones o registrar la notificación oficial al tutor.' });
          return;
        }
        previo.estadoNotificacion = estNotifCheck.value;
        if (estNotifCheck.value !== 'Registrada' && !previo.validadoPor) {
          previo.validadoPor = req.usuario?._id || null;
          previo.fechaValidacion = new Date();
        }
        if (estNotifCheck.value === 'Notificada al Tutor' || estNotifCheck.value === 'Firmada / Acuse de Recibo') {
          previo.fechaNotificacionTutor = fechaNotifCheck.value || previo.fechaNotificacionTutor || new Date();
        }
      } else if (fechaNotifCheck.value) {
        previo.fechaNotificacionTutor = fechaNotifCheck.value;
      }

      if (cfg.requiereGabinetePsicopedagogico) {
        if (gabEstCheck.value && gabEstCheck.value !== 'No requerida') {
          if (gabEstCheck.value !== 'Pendiente de intervención' && !esAutoridad) {
            res.status(403).json({
              error: 'Solo Dirección puede actualizar el seguimiento del Gabinete Psicopedagógico.',
            });
            return;
          }
          previo.intervencionGabineteEstado = gabEstCheck.value;
        } else if (!previo.intervencionGabineteEstado || previo.intervencionGabineteEstado === 'No requerida') {
          previo.intervencionGabineteEstado = 'Pendiente de intervención';
        }
        if (intervencionGabineteObservacion !== undefined && esAutoridad) {
          previo.intervencionGabineteObservacion = gabObsCheck.value || '';
        }
        if (previo.intervencionGabineteEstado === 'Intervención completada') {
          previo.fechaIntervencionGabinete =
            fechaGabCheck.value || previo.fechaIntervencionGabinete || new Date();
        }
      } else {
        previo.intervencionGabineteEstado = 'No requerida';
        previo.fechaIntervencionGabinete = null;
      }
    }

    previo.actualizadoPor = req.usuario?._id || null;
    await previo.save();

    if (previo.tipo === 'sancion') {
      await sincronizarContadorSancionesAlumno(previo.alumno_id);
      if (alumno_id && String(alumno_id) !== String(previo.alumno_id)) {
        await sincronizarContadorSancionesAlumno(alumno_id);
      }
    } else if (previo.tipo === 'nota' || tipoAnterior === 'nota') {
      await evaluarYNotificarPromedioMateria(previo.alumno_id, previo.materia_id, { origenMutacion: true });
      if (
        String(alumnoIdAnterior) !== String(previo.alumno_id) ||
        String(materiaIdAnterior) !== String(previo.materia_id)
      ) {
        await evaluarYNotificarPromedioMateria(alumnoIdAnterior, materiaIdAnterior, { origenMutacion: true });
      }
    } else if (previo.tipo === 'inasistencia' || tipoAnterior === 'inasistencia') {
      await evaluarYNotificarInasistenciasAlumno(previo.alumno_id, { origenMutacion: true });
      if (String(alumnoIdAnterior) !== String(previo.alumno_id)) {
        await evaluarYNotificarInasistenciasAlumno(alumnoIdAnterior, { origenMutacion: true });
      }
    }

    const poblado: any = await poblarRegistroPorId(previo._id);
    if (previo.tipo === 'sancion') {
      await notificarSancionAPadre(poblado || previo, { origenMutacion: true });
    }

    const aluObj = poblado?.alumno_id || {};
    const matNombre = poblado?.materia_id?.nombre_materia || 'General';
    if (previo.tipo === 'nota') {
      const esRecup = /recuperatorio|coloquio/i.test(String(previo.tipoEvaluacion || ''));
      await registrarAuditoria({
        categoria: 'calificacion',
        accion: esRecup
          ? `Modificación de instancia recuperatoria / coloquio (${matNombre})`
          : `Modificación de calificación trimestral (${matNombre})`,
        entidad: 'RegistroAcademico',
        entidadId: previo._id,
        actor: req.usuario,
        objetivo: {
          apellido: aluObj.apellido,
          nombre: aluObj.nombre,
          dni: aluObj.dni,
          rol: 'Alumno',
        },
        detalle: `Nota: ${valorPrevio} → ${previo.valor} · Semáforo: ${semaforoPrevio || '-'} → ${previo.semaforo || '-'} (${previo.condicion || ''}) · ${previo.trimestre || 1}° Trimestre`,
        metadata: {
          tipo: 'nota',
          notaAnterior: valorPrevio,
          notaNueva: previo.valor,
          semaforo: previo.semaforo,
          condicion: previo.condicion,
          trimestre: previo.trimestre,
        },
      });
    } else if (previo.tipo === 'inasistencia') {
      await registrarAuditoria({
        categoria: 'asistencia',
        accion: `Modificación de inasistencia/tardanza o justificación (${matNombre})`,
        entidad: 'RegistroAcademico',
        entidadId: previo._id,
        actor: req.usuario,
        objetivo: {
          apellido: aluObj.apellido,
          nombre: aluObj.nombre,
          dni: aluObj.dni,
          rol: 'Alumno',
        },
        detalle: `Tipología: ${tipologiaPrevia || valorPrevio} (peso ${pesoFaltaPrevio ?? '-'}) → ${previo.tipologiaAsistencia || previo.valor} (peso ${previo.peso_falta ?? '-'})`,
        metadata: {
          tipo: 'inasistencia',
          tipologiaAnterior: tipologiaPrevia,
          tipologiaNueva: previo.tipologiaAsistencia,
          pesoAnterior: pesoFaltaPrevio,
          pesoNuevo: previo.peso_falta,
        },
      });
    } else if (previo.tipo === 'sancion') {
      const cfg = resolverGravedadSancionRN03(previo.gravedad, previo.valor);
      await registrarAuditoria({
        categoria: 'sancion',
        accion: `Modificación de sanción / convivencia Nivel ${cfg.nivel} (${cfg.gravedad})`,
        entidad: 'RegistroAcademico',
        entidadId: previo._id,
        actor: req.usuario,
        objetivo: {
          apellido: aluObj.apellido,
          nombre: aluObj.nombre,
          dni: aluObj.dni,
          rol: 'Alumno',
        },
        detalle: `Gravedad: ${gravedadPrevia || '-'} → ${previo.gravedad} · Convivencia: ${estadoConvPrevio || '-'} → ${previo.estadoConvivenciaAplicado || 'Regular'} · Gabinete: ${gabPrevio || '-'} → ${previo.intervencionGabineteEstado || 'No requerida'}`,
        metadata: {
          tipo: 'sancion',
          nivel: cfg.nivel,
          gravedadAnterior: gravedadPrevia,
          gravedadNueva: previo.gravedad,
          estadoConvivencia: previo.estadoConvivenciaAplicado,
          intervencionGabineteEstado: previo.intervencionGabineteEstado,
        },
      });
    }

    res.json(enriquecerCamposDerivados(poblado));
  } catch (error: any) {
    console.error('❌ Error en actualizarRegistro:', error);
    res.status(500).json({ error: 'Error al actualizar el registro académico.', detalle: error.message });
  }
}

/**
 * @función rectificarCalificacion
 * @descripción Endpoint dedicado para que Dirección rectifique una nota (abierta o cerrada) dejando registro de auditoría obligatorio.
 */
export async function rectificarCalificacion(req: AuthRequest, res: Response): Promise<void> {
  try {
    if (!req.usuario || (req.usuario.rol !== 'Director' && req.usuario.rol !== 'Admin')) {
      res.status(403).json({ error: 'Solo Dirección o Administración puede ejecutar rectificaciones de notas.' });
      return;
    }

    const { id } = req.params;
    const idCheck = validarObjectId(id, 'ID de calificación', true);
    if (!idCheck.ok) {
      res.status(400).json({ error: idCheck.error });
      return;
    }
    const { notaNueva, valor, motivo } = req.body;
    const motCheck = validarTexto(motivo, 'motivo de rectificación', { obligatorio: true, minLen: 3, maxLen: 500 });
    if (!motCheck.ok) {
      res.status(400).json({ error: motCheck.error });
      return;
    }
    const motivoStr = motCheck.value!;

    const registro = await RegistroAcademico.findById(idCheck.value);
    if (!registro || registro.estado === 'Inactivo' || registro.tipo !== 'nota') {
      res.status(404).json({ error: 'Calificación no encontrada.' });
      return;
    }

    const validacion = validarYNormalizarNota(notaNueva ?? valor);
    if (!validacion.ok) {
      res.status(400).json({ error: validacion.error });
      return;
    }

    const nuevaNota = validacion.valorNormalizado!;
    const notaAnterior = registro.valor;

    registro.historialCambios = registro.historialCambios || [];
    registro.historialCambios.push({
      notaAnterior,
      notaNueva: nuevaNota,
      motivo: motivoStr,
      usuarioAutorizo: req.usuario._id,
      usuarioNombre: `${req.usuario.apellido || ''}, ${req.usuario.nombre || ''}`.trim(),
      fecha: new Date(),
    });

    registro.valor = nuevaNota;
    const calc = calcularSemaforoYCondicion(nuevaNota);
    registro.semaforo = calc.semaforo;
    registro.condicion = calc.condicion;
    registro.actualizadoPor = req.usuario._id;
    await registro.save();

    await evaluarYNotificarPromedioMateria(registro.alumno_id, registro.materia_id, {
      origenMutacion: true,
    });

    const poblado: any = await poblarRegistroPorId(registro._id);
    const aluObj = poblado?.alumno_id || {};
    const matNombre = poblado?.materia_id?.nombre_materia || 'General';

    await registrarAuditoria({
      categoria: 'calificacion',
      accion: `Rectificación de calificación trimestral (${matNombre})`,
      entidad: 'RegistroAcademico',
      entidadId: registro._id,
      actor: req.usuario,
      objetivo: {
        apellido: aluObj.apellido,
        nombre: aluObj.nombre,
        dni: aluObj.dni,
        rol: 'Alumno',
      },
      detalle: `Nota rectificada: ${notaAnterior} → ${nuevaNota} · Semáforo recalculado: ${calc.semaforo} (${calc.condicion}) · Motivo: ${motivoStr}`,
      metadata: {
        notaAnterior,
        notaNueva: nuevaNota,
        semaforo: calc.semaforo,
        condicion: calc.condicion,
        motivo: motivoStr,
      },
    });

    res.json(enriquecerCamposDerivados(poblado));
  } catch (error: any) {
    console.error('❌ Error en rectificarCalificacion:', error);
    res.status(500).json({ error: 'Error al rectificar la calificación.', detalle: error.message });
  }
}

/**
 * @función validarSancionConvivencia
 * @descripción Endpoint para que Dirección actualice el flujo legal de una sanción (validación, descargo, notificación al tutor, acuse de recibo).
 */
export async function validarSancionConvivencia(req: AuthRequest, res: Response): Promise<void> {
  try {
    if (!req.usuario || (req.usuario.rol !== 'Director' && req.usuario.rol !== 'Admin')) {
      res.status(403).json({ error: 'Solo Dirección puede validar sanciones o avanzar su estado de notificación.' });
      return;
    }

    const { id } = req.params;
    const idCheck = validarObjectId(id, 'ID de sanción', true);
    if (!idCheck.ok) {
      res.status(400).json({ error: idCheck.error });
      return;
    }
    const {
      estadoNotificacion,
      descargoAlumno,
      articuloAEC,
      gravedad,
      intervencionGabineteEstado,
      intervencionGabineteObservacion,
    } = req.body;

    const gravCheck = validarEnum(gravedad, GRAVEDADES_SANCION_VALIDAS, 'nivel de gravedad');
    if (!gravCheck.ok) {
      res.status(400).json({ error: gravCheck.error });
      return;
    }
    const estNotifCheck = validarEnum(
      estadoNotificacion,
      ESTADOS_NOTIFICACION_SANCION,
      'estado de notificación de sanción'
    );
    if (!estNotifCheck.ok) {
      res.status(400).json({ error: estNotifCheck.error });
      return;
    }
    const gabEstCheck = validarEnum(
      intervencionGabineteEstado,
      ESTADOS_INTERVENCION_GABINETE,
      'estado de intervención del Gabinete Psicopedagógico'
    );
    if (!gabEstCheck.ok) {
      res.status(400).json({ error: gabEstCheck.error });
      return;
    }
    const artCheck = validarTexto(articuloAEC, 'artículo AEC', { maxLen: 120 });
    if (!artCheck.ok) {
      res.status(400).json({ error: artCheck.error });
      return;
    }
    const descCheck = validarTexto(descargoAlumno, 'descargo del alumno', { maxLen: 1000 });
    if (!descCheck.ok) {
      res.status(400).json({ error: descCheck.error });
      return;
    }
    const gabObsCheck = validarTexto(intervencionGabineteObservacion, 'observación de gabinete', {
      maxLen: 1000,
    });
    if (!gabObsCheck.ok) {
      res.status(400).json({ error: gabObsCheck.error });
      return;
    }

    const registro = await RegistroAcademico.findById(idCheck.value);
    if (!registro || registro.estado === 'Inactivo' || registro.tipo !== 'sancion') {
      res.status(404).json({ error: 'Sanción disciplinaria no encontrada.' });
      return;
    }

    const cfg = resolverGravedadSancionRN03(
      gravCheck.value !== undefined ? gravCheck.value : registro.gravedad,
      registro.valor
    );
    registro.gravedad = cfg.gravedad;
    registro.pesoSancion = cfg.pesoNumerico;
    registro.requiereGabinetePsicopedagogico = cfg.requiereGabinetePsicopedagogico;
    registro.requiereFirmaTutor = cfg.requiereFirmaTutor;
    registro.estadoConvivenciaAplicado = cfg.cambiaEstadoACondicional ? 'Condicional' : 'Regular';
    if (gravCheck.value !== undefined) {
      registro.valor = cfg.gravedad;
    }

    if (articuloAEC !== undefined) registro.articuloAEC = artCheck.value || '';
    if (descargoAlumno !== undefined) registro.descargoAlumno = descCheck.value || '';

    if (estNotifCheck.value) {
      registro.estadoNotificacion = estNotifCheck.value;
      if (estNotifCheck.value !== 'Registrada' && !registro.validadoPor) {
        registro.validadoPor = req.usuario._id;
        registro.fechaValidacion = new Date();
      }
      if (estNotifCheck.value === 'Notificada al Tutor' || estNotifCheck.value === 'Firmada / Acuse de Recibo') {
        if (!registro.fechaNotificacionTutor) {
          registro.fechaNotificacionTutor = new Date();
        }
      }
    }

    if (cfg.requiereGabinetePsicopedagogico) {
      if (gabEstCheck.value && gabEstCheck.value !== 'No requerida') {
        registro.intervencionGabineteEstado = gabEstCheck.value;
      } else if (!registro.intervencionGabineteEstado || registro.intervencionGabineteEstado === 'No requerida') {
        registro.intervencionGabineteEstado = 'Pendiente de intervención';
      }
      if (intervencionGabineteObservacion !== undefined) {
        registro.intervencionGabineteObservacion = gabObsCheck.value || '';
      }
      if (registro.intervencionGabineteEstado === 'Intervención completada' && !registro.fechaIntervencionGabinete) {
        registro.fechaIntervencionGabinete = new Date();
      }
    } else {
      registro.intervencionGabineteEstado = 'No requerida';
      registro.fechaIntervencionGabinete = null;
    }

    registro.actualizadoPor = req.usuario._id;
    await registro.save();
    await sincronizarContadorSancionesAlumno(registro.alumno_id);

    const poblado: any = await poblarRegistroPorId(registro._id);
    await notificarSancionAPadre(poblado || registro, { origenMutacion: true });

    const aluObj = poblado?.alumno_id || {};
    await registrarAuditoria({
      categoria: 'sancion',
      accion: `Validación / Seguimiento de sanción Nivel ${cfg.nivel} (${cfg.gravedad})`,
      entidad: 'RegistroAcademico',
      entidadId: registro._id,
      actor: req.usuario,
      objetivo: {
        apellido: aluObj.apellido,
        nombre: aluObj.nombre,
        dni: aluObj.dni,
        rol: 'Alumno',
      },
      detalle: `Estado notificación: ${registro.estadoNotificacion || 'Registrada'} · Convivencia: ${registro.estadoConvivenciaAplicado || 'Regular'} · Gabinete Psicopedagógico: ${registro.intervencionGabineteEstado || 'No requerida'}`,
      metadata: {
        nivel: cfg.nivel,
        gravedad: cfg.gravedad,
        estadoNotificacion: registro.estadoNotificacion,
        estadoConvivenciaAplicado: registro.estadoConvivenciaAplicado,
        intervencionGabineteEstado: registro.intervencionGabineteEstado,
      },
    });

    res.json(enriquecerCamposDerivados(poblado));
  } catch (error: any) {
    console.error('❌ Error en validarSancionConvivencia:', error);
    res.status(500).json({ error: 'Error al validar el expediente disciplinario.', detalle: error.message });
  }
}

/**
 * @función eliminarRegistro
 * @descripción Realiza la baja lógica de un registro académico (respetando inmutabilidad si el trimestre está cerrado para docentes).
 */
export async function eliminarRegistro(req: AuthRequest, res: Response): Promise<void> {
  try {
    if (req.usuario?.rol !== 'Director') {
      res.status(403).json({
        error:
          'Solo el rol Director puede ejecutar bajas lógicas en el sistema. El rol No Docente debe generar una solicitud de baja.',
      });
      return;
    }

    const { id } = req.params;
    const idCheck = validarObjectId(id, 'ID de registro', true);
    if (!idCheck.ok) {
      res.status(400).json({ error: idCheck.error });
      return;
    }

    const registro: any = await RegistroAcademico.findById(idCheck.value)
      .populate('alumno_id', 'nombre apellido dni')
      .populate('materia_id', 'nombre_materia');

    if (!registro || registro.estado === 'Inactivo') {
      res.status(404).json({ error: 'Registro académico no encontrado.' });
      return;
    }

    registro.estado = 'Inactivo';
    registro.activo = false;
    registro.fecha_baja = new Date();
    registro.actualizadoPor = req.usuario?._id || null;
    await registro.save();

    if (registro.tipo === 'sancion') {
      await sincronizarContadorSancionesAlumno(registro.alumno_id?._id || registro.alumno_id);
      await NotificacionAcademica.deleteMany({
        tipo: 'sancion_alerta',
        sancion_id: registro._id,
        leida: false,
      });
    } else if (registro.tipo === 'nota') {
      await evaluarYNotificarPromedioMateria(
        registro.alumno_id?._id || registro.alumno_id,
        registro.materia_id?._id || registro.materia_id,
        { origenMutacion: true }
      );
    } else if (registro.tipo === 'inasistencia') {
      await evaluarYNotificarInasistenciasAlumno(
        registro.alumno_id?._id || registro.alumno_id,
        { origenMutacion: true }
      );
    }

    const aluObj = registro.alumno_id || {};
    const matNombre = registro.materia_id?.nombre_materia || 'General';
    const tipoEtiqueta =
      registro.tipo === 'nota'
        ? 'Calificación'
        : registro.tipo === 'inasistencia'
          ? 'Inasistencia'
          : 'Sanción';

    await registrarAuditoria({
      categoria: 'usuario_vinculo',
      accion: `Baja lógica de registro académico (${tipoEtiqueta}) por Director`,
      entidad: 'RegistroAcademico',
      entidadId: registro._id,
      actor: req.usuario,
      objetivo: {
        apellido: aluObj.apellido,
        nombre: aluObj.nombre,
        dni: aluObj.dni,
        rol: 'Alumno',
      },
      detalle: `${tipoEtiqueta}: ${registro.valor} · Materia: ${matNombre} · Baja lógica aplicada (estado: Inactivo / activo: false)`,
      metadata: {
        tipo: registro.tipo,
        valor: registro.valor,
        materia: matNombre,
        activo: false,
        estado: 'Inactivo',
      },
    });

    res.json({ mensaje: 'Registro académico dado de baja lógicamente.', estado: 'Inactivo' });
  } catch (error: any) {
    console.error('❌ Error en eliminarRegistro:', error);
    res.status(500).json({ error: 'Error al dar de baja el registro académico.', detalle: error.message });
  }
}
