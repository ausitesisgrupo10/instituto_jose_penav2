/**
 * @archivo src/components/views/AbmPadresView.tsx
 * @descripción Módulo ABM de Padres / Tutores (Alta, Modificación, Baja y Asociación 1:N con Alumnos por DNI).
 * Regla de negocio: Cada Padre/Tutor puede tener uno o más alumnos asignados, y cada alumno puede tener solamente un Padre/Tutor.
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
  Users,
  Link2,
  Lock,
} from 'lucide-react';
import { IUser } from '../../types.js';
import { SolicitarBajaModal } from '../SolicitarBajaModal.js';
import { ComboBox } from '../ComboBox.js';
import { DIRECTOR_NOTIF_EVENT, SOLICITUD_BAJA_EVENT } from '../DirectorNotificacionesBell.js';

interface AlumnoAsignadoResumen {
  _id: string;
  dni: string;
  apellido: string;
  nombre: string;
  curso: string;
  division: string;
  tipo_vinculo?: string;
}

interface PadreAbmItem {
  _id: string;
  apellido: string;
  nombre: string;
  dni: string;
  direccion: string;
  localidad: string;
  telefono: string;
  email: string;
  estado: 'Activo' | 'Inactivo';
  alumnos_asignados: AlumnoAsignadoResumen[];
  alumnos_dnis: string[];
  createdAt?: string;
}

interface AlumnoDisponibleItem {
  _id: string;
  dni: string;
  apellido: string;
  nombre: string;
  curso_label: string;
  division: string;
  estado: 'Activo' | 'Inactivo';
  padre_id?: string;
  padre_dni?: string;
  padre_nombre?: string;
}

interface PadreFormState {
  apellido: string;
  nombre: string;
  dni: string;
  direccion: string;
  localidad: string;
  telefono: string;
  email: string;
  estado: 'Activo' | 'Inactivo';
  tipo_vinculo: string;
  alumnos_dnis: string[];
}

const FORM_INICIAL: PadreFormState = {
  apellido: '',
  nombre: '',
  dni: '',
  direccion: '',
  localidad: 'Córdoba',
  telefono: '',
  email: '',
  estado: 'Activo',
  tipo_vinculo: 'Padre',
  alumnos_dnis: [],
};

const REGISTROS_POR_PAGINA = 12;

function formatearNombreTutor(nombre: string, apellido: string): string {
  if (nombre === 'Tutor/Padre') {
    return `Tutor/Padre ${apellido}`.trim();
  }
  return `${apellido}, ${nombre}`.trim();
}

interface AbmPadresViewProps {
  usuario?: IUser | null;
}

export const AbmPadresView: React.FC<AbmPadresViewProps> = ({ usuario }) => {
  const esDirector = usuario?.rol === 'Director';
  const esNoDocente = usuario?.rol === 'No Docente';

  const [padres, setPadres] = useState<PadreAbmItem[]>([]);
  const [alumnos, setAlumnos] = useState<AlumnoDisponibleItem[]>([]);
  const [pendientesBajaIds, setPendientesBajaIds] = useState<Set<string>>(new Set());
  const [cargando, setCargando] = useState(true);
  const [mensaje, setMensaje] = useState<{ tipo: 'exito' | 'error'; texto: string } | null>(null);

  // Filtros
  const [busqueda, setBusqueda] = useState('');
  const [filtroEstado, setFiltroEstado] = useState('Todos');
  const [pagina, setPagina] = useState(1);

  // Modal Alta / Modificación
  const [modalAbierto, setModalAbierto] = useState(false);
  const [modoEdicion, setModoEdicion] = useState(false);
  const [padreEditandoId, setPadreEditandoId] = useState<string | null>(null);
  const [form, setForm] = useState<PadreFormState>(FORM_INICIAL);
  const [dniAlumnoInput, setDniAlumnoInput] = useState('');
  const [alumnoSelectDni, setAlumnoSelectDni] = useState('');
  const [errorForm, setErrorForm] = useState('');
  const [guardando, setGuardando] = useState(false);

  // Modal Confirmación Baja / Eliminación (Exclusivo Director)
  const [confirmarBaja, setConfirmarBaja] = useState<{
    padre: PadreAbmItem;
    modo: 'logica' | 'reactivar' | 'permanente';
  } | null>(null);
  const [procesandoBaja, setProcesandoBaja] = useState(false);

  // Modal Solicitud de Baja Lógica (No Docente -> Director)
  const [solicitudBajaObjetivo, setSolicitudBajaObjetivo] = useState<PadreAbmItem | null>(null);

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
            .filter((s: any) => s.objetivo_tipo === 'Padre')
            .map((s: any) => String(s.objetivo_id))
        );
        setPendientesBajaIds(ids);
      }
    } catch {
      // Silencioso
    }
  }, [esDirector, esNoDocente]);

  const cargarDatos = useCallback(async () => {
    setCargando(true);
    try {
      const token = localStorage.getItem('token');
      const headers = { Authorization: `Bearer ${token}` };
      const [resPadres, resAlumnos] = await Promise.all([
        fetch('/api/no-docente/padres', { headers }),
        fetch('/api/no-docente/alumnos', { headers }),
      ]);

      if (resPadres.ok) {
        const dataPadres = await resPadres.json();
        setPadres(dataPadres);
      } else {
        setMensaje({ tipo: 'error', texto: 'No se pudo obtener la nómina de padres/tutores.' });
      }

      if (resAlumnos.ok) {
        const dataAlumnos = await resAlumnos.json();
        setAlumnos(dataAlumnos);
      }
      await cargarPendientesBaja();
    } catch (err) {
      console.error('Error al cargar padres/tutores ABM:', err);
      setMensaje({ tipo: 'error', texto: 'Error de conexión con el servidor.' });
    } finally {
      setCargando(false);
    }
  }, [cargarPendientesBaja]);

  useEffect(() => {
    cargarDatos();
  }, [cargarDatos]);

  useEffect(() => {
    const handler = () => {
      cargarDatos();
    };
    window.addEventListener(SOLICITUD_BAJA_EVENT, handler);
    return () => window.removeEventListener(SOLICITUD_BAJA_EVENT, handler);
  }, [cargarDatos]);

  const mapaAlumnosPorDni = useMemo(() => {
    const map = new Map<string, AlumnoDisponibleItem>();
    for (const a of alumnos) {
      if (a.dni) map.set(String(a.dni).replace(/\D/g, ''), a);
    }
    return map;
  }, [alumnos]);

  const padresFiltrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return padres.filter((p) => {
      if (q) {
        const alumnosTxt = (p.alumnos_asignados || [])
          .map((a) => `${a.dni} ${a.apellido} ${a.nombre}`)
          .join(' ');
        const texto = `${p.apellido} ${p.nombre} ${p.dni} ${p.direccion} ${p.localidad} ${p.telefono} ${p.email} ${alumnosTxt}`.toLowerCase();
        if (!texto.includes(q)) return false;
      }
      if (filtroEstado !== 'Todos' && p.estado !== filtroEstado) return false;
      return true;
    });
  }, [padres, busqueda, filtroEstado]);

  useEffect(() => {
    setPagina(1);
  }, [busqueda, filtroEstado]);

  const totalPaginas = Math.max(1, Math.ceil(padresFiltrados.length / REGISTROS_POR_PAGINA));
  const inicioIdx = (pagina - 1) * REGISTROS_POR_PAGINA;
  const paginaItems = padresFiltrados.slice(inicioIdx, inicioIdx + REGISTROS_POR_PAGINA);

  // KPIs
  const totalActivos = padres.filter((p) => p.estado === 'Activo').length;
  const totalInactivos = padres.filter((p) => p.estado === 'Inactivo').length;
  const totalAlumnosAsignados = useMemo(() => {
    const dnis = new Set<string>();
    for (const p of padres) {
      for (const d of p.alumnos_dnis || []) {
        if (d) dnis.add(d);
      }
    }
    return dnis.size;
  }, [padres]);

  const handleAbrirAlta = () => {
    setModoEdicion(false);
    setPadreEditandoId(null);
    setForm(FORM_INICIAL);
    setDniAlumnoInput('');
    setAlumnoSelectDni('');
    setErrorForm('');
    setModalAbierto(true);
  };

  const handleAbrirModificar = (p: PadreAbmItem) => {
    setModoEdicion(true);
    setPadreEditandoId(p._id);
    const primerVinculo = p.alumnos_asignados?.[0]?.tipo_vinculo || 'Padre';
    setForm({
      apellido: p.apellido || '',
      nombre: p.nombre || '',
      dni: p.dni || '',
      direccion: p.direccion || '',
      localidad: p.localidad || 'Córdoba',
      telefono: p.telefono || '',
      email: p.email || '',
      estado: p.estado || 'Activo',
      tipo_vinculo: primerVinculo,
      alumnos_dnis: [...(p.alumnos_dnis || [])],
    });
    setDniAlumnoInput('');
    setAlumnoSelectDni('');
    setErrorForm('');
    setModalAbierto(true);
  };

  const agregarAlumnoPorDni = (rawDni: string) => {
    setErrorForm('');
    const dniLimpio = String(rawDni || '').replace(/\D/g, '').trim();
    if (!dniLimpio) {
      setErrorForm('Ingrese o seleccione el DNI de un alumno para asignarlo.');
      return;
    }

    if (form.alumnos_dnis.includes(dniLimpio)) {
      setErrorForm(`El alumno con DNI ${dniLimpio} ya se encuentra en la lista asignada.`);
      return;
    }

    const alumnoEncontrado = mapaAlumnosPorDni.get(dniLimpio);
    if (!alumnoEncontrado) {
      setErrorForm(`No existe ningún alumno registrado con el DNI ${dniLimpio}.`);
      return;
    }

    // Validar regla de negocio: cada alumno puede tener solamente un padre/tutor
    if (
      alumnoEncontrado.padre_id &&
      alumnoEncontrado.padre_id !== padreEditandoId
    ) {
      setErrorForm(
        `El alumno ${alumnoEncontrado.apellido}, ${alumnoEncontrado.nombre} (DNI ${dniLimpio}) ya tiene asignado a ${alumnoEncontrado.padre_nombre || 'otro Padre/Tutor'} (DNI ${alumnoEncontrado.padre_dni || ''}). Cada alumno puede tener solamente un padre/tutor.`
      );
      return;
    }

    setForm((prev) => ({
      ...prev,
      alumnos_dnis: [...prev.alumnos_dnis, dniLimpio],
    }));
    setDniAlumnoInput('');
    setAlumnoSelectDni('');
  };

  const quitarAlumnoPorDni = (dni: string) => {
    setForm((prev) => ({
      ...prev,
      alumnos_dnis: prev.alumnos_dnis.filter((d) => d !== dni),
    }));
  };

  const handleGuardar = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorForm('');

    if (!form.apellido.trim() || !form.nombre.trim() || !form.dni.trim()) {
      setErrorForm('Apellido, Nombre y DNI son campos obligatorios.');
      return;
    }

    const dniLimpio = form.dni.replace(/\D/g, '').trim();
    if (dniLimpio.length < 7) {
      setErrorForm('Ingrese un DNI numérico válido (mínimo 7 dígitos).');
      return;
    }

    setGuardando(true);
    try {
      const token = localStorage.getItem('token');
      const url =
        modoEdicion && padreEditandoId
          ? `/api/no-docente/padres/${padreEditandoId}`
          : '/api/no-docente/padres';
      const method = modoEdicion ? 'PUT' : 'POST';

      const payload: Record<string, any> = {
        apellido: form.apellido.trim(),
        nombre: form.nombre.trim(),
        dni: dniLimpio,
        direccion: form.direccion.trim(),
        localidad: form.localidad.trim(),
        telefono: form.telefono.trim(),
        email: form.email.trim(),
        tipo_vinculo: form.tipo_vinculo,
        alumnos_dnis: form.alumnos_dnis,
      };
      if (esDirector || form.estado === 'Activo') {
        payload.estado = form.estado;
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
            ? `Datos de ${formatearNombreTutor(form.nombre, form.apellido)} actualizados correctamente.`
            : `Padre/Tutor ${formatearNombreTutor(form.nombre, form.apellido)} (DNI ${dniLimpio}) registrado correctamente.`,
        });
        await cargarDatos();
      } else {
        setErrorForm(data.error || 'No se pudo guardar el registro del Padre/Tutor.');
      }
    } catch {
      setErrorForm('Error de conexión con el servidor.');
    } finally {
      setGuardando(false);
    }
  };

  const handleConfirmarAccionBaja = async () => {
    if (!confirmarBaja || !esDirector) return;
    setProcesandoBaja(true);
    try {
      const token = localStorage.getItem('token');
      const { padre, modo } = confirmarBaja;

      let res: Response;
      if (modo === 'reactivar') {
        res = await fetch(`/api/no-docente/padres/${padre._id}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ estado: 'Activo' }),
        });
      } else if (modo === 'permanente') {
        res = await fetch(`/api/no-docente/padres/${padre._id}?modo=permanente`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
        });
      } else {
        res = await fetch(`/api/no-docente/padres/${padre._id}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
        });
      }

      const nombreMostrar = formatearNombreTutor(padre.nombre, padre.apellido);
      if (res.ok) {
        setMensaje({
          tipo: 'exito',
          texto:
            modo === 'reactivar'
              ? `${nombreMostrar} fue reactivado correctamente.`
              : modo === 'permanente'
              ? `${nombreMostrar} fue eliminado definitivamente del sistema.`
              : `${nombreMostrar} fue dado de baja (estado Inactivo).`,
        });
        setConfirmarBaja(null);
        await cargarDatos();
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
          <h2 className="text-xl font-bold text-[#1b2a4a]">ABM Padre / Tutor</h2>
          <p className="text-xs text-slate-500 mt-1">
            Registro de padres y tutores legales con vinculación de estudiantes por DNI.{' '}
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
          <span>Nuevo Padre / Tutor</span>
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
          <span className="text-[11px] font-bold uppercase text-slate-400">Total Padres / Tutores</span>
          <p className="text-2xl font-extrabold text-[#1b2a4a] mt-1">{padres.length}</p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
          <span className="text-[11px] font-bold uppercase text-emerald-600">Activos</span>
          <p className="text-2xl font-extrabold text-emerald-700 mt-1">{totalActivos}</p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
          <span className="text-[11px] font-bold uppercase text-rose-600">Inactivos / Baja</span>
          <p className="text-2xl font-extrabold text-rose-700 mt-1">{totalInactivos}</p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
          <span className="text-[11px] font-bold uppercase text-blue-600">Alumnos Vinculados</span>
          <p className="text-2xl font-extrabold text-blue-800 mt-1">{totalAlumnosAsignados}</p>
        </div>
      </div>

      {/* Filtros y Grilla */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-5 border-b border-slate-100 grid grid-cols-1 md:grid-cols-4 gap-3 bg-slate-50/60">
          <div className="md:col-span-3 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar por DNI, Apellido, Nombre, Localidad, Mail o DNI de alumno asignado..."
              className="w-full pl-9 pr-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
            />
          </div>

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
            <div className="py-12 text-center text-slate-400 text-xs">
              Cargando nómina de padres y tutores...
            </div>
          ) : paginaItems.length === 0 ? (
            <div className="py-12 text-center text-slate-400 text-xs">
              No se encontraron padres o tutores con los filtros seleccionados.
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-3">DNI</th>
                  <th className="py-3 px-3">Apellido y Nombre</th>
                  <th className="py-3 px-3">Dirección y Localidad</th>
                  <th className="py-3 px-3">Teléfono</th>
                  <th className="py-3 px-3">Mail</th>
                  <th className="py-3 px-3">Alumnos Asignados (DNI)</th>
                  <th className="py-3 px-3">Estado</th>
                  <th className="py-3 px-3 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {paginaItems.map((p) => (
                  <tr key={p._id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-3 font-mono font-semibold text-slate-800 whitespace-nowrap">
                      {p.dni}
                    </td>
                    <td className="py-3 px-3 font-bold text-slate-900 whitespace-nowrap">
                      {formatearNombreTutor(p.nombre, p.apellido)}
                      <span className="block text-[10px] font-normal text-slate-400">Padre / Tutor</span>
                    </td>
                    <td className="py-3 px-3 max-w-[220px]">
                      <div className="font-medium text-slate-800 truncate" title={p.direccion}>
                        {p.direccion || '-'}
                      </div>
                      <div className="text-[10px] text-slate-500 truncate" title={p.localidad}>
                        {p.localidad || '-'}
                      </div>
                    </td>
                    <td className="py-3 px-3 font-mono text-[11px] text-slate-700 whitespace-nowrap">
                      {p.telefono || '-'}
                    </td>
                    <td className="py-3 px-3 text-[11px] text-slate-600 max-w-[200px] truncate" title={p.email}>
                      {p.email || '-'}
                    </td>
                    <td className="py-3 px-3 min-w-[220px]">
                      {p.alumnos_asignados && p.alumnos_asignados.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {p.alumnos_asignados.map((al) => (
                            <span
                              key={al._id}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 text-blue-800 border border-blue-200 text-[10px] font-semibold"
                            >
                              <span className="font-mono font-bold">{al.dni}</span>
                              <span>—</span>
                              <span>
                                {al.apellido}, {al.nombre}
                              </span>
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-400 italic">Sin alumnos asignados</span>
                      )}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                          p.estado === 'Activo'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-rose-50 text-rose-800 border-rose-200'
                        }`}
                      >
                        {p.estado}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleAbrirModificar(p)}
                          title="Modificar Padre / Tutor"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold text-[11px] border border-slate-300 cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>Modificar</span>
                        </button>

                        {esDirector ? (
                          <>
                            {p.estado === 'Activo' ? (
                              <button
                                type="button"
                                onClick={() => setConfirmarBaja({ padre: p, modo: 'logica' })}
                                title="Dar de baja lógica (Director)"
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-50 hover:bg-amber-100 text-amber-800 font-semibold text-[11px] border border-amber-200 cursor-pointer"
                              >
                                <UserX className="w-3 h-3" />
                                <span>Baja</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmarBaja({ padre: p, modo: 'reactivar' })}
                                title="Reactivar Padre / Tutor"
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-semibold text-[11px] border border-emerald-200 cursor-pointer"
                              >
                                <UserCheck className="w-3 h-3" />
                                <span>Activar</span>
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => setConfirmarBaja({ padre: p, modo: 'permanente' })}
                              title="Eliminar definitivamente"
                              className="p-1.5 rounded-md bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        ) : esNoDocente && p.estado === 'Activo' ? (
                          pendientesBajaIds.has(p._id) ? (
                            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-amber-50 text-amber-800 font-semibold text-[10px] border border-amber-200">
                              <Lock className="w-3 h-3" />
                              Baja pendiente
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setSolicitudBajaObjetivo(p)}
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
        {padresFiltrados.length > 0 && (
          <div className="px-5 py-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600 bg-slate-50/40">
            <span>
              Mostrando <strong>{inicioIdx + 1}</strong>–
              <strong>{Math.min(inicioIdx + REGISTROS_POR_PAGINA, padresFiltrados.length)}</strong> de{' '}
              <strong>{padresFiltrados.length}</strong> padres/tutores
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

      {/* MODAL ALTA / MODIFICACIÓN DE PADRE / TUTOR */}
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
                  {modoEdicion ? 'Modificar Padre / Tutor' : 'Alta de Nuevo Padre / Tutor'}
                </h3>
                <p className="text-[11px] text-blue-100 mt-0.5">
                  Complete los datos personales y asocie uno o más estudiantes utilizando el DNI como identificador principal.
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

              {/* Datos Personales */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                    Apellido <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={form.apellido}
                    onChange={(e) => setForm({ ...form, apellido: e.target.value })}
                    placeholder="Ej: González"
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                    Nombre <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={form.nombre}
                    onChange={(e) => setForm({ ...form, nombre: e.target.value })}
                    placeholder="Ej: Carlos"
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                    DNI (ID Principal) <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={form.dni}
                    onChange={(e) => setForm({ ...form, dni: e.target.value.replace(/\D/g, '') })}
                    placeholder="Ej: 26500111"
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 font-mono focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
                  />
                </div>
              </div>

              {/* Domicilio */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                    Dirección
                  </label>
                  <input
                    type="text"
                    value={form.direccion}
                    onChange={(e) => setForm({ ...form, direccion: e.target.value })}
                    placeholder="Ej: Av. Rafael Núñez 4120"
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
              </div>

              {/* Contacto y Estado */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                    Teléfono
                  </label>
                  <input
                    type="text"
                    value={form.telefono}
                    onChange={(e) => setForm({ ...form, telefono: e.target.value })}
                    placeholder="Ej: 3514556677"
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 font-mono focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                    Mail
                  </label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    placeholder="Ej: tutor@correo.com"
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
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
                      aria-label="Estado del Padre o Tutor"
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
              </div>

              {/* Sección Asociación 1:N con Alumnos por DNI */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Link2 className="w-4 h-4 text-[#1b2a4a]" />
                    <div>
                      <h4 className="text-xs font-bold text-[#1b2a4a] uppercase">
                        Alumnos Asignados (Asociación por DNI)
                      </h4>
                      <p className="text-[11px] text-slate-500">
                        Puede asignar 1 o más alumnos a este Padre/Tutor. Cada alumno puede tener solamente un Padre/Tutor asignado.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <label className="text-[11px] font-bold uppercase text-slate-500">Vínculo:</label>
                    <ComboBox
                      value={form.tipo_vinculo}
                      onChange={(e) => setForm({ ...form, tipo_vinculo: e.target.value })}
                      aria-label="Vínculo"
                      className="w-36 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white font-semibold focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
                    >
                      <option value="Padre">Padre</option>
                      <option value="Madre">Madre</option>
                      <option value="Tutor Legal">Tutor Legal</option>
                      <option value="Encargado">Encargado</option>
                    </ComboBox>
                  </div>
                </div>

                {/* Buscar / Ingresar por DNI o seleccionar alumno */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
                  <div className="md:col-span-5">
                    <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                      Ingresar DNI del Alumno
                    </label>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        list="abm-alumnos-dni-list"
                        value={dniAlumnoInput}
                        onChange={(e) => setDniAlumnoInput(e.target.value.replace(/\D/g, ''))}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            agregarAlumnoPorDni(dniAlumnoInput);
                          }
                        }}
                        placeholder="Ej: 48123456"
                        className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white font-mono focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
                      />
                      <datalist id="abm-alumnos-dni-list">
                        {alumnos.map((a) => (
                          <option key={a._id} value={a.dni}>
                            {a.apellido}, {a.nombre} ({a.curso_label})
                          </option>
                        ))}
                      </datalist>
                      <button
                        type="button"
                        onClick={() => agregarAlumnoPorDni(dniAlumnoInput)}
                        className="px-3 py-2 rounded-lg bg-[#1d3557] hover:bg-[#152741] text-white text-xs font-bold shrink-0 cursor-pointer"
                      >
                        + Asignar
                      </button>
                    </div>
                  </div>

                  <div className="md:col-span-7">
                    <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                      O Seleccionar de la Nómina de Alumnos
                    </label>
                    <div className="flex gap-1.5">
                      <ComboBox
                        value={alumnoSelectDni}
                        onChange={(e) => setAlumnoSelectDni(e.target.value)}
                        aria-label="Seleccionar alumno por DNI"
                        className="flex-1 w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
                      >
                        <option value="">-- Seleccionar alumno por DNI --</option>
                        {alumnos.map((a) => {
                          const ocupadoPorOtro =
                            Boolean(a.padre_id) && a.padre_id !== padreEditandoId;
                          const yaAgregado = form.alumnos_dnis.includes(a.dni);
                          return (
                            <option
                              key={a._id}
                              value={a.dni}
                              disabled={ocupadoPorOtro || yaAgregado}
                            >
                              DNI {a.dni} — {a.apellido}, {a.nombre} ({a.curso_label} {a.division})
                              {ocupadoPorOtro
                                ? ` [Ya asignado a ${a.padre_nombre || 'otro tutor'}]`
                                : yaAgregado
                                ? ' [Ya en lista]'
                                : ''}
                            </option>
                          );
                        })}
                      </ComboBox>
                      <button
                        type="button"
                        onClick={() => agregarAlumnoPorDni(alumnoSelectDni)}
                        disabled={!alumnoSelectDni}
                        className="px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-xs font-bold shrink-0 cursor-pointer disabled:opacity-40"
                      >
                        Agregar
                      </button>
                    </div>
                  </div>
                </div>

                {/* Lista de Alumnos Asignados */}
                {form.alumnos_dnis.length > 0 ? (
                  <div className="space-y-1.5 pt-1">
                    <span className="text-[10px] font-bold uppercase text-slate-500 flex items-center gap-1">
                      <Users className="w-3.5 h-3.5" />
                      Estudiantes vinculados ({form.alumnos_dnis.length})
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {form.alumnos_dnis.map((dniAlu) => {
                        const al = mapaAlumnosPorDni.get(dniAlu);
                        return (
                          <div
                            key={dniAlu}
                            className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white border border-blue-200 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="font-bold text-slate-800 truncate">
                                {al ? `${al.apellido}, ${al.nombre}` : 'Alumno'}
                              </div>
                              <div className="text-[11px] text-slate-500 flex items-center gap-2">
                                <span className="font-mono font-bold text-blue-700">DNI: {dniAlu}</span>
                                {al?.curso_label && (
                                  <span>
                                    • {al.curso_label} {al.division}
                                  </span>
                                )}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => quitarAlumnoPorDni(dniAlu)}
                              className="px-2 py-1 rounded bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-bold border border-rose-200 cursor-pointer shrink-0"
                            >
                              Quitar
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-400 italic pt-1">
                    No hay alumnos asignados aún. Ingrese o seleccione el DNI del alumno para vincularlo.
                  </p>
                )}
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
                    : 'Registrar Padre / Tutor'}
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
                  ? 'Reactivar Padre / Tutor'
                  : confirmarBaja.modo === 'permanente'
                  ? 'Eliminar Padre / Tutor Definitivamente'
                  : 'Confirmar Baja de Padre / Tutor'}
              </h4>
              <p className="text-xs text-slate-600 leading-relaxed">
                {confirmarBaja.modo === 'reactivar'
                  ? `¿Desea reactivar a ${formatearNombreTutor(confirmarBaja.padre.nombre, confirmarBaja.padre.apellido)} (DNI ${confirmarBaja.padre.dni}) a estado Activo?`
                  : confirmarBaja.modo === 'permanente'
                  ? `¿Confirma eliminar definitivamente del sistema a ${formatearNombreTutor(confirmarBaja.padre.nombre, confirmarBaja.padre.apellido)} (DNI ${confirmarBaja.padre.dni})? Se desvincularán los alumnos asociados y esta acción no se puede deshacer.`
                  : `¿Confirma dar de baja a ${formatearNombreTutor(confirmarBaja.padre.nombre, confirmarBaja.padre.apellido)} (DNI ${confirmarBaja.padre.dni})? Su estado pasará a Inactivo.`}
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
        objetivoTipo="Padre"
        objetivoId={solicitudBajaObjetivo?._id || ''}
        objetivoTitulo={
          solicitudBajaObjetivo
            ? `${formatearNombreTutor(solicitudBajaObjetivo.nombre, solicitudBajaObjetivo.apellido)} (DNI ${solicitudBajaObjetivo.dni})`
            : ''
        }
        objetivoDetalle={
          solicitudBajaObjetivo
            ? `Alumnos vinculados: ${solicitudBajaObjetivo.alumnos_asignados?.length || 0}`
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
