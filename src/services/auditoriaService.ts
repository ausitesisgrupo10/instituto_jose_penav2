/**
 * @archivo src/services/auditoriaService.ts
 * @descripción Servicio centralizado para registrar trazabilidad de operaciones críticas
 * (Calificaciones RN-01, Asistencias RN-02, Sanciones/Convivencia RN-03, Usuarios/Roles/Vínculos/Bajas)
 * con ticket correlativo autogenerado y consulta estrictamente de solo lectura.
 */

import {
  AuditCounter,
  AuditLog,
  CategoriaAuditoria,
  EntidadAuditoria,
} from '../models/AuditLog.js';

export interface ActorAuditoria {
  _id?: any;
  apellido?: string;
  nombre?: string;
  dni?: string;
  rol?: string;
}

export interface ObjetivoAuditoria {
  apellido?: string;
  nombre?: string;
  dni?: string;
  rol?: string;
}

export interface RegistrarAuditoriaInput {
  categoria: CategoriaAuditoria;
  accion: string;
  entidad: EntidadAuditoria;
  entidadId?: unknown;
  actor?: ActorAuditoria | null;
  objetivo?: ObjetivoAuditoria | null;
  detalle?: string;
  metadata?: Record<string, unknown>;
}

const CLAVES_SENSIBLES = new Set([
  'password',
  'password_hash',
  'token',
  'jwt',
  'secret',
  'authorization',
  'adjunto_data',
]);

function sanitizarMetadata(obj?: Record<string, unknown>): Record<string, unknown> {
  if (!obj || typeof obj !== 'object') return {};
  const limpio: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (CLAVES_SENSIBLES.has(k.toLowerCase())) continue;
    if (v === undefined) continue;
    if (typeof v === 'string' && v.length > 400) {
      limpio[k] = `${v.slice(0, 397)}...`;
    } else if (v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date)) {
      limpio[k] = sanitizarMetadata(v as Record<string, unknown>);
    } else {
      limpio[k] = v;
    }
  }
  return limpio;
}

export async function generarSiguienteTicketAuditoria(): Promise<string> {
  const anio = new Date().getFullYear();
  const counterId = `audit_ticket_${anio}`;
  const counter = await AuditCounter.findByIdAndUpdate(
    counterId,
    { $inc: { seq: 1 } },
    { upsert: true, new: true }
  );
  const seq = Number(counter?.seq || 1);
  return `TKT-${anio}-${String(seq).padStart(6, '0')}`;
}

/**
 * Registra un evento de auditoría con número de ticket autogenerado.
 * Nunca propaga excepciones secundarias para no interrumpir la operación principal validada.
 */
export async function registrarAuditoria(
  input: RegistrarAuditoriaInput
): Promise<string | null> {
  try {
    const ticket = await generarSiguienteTicketAuditoria();
    const actor = input.actor || {};
    const objetivo = input.objetivo || {};

    await AuditLog.create({
      ticket,
      categoria: input.categoria,
      accion: String(input.accion || '').trim() || 'Operación registrada',
      entidad: input.entidad,
      entidad_id: input.entidadId ? String(input.entidadId) : '',
      actor_id: actor._id || null,
      actor_apellido: String(actor.apellido || 'Sistema').trim(),
      actor_nombre: String(actor.nombre || 'Automático').trim(),
      actor_dni: String(actor.dni || '-').trim(),
      actor_rol: String(actor.rol || 'Sistema').trim(),
      objetivo_apellido: String(objetivo.apellido || '').trim(),
      objetivo_nombre: String(objetivo.nombre || '').trim(),
      objetivo_dni: String(objetivo.dni || '').trim(),
      objetivo_rol: String(objetivo.rol || '').trim(),
      detalle: String(input.detalle || '').trim(),
      metadata: sanitizarMetadata(input.metadata),
    });

    return ticket;
  } catch (err) {
    console.error('⚠️ Error secundario al registrar auditoría:', err);
    return null;
  }
}

function escaparRegex(texto: string): string {
  return texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export interface FiltrosConsultaAuditoria {
  search?: string;
  categoria?: string;
  rol?: string;
  fechaDesde?: string;
  fechaHasta?: string;
  page?: number;
  limit?: number;
}

export async function consultarAuditoriaSoloLectura(filtros: FiltrosConsultaAuditoria) {
  const query: Record<string, any> = {};

  if (
    filtros.categoria &&
    ['calificacion', 'asistencia', 'sancion', 'usuario_vinculo'].includes(filtros.categoria)
  ) {
    query.categoria = filtros.categoria;
  }

  if (filtros.rol && filtros.rol !== 'Todos') {
    query.actor_rol = filtros.rol;
  }

  if (filtros.fechaDesde || filtros.fechaHasta) {
    query.createdAt = {};
    if (filtros.fechaDesde) {
      const d = new Date(`${filtros.fechaDesde}T00:00:00.000Z`);
      if (!isNaN(d.getTime())) query.createdAt.$gte = d;
    }
    if (filtros.fechaHasta) {
      const h = new Date(`${filtros.fechaHasta}T23:59:59.999Z`);
      if (!isNaN(h.getTime())) query.createdAt.$lte = h;
    }
    if (Object.keys(query.createdAt).length === 0) delete query.createdAt;
  }

  if (filtros.search && filtros.search.trim().length > 0) {
    const safeRegex = new RegExp(escaparRegex(filtros.search.trim()), 'i');
    query.$or = [
      { ticket: safeRegex },
      { actor_apellido: safeRegex },
      { actor_nombre: safeRegex },
      { actor_dni: safeRegex },
      { objetivo_apellido: safeRegex },
      { objetivo_nombre: safeRegex },
      { objetivo_dni: safeRegex },
      { accion: safeRegex },
      { detalle: safeRegex },
    ];
  }

  const page = Math.max(1, Number(filtros.page || 1) || 1);
  const limit = Math.min(200, Math.max(10, Number(filtros.limit || 50) || 50));
  const skip = (page - 1) * limit;

  const [registros, total, conteoPorCategoria] = await Promise.all([
    AuditLog.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    AuditLog.countDocuments(query),
    AuditLog.aggregate([
      { $group: { _id: '$categoria', cantidad: { $sum: 1 } } },
    ]),
  ]);

  const resumenCategorias: Record<string, number> = {
    calificacion: 0,
    asistencia: 0,
    sancion: 0,
    usuario_vinculo: 0,
  };
  let totalGlobal = 0;
  for (const c of conteoPorCategoria) {
    if (c._id && c._id in resumenCategorias) {
      resumenCategorias[c._id] = Number(c.cantidad || 0);
      totalGlobal += Number(c.cantidad || 0);
    }
  }

  return {
    registros,
    total,
    page,
    limit,
    totalPaginas: Math.max(1, Math.ceil(total / limit)),
    resumen: {
      totalGlobal,
      ...resumenCategorias,
    },
  };
}
