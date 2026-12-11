/**
 * @archivo src/controllers/noDocenteController.ts
 * @descripción Controlador REST para el rol No Docente (Preceptoría y Administración) del Instituto José Peña.
 * @reglaDeNegocio Gestiona el control de asistencias diarias, consulta unificada de personas y ficha integral del docente.
 */

import bcrypt from 'bcryptjs';
import { Response } from 'express';
import { AuthRequest } from '../middleware/authMiddleware.js';
import { Asistencia } from '../models/Asistencia.js';
import { User } from '../models/User.js';
import { Materia } from '../models/Materia.js';
import { Curso } from '../models/Curso.js';
import { Seccion } from '../models/Seccion.js';
import { RegistroDocente } from '../models/RegistroDocente.js';
import { RegistroAcademico } from '../models/RegistroAcademico.js';
import { AsistenciaDocente } from '../models/AsistenciaDocente.js';
import { Parentesco } from '../models/Parentesco.js';
import {
  evaluarEstadoInasistenciasRN02,
  evaluarEstadoSancionesRN02,
  resolverPesoYTipologiaAsistencia,
  validarCantidadSancionesNumerica,
} from '../utils/inasistenciasRn02.js';
import {
  calcularMapaInasistenciasRN02PorAlumno,
  obtenerAlertasInasistenciasPreceptoria,
} from '../services/alertasTempranasService.js';
import {
  EstadoConvivenciaAlumno,
  evaluarResumenConvivenciaRN03,
} from '../utils/sancionesRn03.js';
import { registrarAuditoria } from '../services/auditoriaService.js';
import {
  evaluarYNotificarInasistenciasAlumno,
  sincronizarNotificacionesParaAlumnos,
} from '../services/notificacionPromedioService.js';
import {
  CATEGORIAS_DOCENTE_VALIDAS,
  ESTADOS_ACTIVO_INACTIVO,
  ESTADOS_CONVIVENCIA_VALIDOS,
  PESOS_INASISTENCIA_VALIDOS,
  TIPOLOGIAS_ASISTENCIA_RN02,
  TIPOS_VINCULO_VALIDOS,
  TURNOS_INSTITUCIONALES,
  esValorEscalarSeguro,
  validarAdjuntoOpcional,
  validarDecimalEnRango,
  validarDni,
  validarEmailOpcional,
  validarEnum,
  validarFechaIsoOpcional,
  validarFechaStringYYYYMMDD,
  validarHoraHHMM,
  validarObjectId,
  validarTexto,
} from '../utils/validadoresBackend.js';

export async function registrarAsistenciaDiaria(req: AuthRequest, res: Response): Promise<void> {
  try {
    const {
      persona_id,
      tipo_persona,
      fecha,
      estado,
      tipologia,
      peso_falta,
      horario_llegada,
      comentario,
      materia_id,
      seccion_id,
      adjunto_nombre,
      adjunto_tipo,
      adjunto_data,
    } = req.body;

    const personaIdCheck = validarObjectId(persona_id, 'ID de persona', true);
    if (!personaIdCheck.ok) {
      res.status(400).json({ error: personaIdCheck.error });
      return;
    }

    const tipoPersonaCheck = validarEnum(
      tipo_persona,
      ['Alumno', 'Docente', 'No Docente'] as const,
      'tipo de persona',
      { obligatorio: true }
    );
    if (!tipoPersonaCheck.ok) {
      res.status(400).json({ error: tipoPersonaCheck.error });
      return;
    }

    const estadoCheck = validarEnum(estado, ['Presente', 'Ausente', 'Tardanza'] as const, 'estado de asistencia');
    if (!estadoCheck.ok) {
      res.status(400).json({ error: estadoCheck.error });
      return;
    }

    const tipCheck = validarEnum(tipologia, TIPOLOGIAS_ASISTENCIA_RN02, 'tipología de asistencia');
    if (!tipCheck.ok) {
      res.status(400).json({ error: tipCheck.error });
      return;
    }

    if (!estadoCheck.value && !tipCheck.value) {
      res.status(400).json({ error: 'Debe seleccionar el estado o la tipología de asistencia.' });
      return;
    }

    let pesoValidado: number | undefined;
    if (peso_falta !== undefined && peso_falta !== null && String(peso_falta).trim() !== '') {
      const pesoCheck = validarDecimalEnRango(peso_falta, 0, 1, 'peso de falta');
      if (!pesoCheck.ok || !PESOS_INASISTENCIA_VALIDOS.includes(pesoCheck.value as any)) {
        res.status(400).json({ error: 'El peso de falta debe ser 0, 0,25, 0,50 o 1,00.' });
        return;
      }
      pesoValidado = pesoCheck.value;
    }

    const horaCheck = validarHoraHHMM(horario_llegada, 'horario de llegada');
    if (!horaCheck.ok) {
      res.status(400).json({ error: horaCheck.error });
      return;
    }

    const fechaCheck = validarFechaIsoOpcional(fecha, 'fecha de asistencia');
    if (!fechaCheck.ok) {
      res.status(400).json({ error: fechaCheck.error });
      return;
    }

    const comentarioCheck = validarTexto(comentario, 'comentario', { maxLen: 1000 });
    if (!comentarioCheck.ok) {
      res.status(400).json({ error: comentarioCheck.error });
      return;
    }

    const materiaIdCheck = validarObjectId(materia_id, 'ID de materia', false);
    if (!materiaIdCheck.ok) {
      res.status(400).json({ error: materiaIdCheck.error });
      return;
    }

    const seccionIdCheck = validarObjectId(seccion_id, 'ID de sección', false);
    if (!seccionIdCheck.ok) {
      res.status(400).json({ error: seccionIdCheck.error });
      return;
    }

    const adjCheck = validarAdjuntoOpcional(adjunto_nombre, adjunto_tipo, adjunto_data);
    if (!adjCheck.ok) {
      res.status(400).json({ error: adjCheck.error });
      return;
    }

    const personaDoc = await User.findOne({
      _id: personaIdCheck.value,
      rol: tipoPersonaCheck.value,
    }).select('_id');
    if (!personaDoc) {
      res.status(404).json({ error: `No se encontró el usuario (${tipoPersonaCheck.value}) seleccionado.` });
      return;
    }

    if (materiaIdCheck.value) {
      const matOk = await Materia.findById(materiaIdCheck.value).select('_id');
      if (!matOk) {
        res.status(404).json({ error: 'La materia seleccionada no existe.' });
        return;
      }
    }
    if (seccionIdCheck.value) {
      const secOk = await Seccion.findById(seccionIdCheck.value).select('_id');
      if (!secOk) {
        res.status(404).json({ error: 'La sección seleccionada no existe.' });
        return;
      }
    }

    const resRn02 = resolverPesoYTipologiaAsistencia({
      tipologia: tipCheck.value,
      estado: estadoCheck.value,
      peso_falta: pesoValidado,
      horario_llegada: horaCheck.value,
      comentario: comentarioCheck.value,
    });

    const asistencia = await Asistencia.create({
      persona_id: personaIdCheck.value,
      tipo_persona: tipoPersonaCheck.value,
      fecha: fechaCheck.value || new Date(),
      estado: resRn02.estadoBase,
      tipologia: resRn02.tipologia,
      peso_falta: resRn02.peso,
      horario_llegada: horaCheck.value || '',
      comentario: comentarioCheck.value || '',
      materia_id: materiaIdCheck.value || undefined,
      seccion_id: seccionIdCheck.value || undefined,
      adjunto_nombre: adjCheck.value!.adjunto_nombre,
      adjunto_tipo: adjCheck.value!.adjunto_tipo,
      adjunto_data: adjCheck.value!.adjunto_data,
    });

    const poblada: any = await Asistencia.findById(asistencia._id)
      .populate('persona_id', 'nombre apellido dni rol turno')
      .populate('materia_id', 'nombre_materia')
      .populate('seccion_id', 'nombre_seccion');

    let inasistenciasRN02 = null;
    if (tipoPersonaCheck.value === 'Alumno') {
      await evaluarYNotificarInasistenciasAlumno(personaIdCheck.value, { origenMutacion: true });
      const mapaRn02 = await calcularMapaInasistenciasRN02PorAlumno([String(personaIdCheck.value)]);
      inasistenciasRN02 = mapaRn02.get(String(personaIdCheck.value))?.evaluacion || evaluarEstadoInasistenciasRN02(0);
    }

    const persObj = poblada?.persona_id || {};
    await registrarAuditoria({
      categoria: 'asistencia',
      accion: `Registro de asistencia diaria (${resRn02.tipologia})`,
      entidad: 'Asistencia',
      entidadId: asistencia._id,
      actor: req.usuario,
      objetivo: {
        apellido: persObj.apellido,
        nombre: persObj.nombre,
        dni: persObj.dni,
        rol: persObj.rol || tipoPersonaCheck.value,
      },
      detalle: `Estado: ${resRn02.estadoBase} · Tipología: ${resRn02.tipologia} · Peso RN-02: ${resRn02.peso}${horaCheck.value ? ` · Horario: ${horaCheck.value}` : ''}${comentarioCheck.value ? ` · Obs: ${comentarioCheck.value}` : ''}`,
      metadata: {
        tipo_persona: tipoPersonaCheck.value,
        estado: resRn02.estadoBase,
        tipologia: resRn02.tipologia,
        peso_falta: resRn02.peso,
        horario_llegada: horaCheck.value || '',
      },
    });

    const out = typeof poblada?.toObject === 'function' ? poblada.toObject() : { ...poblada };
    res.status(201).json({ ...out, inasistenciasRN02 });
  } catch (error: any) {
    console.error('❌ Error al registrar asistencia:', error);
    res.status(500).json({ error: 'Error al registrar la asistencia.', detalle: error.message });
  }
}

/**
 * @función listarAsistencias
 * @descripción Obtiene el listado de asistencias filtrado por fecha, tipo de persona (Alumno/Docente) o persona específica.
 * @param {AuthRequest} req - Solicitud HTTP con query params (?fecha= &tipo_persona= &persona_id=).
 * @param {Response} res - Respuesta HTTP con el arreglo de asistencias pobladas.
 */
export async function listarAsistencias(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { fecha, fechaDesde, fechaHasta, tipo_persona, persona_id } = req.query as Record<
      string,
      string | undefined
    >;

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

    const fechaCheck = validarFechaIsoOpcional(fecha, 'fecha');
    if (!fechaCheck.ok) {
      res.status(400).json({ error: fechaCheck.error });
      return;
    }

    const personaQCheck = validarObjectId(persona_id, 'ID de persona', false);
    if (!personaQCheck.ok) {
      res.status(400).json({ error: personaQCheck.error });
      return;
    }

    const filtro: any = {};

    if (tipo_persona && tipo_persona !== 'todos') {
      const tipoPCheck = validarEnum(
        tipo_persona,
        ['Alumno', 'Docente', 'No Docente'] as const,
        'tipo de persona'
      );
      if (!tipoPCheck.ok) {
        res.status(400).json({ error: tipoPCheck.error });
        return;
      }
      filtro.tipo_persona = tipoPCheck.value;
    }

    if (personaQCheck.value) {
      filtro.persona_id = personaQCheck.value;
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
    } else if (fechaCheck.value) {
      const baseIso = fechaCheck.value.toISOString().split('T')[0];
      filtro.fecha = {
        $gte: new Date(`${baseIso}T00:00:00.000Z`),
        $lte: new Date(`${baseIso}T23:59:59.999Z`),
      };
    }

    const lista = await Asistencia.find(filtro)
      .populate('persona_id', 'nombre apellido dni rol turno')
      .populate('materia_id', 'nombre_materia')
      .populate('seccion_id', 'nombre_seccion')
      .sort({ fecha: -1, createdAt: -1 });

    const alumnosIds = Array.from(
      new Set(
        lista
          .filter((a: any) => a.tipo_persona === 'Alumno' && a.persona_id)
          .map((a: any) => String(a.persona_id?._id || a.persona_id))
      )
    );
    const mapaRn02 =
      alumnosIds.length > 0 ? await calcularMapaInasistenciasRN02PorAlumno(alumnosIds) : new Map();

    const enriquecida = lista.map((doc: any) => {
      const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
      const resRn02 = resolverPesoYTipologiaAsistencia({
        tipologia: obj.tipologia,
        estado: obj.estado,
        peso_falta: obj.peso_falta,
        horario_llegada: obj.horario_llegada,
        comentario: obj.comentario,
      });
      obj.tipologia = obj.tipologia || resRn02.tipologia;
      obj.peso_falta =
        obj.peso_falta !== undefined && obj.peso_falta !== null ? Number(obj.peso_falta) : resRn02.peso;
      if (obj.tipo_persona === 'Alumno' && obj.persona_id) {
        const pid = String(obj.persona_id?._id || obj.persona_id);
        obj.inasistenciasRN02 = mapaRn02.get(pid)?.evaluacion || evaluarEstadoInasistenciasRN02(0);
      }
      return obj;
    });

    res.json(enriquecida);
  } catch (error: any) {
    console.error('❌ Error al listar asistencias:', error);
    res.status(500).json({ error: 'Error al obtener listado de asistencias.', detalle: error.message });
  }
}

/**
 * @función actualizarAsistencia
 * @descripción Modifica el estado, tipología RN-02, horario o comentario de una asistencia previamente registrada.
 */
export async function actualizarAsistencia(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { id } = req.params;
    const idCheck = validarObjectId(id, 'ID de asistencia', true);
    if (!idCheck.ok) {
      res.status(400).json({ error: idCheck.error });
      return;
    }

    const {
      estado,
      tipologia,
      peso_falta,
      horario_llegada,
      comentario,
      fecha,
      adjunto_nombre,
      adjunto_tipo,
      adjunto_data,
    } = req.body;

    const estadoCheck = validarEnum(estado, ['Presente', 'Ausente', 'Tardanza'] as const, 'estado de asistencia');
    if (!estadoCheck.ok) {
      res.status(400).json({ error: estadoCheck.error });
      return;
    }
    const tipCheck = validarEnum(tipologia, TIPOLOGIAS_ASISTENCIA_RN02, 'tipología de asistencia');
    if (!tipCheck.ok) {
      res.status(400).json({ error: tipCheck.error });
      return;
    }

    let pesoValidado: number | undefined;
    if (peso_falta !== undefined && peso_falta !== null && String(peso_falta).trim() !== '') {
      const pesoCheck = validarDecimalEnRango(peso_falta, 0, 1, 'peso de falta');
      if (!pesoCheck.ok || !PESOS_INASISTENCIA_VALIDOS.includes(pesoCheck.value as any)) {
        res.status(400).json({ error: 'El peso de falta debe ser 0, 0,25, 0,50 o 1,00.' });
        return;
      }
      pesoValidado = pesoCheck.value;
    }

    const horaCheck = validarHoraHHMM(horario_llegada, 'horario de llegada');
    if (!horaCheck.ok) {
      res.status(400).json({ error: horaCheck.error });
      return;
    }
    const fechaCheck = validarFechaIsoOpcional(fecha, 'fecha de asistencia');
    if (!fechaCheck.ok) {
      res.status(400).json({ error: fechaCheck.error });
      return;
    }
    const comentarioCheck = validarTexto(comentario, 'comentario', { maxLen: 1000 });
    if (!comentarioCheck.ok) {
      res.status(400).json({ error: comentarioCheck.error });
      return;
    }
    if (adjunto_data !== undefined || adjunto_tipo !== undefined || adjunto_nombre !== undefined) {
      const adjCheck = validarAdjuntoOpcional(adjunto_nombre, adjunto_tipo, adjunto_data);
      if (!adjCheck.ok) {
        res.status(400).json({ error: adjCheck.error });
        return;
      }
    }

    const previa: any = await Asistencia.findById(idCheck.value);
    if (!previa) {
      res.status(404).json({ error: 'Registro de asistencia no encontrado.' });
      return;
    }

    const actualizacion: any = {};
    if (estado !== undefined || tipologia !== undefined || peso_falta !== undefined || horario_llegada !== undefined) {
      const resRn02 = resolverPesoYTipologiaAsistencia({
        tipologia: tipCheck.value ?? (estadoCheck.value ? undefined : previa.tipologia),
        estado: estadoCheck.value ?? previa.estado,
        peso_falta: pesoValidado ?? (tipCheck.value || estadoCheck.value ? undefined : previa.peso_falta),
        horario_llegada: horaCheck.value || previa.horario_llegada,
        comentario: comentarioCheck.value || previa.comentario,
      });
      actualizacion.estado = resRn02.estadoBase;
      actualizacion.tipologia = resRn02.tipologia;
      actualizacion.peso_falta = resRn02.peso;
    }
    if (horario_llegada !== undefined) {
      actualizacion.horario_llegada = horaCheck.value || '';
    }
    if (comentario !== undefined) actualizacion.comentario = comentarioCheck.value || '';
    if (fechaCheck.value) actualizacion.fecha = fechaCheck.value;
    if (adjunto_nombre !== undefined) actualizacion.adjunto_nombre = String(adjunto_nombre || '').slice(0, 180);
    if (adjunto_tipo !== undefined) actualizacion.adjunto_tipo = String(adjunto_tipo || '');
    if (adjunto_data !== undefined) actualizacion.adjunto_data = String(adjunto_data || '');

    const editada: any = await Asistencia.findByIdAndUpdate(idCheck.value, actualizacion, { new: true })
      .populate('persona_id', 'nombre apellido dni rol turno')
      .populate('materia_id', 'nombre_materia')
      .populate('seccion_id', 'nombre_seccion');

    let inasistenciasRN02 = null;
    if (editada?.tipo_persona === 'Alumno' && editada.persona_id) {
      const pid = String(editada.persona_id?._id || editada.persona_id);
      await evaluarYNotificarInasistenciasAlumno(pid, { origenMutacion: true });
      const mapaRn02 = await calcularMapaInasistenciasRN02PorAlumno([pid]);
      inasistenciasRN02 = mapaRn02.get(pid)?.evaluacion || evaluarEstadoInasistenciasRN02(0);
    }

    const persObj = editada?.persona_id || {};
    await registrarAuditoria({
      categoria: 'asistencia',
      accion: `Modificación de asistencia diaria (${editada?.tipologia || editada?.estado})`,
      entidad: 'Asistencia',
      entidadId: editada?._id,
      actor: req.usuario,
      objetivo: {
        apellido: persObj.apellido,
        nombre: persObj.nombre,
        dni: persObj.dni,
        rol: persObj.rol || editada?.tipo_persona,
      },
      detalle: `Tipología: ${previa.tipologia || previa.estado} (peso ${previa.peso_falta ?? '-'}) → ${editada?.tipologia || editada?.estado} (peso ${editada?.peso_falta ?? '-'})`,
      metadata: {
        tipologiaAnterior: previa.tipologia || previa.estado,
        tipologiaNueva: editada?.tipologia || editada?.estado,
        pesoAnterior: previa.peso_falta,
        pesoNuevo: editada?.peso_falta,
      },
    });

    const out = typeof editada?.toObject === 'function' ? editada.toObject() : { ...editada };
    res.json({ ...out, inasistenciasRN02 });
  } catch (error: any) {
    console.error('❌ Error al actualizar asistencia:', error);
    res.status(500).json({ error: 'Error al actualizar asistencia.', detalle: error.message });
  }
}

