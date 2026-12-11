/**
 * @archivo src/models/Asistencia.ts
 * @descripción Esquema y Modelo de Mongoose para la colección 'asistencias' del Instituto José Peña.
 * @reglaDeNegocio Permite al personal No Docente registrar la asistencia diaria (Presente/Ausente) con comentarios tanto para Alumnos como Docentes.
 */

import mongoose, { Schema, Document } from 'mongoose';

/**
 * Interfaz de documento Mongoose para Asistencia General (Alumno o Docente).
 */
export type TipologiaAsistenciaDoc =
  | 'Asistencia completa'
  | 'Tardanza (0,25)'
  | 'Tardanza (0,50)'
  | 'Inasistencia justificada'
  | 'Inasistencia injustificada';

export interface IAsistenciaDocument extends Document {
  persona_id: mongoose.Types.ObjectId;
  tipo_persona: 'Alumno' | 'Docente' | 'No Docente';
  fecha: Date;
  estado: 'Presente' | 'Ausente' | 'Tardanza';
  tipologia?: TipologiaAsistenciaDoc;
  peso_falta?: number;
  horario_llegada?: string;
  comentario?: string;
  materia_id?: mongoose.Types.ObjectId;
  seccion_id?: mongoose.Types.ObjectId;
  adjunto_nombre?: string;
  adjunto_tipo?: string;
  adjunto_data?: string;
}

/**
 * @esquema AsistenciaSchema
 * @descripción Define la estructura para el seguimiento de presentismo y cómputo RN-02 en la institución.
 */
const AsistenciaSchema = new Schema<IAsistenciaDocument>(
  {
    persona_id: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'La persona asociada es obligatoria.'],
    },
    tipo_persona: {
      type: String,
      required: [true, 'El tipo de persona es obligatorio.'],
      enum: ['Alumno', 'Docente', 'No Docente'],
    },
    fecha: {
      type: Date,
      default: Date.now,
      required: true,
    },
    estado: {
      type: String,
      required: [true, 'El estado de la asistencia es obligatorio.'],
      enum: ['Presente', 'Ausente', 'Tardanza'],
      default: 'Presente',
    },
    tipologia: {
      type: String,
      enum: [
        'Asistencia completa',
        'Tardanza (0,25)',
        'Tardanza (0,50)',
        'Inasistencia justificada',
        'Inasistencia injustificada',
      ],
      default: 'Asistencia completa',
    },
    peso_falta: {
      type: Number,
      default: 0,
      min: 0,
      max: 2,
    },
    horario_llegada: {
      type: String,
      default: '',
      trim: true,
    },
    comentario: {
      type: String,
      default: '',
    },
    materia_id: {
      type: Schema.Types.ObjectId,
      ref: 'Materia',
    },
    seccion_id: {
      type: Schema.Types.ObjectId,
      ref: 'Seccion',
    },
    adjunto_nombre: {
      type: String,
      default: '',
    },
    adjunto_tipo: {
      type: String,
      default: '',
    },
    adjunto_data: {
      type: String,
      default: '',
    },
  },
  {
    timestamps: true,
    collection: 'asistencias',
  }
);

AsistenciaSchema.index({ persona_id: 1, tipo_persona: 1, fecha: -1 });
AsistenciaSchema.index({ fecha: -1, tipo_persona: 1 });
AsistenciaSchema.index({ seccion_id: 1, fecha: -1 });

export const Asistencia: mongoose.Model<IAsistenciaDocument> =
  mongoose.models.Asistencia || mongoose.model<IAsistenciaDocument>('Asistencia', AsistenciaSchema);
