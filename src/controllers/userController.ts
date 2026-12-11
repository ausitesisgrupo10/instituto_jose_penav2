/**
 * @archivo src/controllers/userController.ts
 * @descripción Controlador para la gestión de usuarios (ABM/CRUD) del Instituto José Peña.
 */

import { Response } from 'express';
import bcrypt from 'bcryptjs';
import { AuthRequest } from '../middleware/authMiddleware.js';
import { User } from '../models/User.js';
import { Curso } from '../models/Curso.js';
import { Seccion } from '../models/Seccion.js';
import { validarCantidadSancionesNumerica } from '../utils/inasistenciasRn02.js';
import { registrarAuditoria } from '../services/auditoriaService.js';
import {
  ESTADOS_ACTIVO_INACTIVO,
  ESTADOS_CONVIVENCIA_VALIDOS,
  ROLES_USUARIO_VALIDOS,
  TURNOS_INSTITUCIONALES,
  validarDecimalEnRango,
  validarDni,
  validarEmailOpcional,
  validarEnum,
  validarFechaStringYYYYMMDD,
  validarObjectId,
  validarTexto,
} from '../utils/validadoresBackend.js';

function validarYNormalizarPerfilMetadata(
  rawMeta: unknown,
  baseMeta: Record<string, any> = {}
): { ok: boolean; metadata?: Record<string, any>; error?: string } {
  if (rawMeta !== undefined && (rawMeta === null || typeof rawMeta !== 'object' || Array.isArray(rawMeta))) {
    return { ok: false, error: 'El campo perfil_metadata debe ser un objeto válido.' };
  }
  const entrante = (rawMeta || {}) as Record<string, any>;
  const metadata: Record<string, any> = { ...baseMeta, ...entrante };

  if (Object.prototype.hasOwnProperty.call(entrante, 'email')) {
    const vEmail = validarEmailOpcional(entrante.email);
    if (!vEmail.ok) return { ok: false, error: vEmail.error };
    metadata.email = vEmail.value;
  }

  if (Object.prototype.hasOwnProperty.call(entrante, 'fecha_nacimiento')) {
    const vFecha = validarFechaStringYYYYMMDD(entrante.fecha_nacimiento, 'fecha de nacimiento', false);
    if (!vFecha.ok) return { ok: false, error: vFecha.error };
    if (vFecha.value && vFecha.value > new Date().toISOString().split('T')[0]) {
      return { ok: false, error: 'La fecha de nacimiento no puede ser futura.' };
    }
    metadata.fecha_nacimiento = vFecha.value;
  }

  if (
    Object.prototype.hasOwnProperty.call(entrante, 'sanciones') &&
    entrante.sanciones !== undefined &&
    entrante.sanciones !== ''
  ) {
    const valSanc = validarCantidadSancionesNumerica(entrante.sanciones);
    if (!valSanc.ok) return { ok: false, error: valSanc.error };
    metadata.sanciones = valSanc.valor;
  }

  if (
    Object.prototype.hasOwnProperty.call(entrante, 'promedio_general') &&
    entrante.promedio_general !== undefined &&
    entrante.promedio_general !== ''
  ) {
    const vProm = validarDecimalEnRango(
      entrante.promedio_general,
      0,
      10,
      'promedio general',
      { obligatorio: false, maxDecimales: 2 }
    );
    if (!vProm.ok) return { ok: false, error: vProm.error };
    metadata.promedio_general = vProm.value;
  }

  if (
    Object.prototype.hasOwnProperty.call(entrante, 'estado_convivencia') &&
    entrante.estado_convivencia !== undefined &&
    String(entrante.estado_convivencia).trim() !== ''
  ) {
    const vConv = validarEnum(
      entrante.estado_convivencia,
      ESTADOS_CONVIVENCIA_VALIDOS,
      'estado de convivencia'
    );
    if (!vConv.ok) return { ok: false, error: vConv.error };
    metadata.estado_convivencia = vConv.value;
  }

  for (const campo of [
    'telefono',
    'celular',
    'direccion',
    'barrio',
    'localidad',
    'provincia',
    'contacto',
    'contacto_emergencia',
    'legajo',
    'titulo',
    'asignatura',
    'cargo',
    'cargo_sector',
    'area_usuario',
    'observacion_general',
  ]) {
    if (Object.prototype.hasOwnProperty.call(entrante, campo)) {
      const vTxt = validarTexto(entrante[campo], campo, {
        obligatorio: false,
        maxLen: campo === 'observacion_general' ? 1000 : 200,
      });
      if (!vTxt.ok) return { ok: false, error: vTxt.error };
      metadata[campo] = vTxt.value;
    }
  }

  return { ok: true, metadata };
}

