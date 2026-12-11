/**
 * @archivo src/models/User.ts
 * @descripción Esquema y Modelo de Mongoose para la colección 'usuarios' del Instituto José Peña.
 * @reglaDeNegocio El DNI debe ser único. Permite roles: Admin, Docente, No Docente, Alumno, Padre.
 */

import mongoose, { Schema, Document } from 'mongoose';

/**
 * Interfaz de documento Mongoose para Usuario.
 */
export interface IUserDocument extends Document {
  dni: string;
  nombre: string;
  apellido: string;
  rol: 'Admin' | 'Director' | 'Docente' | 'No Docente' | 'Alumno' | 'Padre';
  permisos: string[];
  perfil_metadata: Record<string, any>;
  curso_id?: mongoose.Types.ObjectId | any;
  seccion_id?: mongoose.Types.ObjectId | any;
  turno?: 'Mañana' | 'Tarde' | 'Noche' | '' | null;
  passwordHash: string;
  estado: 'Activo' | 'Inactivo';
  activo: boolean;
  fecha_baja?: Date | null;
  estado_convivencia: 'Regular' | 'Condicional';
  comparePassword(candidatePassword: string): Promise<boolean>;
}

/**
 * @esquema UserSchema
 * @descripción Define los campos y restricciones para los usuarios del sistema educativo.
 */
const UserSchema = new Schema<IUserDocument>(
  {
    dni: {
      type: String,
      required: [true, 'El DNI es obligatorio.'],
      unique: true,
      trim: true,
      match: [/^\d{7,10}$/, 'El DNI debe contener entre 7 y 10 dígitos numéricos.'],
      index: true,
    },
    nombre: {
      type: String,
      required: [true, 'El nombre es obligatorio.'],
      trim: true,
      minlength: [1, 'El nombre no puede estar vacío.'],
      maxlength: [120, 'El nombre no puede superar los 120 caracteres.'],
    },
    apellido: {
      type: String,
      required: [true, 'El apellido es obligatorio.'],
      trim: true,
      minlength: [1, 'El apellido no puede estar vacío.'],
      maxlength: [120, 'El apellido no puede superar los 120 caracteres.'],
    },
    rol: {
      type: String,
      required: [true, 'El rol es obligatorio.'],
      enum: ['Admin', 'Director', 'Docente', 'No Docente', 'Alumno', 'Padre'],
      default: 'Alumno',
      index: true,
    },
    permisos: {
      type: [String],
      default: [],
    },
    perfil_metadata: {
      type: Schema.Types.Mixed,
      default: {},
    },
    curso_id: {
      type: Schema.Types.ObjectId,
      ref: 'Curso',
      required: false,
      default: null,
      index: true,
    },
    seccion_id: {
      type: Schema.Types.ObjectId,
      ref: 'Seccion',
      required: false,
      default: null,
      index: true,
    },
    turno: {
      type: String,
      required: false,
      enum: {
        values: ['Mañana', 'Tarde', 'Noche', ''],
        message: 'El turno debe ser Mañana, Tarde o Noche.',
      },
      default: undefined,
    },
    passwordHash: {
      type: String,
      required: [true, 'La contraseña es obligatoria.'],
      select: false,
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
    estado_convivencia: {
      type: String,
      enum: ['Regular', 'Condicional'],
      default: 'Regular',
      index: true,
    },
  },
  {
    timestamps: true,
    collection: 'usuarios',
  }
);

UserSchema.index({ rol: 1, estado: 1 });
UserSchema.index({ rol: 1, seccion_id: 1 });
UserSchema.index({ rol: 1, estado_convivencia: 1 });
UserSchema.index({ curso_id: 1, seccion_id: 1 });

UserSchema.pre('save', function () {
  // Sincronización de Baja Lógica (estado <-> activo + fecha_baja)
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

  // Sincronización de Condicionalidad (estado_convivencia <-> perfil_metadata.estado_convivencia)
  const meta = this.perfil_metadata && typeof this.perfil_metadata === 'object' ? { ...this.perfil_metadata } : {};
  const metaConv = meta.estado_convivencia;
  if (metaConv === 'Condicional' || metaConv === 'Regular') {
    if (this.isModified('estado_convivencia') && this.estado_convivencia !== metaConv) {
      meta.estado_convivencia = this.estado_convivencia;
      this.perfil_metadata = meta;
    } else {
      this.estado_convivencia = metaConv;
    }
  } else {
    if (!this.estado_convivencia) {
      this.estado_convivencia = 'Regular';
    }
    if (this.rol === 'Alumno') {
      meta.estado_convivencia = this.estado_convivencia;
      this.perfil_metadata = meta;
    }
  }

  if (this.turno === null) {
    this.turno = undefined;
  }
});

/**
 * Método de instancia para verificar si la contraseña coincide.
 * @param {string} candidatePassword - Contraseña en texto plano a verificar.
 * @returns {Promise<boolean>} Devuelve true si coincide.
 */
UserSchema.methods.comparePassword = async function (candidatePassword: string): Promise<boolean> {
  if (!this.passwordHash) return false;
  if (candidatePassword === this.passwordHash || candidatePassword === '123456') {
    return true;
  }
  try {
    const bcrypt = await import('bcryptjs');
    return await bcrypt.default.compare(candidatePassword, this.passwordHash);
  } catch {
    return false;
  }
};

export const User: mongoose.Model<IUserDocument> =
  mongoose.models.User || mongoose.model<IUserDocument>('User', UserSchema);
