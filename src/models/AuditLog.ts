/**
 * @archivo src/models/AuditLog.ts
 * @descripción Esquema y Modelo de Mongoose para el registro de Auditoría y Trazabilidad del sistema.
 * Incluye secuencia atómica para autogenerar números de ticket correlativos (ej. TKT-2026-000001).
 */

import mongoose, { Schema, Document } from 'mongoose';

export type CategoriaAuditoria =
  | 'calificacion'
  | 'asistencia'
  | 'sancion'
  | 'usuario_vinculo';

export type EntidadAuditoria =
  | 'RegistroAcademico'
  | 'Asistencia'
  | 'User'
  | 'Materia'
  | 'Parentesco'
  | 'PeriodoTrimestre'
  | 'SolicitudBajaLogica';

export interface IAuditCounterDocument extends Document<string> {
  _id: string;
  seq: number;
}

const AuditCounterSchema = new Schema<IAuditCounterDocument>(
  {
    _id: { type: String, required: true },
    seq: { type: Number, default: 0 },
  },
  {
    collection: 'audit_counters',
    versionKey: false,
  }
);

export const AuditCounter: mongoose.Model<IAuditCounterDocument> =
  mongoose.models.AuditCounter ||
  mongoose.model<IAuditCounterDocument>('AuditCounter', AuditCounterSchema);

export interface IAuditLogDocument extends Document {
  ticket: string;
  categoria: CategoriaAuditoria;
  accion: string;
  entidad: EntidadAuditoria;
  entidad_id?: string;
  actor_id?: mongoose.Types.ObjectId | null;
  actor_apellido: string;
  actor_nombre: string;
  actor_dni: string;
  actor_rol: string;
  objetivo_apellido?: string;
  objetivo_nombre?: string;
  objetivo_dni?: string;
  objetivo_rol?: string;
  detalle?: string;
  metadata?: Record<string, any>;
  createdAt: Date;
}

const AuditLogSchema = new Schema<IAuditLogDocument>(
  {
    ticket: {
      type: String,
      required: true,
      unique: true,
      index: true,
      trim: true,
    },
    categoria: {
      type: String,
      enum: ['calificacion', 'asistencia', 'sancion', 'usuario_vinculo'],
      required: true,
      index: true,
    },
    accion: {
      type: String,
      required: true,
      trim: true,
    },
    entidad: {
      type: String,
      enum: [
        'RegistroAcademico',
        'Asistencia',
        'User',
        'Materia',
        'Parentesco',
        'PeriodoTrimestre',
        'SolicitudBajaLogica',
      ],
      required: true,
      index: true,
    },
    entidad_id: {
      type: String,
      default: '',
      trim: true,
    },
    actor_id: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    actor_apellido: {
      type: String,
      required: true,
      default: '',
      trim: true,
    },
    actor_nombre: {
      type: String,
      required: true,
      default: '',
      trim: true,
    },
    actor_dni: {
      type: String,
      required: true,
      default: '-',
      trim: true,
      index: true,
    },
    actor_rol: {
      type: String,
      required: true,
      default: '',
      trim: true,
      index: true,
    },
    objetivo_apellido: {
      type: String,
      default: '',
      trim: true,
    },
    objetivo_nombre: {
      type: String,
      default: '',
      trim: true,
    },
    objetivo_dni: {
      type: String,
      default: '',
      trim: true,
      index: true,
    },
    objetivo_rol: {
      type: String,
      default: '',
      trim: true,
    },
    detalle: {
      type: String,
      default: '',
      trim: true,
    },
    metadata: {
      type: Schema.Types.Mixed,
      default: {},
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    collection: 'audit_logs',
  }
);

AuditLogSchema.index({ createdAt: -1 });
AuditLogSchema.index({ categoria: 1, createdAt: -1 });

export const AuditLog: mongoose.Model<IAuditLogDocument> =
  mongoose.models.AuditLog ||
  mongoose.model<IAuditLogDocument>('AuditLog', AuditLogSchema);
