/**
 * @archivo src/controllers/materiaController.ts
 * @descripción Controlador para la administración de Materias curriculares del Instituto José Peña.
 */

import { Response } from 'express';
import { Materia } from '../models/Materia.js';
import { Seccion } from '../models/Seccion.js';
import { User } from '../models/User.js';
import { AuthRequest } from '../middleware/authMiddleware.js';
import { registrarAuditoria } from '../services/auditoriaService.js';
import {
  DIAS_SEMANA_VALIDOS,
  DURACIONES_MODULO_VALIDAS,
  validarEnum,
  validarHoraHHMM,
  validarObjectId,
  validarTexto,
  validarUrlOpcionalSegura,
} from '../utils/validadoresBackend.js';

function validarHorariosOpcional(horariosRaw: unknown): {
  ok: boolean;
  value?: Array<{
    dia: string;
    hora_inicio: string;
    hora_fin: string;
    duracion_modulo: '40 min' | '2 hs' | '1 módulo';
  }>;
  error?: string;
} {
  if (horariosRaw === undefined) return { ok: true, value: undefined };
  if (!Array.isArray(horariosRaw)) {
    return { ok: false, error: 'El campo horarios debe ser un arreglo de módulos horarios.' };
  }
  const resultado: Array<{
    dia: string;
    hora_inicio: string;
    hora_fin: string;
    duracion_modulo: '40 min' | '2 hs' | '1 módulo';
  }> = [];

  for (let i = 0; i < horariosRaw.length; i++) {
    const item = horariosRaw[i];
    if (!item || typeof item !== 'object') {
      return { ok: false, error: `El horario #${i + 1} tiene un formato inválido.` };
    }
    const vDia = validarEnum((item as any).dia, DIAS_SEMANA_VALIDOS, `día del horario #${i + 1}`, {
      obligatorio: true,
    });
    if (!vDia.ok) return { ok: false, error: vDia.error };

    const vIni = validarHoraHHMM((item as any).hora_inicio, `hora_inicio del horario #${i + 1}`, true);
    if (!vIni.ok) return { ok: false, error: vIni.error };

    const vFin = validarHoraHHMM((item as any).hora_fin, `hora_fin del horario #${i + 1}`, true);
    if (!vFin.ok) return { ok: false, error: vFin.error };

    if (vIni.value! >= vFin.value!) {
      return {
        ok: false,
        error: `En el horario #${i + 1}, la hora de inicio (${vIni.value}) debe ser anterior a la hora de fin (${vFin.value}).`,
      };
    }

    const vDur = validarEnum(
      (item as any).duracion_modulo,
      DURACIONES_MODULO_VALIDAS,
      `duración de módulo del horario #${i + 1}`,
      { obligatorio: false, defaultValor: '40 min' }
    );
    if (!vDur.ok) return { ok: false, error: vDur.error };

    resultado.push({
      dia: vDia.value!,
      hora_inicio: vIni.value!,
      hora_fin: vFin.value!,
      duracion_modulo: vDur.value!,
    });
  }

  return { ok: true, value: resultado };
}

/**
 * @función listarMaterias
 * @descripción Lista todas las materias curriculares poblando los datos de la Sección y del Docente asignado.
 */
export async function listarMaterias(req: AuthRequest, res: Response): Promise<void> {
  try {
    const filtro: any = {};
    if (req.usuario && req.usuario.rol === 'Docente') {
      filtro.docente_id = req.usuario._id;
    }

    const materias = await Materia.find(filtro)
      .populate({
        path: 'seccion_id',
        populate: { path: 'curso_id' },
      })
      .populate('docente_id')
      .sort({ nombre_materia: 1 });

    res.json(materias);
  } catch (error: any) {
    res.status(500).json({ error: 'Error al obtener materias.', detalle: error.message });
  }
}

/**
 * @función crearMateria
 * @descripción Registra una nueva asignatura validando sección existente, docente activo, programa_url y horarios opcionales.
 */