/**
 * @función listarAlertasInasistenciasPreceptoria
 * @descripción Devuelve las alertas preventivas (15–19,75) y críticas (>= 20) según RN-02 para Preceptoría (No Docente).
 */
export async function listarAlertasInasistenciasPreceptoria(
  _req: AuthRequest,
  res: Response
): Promise<void> {
  try {
    const data = await obtenerAlertasInasistenciasPreceptoria();
    res.json(data);
  } catch (error: any) {
    console.error('❌ Error al obtener alertas RN-02 para Preceptoría:', error);
    res.status(500).json({ error: 'Error al obtener alertas de inasistencias RN-02.', detalle: error.message });
  }
}

/**
 * @función eliminarAsistencia
 * @descripción Elimina un registro de asistencia por su ID.
 * @param {AuthRequest} req - Solicitud Express con id en req.params.
 * @param {Response} res - Respuesta confirmando eliminación.
 */
export async function eliminarAsistencia(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { id } = req.params;
    const idCheck = validarObjectId(id, 'ID de asistencia', true);
    if (!idCheck.ok) {
      res.status(400).json({ error: idCheck.error });
      return;
    }
    const eliminada: any = await Asistencia.findByIdAndDelete(idCheck.value).populate(
      'persona_id',
      'nombre apellido dni rol'
    );
    if (!eliminada) {
      res.status(404).json({ error: 'Registro de asistencia no encontrado.' });
      return;
    }
    if (eliminada?.tipo_persona === 'Alumno' && eliminada.persona_id) {
      await evaluarYNotificarInasistenciasAlumno(eliminada.persona_id._id || eliminada.persona_id, {
        origenMutacion: true,
      });
    }
    const persObj = eliminada.persona_id || {};
    await registrarAuditoria({
      categoria: 'asistencia',
      accion: `Eliminación de registro de asistencia (${eliminada.tipologia || eliminada.estado})`,
      entidad: 'Asistencia',
      entidadId: idCheck.value,
      actor: req.usuario,
      objetivo: {
        apellido: persObj.apellido,
        nombre: persObj.nombre,
        dni: persObj.dni,
        rol: persObj.rol || eliminada.tipo_persona,
      },
      detalle: `Registro de fecha ${eliminada.fecha ? new Date(eliminada.fecha).toISOString().split('T')[0] : '-'} eliminado`,
    });
    res.json({ mensaje: 'Asistencia eliminada exitosamente.' });
  } catch (error: any) {
    console.error('❌ Error al eliminar asistencia:', error);
    res.status(500).json({ error: 'Error al eliminar asistencia.', detalle: error.message });
  }
}

/**
 * @función consultarPersonasUnificado
 * @descripción Consulta unificada de Docentes, Alumnos y Padres con filtro por categoría y búsqueda multicriterio (DNI, Nombre, Apellido).
 * @param {AuthRequest} req - Solicitud Express con query params (?query= &categoria=).
 * @param {Response} res - Lista de personas filtradas.
 */
