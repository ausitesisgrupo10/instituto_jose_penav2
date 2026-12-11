/**
 * @archivo src/controllers/cursoController.ts
 * @descripción Controlador para la administración de Cursos (Primario, Secundario, Inicial).
 */

import { Request, Response } from 'express';
import { Curso } from '../models/Curso.js';
import { Seccion } from '../models/Seccion.js';
import {
  NIVELES_EDUCATIVOS,
  validarEnum,
  validarObjectId,
  validarTexto,
} from '../utils/validadoresBackend.js';

/**
 * @función listarCursos
 * @descripción Obtiene el listado completo de cursos registrados.
 */
export async function listarCursos(req: Request, res: Response): Promise<void> {
  try {
    const cursos = await Curso.find().sort({ nivel: 1, nombre_curso: 1 });
    res.json(cursos);
  } catch (error: any) {
    res.status(500).json({ error: 'Error al obtener cursos.', detalle: error.message });
  }
}

/**
 * @función crearCurso
 * @descripción Registra un nuevo curso en el sistema validando nombre, nivel y unicidad.
 */
export async function crearCurso(req: Request, res: Response): Promise<void> {
  try {
    const { nombre_curso, nivel } = req.body;
    const vNombre = validarTexto(nombre_curso, 'nombre del curso', {
      obligatorio: true,
      minLen: 2,
      maxLen: 80,
    });
    if (!vNombre.ok) {
      res.status(400).json({ error: vNombre.error });
      return;
    }

    const vNivel = validarEnum(nivel, NIVELES_EDUCATIVOS, 'nivel educativo', {
      obligatorio: true,
    });
    if (!vNivel.ok) {
      res.status(400).json({ error: vNivel.error });
      return;
    }

    const duplicado = await Curso.findOne({
      nombre_curso: vNombre.value,
      nivel: vNivel.value,
    });
    if (duplicado) {
      res.status(409).json({
        error: `Ya existe el curso "${vNombre.value}" para el nivel ${vNivel.value}.`,
      });
      return;
    }

    const nuevoCurso = await Curso.create({
      nombre_curso: vNombre.value,
      nivel: vNivel.value,
    });
    res.status(201).json(nuevoCurso);
  } catch (error: any) {
    res.status(500).json({ error: 'Error al crear el curso.', detalle: error.message });
  }
}

/**
 * @función actualizarCurso
 * @descripción Actualiza los datos de un curso por su ID validando ObjectId y enumeraciones.
 */
export async function actualizarCurso(req: Request, res: Response): Promise<void> {
  try {
    const vId = validarObjectId(req.params.id, 'ID del curso');
    if (!vId.ok) {
      res.status(400).json({ error: vId.error });
      return;
    }

    const actual = await Curso.findById(vId.value);
    if (!actual) {
      res.status(404).json({ error: 'Curso no encontrado.' });
      return;
    }

    const { nombre_curso, nivel } = req.body;
    const updateData: Record<string, any> = {};

    if (nombre_curso !== undefined) {
      const vNombre = validarTexto(nombre_curso, 'nombre del curso', {
        obligatorio: true,
        minLen: 2,
        maxLen: 80,
      });
      if (!vNombre.ok) {
        res.status(400).json({ error: vNombre.error });
        return;
      }
      updateData.nombre_curso = vNombre.value;
    }

    if (nivel !== undefined) {
      const vNivel = validarEnum(nivel, NIVELES_EDUCATIVOS, 'nivel educativo', {
        obligatorio: true,
      });
      if (!vNivel.ok) {
        res.status(400).json({ error: vNivel.error });
        return;
      }
      updateData.nivel = vNivel.value;
    }

    const nombreFinal = updateData.nombre_curso ?? actual.nombre_curso;
    const nivelFinal = updateData.nivel ?? actual.nivel;
    const conflicto = await Curso.findOne({
      _id: { $ne: vId.value },
      nombre_curso: nombreFinal,
      nivel: nivelFinal,
    });
    if (conflicto) {
      res.status(409).json({
        error: `Ya existe otro curso "${nombreFinal}" en el nivel ${nivelFinal}.`,
      });
      return;
    }

    const curso = await Curso.findByIdAndUpdate(vId.value, updateData, {
      new: true,
      runValidators: true,
    });
    res.json(curso);
  } catch (error: any) {
    res.status(500).json({ error: 'Error al actualizar el curso.', detalle: error.message });
  }
}

/**
 * @función eliminarCurso
 * @descripción Elimina un curso de la base de datos por su ID validando integridad referencial.
 */
export async function eliminarCurso(req: Request, res: Response): Promise<void> {
  try {
    const vId = validarObjectId(req.params.id, 'ID del curso');
    if (!vId.ok) {
      res.status(400).json({ error: vId.error });
      return;
    }

    const tieneSecciones = await Seccion.exists({ curso_id: vId.value });
    if (tieneSecciones) {
      res.status(409).json({
        error: 'No se puede eliminar el curso porque posee secciones asignadas.',
      });
      return;
    }

    const eliminado = await Curso.findByIdAndDelete(vId.value);
    if (!eliminado) {
      res.status(404).json({ error: 'Curso no encontrado.' });
      return;
    }
    res.json({ mensaje: 'Curso eliminado exitosamente.' });
  } catch (error: any) {
    res.status(500).json({ error: 'Error al eliminar el curso.', detalle: error.message });
  }
}
