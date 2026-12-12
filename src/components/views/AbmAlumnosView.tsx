/**
 * @archivo src/components/views/AbmAlumnosView.tsx
 * @descripción Módulo ABM de Alumnos (Alta, Modificación y Baja) para el rol No Docente.
 * Incluye los 16 campos de la nómina oficial del Instituto José Peña (Estudiantes_Instituto_Jose_Pena_2026.pdf).
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  UserPlus,
  Search,
  Pencil,
  UserX,
  UserCheck,
  Trash2,
  X,
  CheckCircle2,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Link2,
  Lock,
} from 'lucide-react';
import { IUser } from '../../types.js';
import { SolicitarBajaModal } from '../SolicitarBajaModal.js';
import { ComboBox } from '../ComboBox.js';
import { DIRECTOR_NOTIF_EVENT, SOLICITUD_BAJA_EVENT } from '../DirectorNotificacionesBell.js';
import { evaluarEstadoPromedio } from '../../utils/estadoPromedio.js';
import {
  EvaluacionInasistenciasRN02,
  evaluarEstadoInasistenciasRN02,
  evaluarEstadoSancionesRN02,
  formatearNumeroDecimalAr,
  sanitizarInputDecimalNumerico,
  validarCantidadSancionesNumerica,
} from '../../utils/inasistenciasRn02.js';
import { EstadoConvivenciaAlumno, ResumenConvivenciaRN03 } from '../../utils/sancionesRn03.js';

interface AlumnoAbmItem {
  _id: string;
  nombre: string;
  apellido: string;
  dni: string;
  rol: 'Alumno';
  estado: 'Activo' | 'Inactivo';
  fecha_nacimiento: string;
  curso: string;
  curso_label: string;
  division: string;
  turno: string;
  direccion: string;
  barrio: string;
  localidad: string;
  provincia: string;
  contacto: string;
  promedio_general: number;
  sanciones: number;
  estado_convivencia?: EstadoConvivenciaAlumno;
  convivencia_rn03?: ResumenConvivenciaRN03;
  inasistencias_rn02?: EvaluacionInasistenciasRN02;
  legajo?: string;
  padre_id?: string;
  padre_dni?: string;
  padre_nombre?: string;
  tipo_vinculo?: string;
}

interface PadreDisponibleItem {
  _id: string;
  dni: string;
  apellido: string;
  nombre: string;
  telefono: string;
  email: string;
  estado: 'Activo' | 'Inactivo';
}

interface AlumnoFormState {
  nombre: string;
  apellido: string;
  dni: string;
  rol: 'Alumno';
  estado: 'Activo' | 'Inactivo';
  fecha_nacimiento: string;
  curso: string;
  division: string;
  turno: string;
  direccion: string;
  barrio: string;
  localidad: string;
  provincia: string;
  contacto: string;
  promedio_general: string;
  sanciones: string;
  estado_convivencia: EstadoConvivenciaAlumno;
  padre_dni: string;
  tipo_vinculo: string;
}

const FORM_INICIAL: AlumnoFormState = {
  nombre: '',
  apellido: '',
  dni: '',
  rol: 'Alumno',
  estado: 'Activo',
  fecha_nacimiento: '',
  curso: '1',
  division: 'A',
  turno: 'Mañana',
  direccion: '',
  barrio: '',
  localidad: 'Córdoba',
  provincia: 'Córdoba',
  contacto: '',
  promedio_general: '0',
  sanciones: '0',
  estado_convivencia: 'Regular',
  padre_dni: '',
  tipo_vinculo: 'Padre',
};

const REGISTROS_POR_PAGINA = 12;

interface AbmAlumnosViewProps {
  usuario?: IUser | null;
}

export const AbmAlumnosView: React.FC<AbmAlumnosViewProps> = ({ usuario }) => {
  const esDirector = usuario?.rol === 'Director';
  const esNoDocente = usuario?.rol === 'No Docente';

  const [alumnos, setAlumnos] = useState<AlumnoAbmItem[]>([]);
  const [padres, setPadres] = useState<PadreDisponibleItem[]>([]);
  const [pendientesBajaIds, setPendientesBajaIds] = useState<Set<string>>(new Set());
  const [cargando, setCargando] = useState(true);
  const [mensaje, setMensaje] = useState<{ tipo: 'exito' | 'error'; texto: string } | null>(null);

  // Filtros
  const [busqueda, setBusqueda] = useState('');
  const [filtroCurso, setFiltroCurso] = useState('Todos');
  const [filtroDivision, setFiltroDivision] = useState('Todas');
  const [filtroTurno, setFiltroTurno] = useState('Todos');
  const [filtroEstado, setFiltroEstado] = useState('Todos');
  const [pagina, setPagina] = useState(1);

  // Modal Alta / Modificación
  const [modalAbierto, setModalAbierto] = useState(false);
  const [modoEdicion, setModoEdicion] = useState(false);
  const [alumnoEditandoId, setAlumnoEditandoId] = useState<string | null>(null);
  const [form, setForm] = useState<AlumnoFormState>(FORM_INICIAL);
  const [errorForm, setErrorForm] = useState('');
  const [guardando, setGuardando] = useState(false);

  // Modal Confirmación Baja / Eliminación (Exclusivo Director)
  const [confirmarBaja, setConfirmarBaja] = useState<{
    alumno: AlumnoAbmItem;
    modo: 'logica' | 'reactivar' | 'permanente';
  } | null>(null);
  const [procesandoBaja, setProcesandoBaja] = useState(false);

  // Modal Solicitud de Baja Lógica (No Docente -> Director)
  const [solicitudBajaObjetivo, setSolicitudBajaObjetivo] = useState<AlumnoAbmItem | null>(null);

  const cargarPendientesBaja = useCallback(async () => {
    if (!esDirector && !esNoDocente) return;
    try {
      const token = localStorage.getItem('token');
      const res = await fetch('/api/solicitudes-baja?estado=Pendiente', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        const ids = new Set<string>(
          (data.pendientes || [])
            .filter((s: any) => s.objetivo_tipo === 'Alumno')
            .map((s: any) => String(s.objetivo_id))
        );
        setPendientesBajaIds(ids);
      }
    } catch {
      // Silencioso
    }
  }, [esDirector, esNoDocente]);

  const cargarAlumnos = useCallback(async () => {
    setCargando(true);
    try {
      const token = localStorage.getItem('token');
      const headers = { Authorization: `Bearer ${token}` };
      const [resAlumnos, resPadres] = await Promise.all([
        fetch('/api/no-docente/alumnos', { headers }),
        fetch('/api/no-docente/padres', { headers }),
      ]);
      if (resAlumnos.ok) {
        const data = await resAlumnos.json();
        setAlumnos(data);
      } else {
        setMensaje({ tipo: 'error', texto: 'No se pudo obtener la nómina de alumnos.' });
      }
      if (resPadres.ok) {
        const dataPadres = await resPadres.json();
        setPadres(dataPadres);
      }
      await cargarPendientesBaja();
    } catch (err) {
      console.error('Error al cargar alumnos ABM:', err);
      setMensaje({ tipo: 'error', texto: 'Error de conexión con el servidor.' });
    } finally {
      setCargando(false);
    }
  }, [cargarPendientesBaja]);

  useEffect(() => {
    cargarAlumnos();
  }, [cargarAlumnos]);

  useEffect(() => {
    const handler = () => {
      cargarAlumnos();
    };
    window.addEventListener(SOLICITUD_BAJA_EVENT, handler);
    return () => window.removeEventListener(SOLICITUD_BAJA_EVENT, handler);
  }, [cargarAlumnos]);

  // Filtrado en memoria
  const alumnosFiltrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return alumnos.filter((a) => {
      if (q) {
        const texto = `${a.nombre} ${a.apellido} ${a.dni} ${a.barrio} ${a.direccion} ${a.padre_dni || ''} ${a.padre_nombre || ''}`.toLowerCase();
        if (!texto.includes(q)) return false;
      }
      if (filtroCurso !== 'Todos' && String(a.curso) !== filtroCurso) return false;
      if (filtroDivision !== 'Todas' && String(a.division).toUpperCase() !== filtroDivision) return false;
      if (filtroTurno !== 'Todos' && a.turno !== filtroTurno) return false;
      if (filtroEstado !== 'Todos' && a.estado !== filtroEstado) return false;
      return true;
    });
  }, [alumnos, busqueda, filtroCurso, filtroDivision, filtroTurno, filtroEstado]);

  // Reset página cuando cambian filtros
  useEffect(() => {
    setPagina(1);
  }, [busqueda, filtroCurso, filtroDivision, filtroTurno, filtroEstado]);

  const totalPaginas = Math.max(1, Math.ceil(alumnosFiltrados.length / REGISTROS_POR_PAGINA));
  const inicioIdx = (pagina - 1) * REGISTROS_POR_PAGINA;
  const paginaItems = alumnosFiltrados.slice(inicioIdx, inicioIdx + REGISTROS_POR_PAGINA);

  // KPIs
  const totalActivos = alumnos.filter((a) => a.estado === 'Activo').length;
  const totalInactivos = alumnos.filter((a) => a.estado === 'Inactivo').length;
  const promedioInstitucional = useMemo(() => {
    const conNota = alumnos.filter((a) => a.promedio_general > 0);
    if (conNota.length === 0) return '0.00';
    const suma = conNota.reduce((acc, a) => acc + a.promedio_general, 0);
    return (suma / conNota.length).toFixed(2);
  }, [alumnos]);

  const padreMatchPorDni = useMemo(() => {
    const dniLimpio = form.padre_dni.replace(/\D/g, '').trim();
    if (!dniLimpio) return null;
    return padres.find((p) => p.dni === dniLimpio) || null;
  }, [padres, form.padre_dni]);

  // Abrir Modal Alta
  const handleAbrirAlta = () => {
    setModoEdicion(false);
    setAlumnoEditandoId(null);
    setForm(FORM_INICIAL);
    setErrorForm('');
    setModalAbierto(true);
  };

  // Abrir Modal Modificación
  const handleAbrirModificar = (a: AlumnoAbmItem) => {
    setModoEdicion(true);
    setAlumnoEditandoId(a._id);
    setForm({
      nombre: a.nombre || '',
      apellido: a.apellido || '',
      dni: a.dni || '',
      rol: 'Alumno',
      estado: a.estado || 'Activo',
      fecha_nacimiento: a.fecha_nacimiento || '',
      curso: String(a.curso || '1').replace(/[^\d]/g, '') || '1',
      division: String(a.division || 'A').replace(/divisi[oó]n/i, '').trim().toUpperCase() || 'A',
      turno: a.turno || 'Mañana',
      direccion: a.direccion || '',
      barrio: a.barrio || '',
      localidad: a.localidad || 'Córdoba',
      provincia: a.provincia || 'Córdoba',
      contacto: a.contacto || '',
      promedio_general: String(a.promedio_general ?? 0),
      sanciones: String(a.sanciones ?? 0),
      estado_convivencia:
        a.estado_convivencia || (a.convivencia_rn03?.esCondicional ? 'Condicional' : 'Regular'),
      padre_dni: a.padre_dni || '',
      tipo_vinculo: a.tipo_vinculo || 'Padre',
    });
    setErrorForm('');
    setModalAbierto(true);
  };

  // Guardar Alta / Modificación
  const handleGuardar = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorForm('');

    if (!form.nombre.trim() || !form.apellido.trim() || !form.dni.trim()) {
      setErrorForm('Nombre, Apellido y DNI son campos obligatorios.');
      return;
    }

    const valSanciones = validarCantidadSancionesNumerica(form.sanciones);
    if (!valSanciones.ok) {
      setErrorForm(
        valSanciones.error ||
          'En el campo Cantidad de Sanciones solamente se permite formato numérico o decimal.'
      );
      return;
    }

    setGuardando(true);
    try {
      const token = localStorage.getItem('token');
      const url = modoEdicion && alumnoEditandoId
        ? `/api/no-docente/alumnos/${alumnoEditandoId}`
        : '/api/no-docente/alumnos';
      const method = modoEdicion ? 'PUT' : 'POST';

      const payload: Record<string, any> = {
        ...form,
        padre_dni: form.padre_dni.replace(/\D/g, '').trim(),
        tipo_vinculo: form.tipo_vinculo,
        promedio_general: parseFloat(String(form.promedio_general).replace(',', '.')) || 0,
        sanciones: valSanciones.valor,
        estado_convivencia: form.estado_convivencia,
      };
      if (!esDirector && payload.estado === 'Inactivo') {
        delete payload.estado;
      }

      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setModalAbierto(false);
        setMensaje({
          tipo: 'exito',
          texto: modoEdicion
            ? `Datos de ${form.apellido}, ${form.nombre} actualizados correctamente.`
            : `Alumno ${form.apellido}, ${form.nombre} (DNI ${form.dni}) dado de alta correctamente.`,
        });
        await cargarAlumnos();
      } else {
        setErrorForm(data.error || 'No se pudo guardar el registro del alumno.');
      }
    } catch {
      setErrorForm('Error de conexión con el servidor.');
    } finally {
      setGuardando(false);
    }
  };

  // Ejecutar Baja / Reactivación / Eliminación (Exclusivo Director)
  const handleConfirmarAccionBaja = async () => {
    if (!confirmarBaja || !esDirector) return;
    setProcesandoBaja(true);
    try {
      const token = localStorage.getItem('token');
      const { alumno, modo } = confirmarBaja;

      let res: Response;
      if (modo === 'reactivar') {
        res = await fetch(`/api/no-docente/alumnos/${alumno._id}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ estado: 'Activo' }),
        });
      } else if (modo === 'permanente') {
        res = await fetch(`/api/no-docente/alumnos/${alumno._id}?modo=permanente`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
        });
      } else {
        res = await fetch(`/api/no-docente/alumnos/${alumno._id}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
        });
      }

      if (res.ok) {
        setMensaje({
          tipo: 'exito',
          texto:
            modo === 'reactivar'
              ? `El alumno ${alumno.apellido}, ${alumno.nombre} fue reactivado.`
              : modo === 'permanente'
              ? `El alumno ${alumno.apellido}, ${alumno.nombre} fue eliminado definitivamente.`
              : `El alumno ${alumno.apellido}, ${alumno.nombre} fue dado de baja (estado Inactivo).`,
        });
        setConfirmarBaja(null);
        await cargarAlumnos();
        window.dispatchEvent(new Event(DIRECTOR_NOTIF_EVENT));
      } else {
        const err = await res.json().catch(() => ({}));
        setMensaje({ tipo: 'error', texto: err.error || 'No se pudo procesar la operación.' });
        setConfirmarBaja(null);
      }
    } catch {
      setMensaje({ tipo: 'error', texto: 'Error de conexión con el servidor.' });
      setConfirmarBaja(null);
    } finally {
      setProcesandoBaja(false);
    }
  };

  return (
    <div className="p-6 md:p-8 max-w-[1440px] mx-auto space-y-6 font-sans">
      {/* Encabezado */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#1b2a4a]">ABM de Alumnos</h2>
          <p className="text-xs text-slate-500 mt-1">
            Gestión integral de la nómina oficial de estudiantes — Instituto José Peña.{' '}
            {esDirector
              ? 'Como Director puede confirmar bajas lógicas, reactivar o eliminar.'
              : esNoDocente
              ? 'Puede crear, modificar y solicitar bajas lógicas al Director para su confirmación.'
              : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={handleAbrirAlta}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#1d3557] hover:bg-[#152741] text-white text-xs font-bold shadow-xs transition-colors cursor-pointer shrink-0"
        >
          <UserPlus className="w-4 h-4" />
          <span>Nuevo Alumno</span>
        </button>
      </div>

      {/* Mensaje de estado */}
      {mensaje && (
        <div
          className={`p-4 rounded-xl text-xs font-semibold flex items-center justify-between gap-3 ${
            mensaje.tipo === 'exito'
              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
              : 'bg-rose-50 text-rose-800 border border-rose-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {mensaje.tipo === 'exito' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{mensaje.texto}</span>
          </div>
          <button
            type="button"
            onClick={() => setMensaje(null)}
            className="opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Tarjetas Resumen */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
          <span className="text-[11px] font-bold uppercase text-slate-400">Total Alumnos</span>
          <p className="text-2xl font-extrabold text-[#1b2a4a] mt-1">{alumnos.length}</p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
          <span className="text-[11px] font-bold uppercase text-emerald-600">Activos</span>
          <p className="text-2xl font-extrabold text-emerald-700 mt-1">{totalActivos}</p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
          <span className="text-[11px] font-bold uppercase text-rose-600">Dados de Baja</span>
          <p className="text-2xl font-extrabold text-rose-700 mt-1">{totalInactivos}</p>
        </div>
        {(() => {
          const promNum = parseFloat(promedioInstitucional);
          const tieneDatos = alumnos.some((a) => a.promedio_general > 0);
          const ep = evaluarEstadoPromedio(tieneDatos ? promNum : null);
          return (
            <div className={`rounded-xl border p-4 shadow-2xs ${ep.cardClass}`}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase text-slate-600">Promedio General</span>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${ep.badgeClass}`}>
                  {ep.estadoLabel}
                </span>
              </div>
              <p className={`text-2xl font-extrabold mt-1 ${ep.textClass}`}>
                {ep.valor !== null ? `${ep.notaTextoComa} (${ep.porcentajeTexto})` : 'Sin evaluar'}
              </p>
            </div>
          );
        })()}
      </div>

      {/* Filtros y Tabla */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-5 border-b border-slate-100 grid grid-cols-1 md:grid-cols-6 gap-3 bg-slate-50/60">
          <div className="md:col-span-2 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar por DNI, Apellido, Nombre o Barrio..."
              className="w-full pl-9 pr-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
            />
          </div>

          <ComboBox
            value={filtroCurso}
            onChange={(e) => setFiltroCurso(e.target.value)}
            aria-label="Filtrar por curso"
            className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-700 font-medium focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
          >
            <option value="Todos">Todos los Cursos</option>
            {['1', '2', '3', '4', '5', '6'].map((c) => (
              <option key={c} value={c}>
                {c}° Año
              </option>
            ))}
          </ComboBox>

          <ComboBox
            value={filtroDivision}
            onChange={(e) => setFiltroDivision(e.target.value)}
            aria-label="Filtrar por división"
            className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-700 font-medium focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
          >
            <option value="Todas">Todas las Divisiones</option>
            <option value="A">División A</option>
            <option value="B">División B</option>
          </ComboBox>

          <ComboBox
            value={filtroTurno}
            onChange={(e) => setFiltroTurno(e.target.value)}
            aria-label="Filtrar por turno"
            className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-700 font-medium focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
          >
            <option value="Todos">Todos los Turnos</option>
            <option value="Mañana">Mañana</option>
            <option value="Tarde">Tarde</option>
          </ComboBox>

          <ComboBox
            value={filtroEstado}
            onChange={(e) => setFiltroEstado(e.target.value)}
            aria-label="Filtrar por estado"
            className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-700 font-medium focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
          >
            <option value="Todos">Todos los Estados</option>
            <option value="Activo">Activo</option>
            <option value="Inactivo">Inactivo (Baja)</option>
          </ComboBox>
        </div>

        <div className="overflow-x-auto">
          {cargando ? (
            <div className="py-12 text-center text-slate-400 text-xs">Cargando nómina de alumnos...</div>
          ) : paginaItems.length === 0 ? (
            <div className="py-12 text-center text-slate-400 text-xs">
              No se encontraron alumnos con los filtros seleccionados.
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-3">DNI</th>
                  <th className="py-3 px-3">Apellido y Nombre</th>
                  <th className="py-3 px-3">Estado</th>
                  <th className="py-3 px-3">Fecha Nac.</th>
                  <th className="py-3 px-3">Curso / Div.</th>
                  <th className="py-3 px-3">Turno</th>
                  <th className="py-3 px-3">Dirección y Barrio</th>
                  <th className="py-3 px-3">Localidad / Prov.</th>
                  <th className="py-3 px-3">Contacto</th>
                  <th className="py-3 px-3">Padre / Tutor (DNI)</th>
                  <th className="py-3 px-3 text-center">Prom. Gral.</th>
                  <th className="py-3 px-3 text-center">Inasist. (L=25)</th>
                  <th className="py-3 px-3 text-center">Sanciones</th>
                  <th className="py-3 px-3 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {paginaItems.map((a) => (
                  <tr key={a._id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-3 font-mono font-semibold text-slate-800 whitespace-nowrap">
                      {a.dni}
                    </td>
                    <td className="py-3 px-3 font-bold text-slate-900 whitespace-nowrap">
                      {a.apellido}, {a.nombre}
                      <span className="block text-[10px] font-normal text-slate-400">{a.rol}</span>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                          a.estado === 'Activo'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-rose-50 text-rose-800 border-rose-200'
                        }`}
                      >
                        {a.estado}
                      </span>
                    </td>
                    <td className="py-3 px-3 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                      {a.fecha_nacimiento || '-'}
                    </td>
                    <td className="py-3 px-3 font-semibold text-slate-800 whitespace-nowrap">
                      {a.curso_label} {a.division ? `(${a.division})` : ''}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[11px] font-semibold">
                        {a.turno || '-'}
                      </span>
                    </td>
                    <td className="py-3 px-3 max-w-[200px]">
                      <div className="font-medium text-slate-800 truncate" title={a.direccion}>
                        {a.direccion || '-'}
                      </div>
                      <div className="text-[10px] text-slate-500 truncate" title={a.barrio}>
                        {a.barrio || '-'}
                      </div>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap text-[11px] text-slate-600">
                      {a.localidad || '-'}
                      {a.provincia ? `, ${a.provincia}` : ''}
                    </td>
                    <td className="py-3 px-3 font-mono text-[11px] text-slate-700 whitespace-nowrap">
                      {a.contacto || '-'}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      {a.padre_dni ? (
                        <div>
                          <div className="font-semibold text-slate-800 text-[11px]">{a.padre_nombre}</div>
                          <div className="font-mono text-[10px] text-blue-700 font-bold">DNI: {a.padre_dni}</div>
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-400 italic">Sin asignar</span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-center whitespace-nowrap">
                      {(() => {
                        const ep = evaluarEstadoPromedio(a.promedio_general, {
                          tratarCeroComoSinEvaluar: true,
                        });
                        return (
                          <span
                            title={ep.estadoLabel}
                            className={`inline-block px-2 py-0.5 rounded border font-bold text-[11px] ${ep.badgeClass}`}
                          >
                            {ep.valor !== null ? `${ep.notaTextoComa} (${ep.porcentajeTexto})` : 'Sin evaluar'}
                          </span>
                        );
                      })()}
                    </td>
                    <td className="py-3 px-3 text-center whitespace-nowrap">
                      {(() => {
                        const rn02 = a.inasistencias_rn02 || evaluarEstadoInasistenciasRN02(0);
                        return (
                          <span
                            title={rn02.accionRequerida}
                            className={`inline-block px-2 py-0.5 rounded border font-bold text-[11px] tabular-nums ${rn02.badgeClass}`}
                          >
                            {rn02.acumuladoTexto}/25 · {rn02.label}
                          </span>
                        );
                      })()}
                    </td>
                    <td className="py-3 px-3 text-center whitespace-nowrap">
                      {(() => {
                        const evSanc = evaluarEstadoSancionesRN02(a.sanciones);
                        const esCondicional =
                          a.estado_convivencia === 'Condicional' || Boolean(a.convivencia_rn03?.esCondicional);
                        return (
                          <div className="inline-flex flex-col items-center gap-1">
                            <span
                              className={`inline-block px-2 py-0.5 rounded border font-bold text-[11px] tabular-nums ${evSanc.badgeClass}`}
                            >
                              {formatearNumeroDecimalAr(a.sanciones || 0)} · {evSanc.label}
                            </span>
                            {esCondicional && (
                              <span
                                title="RN-03: Requiere intervención de Gabinete Psicopedagógico y firma del tutor"
                                className="inline-block px-2 py-0.5 rounded border font-bold text-[10px] bg-[#f8d7da] text-[#842029] border-[#f5c2c7]"
                              >
                                Condicional (RN-03)
                              </span>
                            )}
                          </div>
                        );
                      })()}
                    </td>
                    <td className="py-3 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleAbrirModificar(a)}
                          title="Modificar alumno"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold text-[11px] border border-slate-300 cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>Modificar</span>
                        </button>

                        {esDirector ? (
                          <>
                            {a.estado === 'Activo' ? (
                              <button
                                type="button"
                                onClick={() => setConfirmarBaja({ alumno: a, modo: 'logica' })}
                                title="Dar de baja lógica (Director)"
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-50 hover:bg-amber-100 text-amber-800 font-semibold text-[11px] border border-amber-200 cursor-pointer"
                              >
                                <UserX className="w-3 h-3" />
                                <span>Baja</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmarBaja({ alumno: a, modo: 'reactivar' })}
                                title="Reactivar alumno"
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-semibold text-[11px] border border-emerald-200 cursor-pointer"
                              >
                                <UserCheck className="w-3 h-3" />
                                <span>Activar</span>
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => setConfirmarBaja({ alumno: a, modo: 'permanente' })}
                              title="Eliminar definitivamente"
                              className="p-1.5 rounded-md bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        ) : esNoDocente && a.estado === 'Activo' ? (
                          pendientesBajaIds.has(a._id) ? (
                            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-amber-50 text-amber-800 font-semibold text-[10px] border border-amber-200">
                              <Lock className="w-3 h-3" />
                              Baja pendiente
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setSolicitudBajaObjetivo(a)}
                              title="Solicitar baja lógica al Director"
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-50 hover:bg-amber-100 text-amber-800 font-semibold text-[11px] border border-amber-200 cursor-pointer"
                            >
                              <UserX className="w-3 h-3" />
                              <span>Solicitar Baja</span>
                            </button>
                          )
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Paginación */}
        {alumnosFiltrados.length > 0 && (
          <div className="px-5 py-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600 bg-slate-50/40">
            <span>
              Mostrando <strong>{inicioIdx + 1}</strong>–
              <strong>{Math.min(inicioIdx + REGISTROS_POR_PAGINA, alumnosFiltrados.length)}</strong> de{' '}
              <strong>{alumnosFiltrados.length}</strong> alumnos
            </span>
            <div className="inline-flex items-center gap-2">
              <button
                type="button"
                disabled={pagina <= 1}
                onClick={() => setPagina((p) => Math.max(1, p - 1))}
                className="p-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="font-semibold">
                {pagina} / {totalPaginas}
              </span>
              <button
                type="button"
                disabled={pagina >= totalPaginas}
                onClick={() => setPagina((p) => Math.min(totalPaginas, p + 1))}
                className="p-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* MODAL ALTA / MODIFICACIÓN DE ALUMNO (16 CAMPOS DEL ARCHIVO) */}
      {modalAbierto && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
          onClick={() => setModalAbierto(false)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 bg-[#1b2a4a] text-white flex items-center justify-between shrink-0">
              <div>
                <h3 className="text-base font-bold">
                  {modoEdicion ? 'Modificar Datos del Alumno' : 'Alta de Nuevo Alumno'}
                </h3>
                <p className="text-[11px] text-blue-100 mt-0.5">
                  Complete los campos según el registro institucional de estudiantes.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalAbierto(false)}
                className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleGuardar} className="p-6 overflow-y-auto space-y-5">
              {errorForm && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{errorForm}</span>
                </div>
              )}

              {/* Sección 1: Identificación */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                    Nombre <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={form.nombre}
                    onChange={(e) => setForm({ ...form, nombre: e.target.value })}
                    placeholder="Ej: Juan"
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                    Apellido <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={form.apellido}
                    onChange={(e) => setForm({ ...form, apellido: e.target.value })}
                    placeholder="Ej: Pérez"
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                    DNI <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={form.dni}
                    onChange={(e) => setForm({ ...form, dni: e.target.value })}
                    placeholder="Ej: 48100101"
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 font-mono focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
                  />
                </div>
              </div>

              {/* Sección 2: Rol, Estado, Fecha de Nacimiento */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                    Rol
                  </label>
                  <input
                    type="text"
                    value={form.rol}
                    readOnly
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 bg-slate-100 text-slate-600 font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                    Estado
                  </label>
                  {esDirector ? (
                    <ComboBox
                      value={form.estado}
                      onChange={(e) =>
                        setForm({ ...form, estado: e.target.value as 'Activo' | 'Inactivo' })
                      }
                      aria-label="Estado del alumno"
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
                    >
                      <option value="Activo">Activo</option>
                      <option value="Inactivo">Inactivo</option>
                    </ComboBox>
                  ) : (
                    <div>
                      <input
                        type="text"
                        disabled
                        value={form.estado}
                        className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 bg-slate-100 text-slate-600 cursor-not-allowed"
                      />
                      <span className="block text-[10px] text-amber-700 mt-0.5">
                        Solo el Director confirma bajas lógicas. Use &quot;Solicitar Baja&quot;.
                      </span>
                    </div>
                  )}
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                    Fecha de Nacimiento
                  </label>
                  <input
                    type="date"
                    value={form.fecha_nacimiento}
                    onChange={(e) => setForm({ ...form, fecha_nacimiento: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
                  />
                </div>
              </div>

              {/* Sección 3: Curso, División, Turno */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                    Curso
                  </label>
                  <ComboBox
                    value={form.curso}
                    onChange={(e) => setForm({ ...form, curso: e.target.value })}
                    aria-label="Curso"
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
                  >
                    {['1', '2', '3', '4', '5', '6'].map((c) => (
                      <option key={c} value={c}>
                        {c}° Año
                      </option>
                    ))}
                  </ComboBox>
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                    División
                  </label>
                  <ComboBox
                    value={form.division}
                    onChange={(e) => setForm({ ...form, division: e.target.value })}
                    aria-label="División"
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
                  >
                    <option value="A">A</option>
                    <option value="B">B</option>
                  </ComboBox>
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                    Turno
                  </label>
                  <ComboBox
                    value={form.turno}
                    onChange={(e) => setForm({ ...form, turno: e.target.value })}
                    aria-label="Turno"
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
                  >
                    <option value="Mañana">Mañana</option>
                    <option value="Tarde">Tarde</option>
                  </ComboBox>
                </div>
              </div>

              {/* Sección 4: Domicilio */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                    Dirección
                  </label>
                  <input
                    type="text"
                    value={form.direccion}
                    onChange={(e) => setForm({ ...form, direccion: e.target.value })}
                    placeholder="Ej: Av. Caraffa 2145"
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                    Barrio
                  </label>
                  <input
                    type="text"
                    value={form.barrio}
                    onChange={(e) => setForm({ ...form, barrio: e.target.value })}
                    placeholder="Ej: Villa Cabrera"
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                    Localidad
                  </label>
                  <input
                    type="text"
                    value={form.localidad}
                    onChange={(e) => setForm({ ...form, localidad: e.target.value })}
                    placeholder="Ej: Córdoba"
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                    Provincia
                  </label>
                  <input
                    type="text"
                    value={form.provincia}
                    onChange={(e) => setForm({ ...form, provincia: e.target.value })}
                    placeholder="Ej: Córdoba"
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
                  />
                </div>
              </div>

              {/* Sección 5: Contacto, Promedio General, Sanciones y Convivencia RN-03 */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                    Contacto
                  </label>
                  <input
                    type="text"
                    value={form.contacto}
                    onChange={(e) => setForm({ ...form, contacto: e.target.value })}
                    placeholder="Ej: 3514112233"
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 font-mono focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                    Promedio General
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max="10"
                    value={form.promedio_general}
                    onChange={(e) => setForm({ ...form, promedio_general: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                    Cantidad de Sanciones
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={form.sanciones}
                    onChange={(e) =>
                      setForm({ ...form, sanciones: sanitizarInputDecimalNumerico(e.target.value) })
                    }
                    placeholder="Ej: 0, 1, 2.5"
                    className="w-full px-3 py-2 text-xs font-mono tabular-nums rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
                  />
                  <span className="block text-[10px] text-slate-500 mt-0.5">
                    Solo numérico o decimal (Nivel 1 RN-03 = 0).
                  </span>
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                    Estado de Convivencia (RN-03)
                  </label>
                  <ComboBox
                    value={form.estado_convivencia}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        estado_convivencia: e.target.value as EstadoConvivenciaAlumno,
                      })
                    }
                    aria-label="Estado de Convivencia"
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white font-semibold focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
                  >
                    <option value="Regular">Regular</option>
                    <option value="Condicional">Condicional</option>
                  </ComboBox>
                  <span className="block text-[10px] text-slate-500 mt-0.5">
                    Nivel 3 (Suspensión) pasa a Condicional con Gabinete y firma del tutor.
                  </span>
                </div>
              </div>

              {/* Sección 6: Asociación con Padre / Tutor por DNI (Máximo 1 por alumno) */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <Link2 className="w-4 h-4 text-[#1b2a4a]" />
                  <div>
                    <h4 className="text-xs font-bold text-[#1b2a4a] uppercase">
                      Padre / Tutor Asignado (Asociación por DNI)
                    </h4>
                    <p className="text-[11px] text-slate-500">
                      Cada alumno puede tener solamente un Padre/Tutor asignado mediante su DNI como identificador principal.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                  <div className="sm:col-span-4">
                    <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                      DNI del Padre / Tutor
                    </label>
                    <input
                      type="text"
                      list="abm-padres-dni-list"
                      value={form.padre_dni}
                      onChange={(e) =>
                        setForm({ ...form, padre_dni: e.target.value.replace(/\D/g, '') })
                      }
                      placeholder="Ej: 25123456 (opcional)"
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white font-mono focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
                    />
                    <datalist id="abm-padres-dni-list">
                      {padres.map((p) => (
                        <option key={p._id} value={p.dni}>
                          {p.nombre === 'Tutor/Padre'
                            ? `Tutor/Padre ${p.apellido}`
                            : `${p.apellido}, ${p.nombre}`}
                        </option>
                      ))}
                    </datalist>
                  </div>

                  <div className="sm:col-span-5">
                    <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                      Seleccionar Padre / Tutor
                    </label>
                    <ComboBox
                      value={padreMatchPorDni ? padreMatchPorDni.dni : ''}
                      onChange={(e) => setForm({ ...form, padre_dni: e.target.value })}
                      aria-label="Seleccionar Padre o Tutor"
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
                    >
                      <option value="">-- Sin padre / tutor asignado --</option>
                      {padres.map((p) => {
                        const nombreMostrar =
                          p.nombre === 'Tutor/Padre'
                            ? `Tutor/Padre ${p.apellido}`
                            : `${p.apellido}, ${p.nombre}`;
                        return (
                          <option key={p._id} value={p.dni}>
                            DNI {p.dni} — {nombreMostrar}
                          </option>
                        );
                      })}
                    </ComboBox>
                  </div>

                  <div className="sm:col-span-3">
                    <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                      Vínculo
                    </label>
                    <ComboBox
                      value={form.tipo_vinculo}
                      onChange={(e) => setForm({ ...form, tipo_vinculo: e.target.value })}
                      aria-label="Vínculo"
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
                    >
                      <option value="Padre">Padre</option>
                      <option value="Madre">Madre</option>
                      <option value="Tutor Legal">Tutor Legal</option>
                      <option value="Encargado">Encargado</option>
                    </ComboBox>
                  </div>
                </div>

                {form.padre_dni.trim() ? (
                  padreMatchPorDni ? (
                    <div className="px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-medium flex flex-wrap items-center justify-between gap-2">
                      <span>
                        Vinculado a:{' '}
                        <strong>
                          {padreMatchPorDni.nombre === 'Tutor/Padre'
                            ? `Tutor/Padre ${padreMatchPorDni.apellido}`
                            : `${padreMatchPorDni.apellido}, ${padreMatchPorDni.nombre}`}
                        </strong>{' '}
                        (DNI <span className="font-mono font-bold">{padreMatchPorDni.dni}</span>)
                        {padreMatchPorDni.telefono ? ` • Tel: ${padreMatchPorDni.telefono}` : ''}
                      </span>
                      <button
                        type="button"
                        onClick={() => setForm({ ...form, padre_dni: '' })}
                        className="text-rose-700 hover:underline font-bold cursor-pointer"
                      >
                        Desvincular
                      </button>
                    </div>
                  ) : (
                    <div className="px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-medium">
                      No se encontró un Padre/Tutor registrado con el DNI{' '}
                      <span className="font-mono font-bold">{form.padre_dni}</span>. Regístrelo primero en ABM Padre/Tutor o seleccione uno de la lista.
                    </div>
                  )
                ) : null}
              </div>

              <div className="pt-4 border-t border-slate-100 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setModalAbierto(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={guardando}
                  className="px-5 py-2 rounded-lg bg-[#1d3557] hover:bg-[#152741] text-white text-xs font-bold shadow-xs cursor-pointer disabled:opacity-60"
                >
                  {guardando
                    ? 'Guardando...'
                    : modoEdicion
                    ? 'Guardar Cambios'
                    : 'Registrar Alumno'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL CONFIRMACIÓN BAJA / ELIMINACIÓN (EXCLUSIVO DIRECTOR) */}
      {confirmarBaja && esDirector && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
          onClick={() => setConfirmarBaja(null)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-6 space-y-3">
              <h4 className="text-base font-bold text-slate-900">
                {confirmarBaja.modo === 'reactivar'
                  ? 'Reactivar Alumno'
                  : confirmarBaja.modo === 'permanente'
                  ? 'Eliminar Alumno Definitivamente'
                  : 'Confirmar Baja de Alumno'}
              </h4>
              <p className="text-xs text-slate-600 leading-relaxed">
                {confirmarBaja.modo === 'reactivar'
                  ? `¿Desea reactivar al estudiante ${confirmarBaja.alumno.apellido}, ${confirmarBaja.alumno.nombre} (DNI ${confirmarBaja.alumno.dni}) a estado Activo?`
                  : confirmarBaja.modo === 'permanente'
                  ? `¿Confirma eliminar definitivamente del sistema a ${confirmarBaja.alumno.apellido}, ${confirmarBaja.alumno.nombre} (DNI ${confirmarBaja.alumno.dni})? Esta acción no se puede deshacer.`
                  : `¿Confirma dar de baja al estudiante ${confirmarBaja.alumno.apellido}, ${confirmarBaja.alumno.nombre} (DNI ${confirmarBaja.alumno.dni})? Su estado pasará a Inactivo.`}
              </p>
              <div className="pt-3 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmarBaja(null)}
                  className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={procesandoBaja}
                  onClick={handleConfirmarAccionBaja}
                  className={`px-4 py-2 rounded-lg text-white text-xs font-bold cursor-pointer disabled:opacity-60 ${
                    confirmarBaja.modo === 'reactivar'
                      ? 'bg-emerald-600 hover:bg-emerald-700'
                      : confirmarBaja.modo === 'permanente'
                      ? 'bg-rose-600 hover:bg-rose-700'
                      : 'bg-amber-600 hover:bg-amber-700'
                  }`}
                >
                  {procesandoBaja
                    ? 'Procesando...'
                    : confirmarBaja.modo === 'reactivar'
                    ? 'Confirmar Activación'
                    : confirmarBaja.modo === 'permanente'
                    ? 'Eliminar Definitivamente'
                    : 'Confirmar Baja'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL SOLICITUD DE BAJA LÓGICA (NO DOCENTE -> DIRECTOR) */}
      <SolicitarBajaModal
        abierto={Boolean(solicitudBajaObjetivo)}
        objetivoTipo="Alumno"
        objetivoId={solicitudBajaObjetivo?._id || ''}
        objetivoTitulo={
          solicitudBajaObjetivo
            ? `${solicitudBajaObjetivo.apellido}, ${solicitudBajaObjetivo.nombre} (DNI ${solicitudBajaObjetivo.dni})`
            : ''
        }
        objetivoDetalle={
          solicitudBajaObjetivo
            ? `${solicitudBajaObjetivo.curso_label || ''} ${solicitudBajaObjetivo.division || ''} · Turno ${solicitudBajaObjetivo.turno || '-'}`.trim()
            : ''
        }
        onClose={() => setSolicitudBajaObjetivo(null)}
        onSuccess={(msg) => {
          setMensaje({ tipo: 'exito', texto: msg });
          cargarPendientesBaja();
        }}
      />
    </div>
  );
};
