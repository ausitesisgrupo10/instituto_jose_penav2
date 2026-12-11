/**
 * @archivo src/types.ts
 * @descripción Definición de interfaces y tipos TypeScript compartidos para el Sistema de Gestión Académica del Instituto José Peña.
 */

/**
 * Roles permitidos en la plataforma del Instituto José Peña.
 * - 'Admin': Soporte Técnico / Administración del Sistema (ABM de estructura y usuarios).
 * - 'Director': Autoridad Directiva Institucional (Indicadores globales, reportes, auditoría).
 */
export type UserRole = 'Admin' | 'Director' | 'Docente' | 'No Docente' | 'Alumno' | 'Padre';

/**
 * Estado del usuario en el sistema.
 */
export type UserStatus = 'Activo' | 'Inactivo';

/**
 * Interfaz que representa un Usuario en el sistema.
 */
export interface IUser {
  _id: string;
  dni: string;
  nombre: string;
  apellido: string;
  rol: UserRole;
  permisos: string[];
  perfil_metadata?: {
    email?: string;
    telefono?: string;
    legajo?: string;
    observaciones?: string;
    curso?: string;
    seccion?: string;
    turno?: string;
    curso_id?: string;
    seccion_id?: string;
    estado_convivencia?: 'Regular' | 'Condicional';
    requiere_gabinete_psicopedagogico?: boolean;
    requiere_firma_tutor_sancion?: boolean;
    [key: string]: any;
  };
  curso_id?: any;
  seccion_id?: any;
  turno?: string;
  estado: UserStatus;
  createdAt?: string;
  updatedAt?: string;
}

/**
 * Interfaz que representa un Curso académico.
 */
export interface ICurso {
  _id: string;
  nombre_curso: string;
  nivel: 'Primario' | 'Secundario' | 'Inicial';
  createdAt?: string;
}

/**
 * Interfaz que representa una Sección / División de un Curso.
 */
export interface ISeccion {
  _id: string;
  nombre_seccion: string;
  curso_id: string | ICurso;
  turno: 'Mañana' | 'Tarde' | 'Noche';
  createdAt?: string;
}

export interface IHorarioModulo {
  dia: string;
  hora_inicio: string;
  hora_fin: string;
  duracion_modulo: '40 min' | '2 hs' | '1 módulo';
}

/**
 * Interfaz que representa una Materia asignada a una sección y a un docente.
 */
export interface IMateria {
  _id: string;
  nombre_materia: string;
  seccion_id: string | ISeccion;
  docente_id: string | IUser;
  programa_url?: string;
  horarios?: IHorarioModulo[];
  createdAt?: string;
}

/**
 * Interfaz que representa una relación de Parentesco entre un Padre/Tutor y un Alumno.
 */
export interface IParentesco {
  _id: string;
  padre_id: string | IUser;
  alumno_id: string | IUser;
  tipo_vinculo: 'Padre' | 'Madre' | 'Tutor Legal' | 'Encargado';
  createdAt?: string;
}

/**
 * Tipos de registros académicos admitidos.
 */
export type TipoRegistroAcademico = 'nota' | 'inasistencia' | 'sancion';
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
export type EstadoConvivenciaAlumno = 'Regular' | 'Condicional';
export type EstadoIntervencionGabinete =
  | 'No requerida'
  | 'Pendiente de intervención'
  | 'En seguimiento'
  | 'Intervención completada';
export type EstadoNotificacionSancion =
  | 'Registrada'
  | 'Validada por Dirección'
  | 'Notificada al Tutor'
  | 'Firmada / Acuse de Recibo';

export interface IHistorialCambioNota {
  notaAnterior: string;
  notaNueva: string;
  motivo: string;
  usuarioAutorizo?: string | IUser | null;
  usuarioNombre?: string;
  fecha: string;
}

export interface IPeriodoTrimestre {
  _id?: string;
  trimestre: 1 | 2 | 3;
  anioLectivo: number;
  estado: EstadoTrimestre;
  actualizadoPor?: string | IUser | null;
  actualizadoPorNombre?: string;
  fechaCambio?: string;
}