export async function consultarPersonasUnificado(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { query, categoria, fechaDesde, fechaHasta } = req.query as Record<
      string,
      string | undefined
    >;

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

    const queryCheck = validarTexto(query, 'texto de búsqueda', { maxLen: 120 });
    if (!queryCheck.ok) {
      res.status(400).json({ error: queryCheck.error });
      return;
    }

    const filtro: any = {};
    const andCondiciones: any[] = [];

    if (categoria && categoria !== 'todos') {
      const catCheck = validarEnum(
        categoria,
        ['Docente', 'No Docente', 'Alumno', 'Padre', 'Director', 'Admin'] as const,
        'categoría'
      );
      if (!catCheck.ok) {
        res.status(400).json({ error: catCheck.error });
        return;
      }
      filtro.rol = catCheck.value;
    } else {
      filtro.rol = { $in: ['Docente', 'No Docente', 'Alumno', 'Padre'] };
    }

    if (query && String(query).trim() !== '') {
      const terminos = String(query).trim().split(/\s+/).filter(Boolean);
      if (terminos.length > 1) {
        terminos.forEach((t) => {
          const r = new RegExp(t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
          andCondiciones.push({ $or: [{ nombre: r }, { apellido: r }, { dni: r }] });
        });
      } else if (terminos.length === 1) {
        const regex = new RegExp(terminos[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
        andCondiciones.push({ $or: [{ nombre: regex }, { apellido: regex }, { dni: regex }] });
      }
    }

    if (desdeTrim || hastaTrim) {
      const metaRango: Record<string, any> = { $regex: /^\d{4}-\d{2}-\d{2}/ };
      const createdRango: Record<string, Date> = {};
      if (/^\d{4}-\d{2}-\d{2}$/.test(desdeTrim)) {
        metaRango.$gte = desdeTrim;
        createdRango.$gte = new Date(`${desdeTrim}T00:00:00.000Z`);
      }
      if (/^\d{4}-\d{2}-\d{2}$/.test(hastaTrim)) {
        metaRango.$lte = hastaTrim;
        createdRango.$lte = new Date(`${hastaTrim}T23:59:59.999Z`);
      }
      if (Object.keys(createdRango).length > 0) {
        andCondiciones.push({
          $or: [
            { 'perfil_metadata.fecha_inicio': metaRango },
            { createdAt: createdRango },
          ],
        });
      }
    }

    if (andCondiciones.length > 0) {
      filtro.$and = andCondiciones;
    }

    const usuarios = await User.find(filtro)
      .select('-passwordHash')
      .sort({ apellido: 1, nombre: 1 });

    res.json(usuarios);
  } catch (error: any) {
    console.error('❌ Error en consulta unificada de personas:', error);
    res.status(500).json({ error: 'Error al consultar catálogo de personas.', detalle: error.message });
  }
}

/**
 * @función obtenerFichaDocente
 * @descripción Devuelve la ficha completa de un docente incluyendo datos personales, materias asignadas, grilla horaria e historial de asistencias/faltas.
 * @param {AuthRequest} req - Solicitud con docente_id en params.
 * @param {Response} res - Ficha detallada del docente.
 */
export async function obtenerFichaDocente(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { id } = req.params;
    const idCheck = validarObjectId(id, 'ID de docente', true);
    if (!idCheck.ok) {
      res.status(400).json({ error: idCheck.error });
      return;
    }

    const docente = await User.findById(idCheck.value).select('-passwordHash');
    if (!docente || docente.rol !== 'Docente') {
      res.status(404).json({ error: 'Docente no encontrado.' });
      return;
    }

    // Materias asignadas con sus Secciones y Cursos
    const materias = await Materia.find({ docente_id: idCheck.value }).populate({
      path: 'seccion_id',
      populate: { path: 'curso_id' },
    });

    // Historial de asistencias
    const asistencias = await Asistencia.find({ persona_id: idCheck.value }).sort({ fecha: -1 });

    // Historial de actas/inasistencias docentes
    const registrosDocentes = await RegistroDocente.find({ docente_id: idCheck.value }).sort({ fecha: -1 });

    res.json({
      docente,
      materias,
      asistencias,
      registrosDocentes,
    });
  } catch (error: any) {
    console.error('❌ Error al obtener ficha docente:', error);
    res.status(500).json({ error: 'Error al recuperar la ficha del docente.', detalle: error.message });
  }
}

function escaparRegex(texto: string): string {
  return texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Resuelve curso_id y seccion_id reales a partir de los valores de formulario ("1".."6" / "1° Año" y "A"/"B")
 * rechazando cursos/divisiones inexistentes cuando se envían de forma no vacía.
 */
async function resolverCursoYSeccion(cursoRaw?: unknown, divisionRaw?: unknown, turnoRaw?: unknown) {
  if (!esValorEscalarSeguro(cursoRaw) || !esValorEscalarSeguro(divisionRaw) || !esValorEscalarSeguro(turnoRaw)) {
    const err: any = new Error('Los campos curso, división y turno deben enviarse en formato válido.');
    err.statusCode = 400;
    throw err;
  }

  const cursoStr = cursoRaw === undefined || cursoRaw === null ? '' : String(cursoRaw).trim();
  const divisionStr = divisionRaw === undefined || divisionRaw === null ? '' : String(divisionRaw).trim();
  const turnoStr = turnoRaw === undefined || turnoRaw === null ? '' : String(turnoRaw).trim();

  if (turnoStr) {
    const tCheck = validarEnum(turnoStr, TURNOS_INSTITUCIONALES, 'turno');
    if (!tCheck.ok) {
      const err: any = new Error(tCheck.error);
      err.statusCode = 400;
      throw err;
    }
  }

  const soloDigitos = /^\d+$/.test(cursoStr);
  const cursoNombre = soloDigitos ? `${cursoStr}° Año` : cursoStr;
  const cursoNum = cursoStr.replace(/[^\d]/g, '').trim();

  const divLimpia = divisionStr.replace(/divisi[oó]n/i, '').trim().toUpperCase();
  const seccionNombre = divLimpia ? `División ${divLimpia}` : '';

  let cursoDoc = null;
  if (cursoNombre) {
    cursoDoc = await Curso.findOne({ nombre_curso: new RegExp(`^${escaparRegex(cursoNombre)}$`, 'i') });
    if (!cursoDoc) {
      const err: any = new Error(`El curso "${cursoNombre}" no existe en la institución.`);
      err.statusCode = 400;
      throw err;
    }
  }

  let seccionDoc = null;
  if (seccionNombre) {
    if (!/^[A-F]$/.test(divLimpia)) {
      const err: any = new Error(`La división "${divisionStr}" no es válida.`);
      err.statusCode = 400;
      throw err;
    }
    if (cursoDoc) {
      seccionDoc = await Seccion.findOne({
        curso_id: cursoDoc._id,
        nombre_seccion: new RegExp(`^${escaparRegex(seccionNombre)}$`, 'i'),
      });
      if (!seccionDoc) {
        const err: any = new Error(
          `La ${seccionNombre} no existe para el curso ${cursoDoc.nombre_curso}.`
        );
        err.statusCode = 400;
        throw err;
      }
    }
  }

  return {
    cursoDoc,
    seccionDoc,
    cursoNombre: cursoDoc?.nombre_curso || cursoNombre || '',
    cursoNum: cursoNum || cursoNombre.replace(/[^\d]/g, '') || '',
    divLetra: divLimpia || (seccionDoc?.nombre_seccion || '').replace(/divisi[oó]n/i, '').trim(),
    seccionNombre: seccionDoc?.nombre_seccion || seccionNombre || '',
    turnoFinal: turnoStr || seccionDoc?.turno || 'Mañana',
  };
}

/**
 * Formatea un documento User (Alumno) en la estructura plana de columnas del ABM Alumno.
 */
function formatearNombrePadreTutor(p: any): string {
  if (!p) return '';
  if (p.nombre === 'Tutor/Padre') {
    return `${p.nombre} ${p.apellido || ''}`.trim();
  }
  return `${p.apellido || ''}, ${p.nombre || ''}`.trim();
}

function formatearAlumnoAbm(u: any, parentescoRel?: any, rn02Info?: any, sancionesDocs?: any[]) {
  const meta = u.perfil_metadata || {};
  const cursoNombre =
    u.curso_id?.nombre_curso ||
    u.seccion_id?.curso_id?.nombre_curso ||
    meta.curso ||
    '';
  const cursoNum =
    meta.curso_numero ||
    (cursoNombre ? String(cursoNombre).replace(/[^\d]/g, '') : '');
  const seccionNombre = u.seccion_id?.nombre_seccion || meta.seccion || '';
  const divisionLetra =
    meta.division ||
    (seccionNombre ? String(seccionNombre).replace(/divisi[oó]n/i, '').trim() : '');
  const turnoValor = u.turno || u.seccion_id?.turno || meta.turno || 'Mañana';
  const padreObj = parentescoRel?.padre_id && typeof parentescoRel.padre_id === 'object' ? parentescoRel.padre_id : null;
  const evalRn02 = rn02Info?.evaluacion || evaluarEstadoInasistenciasRN02(meta.inasistencias || 0);
  const resumenConv = evaluarResumenConvivenciaRN03(sancionesDocs || [], meta.estado_convivencia);
  const sancionesMetaNum =
    meta.sanciones !== undefined && meta.sanciones !== null && meta.sanciones !== ''
      ? Number(String(meta.sanciones).replace(',', '.')) || 0
      : 0;
  const sancionesFinal =
    sancionesDocs && sancionesDocs.length > 0
      ? Math.max(resumenConv.pesoNumericoComputado, sancionesMetaNum)
      : sancionesMetaNum;

  return {
    _id: String(u._id),
    nombre: u.nombre || '',
    apellido: u.apellido || '',
    dni: u.dni || '',
    rol: 'Alumno' as const,
    estado: (u.estado || 'Activo') as 'Activo' | 'Inactivo',
    fecha_nacimiento: meta.fecha_nacimiento || '',
    curso: cursoNum || cursoNombre,
    curso_label: cursoNombre || (cursoNum ? `${cursoNum}° Año` : 'Sin curso'),
    division: divisionLetra || seccionNombre || '',
    turno: turnoValor,
    direccion: meta.direccion || '',
    barrio: meta.barrio || '',
    localidad: meta.localidad || '',
    provincia: meta.provincia || '',
    contacto: meta.contacto || meta.telefono || '',
    promedio_general:
      meta.promedio_general !== undefined && meta.promedio_general !== null && meta.promedio_general !== ''
        ? Number(meta.promedio_general)
        : 0,
    sanciones: sancionesFinal,
    sanciones_rn02: evaluarEstadoSancionesRN02(sancionesFinal),
    estado_convivencia: resumenConv.estadoConvivencia,
    convivencia_rn03: resumenConv,
    inasistencias_rn02: evalRn02,
    legajo: meta.legajo || `ALU-${String(u.dni || '').slice(-4)}`,
    padre_id: padreObj?._id ? String(padreObj._id) : '',
    padre_dni: padreObj?.dni || '',
    padre_nombre: padreObj ? formatearNombrePadreTutor(padreObj) : '',
    tipo_vinculo: parentescoRel?.tipo_vinculo || 'Padre',
    createdAt: u.createdAt ? new Date(u.createdAt).toISOString().split('T')[0] : '',
  };
}

async function sincronizarMetadataPadreAlumnos(padreId: any): Promise<void> {
  if (!padreId) return;
  const padre: any = await User.findById(padreId);
  if (!padre || padre.rol !== 'Padre') return;
  const rels = await Parentesco.find({ padre_id: padre._id }).populate('alumno_id', 'dni');
  const dnis = Array.from(
    new Set(
      rels
        .map((r: any) => r.alumno_id?.dni)
        .filter((d): d is string => Boolean(d))
    )
  );
  const meta = { ...(padre.perfil_metadata || {}), alumnos_dnis: dnis };
  padre.perfil_metadata = meta;
  padre.markModified('perfil_metadata');
  await padre.save();
}

async function sincronizarPadreDeAlumnoPorDni(
  alumno: any,
  padreDniRaw: string,
  tipoVinculoRaw?: string
): Promise<any> {
  const padreDni = String(padreDniRaw || '').replace(/\D/g, '').trim();
  const relsPrevias = await Parentesco.find({ alumno_id: alumno._id });
  const padresPreviosIds = Array.from(new Set(relsPrevias.map((r) => String(r.padre_id))));

  if (!padreDni) {
    await Parentesco.deleteMany({ alumno_id: alumno._id });
    const meta = { ...(alumno.perfil_metadata || {}) };
    delete meta.padre_dni;
    alumno.perfil_metadata = meta;
    alumno.markModified('perfil_metadata');
    await alumno.save();
    for (const pid of padresPreviosIds) {
      await sincronizarMetadataPadreAlumnos(pid);
    }
    return null;
  }

  const padreDoc: any = await User.findOne({ dni: padreDni, rol: 'Padre' });
  if (!padreDoc) {
    const err: any = new Error(`No se encontró ningún Padre/Tutor registrado con el DNI ${padreDni}.`);
    err.statusCode = 400;
    throw err;
  }

  const vinculoFinal =
    typeof tipoVinculoRaw === 'string' && tipoVinculoRaw.trim()
      ? tipoVinculoRaw.trim()
      : 'Padre';

  // Cada alumno puede tener solamente un padre
  await Parentesco.deleteMany({ alumno_id: alumno._id });
  const nuevoVinculo = await Parentesco.create({
    padre_id: padreDoc._id,
    alumno_id: alumno._id,
    tipo_vinculo: vinculoFinal,
  });

  const meta = { ...(alumno.perfil_metadata || {}), padre_dni: padreDoc.dni };
  alumno.perfil_metadata = meta;
  alumno.markModified('perfil_metadata');
  await alumno.save();

  for (const pid of padresPreviosIds) {
    if (pid !== String(padreDoc._id)) {
      await sincronizarMetadataPadreAlumnos(pid);
    }
  }
  await sincronizarMetadataPadreAlumnos(padreDoc._id);

  return await Parentesco.findById(nuevoVinculo._id).populate('padre_id', 'nombre apellido dni estado');
}

/**
 * @función listarAlumnosAbm
 * @descripción Lista todos los alumnos registrados para el módulo ABM Alumno del rol No Docente.
 */
export async function listarAlumnosAbm(_req: AuthRequest, res: Response): Promise<void> {
  try {
    const [alumnos, parentescos, mapaRn02, sancionesActivas] = await Promise.all([
      User.find({ rol: 'Alumno' })
        .select('-passwordHash')
        .populate('curso_id', 'nombre_curso nivel')
        .populate({
          path: 'seccion_id',
          select: 'nombre_seccion turno curso_id',
          populate: { path: 'curso_id', select: 'nombre_curso nivel' },
        })
        .sort({ apellido: 1, nombre: 1 }),
      Parentesco.find({}).populate('padre_id', 'nombre apellido dni estado').sort({ createdAt: 1 }),
      calcularMapaInasistenciasRN02PorAlumno(),
      RegistroAcademico.find({ tipo: 'sancion', estado: { $ne: 'Inactivo' } }).select(
        'alumno_id gravedad valor pesoSancion estadoNotificacion intervencionGabineteEstado'
      ),
    ]);

    const mapaPadrePorAlumno = new Map<string, any>();
    for (const rel of parentescos as any[]) {
      const aluId = rel.alumno_id ? String(rel.alumno_id) : '';
      if (aluId && !mapaPadrePorAlumno.has(aluId) && rel.padre_id) {
        mapaPadrePorAlumno.set(aluId, rel);
      }
    }

    const mapaSancionesPorAlumno = new Map<string, any[]>();
    for (const s of sancionesActivas as any[]) {
      const aid = String(s.alumno_id || '');
      if (!aid) continue;
      const arr = mapaSancionesPorAlumno.get(aid) || [];
      arr.push(s);
      mapaSancionesPorAlumno.set(aid, arr);
    }

    res.json(
      alumnos.map((a) =>
        formatearAlumnoAbm(
          a,
          mapaPadrePorAlumno.get(String(a._id)),
          mapaRn02.get(String(a._id)),
          mapaSancionesPorAlumno.get(String(a._id)) || []
        )
      )
    );
  } catch (error: any) {
    console.error('❌ Error al listar alumnos ABM:', error);
    res.status(500).json({ error: 'Error al listar alumnos.', detalle: error.message });
  }
}

/**
 * @función crearAlumnoAbm
 * @descripción Da de alta un nuevo alumno con todos los campos del formulario institucional.
 */
export async function crearAlumnoAbm(req: AuthRequest, res: Response): Promise<void> {
  try {
    const {
      nombre,
      apellido,
      dni,
      estado,
      fecha_nacimiento,
      curso,
      division,
      turno,
      direccion,
      barrio,
      localidad,
      provincia,
      contacto,
      promedio_general,
      sanciones,
      estado_convivencia,
      padre_dni,
      tipo_vinculo,
    } = req.body;

    const nomCheck = validarTexto(nombre, 'nombre', { obligatorio: true, minLen: 1, maxLen: 120 });
    if (!nomCheck.ok) {
      res.status(400).json({ error: nomCheck.error });
      return;
    }
    const apeCheck = validarTexto(apellido, 'apellido', { obligatorio: true, minLen: 1, maxLen: 120 });
    if (!apeCheck.ok) {
      res.status(400).json({ error: apeCheck.error });
      return;
    }
    const dniCheck = validarDni(dni, true);
    if (!dniCheck.ok) {
      res.status(400).json({ error: dniCheck.error });
      return;
    }
    const dniLimpio = dniCheck.value!;

    const estadoCheck = validarEnum(estado, ESTADOS_ACTIVO_INACTIVO, 'estado', {
      defaultValor: 'Activo',
    });
    if (!estadoCheck.ok) {
      res.status(400).json({ error: estadoCheck.error });
      return;
    }

    const fnacStrCheck = validarFechaStringYYYYMMDD(fecha_nacimiento, 'fecha de nacimiento');
    if (!fnacStrCheck.ok) {
      res.status(400).json({ error: fnacStrCheck.error });
      return;
    }
    if (fnacStrCheck.value) {
      const fnacNoFut = validarFechaIsoOpcional(fnacStrCheck.value, 'fecha de nacimiento', { noFutura: true });
      if (!fnacNoFut.ok) {
        res.status(400).json({ error: fnacNoFut.error });
        return;
      }
    }

    const convCheck = validarEnum(
      estado_convivencia,
      ESTADOS_CONVIVENCIA_VALIDOS,
      'estado de convivencia',
      { defaultValor: 'Regular' }
    );
    if (!convCheck.ok) {
      res.status(400).json({ error: convCheck.error });
      return;
    }

    const vincCheck = validarEnum(tipo_vinculo, TIPOS_VINCULO_VALIDOS, 'tipo de vínculo', {
      defaultValor: 'Padre',
    });
    if (!vincCheck.ok) {
      res.status(400).json({ error: vincCheck.error });
      return;
    }

    const dirCheck = validarTexto(direccion, 'dirección', { maxLen: 160 });
    const barCheck = validarTexto(barrio, 'barrio', { maxLen: 100 });
    const locCheck = validarTexto(localidad, 'localidad', { maxLen: 100 });
    const provCheck = validarTexto(provincia, 'provincia', { maxLen: 100 });
    const contCheck = validarTexto(contacto, 'contacto', { maxLen: 80 });
    for (const chk of [dirCheck, barCheck, locCheck, provCheck, contCheck]) {
      if (!chk.ok) {
        res.status(400).json({ error: chk.error });
        return;
      }
    }

    const promCheck = validarDecimalEnRango(promedio_general, 0, 10, 'promedio general', {
      defaultValor: 0,
    });
    if (!promCheck.ok) {
      res.status(400).json({ error: promCheck.error });
      return;
    }

    const padreDniCheck = validarDni(padre_dni, false, 'DNI del Padre/Tutor');
    if (!padreDniCheck.ok) {
      res.status(400).json({ error: padreDniCheck.error });
      return;
    }
    const padreDniLimpio = padreDniCheck.value || '';

    const existente = await User.findOne({ dni: dniLimpio });
    if (existente) {
      res.status(409).json({ error: `Ya existe un usuario registrado con el DNI ${dniLimpio}.` });
      return;
    }

    if (padreDniLimpio) {
      const padreCheck = await User.findOne({ dni: padreDniLimpio, rol: 'Padre' });
      if (!padreCheck) {
        res.status(400).json({ error: `No se encontró ningún Padre/Tutor registrado con el DNI ${padreDniLimpio}.` });
        return;
      }
    }

    if (estadoCheck.value === 'Inactivo' && req.usuario?.rol !== 'Director') {
      res.status(403).json({
        error: 'Solo el rol Director está autorizado para crear o inactivar usuarios en estado Inactivo.',
      });
      return;
    }

    const resolved = await resolverCursoYSeccion(curso, division, turno);
    const passwordHash = await bcrypt.hash('Alumno123!', 10);

    const promNum = promCheck.value ?? 0;
    const sancionesEntrada =
      sanciones !== undefined ? sanciones : req.body?.perfil_metadata?.sanciones;
    const valSanc = validarCantidadSancionesNumerica(sancionesEntrada);
    if (!valSanc.ok) {
      res.status(400).json({ error: valSanc.error });
      return;
    }
    const sancNum = valSanc.valor;
    const estadoFinal = req.usuario?.rol === 'Director' && estadoCheck.value === 'Inactivo' ? 'Inactivo' : 'Activo';

    const nuevoAlumno = await User.create({
      dni: dniLimpio,
      nombre: nomCheck.value!,
      apellido: apeCheck.value!,
      rol: 'Alumno',
      estado: estadoFinal,
      activo: estadoFinal !== 'Inactivo',
      estado_convivencia: convCheck.value as EstadoConvivenciaAlumno,
      permisos: ['CONSULTA_PROPIA'],
      curso_id: resolved.cursoDoc?._id || null,
      seccion_id: resolved.seccionDoc?._id || null,
      turno: resolved.turnoFinal,
      passwordHash,
      perfil_metadata: {
        dni: dniLimpio,
        legajo: `ALU-${dniLimpio.slice(-4)}`,
        fecha_nacimiento: fnacStrCheck.value || '',
        curso: resolved.cursoNombre,
        curso_numero: resolved.cursoNum,
        division: resolved.divLetra,
        seccion: resolved.seccionNombre,
        turno: resolved.turnoFinal,
        curso_id: resolved.cursoDoc?._id || null,
        seccion_id: resolved.seccionDoc?._id || null,
        direccion: dirCheck.value || '',
        barrio: barCheck.value || '',
        localidad: locCheck.value || '',
        provincia: provCheck.value || '',
        contacto: contCheck.value || '',
        telefono: contCheck.value || '',
        contacto_emergencia: contCheck.value || '',
        promedio_general: promNum,
        sanciones: sancNum,
        estado_convivencia: convCheck.value as EstadoConvivenciaAlumno,
      },
    });

    let relPadre: any = null;
    if (padreDniLimpio) {
      relPadre = await sincronizarPadreDeAlumnoPorDni(nuevoAlumno, padreDniLimpio, vincCheck.value);
    }

    const poblado = await User.findById(nuevoAlumno._id)
      .select('-passwordHash')
      .populate('curso_id', 'nombre_curso nivel')
      .populate({
        path: 'seccion_id',
        select: 'nombre_seccion turno curso_id',
        populate: { path: 'curso_id', select: 'nombre_curso nivel' },
      });

    await registrarAuditoria({
      categoria: 'usuario_vinculo',
      accion: 'Alta de Alumno',
      entidad: 'User',
      entidadId: nuevoAlumno._id,
      actor: req.usuario,
      objetivo: {
        apellido: nuevoAlumno.apellido,
        nombre: nuevoAlumno.nombre,
        dni: nuevoAlumno.dni,
        rol: 'Alumno',
      },
      detalle: `Curso: ${resolved.cursoNombre || '-'} ${resolved.seccionNombre || ''} · Turno: ${resolved.turnoFinal}${padreDniLimpio ? ` · Tutor DNI: ${padreDniLimpio}` : ''}`,
      metadata: {
        curso: resolved.cursoNombre,
        division: resolved.divLetra,
        turno: resolved.turnoFinal,
        padre_dni: padreDniLimpio || undefined,
      },
    });

    res.status(201).json(formatearAlumnoAbm(poblado, relPadre));
  } catch (error: any) {
    console.error('❌ Error al dar de alta alumno:', error);
    res.status(error.statusCode || 500).json({ error: error.message || 'Error al registrar el alumno.', detalle: error.message });
  }
}

/**
 * @función actualizarAlumnoAbm
 * @descripción Modifica los datos completos de un alumno (incluyendo estado Activo/Inactivo para baja lógica).
 */
export async function actualizarAlumnoAbm(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { id } = req.params;
    const idCheck = validarObjectId(id, 'ID de alumno', true);
    if (!idCheck.ok) {
      res.status(400).json({ error: idCheck.error });
      return;
    }

    const alumno: any = await User.findOne({ _id: idCheck.value, rol: 'Alumno' });
    if (!alumno) {
      res.status(404).json({ error: 'Alumno no encontrado.' });
      return;
    }

    const {
      nombre,
      apellido,
      dni,
      estado,
      fecha_nacimiento,
      curso,
      division,
      turno,
      direccion,
      barrio,
      localidad,
      provincia,
      contacto,
      promedio_general,
      sanciones,
      estado_convivencia,
      padre_dni,
      tipo_vinculo,
    } = req.body;

    if (nombre !== undefined) {
      const nomCheck = validarTexto(nombre, 'nombre', { obligatorio: true, minLen: 1, maxLen: 120 });
      if (!nomCheck.ok) {
        res.status(400).json({ error: nomCheck.error });
        return;
      }
      alumno.nombre = nomCheck.value!;
    }
    if (apellido !== undefined) {
      const apeCheck = validarTexto(apellido, 'apellido', { obligatorio: true, minLen: 1, maxLen: 120 });
      if (!apeCheck.ok) {
        res.status(400).json({ error: apeCheck.error });
        return;
      }
      alumno.apellido = apeCheck.value!;
    }

    if (dni !== undefined) {
      const dniCheck = validarDni(dni, true);
      if (!dniCheck.ok) {
        res.status(400).json({ error: dniCheck.error });
        return;
      }
      const dniNuevo = dniCheck.value!;
      if (dniNuevo !== alumno.dni) {
        const duplicado = await User.findOne({ dni: dniNuevo, _id: { $ne: alumno._id } });
        if (duplicado) {
          res.status(409).json({ error: `El DNI ${dniNuevo} ya pertenece a otro usuario.` });
          return;
        }
        alumno.dni = dniNuevo;
      }
    }

    const estadoCheck = validarEnum(estado, ESTADOS_ACTIVO_INACTIVO, 'estado');
    if (!estadoCheck.ok) {
      res.status(400).json({ error: estadoCheck.error });
      return;
    }

    const vincCheck = validarEnum(tipo_vinculo, TIPOS_VINCULO_VALIDOS, 'tipo de vínculo');
    if (!vincCheck.ok) {
      res.status(400).json({ error: vincCheck.error });
      return;
    }

    if (padre_dni !== undefined && String(padre_dni || '').trim() !== '') {
      const padreDniCheck = validarDni(padre_dni, false, 'DNI del Padre/Tutor');
      if (!padreDniCheck.ok) {
        res.status(400).json({ error: padreDniCheck.error });
        return;
      }
      const padreDniLimpio = padreDniCheck.value!;
      const padreCheck = await User.findOne({ dni: padreDniLimpio, rol: 'Padre' });
      if (!padreCheck) {
        res.status(400).json({ error: `No se encontró ningún Padre/Tutor registrado con el DNI ${padreDniLimpio}.` });
        return;
      }
    }

    const estadoPrevio = alumno.estado;
    if (estadoCheck.value === 'Inactivo' && estadoPrevio !== 'Inactivo' && req.usuario?.rol !== 'Director') {
      res.status(403).json({
        error:
          'Solo el rol Director está autorizado para generar bajas lógicas. El rol No Docente debe enviar una solicitud de baja al Director.',
      });
      return;
    }

    if (estadoCheck.value) alumno.estado = estadoCheck.value;

    const metaActual = { ...(alumno.perfil_metadata || {}) };

    if (curso !== undefined || division !== undefined || turno !== undefined) {
      const resolved = await resolverCursoYSeccion(
        curso !== undefined ? curso : metaActual.curso_numero || metaActual.curso,
        division !== undefined ? division : metaActual.division || metaActual.seccion,
        turno !== undefined ? turno : alumno.turno || metaActual.turno
      );
      alumno.curso_id = resolved.cursoDoc?._id || null;
      alumno.seccion_id = resolved.seccionDoc?._id || null;
      alumno.turno = resolved.turnoFinal;
      metaActual.curso = resolved.cursoNombre;
      metaActual.curso_numero = resolved.cursoNum;
      metaActual.division = resolved.divLetra;
      metaActual.seccion = resolved.seccionNombre;
      metaActual.turno = resolved.turnoFinal;
      metaActual.curso_id = resolved.cursoDoc?._id || null;
      metaActual.seccion_id = resolved.seccionDoc?._id || null;
    }

    if (fecha_nacimiento !== undefined) {
      const fnacStrCheck = validarFechaStringYYYYMMDD(fecha_nacimiento, 'fecha de nacimiento');
      if (!fnacStrCheck.ok) {
        res.status(400).json({ error: fnacStrCheck.error });
        return;
      }
      if (fnacStrCheck.value) {
        const fnacNoFut = validarFechaIsoOpcional(fnacStrCheck.value, 'fecha de nacimiento', { noFutura: true });
        if (!fnacNoFut.ok) {
          res.status(400).json({ error: fnacNoFut.error });
          return;
        }
      }
      metaActual.fecha_nacimiento = fnacStrCheck.value || '';
    }

    const textosOpc: Array<[unknown, string, number, (v: string) => void]> = [
      [direccion, 'dirección', 160, (v) => { metaActual.direccion = v; }],
      [barrio, 'barrio', 100, (v) => { metaActual.barrio = v; }],
      [localidad, 'localidad', 100, (v) => { metaActual.localidad = v; }],
      [provincia, 'provincia', 100, (v) => { metaActual.provincia = v; }],
      [contacto, 'contacto', 80, (v) => { metaActual.contacto = v; metaActual.telefono = v; }],
    ];
    for (const [val, lbl, maxLen, apply] of textosOpc) {
      if (val !== undefined) {
        const chk = validarTexto(val, lbl, { maxLen });
        if (!chk.ok) {
          res.status(400).json({ error: chk.error });
          return;
        }
        apply(chk.value || '');
      }
    }

    if (promedio_general !== undefined && String(promedio_general).trim() !== '') {
      const promCheck = validarDecimalEnRango(promedio_general, 0, 10, 'promedio general');
      if (!promCheck.ok) {
        res.status(400).json({ error: promCheck.error });
        return;
      }
      metaActual.promedio_general = promCheck.value;
    }
    const sancionesEntrada =
      sanciones !== undefined
        ? sanciones
        : req.body?.perfil_metadata &&
          Object.prototype.hasOwnProperty.call(req.body.perfil_metadata, 'sanciones')
        ? req.body.perfil_metadata.sanciones
        : undefined;
    if (sancionesEntrada !== undefined) {
      const valSanc = validarCantidadSancionesNumerica(sancionesEntrada);
      if (!valSanc.ok) {
        res.status(400).json({ error: valSanc.error });
        return;
      }
      metaActual.sanciones = valSanc.valor;
    }
    const estadoConvEntrada =
      estado_convivencia !== undefined
        ? estado_convivencia
        : req.body?.perfil_metadata?.estado_convivencia;
    if (estadoConvEntrada !== undefined && String(estadoConvEntrada).trim() !== '') {
      const convCheck = validarEnum(
        estadoConvEntrada,
        ESTADOS_CONVIVENCIA_VALIDOS,
        'estado de convivencia'
      );
      if (!convCheck.ok) {
        res.status(400).json({ error: convCheck.error });
        return;
      }
      metaActual.estado_convivencia = convCheck.value;
      alumno.estado_convivencia = convCheck.value;
    }

    metaActual.dni = alumno.dni;
    alumno.perfil_metadata = metaActual;
    alumno.markModified('perfil_metadata');
    await alumno.save();

    let relPadre: any = null;
    if (padre_dni !== undefined) {
      relPadre = await sincronizarPadreDeAlumnoPorDni(alumno, String(padre_dni || ''), vincCheck.value);
      await sincronizarNotificacionesParaAlumnos([alumno._id]);
    } else {
      relPadre = await Parentesco.findOne({ alumno_id: alumno._id }).populate('padre_id', 'nombre apellido dni estado');
      if (relPadre?.padre_id) {
        await sincronizarMetadataPadreAlumnos(relPadre.padre_id._id || relPadre.padre_id);
      }
    }

    const poblado = await User.findById(alumno._id)
      .select('-passwordHash')
      .populate('curso_id', 'nombre_curso nivel')
      .populate({
        path: 'seccion_id',
        select: 'nombre_seccion turno curso_id',
        populate: { path: 'curso_id', select: 'nombre_curso nivel' },
      });

    const huboBajaLogica = alumno.estado === 'Inactivo' && estadoPrevio !== 'Inactivo';
    await registrarAuditoria({
      categoria: 'usuario_vinculo',
      accion: huboBajaLogica
        ? 'Baja lógica de Alumno por Director'
        : padre_dni !== undefined
          ? 'Edición de Alumno y vínculo de parentesco'
          : 'Edición de datos de Alumno',
      entidad: 'User',
      entidadId: alumno._id,
      actor: req.usuario,
      objetivo: {
        apellido: alumno.apellido,
        nombre: alumno.nombre,
        dni: alumno.dni,
        rol: 'Alumno',
      },
      detalle: huboBajaLogica
        ? 'Baja lógica aplicada (estado: Inactivo / activo: false)'
        : `Estado: ${alumno.estado}${padre_dni !== undefined ? ` · Tutor DNI: ${String(padre_dni || 'Sin vincular')}` : ''}`,
      metadata: {
        estado: alumno.estado,
        ...(huboBajaLogica ? { activo: false } : {}),
        ...(padre_dni !== undefined ? { padre_dni: String(padre_dni || '') } : {}),
      },
    });

    res.json(formatearAlumnoAbm(poblado, relPadre));
  } catch (error: any) {
    console.error('❌ Error al modificar alumno:', error);
    res.status(error.statusCode || 500).json({ error: error.message || 'Error al modificar los datos del alumno.', detalle: error.message });
  }
}

/**
 * @función eliminarAlumnoAbm
 * @descripción Da de baja lógica a un alumno. Permitido EXCLUSIVAMENTE para el rol Director.
 */
export async function eliminarAlumnoAbm(req: AuthRequest, res: Response): Promise<void> {
  try {
    if (req.usuario?.rol !== 'Director') {
      res.status(403).json({
        error:
          'Solo el rol Director está autorizado para generar bajas lógicas en el sistema. El rol No Docente debe generar una solicitud de baja.',
      });
      return;
    }

    const { id } = req.params;
    const idCheck = validarObjectId(id, 'ID de alumno', true);
    if (!idCheck.ok) {
      res.status(400).json({ error: idCheck.error });
      return;
    }
    const { modo } = req.query;

    const alumno = await User.findOne({ _id: idCheck.value, rol: 'Alumno' });
    if (!alumno) {
      res.status(404).json({ error: 'Alumno no encontrado.' });
      return;
    }

    if (modo === 'permanente') {
      const relsPrevias = await Parentesco.find({ alumno_id: idCheck.value });
      const padresIds = Array.from(new Set(relsPrevias.map((r) => String(r.padre_id))));
      await Parentesco.deleteMany({ alumno_id: idCheck.value });
      await User.findByIdAndDelete(idCheck.value);
      for (const pid of padresIds) {
        await sincronizarMetadataPadreAlumnos(pid);
      }
      await registrarAuditoria({
        categoria: 'usuario_vinculo',
        accion: 'Eliminación definitiva de Alumno por Director',
        entidad: 'User',
        entidadId: idCheck.value,
        actor: req.usuario,
        objetivo: {
          apellido: alumno.apellido,
          nombre: alumno.nombre,
          dni: alumno.dni,
          rol: 'Alumno',
        },
        detalle: 'Alumno eliminado definitivamente del sistema',
      });
      res.json({ mensaje: 'Alumno eliminado definitivamente del sistema.' });
      return;
    }

    alumno.estado = 'Inactivo';
    alumno.activo = false;
    alumno.fecha_baja = new Date();
    await alumno.save();

    await registrarAuditoria({
      categoria: 'usuario_vinculo',
      accion: 'Baja lógica de Alumno por Director',
      entidad: 'User',
      entidadId: alumno._id,
      actor: req.usuario,
      objetivo: {
        apellido: alumno.apellido,
        nombre: alumno.nombre,
        dni: alumno.dni,
        rol: 'Alumno',
      },
      detalle: 'Baja lógica aplicada (estado: Inactivo / activo: false)',
      metadata: { activo: false, estado: 'Inactivo', rol: 'Alumno' },
    });

    res.json({ mensaje: 'Alumno dado de baja (estado Inactivo).', estado: 'Inactivo' });
  } catch (error: any) {
    console.error('❌ Error al dar de baja alumno:', error);
    res.status(500).json({ error: 'Error al dar de baja el alumno.', detalle: error.message });
  }
}

interface AusenciaDocenteResumenItem {
  id: string;
  fecha: string;
  motivo: string;
  justificada: boolean;
  materia: string;
  curso: string;
}

interface ExtrasDocenteAbm {
  materiasAsignadas: string[];
  materiasNombres: string[];
  cursosAsignados: string[];
  cantInasistenciasJustificadas: number;
  cantInasistenciasInjustificadas: number;
  cantActas: number;
  ausenciasDetalle: AusenciaDocenteResumenItem[];
}

function esInasistenciaDocenteJustificada(
  estado: string,
  motivo: string,
  observacion: string
): boolean {
  const texto = `${estado} ${motivo} ${observacion}`.toLowerCase();
  if (texto.includes('injustificad') || texto.includes('sin justificar')) {
    return false;
  }
  if (
    estado === 'Licencia' ||
    estado === 'Aprobada' ||
    texto.includes('justificad') ||
    texto.includes('licencia') ||
    texto.includes('certificado') ||
    texto.includes('médic') ||
    texto.includes('medic') ||
    texto.includes('aprobada')
  ) {
    return true;
  }
  return false;
}

/**
 * Formatea un documento User (Docente) con las columnas del módulo ABM Docente y sus materias vinculadas.
 */
function formatearDocenteAbm(
  u: any,
  materiasAsignadas: string[] = [],
  extras?: Partial<ExtrasDocenteAbm>
) {
  const meta = u.perfil_metadata || {};
  const emailDefault = `${u.nombre || ''}.${u.apellido || ''}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9.]/g, '');

  const areaMateria =
    meta.asignatura ||
    (materiasAsignadas.length > 0 ? materiasAsignadas.join(', ') : '');

  const localidadVal = meta.localidad || meta.ciudad || 'Córdoba';

  return {
    _id: String(u._id),
    legajo: meta.legajo || `DOC-${String(u.dni || '').slice(-4)}`,
    dni: u.dni || '',
    apellido: u.apellido || '',
    nombre: u.nombre || '',
    area_materia: areaMateria,
    categoria: (meta.categoria === 'Suplente' ? 'Suplente' : 'Titular') as 'Titular' | 'Suplente',
    fecha_inicio: meta.fecha_inicio || '',
    fecha_fin: meta.fecha_fin || '',
    telefono: meta.telefono || meta.celular || meta.contacto || '',
    direccion: meta.direccion || '',
    ciudad: meta.ciudad || meta.localidad || 'Córdoba',
    localidad: localidadVal,
    turno: u.turno || meta.turno || 'Mañana',
    email: meta.email || (emailDefault ? `${emailDefault}@josepena.edu.ar` : ''),
    cargo: meta.cargo || 'Docente',
    estado: (u.estado || 'Activo') as 'Activo' | 'Inactivo',
    materias_asignadas: materiasAsignadas,
    materias_nombres: extras?.materiasNombres || [],
    cursos_asignados: extras?.cursosAsignados || [],
    cant_inasistencias_justificadas: extras?.cantInasistenciasJustificadas ?? 0,
    cant_inasistencias_injustificadas: extras?.cantInasistenciasInjustificadas ?? 0,
    cant_actas: extras?.cantActas ?? 0,
    ausencias_detalle: extras?.ausenciasDetalle || [],
    createdAt: u.createdAt ? new Date(u.createdAt).toISOString().split('T')[0] : '',
  };
}

/**
 * @función listarDocentesAbm
 * @descripción Lista todos los docentes registrados junto con sus materias, cursos, inasistencias y actas para ABM Docente.
 */
export async function listarDocentesAbm(_req: AuthRequest, res: Response): Promise<void> {
  try {
    const [docentes, materias, asistenciasDoc, asistenciasDiariasDoc, registrosDoc] =
      await Promise.all([
        User.find({ rol: 'Docente' })
          .select('-passwordHash')
          .sort({ 'perfil_metadata.legajo': 1, apellido: 1, nombre: 1 }),
        Materia.find({}).populate({
          path: 'seccion_id',
          select: 'nombre_seccion turno',
          populate: { path: 'curso_id', select: 'nombre_curso' },
        }),
        AsistenciaDocente.find({
          estado: { $in: ['Ausente', 'Licencia', 'Aprobada'] },
        }).sort({ fecha: -1 }),
        Asistencia.find({
          tipo_persona: 'Docente',
          estado: 'Ausente',
        })
          .populate({
            path: 'materia_id',
            select: 'nombre_materia seccion_id',
            populate: {
              path: 'seccion_id',
              select: 'nombre_seccion',
              populate: { path: 'curso_id', select: 'nombre_curso' },
            },
          })
          .sort({ fecha: -1 }),
        RegistroDocente.find({}).sort({ fecha: -1 }),
      ]);

    const mapaMaterias = new Map<string, string[]>();
    const mapaMateriasNombres = new Map<string, string[]>();
    const mapaCursosDocente = new Map<string, string[]>();

    for (const mat of materias as any[]) {
      const docId = String(mat.docente_id || '');
      if (!docId) continue;
      if (!mapaMaterias.has(docId)) mapaMaterias.set(docId, []);
      if (!mapaMateriasNombres.has(docId)) mapaMateriasNombres.set(docId, []);
      if (!mapaCursosDocente.has(docId)) mapaCursosDocente.set(docId, []);

      const cursoNombre = mat.seccion_id?.curso_id?.nombre_curso || '';
      const seccionNombre = mat.seccion_id?.nombre_seccion || '';
      const cursoDesc = cursoNombre ? ` (${cursoNombre} ${seccionNombre})`.replace(/\s+\)/, ')') : '';
      mapaMaterias.get(docId)!.push(`${mat.nombre_materia}${cursoDesc}`);

      if (mat.nombre_materia && !mapaMateriasNombres.get(docId)!.includes(mat.nombre_materia)) {
        mapaMateriasNombres.get(docId)!.push(mat.nombre_materia);
      }
      if (cursoNombre && !mapaCursosDocente.get(docId)!.includes(cursoNombre)) {
        mapaCursosDocente.get(docId)!.push(cursoNombre);
      }
    }

    const mapaAusencias = new Map<string, AusenciaDocenteResumenItem[]>();
    const clavesAsistenciaDoc = new Set<string>();
    const mapaActas = new Map<string, number>();

    const obtenerMateriaYCursoDoc = (docenteObj: any, matPopulada?: any) => {
      const docId = String(docenteObj._id);
      const matPropia = matPopulada?.nombre_materia || '';
      const cursoPropio = matPopulada?.seccion_id?.curso_id?.nombre_curso || '';

      const materiasLista = mapaMateriasNombres.get(docId) || [];
      const cursosLista = mapaCursosDocente.get(docId) || [];
      const metaAsig = docenteObj.perfil_metadata?.asignatura || '';

      const materiaTexto =
        matPropia ||
        (materiasLista.length > 0 ? materiasLista.join(', ') : metaAsig || 'Sin materia asignada');
      const cursoTexto =
        cursoPropio || (cursosLista.length > 0 ? cursosLista.join(', ') : 'Sin curso asignado');

      return { materiaTexto, cursoTexto };
    };

    const mapaDocentesPorId = new Map<string, any>();
    for (const d of docentes as any[]) {
      mapaDocentesPorId.set(String(d._id), d);
    }

    // 1. AsistenciaDocente (Ausente, Licencia, Aprobada)
    for (const ad of asistenciasDoc as any[]) {
      const docId = String(ad.docente_id || '');
      const docenteObj = mapaDocentesPorId.get(docId);
      if (!docenteObj) continue;

      const fechaISO = ad.fecha ? new Date(ad.fecha).toISOString().split('T')[0] : '';
      clavesAsistenciaDoc.add(`${docId}|${fechaISO}`);

      const justificada = esInasistenciaDocenteJustificada(
        ad.estado || '',
        ad.motivo || '',
        ad.observacion || ''
      );
      const motivoParts = [ad.motivo, ad.observacion]
        .map((s) => String(s || '').trim())
        .filter(Boolean);
      const motivo =
        motivoParts.join(' — ') ||
        (ad.estado === 'Licencia'
          ? 'Licencia'
          : ad.estado === 'Aprobada'
          ? 'Inasistencia aprobada'
          : 'Ausente');

      const { materiaTexto, cursoTexto } = obtenerMateriaYCursoDoc(docenteObj);
      if (!mapaAusencias.has(docId)) mapaAusencias.set(docId, []);
      mapaAusencias.get(docId)!.push({
        id: `ad_${ad._id}`,
        fecha: fechaISO,
        motivo,
        justificada,
        materia: materiaTexto,
        curso: cursoTexto,
      });
    }

    // 2. Asistencia diaria del personal Docente (evitando duplicar las ya aprobadas desde AsistenciaDocente)
    for (const asis of asistenciasDiariasDoc as any[]) {
      const docId = String(asis.persona_id || '');
      const docenteObj = mapaDocentesPorId.get(docId);
      if (!docenteObj) continue;

      const fechaISO = asis.fecha ? new Date(asis.fecha).toISOString().split('T')[0] : '';
      const comentario = String(asis.comentario || '').trim();
      if (
        clavesAsistenciaDoc.has(`${docId}|${fechaISO}`) &&
        comentario.startsWith('Inasistencia aprobada por Dirección')
      ) {
        continue;
      }

      const justificada = esInasistenciaDocenteJustificada('Ausente', '', comentario);
      const motivo = comentario || 'Ausente sin motivo registrado';
      const { materiaTexto, cursoTexto } = obtenerMateriaYCursoDoc(docenteObj, asis.materia_id);

      if (!mapaAusencias.has(docId)) mapaAusencias.set(docId, []);
      mapaAusencias.get(docId)!.push({
        id: `as_${asis._id}`,
        fecha: fechaISO,
        motivo,
        justificada,
        materia: materiaTexto,
        curso: cursoTexto,
      });
    }

    // 3. RegistroDocente (inasistencias y actas)
    for (const reg of registrosDoc as any[]) {
      const docId = String(reg.docente_id || '');
      const docenteObj = mapaDocentesPorId.get(docId);
      if (!docenteObj) continue;

      if (reg.tipo === 'acta') {
        mapaActas.set(docId, (mapaActas.get(docId) || 0) + 1);
      } else if (reg.tipo === 'inasistencia') {
        const fechaISO = reg.fecha ? new Date(reg.fecha).toISOString().split('T')[0] : '';
        const obs = String(reg.motivo_observacion || '').trim();
        const justificada = esInasistenciaDocenteJustificada('Ausente', '', obs);
        const { materiaTexto, cursoTexto } = obtenerMateriaYCursoDoc(docenteObj);

        if (!mapaAusencias.has(docId)) mapaAusencias.set(docId, []);
        mapaAusencias.get(docId)!.push({
          id: `rd_${reg._id}`,
          fecha: fechaISO,
          motivo: obs || 'Inasistencia registrada',
          justificada,
          materia: materiaTexto,
          curso: cursoTexto,
        });
      }
    }

    res.json(
      docentes.map((d: any) => {
        const docId = String(d._id);
        const ausencias = (mapaAusencias.get(docId) || []).sort((a, b) =>
          b.fecha.localeCompare(a.fecha)
        );
        const just = ausencias.filter((a) => a.justificada).length;
        const injust = ausencias.length - just;

        return formatearDocenteAbm(d, mapaMaterias.get(docId) || [], {
          materiasNombres: mapaMateriasNombres.get(docId) || [],
          cursosAsignados: mapaCursosDocente.get(docId) || [],
          cantInasistenciasJustificadas: just,
          cantInasistenciasInjustificadas: injust,
          cantActas: mapaActas.get(docId) || 0,
          ausenciasDetalle: ausencias,
        });
      })
    );
  } catch (error: any) {
    console.error('❌ Error al listar docentes ABM:', error);
    res.status(500).json({ error: 'Error al listar docentes.', detalle: error.message });
  }
}

/**
 * @función crearDocenteAbm
 * @descripción Da de alta un nuevo docente (roles autorizados: No Docente, Director y Admin).
 * @reglaDeNegocio Solo el rol Director puede crear o establecer estado Inactivo; para No Docente siempre inicia Activo.
 */
export async function crearDocenteAbm(req: AuthRequest, res: Response): Promise<void> {
  try {
    const {
      legajo,
      dni,
      apellido,
      nombre,
      area_materia,
      categoria,
      fecha_inicio,
      fecha_fin,
      telefono,
      direccion,
      turno,
      email,
      estado,
    } = req.body;

    const nomCheck = validarTexto(nombre, 'nombre', { obligatorio: true, minLen: 1, maxLen: 120 });
    if (!nomCheck.ok) {
      res.status(400).json({ error: nomCheck.error });
      return;
    }
    const apeCheck = validarTexto(apellido, 'apellido', { obligatorio: true, minLen: 1, maxLen: 120 });
    if (!apeCheck.ok) {
      res.status(400).json({ error: apeCheck.error });
      return;
    }
    const dniCheck = validarDni(dni, true);
    if (!dniCheck.ok) {
      res.status(400).json({ error: dniCheck.error });
      return;
    }
    const dniLimpio = dniCheck.value!;

    const catCheck = validarEnum(categoria, CATEGORIAS_DOCENTE_VALIDAS, 'categoría docente', {
      defaultValor: 'Titular',
    });
    if (!catCheck.ok) {
      res.status(400).json({ error: catCheck.error });
      return;
    }
    const turnoCheck = validarEnum(turno, TURNOS_INSTITUCIONALES, 'turno', {
      defaultValor: 'Mañana',
    });
    if (!turnoCheck.ok) {
      res.status(400).json({ error: turnoCheck.error });
      return;
    }
    const estadoCheck = validarEnum(estado, ESTADOS_ACTIVO_INACTIVO, 'estado', {
      defaultValor: 'Activo',
    });
    if (!estadoCheck.ok) {
      res.status(400).json({ error: estadoCheck.error });
      return;
    }
    const emailCheck = validarEmailOpcional(email);
    if (!emailCheck.ok) {
      res.status(400).json({ error: emailCheck.error });
      return;
    }
    const fiCheck = validarFechaStringYYYYMMDD(fecha_inicio, 'fecha de inicio');
    if (!fiCheck.ok) {
      res.status(400).json({ error: fiCheck.error });
      return;
    }
    const ffCheck = validarFechaStringYYYYMMDD(fecha_fin, 'fecha de finalización');
    if (!ffCheck.ok) {
      res.status(400).json({ error: ffCheck.error });
      return;
    }
    const fechaInicioFinal = fiCheck.value || new Date().toISOString().split('T')[0];
    const fechaFinFinal = ffCheck.value || '';
    if (fechaInicioFinal && fechaFinFinal && fechaFinFinal < fechaInicioFinal) {
      res.status(400).json({ error: 'La fecha de finalización no puede ser anterior a la fecha de inicio.' });
      return;
    }

    const legCheck = validarTexto(legajo, 'legajo', { maxLen: 40 });
    const areaCheck = validarTexto(area_materia, 'área o materia', { maxLen: 150 });
    const telCheck = validarTexto(telefono, 'teléfono', { maxLen: 60 });
    const dirCheck = validarTexto(direccion, 'dirección', { maxLen: 160 });
    for (const chk of [legCheck, areaCheck, telCheck, dirCheck]) {
      if (!chk.ok) {
        res.status(400).json({ error: chk.error });
        return;
      }
    }

    const existente = await User.findOne({ dni: dniLimpio });
    if (existente) {
      res.status(409).json({ error: `Ya existe un usuario registrado con el DNI ${dniLimpio}.` });
      return;
    }

    const esDirector = req.usuario?.rol === 'Director';
    if (estadoCheck.value === 'Inactivo' && !esDirector) {
      res.status(403).json({
        error: 'Solo el rol Directivo está autorizado para inactivar o dar de baja a un docente.',
      });
      return;
    }

    const legajoFinal = legCheck.value ? legCheck.value.toUpperCase() : `DOC-${dniLimpio.slice(-4)}`;
    const categoriaFinal = catCheck.value!;
    const turnoFinal = turnoCheck.value!;
    const areaFinal = areaCheck.value || '';
    const telFinal = telCheck.value || '';
    const dirFinal = dirCheck.value || '';

    const emailBase = `${nomCheck.value}.${apeCheck.value}.${dniLimpio.slice(-3)}`
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9.]/g, '');
    const emailFinal = emailCheck.value ? emailCheck.value.toLowerCase() : `${emailBase}@josepena.edu.ar`;

    const passwordHash = await bcrypt.hash('Docente123!', 10);
    const estadoDocFinal = esDirector && estadoCheck.value === 'Inactivo' ? 'Inactivo' : 'Activo';

    const nuevoDocente = await User.create({
      dni: dniLimpio,
      nombre: nomCheck.value!,
      apellido: apeCheck.value!,
      rol: 'Docente',
      estado: estadoDocFinal,
      activo: estadoDocFinal !== 'Inactivo',
      permisos: ['REGISTRAR_NOTAS', 'VER_ALUMNOS'],
      curso_id: null,
      seccion_id: null,
      turno: turnoFinal,
      passwordHash,
      perfil_metadata: {
        dni: dniLimpio,
        legajo: legajoFinal,
        cargo: 'Docente',
        categoria: categoriaFinal,
        asignatura: areaFinal,
        fecha_inicio: fechaInicioFinal,
        fecha_fin: fechaFinFinal,
        telefono: telFinal,
        celular: telFinal,
        direccion: dirFinal,
        ciudad: 'Córdoba',
        localidad: 'Córdoba',
        turno: turnoFinal,
        email: emailFinal,
        titulo: 'Profesor de Nivel Secundario',
      },
    });

    await registrarAuditoria({
      categoria: 'usuario_vinculo',
      accion: 'Alta de Docente',
      entidad: 'User',
      entidadId: nuevoDocente._id,
      actor: req.usuario,
      objetivo: {
        apellido: nuevoDocente.apellido,
        nombre: nuevoDocente.nombre,
        dni: nuevoDocente.dni,
        rol: 'Docente',
      },
      detalle: `Legajo: ${legajoFinal} · Categoría: ${categoriaFinal} · Área: ${areaFinal || '-'} · Turno: ${turnoFinal}`,
      metadata: { legajo: legajoFinal, categoria: categoriaFinal, turno: turnoFinal },
    });

    res.status(201).json(formatearDocenteAbm(nuevoDocente, []));
  } catch (error: any) {
    console.error('❌ Error al crear docente ABM:', error);
    res.status(500).json({ error: 'Error al registrar el docente.', detalle: error.message });
  }
}

/**
 * @función actualizarDocenteAbm
 * @descripción Modifica los datos de un docente (roles: No Docente, Director, Admin).
 * @reglaDeNegocio Solo el rol Director puede modificar el campo estado (inactivar o reactivar).
 */
export async function actualizarDocenteAbm(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { id } = req.params;
    const idCheck = validarObjectId(id, 'ID de docente', true);
    if (!idCheck.ok) {
      res.status(400).json({ error: idCheck.error });
      return;
    }

    const docente: any = await User.findOne({ _id: idCheck.value, rol: 'Docente' });
    if (!docente) {
      res.status(404).json({ error: 'Docente no encontrado.' });
      return;
    }

    const {
      legajo,
      dni,
      apellido,
      nombre,
      area_materia,
      categoria,
      fecha_inicio,
      fecha_fin,
      telefono,
      direccion,
      turno,
      email,
      estado,
    } = req.body;

    const esDirector = req.usuario?.rol === 'Director';
    const estadoPrevio = docente.estado;

    const estadoCheck = validarEnum(estado, ESTADOS_ACTIVO_INACTIVO, 'estado');
    if (!estadoCheck.ok) {
      res.status(400).json({ error: estadoCheck.error });
      return;
    }

    if (estadoCheck.value && estadoCheck.value !== docente.estado) {
      if (!esDirector) {
        res.status(403).json({
          error: 'Solo el rol Directivo está autorizado para inactivar o dar de baja a un docente.',
        });
        return;
      }
      docente.estado = estadoCheck.value;
    }

    if (dni !== undefined) {
      const dniCheck = validarDni(dni, true);
      if (!dniCheck.ok) {
        res.status(400).json({ error: dniCheck.error });
        return;
      }
      const dniNuevo = dniCheck.value!;
      if (dniNuevo !== docente.dni) {
        const duplicado = await User.findOne({ dni: dniNuevo, _id: { $ne: docente._id } });
        if (duplicado) {
          res.status(409).json({ error: `El DNI ${dniNuevo} ya pertenece a otro usuario.` });
          return;
        }
        docente.dni = dniNuevo;
      }
    }

    if (nombre !== undefined) {
      const nomCheck = validarTexto(nombre, 'nombre', { obligatorio: true, minLen: 1, maxLen: 120 });
      if (!nomCheck.ok) {
        res.status(400).json({ error: nomCheck.error });
        return;
      }
      docente.nombre = nomCheck.value!;
    }
    if (apellido !== undefined) {
      const apeCheck = validarTexto(apellido, 'apellido', { obligatorio: true, minLen: 1, maxLen: 120 });
      if (!apeCheck.ok) {
        res.status(400).json({ error: apeCheck.error });
        return;
      }
      docente.apellido = apeCheck.value!;
    }

    const turnoCheck = validarEnum(turno, TURNOS_INSTITUCIONALES, 'turno');
    if (!turnoCheck.ok) {
      res.status(400).json({ error: turnoCheck.error });
      return;
    }
    if (turnoCheck.value) {
      docente.turno = turnoCheck.value;
    }

    const catCheck = validarEnum(categoria, CATEGORIAS_DOCENTE_VALIDAS, 'categoría docente');
    if (!catCheck.ok) {
      res.status(400).json({ error: catCheck.error });
      return;
    }

    const emailCheck = validarEmailOpcional(email);
    if (!emailCheck.ok) {
      res.status(400).json({ error: emailCheck.error });
      return;
    }

    const fiCheck = validarFechaStringYYYYMMDD(fecha_inicio, 'fecha de inicio');
    if (!fiCheck.ok) {
      res.status(400).json({ error: fiCheck.error });
      return;
    }
    const ffCheck = validarFechaStringYYYYMMDD(fecha_fin, 'fecha de finalización');
    if (!ffCheck.ok) {
      res.status(400).json({ error: ffCheck.error });
      return;
    }

    const metaActual = { ...(docente.perfil_metadata || {}) };
    metaActual.dni = docente.dni;
    metaActual.cargo = 'Docente';
    metaActual.ciudad = metaActual.ciudad || 'Córdoba';
    metaActual.localidad = metaActual.localidad || 'Córdoba';
    metaActual.turno = docente.turno || metaActual.turno || 'Mañana';

    if (legajo !== undefined) {
      const legCheck = validarTexto(legajo, 'legajo', { maxLen: 40 });
      if (!legCheck.ok) {
        res.status(400).json({ error: legCheck.error });
        return;
      }
      if (legCheck.value) metaActual.legajo = legCheck.value.toUpperCase();
    }
    if (area_materia !== undefined) {
      const areaCheck = validarTexto(area_materia, 'área o materia', { maxLen: 150 });
      if (!areaCheck.ok) {
        res.status(400).json({ error: areaCheck.error });
        return;
      }
      metaActual.asignatura = areaCheck.value || '';
    }
    if (catCheck.value) {
      metaActual.categoria = catCheck.value;
    }
    if (fecha_inicio !== undefined) {
      metaActual.fecha_inicio = fiCheck.value || '';
    }
    if (fecha_fin !== undefined) {
      metaActual.fecha_fin = ffCheck.value || '';
    }
    if (metaActual.fecha_inicio && metaActual.fecha_fin && metaActual.fecha_fin < metaActual.fecha_inicio) {
      res.status(400).json({ error: 'La fecha de finalización no puede ser anterior a la fecha de inicio.' });
      return;
    }
    if (telefono !== undefined) {
      const telCheck = validarTexto(telefono, 'teléfono', { maxLen: 60 });
      if (!telCheck.ok) {
        res.status(400).json({ error: telCheck.error });
        return;
      }
      metaActual.telefono = telCheck.value || '';
      metaActual.celular = telCheck.value || '';
    }
    if (direccion !== undefined) {
      const dirCheck = validarTexto(direccion, 'dirección', { maxLen: 160 });
      if (!dirCheck.ok) {
        res.status(400).json({ error: dirCheck.error });
        return;
      }
      metaActual.direccion = dirCheck.value || '';
    }
    if (email !== undefined && emailCheck.value) {
      metaActual.email = emailCheck.value.toLowerCase();
    }

    docente.perfil_metadata = metaActual;
    docente.markModified('perfil_metadata');
    await docente.save();

    const materias = await Materia.find({ docente_id: docente._id }).populate({
      path: 'seccion_id',
      select: 'nombre_seccion',
      populate: { path: 'curso_id', select: 'nombre_curso' },
    });
    const nombresMaterias = materias.map((m: any) =>
      m.seccion_id?.curso_id?.nombre_curso
        ? `${m.nombre_materia} (${m.seccion_id.curso_id.nombre_curso} ${m.seccion_id.nombre_seccion || ''})`
        : m.nombre_materia
    );

    const huboBajaLogica = docente.estado === 'Inactivo' && estadoPrevio !== 'Inactivo';
    await registrarAuditoria({
      categoria: 'usuario_vinculo',
      accion: huboBajaLogica ? 'Baja lógica de Docente por Director' : 'Edición de Docente',
      entidad: 'User',
      entidadId: docente._id,
      actor: req.usuario,
      objetivo: {
        apellido: docente.apellido,
        nombre: docente.nombre,
        dni: docente.dni,
        rol: 'Docente',
      },
      detalle: huboBajaLogica
        ? 'Baja lógica aplicada (estado: Inactivo / activo: false)'
        : `Estado: ${docente.estado} · Turno: ${docente.turno || 'Mañana'}`,
      metadata: {
        estado: docente.estado,
        ...(huboBajaLogica ? { activo: false } : {}),
      },
    });

    res.json(formatearDocenteAbm(docente, nombresMaterias));
  } catch (error: any) {
    console.error('❌ Error al modificar docente ABM:', error);
    res.status(500).json({ error: 'Error al modificar los datos del docente.', detalle: error.message });
  }
}

/**
 * @función eliminarDocenteAbm
 * @descripción Da de baja lógica (Inactivo) o elimina definitivamente (?modo=permanente) a un docente.
 * @reglaDeNegocio Operación permitida EXCLUSIVAMENTE para el rol Directivo (Director).
 */
export async function eliminarDocenteAbm(req: AuthRequest, res: Response): Promise<void> {
  try {
    if (req.usuario?.rol !== 'Director') {
      res.status(403).json({
        error: 'Solo el rol Directivo está autorizado para inactivar o dar de baja a un docente.',
      });
      return;
    }

    const { id } = req.params;
    const idCheck = validarObjectId(id, 'ID de docente', true);
    if (!idCheck.ok) {
      res.status(400).json({ error: idCheck.error });
      return;
    }
    const { modo } = req.query;

    const docente = await User.findOne({ _id: idCheck.value, rol: 'Docente' });
    if (!docente) {
      res.status(404).json({ error: 'Docente no encontrado.' });
      return;
    }

    if (modo === 'permanente') {
      await User.findByIdAndDelete(idCheck.value);
      await registrarAuditoria({
        categoria: 'usuario_vinculo',
        accion: 'Eliminación definitiva de Docente por Director',
        entidad: 'User',
        entidadId: idCheck.value,
        actor: req.usuario,
        objetivo: {
          apellido: docente.apellido,
          nombre: docente.nombre,
          dni: docente.dni,
          rol: 'Docente',
        },
        detalle: 'Docente eliminado definitivamente del sistema',
      });
      res.json({ mensaje: 'Docente eliminado definitivamente del sistema.' });
      return;
    }

    docente.estado = 'Inactivo';
    docente.activo = false;
    docente.fecha_baja = new Date();
    await docente.save();

    await registrarAuditoria({
      categoria: 'usuario_vinculo',
      accion: 'Baja lógica de Docente por Director',
      entidad: 'User',
      entidadId: docente._id,
      actor: req.usuario,
      objetivo: {
        apellido: docente.apellido,
        nombre: docente.nombre,
        dni: docente.dni,
        rol: 'Docente',
      },
      detalle: 'Baja lógica aplicada (estado: Inactivo / activo: false)',
      metadata: { activo: false, estado: 'Inactivo', rol: 'Docente' },
    });

    res.json({ mensaje: 'Docente dado de baja (estado Inactivo).', estado: 'Inactivo' });
  } catch (error: any) {
    console.error('❌ Error al dar de baja docente:', error);
    res.status(500).json({ error: 'Error al dar de baja el docente.', detalle: error.message });
  }
}

/**
 * Formatea un documento User (No Docente) con las columnas del archivo Base_NoDocente_30_usuarios.pdf.
 */
function formatearNoDocenteAbm(u: any, fallbackNumero = 0) {
  const meta = u.perfil_metadata || {};
  const emailDefault = `${u.nombre || ''}.${u.apellido || ''}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9.]/g, '');

  return {
    _id: String(u._id),
    numero:
      meta.numero_orden !== undefined && meta.numero_orden !== null && meta.numero_orden !== ''
        ? Number(meta.numero_orden)
        : fallbackNumero,
    area_usuario: meta.area_usuario || meta.cargo || 'Secretaría',
    cargo_sector: meta.cargo_sector || meta.asignatura || 'Administración General',
    nombre: u.nombre || '',
    apellido: u.apellido || '',
    dni: u.dni || '',
    telefono: meta.telefono || meta.celular || meta.contacto || '',
    email: meta.email || (emailDefault ? `${emailDefault}@josepena.edu.ar` : ''),
    estado: (u.estado || 'Activo') as 'Activo' | 'Inactivo',
    turno: u.turno || meta.turno || 'Mañana',
    legajo: meta.legajo || `NOD-${String(u.dni || '').slice(-4)}`,
    fecha_inicio:
      meta.fecha_inicio ||
      (u.createdAt ? new Date(u.createdAt).toISOString().split('T')[0] : ''),
    createdAt: u.createdAt ? new Date(u.createdAt).toISOString().split('T')[0] : '',
  };
}

