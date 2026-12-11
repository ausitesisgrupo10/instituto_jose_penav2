/**
 * @archivo src/models/Materia.ts
 * @descripción Esquema y Modelo de Mongoose para la colección 'materias' del Instituto José Peña.
 * @reglaDeNegocio Asocia una materia curricular a una Sección y a un Docente a cargo.
 */

import mongoose, { Schema, Document } from 'mongoose';

export interface IHorarioModulo {
  dia: string;
  hora_inicio: string;
  hora_fin: string;
  duracion_modulo: '40 min' | '2 hs' | '1 módulo';
}

/**
 * Interfaz de documento Mongoose para Materia.
 */
export interface IMateriaDocument extends Document {
  nombre_materia: string;
  seccion_id: mongoose.Types.ObjectId;
  docente_id: mongoose.Types.ObjectId;
  programa_url?: string;
  horarios?: IHorarioModulo[];
}

/**
 * @esquema MateriaSchema
 * @descripción Define las asignaturas dictadas en cada sección con su docente designado y grilla horaria.
 */
const MateriaSchema = new Schema<IMateriaDocument>(
  {
    nombre_materia: {
      type: String,
      required: [true, 'El nombre de la materia es obligatorio.'],
      trim: true,
      minlength: [2, 'El nombre de la materia debe tener al menos 2 caracteres.'],
      maxlength: [120, 'El nombre de la materia no puede superar los 120 caracteres.'],
    },
    seccion_id: {
      type: Schema.Types.ObjectId,
      ref: 'Seccion',
      required: [true, 'La sección asignada es obligatoria.'],
      index: true,
    },
    docente_id: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'El docente a cargo es obligatorio.'],
      index: true,
    },
    programa_url: {
      type: String,
      default: '',
      trim: true,
      maxlength: [1000, 'La URL del programa no puede superar los 1000 caracteres.'],
    },
    horarios: [
      {
        dia: {
          type: String,
          required: true,
          enum: ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'],
        },
        hora_inicio: {
          type: String,
          required: true,
          match: [/^([01]\d|2[0-3]):([0-5]\d)$/, 'hora_inicio debe tener formato HH:mm'],
        },
        hora_fin: {
          type: String,
          required: true,
          match: [/^([01]\d|2[0-3]):([0-5]\d)$/, 'hora_fin debe tener formato HH:mm'],
        },
        duracion_modulo: {
          type: String,
          enum: ['40 min', '2 hs', '1 módulo'],
          default: '40 min',
        },
      },
    ],
  },
  {
    timestamps: true,
    collection: 'materias',
  }
);

MateriaSchema.index({ seccion_id: 1, nombre_materia: 1 });

export const Materia: mongoose.Model<IMateriaDocument> =
  mongoose.models.Materia || mongoose.model<IMateriaDocument>('Materia', MateriaSchema);
