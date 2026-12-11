/**
 * @archivo src/controllers/solicitudBajaController.ts
 * @descripción Controlador REST para gestionar las solicitudes de baja lógica iniciadas por No Docente
 * y su confirmación/rechazo exclusivo por parte del rol Director.
 */

import { Response } from 'express';
import mongoose from 'mongoose';
import { AuthRequest } from '../middleware/authMiddleware.js';
import {
  SolicitudBajaLogica,
  TipoObjetivoBaja,
} from '../models/SolicitudBajaLogica.js';
import { User } from '../models/User.js';
import { RegistroAcademico } from '../models/RegistroAcademico.js';
import { registrarAuditoria } from '../services/auditoriaService.js';
import {
  evaluarYNotificarInasistenciasAlumno,
  evaluarYNotificarPromedioMateria,
} from '../services/notificacionPromedioService.js';
import { NotificacionAcademica } from '../models/NotificacionAcademica.js';
import { evaluarResumenConvivenciaRN03 } from '../utils/sancionesRn03.js';

const TIPOS_OBJETIVO_VALIDOS: TipoObjetivoBaja[] = [
  'Alumno',
  'Padre',
  'Docente',
  'No Docente',
  'RegistroAcademico',
];

async function sincronizarConvivenciaAlumno(alumnoId: unknown): Promise<void> {
  if (!alumnoId) return;
  const sancionesActivas = await RegistroAcademico.find({
    alumno_id: alumnoId,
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
      'perfil_metadata.requiere_gabinete_psicopedagogico':
        resumen.requiereGabinetePsicopedagogico,
      'perfil_metadata.requiere_firma_tutor_sancion': resumen.requiereFirmaTutor,
    },
  });
}

/**
 * @función crearSolicitudBajaLogica
 * @descripción Permite al rol No Docente generar una solicitud de baja lógica que llega como notificación al Director.
 */
export async function crearSolicitudBajaLogica(
  req: AuthRequest,
  res: Response
): Promise<void> {
  try {
    if (!req.usuario || req.usuario.rol !== 'No Docente') {
      res.status(403).json({
        error:
          'Solo el rol No Docente puede emitir solicitudes de baja lógica para confirmación del Director.',
      });
      return;
    }

    const { objetivo_tipo, objetivo_id, motivo } = req.body;

    if (!TIPOS_OBJETIVO_VALIDOS.includes(objetivo_tipo)) {
      res.status(400).json({ error: 'Tipo de registro objetivo inválido para solicitud de baja.' });
      return;
    }

    if (!objetivo_id || !mongoose.Types.ObjectId.isValid(String(objetivo_id))) {
      res.status(400).json({ error: 'Identificador del objetivo inválido.' });
      return;
    }

    const motivoLimpio = typeof motivo === 'string' ? motivo.trim() : '';
    if (motivoLimpio.length < 3 || motivoLimpio.length > 500) {
      res.status(400).json({
        error: 'El motivo de la solicitud de baja lógica debe tener entre 3 y 500 caracteres.',
      });
      return;
    }

    const yaPendiente = await SolicitudBajaLogica.findOne({
      objetivo_tipo,
      objetivo_id,
      estado: 'Pendiente',
    });

    if (yaPendiente) {
      res.status(409).json({
        error:
          'Ya existe una solicitud de baja lógica pendiente de confirmación por el Director para este registro.',
      });
      return;
    }

    let objetivoApellido = '';
    let objetivoNombre = '';
    let objetivoDni = '-';
    let objetivoDetalle = '';

    if (objetivo_tipo === 'RegistroAcademico') {
      const registro = await RegistroAcademico.findById(objetivo_id)
        .populate('alumno_id', 'nombre apellido dni')
        .populate('materia_id', 'nombre_materia');

      if (!registro) {
        res.status(404).json({ error: 'Registro académico no encontrado.' });
        return;
      }
      if (registro.estado === 'Inactivo') {
        res.status(400).json({ error: 'El registro académico ya se encuentra dado de baja.' });
        return;
      }

      const alu = registro.alumno_id as any;
      const mat = registro.materia_id as any;
      objetivoApellido = String(alu?.apellido || '').trim();
      objetivoNombre = String(alu?.nombre || '').trim();
      objetivoDni = String(alu?.dni || '-').trim();
      const tipoLabel =
        registro.tipo === 'nota'
          ? 'Calificación'
          : registro.tipo === 'inasistencia'
            ? 'Inasistencia'
            : 'Sanción';
      objetivoDetalle = `${tipoLabel} (${registro.valor}) — ${mat?.nombre_materia || 'Materia'}`;
    } else {
      const usuarioObj = await User.findById(objetivo_id).select(
        'nombre apellido dni rol estado'
      );
      if (!usuarioObj) {
        res.status(404).json({ error: `${objetivo_tipo} no encontrado.` });
        return;
      }
      if (usuarioObj.rol !== objetivo_tipo) {
        res.status(400).json({
          error: `El usuario seleccionado no corresponde al rol ${objetivo_tipo}.`,
        });
        return;
      }
      if (usuarioObj.estado === 'Inactivo') {
        res.status(400).json({
          error: `El usuario ${usuarioObj.apellido}, ${usuarioObj.nombre} ya se encuentra en estado Inactivo.`,
        });
        return;
      }

      objetivoApellido = String(usuarioObj.apellido || '').trim();
      objetivoNombre = String(usuarioObj.nombre || '').trim();
      objetivoDni = String(usuarioObj.dni || '-').trim();
      objetivoDetalle = `Usuario rol ${usuarioObj.rol}`;
    }

    const nueva = await SolicitudBajaLogica.create({
      solicitante_id: req.usuario._id,
      solicitante_apellido: req.usuario.apellido,
      solicitante_nombre: req.usuario.nombre,
      solicitante_dni: req.usuario.dni,
      solicitante_rol: req.usuario.rol,
      objetivo_tipo,
      objetivo_id,
      objetivo_apellido: objetivoApellido,
      objetivo_nombre: objetivoNombre,
      objetivo_dni: objetivoDni,
      objetivo_detalle: objetivoDetalle,
      motivo: motivoLimpio,
      estado: 'Pendiente',
    });

    const ticket = await registrarAuditoria({
      categoria: 'usuario_vinculo',
      accion: `Solicitud de baja lógica enviada al Director (${objetivo_tipo})`,
      entidad: 'SolicitudBajaLogica',
      entidadId: nueva._id,
      actor: req.usuario,
      objetivo: {
        apellido: objetivoApellido,
        nombre: objetivoNombre,
        dni: objetivoDni,
        rol: objetivo_tipo,
      },
      detalle: `Solicitante: ${req.usuario.apellido}, ${req.usuario.nombre} | Objetivo: ${objetivoApellido}, ${objetivoNombre} (DNI ${objetivoDni}) | ${objetivoDetalle} | Motivo: ${motivoLimpio}`,
      metadata: {
        objetivo_tipo,
        objetivo_id: String(objetivo_id),
        motivo: motivoLimpio,
        estado: 'Pendiente',
      },
    });

    if (ticket) {
      nueva.ticket_solicitud = ticket;
      await nueva.save();
    }

    res.status(201).json({
      mensaje:
        'Solicitud de baja lógica generada y enviada como notificación al Director para su confirmación.',
      solicitud: nueva,
    });
  } catch (error: any) {
    console.error('❌ Error al crear solicitud de baja lógica:', error);
    res.status(500).json({
      error: 'Error al registrar la solicitud de baja lógica.',
      detalle: error.message,
    });
  }
}

