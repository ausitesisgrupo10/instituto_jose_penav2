/**
 * @archivo src/models/RegistroAcademico.ts
 * @descripción Esquema y Modelo de Mongoose para la colección 'registros_academicos' del Instituto José Peña.
 * @reglaDeNegocio Soporta auditoría e inmutabilidad de notas por trimestre, cálculo automático de semáforo/condición y flujo legal de convivencia (AEC).
 */

import mongoose, { Schema, Document } from 'mongoose';

import {
  EstadoConvivenciaAlumno,
  EstadoIntervencionGabinete,
  resolverGravedadSancionRN03,
} from '../utils/sancionesRn03.js';

export type EstadoTrimestre = 'abierto' | 'cerrado';
export type SemaforoNota = 'gris' | 'verde' | 'amarillo' | 'rojo';
export type CondicionNota =
  | 'Sin evaluar'
  | 'Aprobado'
  | 'En proceso / Recuperación'
  | 'Desaprobado'
  | 'Regular'
  | 'Coloquio Diciembre'
  | 'Examen Febrero';
export type GravedadSancion =
  | 'Observación / Llamado de atención'
  | 'Apercibimiento formal'
  | 'Sanción grave / Suspensión'
  | 'Llamado de atención'
  | 'Apercibimiento'
  | 'Suspensión';
export type EstadoNotificacionSancion =
  | 'Registrada'
  | 'Validada por Dirección'
  | 'Notificada al Tutor'
  | 'Firmada / Acuse de Recibo';

export interface IHistorialCambioNota {
  notaAnterior: string;
  notaNueva: string;
  motivo: string;
  usuarioAutorizo?: mongoose.Types.ObjectId | null;
  usuarioNombre?: string;
  fecha: Date;
}

/**
 * Calcula automáticamente el semáforo y la condición académica según una calificación numérica:
 * - Gris (Sin evaluar): null / NaN
 * - Verde (Aprobado / Regular): >= 7,00
 * - Amarillo (En proceso / Recuperación): 4,00 <= N < 7,00
 * - Rojo (Desaprobado / Examen Febrero): < 4,00
 */
export function calcularSemaforoYCondicion(valorRaw: string | number | null | undefined): {
  semaforo: SemaforoNota;
  condicion: CondicionNota;
} {
  if (valorRaw === null || valorRaw === undefined || String(valorRaw).trim() === '') {
    return { semaforo: 'gris', condicion: 'Sin evaluar' };
  }
  const num = typeof valorRaw === 'number' ? valorRaw : parseFloat(String(valorRaw).replace(',', '.'));
  if (isNaN(num)) {
    return { semaforo: 'gris', condicion: 'Sin evaluar' };
  }
  if (num >= 7.0) {
    return { semaforo: 'verde', condicion: 'Aprobado' };
  }
  if (num >= 4.0) {
    return { semaforo: 'amarillo', condicion: 'En proceso / Recuperación' };
  }
  return { semaforo: 'rojo', condicion: 'Desaprobado' };
}

/**
 * Interfaz de documento Mongoose para Registro Académico.
 */