/**
 * @función listarNoDocentesAbm
 * @descripción Lista todos los usuarios No Docentes ordenados por número de registro y apellido/nombre.
 */
export async function listarNoDocentesAbm(_req: AuthRequest, res: Response): Promise<void> {
  try {
    const noDocentes = await User.find({ rol: 'No Docente' })
      .select('-passwordHash')
      .sort({ 'perfil_metadata.numero_orden': 1, apellido: 1, nombre: 1 });

    // Numerar secuencialmente si algún usuario base previo no tenía numero_orden
    let maxNum = noDocentes.reduce((max, u: any) => {
      const n = Number(u.perfil_metadata?.numero_orden || 0);
      return n > max ? n : max;
    }, 0);

    const formateados = noDocentes.map((u: any) => {
      const tieneNumero =
        u.perfil_metadata?.numero_orden !== undefined &&
        u.perfil_metadata?.numero_orden !== null &&
        u.perfil_metadata?.numero_orden !== '';
      const num = tieneNumero ? Number(u.perfil_metadata.numero_orden) : ++maxNum;
      return formatearNoDocenteAbm(u, num);
    });

    formateados.sort((a, b) => a.numero - b.numero);
    res.json(formateados);
  } catch (error: any) {
    console.error('❌ Error al listar no docentes ABM:', error);
    res.status(500).json({ error: 'Error al listar personal No Docente.', detalle: error.message });
  }
}