/**
 * @función listarUsuarios
 * @descripción Lista todos los usuarios registrados con opción de filtrado por rol y búsqueda por DNI o Nombre.
 */
export async function listarUsuarios(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { rol, search, fechaDesde, fechaHasta } = req.query as Record<string, string | undefined>;
    const desdeTrim = String(fechaDesde || '').trim();
    const hastaTrim = String(fechaHasta || '').trim();

    if (desdeTrim) {
      const vDesde = validarFechaStringYYYYMMDD(desdeTrim, 'Fecha Desde', true);
      if (!vDesde.ok) {
        res.status(400).json({ error: vDesde.error });
        return;
      }
    }
    if (hastaTrim) {
      const vHasta = validarFechaStringYYYYMMDD(hastaTrim, 'Fecha Hasta', true);
      if (!vHasta.ok) {
        res.status(400).json({ error: vHasta.error });
        return;
      }
    }

    if (desdeTrim && hastaTrim && desdeTrim > hastaTrim) {
      res.status(400).json({ error: 'La "Fecha Desde" no puede ser mayor que la "Fecha Hasta".' });
      return;
    }

    const filtro: any = {};

    if (rol && rol !== 'Todos') {
      const vRol = validarEnum(rol, ROLES_USUARIO_VALIDOS, 'rol');
      if (!vRol.ok) {
        res.status(400).json({ error: vRol.error });
        return;
      }
      filtro.rol = vRol.value;
    }

    if (desdeTrim || hastaTrim) {
      const rango: Record<string, Date> = {};
      if (/^\d{4}-\d{2}-\d{2}$/.test(desdeTrim)) {
        rango.$gte = new Date(`${desdeTrim}T00:00:00.000Z`);
      }
      if (/^\d{4}-\d{2}-\d{2}$/.test(hastaTrim)) {
        rango.$lte = new Date(`${hastaTrim}T23:59:59.999Z`);
      }
      if (Object.keys(rango).length > 0) {
        filtro.createdAt = rango;
      }
    }

    if (search) {
      const terminos = String(search).trim().split(/\s+/).filter(Boolean);
      if (terminos.length > 1) {
        filtro.$and = terminos.map((t) => {
          const r = new RegExp(t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
          return { $or: [{ nombre: r }, { apellido: r }, { dni: r }] };
        });
      } else if (terminos.length === 1) {
        const regex = new RegExp(terminos[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
        filtro.$or = [{ nombre: regex }, { apellido: regex }, { dni: regex }];
      }
    }

    const usuarios = await User.find(filtro)
      .populate('curso_id')
      .populate('seccion_id')
      .sort({ apellido: 1, nombre: 1 });

    res.json(usuarios);
  } catch (error: any) {
    res.status(500).json({ error: 'Error al listar usuarios.', detalle: error.message });
  }
}

/**
 * @función crearUsuario
 * @descripción Crea un nuevo usuario en la base de datos de MongoDB validando obligatorios, opcionales y hasheando contraseña.
 */
export async function crearUsuario(req: AuthRequest, res: Response): Promise<void> {
  try {
    const {
      dni,
      nombre,
      apellido,
      rol,
      estado,
      permisos,
      perfil_metadata,
      password,
      curso_id,
      seccion_id,
      turno,
    } = req.body;

    const vDni = validarDni(dni, true);
    if (!vDni.ok) {
      res.status(400).json({ error: vDni.error });
      return;
    }
    const vNombre = validarTexto(nombre, 'nombre', { obligatorio: true, minLen: 1, maxLen: 120 });
    if (!vNombre.ok) {
      res.status(400).json({ error: vNombre.error });
      return;
    }
    const vApellido = validarTexto(apellido, 'apellido', {
      obligatorio: true,
      minLen: 1,
      maxLen: 120,
    });
    if (!vApellido.ok) {
      res.status(400).json({ error: vApellido.error });
      return;
    }
    const vRol = validarEnum(rol, ROLES_USUARIO_VALIDOS, 'rol', { obligatorio: true });
    if (!vRol.ok) {
      res.status(400).json({ error: vRol.error });
      return;
    }

    const vEstado = validarEnum(estado, ESTADOS_ACTIVO_INACTIVO, 'estado', {
      obligatorio: false,
      defaultValor: 'Activo',
    });
    if (!vEstado.ok) {
      res.status(400).json({ error: vEstado.error });
      return;
    }
    if (vEstado.value === 'Inactivo' && req.usuario?.rol !== 'Director') {
      res.status(403).json({
        error: 'Solo el rol Director está autorizado para registrar bajas lógicas (estado Inactivo).',
      });
      return;
    }

    if (permisos !== undefined && (!Array.isArray(permisos) || !permisos.every((p) => typeof p === 'string'))) {
      res.status(400).json({ error: 'El campo permisos debe ser un arreglo de cadenas de texto.' });
      return;
    }

    if (password !== undefined && String(password).trim() !== '') {
      const vPass = validarTexto(password, 'contraseña', { minLen: 4, maxLen: 128 });
      if (!vPass.ok) {
        res.status(400).json({ error: vPass.error });
        return;
      }
    }

    const vCursoId = validarObjectId(curso_id, 'ID del curso', false);
    if (!vCursoId.ok) {
      res.status(400).json({ error: vCursoId.error });
      return;
    }
    const vSeccionId = validarObjectId(seccion_id, 'ID de la sección', false);
    if (!vSeccionId.ok) {
      res.status(400).json({ error: vSeccionId.error });
      return;
    }
    const vTurno = validarEnum(turno, TURNOS_INSTITUCIONALES, 'turno', { obligatorio: false });
    if (!vTurno.ok) {
      res.status(400).json({ error: vTurno.error });
      return;
    }

    const existe = await User.findOne({ dni: vDni.value } as any);
    if (existe) {
      res.status(409).json({ error: `Ya existe un usuario con el DNI ${vDni.value}.` });
      return;
    }

    const vMeta = validarYNormalizarPerfilMetadata(perfil_metadata);
    if (!vMeta.ok || !vMeta.metadata) {
      res.status(400).json({ error: vMeta.error || 'Metadatos de perfil inválidos.' });
      return;
    }
    const metadata = vMeta.metadata;

    let turnoFinal = vTurno.value;
    if (vRol.value === 'Alumno') {
      if (vCursoId.value) {
        const cDoc = await Curso.findById(vCursoId.value);
        if (!cDoc) {
          res.status(404).json({ error: 'El curso seleccionado no existe.' });
          return;
        }
        metadata.curso_id = vCursoId.value;
        metadata.curso = cDoc.nombre_curso;
      }
      if (vSeccionId.value) {
        const sDoc = await Seccion.findById(vSeccionId.value);
        if (!sDoc) {
          res.status(404).json({ error: 'La sección seleccionada no existe.' });
          return;
        }
        metadata.seccion_id = vSeccionId.value;
        metadata.seccion = sDoc.nombre_seccion;
        if (!turnoFinal && sDoc.turno) {
          turnoFinal = sDoc.turno;
        }
      }
      if (turnoFinal) metadata.turno = turnoFinal;
    }

    const passwordPlano = password && String(password).trim() ? String(password).trim() : '123456';
    const passwordHash = await bcrypt.hash(passwordPlano, 10);
    const estadoConvivenciaFinal = metadata.estado_convivencia === 'Condicional' ? 'Condicional' : 'Regular';
    const esInactivo = vEstado.value === 'Inactivo';

    const nuevoUsuario = await User.create({
      dni: vDni.value,
      nombre: vNombre.value,
      apellido: vApellido.value,
      rol: vRol.value,
      permisos: permisos || [],
      perfil_metadata: metadata,
      curso_id: vRol.value === 'Alumno' ? vCursoId.value || null : null,
      seccion_id: vRol.value === 'Alumno' ? vSeccionId.value || null : null,
      turno: vRol.value === 'Alumno' ? turnoFinal || metadata.turno || undefined : undefined,
      passwordHash,
      estado: vEstado.value,
      activo: !esInactivo,
      fecha_baja: esInactivo ? new Date() : null,
      estado_convivencia: estadoConvivenciaFinal,
    });

    const usuarioPoblado = await User.findById(nuevoUsuario._id)
      .populate('curso_id')
      .populate('seccion_id');

    await registrarAuditoria({
      categoria: 'usuario_vinculo',
      accion: `Creación de usuario (${nuevoUsuario.rol})`,
      entidad: 'User',
      entidadId: nuevoUsuario._id,
      actor: req.usuario,
      objetivo: {
        apellido: nuevoUsuario.apellido,
        nombre: nuevoUsuario.nombre,
        dni: nuevoUsuario.dni,
        rol: nuevoUsuario.rol,
      },
      detalle: `Usuario creado con rol ${nuevoUsuario.rol} y estado ${nuevoUsuario.estado}`,
      metadata: { rol: nuevoUsuario.rol, estado: nuevoUsuario.estado },
    });

    res.status(201).json(usuarioPoblado || nuevoUsuario);
  } catch (error: any) {
    res.status(500).json({ error: 'Error al crear usuario.', detalle: error.message });
  }
}

/**
 * @función actualizarUsuario
 * @descripción Actualiza los datos de un usuario existente validando ObjectId, enumeraciones y relaciones.
 */
export async function actualizarUsuario(req: AuthRequest, res: Response): Promise<void> {
  try {
    const vId = validarObjectId(req.params.id, 'ID del usuario');
    if (!vId.ok) {
      res.status(400).json({ error: vId.error });
      return;
    }

    const { nombre, apellido, rol, estado, permisos, perfil_metadata, password, curso_id, seccion_id, turno } = req.body;

    const usuarioPrevio = await User.findById(vId.value);
    if (!usuarioPrevio) {
      res.status(404).json({ error: 'Usuario no encontrado.' });
      return;
    }

    const vEstado = validarEnum(estado, ESTADOS_ACTIVO_INACTIVO, 'estado', { obligatorio: false });
    if (!vEstado.ok) {
      res.status(400).json({ error: vEstado.error });
      return;
    }

    if (vEstado.value === 'Inactivo' && usuarioPrevio.estado !== 'Inactivo' && req.usuario?.rol !== 'Director') {
      res.status(403).json({
        error: 'Solo el rol Director está autorizado para generar bajas lógicas (estado Inactivo) en el sistema.',
      });
      return;
    }

    const actualizacion: any = {};

    if (nombre !== undefined) {
      const vNombre = validarTexto(nombre, 'nombre', { obligatorio: true, minLen: 1, maxLen: 120 });
      if (!vNombre.ok) {
        res.status(400).json({ error: vNombre.error });
        return;
      }
      actualizacion.nombre = vNombre.value;
    }

    if (apellido !== undefined) {
      const vApellido = validarTexto(apellido, 'apellido', { obligatorio: true, minLen: 1, maxLen: 120 });
      if (!vApellido.ok) {
        res.status(400).json({ error: vApellido.error });
        return;
      }
      actualizacion.apellido = vApellido.value;
    }

    if (rol !== undefined) {
      const vRol = validarEnum(rol, ROLES_USUARIO_VALIDOS, 'rol', { obligatorio: true });
      if (!vRol.ok) {
        res.status(400).json({ error: vRol.error });
        return;
      }
      actualizacion.rol = vRol.value;
    }

    if (vEstado.value) {
      actualizacion.estado = vEstado.value;
      actualizacion.activo = vEstado.value !== 'Inactivo';
      actualizacion.fecha_baja =
        vEstado.value === 'Inactivo' ? usuarioPrevio.fecha_baja || new Date() : null;
    }

    if (permisos !== undefined) {
      if (!Array.isArray(permisos) || !permisos.every((p) => typeof p === 'string')) {
        res.status(400).json({ error: 'El campo permisos debe ser un arreglo de cadenas de texto.' });
        return;
      }
      actualizacion.permisos = permisos;
    }

    if (password !== undefined && String(password).trim() !== '') {
      const vPass = validarTexto(password, 'contraseña', { minLen: 4, maxLen: 128 });
      if (!vPass.ok) {
        res.status(400).json({ error: vPass.error });
        return;
      }
      actualizacion.passwordHash = await bcrypt.hash(vPass.value!, 10);
    }

    const vMeta = validarYNormalizarPerfilMetadata(
      perfil_metadata,
      usuarioPrevio.perfil_metadata || {}
    );
    if (!vMeta.ok || !vMeta.metadata) {
      res.status(400).json({ error: vMeta.error || 'Metadatos de perfil inválidos.' });
      return;
    }
    const metadata = vMeta.metadata;

    if (metadata.estado_convivencia === 'Condicional' || metadata.estado_convivencia === 'Regular') {
      actualizacion.estado_convivencia = metadata.estado_convivencia;
    }

    const targetRol = actualizacion.rol || usuarioPrevio.rol;

    if (targetRol === 'Alumno') {
      if (curso_id !== undefined) {
        const vCursoId = validarObjectId(curso_id, 'ID del curso', false);
        if (!vCursoId.ok) {
          res.status(400).json({ error: vCursoId.error });
          return;
        }
        actualizacion.curso_id = vCursoId.value || null;
      } else {
        actualizacion.curso_id = usuarioPrevio.curso_id || null;
      }

      if (seccion_id !== undefined) {
        const vSeccionId = validarObjectId(seccion_id, 'ID de la sección', false);
        if (!vSeccionId.ok) {
          res.status(400).json({ error: vSeccionId.error });
          return;
        }
        actualizacion.seccion_id = vSeccionId.value || null;
      } else {
        actualizacion.seccion_id = usuarioPrevio.seccion_id || null;
      }

      if (turno !== undefined) {
        const vTurno = validarEnum(turno, TURNOS_INSTITUCIONALES, 'turno', { obligatorio: false });
        if (!vTurno.ok) {
          res.status(400).json({ error: vTurno.error });
          return;
        }
        actualizacion.turno = vTurno.value;
      } else {
        actualizacion.turno = usuarioPrevio.turno;
      }

      if (actualizacion.curso_id) {
        const cDoc = await Curso.findById(actualizacion.curso_id);
        if (!cDoc) {
          res.status(404).json({ error: 'El curso seleccionado no existe.' });
          return;
        }
        metadata.curso_id = actualizacion.curso_id;
        metadata.curso = cDoc.nombre_curso;
      }
      if (actualizacion.seccion_id) {
        const sDoc = await Seccion.findById(actualizacion.seccion_id);
        if (!sDoc) {
          res.status(404).json({ error: 'La sección seleccionada no existe.' });
          return;
        }
        metadata.seccion_id = actualizacion.seccion_id;
        metadata.seccion = sDoc.nombre_seccion;
        if (!actualizacion.turno && sDoc.turno) {
          actualizacion.turno = sDoc.turno;
        }
      }
      if (actualizacion.turno) {
        metadata.turno = actualizacion.turno;
      }

      actualizacion.perfil_metadata = metadata;
    } else if (actualizacion.rol && actualizacion.rol !== 'Alumno') {
      actualizacion.curso_id = null;
      actualizacion.seccion_id = null;
      actualizacion.turno = undefined;
      delete metadata.curso_id;
      delete metadata.seccion_id;
      delete metadata.curso;
      delete metadata.seccion;
      delete metadata.turno;
      actualizacion.perfil_metadata = metadata;
    } else {
      if (turno !== undefined) {
        const vTurno = validarEnum(turno, TURNOS_INSTITUCIONALES, 'turno', { obligatorio: false });
        if (!vTurno.ok) {
          res.status(400).json({ error: vTurno.error });
          return;
        }
        actualizacion.turno = vTurno.value;
      }
      if (perfil_metadata) {
        actualizacion.perfil_metadata = metadata;
      }
    }

    const usuario = await User.findByIdAndUpdate(vId.value, actualizacion, {
      new: true,
      runValidators: true,
    })
      .populate('curso_id')
      .populate('seccion_id');

    const huboBajaLogica = vEstado.value === 'Inactivo' && usuarioPrevio.estado !== 'Inactivo';
    await registrarAuditoria({
      categoria: 'usuario_vinculo',
      accion: huboBajaLogica
        ? `Baja lógica de usuario (${usuarioPrevio.rol}) por Director`
        : `Edición de usuario y/o rol (${targetRol})`,
      entidad: 'User',
      entidadId: vId.value,
      actor: req.usuario,
      objetivo: {
        apellido: usuario?.apellido || usuarioPrevio.apellido,
        nombre: usuario?.nombre || usuarioPrevio.nombre,
        dni: usuario?.dni || usuarioPrevio.dni,
        rol: targetRol,
      },
      detalle: huboBajaLogica
        ? `Baja lógica aplicada (estado: Inactivo / activo: false)`
        : `Rol: ${usuarioPrevio.rol} → ${targetRol} · Estado: ${usuario?.estado || usuarioPrevio.estado}`,
      metadata: {
        rolAnterior: usuarioPrevio.rol,
        rolNuevo: targetRol,
        estado: usuario?.estado || usuarioPrevio.estado,
        ...(huboBajaLogica ? { activo: false } : {}),
      },
    });

    res.json(usuario);
  } catch (error: any) {
    res.status(500).json({ error: 'Error al actualizar usuario.', detalle: error.message });
  }
}

/**
 * @función eliminarUsuario
 * @descripción Baja lógica exclusiva de Director o eliminación definitiva si ?modo=permanente.
 */
export async function eliminarUsuario(req: AuthRequest, res: Response): Promise<void> {
  try {
    const vId = validarObjectId(req.params.id, 'ID del usuario');
    if (!vId.ok) {
      res.status(400).json({ error: vId.error });
      return;
    }

    const { modo } = req.query;

    const usuarioObj = await User.findById(vId.value);
    if (!usuarioObj) {
      res.status(404).json({ error: 'Usuario no encontrado.' });
      return;
    }

    if (modo === 'permanente') {
      if (req.usuario?.rol !== 'Admin' && req.usuario?.rol !== 'Director') {
        res.status(403).json({ error: 'No posee permisos para eliminar usuarios.' });
        return;
      }
      await User.findByIdAndDelete(vId.value);
      await registrarAuditoria({
        categoria: 'usuario_vinculo',
        accion: `Eliminación definitiva de usuario (${usuarioObj.rol})`,
        entidad: 'User',
        entidadId: vId.value,
        actor: req.usuario,
        objetivo: {
          apellido: usuarioObj.apellido,
          nombre: usuarioObj.nombre,
          dni: usuarioObj.dni,
          rol: usuarioObj.rol,
        },
        detalle: `Registro eliminado definitivamente del sistema`,
      });
      res.json({ mensaje: 'Usuario eliminado exitosamente.' });
      return;
    }

    if (req.usuario?.rol !== 'Director') {
      res.status(403).json({
        error: 'Solo el rol Director puede ejecutar bajas lógicas en el sistema.',
      });
      return;
    }

    usuarioObj.estado = 'Inactivo';
    usuarioObj.activo = false;
    usuarioObj.fecha_baja = new Date();
    await usuarioObj.save();

    await registrarAuditoria({
      categoria: 'usuario_vinculo',
      accion: `Baja lógica de usuario (${usuarioObj.rol}) por Director`,
      entidad: 'User',
      entidadId: usuarioObj._id,
      actor: req.usuario,
      objetivo: {
        apellido: usuarioObj.apellido,
        nombre: usuarioObj.nombre,
        dni: usuarioObj.dni,
        rol: usuarioObj.rol,
      },
      detalle: `Baja lógica aplicada (estado: Inactivo / activo: false)`,
      metadata: { activo: false, estado: 'Inactivo', rol: usuarioObj.rol },
    });

    res.json({
      mensaje: 'Usuario dado de baja lógicamente (estado Inactivo).',
      estado: 'Inactivo',
      activo: false,
      fecha_baja: usuarioObj.fecha_baja,
    });
  } catch (error: any) {
    res.status(500).json({ error: 'Error al eliminar usuario.', detalle: error.message });
  }
}