export interface IRegistroAcademicoDocument extends Document {
  alumno_id: mongoose.Types.ObjectId;
  materia_id: mongoose.Types.ObjectId;
  tipo: 'nota' | 'inasistencia' | 'sancion';
  valor: string;
  trimestre?: number;
  tipoEvaluacion?: string;
  fecha: Date;
  observacion?: string;
  adjunto_nombre?: string;
  adjunto_tipo?: string;
  adjunto_data?: string;
  estado?: 'Activo' | 'Inactivo';
  activo?: boolean;
  fecha_baja?: Date | null;
  // Auditoría e inmutabilidad de notas
  estadoTrimestre?: EstadoTrimestre;
  semaforo?: SemaforoNota;
  condicion?: CondicionNota;
  historialCambios?: IHistorialCambioNota[];
  // Flujo legal de convivencia (sanciones RN-03)
  gravedad?: GravedadSancion;
  pesoSancion?: number;
  articuloAEC?: string;
  descargoAlumno?: string;
  estadoNotificacion?: EstadoNotificacionSancion;
  fechaNotificacionTutor?: Date | null;
  requiereGabinetePsicopedagogico?: boolean;
  intervencionGabineteEstado?: EstadoIntervencionGabinete;
  intervencionGabineteObservacion?: string;
  fechaIntervencionGabinete?: Date | null;
  requiereFirmaTutor?: boolean;
  estadoConvivenciaAplicado?: EstadoConvivenciaAlumno;
  // Flujo RN-02 para inasistencias ponderadas
  tipologiaAsistencia?: string;
  peso_falta?: number;
  horarioRegistro?: string;
  // Trazabilidad general
  creadoPor?: mongoose.Types.ObjectId | null;
  actualizadoPor?: mongoose.Types.ObjectId | null;
  validadoPor?: mongoose.Types.ObjectId | null;
  fechaValidacion?: Date | null;
}

const HistorialCambioSchema = new Schema<IHistorialCambioNota>(
  {
    notaAnterior: { type: String, required: true },
    notaNueva: { type: String, required: true },
    motivo: { type: String, required: true, trim: true },
    usuarioAutorizo: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    usuarioNombre: { type: String, default: '' },
    fecha: { type: Date, default: Date.now },
  },
  { _id: false }
);

/**
 * @esquema RegistroAcademicoSchema
 * @descripción Almacena las evaluaciones, inasistencias y amonestaciones de los estudiantes con trazabilidad completa.
 */
const RegistroAcademicoSchema = new Schema<IRegistroAcademicoDocument>(
  {
    alumno_id: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'El alumno es obligatorio.'],
    },
    materia_id: {
      type: Schema.Types.ObjectId,
      ref: 'Materia',
      required: [true, 'La materia es obligatoria.'],
    },
    tipo: {
      type: String,
      required: [true, 'El tipo de registro es obligatorio.'],
      enum: ['nota', 'inasistencia', 'sancion'],
    },
    valor: {
      type: String,
      required: [true, 'El valor o concepto del registro es obligatorio.'],
      trim: true,
    },
    trimestre: {
      type: Number,
      enum: [1, 2, 3],
    },
    tipoEvaluacion: {
      type: String,
      default: 'Evaluación',
      trim: true,
    },
    fecha: {
      type: Date,
      default: Date.now,
    },
    observacion: {
      type: String,
      default: '',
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
    estado: {
      type: String,
      enum: ['Activo', 'Inactivo'],
      default: 'Activo',
      index: true,
    },
    activo: {
      type: Boolean,
      default: true,
      index: true,
    },
    fecha_baja: {
      type: Date,
      default: null,
    },
    estadoTrimestre: {
      type: String,
      enum: ['abierto', 'cerrado'],
      default: 'abierto',
    },
    semaforo: {
      type: String,
      enum: ['gris', 'verde', 'amarillo', 'rojo'],
    },
    condicion: {
      type: String,
      enum: [
        'Sin evaluar',
        'Aprobado',
        'En proceso / Recuperación',
        'Desaprobado',
        'Regular',
        'Coloquio Diciembre',
        'Examen Febrero',
      ],
    },
    historialCambios: {
      type: [HistorialCambioSchema],
      default: [],
    },
    gravedad: {
      type: String,
      enum: [
        'Observación / Llamado de atención',
        'Apercibimiento formal',
        'Sanción grave / Suspensión',
        'Llamado de atención',
        'Apercibimiento',
        'Suspensión',
      ],
    },
    pesoSancion: {
      type: Number,
      default: undefined,
      min: 0,
    },
    articuloAEC: {
      type: String,
      default: '',
      trim: true,
    },
    descargoAlumno: {
      type: String,
      default: '',
      trim: true,
    },
    estadoNotificacion: {
      type: String,
      enum: ['Registrada', 'Validada por Dirección', 'Notificada al Tutor', 'Firmada / Acuse de Recibo'],
      default: 'Registrada',
    },
    fechaNotificacionTutor: {
      type: Date,
      default: null,
    },
    requiereGabinetePsicopedagogico: {
      type: Boolean,
      default: false,
    },
    intervencionGabineteEstado: {
      type: String,
      enum: ['No requerida', 'Pendiente de intervención', 'En seguimiento', 'Intervención completada'],
      default: 'No requerida',
    },
    intervencionGabineteObservacion: {
      type: String,
      default: '',
      trim: true,
    },
    fechaIntervencionGabinete: {
      type: Date,
      default: null,
    },
    requiereFirmaTutor: {
      type: Boolean,
      default: false,
    },
    estadoConvivenciaAplicado: {
      type: String,
      enum: ['Regular', 'Condicional'],
      default: 'Regular',
    },
    tipologiaAsistencia: {
      type: String,
      default: '',
      trim: true,
    },
    peso_falta: {
      type: Number,
      default: undefined,
      min: 0,
      max: 2,
    },
    horarioRegistro: {
      type: String,
      default: '',
      trim: true,
    },
    creadoPor: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    actualizadoPor: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    validadoPor: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    fechaValidacion: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    collection: 'registros_academicos',
  }
);