/**
 * @función crearNoDocenteAbm
 * @descripción Da de alta un nuevo usuario No Docente (roles autorizados: No Docente, Director, Admin).
 * @reglaDeNegocio Solo el rol Director puede establecer estado Inactivo; para No Docente siempre inicia Activo.
 */
export async function crearNoDocenteAbm(req: AuthRequest, res: Response): Promise<void> {
  try {
    const {
      numero,
      area_usuario,
      cargo_sector,
      nombre,
      apellido,
      dni,
      telefono,
      email,
      estado,
      turno,
    } = req.body;

    const nomCheck = validarTexto(nombre, 'nombre', { obligatorio: true, minLen: 1, maxLen: 120 });
    if (!nomCheck.ok) {
      res.status(400).json({ error: nomCheck.error });
      return;
    }
    const apeCheck = validarTexto(apellido, 'apellido', { obligatorio: true, minLen: 1, maxLen: 120 });
    if (!apeCheck.ok) {
      res.status(400).json({ error: apeCheck.error });
      return;
    }
    const dniCheck = validarDni(dni, true);
    if (!dniCheck.ok) {
      res.status(400).json({ error: dniCheck.error });
      return;
    }
    const dniLimpio = dniCheck.value!;

    const turnoCheck = validarEnum(turno, TURNOS_INSTITUCIONALES, 'turno', {
      defaultValor: 'Mañana',
    });
    if (!turnoCheck.ok) {
      res.status(400).json({ error: turnoCheck.error });
      return;
    }
    const estadoCheck = validarEnum(estado, ESTADOS_ACTIVO_INACTIVO, 'estado', {
      defaultValor: 'Activo',
    });
    if (!estadoCheck.ok) {
      res.status(400).json({ error: estadoCheck.error });
      return;
    }
    const emailCheck = validarEmailOpcional(email);
    if (!emailCheck.ok) {
      res.status(400).json({ error: emailCheck.error });
      return;
    }

    let numeroFinal: number;
    if (numero !== undefined && numero !== null && String(numero).trim() !== '') {
      const numCheck = validarDecimalEnRango(numero, 1, 999999, 'número de registro', { maxDecimales: 0 });
      if (!numCheck.ok) {
        res.status(400).json({ error: numCheck.error });
        return;
      }
      numeroFinal = Math.trunc(numCheck.value!);
    } else {
      const existentesCount = await User.countDocuments({ rol: 'No Docente' });
      numeroFinal = existentesCount + 1;
    }

    const areaCheck = validarTexto(area_usuario, 'área de usuario', { maxLen: 100, defaultValor: 'Secretaría' });
    const sectorCheck = validarTexto(cargo_sector, 'cargo o sector', {
      maxLen: 100,
      defaultValor: 'Administración General',
    });
    const telCheck = validarTexto(telefono, 'teléfono', { maxLen: 60 });
    for (const chk of [areaCheck, sectorCheck, telCheck]) {
      if (!chk.ok) {
        res.status(400).json({ error: chk.error });
        return;
      }
    }

    const existente = await User.findOne({ dni: dniLimpio });
    if (existente) {
      res.status(409).json({ error: `Ya existe un usuario registrado con el DNI ${dniLimpio}.` });
      return;
    }

    const esDirector = req.usuario?.rol === 'Director';
    if (estadoCheck.value === 'Inactivo' && !esDirector) {
      res.status(403).json({
        error: 'Solo el rol Directivo está autorizado para inactivar o dar de baja a un usuario No Docente.',
      });
      return;
    }

    const areaFinal = areaCheck.value || 'Secretaría';
    const sectorFinal = sectorCheck.value || 'Administración General';
    const turnoFinal = turnoCheck.value!;
    const telFinal = telCheck.value || '';

    const emailBase = `${nomCheck.value}.${apeCheck.value}.${dniLimpio.slice(-2)}`
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9.]/g, '');
    const emailFinal = emailCheck.value ? emailCheck.value.toLowerCase() : `${emailBase}@example.com`;

    const passwordHash = await bcrypt.hash('NoDoc123!', 10);
    const estadoFinal = esDirector && estadoCheck.value === 'Inactivo' ? 'Inactivo' : 'Activo';

    const nuevoNoDocente = await User.create({
      dni: dniLimpio,
      nombre: nomCheck.value!,
      apellido: apeCheck.value!,
      rol: 'No Docente',
      estado: estadoFinal,
      activo: estadoFinal !== 'Inactivo',
      permisos: ['ASISTENCIA', 'SANCIONES', 'PROGRAMAS'],
      curso_id: null,
      seccion_id: null,
      turno: turnoFinal,
      passwordHash,
      perfil_metadata: {
        numero_orden: numeroFinal,
        dni: dniLimpio,
        legajo: `NOD-${String(numeroFinal).padStart(4, '0')}`,
        cargo: areaFinal,
        area_usuario: areaFinal,
        cargo_sector: sectorFinal,
        asignatura: sectorFinal,
        telefono: telFinal,
        celular: telFinal,
        email: emailFinal,
        turno: turnoFinal,
        direccion: 'Av. Colón 500',
        ciudad: 'Córdoba',
        localidad: 'Córdoba',
        fecha_inicio: new Date().toISOString().split('T')[0],
        fecha_fin: '',
      },
    });

    await registrarAuditoria({
      categoria: 'usuario_vinculo',
      accion: 'Alta de usuario No Docente',
      entidad: 'User',
      entidadId: nuevoNoDocente._id,
      actor: req.usuario,
      objetivo: {
        apellido: nuevoNoDocente.apellido,
        nombre: nuevoNoDocente.nombre,
        dni: nuevoNoDocente.dni,
        rol: 'No Docente',
      },
      detalle: `Área: ${areaFinal} · Sector: ${sectorFinal} · Turno: ${turnoFinal}`,
      metadata: { area_usuario: areaFinal, cargo_sector: sectorFinal, turno: turnoFinal },
    });

    res.status(201).json(formatearNoDocenteAbm(nuevoNoDocente, numeroFinal));
  } catch (error: any) {
    console.error('❌ Error al crear No Docente ABM:', error);
    res.status(500).json({ error: 'Error al registrar el agente No Docente.', detalle: error.message });
  }
}

