/**
 * @archivo src/controllers/notificacionController.ts
 * @descripción Controlador REST para listar y marcar como leídas las notificaciones académicas
 * de Estudiantes y Padres/Tutores cuando un promedio por asignatura es menor a 4,00 (< 40%).
 */

import { Response } from 'express';
import mongoose from 'mongoose';
import { AuthRequest } from '../middleware/authMiddleware.js';
import { NotificacionAcademica } from '../models/NotificacionAcademica.js';
import { Parentesco } from '../models/Parentesco.js';
import { sincronizarNotificacionesParaAlumnos } from '../services/notificacionPromedioService.js';

/**
 * @función listarMisNotificaciones
 * @descripción Devuelve las notificaciones del usuario autenticado (Alumno o Padre/Tutor).
 */
export async function listarMisNotificaciones(req: AuthRequest, res: Response): Promise<void> {
  try {
    if (!req.usuario) {
      res.status(401).json({ error: 'No autenticado.' });
      return;
    }

    if (req.usuario.rol === 'Alumno') {
      await sincronizarNotificacionesParaAlumnos([req.usuario._id]);
    } else if (req.usuario.rol === 'Padre') {
      const parentescos = await Parentesco.find({ padre_id: req.usuario._id } as any).select('alumno_id');
      const hijosIds = parentescos.map((p) => p.alumno_id);
      if (hijosIds.length > 0) {
        await sincronizarNotificacionesParaAlumnos(hijosIds);
      }
    }

    const notificaciones = await NotificacionAcademica.find({
      destinatario_id: req.usuario._id,
    })
      .sort({ leida: 1, createdAt: -1 })
      .limit(100);

    const noLeidas = notificaciones.filter((n) => !n.leida).length;

    res.json({
      notificaciones,
      noLeidas,
    });
  } catch (error: any) {
    console.error('❌ Error al listar notificaciones académicas:', error);
    res.status(500).json({ error: 'Error al obtener notificaciones.', detalle: error.message });
  }
}

/**
 * @función marcarNotificacionLeida
 * @descripción Marca una notificación específica como leída verificando estrictamente su destinatario.
 */
export async function marcarNotificacionLeida(req: AuthRequest, res: Response): Promise<void> {
  try {
    if (!req.usuario) {
      res.status(401).json({ error: 'No autenticado.' });
      return;
    }

    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      res.status(400).json({ error: 'Identificador de notificación inválido.' });
      return;
    }

    const notificacion = await NotificacionAcademica.findById(id);
    if (!notificacion) {
      res.status(404).json({ error: 'Notificación no encontrada.' });
      return;
    }

    if (String(notificacion.destinatario_id) !== String(req.usuario._id)) {
      res.status(403).json({ error: 'No posee permisos para modificar esta notificación.' });
      return;
    }

    if (!notificacion.leida) {
      notificacion.leida = true;
      notificacion.fecha_lectura = new Date();
      await notificacion.save();
    }

    res.json(notificacion);
  } catch (error: any) {
    console.error('❌ Error al marcar notificación como leída:', error);
    res.status(500).json({ error: 'Error al actualizar notificación.', detalle: error.message });
  }
}

/**
 * @función marcarTodasNotificacionesLeidas
 * @descripción Marca todas las notificaciones del usuario autenticado como leídas.
 */
export async function marcarTodasNotificacionesLeidas(req: AuthRequest, res: Response): Promise<void> {
  try {
    if (!req.usuario) {
      res.status(401).json({ error: 'No autenticado.' });
      return;
    }

    await NotificacionAcademica.updateMany(
      { destinatario_id: req.usuario._id, leida: false },
      { $set: { leida: true, fecha_lectura: new Date() } }
    );

    res.json({ ok: true });
  } catch (error: any) {
    console.error('❌ Error al marcar todas las notificaciones como leídas:', error);
    res.status(500).json({ error: 'Error al actualizar notificaciones.', detalle: error.message });
  }
}
