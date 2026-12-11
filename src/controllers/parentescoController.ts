/**
 * @archivo src/controllers/parentescoController.ts
 * @descripción Controlador para la gestión de relaciones de Parentesco (ABM Padre/Tutor - Alumno) en el Instituto José Peña.
 */

import { Response } from 'express';
import { AuthRequest } from '../middleware/authMiddleware.js';
import { Parentesco } from '../models/Parentesco.js';
import { User } from '../models/User.js';
import { registrarAuditoria } from '../services/auditoriaService.js';
import { sincronizarNotificacionesParaAlumnos } from '../services/notificacionPromedioService.js';
import {
  TIPOS_VINCULO_VALIDOS,
  validarDni,
  validarEnum,
  validarObjectId,
} from '../utils/validadoresBackend.js';

/**
 * @función listarParentescos
 * @descripción Lista todos los vínculos de parentesco registrados, poblando datos de Padre y Alumno.
 */
export async function listarParentescos(req: AuthRequest, res: Response): Promise<void> {
  try {
    const parentescos = await Parentesco.find()
      .populate('padre_id')
      .populate('alumno_id')
      .sort({ createdAt: -1 });

    res.json(parentescos);
  } catch (error: any) {
    res.status(500).json({ error: 'Error al listar relaciones de parentesco.', detalle: error.message });
  }
}

/**
 * @función crearParentesco
 * @descripción Registra un nuevo vínculo de tutoría entre un Padre/Tutor y un Alumno (cada alumno puede tener solamente un padre).
 */
export async function crearParentesco(req: AuthRequest, res: Response): Promise<void> {
  try {
    let { padre_id, alumno_id, padre_dni, alumno_dni, tipo_vinculo } = req.body;

    if (!padre_id && padre_dni !== undefined && String(padre_dni).trim() !== '') {
      const vPadreDni = validarDni(padre_dni, true, 'DNI del padre/tutor');
      if (!vPadreDni.ok) {
        res.status(400).json({ error: vPadreDni.error });
        return;
      }
      const p = await User.findOne({ dni: vPadreDni.value, rol: 'Padre' });
      if (!p) {
        res.status(404).json({ error: `No existe un usuario Padre/Tutor con DNI ${vPadreDni.value}.` });
        return;
      }
      padre_id = p._id;
    }

    if (!alumno_id && alumno_dni !== undefined && String(alumno_dni).trim() !== '') {
      const vAlumnoDni = validarDni(alumno_dni, true, 'DNI del alumno');
      if (!vAlumnoDni.ok) {
        res.status(400).json({ error: vAlumnoDni.error });
        return;
      }
      const a = await User.findOne({ dni: vAlumnoDni.value, rol: 'Alumno' });
      if (!a) {
        res.status(404).json({ error: `No existe un usuario Alumno con DNI ${vAlumnoDni.value}.` });
        return;
      }
      alumno_id = a._id;
    }

    const vPadreId = validarObjectId(padre_id, 'ID del padre/tutor');
    if (!vPadreId.ok) {
      res.status(400).json({ error: vPadreId.error });
      return;
    }

    const vAlumnoId = validarObjectId(alumno_id, 'ID del alumno');
    if (!vAlumnoId.ok) {
      res.status(400).json({ error: vAlumnoId.error });
      return;
    }

    const vVinculo = validarEnum(tipo_vinculo, TIPOS_VINCULO_VALIDOS, 'tipo de vínculo', {
      obligatorio: true,
    });
    if (!vVinculo.ok) {
      res.status(400).json({ error: vVinculo.error });
      return;
    }

    const [padreDoc, alumnoDoc] = await Promise.all([
      User.findById(vPadreId.value).select('rol estado'),
      User.findById(vAlumnoId.value).select('rol estado'),
    ]);
    if (!padreDoc || padreDoc.rol !== 'Padre') {
      res.status(400).json({ error: 'El usuario seleccionado como tutor no existe o no posee rol Padre.' });
      return;
    }
    if (!alumnoDoc || alumnoDoc.rol !== 'Alumno') {
      res.status(400).json({ error: 'El usuario seleccionado como estudiante no existe o no posee rol Alumno.' });
      return;
    }

    const existente = await Parentesco.findOne({ alumno_id: vAlumnoId.value }).populate(
      'padre_id',
      'nombre apellido dni'
    );
    if (existente) {
      if (String((existente.padre_id as any)?._id || existente.padre_id) === String(vPadreId.value)) {
        res.status(409).json({ error: 'Este vínculo entre el padre/tutor y el alumno ya existe.' });
        return;
      }
      const pad = existente.padre_id as any;
      res.status(409).json({
        error: `Cada alumno puede tener solamente un padre/tutor. Ya se encuentra vinculado a ${pad?.nombre || ''} ${pad?.apellido || ''} (DNI ${pad?.dni || ''}).`,
      });
      return;
    }

    const nuevo = await Parentesco.create({
      padre_id: vPadreId.value,
      alumno_id: vAlumnoId.value,
      tipo_vinculo: vVinculo.value,
    });
    const poblado: any = await Parentesco.findById(nuevo._id).populate('padre_id').populate('alumno_id');

    await sincronizarNotificacionesParaAlumnos([vAlumnoId.value!]);

    const pad = poblado?.padre_id || {};
    const alu = poblado?.alumno_id || {};
    await registrarAuditoria({
      categoria: 'usuario_vinculo',
      accion: `Vinculación de parentesco (${vVinculo.value})`,
      entidad: 'Parentesco',
      entidadId: nuevo._id,
      actor: req.usuario,
      objetivo: {
        apellido: alu.apellido,
        nombre: alu.nombre,
        dni: alu.dni,
        rol: 'Alumno',
      },
      detalle: `Tutor: ${pad.apellido || ''}, ${pad.nombre || ''} (DNI ${pad.dni || '-'}) vinculado como "${vVinculo.value}" al alumno ${alu.apellido || ''}, ${alu.nombre || ''}`,
      metadata: {
        padre_dni: pad.dni,
        alumno_dni: alu.dni,
        tipo_vinculo: vVinculo.value,
      },
    });

    res.status(201).json(poblado);
  } catch (error: any) {
    res.status(500).json({ error: 'Error al crear la relación de parentesco.', detalle: error.message });
  }
}