/**
 * @función actualizarNoDocenteAbm
 * @descripción Modifica los datos de un usuario No Docente (roles: No Docente, Director, Admin).
 * @reglaDeNegocio Solo el rol Director puede modificar el estado (inactivar / reactivar).
 */
export async function actualizarNoDocenteAbm(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { id } = req.params;
    const idCheck = validarObjectId(id, 'ID de agente No Docente', true);
    if (!idCheck.ok) {
      res.status(400).json({ error: idCheck.error });
      return;
    }

    const agente: any = await User.findOne({ _id: idCheck.value, rol: 'No Docente' });
    if (!agente) {
      res.status(404).json({ error: 'Agente No Docente no encontrado.' });
      return;
    }

    const {
      numero,
      area_usuario,
      cargo_sector,
      nombre,
      apellido,
      dni,
      telefono,
      email,
      estado,
      turno,
    } = req.body;

    const esDirector = req.usuario?.rol === 'Director';
    const estadoPrevio = agente.estado;

    const estadoCheck = validarEnum(estado, ESTADOS_ACTIVO_INACTIVO, 'estado');
    if (!estadoCheck.ok) {
      res.status(400).json({ error: estadoCheck.error });
      return;
    }

    if (estadoCheck.value && estadoCheck.value !== agente.estado) {
      if (!esDirector) {
        res.status(403).json({
          error: 'Solo el rol Directivo está autorizado para inactivar o dar de baja a un usuario No Docente.',
        });
        return;
      }
      agente.estado = estadoCheck.value;
    }

    if (dni !== undefined) {
      const dniCheck = validarDni(dni, true);
      if (!dniCheck.ok) {
        res.status(400).json({ error: dniCheck.error });
        return;
      }
      const dniNuevo = dniCheck.value!;
      if (dniNuevo !== agente.dni) {
        const duplicado = await User.findOne({ dni: dniNuevo, _id: { $ne: agente._id } });
        if (duplicado) {
          res.status(409).json({ error: `El DNI ${dniNuevo} ya pertenece a otro usuario.` });
          return;
        }
        agente.dni = dniNuevo;
      }
    }

    if (nombre !== undefined) {
      const nomCheck = validarTexto(nombre, 'nombre', { obligatorio: true, minLen: 1, maxLen: 120 });
      if (!nomCheck.ok) {
        res.status(400).json({ error: nomCheck.error });
        return;
      }
      agente.nombre = nomCheck.value!;
    }
    if (apellido !== undefined) {
      const apeCheck = validarTexto(apellido, 'apellido', { obligatorio: true, minLen: 1, maxLen: 120 });
      if (!apeCheck.ok) {
        res.status(400).json({ error: apeCheck.error });
        return;
      }
      agente.apellido = apeCheck.value!;
    }

    const turnoCheck = validarEnum(turno, TURNOS_INSTITUCIONALES, 'turno');
    if (!turnoCheck.ok) {
      res.status(400).json({ error: turnoCheck.error });
      return;
    }
    if (turnoCheck.value) {
      agente.turno = turnoCheck.value;
    }

    const emailCheck = validarEmailOpcional(email);
    if (!emailCheck.ok) {
      res.status(400).json({ error: emailCheck.error });
      return;
    }

    const metaActual = { ...(agente.perfil_metadata || {}) };
    metaActual.dni = agente.dni;
    metaActual.turno = agente.turno || metaActual.turno || 'Mañana';
    metaActual.ciudad = metaActual.ciudad || 'Córdoba';
    metaActual.localidad = metaActual.localidad || 'Córdoba';

    if (numero !== undefined && numero !== null && String(numero).trim() !== '') {
      const numCheck = validarDecimalEnRango(numero, 1, 999999, 'número de registro', { maxDecimales: 0 });
      if (!numCheck.ok) {
        res.status(400).json({ error: numCheck.error });
        return;
      }
      metaActual.numero_orden = Math.trunc(numCheck.value!);
    }
    if (area_usuario !== undefined) {
      const areaCheck = validarTexto(area_usuario, 'área de usuario', { maxLen: 100 });
      if (!areaCheck.ok) {
        res.status(400).json({ error: areaCheck.error });
        return;
      }
      if (areaCheck.value) {
        metaActual.area_usuario = areaCheck.value;
        metaActual.cargo = areaCheck.value;
      }
    }
    if (cargo_sector !== undefined) {
      const sectorCheck = validarTexto(cargo_sector, 'cargo o sector', { maxLen: 100 });
      if (!sectorCheck.ok) {
        res.status(400).json({ error: sectorCheck.error });
        return;
      }
      if (sectorCheck.value) {
        metaActual.cargo_sector = sectorCheck.value;
        metaActual.asignatura = sectorCheck.value;
      }
    }
    if (telefono !== undefined) {
      const telCheck = validarTexto(telefono, 'teléfono', { maxLen: 60 });
      if (!telCheck.ok) {
        res.status(400).json({ error: telCheck.error });
        return;
      }
      metaActual.telefono = telCheck.value || '';
      metaActual.celular = telCheck.value || '';
    }
    if (email !== undefined && emailCheck.value) {
      metaActual.email = emailCheck.value.toLowerCase();
    }

    agente.perfil_metadata = metaActual;
    agente.markModified('perfil_metadata');
    await agente.save();

    const huboBajaLogica = agente.estado === 'Inactivo' && estadoPrevio !== 'Inactivo';
    await registrarAuditoria({
      categoria: 'usuario_vinculo',
      accion: huboBajaLogica ? 'Baja lógica de No Docente por Director' : 'Edición de No Docente',
      entidad: 'User',
      entidadId: agente._id,
      actor: req.usuario,
      objetivo: {
        apellido: agente.apellido,
        nombre: agente.nombre,
        dni: agente.dni,
        rol: 'No Docente',
      },
      detalle: huboBajaLogica
        ? 'Baja lógica aplicada (estado: Inactivo / activo: false)'
        : `Estado: ${agente.estado} · Área: ${metaActual.area_usuario || '-'}`,
      metadata: {
        estado: agente.estado,
        ...(huboBajaLogica ? { activo: false } : {}),
      },
    });

    res.json(formatearNoDocenteAbm(agente, Number(metaActual.numero_orden || 0)));
  } catch (error: any) {
    console.error('❌ Error al modificar No Docente ABM:', error);
    res.status(500).json({ error: 'Error al modificar el agente No Docente.', detalle: error.message });
  }
}

/**
 * @función eliminarNoDocenteAbm
 * @descripción Da de baja lógica (Inactivo) o elimina definitivamente (?modo=permanente) a un No Docente.
 * @reglaDeNegocio Operación permitida EXCLUSIVAMENTE para el rol Directivo (Director).
 */
export async function eliminarNoDocenteAbm(req: AuthRequest, res: Response): Promise<void> {
  try {
    if (req.usuario?.rol !== 'Director') {
      res.status(403).json({
        error: 'Solo el rol Directivo está autorizado para inactivar o dar de baja a un usuario No Docente.',
      });
      return;
    }

    const { id } = req.params;
    const idCheck = validarObjectId(id, 'ID de agente No Docente', true);
    if (!idCheck.ok) {
      res.status(400).json({ error: idCheck.error });
      return;
    }
    const { modo } = req.query;

    const agente = await User.findOne({ _id: idCheck.value, rol: 'No Docente' });
    if (!agente) {
      res.status(404).json({ error: 'Agente No Docente no encontrado.' });
      return;
    }

    if (modo === 'permanente') {
      await User.findByIdAndDelete(idCheck.value);
      await registrarAuditoria({
        categoria: 'usuario_vinculo',
        accion: 'Eliminación definitiva de No Docente por Director',
        entidad: 'User',
        entidadId: idCheck.value,
        actor: req.usuario,
        objetivo: {
          apellido: agente.apellido,
          nombre: agente.nombre,
          dni: agente.dni,
          rol: 'No Docente',
        },
        detalle: 'Agente No Docente eliminado definitivamente del sistema',
      });
      res.json({ mensaje: 'Agente No Docente eliminado definitivamente del sistema.' });
      return;
    }

    agente.estado = 'Inactivo';
    agente.activo = false;
    agente.fecha_baja = new Date();
    await agente.save();

    await registrarAuditoria({
      categoria: 'usuario_vinculo',
      accion: 'Baja lógica de No Docente por Director',
      entidad: 'User',
      entidadId: agente._id,
      actor: req.usuario,
      objetivo: {
        apellido: agente.apellido,
        nombre: agente.nombre,
        dni: agente.dni,
        rol: 'No Docente',
      },
      detalle: 'Baja lógica aplicada (estado: Inactivo / activo: false)',
      metadata: { activo: false, estado: 'Inactivo', rol: 'No Docente' },
    });

    res.json({ mensaje: 'Agente No Docente dado de baja (estado Inactivo).', estado: 'Inactivo' });
  } catch (error: any) {
    console.error('❌ Error al dar de baja No Docente:', error);
    res.status(500).json({ error: 'Error al dar de baja el agente No Docente.', detalle: error.message });
  }
}

