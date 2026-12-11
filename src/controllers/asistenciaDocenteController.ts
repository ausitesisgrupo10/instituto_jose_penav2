/**
 * @archivo src/controllers/asistenciaDocenteController.ts
 * @descripción Controlador para el registro de asistencia y control del cuerpo docente (Gestión No Docente y Admin).
 */

import { Response } from 'express';
import { AsistenciaDocente } from '../models/AsistenciaDocente.js';
import { User } from '../models/User.js';
import { AuthRequest } from '../middleware/authMiddleware.js';
import { validarRangoFechas } from '../utils/dateRangeFilter.js';
import {
  validarEnum,
  validarFechaIsoOpcional,
  validarObjectId,
  validarTexto,
} from '../utils/validadoresBackend.js';

const ESTADOS_ASISTENCIA_DOCENTE = [
  'Presente',
  'Ausente',
  'Licencia',
  'Tardanza',
  'Pendiente',
  'Aprobada',
  'Desaprobada',
] as const;

/**
 * @función registrarAsistenciaDocente
 * @descripción Registra el estado de asistencia diaria para un docente o no docente validando usuario y enumeraciones.
 */
export async function registrarAsistenciaDocente(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { docente_id, estado, fecha, observacion, motivo } = req.body;

    const vDocenteId = validarObjectId(docente_id, 'ID del docente/personal');
    if (!vDocenteId.ok) {
      res.status(400).json({ error: vDocenteId.error });
      return;
    }

    const vEstado = validarEnum(estado, ESTADOS_ASISTENCIA_DOCENTE, 'estado de asistencia', {
      obligatorio: true,
    });
    if (!vEstado.ok) {
      res.status(400).json({ error: vEstado.error });
      return;
    }

    const vFecha = validarFechaIsoOpcional(fecha, 'fecha de asistencia', { obligatorio: false });
    if (!vFecha.ok) {
      res.status(400).json({ error: vFecha.error });
      return;
    }

    const vObs = validarTexto(observacion, 'observación', { maxLen: 1000, defaultValor: '' });
    if (!vObs.ok) {
      res.status(400).json({ error: vObs.error });
      return;
    }

    const vMotivo = validarTexto(motivo, 'motivo', { maxLen: 200, defaultValor: '' });
    if (!vMotivo.ok) {
      res.status(400).json({ error: vMotivo.error });
      return;
    }

    const personaDoc = await User.findById(vDocenteId.value).select('rol');
    if (!personaDoc || !['Docente', 'No Docente'].includes(personaDoc.rol)) {
      res.status(400).json({
        error: 'El usuario seleccionado no existe o no pertenece al personal Docente/No Docente.',
      });
      return;
    }

    const asistencia = await AsistenciaDocente.create({
      docente_id: vDocenteId.value,
      estado: vEstado.value,
      fecha: vFecha.value || new Date(),
      motivo: vMotivo.value || '',
      observacion: vObs.value || '',
    });

    const poblada = await AsistenciaDocente.findById(asistencia._id).populate('docente_id');
    res.status(201).json(poblada);
  } catch (error: any) {
    res.status(500).json({ error: 'Error al registrar la asistencia docente.', detalle: error.message });
  }
}

/**
 * @función listarAsistenciasDocentes
 * @descripción Lista los registros de asistencia docente con filtros opcionales validados por fecha y docente.
 */
export async function listarAsistenciasDocentes(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { docente_id, fechaDesde, fechaHasta } = req.query;

    const fechaDesdeStr = String(fechaDesde || '').trim();
    const fechaHastaStr = String(fechaHasta || '').trim();
    const errorFechas = validarRangoFechas(fechaDesdeStr, fechaHastaStr);
    if (errorFechas) {
      res.status(400).json({ error: errorFechas });
      return;
    }

    const filtro: any = {};

    if (docente_id !== undefined && String(docente_id).trim() !== '') {
      const vDocenteId = validarObjectId(docente_id, 'ID del docente');
      if (!vDocenteId.ok) {
        res.status(400).json({ error: vDocenteId.error });
        return;
      }
      filtro.docente_id = vDocenteId.value;
    }

    if (fechaDesdeStr || fechaHastaStr) {
      const rangoFecha: any = {};
      if (fechaDesdeStr) {
        rangoFecha.$gte = new Date(`${fechaDesdeStr}T00:00:00.000Z`);
      }
      if (fechaHastaStr) {
        rangoFecha.$lte = new Date(`${fechaHastaStr}T23:59:59.999Z`);
      }
      filtro.fecha = rangoFecha;
    }

    const lista = await AsistenciaDocente.find(filtro).populate('docente_id').sort({ fecha: -1 });
    res.json(lista);
  } catch (error: any) {
    res.status(500).json({ error: 'Error al listar asistencias docentes.', detalle: error.message });
  }
}
