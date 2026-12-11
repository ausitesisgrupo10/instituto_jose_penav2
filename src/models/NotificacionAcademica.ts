/**
 * @archivo src/models/NotificacionAcademica.ts
 * @descripción Esquema y Modelo de Mongoose para notificaciones automáticas enviadas a Estudiantes y Padres/Tutores:
 * - Promedio menor a 4,00 (< 40%) (Alumno + Padre)
 * - Inasistencias acumuladas >= 15 (RN-02) (Alumno + Padre)
 * - Sanciones disciplinarias RN-03 en el formato exacto de carga (Padre/Tutor)
 */

import mongoose, { Schema, Document } from 'mongoose';

export type TipoNotificacionAcademica =
  | 'promedio_bajo'
  | 'inasistencia_alerta'
  | 'sancion_alerta';

export interface INotificacionAcademicaDocument extends Document {
  tipo: TipoNotificacionAcademica;
  destinatario_id: mongoose.Types.ObjectId;
  destinatario_rol: 'Alumno' | 'Padre';
  alumno_id: mongoose.Types.ObjectId;
  alumno_apellido: string;
  alumno_nombre: string;
  alumno_dni: string;
  materia_id?: mongoose.Types.ObjectId | null;
  asignatura?: string;
  promedio?: number;
  porcentaje?: number;
  porcentajeTexto?: string;
  inasistencias_acumulado?: number;
  inasistencias_limite?: number;
  inasistencias_porcentaje?: number;
  inasistencias_estado?: string;
  sancion_id?: mongoose.Types.ObjectId | null;
  sancion_nivel?: number;
  sancion_gravedad?: string;
  sancion_peso?: number;
  sancion_articulo_aec?: string;
  sancion_descargo?: string;
  sancion_estado_convivencia?: string;
  sancion_requiere_gabinete?: boolean;
  sancion_gabinete_estado?: string;
  sancion_requiere_firma_tutor?: boolean;
  sancion_estado_notificacion?: string;
  sancion_observacion?: string;
  sancion_fecha?: string;
  mensaje: string;
  leida: boolean;
  fecha_lectura?: Date | null;
}

const NotificacionAcademicaSchema = new Schema<INotificacionAcademicaDocument>(
  {
    tipo: {
      type: String,
      enum: ['promedio_bajo', 'inasistencia_alerta', 'sancion_alerta'],
      default: 'promedio_bajo',
      index: true,
    },
    destinatario_id: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    destinatario_rol: {
      type: String,
      enum: ['Alumno', 'Padre'],
      required: true,
    },
    alumno_id: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    alumno_apellido: {
      type: String,
      required: true,
      trim: true,
    },
    alumno_nombre: {
      type: String,
      required: true,
      trim: true,
    },
    alumno_dni: {
      type: String,
      required: true,
      trim: true,
    },
    materia_id: {
      type: Schema.Types.ObjectId,
      ref: 'Materia',
      default: null,
      index: true,
    },
    asignatura: {
      type: String,
      default: '',
      trim: true,
    },
    promedio: {
      type: Number,
      default: null,
    },
    porcentaje: {
      type: Number,
      default: null,
    },
    porcentajeTexto: {
      type: String,
      default: '',
      trim: true,
    },
    inasistencias_acumulado: {
      type: Number,
      default: null,
    },
    inasistencias_limite: {
      type: Number,
      default: null,
    },
    inasistencias_porcentaje: {
      type: Number,
      default: null,
    },
    inasistencias_estado: {
      type: String,
      default: '',
      trim: true,
    },
    sancion_id: {
      type: Schema.Types.ObjectId,
      ref: 'RegistroAcademico',
      default: null,
      index: true,
    },
    sancion_nivel: {
      type: Number,
      default: null,
    },
    sancion_gravedad: {
      type: String,
      default: '',
      trim: true,
    },
    sancion_peso: {
      type: Number,
      default: null,
    },
    sancion_articulo_aec: {
      type: String,
      default: '',
      trim: true,
    },
    sancion_descargo: {
      type: String,
      default: '',
      trim: true,
    },
    sancion_estado_convivencia: {
      type: String,
      default: '',
      trim: true,
    },
    sancion_requiere_gabinete: {
      type: Boolean,
      default: false,
    },
    sancion_gabinete_estado: {
      type: String,
      default: '',
      trim: true,
    },
    sancion_requiere_firma_tutor: {
      type: Boolean,
      default: false,
    },
    sancion_estado_notificacion: {
      type: String,
      default: '',
      trim: true,
    },
    sancion_observacion: {
      type: String,
      default: '',
      trim: true,
    },
    sancion_fecha: {
      type: String,
      default: '',
      trim: true,
    },
    mensaje: {
      type: String,
      required: true,
      trim: true,
    },
    leida: {
      type: Boolean,
      default: false,
      index: true,
    },
    fecha_lectura: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    collection: 'notificaciones_academicas',
  }
);

NotificacionAcademicaSchema.index({ destinatario_id: 1, leida: 1, createdAt: -1 });

export const NotificacionAcademica: mongoose.Model<INotificacionAcademicaDocument> =
  mongoose.models.NotificacionAcademica ||
  mongoose.model<INotificacionAcademicaDocument>(
    'NotificacionAcademica',
    NotificacionAcademicaSchema
  );