/**
 * @función listarSolicitudesBajaLogica
 * @descripción Lista las solicitudes de baja lógica (pendientes y resueltas) para Director y No Docente.
 */
export async function listarSolicitudesBajaLogica(
  req: AuthRequest,
  res: Response
): Promise<void> {
  try {
    const filtro: Record<string, any> = {};
    if (
      typeof req.query.estado === 'string' &&
      ['Pendiente', 'Aprobada', 'Rechazada'].includes(req.query.estado)
    ) {
      filtro.estado = req.query.estado;
    }

    const solicitudes = await SolicitudBajaLogica.find(filtro)
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();

    const pendientes = solicitudes.filter((s) => s.estado === 'Pendiente');
    const historial = solicitudes.filter((s) => s.estado !== 'Pendiente');

    res.json({
      totalPendientes: pendientes.length,
      pendientes,
      historial,
      solicitudes,
    });
  } catch (error: any) {
    console.error('❌ Error al listar solicitudes de baja lógica:', error);
    res.status(500).json({
      error: 'Error al obtener solicitudes de baja lógica.',
      detalle: error.message,
    });
  }
}

/**
 * @función resolverSolicitudBajaLogica
 * @descripción Confirmación o rechazo exclusivo del rol Director sobre una solicitud de baja lógica.
 */