function formatearPadreAbm(u: any, parentescosDelPadre: any[] = []) {
  const meta = u.perfil_metadata || {};
  const alumnosAsignados = parentescosDelPadre
    .filter((rel) => rel.alumno_id && typeof rel.alumno_id === 'object')
    .map((rel) => {
      const a = rel.alumno_id;
      const aMeta = a.perfil_metadata || {};
      const cursoNombre =
        a.curso_id?.nombre_curso ||
        a.seccion_id?.curso_id?.nombre_curso ||
        aMeta.curso ||
        '';
      const seccionNombre = a.seccion_id?.nombre_seccion || aMeta.division || aMeta.seccion || '';
      return {
        _id: String(a._id),
        dni: a.dni || '',
        apellido: a.apellido || '',
        nombre: a.nombre || '',
        curso: cursoNombre,
        division: seccionNombre,
        tipo_vinculo: rel.tipo_vinculo || 'Padre',
      };
    })
    .sort((x, y) => `${x.apellido} ${x.nombre}`.localeCompare(`${y.apellido} ${y.nombre}`, 'es'));

  return {
    _id: String(u._id),
    apellido: u.apellido || '',
    nombre: u.nombre || '',
    dni: u.dni || '',
    direccion: meta.direccion || '',
    localidad: meta.localidad || meta.ciudad || '',
    telefono: meta.telefono || meta.celular || '',
    email: meta.email || '',
    estado: (u.estado || 'Activo') as 'Activo' | 'Inactivo',
    alumnos_asignados: alumnosAsignados,
    alumnos_dnis: alumnosAsignados.map((a) => a.dni),
    createdAt: u.createdAt ? new Date(u.createdAt).toISOString().split('T')[0] : '',
  };
}

/**
 * @función listarPadresAbm
 * @descripción Lista todos los usuarios con rol Padre/Tutor junto con los alumnos asignados (asociación por DNI).
 */
export async function listarPadresAbm(_req: AuthRequest, res: Response): Promise<void> {
  try {
    const [padres, parentescos] = await Promise.all([
      User.find({ rol: 'Padre' }).select('-passwordHash').sort({ apellido: 1, nombre: 1 }),
      Parentesco.find({})
        .populate({
          path: 'alumno_id',
          select: 'nombre apellido dni estado curso_id seccion_id perfil_metadata',
          populate: [
            { path: 'curso_id', select: 'nombre_curso' },
            { path: 'seccion_id', select: 'nombre_seccion curso_id', populate: { path: 'curso_id', select: 'nombre_curso' } },
          ],
        })
        .sort({ createdAt: 1 }),
    ]);

    const mapaPorPadre = new Map<string, any[]>();
    for (const rel of parentescos as any[]) {
      const pid = rel.padre_id ? String(rel.padre_id) : '';
      if (!pid) continue;
      const arr = mapaPorPadre.get(pid) || [];
      arr.push(rel);
      mapaPorPadre.set(pid, arr);
    }

    res.json(padres.map((p) => formatearPadreAbm(p, mapaPorPadre.get(String(p._id)) || [])));
  } catch (error: any) {
    console.error('❌ Error al listar padres/tutores ABM:', error);
    res.status(500).json({ error: 'Error al listar padres y tutores.', detalle: error.message });
  }
}

async function validarYResolverAlumnosParaPadre(
  alumnosDnisRaw: unknown,
  padreIdActual?: string
): Promise<any[]> {
  if (alumnosDnisRaw === undefined || alumnosDnisRaw === null) return [];
  if (!Array.isArray(alumnosDnisRaw)) {
    const err: any = new Error('El campo alumnos_dnis debe ser una lista de DNI.');
    err.statusCode = 400;
    throw err;
  }

  const dnisLimpias: string[] = [];
  for (const item of alumnosDnisRaw) {
    const dStr = item === undefined || item === null ? '' : String(item).trim();
    if (!dStr) continue;
    const dCheck = validarDni(dStr, false, 'DNI del alumno vinculado');
    if (!dCheck.ok) {
      const err: any = new Error(dCheck.error);
      err.statusCode = 400;
      throw err;
    }
    if (dCheck.value) dnisLimpias.push(dCheck.value);
  }

  const dnisUnicos = Array.from(new Set(dnisLimpias));
  if (dnisUnicos.length === 0) return [];

  const alumnosEncontrados: any[] = await User.find({
    dni: { $in: dnisUnicos },
    rol: 'Alumno',
  });
  const mapaPorDni = new Map<string, any>();
  for (const a of alumnosEncontrados) {
    mapaPorDni.set(a.dni, a);
  }

  for (const dniItem of dnisUnicos) {
    if (!mapaPorDni.has(dniItem)) {
      const err: any = new Error(`No se encontró ningún alumno registrado con el DNI ${dniItem}.`);
      err.statusCode = 400;
      throw err;
    }
  }

  const alumnosIds = alumnosEncontrados.map((a) => a._id);
  const queryConflicto: Record<string, any> = { alumno_id: { $in: alumnosIds } };
  if (padreIdActual) {
    queryConflicto.padre_id = { $ne: padreIdActual };
  }
  const conflictos: any[] = await Parentesco.find(queryConflicto)
    .populate('padre_id', 'nombre apellido dni')
    .populate('alumno_id', 'nombre apellido dni');

  if (conflictos.length > 0) {
    const c = conflictos[0];
    const alu = c.alumno_id;
    const pad = c.padre_id;
    const err: any = new Error(
      `El alumno ${alu?.apellido || ''}, ${alu?.nombre || ''} (DNI ${alu?.dni || ''}) ya tiene asignado un padre/tutor (${formatearNombrePadreTutor(pad)} - DNI ${pad?.dni || ''}). Cada alumno puede tener solamente un padre/tutor.`
    );
    err.statusCode = 409;
    throw err;
  }

  return alumnosEncontrados;
}

/**
 * @función crearPadreAbm
 * @descripción Da de alta un nuevo Padre/Tutor con sus datos y asignación opcional de 1 o más alumnos por DNI.
 */
export async function crearPadreAbm(req: AuthRequest, res: Response): Promise<void> {
  try {
    const {
      apellido,
      nombre,
      dni,
      direccion,
      localidad,
      telefono,
      email,
      estado,
      alumnos_dnis,
      tipo_vinculo,
    } = req.body;

    const apeCheck = validarTexto(apellido, 'apellido', { obligatorio: true, minLen: 1, maxLen: 120 });
    if (!apeCheck.ok) {
      res.status(400).json({ error: apeCheck.error });
      return;
    }
    const nomCheck = validarTexto(nombre, 'nombre', { obligatorio: true, minLen: 1, maxLen: 120 });
    if (!nomCheck.ok) {
      res.status(400).json({ error: nomCheck.error });
      return;
    }
    const dniCheck = validarDni(dni, true);
    if (!dniCheck.ok) {
      res.status(400).json({ error: dniCheck.error });
      return;
    }
    const dniLimpio = dniCheck.value!;

    const estadoCheck = validarEnum(estado, ESTADOS_ACTIVO_INACTIVO, 'estado', {
      defaultValor: 'Activo',
    });
    if (!estadoCheck.ok) {
      res.status(400).json({ error: estadoCheck.error });
      return;
    }
    const vincCheck = validarEnum(tipo_vinculo, TIPOS_VINCULO_VALIDOS, 'tipo de vínculo', {
      defaultValor: 'Padre',
    });
    if (!vincCheck.ok) {
      res.status(400).json({ error: vincCheck.error });
      return;
    }
    const emailCheck = validarEmailOpcional(email);
    if (!emailCheck.ok) {
      res.status(400).json({ error: emailCheck.error });
      return;
    }
    const dirCheck = validarTexto(direccion, 'dirección', { maxLen: 160 });
    const locCheck = validarTexto(localidad, 'localidad', { maxLen: 100 });
    const telCheck = validarTexto(telefono, 'teléfono', { maxLen: 60 });
    for (const chk of [dirCheck, locCheck, telCheck]) {
      if (!chk.ok) {
        res.status(400).json({ error: chk.error });
        return;
      }
    }

    const existente = await User.findOne({ dni: dniLimpio });
    if (existente) {
      res.status(409).json({ error: `Ya existe un usuario registrado con el DNI ${dniLimpio}.` });
      return;
    }

    if (estadoCheck.value === 'Inactivo' && req.usuario?.rol !== 'Director') {
      res.status(403).json({
        error: 'Solo el rol Director está autorizado para dar de alta usuarios en estado Inactivo.',
      });
      return;
    }

    const alumnosDocs = await validarYResolverAlumnosParaPadre(alumnos_dnis);
    const emailFinal = emailCheck.value
      ? emailCheck.value.toLowerCase()
      : `${nomCheck.value!.toLowerCase().replace(/[^a-z0-9]/g, '')}.${apeCheck.value!.toLowerCase().replace(/[^a-z0-9]/g, '')}@example.com`;
    const telFinal = telCheck.value || '';
    const dirFinal = dirCheck.value || '';
    const locFinal = locCheck.value || '';

    const passwordHash = await bcrypt.hash('Tutor123!', 10);
    const estadoFinal = req.usuario?.rol === 'Director' && estadoCheck.value === 'Inactivo' ? 'Inactivo' : 'Activo';

    const nuevoPadre = await User.create({
      dni: dniLimpio,
      nombre: nomCheck.value!,
      apellido: apeCheck.value!,
      rol: 'Padre',
      estado: estadoFinal,
      activo: estadoFinal !== 'Inactivo',
      permisos: ['CONSULTA_HIJOS'],
      curso_id: null,
      seccion_id: null,
      turno: null,
      passwordHash,
      perfil_metadata: {
        dni: dniLimpio,
        direccion: dirFinal,
        localidad: locFinal,
        ciudad: locFinal,
        telefono: telFinal,
        celular: telFinal,
        email: emailFinal,
        alumnos_dnis: alumnosDocs.map((a) => a.dni),
      },
    });

    const vinculoFinal = vincCheck.value!;

    for (const alu of alumnosDocs) {
      await Parentesco.create({
        padre_id: nuevoPadre._id,
        alumno_id: alu._id,
        tipo_vinculo: vinculoFinal,
      });
      const aluMeta = { ...(alu.perfil_metadata || {}), padre_dni: nuevoPadre.dni };
      alu.perfil_metadata = aluMeta;
      alu.markModified('perfil_metadata');
      await alu.save();
    }

    if (alumnosDocs.length > 0) {
      await sincronizarNotificacionesParaAlumnos(alumnosDocs.map((a) => a._id));
    }

    const relsCreadas = await Parentesco.find({ padre_id: nuevoPadre._id }).populate({
      path: 'alumno_id',
      select: 'nombre apellido dni estado curso_id seccion_id perfil_metadata',
      populate: [
        { path: 'curso_id', select: 'nombre_curso' },
        { path: 'seccion_id', select: 'nombre_seccion curso_id', populate: { path: 'curso_id', select: 'nombre_curso' } },
      ],
    });

    await registrarAuditoria({
      categoria: 'usuario_vinculo',
      accion:
        alumnosDocs.length > 0
          ? 'Alta de Padre/Tutor y vinculación de alumnos (hijosIds)'
          : 'Alta de Padre/Tutor',
      entidad: 'User',
      entidadId: nuevoPadre._id,
      actor: req.usuario,
      objetivo: {
        apellido: nuevoPadre.apellido,
        nombre: nuevoPadre.nombre,
        dni: nuevoPadre.dni,
        rol: 'Padre',
      },
      detalle: `Alumnos vinculados: ${alumnosDocs.length > 0 ? alumnosDocs.map((a) => `${a.apellido} ${a.nombre} (DNI ${a.dni})`).join(', ') : 'Ninguno'}`,
      metadata: {
        hijosDnis: alumnosDocs.map((a) => a.dni),
        tipo_vinculo: vinculoFinal,
      },
    });

    res.status(201).json(formatearPadreAbm(nuevoPadre, relsCreadas));
  } catch (error: any) {
    console.error('❌ Error al crear Padre/Tutor ABM:', error);
    res.status(error.statusCode || 500).json({ error: error.message || 'Error al registrar el Padre/Tutor.', detalle: error.message });
  }
}

/**
 * @función actualizarPadreAbm
 * @descripción Modifica los datos de un Padre/Tutor y sincroniza los alumnos asignados por DNI.
 */
export async function actualizarPadreAbm(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { id } = req.params;
    const idCheck = validarObjectId(id, 'ID de Padre/Tutor', true);
    if (!idCheck.ok) {
      res.status(400).json({ error: idCheck.error });
      return;
    }

    const padre: any = await User.findOne({ _id: idCheck.value, rol: 'Padre' });
    if (!padre) {
      res.status(404).json({ error: 'Padre / Tutor no encontrado.' });
      return;
    }

    const {
      apellido,
      nombre,
      dni,
      direccion,
      localidad,
      telefono,
      email,
      estado,
      alumnos_dnis,
      tipo_vinculo,
    } = req.body;

    if (dni !== undefined) {
      const dniCheck = validarDni(dni, true);
      if (!dniCheck.ok) {
        res.status(400).json({ error: dniCheck.error });
        return;
      }
      const dniNuevo = dniCheck.value!;
      if (dniNuevo !== padre.dni) {
        const duplicado = await User.findOne({ dni: dniNuevo, _id: { $ne: padre._id } });
        if (duplicado) {
          res.status(409).json({ error: `El DNI ${dniNuevo} ya pertenece a otro usuario.` });
          return;
        }
        padre.dni = dniNuevo;
      }
    }

    const estadoCheck = validarEnum(estado, ESTADOS_ACTIVO_INACTIVO, 'estado');
    if (!estadoCheck.ok) {
      res.status(400).json({ error: estadoCheck.error });
      return;
    }
    const vincCheck = validarEnum(tipo_vinculo, TIPOS_VINCULO_VALIDOS, 'tipo de vínculo', {
      defaultValor: 'Padre',
    });
    if (!vincCheck.ok) {
      res.status(400).json({ error: vincCheck.error });
      return;
    }
    const emailCheck = validarEmailOpcional(email);
    if (!emailCheck.ok) {
      res.status(400).json({ error: emailCheck.error });
      return;
    }

    let alumnosDocsValidados: any[] | null = null;
    if (alumnos_dnis !== undefined) {
      alumnosDocsValidados = await validarYResolverAlumnosParaPadre(alumnos_dnis, String(padre._id));
    }

    const estadoPrevio = padre.estado;
    if (estadoCheck.value === 'Inactivo' && estadoPrevio !== 'Inactivo' && req.usuario?.rol !== 'Director') {
      res.status(403).json({
        error:
          'Solo el rol Director está autorizado para generar bajas lógicas. El rol No Docente debe enviar una solicitud de baja al Director.',
      });
      return;
    }

    if (apellido !== undefined) {
      const apeCheck = validarTexto(apellido, 'apellido', { obligatorio: true, minLen: 1, maxLen: 120 });
      if (!apeCheck.ok) {
        res.status(400).json({ error: apeCheck.error });
        return;
      }
      padre.apellido = apeCheck.value!;
    }
    if (nombre !== undefined) {
      const nomCheck = validarTexto(nombre, 'nombre', { obligatorio: true, minLen: 1, maxLen: 120 });
      if (!nomCheck.ok) {
        res.status(400).json({ error: nomCheck.error });
        return;
      }
      padre.nombre = nomCheck.value!;
    }
    if (estadoCheck.value) padre.estado = estadoCheck.value;

    const metaActual = { ...(padre.perfil_metadata || {}) };
    metaActual.dni = padre.dni;
    if (direccion !== undefined) {
      const dirCheck = validarTexto(direccion, 'dirección', { maxLen: 160 });
      if (!dirCheck.ok) {
        res.status(400).json({ error: dirCheck.error });
        return;
      }
      metaActual.direccion = dirCheck.value || '';
    }
    if (localidad !== undefined) {
      const locCheck = validarTexto(localidad, 'localidad', { maxLen: 100 });
      if (!locCheck.ok) {
        res.status(400).json({ error: locCheck.error });
        return;
      }
      metaActual.localidad = locCheck.value || '';
      metaActual.ciudad = locCheck.value || '';
    }
    if (telefono !== undefined) {
      const telCheck = validarTexto(telefono, 'teléfono', { maxLen: 60 });
      if (!telCheck.ok) {
        res.status(400).json({ error: telCheck.error });
        return;
      }
      metaActual.telefono = telCheck.value || '';
      metaActual.celular = telCheck.value || '';
    }
    if (email !== undefined) metaActual.email = (emailCheck.value || '').toLowerCase();

    if (alumnosDocsValidados !== null) {
      const prevRels = await Parentesco.find({ padre_id: padre._id });
      const prevIds = new Set(prevRels.map((r) => String(r.alumno_id)));
      const nuevosIds = new Set(alumnosDocsValidados.map((a) => String(a._id)));
      const vinculoFinal = vincCheck.value!;

      // Eliminar vínculos removidos y limpiar padre_dni del alumno
      for (const prevRel of prevRels) {
        if (!nuevosIds.has(String(prevRel.alumno_id))) {
          await Parentesco.findByIdAndDelete(prevRel._id);
          const aluRem: any = await User.findById(prevRel.alumno_id);
          if (aluRem) {
            const aluMeta = { ...(aluRem.perfil_metadata || {}) };
            delete aluMeta.padre_dni;
            aluRem.perfil_metadata = aluMeta;
            aluRem.markModified('perfil_metadata');
            await aluRem.save();
          }
        }
      }

      // Crear nuevos vínculos y actualizar padre_dni en alumnos asignados
      for (const alu of alumnosDocsValidados) {
        if (!prevIds.has(String(alu._id))) {
          await Parentesco.create({
            padre_id: padre._id,
            alumno_id: alu._id,
            tipo_vinculo: vinculoFinal,
          });
        }
        const aluMeta = { ...(alu.perfil_metadata || {}), padre_dni: padre.dni };
        alu.perfil_metadata = aluMeta;
        alu.markModified('perfil_metadata');
        await alu.save();
      }

      metaActual.alumnos_dnis = alumnosDocsValidados.map((a) => a.dni);
    }

    padre.perfil_metadata = metaActual;
    padre.markModified('perfil_metadata');
    await padre.save();

    if (alumnosDocsValidados !== null && alumnosDocsValidados.length > 0) {
      await sincronizarNotificacionesParaAlumnos(alumnosDocsValidados.map((a) => a._id));
    }

    const relsActuales = await Parentesco.find({ padre_id: padre._id }).populate({
      path: 'alumno_id',
      select: 'nombre apellido dni estado curso_id seccion_id perfil_metadata',
      populate: [
        { path: 'curso_id', select: 'nombre_curso' },
        { path: 'seccion_id', select: 'nombre_seccion curso_id', populate: { path: 'curso_id', select: 'nombre_curso' } },
      ],
    });

    const huboBajaLogica = padre.estado === 'Inactivo' && estadoPrevio !== 'Inactivo';
    await registrarAuditoria({
      categoria: 'usuario_vinculo',
      accion: huboBajaLogica
        ? 'Baja lógica de Padre/Tutor por Director'
        : alumnosDocsValidados !== null
          ? 'Edición de Padre/Tutor y vinculación de alumnos (hijosIds)'
          : 'Edición de Padre/Tutor',
      entidad: 'User',
      entidadId: padre._id,
      actor: req.usuario,
      objetivo: {
        apellido: padre.apellido,
        nombre: padre.nombre,
        dni: padre.dni,
        rol: 'Padre',
      },
      detalle: huboBajaLogica
        ? 'Baja lógica aplicada (estado: Inactivo / activo: false)'
        : `Estado: ${padre.estado}${alumnosDocsValidados !== null ? ` · Alumnos vinculados: ${alumnosDocsValidados.map((a) => a.dni).join(', ') || 'Ninguno'}` : ''}`,
      metadata: {
        estado: padre.estado,
        ...(huboBajaLogica ? { activo: false } : {}),
        ...(alumnosDocsValidados !== null ? { hijosDnis: alumnosDocsValidados.map((a) => a.dni) } : {}),
      },
    });

    res.json(formatearPadreAbm(padre, relsActuales));
  } catch (error: any) {
    console.error('❌ Error al modificar Padre/Tutor ABM:', error);
    res.status(error.statusCode || 500).json({ error: error.message || 'Error al modificar el Padre/Tutor.', detalle: error.message });
  }
}

