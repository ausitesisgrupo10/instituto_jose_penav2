/**
 * @archivo src/controllers/seccionController.ts
 * @descripción Controlador para la administración de Secciones / Divisiones del Instituto José Peña.
 */

import { Request, Response } from 'express';
import { Seccion } from '../models/Seccion.js';
import { Curso } from '../models/Curso.js';
import { Materia } from '../models/Materia.js';
import {
  TURNOS_INSTITUCIONALES,
  validarEnum,
  validarObjectId,
  validarTexto,
} from '../utils/validadoresBackend.js';

/**
 * @función listarSecciones
 * @descripción Obtiene el listado de secciones con la información poblada del curso al que pertenecen.
 */
export async function listarSecciones(req: Request, res: Response): Promise<void> {
  try {
    const secciones = await Seccion.find().populate('curso_id').sort({ nombre_seccion: 1 });
    res.json(secciones);
  } catch (error: any) {
    res.status(500).json({ error: 'Error al obtener secciones.', detalle: error.message });
  }
}

/**
 * @función crearSeccion
 * @descripción Registra una nueva sección asociada a un curso existente y turno válido.
 */
export async function crearSeccion(req: Request, res: Response): Promise<void> {
  try {
    const { nombre_seccion, curso_id, turno } = req.body;

    const vNombre = validarTexto(nombre_seccion, 'nombre de la sección', {
      obligatorio: true,
      minLen: 1,
      maxLen: 40,
    });
    if (!vNombre.ok) {
      res.status(400).json({ error: vNombre.error });
      return;
    }

    const vCursoId = validarObjectId(curso_id, 'ID del curso');
    if (!vCursoId.ok) {
      res.status(400).json({ error: vCursoId.error });
      return;
    }

    const vTurno = validarEnum(turno, TURNOS_INSTITUCIONALES, 'turno', {
      obligatorio: true,
    });
    if (!vTurno.ok) {
      res.status(400).json({ error: vTurno.error });
      return;
    }

    const cursoExiste = await Curso.exists({ _id: vCursoId.value });
    if (!cursoExiste) {
      res.status(404).json({ error: 'El curso seleccionado no existe.' });
      return;
    }

    const duplicada = await Seccion.findOne({
      curso_id: vCursoId.value,
      nombre_seccion: vNombre.value,
      turno: vTurno.value,
    });
    if (duplicada) {
      res.status(409).json({
        error: `Ya existe la sección "${vNombre.value}" en el turno ${vTurno.value} para este curso.`,
      });
      return;
    }

    const nuevaSeccion = await Seccion.create({
      nombre_seccion: vNombre.value,
      curso_id: vCursoId.value,
      turno: vTurno.value,
    });
    const poblada = await Seccion.findById(nuevaSeccion._id).populate('curso_id');
    res.status(201).json(poblada);
  } catch (error: any) {
    res.status(500).json({ error: 'Error al crear la sección.', detalle: error.message });
  }
}

/**
 * @función actualizarSeccion
 * @descripción Actualiza los datos de una sección existente validando ObjectId y FK Curso.
 */
export async function actualizarSeccion(req: Request, res: Response): Promise<void> {
  try {
    const vId = validarObjectId(req.params.id, 'ID de la sección');
    if (!vId.ok) {
      res.status(400).json({ error: vId.error });
      return;
    }

    const actual = await Seccion.findById(vId.value);
    if (!actual) {
      res.status(404).json({ error: 'Sección no encontrada.' });
      return;
    }

    const { nombre_seccion, curso_id, turno } = req.body;
    const updateData: Record<string, any> = {};

    if (nombre_seccion !== undefined) {
      const vNombre = validarTexto(nombre_seccion, 'nombre de la sección', {
        obligatorio: true,
        minLen: 1,
        maxLen: 40,
      });
      if (!vNombre.ok) {
        res.status(400).json({ error: vNombre.error });
        return;
      }
      updateData.nombre_seccion = vNombre.value;
    }

    if (curso_id !== undefined) {
      const vCursoId = validarObjectId(curso_id, 'ID del curso');
      if (!vCursoId.ok) {
        res.status(400).json({ error: vCursoId.error });
        return;
      }
      const cursoExiste = await Curso.exists({ _id: vCursoId.value });
      if (!cursoExiste) {
        res.status(404).json({ error: 'El curso seleccionado no existe.' });
        return;
      }
      updateData.curso_id = vCursoId.value;
    }

    if (turno !== undefined) {
      const vTurno = validarEnum(turno, TURNOS_INSTITUCIONALES, 'turno', {
        obligatorio: true,
      });
      if (!vTurno.ok) {
        res.status(400).json({ error: vTurno.error });
        return;
      }
      updateData.turno = vTurno.value;
    }

    const cursoFinal = updateData.curso_id ?? actual.curso_id;
    const nombreFinal = updateData.nombre_seccion ?? actual.nombre_seccion;
    const turnoFinal = updateData.turno ?? actual.turno;
    const conflicto = await Seccion.findOne({
      _id: { $ne: vId.value },
      curso_id: cursoFinal,
      nombre_seccion: nombreFinal,
      turno: turnoFinal,
    });
    if (conflicto) {
      res.status(409).json({
        error: `Ya existe otra sección "${nombreFinal}" en el turno ${turnoFinal} para ese curso.`,
      });
      return;
    }

    const seccion = await Seccion.findByIdAndUpdate(vId.value, updateData, {
      new: true,
      runValidators: true,
    }).populate('curso_id');

    res.json(seccion);
  } catch (error: any) {
    res.status(500).json({ error: 'Error al actualizar la sección.', detalle: error.message });
  }
}

/**
 * @función eliminarSeccion
 * @descripción Elimina una sección por su ID validando integridad referencial.
 */
export async function eliminarSeccion(req: Request, res: Response): Promise<void> {
  try {
    const vId = validarObjectId(req.params.id, 'ID de la sección');
    if (!vId.ok) {
      res.status(400).json({ error: vId.error });
      return;
    }

    const tieneMaterias = await Materia.exists({ seccion_id: vId.value });
    if (tieneMaterias) {
      res.status(409).json({
        error: 'No se puede eliminar la sección porque tiene materias asignadas.',
      });
      return;
    }

    const eliminada = await Seccion.findByIdAndDelete(vId.value);
    if (!eliminada) {
      res.status(404).json({ error: 'Sección no encontrada.' });
      return;
    }
    res.json({ mensaje: 'Sección eliminada exitosamente.' });
  } catch (error: any) {
    res.status(500).json({ error: 'Error al eliminar la sección.', detalle: error.message });
  }
}