export async function resolverSolicitudBajaLogica(
  req: AuthRequest,
  res: Response
): Promise<void> {
  try {
    if (!req.usuario || req.usuario.rol !== 'Director') {
      res.status(403).json({
        error:
          'Solo el rol Director está autorizado a confirmar o rechazar bajas lógicas en el sistema.',
      });
      return;
    }

    const { id } = req.params;
    const { accion, motivo_rechazo } = req.body;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      res.status(400).json({ error: 'Identificador de solicitud inválido.' });
      return;
    }

    if (accion !== 'aprobar' && accion !== 'rechazar') {
      res.status(400).json({
        error: 'La acción debe ser "aprobar" o "rechazar".',
      });
      return;
    }

    const solicitud = await SolicitudBajaLogica.findById(id);
    if (!solicitud) {
      res.status(404).json({ error: 'Solicitud de baja lógica no encontrada.' });
      return;
    }

    if (solicitud.estado !== 'Pendiente') {
      res.status(400).json({
        error: `Esta solicitud ya fue resuelta con estado "${solicitud.estado}".`,
      });
      return;
    }

    if (accion === 'rechazar') {
      const rechazoLimpio = String(motivo_rechazo || '').trim();
      if (!rechazoLimpio) {
        res.status(400).json({
          error: 'Debe indicar el motivo del rechazo de la baja lógica.',
        });
        return;
      }

      solicitud.estado = 'Rechazada';
      solicitud.motivo_rechazo = rechazoLimpio;
      solicitud.revisado_por = req.usuario._id as mongoose.Types.ObjectId;
      solicitud.revisado_por_nombre = `${req.usuario.apellido}, ${req.usuario.nombre}`;
      solicitud.fecha_revision = new Date();

      const ticket = await registrarAuditoria({
        categoria: 'usuario_vinculo',
        accion: `Solicitud de baja lógica rechazada por Director (${solicitud.objetivo_tipo})`,
        entidad: 'SolicitudBajaLogica',
        entidadId: solicitud._id,
        actor: req.usuario,
        objetivo: {
          apellido: solicitud.objetivo_apellido,
          nombre: solicitud.objetivo_nombre,
          dni: solicitud.objetivo_dni,
          rol: solicitud.objetivo_tipo,
        },
        detalle: `Solicitud de ${solicitud.solicitante_apellido}, ${solicitud.solicitante_nombre} rechazada | Motivo rechazo: ${rechazoLimpio}`,
        metadata: {
          objetivo_tipo: solicitud.objetivo_tipo,
          objetivo_id: String(solicitud.objetivo_id),
          motivo_rechazo: rechazoLimpio,
        },
      });

      if (ticket) solicitud.ticket_resolucion = ticket;
      await solicitud.save();

      res.json({
        mensaje: 'Solicitud de baja lógica rechazada correctamente.',
        solicitud,
      });
      return;
    }

    // Aprobación y ejecución efectiva de la baja lógica por el Director
    if (solicitud.objetivo_tipo === 'RegistroAcademico') {
      const reg = await RegistroAcademico.findById(solicitud.objetivo_id);
      if (!reg) {
        res.status(404).json({ error: 'El registro académico objetivo ya no existe.' });
        return;
      }

      reg.estado = 'Inactivo';
      reg.activo = false;
      reg.fecha_baja = new Date();
      reg.actualizadoPor = req.usuario._id as mongoose.Types.ObjectId;
      await reg.save();

      if (reg.tipo === 'sancion') {
        await NotificacionAcademica.deleteMany({
          tipo: 'sancion_alerta',
          sancion_id: reg._id,
          leida: false,
        });
        await sincronizarConvivenciaAlumno(reg.alumno_id);
      } else if (reg.tipo === 'nota') {
        await evaluarYNotificarPromedioMateria(reg.alumno_id, reg.materia_id, {
          origenMutacion: true,
        });
      } else if (reg.tipo === 'inasistencia') {
        await evaluarYNotificarInasistenciasAlumno(reg.alumno_id, {
          origenMutacion: true,
        });
      }
    } else {
      const usuarioObj = await User.findById(solicitud.objetivo_id);
      if (!usuarioObj) {
        res.status(404).json({ error: 'El usuario objetivo ya no existe.' });
        return;
      }
      usuarioObj.estado = 'Inactivo';
      usuarioObj.activo = false;
      usuarioObj.fecha_baja = new Date();
      await usuarioObj.save();
    }

    solicitud.estado = 'Aprobada';
    solicitud.revisado_por = req.usuario._id as mongoose.Types.ObjectId;
    solicitud.revisado_por_nombre = `${req.usuario.apellido}, ${req.usuario.nombre}`;
    solicitud.fecha_revision = new Date();

    const ticket = await registrarAuditoria({
      categoria: 'usuario_vinculo',
      accion: `Baja lógica confirmada y ejecutada por Director (${solicitud.objetivo_tipo})`,
      entidad:
        solicitud.objetivo_tipo === 'RegistroAcademico'
          ? 'RegistroAcademico'
          : 'User',
      entidadId: solicitud.objetivo_id,
      actor: req.usuario,
      objetivo: {
        apellido: solicitud.objetivo_apellido,
        nombre: solicitud.objetivo_nombre,
        dni: solicitud.objetivo_dni,
        rol: solicitud.objetivo_tipo,
      },
      detalle: `Solicitud originada por ${solicitud.solicitante_apellido}, ${solicitud.solicitante_nombre} (DNI ${solicitud.solicitante_dni}) | Motivo: ${solicitud.motivo} | Baja lógica aplicada (estado: Inactivo / activo: false)`,
      metadata: {
        solicitud_id: String(solicitud._id),
        objetivo_tipo: solicitud.objetivo_tipo,
        objetivo_id: String(solicitud.objetivo_id),
        activo: false,
        estado: 'Inactivo',
      },
    });

    if (ticket) solicitud.ticket_resolucion = ticket;
    await solicitud.save();

    res.json({
      mensaje: `Baja lógica confirmada y aplicada para ${solicitud.objetivo_apellido}, ${solicitud.objetivo_nombre}.`,
      solicitud,
    });
  } catch (error: any) {
    console.error('❌ Error al resolver solicitud de baja lógica:', error);
    res.status(500).json({
      error: 'Error al resolver la solicitud de baja lógica.',
      detalle: error.message,
    });
  }
}
