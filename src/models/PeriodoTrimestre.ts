/**
 * @archivo src/models/PeriodoTrimestre.ts
 * @descripción Esquema y Modelo de Mongoose para el control de apertura/cierre de trimestres académicos.
 * @reglaDeNegocio Si un trimestre está 'cerrado', los docentes no pueden modificar calificaciones y solo Dirección puede rectificarlas con auditoría.
 */

import mongoose, { Schema, Document } from 'mongoose';

export type EstadoPeriodoTrimestre = 'abierto' | 'cerrado';

export interface IPeriodoTrimestreDocument extends Document {
  trimestre: 1 | 2 | 3;
  anioLectivo: number;
  estado: EstadoPeriodoTrimestre;
  actualizadoPor?: mongoose.Types.ObjectId | null;
  actualizadoPorNombre?: string;
  fechaCambio: Date;
}

const PeriodoTrimestreSchema = new Schema<IPeriodoTrimestreDocument>(
  {
    trimestre: {
      type: Number,
      enum: [1, 2, 3],
      required: true,
      unique: true,
    },
    anioLectivo: {
      type: Number,
      default: 2026,
    },
    estado: {
      type: String,
      enum: ['abierto', 'cerrado'],
      default: 'abierto',
    },
    actualizadoPor: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    actualizadoPorNombre: {
      type: String,
      default: '',
    },
    fechaCambio: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
    collection: 'periodos_trimestre',
  }
);

export const PeriodoTrimestre: mongoose.Model<IPeriodoTrimestreDocument> =
  mongoose.models.PeriodoTrimestre ||
  mongoose.model<IPeriodoTrimestreDocument>('PeriodoTrimestre', PeriodoTrimestreSchema);