export type TipologiaAsistenciaDoc =
  | 'Asistencia completa'
  | 'Tardanza (0,25)'
  | 'Tardanza (0,50)'
  | 'Inasistencia justificada'
  | 'Inasistencia injustificada';

/**
 * Interfaz que representa un Registro Académico (calificación, inasistencia o sanción).
 */
export interface IRegistroAcademico {
  _id: string;
  alumno_id: string | IUser;
  materia_id: string | IMateria;
  tipo: TipoRegistroAcademico;
  trimestre?: number;
  tipoEvaluacion?: string;
  valor: string;
  fecha: string;
  observacion?: string;
  adjunto_nombre?: string;
  adjunto_tipo?: string;
  adjunto_data?: string;
  estado?: 'Activo' | 'Inactivo';
  fecha_baja?: string | null;
  estadoTrimestre?: EstadoTrimestre;
  semaforo?: SemaforoNota;
  condicion?: CondicionNota;
  historialCambios?: IHistorialCambioNota[];
  gravedad?: GravedadSancion;
  pesoSancion?: number;
  articuloAEC?: string;
  descargoAlumno?: string;
  estadoNotificacion?: EstadoNotificacionSancion;
  fechaNotificacionTutor?: string | null;
  requiereGabinetePsicopedagogico?: boolean;
  intervencionGabineteEstado?: EstadoIntervencionGabinete;
  intervencionGabineteObservacion?: string;
  fechaIntervencionGabinete?: string | null;
  requiereFirmaTutor?: boolean;
  estadoConvivenciaAplicado?: EstadoConvivenciaAlumno;
  tipologiaAsistencia?: TipologiaAsistenciaDoc | string;
  peso_falta?: number;
  horarioRegistro?: string;
  creadoPor?: string | IUser | null;
  actualizadoPor?: string | IUser | null;
  validadoPor?: string | IUser | null;
  fechaValidacion?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

/**
 * Interfaz para la Asistencia General (Alumno o Docente) cargada por No Docente.
 */
export interface IAsistencia {
  _id: string;
  persona_id: string | IUser;
  tipo_persona: 'Alumno' | 'Docente' | 'No Docente';
  fecha: string;
  estado: 'Presente' | 'Ausente' | 'Tardanza';
  tipologia?: TipologiaAsistenciaDoc;
  peso_falta?: number;
  horario_llegada?: string;
  comentario?: string;
  materia_id?: string | IMateria;
  seccion_id?: string | ISeccion;
  adjunto_nombre?: string;
  adjunto_tipo?: string;
  adjunto_data?: string;
  inasistenciasRN02?: {
    acumulado: number;
    acumuladoTexto: string;
    limite: number;
    porcentajeLimite: number;
    porcentajeTexto: string;
    semaforo: 'verde' | 'amarillo' | 'rojo';
    estado: 'regular' | 'preventivo' | 'critico';
    label: 'Regular' | 'Preventivo' | 'Alerta Crítica';
    descripcion: string;
    accionRequerida: string;
    requiereNotificacionPreventiva: boolean;
    requiereCitacionCritica: boolean;
  };
  createdAt?: string;
}

/**
 * Interfaz para la Asistencia Docente / No Docente y solicitudes de inasistencia.
 */
export interface IAsistenciaDocente {
  _id: string;
  docente_id: string | IUser;
  fecha: string;
  estado: 'Presente' | 'Ausente' | 'Licencia' | 'Tardanza' | 'Pendiente' | 'Aprobada' | 'Desaprobada';
  motivo?: string;
  observacion?: string;
  motivo_rechazo?: string;
  createdAt?: string;
}

/**
 * Respuesta devuelta tras un inicio de sesión exitoso.
 */
export interface IAuthResponse {
  token: string;
  usuario: IUser;
}

/**
 * Resumen de indicadores para el Dashboard (KPIs).
 */
export interface IDashboardStats {
  totalUsuarios: number;
  totalAlumnos: number;
  totalDocentes: number;
  totalPadres: number;
  totalNoDocentes: number;
  totalMaterias: number;
  totalCursos: number;
  totalSecciones: number;
}

/**
 * Tipos de eventos reconocidos en el calendario académico.
 */
export type TipoEventoAcademico =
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

export type NivelAcademicoEvento = 'Todos' | 'Secundario' | 'Primario' | 'Inicial';

/**
 * Interfaz que representa un Evento del Calendario Académico.
 */
export interface IEventoAcademico {
  _id: string;
  titulo: string;
  descripcion: string;
  tipo: TipoEventoAcademico;
  fecha: string; // YYYY-MM-DD (compatibilidad / fechaDesde)
  fechaFin?: string | null; // YYYY-MM-DD (compatibilidad / fechaHasta)
  fechaDesde?: string; // YYYY-MM-DD
  fechaHasta?: string; // YYYY-MM-DD
  hora: string;
  horaDesde?: string; // HH:mm
  horaHasta?: string; // HH:mm
  expiraEn?: string | null;
  lugar: string;
  nivel: NivelAcademicoEvento;
  curso_nombre?: string;
  seccion_nombre?: string;
  materia_nombre?: string;
  turno?: 'Todos' | 'Mañana' | 'Tarde' | 'Noche' | string;
  responsable?: string;
  importancia?: 'Alta' | 'Media' | 'Informativa';
  activo?: boolean;
  createdAt?: string;
}

export type CategoriaAuditoria =
  | 'calificacion'
  | 'asistencia'
  | 'sancion'
  | 'usuario_vinculo';

export interface IAuditLog {
  _id: string;
  ticket: string;
  categoria: CategoriaAuditoria;
  accion: string;
  entidad: string;
  entidad_id?: string;
  actor_id?: string;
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
  createdAt: string;
}

export type TipoObjetivoBaja =
  | 'Alumno'
  | 'Padre'
  | 'Docente'
  | 'No Docente'
  | 'RegistroAcademico';

export interface ISolicitudBajaLogica {
  _id: string;
  solicitante_id: string | IUser;
  solicitante_apellido: string;
  solicitante_nombre: string;
  solicitante_dni: string;
  solicitante_rol: string;
  objetivo_tipo: TipoObjetivoBaja;
  objetivo_id: string;
  objetivo_apellido: string;
  objetivo_nombre: string;
  objetivo_dni: string;
  objetivo_detalle?: string;
  motivo: string;
  estado: 'Pendiente' | 'Aprobada' | 'Rechazada';
  revisado_por?: string | IUser | null;
  revisado_por_nombre?: string;
  motivo_rechazo?: string;
  fecha_revision?: string | null;
  ticket_solicitud?: string;
  ticket_resolucion?: string;
  createdAt: string;
  updatedAt?: string;
}

export type TipoNotificacionAcademica =
  | 'promedio_bajo'
  | 'inasistencia_alerta'
  | 'sancion_alerta';

export interface INotificacionAcademica {
  _id: string;
  tipo?: TipoNotificacionAcademica;
  destinatario_id: string;
  destinatario_rol: 'Alumno' | 'Padre';
  alumno_id: string;
  alumno_apellido: string;
  alumno_nombre: string;
  alumno_dni: string;
  materia_id?: string;
  asignatura?: string;
  promedio?: number;
  porcentaje?: number;
  porcentajeTexto?: string;
  inasistencias_acumulado?: number;
  inasistencias_limite?: number;
  inasistencias_porcentaje?: number;
  inasistencias_estado?: 'Preventivo' | 'Alerta Crítica';
  sancion_id?: string;
  sancion_nivel?: 1 | 2 | 3;
  sancion_gravedad?: string;
  sancion_peso?: number;
  sancion_articulo_aec?: string;
  sancion_descargo?: string;
  sancion_estado_convivencia?: 'Regular' | 'Condicional';
  sancion_requiere_gabinete?: boolean;
  sancion_gabinete_estado?: string;
  sancion_requiere_firma_tutor?: boolean;
  sancion_estado_notificacion?: string;
  sancion_observacion?: string;
  sancion_fecha?: string;
  mensaje: string;
  leida: boolean;
  fecha_lectura?: string | null;
  createdAt: string;
}