export async function crearMateria(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { nombre_materia, seccion_id, docente_id, programa_url, horarios } = req.body;

    const vNombre = validarTexto(nombre_materia, 'nombre de la materia', {
      obligatorio: true,
      minLen: 2,
      maxLen: 120,
    });
    if (!vNombre.ok) {
      res.status(400).json({ error: vNombre.error });
      return;
    }

    const vSeccionId = validarObjectId(seccion_id, 'ID de la sección');
    if (!vSeccionId.ok) {
      res.status(400).json({ error: vSeccionId.error });
      return;
    }

    const vDocenteId = validarObjectId(docente_id, 'ID del docente');
    if (!vDocenteId.ok) {
      res.status(400).json({ error: vDocenteId.error });
      return;
    }

    const vUrl = validarUrlOpcionalSegura(programa_url, 'URL del programa');
    if (!vUrl.ok) {
      res.status(400).json({ error: vUrl.error });
      return;
    }

    const vHorarios = validarHorariosOpcional(horarios);
    if (!vHorarios.ok) {
      res.status(400).json({ error: vHorarios.error });
      return;
    }

    const [seccionExiste, docenteDoc] = await Promise.all([
      Seccion.exists({ _id: vSeccionId.value }),
      User.findById(vDocenteId.value).select('rol estado nombre apellido dni'),
    ]);

    if (!seccionExiste) {
      res.status(404).json({ error: 'La sección seleccionada no existe.' });
      return;
    }
    if (!docenteDoc || docenteDoc.rol !== 'Docente') {
      res.status(400).json({ error: 'El usuario seleccionado como docente no existe o no posee rol Docente.' });
      return;
    }
    if (docenteDoc.estado === 'Inactivo') {
      res.status(400).json({ error: 'El docente seleccionado se encuentra Inactivo.' });
      return;
    }

    const nuevaMateria = await Materia.create({
      nombre_materia: vNombre.value,
      seccion_id: vSeccionId.value,
      docente_id: vDocenteId.value,
      programa_url: vUrl.value || '',
      ...(vHorarios.value ? { horarios: vHorarios.value } : {}),
    });

    const poblada: any = await Materia.findById(nuevaMateria._id)
      .populate({
        path: 'seccion_id',
        populate: { path: 'curso_id' },
      })
      .populate('docente_id');

    const doc = poblada?.docente_id || {};
    const cursoNom = poblada?.seccion_id?.curso_id?.nombre_curso || '';
    const secNom = poblada?.seccion_id?.nombre_seccion || '';

    await registrarAuditoria({
      categoria: 'usuario_vinculo',
      accion: `Asignación de titularidad docente en materia "${vNombre.value}"`,
      entidad: 'Materia',
      entidadId: nuevaMateria._id,
      actor: req.usuario,
      objetivo: {
        apellido: doc.apellido,
        nombre: doc.nombre,
        dni: doc.dni,
        rol: 'Docente',
      },
      detalle: `Materia: ${vNombre.value} (${cursoNom} ${secNom}) · Docente titular asignado: ${doc.apellido || ''}, ${doc.nombre || ''}`,
      metadata: {
        nombre_materia: vNombre.value,
        docente_id: String(vDocenteId.value),
        seccion_id: String(vSeccionId.value),
      },
    });

    res.status(201).json(poblada);
  } catch (error: any) {
    res.status(500).json({ error: 'Error al crear la materia.', detalle: error.message });
  }
}

/**
 * @función actualizarMateria
 * @descripción Modifica los datos de una materia validando ObjectId, referencias y campos opcionales.
 */
