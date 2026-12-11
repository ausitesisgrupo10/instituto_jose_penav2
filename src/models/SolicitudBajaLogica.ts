/**
 * @archivo src/models/SolicitudBajaLogica.ts
 * @descripción Esquema y Modelo de Mongoose para las solicitudes de Baja Lógica generadas por No Docente
 * que requieren confirmación obligatoria del rol Director.
 */

import mongoose, { Schema, Document } from 'mongoose';

export type TipoObjetivoBaja =
  | 'Alumno'
  | 'Padre'
  | 'Docente'
  | 'No Docente'
  | 'RegistroAcademico';

export interface ISolicitudBajaLogicaDocument extends Document {
  solicitante_id: mongoose.Types.ObjectId;
  solicitante_apellido: string;
  solicitante_nombre: string;
  solicitante_dni: string;
  solicitante_rol: string;
  objetivo_tipo: TipoObjetivoBaja;
  objetivo_id: mongoose.Types.ObjectId;
  objetivo_apellido: string;
  objetivo_nombre: string;
  objetivo_dni: string;
  objetivo_detalle: string;
  motivo: string;
  estado: 'Pendiente' | 'Aprobada' | 'Rechazada';
  revisado_por?: mongoose.Types.ObjectId | null;
  revisado_por_nombre?: string;
  motivo_rechazo?: string;
  fecha_revision?: Date | null;
  ticket_solicitud?: string;
  ticket_resolucion?: string;
}

const SolicitudBajaLogicaSchema = new Schema<ISolicitudBajaLogicaDocument>(
  {
    solicitante_id: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    solicitante_apellido: { type: String, required: true, trim: true },
    solicitante_nombre: { type: String, required: true, trim: true },
    solicitante_dni: { type: String, required: true, trim: true },
    solicitante_rol: { type: String, required: true, default: 'No Docente', trim: true },
    objetivo_tipo: {
      type: String,
      enum: ['Alumno', 'Padre', 'Docente', 'No Docente', 'RegistroAcademico'],
      required: true,
      index: true,
    },
    objetivo_id: {
      type: Schema.Types.ObjectId,
      required: true,
      index: true,
    },
    objetivo_apellido: { type: String, default: '', trim: true },
    objetivo_nombre: { type: String, default: '', trim: true },
    objetivo_dni: { type: String, default: '-', trim: true },
    objetivo_detalle: { type: String, default: '', trim: true },
    motivo: { type: String, required: true, trim: true },
    estado: {
      type: String,
      enum: ['Pendiente', 'Aprobada', 'Rechazada'],
      default: 'Pendiente',
      index: true,
    },
    revisado_por: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    revisado_por_nombre: { type: String, default: '', trim: true },
    motivo_rechazo: { type: String, default: '', trim: true },
    fecha_revision: { type: Date, default: null },
    ticket_solicitud: { type: String, default: '', trim: true },
    ticket_resolucion: { type: String, default: '', trim: true },
  },
  {
    timestamps: true,
    collection: 'solicitudes_baja_logica',
  }
);

SolicitudBajaLogicaSchema.index({ estado: 1, createdAt: -1 });

export const SolicitudBajaLogica: mongoose.Model<ISolicitudBajaLogicaDocument> =
  mongoose.models.SolicitudBajaLogica ||
  mongoose.model<ISolicitudBajaLogicaDocument>(
    'SolicitudBajaLogica',
    SolicitudBajaLogicaSchema
  );
