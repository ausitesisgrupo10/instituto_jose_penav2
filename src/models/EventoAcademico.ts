/**
 * @archivo src/models/EventoAcademico.ts
 * @descripción Esquema y Modelo de Mongoose para Eventos y Fechas del Calendario Académico Institucional.
 * @funcionalidad Soporta exámenes, reuniones de padres, feriados, actos escolares, cierres de notas y jornadas docentes.
 */

import mongoose, { Schema, Document } from 'mongoose';

export type TipoEvento =
  | 'Examen'
  | 'Coloquio'
  | 'Recuperatorio'
  | 'Acto'
  | 'Dia_Especial'
  | 'Pre_Matricula'
  | 'Matricula'
  | 'Reunion_Padres'
  | 'Feriado'
  | 'Cierre_Notas'
  | 'Jornada_Docente'
  | 'Inscripcion'
  | 'Otro';

export type NivelAcademico = 'Todos' | 'Secundario' | 'Primario' | 'Inicial';

export interface IEventoAcademicoDocument extends Document {
  titulo: string;
  descripcion: string;
  tipo: TipoEvento;
  fecha: string; // Formato YYYY-MM-DD para consistencia temporal
  fechaFin?: string | null;
  fechaDesde?: string;
  fechaHasta?: string;
  hora: string;
  horaDesde?: string;
  horaHasta?: string;
  expiraEn?: Date | null;
  lugar: string;
  nivel: NivelAcademico;
  curso_nombre?: string;
  seccion_nombre?: string;
  materia_nombre?: string;
  turno?: string;
  responsable?: string;
  importancia: 'Alta' | 'Media' | 'Informativa';
  creador_id?: mongoose.Types.ObjectId;
  activo: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const EventoAcademicoSchema = new Schema<IEventoAcademicoDocument>(
  {
    titulo: {
      type: String,
      required: [true, 'El título del evento es obligatorio.'],
      trim: true,
    },
    descripcion: {
      type: String,
      default: '',
      trim: true,
    },
    tipo: {
      type: String,
      required: true,
      enum: [
        'Examen',
        'Coloquio',
        'Recuperatorio',
        'Acto',
        'Dia_Especial',
        'Pre_Matricula',
        'Matricula',
        'Reunion_Padres',
        'Feriado',
        'Cierre_Notas',
        'Jornada_Docente',
        'Inscripcion',
        'Otro',
      ],
      default: 'Examen',
      index: true,
    },
    fecha: {
      type: String,
      required: [true, 'La fecha del evento es obligatoria (YYYY-MM-DD).'],
      index: true,
    },
    fechaFin: {
      type: String,
      default: null,
    },
    fechaDesde: {
      type: String,
      default: null,
      index: true,
    },
    fechaHasta: {
      type: String,
      default: null,
      index: true,
    },
    hora: {
      type: String,
      default: 'Horario Escolar',
    },
    horaDesde: {
      type: String,
      default: '',
    },
    horaHasta: {
      type: String,
      default: '',
    },
    expiraEn: {
      type: Date,
      default: null,
      index: true,
    },
    lugar: {
      type: String,
      default: 'Sede Institucional',
    },
    nivel: {
      type: String,
      enum: ['Todos', 'Secundario', 'Primario', 'Inicial'],
      default: 'Todos',
      index: true,
    },
    curso_nombre: {
      type: String,
      default: 'Todos',
    },
    seccion_nombre: {
      type: String,
      default: 'Todas',
    },
    materia_nombre: {
      type: String,
      default: 'Todos',
    },
    turno: {
      type: String,
      enum: ['Todos', 'Mañana', 'Tarde', 'Noche'],
      default: 'Todos',
      index: true,
    },
    responsable: {
      type: String,
      default: 'Dirección Académica',
    },
    importancia: {
      type: String,
      enum: ['Alta', 'Media', 'Informativa'],
      default: 'Media',
    },
    creador_id: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    activo: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  }
);

export const EventoAcademico = mongoose.model<IEventoAcademicoDocument>(
  'EventoAcademico',
  EventoAcademicoSchema,
  'eventos_academicos'
);