export async function actualizarMateria(req: AuthRequest, res: Response): Promise<void> {
  try {
    const vId = validarObjectId(req.params.id, 'ID de la materia');
    if (!vId.ok) {
      res.status(400).json({ error: vId.error });
      return;
    }

    const previa: any = await Materia.findById(vId.value).populate('docente_id', 'nombre apellido dni');
    if (!previa) {
      res.status(404).json({ error: 'Materia no encontrada.' });
      return;
    }

    const { nombre_materia, seccion_id, docente_id, programa_url, horarios } = req.body;
    const updateData: Record<string, any> = {};

    if (nombre_materia !== undefined) {
      const vNombre = validarTexto(nombre_materia, 'nombre de la materia', {
        obligatorio: true,
        minLen: 2,
        maxLen: 120,
      });
      if (!vNombre.ok) {
        res.status(400).json({ error: vNombre.error });
        return;
      }
      updateData.nombre_materia = vNombre.value;
    }

    if (seccion_id !== undefined) {
      const vSeccionId = validarObjectId(seccion_id, 'ID de la sección');
      if (!vSeccionId.ok) {
        res.status(400).json({ error: vSeccionId.error });
        return;
      }
      const seccionExiste = await Seccion.exists({ _id: vSeccionId.value });
      if (!seccionExiste) {
        res.status(404).json({ error: 'La sección seleccionada no existe.' });
        return;
      }
      updateData.seccion_id = vSeccionId.value;
    }

    if (docente_id !== undefined) {
      const vDocenteId = validarObjectId(docente_id, 'ID del docente');
      if (!vDocenteId.ok) {
        res.status(400).json({ error: vDocenteId.error });
        return;
      }
      const docenteDoc = await User.findById(vDocenteId.value).select('rol estado');
      if (!docenteDoc || docenteDoc.rol !== 'Docente') {
        res.status(400).json({ error: 'El usuario seleccionado no posee rol Docente.' });
        return;
      }
      if (docenteDoc.estado === 'Inactivo') {
        res.status(400).json({ error: 'El docente seleccionado se encuentra Inactivo.' });
        return;
      }
      updateData.docente_id = vDocenteId.value;
    }

    if (programa_url !== undefined) {
      const vUrl = validarUrlOpcionalSegura(programa_url, 'URL del programa');
      if (!vUrl.ok) {
        res.status(400).json({ error: vUrl.error });
        return;
      }
      updateData.programa_url = vUrl.value || '';
    }

    if (horarios !== undefined) {
      const vHorarios = validarHorariosOpcional(horarios);
      if (!vHorarios.ok) {
        res.status(400).json({ error: vHorarios.error });
        return;
      }
      updateData.horarios = vHorarios.value;
    }

    const materia: any = await Materia.findByIdAndUpdate(vId.value, updateData, {
      new: true,
      runValidators: true,
    })
      .populate({
        path: 'seccion_id',
        populate: { path: 'curso_id' },
      })
      .populate('docente_id');

    const docNuevo = materia.docente_id || {};
    const docPrevio = previa?.docente_id || {};
    const cambioDocente =
      previa && String(docPrevio._id || previa.docente_id || '') !== String(docNuevo._id || updateData.docente_id || '');

    await registrarAuditoria({
      categoria: 'usuario_vinculo',
      accion: cambioDocente
        ? `Cambio de titularidad docente en "${materia.nombre_materia}"`
        : `Actualización de materia "${materia.nombre_materia}"`,
      entidad: 'Materia',
      entidadId: materia._id,
      actor: req.usuario,
      objetivo: {
        apellido: docNuevo.apellido,
        nombre: docNuevo.nombre,
        dni: docNuevo.dni,
        rol: 'Docente',
      },
      detalle: cambioDocente
        ? `Docente anterior: ${docPrevio.apellido || '-'}, ${docPrevio.nombre || ''} → Nuevo titular: ${docNuevo.apellido || ''}, ${docNuevo.nombre || ''}`
        : `Materia actualizada: ${materia.nombre_materia} · Docente: ${docNuevo.apellido || ''}, ${docNuevo.nombre || ''}`,
      metadata: {
        nombre_materia: materia.nombre_materia,
        docenteAnteriorId: docPrevio._id ? String(docPrevio._id) : '',
        docenteNuevoId: docNuevo._id ? String(docNuevo._id) : '',
      },
    });

    res.json(materia);
  } catch (error: any) {
    res.status(500).json({ error: 'Error al actualizar la materia.', detalle: error.message });
  }
}

/**
 * @función eliminarMateria
 * @descripción Elimina una materia de la base de datos por su ID.
 */
export async function eliminarMateria(req: AuthRequest, res: Response): Promise<void> {
  try {
    const vId = validarObjectId(req.params.id, 'ID de la materia');
    if (!vId.ok) {
      res.status(400).json({ error: vId.error });
      return;
    }

    const eliminada: any = await Materia.findByIdAndDelete(vId.value).populate(
      'docente_id',
      'nombre apellido dni'
    );

    if (!eliminada) {
      res.status(404).json({ error: 'Materia no encontrada.' });
      return;
    }

    const doc = eliminada.docente_id || {};
    await registrarAuditoria({
      categoria: 'usuario_vinculo',
      accion: `Eliminación de materia "${eliminada.nombre_materia}"`,
      entidad: 'Materia',
      entidadId: vId.value,
      actor: req.usuario,
      objetivo: {
        apellido: doc.apellido,
        nombre: doc.nombre,
        dni: doc.dni,
        rol: 'Docente',
      },
      detalle: `Materia eliminada: ${eliminada.nombre_materia}`,
    });

    res.json({ mensaje: 'Materia eliminada exitosamente.' });
  } catch (error: any) {
    res.status(500).json({ error: 'Error al eliminar la materia.', detalle: error.message });
  }
}