/**
 * @función actualizarParentesco
 * @descripción Actualiza un vínculo de parentesco existente por su ID respetando 1 padre por alumno.
 */
export async function actualizarParentesco(req: AuthRequest, res: Response): Promise<void> {
  try {
    const vId = validarObjectId(req.params.id, 'ID del parentesco');
    if (!vId.ok) {
      res.status(400).json({ error: vId.error });
      return;
    }

    const { padre_id, alumno_id, tipo_vinculo } = req.body;
    const updateData: Record<string, any> = {};

    if (padre_id !== undefined) {
      const vPadreId = validarObjectId(padre_id, 'ID del padre/tutor');
      if (!vPadreId.ok) {
        res.status(400).json({ error: vPadreId.error });
        return;
      }
      const padreDoc = await User.findById(vPadreId.value).select('rol');
      if (!padreDoc || padreDoc.rol !== 'Padre') {
        res.status(400).json({ error: 'El usuario seleccionado no posee rol Padre.' });
        return;
      }
      updateData.padre_id = vPadreId.value;
    }

    if (alumno_id !== undefined) {
      const vAlumnoId = validarObjectId(alumno_id, 'ID del alumno');
      if (!vAlumnoId.ok) {
        res.status(400).json({ error: vAlumnoId.error });
        return;
      }
      const alumnoDoc = await User.findById(vAlumnoId.value).select('rol');
      if (!alumnoDoc || alumnoDoc.rol !== 'Alumno') {
        res.status(400).json({ error: 'El usuario seleccionado no posee rol Alumno.' });
        return;
      }
      const conflicto = await Parentesco.findOne({
        alumno_id: vAlumnoId.value,
        _id: { $ne: vId.value },
      }).populate('padre_id', 'nombre apellido dni');
      if (conflicto) {
        const pad = conflicto.padre_id as any;
        res.status(409).json({
          error: `Cada alumno puede tener solamente un padre/tutor. El alumno ya está vinculado a ${pad?.nombre || ''} ${pad?.apellido || ''} (DNI ${pad?.dni || ''}).`,
        });
        return;
      }
      updateData.alumno_id = vAlumnoId.value;
    }

    if (tipo_vinculo !== undefined) {
      const vVinculo = validarEnum(tipo_vinculo, TIPOS_VINCULO_VALIDOS, 'tipo de vínculo', {
        obligatorio: true,
      });
      if (!vVinculo.ok) {
        res.status(400).json({ error: vVinculo.error });
        return;
      }
      updateData.tipo_vinculo = vVinculo.value;
    }

    const actualizado = await Parentesco.findByIdAndUpdate(vId.value, updateData, {
      new: true,
      runValidators: true,
    })
      .populate('padre_id')
      .populate('alumno_id');

    if (!actualizado) {
      res.status(404).json({ error: 'Parentesco no encontrado.' });
      return;
    }

    const pad = (actualizado as any)?.padre_id || {};
    const alu = (actualizado as any)?.alumno_id || {};
    if (alu._id) {
      await sincronizarNotificacionesParaAlumnos([alu._id]);
    }
    await registrarAuditoria({
      categoria: 'usuario_vinculo',
      accion: `Actualización de vínculo de parentesco (${actualizado.tipo_vinculo})`,
      entidad: 'Parentesco',
      entidadId: actualizado._id,
      actor: req.usuario,
      objetivo: {
        apellido: alu.apellido,
        nombre: alu.nombre,
        dni: alu.dni,
        rol: 'Alumno',
      },
      detalle: `Tutor: ${pad.apellido || ''}, ${pad.nombre || ''} (DNI ${pad.dni || '-'}) · Vínculo: ${actualizado.tipo_vinculo}`,
      metadata: { padre_dni: pad.dni, alumno_dni: alu.dni, tipo_vinculo: actualizado.tipo_vinculo },
    });

    res.json(actualizado);
  } catch (error: any) {
    res.status(500).json({ error: 'Error al actualizar la relación de parentesco.', detalle: error.message });
  }
}