RegistroAcademicoSchema.index({ alumno_id: 1, tipo: 1, estado: 1 });
RegistroAcademicoSchema.index({ materia_id: 1, tipo: 1, estado: 1 });
RegistroAcademicoSchema.index({ fecha: -1 });
RegistroAcademicoSchema.index({ estado: 1, estadoConvivenciaAplicado: 1 });

RegistroAcademicoSchema.pre('save', function () {
  if (this.isModified('activo') && !this.isModified('estado')) {
    this.estado = this.activo ? 'Activo' : 'Inactivo';
  } else {
    this.activo = this.estado !== 'Inactivo';
  }
  if (this.estado === 'Inactivo') {
    if (!this.fecha_baja) {
      this.fecha_baja = new Date();
    }
  } else {
    this.fecha_baja = null;
  }

  if (this.tipo === 'nota') {
    const calc = calcularSemaforoYCondicion(this.valor);
    this.semaforo = calc.semaforo;
    this.condicion = calc.condicion;
    if (!this.estadoTrimestre) {
      this.estadoTrimestre = 'abierto';
    }
    if (!this.tipoEvaluacion) {
      this.tipoEvaluacion = 'Evaluación';
    }
  } else if (this.tipo === 'sancion') {
    const cfg = resolverGravedadSancionRN03(this.gravedad, this.valor);
    this.gravedad = cfg.gravedad;
    if (this.pesoSancion === undefined || this.pesoSancion === null || !cfg.computaNumericamente) {
      this.pesoSancion = cfg.pesoNumerico;
    }
    this.requiereGabinetePsicopedagogico = cfg.requiereGabinetePsicopedagogico;
    this.requiereFirmaTutor = cfg.requiereFirmaTutor;
    this.estadoConvivenciaAplicado = cfg.cambiaEstadoACondicional ? 'Condicional' : 'Regular';
    if (cfg.requiereGabinetePsicopedagogico) {
      if (!this.intervencionGabineteEstado || this.intervencionGabineteEstado === 'No requerida') {
        this.intervencionGabineteEstado = 'Pendiente de intervención';
      }
    } else {
      this.intervencionGabineteEstado = 'No requerida';
    }
    if (!this.estadoNotificacion) {
      this.estadoNotificacion = 'Registrada';
    }
  }
});

export const RegistroAcademico: mongoose.Model<IRegistroAcademicoDocument> =
  mongoose.models.RegistroAcademico ||
  mongoose.model<IRegistroAcademicoDocument>('RegistroAcademico', RegistroAcademicoSchema);