/**
 * @función eliminarPadreAbm
 * @descripción Da de baja lógica (Inactivo) a un Padre/Tutor. Permitido EXCLUSIVAMENTE para el rol Director.
 */
export async function eliminarPadreAbm(req: AuthRequest, res: Response): Promise<void> {
  try {
    if (req.usuario?.rol !== 'Director') {
      res.status(403).json({
        error:
          'Solo el rol Director está autorizado para generar bajas lógicas en el sistema. El rol No Docente debe generar una solicitud de baja.',
      });
      return;
    }

    const { id } = req.params;
    const idCheck = validarObjectId(id, 'ID de Padre/Tutor', true);
    if (!idCheck.ok) {
      res.status(400).json({ error: idCheck.error });
      return;
    }
    const { modo } = req.query;

    const padre = await User.findOne({ _id: idCheck.value, rol: 'Padre' });
    if (!padre) {
      res.status(404).json({ error: 'Padre / Tutor no encontrado.' });
      return;
    }

    if (modo === 'permanente') {
      const rels = await Parentesco.find({ padre_id: idCheck.value });
      for (const rel of rels) {
        const alu: any = await User.findById(rel.alumno_id);
        if (alu) {
          const aluMeta = { ...(alu.perfil_metadata || {}) };
          delete aluMeta.padre_dni;
          alu.perfil_metadata = aluMeta;
          alu.markModified('perfil_metadata');
          await alu.save();
        }
      }
      await Parentesco.deleteMany({ padre_id: idCheck.value });
      await User.findByIdAndDelete(idCheck.value);
      await registrarAuditoria({
        categoria: 'usuario_vinculo',
        accion: 'Eliminación definitiva de Padre/Tutor por Director',
        entidad: 'User',
        entidadId: idCheck.value,
        actor: req.usuario,
        objetivo: {
          apellido: padre.apellido,
          nombre: padre.nombre,
          dni: padre.dni,
          rol: 'Padre',
        },
        detalle: 'Padre/Tutor eliminado definitivamente del sistema',
      });
      res.json({ mensaje: 'Padre / Tutor eliminado definitivamente del sistema.' });
      return;
    }

    padre.estado = 'Inactivo';
    padre.activo = false;
    padre.fecha_baja = new Date();
    await padre.save();

    await registrarAuditoria({
      categoria: 'usuario_vinculo',
      accion: 'Baja lógica de Padre/Tutor por Director',
      entidad: 'User',
      entidadId: padre._id,
      actor: req.usuario,
      objetivo: {
        apellido: padre.apellido,
        nombre: padre.nombre,
        dni: padre.dni,
        rol: 'Padre',
      },
      detalle: 'Baja lógica aplicada (estado: Inactivo / activo: false)',
      metadata: { activo: false, estado: 'Inactivo', rol: 'Padre' },
    });

    res.json({ mensaje: 'Padre / Tutor dado de baja (estado Inactivo).', estado: 'Inactivo' });
  } catch (error: any) {
    console.error('❌ Error al dar de baja Padre/Tutor:', error);
    res.status(500).json({ error: 'Error al dar de baja el Padre/Tutor.', detalle: error.message });
  }
}

function normalizarFiltroTexto(valor: unknown): string {
  return String(valor || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * @función obtenerReportesMultifiltroNoDocente
 * @descripción Devuelve todos los registros consolidados (Estudiantes, Docentes, No Docentes y personal institucional)
 * filtrados por Rol, Cargo, Legajo, DNI y Turno para el módulo Reportes y Estadísticas del rol No Docente.
 */
export async function obtenerReportesMultifiltroNoDocente(
  req: AuthRequest,
  res: Response
): Promise<void> {
  try {
    const { rol, cargo, legajo, dni, turno, fechaDesde, fechaHasta } = req.query as Record<
      string,
      string | undefined
    >;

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

    if (turno && turno.trim() !== '' && turno.trim().toLowerCase() !== 'todos') {
      const turnoFiltroCheck = validarEnum(turno, TURNOS_INSTITUCIONALES, 'turno');
      if (!turnoFiltroCheck.ok) {
        res.status(400).json({ error: turnoFiltroCheck.error });
        return;
      }
    }

    const filtroRol = normalizarFiltroTexto(rol);
    const filtroCargo = normalizarFiltroTexto(cargo);
    const filtroLegajo = normalizarFiltroTexto(legajo);
    const filtroDni = String(dni || '').replace(/\D/g, '').trim();
    const filtroTurno = normalizarFiltroTexto(turno);

    const [usuarios, materias, registrosAcad] = await Promise.all([
      User.find({})
        .select('-passwordHash')
        .populate('curso_id', 'nombre_curso nivel')
        .populate({
          path: 'seccion_id',
          select: 'nombre_seccion turno curso_id',
          populate: { path: 'curso_id', select: 'nombre_curso nivel' },
        })
        .sort({ rol: 1, apellido: 1, nombre: 1 }),
      Materia.find({}).populate('seccion_id', 'nombre_seccion turno'),
      RegistroAcademico.find({ tipo: { $in: ['nota', 'sancion'] }, estado: { $ne: 'Inactivo' } }).select('alumno_id tipo valor'),
    ]);

    // Mapear materias por docente_id
    const mapaMateriasDocente = new Map<string, { nombres: string[]; turnos: string[] }>();
    for (const mat of materias as any[]) {
      const docId = String(mat.docente_id || '');
      if (!docId) continue;
      if (!mapaMateriasDocente.has(docId)) {
        mapaMateriasDocente.set(docId, { nombres: [], turnos: [] });
      }
      const entry = mapaMateriasDocente.get(docId)!;
      if (mat.nombre_materia && !entry.nombres.includes(mat.nombre_materia)) {
        entry.nombres.push(mat.nombre_materia);
      }
      const secTurno = mat.seccion_id?.turno;
      if (secTurno && !entry.turnos.includes(secTurno)) {
        entry.turnos.push(secTurno);
      }
    }

    // Mapear notas y sanciones reales de RegistroAcademico por alumno_id
    const mapaNotasAlumno = new Map<string, number[]>();
    const mapaSancionesAlumno = new Map<string, number>();
    for (const reg of registrosAcad as any[]) {
      const alId = String(reg.alumno_id || '');
      if (!alId) continue;
      if (reg.tipo === 'nota') {
        const val = parseFloat(String(reg.valor).replace(',', '.'));
        if (!isNaN(val)) {
          if (!mapaNotasAlumno.has(alId)) mapaNotasAlumno.set(alId, []);
          mapaNotasAlumno.get(alId)!.push(val);
        }
      } else if (reg.tipo === 'sancion') {
        mapaSancionesAlumno.set(alId, (mapaSancionesAlumno.get(alId) || 0) + 1);
      }
    }

    const todosConsolidados = usuarios.map((u: any) => {
      const meta = u.perfil_metadata || {};
      const uid = String(u._id);
      const emailDefault = `${u.nombre || ''}.${u.apellido || ''}`
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9.]/g, '');

      if (u.rol === 'Alumno') {
        const cursoNombre =
          u.curso_id?.nombre_curso ||
          u.seccion_id?.curso_id?.nombre_curso ||
          meta.curso ||
          '';
        const cursoNum =
          meta.curso_numero ||
          (cursoNombre ? String(cursoNombre).replace(/[^\d]/g, '') : '');
        const seccionNombre = u.seccion_id?.nombre_seccion || meta.seccion || '';
        const divisionLetra =
          meta.division ||
          (seccionNombre ? String(seccionNombre).replace(/divisi[oó]n/i, '').trim() : '');
        const turnoValor = u.turno || u.seccion_id?.turno || meta.turno || 'Mañana';

        const notasReales = mapaNotasAlumno.get(uid) || [];
        const promedioCalculado =
          notasReales.length > 0
            ? Number((notasReales.reduce((a, b) => a + b, 0) / notasReales.length).toFixed(2))
            : null;
        const promedioFinal =
          meta.promedio_general !== undefined &&
          meta.promedio_general !== null &&
          meta.promedio_general !== ''
            ? Number(meta.promedio_general)
            : promedioCalculado ?? 0;

        const sancionesFinal =
          meta.sanciones !== undefined && meta.sanciones !== null && meta.sanciones !== ''
            ? Number(String(meta.sanciones).replace(',', '.'))
            : mapaSancionesAlumno.get(uid) || 0;

        return {
          _id: uid,
          legajo: meta.legajo || `ALU-${String(u.dni || '').slice(-4)}`,
          dni: u.dni || '',
          apellido: u.apellido || '',
          nombre: u.nombre || '',
          rol: 'Alumno',
          rol_display: 'Estudiante',
          cargo: meta.cargo || 'Estudiantes',
          asignatura: cursoNum ? `${cursoNum}° Año ${divisionLetra}`.trim() : cursoNombre || '-',
          turno: turnoValor,
          telefono: meta.contacto || meta.telefono || '',
          email: meta.email || (emailDefault ? `${emailDefault}@josepena.edu.ar` : ''),
          direccion: meta.direccion || '',
          ciudad: meta.localidad || meta.ciudad || 'Córdoba',
          estado: u.estado || 'Activo',
          fecha_inicio: u.createdAt ? new Date(u.createdAt).toISOString().split('T')[0] : '',
          fecha_fin: u.estado === 'Inactivo' && u.updatedAt ? new Date(u.updatedAt).toISOString().split('T')[0] : '',
          // Campos específicos del esquema Estudiante
          fecha_nacimiento: meta.fecha_nacimiento || '',
          curso: cursoNum || cursoNombre || '',
          division: divisionLetra || seccionNombre || '',
          barrio: meta.barrio || '',
          localidad: meta.localidad || meta.ciudad || '',
          provincia: meta.provincia || '',
          contacto: meta.contacto || meta.telefono || '',
          promedio_general: promedioFinal,
          sanciones: sancionesFinal,
        };
      }

      // Personal: Docente, No Docente, Director, Admin, Padre
      const matInfo = mapaMateriasDocente.get(uid);
      const asignaturaDocente =
        matInfo && matInfo.nombres.length > 0
          ? matInfo.nombres.join(', ')
          : meta.asignatura || (u.rol === 'No Docente' ? 'Gestión Administrativa' : '-');

      const turnoPersonal =
        u.turno ||
        meta.turno ||
        (matInfo && matInfo.turnos.length > 0 ? matInfo.turnos[0] : 'Mañana');

      const prefijo =
        u.rol === 'Docente'
          ? 'DOC'
          : u.rol === 'No Docente'
            ? 'NOD'
            : u.rol === 'Director'
              ? 'DIR'
              : u.rol === 'Admin'
                ? 'ADM'
                : 'TUT';

      const cargoDefault =
        u.rol === 'Docente'
          ? 'Docente'
          : u.rol === 'No Docente'
            ? 'Secretaría'
            : u.rol === 'Padre'
              ? 'Padre/Tutor'
              : 'Directivo';

      return {
        _id: uid,
        legajo: meta.legajo || `${prefijo}-${String(u.dni || '').slice(-4)}`,
        dni: u.dni || '',
        apellido: u.apellido || '',
        nombre: u.nombre || '',
        rol: u.rol,
        rol_display: u.rol,
        cargo: meta.cargo || cargoDefault,
        asignatura: asignaturaDocente,
        turno: turnoPersonal,
        telefono: meta.telefono || meta.celular || meta.contacto || '',
        email: meta.email || (emailDefault ? `${emailDefault}@josepena.edu.ar` : ''),
        direccion: meta.direccion || '',
        ciudad: meta.ciudad || meta.localidad || 'Córdoba',
        estado: u.estado || 'Activo',
        fecha_inicio:
          meta.fecha_inicio ||
          (u.createdAt ? new Date(u.createdAt).toISOString().split('T')[0] : '2024-03-01'),
        fecha_fin: meta.fecha_fin || '',
        // Campos alumno vacíos por consistencia de tipo
        fecha_nacimiento: '',
        curso: '',
        division: '',
        barrio: '',
        localidad: meta.ciudad || meta.localidad || '',
        provincia: '',
        contacto: meta.telefono || meta.celular || '',
        promedio_general: '',
        sanciones: 0,
      };
    });

    // Extraer opciones dinámicas disponibles en la base de datos
    const opcionesCargos = Array.from(
      new Set(todosConsolidados.map((r) => r.cargo).filter((c) => Boolean(c && c.trim())))
    ).sort((a, b) => a.localeCompare(b));

    const opcionesTurnos = Array.from(
      new Set(['Mañana', 'Tarde', 'Noche', ...todosConsolidados.map((r) => r.turno).filter(Boolean)])
    );

    const filtrados = todosConsolidados.filter((item) => {
      if (filtroRol && filtroRol !== 'todos') {
        const rolNorm = normalizarFiltroTexto(item.rol);
        const rolBuscado =
          filtroRol === 'estudiante' || filtroRol === 'estudiantes'
            ? 'alumno'
            : filtroRol === 'padre/tutor' || filtroRol === 'padres/tutores'
              ? 'padre'
              : filtroRol;
        if (rolNorm !== rolBuscado) return false;
      }
      if (filtroCargo && filtroCargo !== 'todos') {
        const cargoItemNorm = normalizarFiltroTexto(item.cargo);
        const cargoBuscadoCompacto = filtroCargo.replace(/[^a-z0-9]/g, '');
        const cargoItemCompacto = cargoItemNorm.replace(/[^a-z0-9]/g, '');

        let coincideCargo =
          cargoItemNorm.includes(filtroCargo) || cargoItemCompacto.includes(cargoBuscadoCompacto);

        if (!coincideCargo) {
          if (cargoBuscadoCompacto.includes('estudiante')) {
            coincideCargo =
              cargoItemCompacto.includes('estudiante') ||
              normalizarFiltroTexto(item.rol) === 'alumno';
          } else if (cargoBuscadoCompacto.includes('padre') || cargoBuscadoCompacto.includes('tutor')) {
            coincideCargo =
              cargoItemCompacto.includes('padre') ||
              cargoItemCompacto.includes('tutor') ||
              normalizarFiltroTexto(item.rol) === 'padre';
          } else if (cargoBuscadoCompacto === 'docente') {
            coincideCargo =
              normalizarFiltroTexto(item.rol) === 'docente' ||
              cargoItemNorm.includes('profesor');
          } else if (cargoBuscadoCompacto === 'directivo') {
            coincideCargo =
              cargoItemNorm.includes('directiv') ||
              cargoItemNorm.includes('director') ||
              cargoItemNorm.includes('admin');
          } else if (cargoBuscadoCompacto === 'secretaria') {
            coincideCargo =
              cargoItemNorm.includes('secretar') || cargoItemNorm.includes('auxiliar');
          } else if (cargoBuscadoCompacto === 'preceptoria') {
            coincideCargo = cargoItemNorm.includes('preceptor');
          }
        }

        if (!coincideCargo) return false;
      }
      if (filtroLegajo) {
        if (!normalizarFiltroTexto(item.legajo).includes(filtroLegajo)) return false;
      }
      if (filtroDni) {
        if (!String(item.dni).replace(/\D/g, '').includes(filtroDni)) return false;
      }
      if (filtroTurno && filtroTurno !== 'todos') {
        if (normalizarFiltroTexto(item.turno) !== filtroTurno) return false;
      }
      if (desdeTrim || hastaTrim) {
        const fechaItem = String(item.fecha_inicio || '').slice(0, 10);
        if (!fechaItem) return false;
        if (desdeTrim && fechaItem < desdeTrim) return false;
        if (hastaTrim && fechaItem > hastaTrim) return false;
      }
      return true;
    });

    res.json({
      total: filtrados.length,
      totalGeneral: todosConsolidados.length,
      registros: filtrados,
      opcionesCargos,
      opcionesTurnos,
    });
  } catch (error: any) {
    console.error('❌ Error al obtener reportes multifiltro No Docente:', error);
    res.status(500).json({
      error: 'Error al consultar reportes multifiltro.',
      detalle: error.message,
    });
  }
}