/**
 * @función eliminarParentesco
 * @descripción Elimina una relación de parentesco por su ID.
 */
export async function eliminarParentesco(req: AuthRequest, res: Response): Promise<void> {
  try {
    const vId = validarObjectId(req.params.id, 'ID del parentesco');
    if (!vId.ok) {
      res.status(400).json({ error: vId.error });
      return;
    }

    const eliminado: any = await Parentesco.findByIdAndDelete(vId.value)
      .populate('padre_id', 'nombre apellido dni')
      .populate('alumno_id', 'nombre apellido dni');

    if (!eliminado) {
      res.status(404).json({ error: 'Parentesco no encontrado.' });
      return;
    }

    const pad = eliminado.padre_id || {};
    const alu = eliminado.alumno_id || {};
    await registrarAuditoria({
      categoria: 'usuario_vinculo',
      accion: 'Desvinculación de parentesco Padre/Tutor - Alumno',
      entidad: 'Parentesco',
      entidadId: vId.value,
      actor: req.usuario,
      objetivo: {
        apellido: alu.apellido,
        nombre: alu.nombre,
        dni: alu.dni,
        rol: 'Alumno',
      },
      detalle: `Desvinculado tutor ${pad.apellido || ''}, ${pad.nombre || ''} (DNI ${pad.dni || '-'}) del alumno ${alu.apellido || ''}, ${alu.nombre || ''}`,
    });

    res.json({ mensaje: 'Parentesco eliminado exitosamente.' });
  } catch (error: any) {
    res.status(500).json({ error: 'Error al eliminar el parentesco.', detalle: error.message });
  }
}
