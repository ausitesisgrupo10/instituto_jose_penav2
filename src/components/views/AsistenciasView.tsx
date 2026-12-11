/**
 * @archivo src/components/views/AsistenciasView.tsx
 * @descripción Vista para el Control de Asistencias Diarias (Alumnos y Docentes) para el rol No Docente.
 * @reglaDeNegocio Incluye selector por calendario, marcación rápida (Presente en verde #d1e7dd / #0f5132, Ausente en rojo #f8d7da / #842029) y edición de comentarios.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bell, CheckCircle2, XCircle, Clock, FileText, Image as ImageIcon, Download, AlertCircle, Search, X, ChevronDown } from 'lucide-react';
import { IAsistencia, IUser } from '../../types.js';
import { Modal } from '../Modal.js';
import { DIRECTOR_NOTIF_EVENT, SolicitudInasistenciaItem } from '../DirectorNotificacionesBell.js';
import { PRECEPTORIA_NOTIF_EVENT } from '../PreceptoriaNotificacionesBell.js';
import { validarRangoFechas } from '../../utils/dateRangeFilter.js';
import {
  TIPOLOGIAS_ASISTENCIA_RN02,
  TipologiaAsistenciaRN02,
  evaluarEstadoInasistenciasRN02,
  formatearPesoFaltaAr,
  resolverPesoYTipologiaAsistencia,
  sugerirTardanzaPorHorario,
} from '../../utils/inasistenciasRn02.js';

interface AsistenciasViewProps {
  usuario?: IUser | null;
}

const normalizarTexto = (valor: string): string =>
  String(valor || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

const extraerIsoSeguro = (valor?: string | Date | null): string => {
  if (!valor) return '';
  if (typeof valor === 'string' && /^\d{4}-\d{2}-\d{2}/.test(valor.trim())) {
    return valor.trim().slice(0, 10);
  }
  const d = new Date(valor);
  return isNaN(d.getTime()) ? '' : d.toISOString().split('T')[0];
};

const formatearFechaTabla = (valor?: string | Date | null): string => {
  if (!valor) return '-';
  const d = new Date(valor);
  if (isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('es-AR', { timeZone: 'UTC' });
};

export const AsistenciasView: React.FC<AsistenciasViewProps> = ({ usuario }) => {
  const esDirector = usuario?.rol === 'Director';

  const [asistencias, setAsistencias] = useState<IAsistencia[]>([]);
  const [personas, setPersonas] = useState<IUser[]>([]);
  const [cargando, setCargando] = useState(true);
  const [mensaje, setMensaje] = useState<{ tipo: 'exito' | 'error'; texto: string } | null>(null);

  // Solicitudes pendientes de Docentes y No Docentes (visible para Director)
  const [solicitudesPendientes, setSolicitudesPendientes] = useState<SolicitudInasistenciaItem[]>([]);
  const [desaprobandoId, setDesaprobandoId] = useState<string | null>(null);
  const [motivoRechazo, setMotivoRechazo] = useState('');
  const [errorResolucion, setErrorResolucion] = useState('');
  const [procesandoSolicitudId, setProcesandoSolicitudId] = useState<string | null>(null);

  // Filtros
  const hoyInicial = new Date().toISOString().split('T')[0];
  const [fechaDesde, setFechaDesde] = useState<string>(hoyInicial);
  const [fechaHasta, setFechaHasta] = useState<string>(hoyInicial);
  const [errorFechas, setErrorFechas] = useState<string | null>(null);
  const [filtroTipoPersona, setFiltroTipoPersona] = useState<string>('todos');
  const [rolMenuAbierto, setRolMenuAbierto] = useState<boolean>(false);
  const rolDropdownRef = useRef<HTMLDivElement | null>(null);
  const [busqueda, setBusqueda] = useState<string>('');

  // Estado de Modal (Crear / Editar)
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modoEdicion, setModoEdicion] = useState(false);
  const [asistenciaEditandoId, setAsistenciaEditandoId] = useState<string | null>(null);

  // Campos de formulario
  const [personaIdModal, setPersonaIdModal] = useState('');
  const [tipoPersonaModal, setTipoPersonaModal] = useState<'Alumno' | 'Docente' | 'No Docente'>('Alumno');
  const [estadoModal, setEstadoModal] = useState<'Presente' | 'Ausente' | 'Tardanza'>('Presente');
  const [tipologiaModal, setTipologiaModal] = useState<TipologiaAsistenciaRN02>('Asistencia completa');
  const [horarioLlegadaModal, setHorarioLlegadaModal] = useState('');
  const [comentarioModal, setComentarioModal] = useState('');
  const [fechaModal, setFechaModal] = useState(hoyInicial);
  const [adjuntoNombreModal, setAdjuntoNombreModal] = useState('');
  const [adjuntoTipoModal, setAdjuntoTipoModal] = useState('');
  const [adjuntoDataModal, setAdjuntoDataModal] = useState('');
  const [errorModal, setErrorModal] = useState('');
  const [guardando, setGuardando] = useState(false);

  // Confirmación de eliminación sin window.confirm
  const [asistenciaAEliminar, setAsistenciaAEliminar] = useState<IAsistencia | null>(null);
  const [eliminando, setEliminando] = useState(false);

  const fetchAsistencias = async () => {
    const errFecha = validarRangoFechas(fechaDesde, fechaHasta);
    if (errFecha) {
      setErrorFechas(errFecha);
      setCargando(false);
      return;
    }
    setErrorFechas(null);
    setCargando(true);
    try {
      const token = localStorage.getItem('token');
      const headers = { Authorization: `Bearer ${token}` };

      const params = new URLSearchParams();
      if (fechaDesde) params.append('fechaDesde', fechaDesde);
      if (fechaHasta) params.append('fechaHasta', fechaHasta);
      if (filtroTipoPersona !== 'todos') {
        params.append('tipo_persona', filtroTipoPersona);
      }
      const qs = params.toString();
      const url = `/api/no-docente/asistencias${qs ? `?${qs}` : ''}`;

      const [resAsist, resUsers] = await Promise.all([
        fetch(url, { headers }),
        fetch('/api/no-docente/personas', { headers }),
      ]);

      if (resAsist.ok) {
        const data = await resAsist.json();
        setAsistencias(data);
      } else {
        const err = await resAsist.json().catch(() => ({}));
        if (err.error) setErrorFechas(err.error);
      }

      if (resUsers.ok) {
        const dataUsers = await resUsers.json();
        setPersonas(dataUsers);
      }
    } catch (err) {
      console.error('Error al cargar asistencias:', err);
    } finally {
      setCargando(false);
    }
  };

  const cargarSolicitudesPendientes = useCallback(async () => {
    if (!esDirector) return;
    try {
      const token = localStorage.getItem('token');
      const res = await fetch('/api/director/notificaciones-inasistencias', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setSolicitudesPendientes(data.pendientes || []);
      }
    } catch (err) {
      console.error('Error al cargar solicitudes pendientes:', err);
    }
  }, [esDirector]);

  useEffect(() => {
    fetchAsistencias();
  }, [fechaDesde, fechaHasta, filtroTipoPersona]);

  useEffect(() => {
    if (!esDirector) return;
    cargarSolicitudesPendientes();
    const onUpdated = () => {
      cargarSolicitudesPendientes();
      fetchAsistencias();
    };
    window.addEventListener(DIRECTOR_NOTIF_EVENT, onUpdated);
    return () => window.removeEventListener(DIRECTOR_NOTIF_EVENT, onUpdated);
  }, [esDirector, cargarSolicitudesPendientes]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (rolDropdownRef.current && !rolDropdownRef.current.contains(event.target as Node)) {
        setRolMenuAbierto(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setRolMenuAbierto(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const handleResolverSolicitud = async (
    id: string,
    accion: 'aprobar' | 'desaprobar',
    motivo?: string
  ) => {
    setErrorResolucion('');
    if (accion === 'desaprobar' && (!motivo || motivo.trim() === '')) {
      setErrorResolucion('Debe indicar el motivo de desaprobación.');
      return;
    }

    setProcesandoSolicitudId(id);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`/api/director/solicitudes-inasistencia/${id}/resolver`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          accion,
          motivo_rechazo: accion === 'desaprobar' ? motivo?.trim() : '',
        }),
      });

      if (res.ok) {
        setDesaprobandoId(null);
        setMotivoRechazo('');
        await cargarSolicitudesPendientes();
        await fetchAsistencias();
        window.dispatchEvent(new Event(DIRECTOR_NOTIF_EVENT));
      } else {
        const err = await res.json().catch(() => ({}));
        setErrorResolucion(err.error || 'No se pudo procesar la solicitud.');
      }
    } catch {
      setErrorResolucion('Error de conexión con el servidor.');
    } finally {
      setProcesandoSolicitudId(null);
    }
  };

  const descargarConstanciaSolicitud = (item: SolicitudInasistenciaItem) => {
    if (!item.adjunto_data) return;
    const link = document.createElement('a');
    link.href = item.adjunto_data;
    link.download = item.adjunto_nombre || `constancia_${item.fecha}.pdf`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Cambiar rápido de fecha
  const handleFechaRelativa = (dias: number) => {
    const base = /^\d{4}-\d{2}-\d{2}$/.test(fechaDesde) ? fechaDesde : new Date().toISOString().split('T')[0];
    const d = new Date(base + 'T12:00:00Z');
    if (isNaN(d.getTime())) return;
    d.setUTCDate(d.getUTCDate() + dias);
    const nueva = d.toISOString().split('T')[0];
    setErrorFechas(null);
    setFechaDesde(nueva);
    setFechaHasta(nueva);
  };

  // Abrir Modal Crear
  const handleOpenCrear = () => {
    setModoEdicion(false);
    setAsistenciaEditandoId(null);
    setErrorModal('');

    const primeraPersona = personas.find((p) => p.rol === tipoPersonaModal) || personas[0];
    setPersonaIdModal(primeraPersona?._id || '');
    setEstadoModal('Presente');
    setTipologiaModal('Asistencia completa');
    setHorarioLlegadaModal('');
    setComentarioModal('');
    setFechaModal(fechaDesde || new Date().toISOString().split('T')[0]);
    setAdjuntoNombreModal('');
    setAdjuntoTipoModal('');
    setAdjuntoDataModal('');

    setIsModalOpen(true);
  };

  // Abrir Modal Editar
  const handleOpenEditar = (asist: IAsistencia) => {
    const pObj = typeof asist.persona_id === 'object' ? asist.persona_id : null;
    const rn02 = resolverPesoYTipologiaAsistencia({
      tipologia: asist.tipologia,
      estado: asist.estado,
      peso_falta: asist.peso_falta,
      horario_llegada: asist.horario_llegada,
      comentario: asist.comentario,
    });

    setModoEdicion(true);
    setAsistenciaEditandoId(asist._id);
    setErrorModal('');
    setPersonaIdModal(pObj?._id || String(asist.persona_id));
    setTipoPersonaModal(asist.tipo_persona);
    setEstadoModal(rn02.estadoBase);
    setTipologiaModal(rn02.tipologia);
    setHorarioLlegadaModal(asist.horario_llegada || '');
    setComentarioModal(asist.comentario || '');
    setFechaModal(extraerIsoSeguro(asist.fecha) || new Date().toISOString().split('T')[0]);
    setAdjuntoNombreModal(asist.adjunto_nombre || '');
    setAdjuntoTipoModal(asist.adjunto_tipo || '');
    setAdjuntoDataModal(asist.adjunto_data || '');

    setIsModalOpen(true);
  };

  const handleArchivoCertificado = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorModal('');

    const nombreLower = file.name.toLowerCase();
    const tipoValido =
      file.type === 'application/pdf' ||
      file.type === 'image/png' ||
      file.type === 'image/jpeg' ||
      nombreLower.endsWith('.pdf') ||
      nombreLower.endsWith('.png') ||
      nombreLower.endsWith('.jpg') ||
      nombreLower.endsWith('.jpeg');

    if (!tipoValido) {
      setErrorModal('Formato no permitido. Solo se aceptan archivos PDF, PNG o JPG.');
      e.target.value = '';
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setErrorModal('El archivo adjunto no debe superar los 5 MB.');
      e.target.value = '';
      return;
    }

    const tipoResuelto =
      file.type ||
      (nombreLower.endsWith('.pdf')
        ? 'application/pdf'
        : nombreLower.endsWith('.png')
        ? 'image/png'
        : 'image/jpeg');

    const reader = new FileReader();
    reader.onload = () => {
      setAdjuntoNombreModal(file.name);
      setAdjuntoTipoModal(tipoResuelto);
      setAdjuntoDataModal(typeof reader.result === 'string' ? reader.result : '');
    };
    reader.readAsDataURL(file);
  };

  const descargarAdjuntoAsistencia = (asist: IAsistencia) => {
    if (!asist.adjunto_data) return;
    const link = document.createElement('a');
    link.href = asist.adjunto_data;
    link.download = asist.adjunto_nombre || 'adjunto_asistencia';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Guardar (Crear o Editar)
  const handleGuardar = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorModal('');
    if (!personaIdModal) {
      setErrorModal('Seleccione la persona a registrar.');
      return;
    }

    setGuardando(true);
    try {
      const token = localStorage.getItem('token');
      const headers = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      };

      const configTipologia =
        TIPOLOGIAS_ASISTENCIA_RN02.find((t) => t.tipologia === tipologiaModal) ||
        TIPOLOGIAS_ASISTENCIA_RN02[0];

      const payload =
        tipoPersonaModal === 'Alumno'
          ? {
              persona_id: personaIdModal,
              tipo_persona: tipoPersonaModal,
              fecha: fechaModal,
              estado: configTipologia.estadoBase,
              tipologia: configTipologia.tipologia,
              peso_falta: configTipologia.peso,
              horario_llegada: horarioLlegadaModal.trim(),
              comentario: comentarioModal,
              adjunto_nombre: adjuntoNombreModal,
              adjunto_tipo: adjuntoTipoModal,
              adjunto_data: adjuntoDataModal,
            }
          : {
              persona_id: personaIdModal,
              tipo_persona: tipoPersonaModal,
              fecha: fechaModal,
              estado: estadoModal,
              tipologia:
                estadoModal === 'Presente'
                  ? 'Asistencia completa'
                  : estadoModal === 'Tardanza'
                  ? 'Tardanza (0,25)'
                  : 'Inasistencia injustificada',
              peso_falta: estadoModal === 'Presente' ? 0 : estadoModal === 'Tardanza' ? 0.25 : 1,
              horario_llegada: horarioLlegadaModal.trim(),
              comentario: comentarioModal,
              adjunto_nombre: adjuntoNombreModal,
              adjunto_tipo: adjuntoTipoModal,
              adjunto_data: adjuntoDataModal,
            };

      let res: Response;
      if (modoEdicion && asistenciaEditandoId) {
        res = await fetch(`/api/no-docente/asistencias/${asistenciaEditandoId}`, {
          method: 'PUT',
          headers,
          body: JSON.stringify(payload),
        });
      } else {
        res = await fetch('/api/no-docente/asistencias', {
          method: 'POST',
          headers,
          body: JSON.stringify(payload),
        });
      }

      if (res.ok) {
        const respData = await res.json().catch(() => ({}));
        setIsModalOpen(false);
        const rn02Resp = respData?.inasistenciasRN02;
        let textoAlerta = '';
        if (rn02Resp?.estado === 'critico') {
          textoAlerta = ` · Alerta Crítica RN-02 (${rn02Resp.acumuladoTexto}/25 — ${rn02Resp.porcentajeTexto}): requiere citación formal de padres/tutores o solicitud de reincorporación.`;
        } else if (rn02Resp?.estado === 'preventivo') {
          textoAlerta = ` · Alerta Preventiva RN-02 (${rn02Resp.acumuladoTexto}/25 — ${rn02Resp.porcentajeTexto}): notificada a Dirección y Preceptoría.`;
        }
        setMensaje({
          tipo: 'exito',
          texto:
            (modoEdicion
              ? 'Registro de asistencia actualizado correctamente.'
              : 'Asistencia registrada correctamente.') + textoAlerta,
        });
        fetchAsistencias();
        window.dispatchEvent(new Event(PRECEPTORIA_NOTIF_EVENT));
        window.dispatchEvent(new Event(DIRECTOR_NOTIF_EVENT));
      } else {
        const errData = await res.json().catch(() => ({}));
        setErrorModal(errData.error || 'Error al procesar la asistencia.');
      }
    } catch (err) {
      console.error('Error al guardar asistencia:', err);
      setErrorModal('No se pudo conectar con el servidor.');
    } finally {
      setGuardando(false);
    }
  };

  // Eliminar asistencia
  const handleConfirmarEliminar = async () => {
    if (!asistenciaAEliminar) return;
    setEliminando(true);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`/api/no-docente/asistencias/${asistenciaAEliminar._id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        setAsistenciaAEliminar(null);
        setMensaje({ tipo: 'exito', texto: 'Registro de asistencia eliminado correctamente.' });
        fetchAsistencias();
        window.dispatchEvent(new Event(PRECEPTORIA_NOTIF_EVENT));
        window.dispatchEvent(new Event(DIRECTOR_NOTIF_EVENT));
      } else {
        const errData = await res.json().catch(() => ({}));
        setMensaje({ tipo: 'error', texto: errData.error || 'No se pudo eliminar la asistencia.' });
        setAsistenciaAEliminar(null);
      }
    } catch (err) {
      console.error('Error al eliminar asistencia:', err);
      setMensaje({ tipo: 'error', texto: 'Error de conexión al eliminar la asistencia.' });
      setAsistenciaAEliminar(null);
    } finally {
      setEliminando(false);
    }
  };

  // Filtrar personas según tipo seleccionado en modal
  const personasModalFiltradas = personas.filter((p) => p.rol === tipoPersonaModal);

  const asistenciasFiltradas = useMemo(() => {
    const q = normalizarTexto(busqueda).replace(/,/g, ' ');
    const terminos = q.split(/\s+/).filter(Boolean);
    if (terminos.length === 0) return asistencias;

    return asistencias.filter((a) => {
      const pObj =
        typeof a.persona_id === 'object' && a.persona_id
          ? a.persona_id
          : personas.find((p) => p._id === String(a.persona_id)) || null;
      const rolReal = a.tipo_persona || pObj?.rol || '';
      const rolAlias = rolReal === 'Alumno' ? 'estudiante alumnos estudiantes' : rolReal;
      const rn02Item = resolverPesoYTipologiaAsistencia({
        tipologia: a.tipologia,
        estado: a.estado,
        peso_falta: a.peso_falta,
        horario_llegada: a.horario_llegada,
        comentario: a.comentario,
      });
      const texto = normalizarTexto(
        `${pObj?.apellido || ''} ${pObj?.nombre || ''} ${pObj?.dni || ''} ${rolReal} ${rolAlias} ${a.estado || ''} ${rn02Item.tipologia} ${a.inasistenciasRN02?.label || ''} ${a.comentario || ''} ${a.adjunto_nombre || ''}`
      );
      return terminos.every((t) => texto.includes(t));
    });
  }, [asistencias, personas, busqueda]);

  const OPCIONES_ROL: { value: 'Alumno' | 'Docente' | 'No Docente'; label: string }[] = [
    { value: 'Alumno', label: 'Estudiantes' },
    { value: 'Docente', label: 'Docentes' },
    { value: 'No Docente', label: 'No docentes' },
  ];

  const etiquetaRolActual =
    OPCIONES_ROL.find((op) => op.value === filtroTipoPersona)?.label || 'Rol';

  const etiquetaRangoFechas =
    fechaDesde && fechaHasta
      ? fechaDesde === fechaHasta
        ? `la fecha ${fechaDesde}`
        : `el período ${fechaDesde} al ${fechaHasta}`
      : fechaDesde
      ? `desde el ${fechaDesde}`
      : fechaHasta
      ? `hasta el ${fechaHasta}`
      : 'todas las fechas';

  return (
    <div className="p-8 max-w-7xl mx-auto font-sans space-y-6">
      {/* Aviso de Solicitudes de Inasistencia Pendientes para el Director */}
      {esDirector && solicitudesPendientes.length > 0 && (
        <div className="bg-amber-50/80 border border-amber-200 rounded-xl p-5 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-amber-100 border border-amber-200 flex items-center justify-center text-amber-700 shrink-0">
                <Bell className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Solicitudes de Inasistencia Pendientes ({solicitudesPendientes.length})
                </h3>
                <p className="text-xs text-slate-600">
                  Notificaciones enviadas por Docentes y Personal No Docente pendientes de aprobación directiva.
                </p>
              </div>
            </div>
          </div>

          {errorResolucion && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorResolucion}</span>
            </div>
          )}

          <div className="space-y-3">
            {solicitudesPendientes.map((sol) => {
              const estaDesaprobando = desaprobandoId === sol.id;
              const procesando = procesandoSolicitudId === sol.id;

              return (
                <div
                  key={sol.id}
                  className="bg-white rounded-xl border border-amber-200/80 p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-slate-900">
                          {sol.solicitante.apellido}, {sol.solicitante.nombre}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                            sol.solicitante.rol === 'No Docente'
                              ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                              : 'bg-blue-50 text-blue-800 border-blue-200'
                          }`}
                        >
                          {sol.solicitante.rol}
                        </span>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-orange-100 text-orange-800 border border-orange-200">
                          <Clock className="w-3 h-3" />
                          Pendiente
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 mt-1">
                        <span className="font-semibold text-slate-800">Fecha:</span> {sol.fecha} ·{' '}
                        <span className="font-semibold text-slate-800">Motivo:</span> {sol.motivo}
                        {sol.observacion ? ` — ${sol.observacion}` : ''}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {sol.adjunto_data && (
                        <button
                          type="button"
                          onClick={() => descargarConstanciaSolicitud(sol)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-xs font-bold cursor-pointer"
                        >
                          {sol.adjunto_tipo === 'application/pdf' ? (
                            <FileText className="w-3.5 h-3.5" />
                          ) : (
                            <ImageIcon className="w-3.5 h-3.5" />
                          )}
                          <span>Constancia</span>
                          <Download className="w-3 h-3" />
                        </button>
                      )}

                      {!estaDesaprobando && (
                        <>
                          <button
                            type="button"
                            disabled={procesando}
                            onClick={() => {
                              setDesaprobandoId(sol.id);
                              setMotivoRechazo('');
                              setErrorResolucion('');
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold cursor-pointer disabled:opacity-60"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            Desaprobar
                          </button>
                          <button
                            type="button"
                            disabled={procesando}
                            onClick={() => handleResolverSolicitud(sol.id, 'aprobar')}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {procesando ? 'Procesando...' : 'Aprobar'}
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {estaDesaprobando && (
                    <div className="bg-rose-50 border border-rose-200 rounded-lg p-3 space-y-2">
                      <label className="block text-xs font-bold text-rose-900">
                        Indique el motivo de desaprobación <span className="text-rose-600">*</span>
                      </label>
                      <textarea
                        rows={2}
                        value={motivoRechazo}
                        onChange={(e) => setMotivoRechazo(e.target.value)}
                        placeholder="Indique el motivo por el cual se desaprueba esta solicitud..."
                        className="w-full px-3 py-2 text-xs rounded-lg border border-rose-300 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-rose-400"
                      />
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setDesaprobandoId(null);
                            setMotivoRechazo('');
                            setErrorResolucion('');
                          }}
                          className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-slate-700 text-xs font-bold hover:bg-slate-50 cursor-pointer"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          disabled={procesando}
                          onClick={() => handleResolverSolicitud(sol.id, 'desaprobar', motivoRechazo)}
                          className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                        >
                          {procesando ? 'Guardando...' : 'Confirmar Desaprobación'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Contenedor Principal */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        {/* Cabecera con Componente de Calendario (Fecha Desde / Fecha Hasta), Búsqueda y Rol */}
        <div className="p-6 border-b border-slate-100 space-y-3">
          <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
            {/* Selector de Rango de Fechas */}
            <div className="flex flex-wrap items-center gap-2.5 bg-slate-50 p-2.5 rounded-xl border border-slate-200">
              <div className="flex items-center gap-1.5">
                <label htmlFor="asist-fecha-desde" className="text-[11px] font-bold uppercase text-slate-500 pl-1">
                  Desde:
                </label>
                <input
                  id="asist-fecha-desde"
                  type="date"
                  value={fechaDesde}
                  max={fechaHasta || undefined}
                  onChange={(e) => {
                    const val = e.target.value;
                    setFechaDesde(val);
                    setErrorFechas(validarRangoFechas(val, fechaHasta));
                  }}
                  className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20 font-semibold"
                />
              </div>

              <div className="flex items-center gap-1.5">
                <label htmlFor="asist-fecha-hasta" className="text-[11px] font-bold uppercase text-slate-500 pl-1">
                  Hasta:
                </label>
                <input
                  id="asist-fecha-hasta"
                  type="date"
                  value={fechaHasta}
                  min={fechaDesde || undefined}
                  onChange={(e) => {
                    const val = e.target.value;
                    setFechaHasta(val);
                    setErrorFechas(validarRangoFechas(fechaDesde, val));
                  }}
                  className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20 font-semibold"
                />
              </div>

              <div className="inline-flex flex-wrap gap-1">
                <button
                  type="button"
                  onClick={() => handleFechaRelativa(-1)}
                  className="px-2.5 py-1.5 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold rounded-md border border-slate-200 transition-colors cursor-pointer"
                >
                  &larr; Ayer
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const hoy = new Date().toISOString().split('T')[0];
                    setErrorFechas(null);
                    setFechaDesde(hoy);
                    setFechaHasta(hoy);
                  }}
                  className={`px-2.5 py-1.5 text-xs font-bold rounded-md transition-colors cursor-pointer ${
                    fechaDesde === hoyInicial && fechaHasta === hoyInicial
                      ? 'bg-[#1b2a4a] text-white'
                      : 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-200'
                  }`}
                >
                  Hoy
                </button>
                <button
                  type="button"
                  onClick={() => handleFechaRelativa(1)}
                  className="px-2.5 py-1.5 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold rounded-md border border-slate-200 transition-colors cursor-pointer"
                >
                  Mañana &rarr;
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setErrorFechas(null);
                    setFechaDesde('');
                    setFechaHasta('');
                  }}
                  className={`px-2.5 py-1.5 text-xs font-bold rounded-md transition-colors cursor-pointer ${
                    !fechaDesde && !fechaHasta
                      ? 'bg-[#1b2a4a] text-white'
                      : 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-200'
                  }`}
                >
                  Todas
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={handleOpenCrear}
              className="px-5 py-2.5 bg-[#1d3557] hover:bg-[#152741] text-white font-semibold text-sm rounded-lg shadow-2xs transition-colors cursor-pointer flex items-center justify-center gap-2 shrink-0"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v16m8-8H4" />
              </svg>
              + Registrar Asistencia
            </button>
          </div>

          {/* Barra dedicada de Búsqueda y Filtro por Rol */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder="Buscar por DNI, apellido, nombre, rol, estado o comentario..."
                aria-label="Buscar asistencia"
                className="w-full pl-9 pr-9 py-2 border border-slate-300 rounded-lg text-sm text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
              />
              {busqueda && (
                <button
                  type="button"
                  onClick={() => setBusqueda('')}
                  aria-label="Limpiar búsqueda"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Desplegable Rol: solo lista Estudiantes, Docentes y No docentes */}
            <div className="relative sm:w-56 shrink-0" ref={rolDropdownRef}>
              <button
                type="button"
                aria-haspopup="listbox"
                aria-expanded={rolMenuAbierto}
                aria-label="Filtrar por rol"
                onClick={() => setRolMenuAbierto((prev) => !prev)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm text-slate-800 bg-white hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20 flex items-center justify-between gap-2 cursor-pointer"
              >
                <span className={filtroTipoPersona === 'todos' ? 'text-slate-600' : 'font-semibold text-slate-900'}>
                  {etiquetaRolActual}
                </span>
                <span className="inline-flex items-center gap-1">
                  {filtroTipoPersona !== 'todos' && (
                    <span
                      role="button"
                      tabIndex={0}
                      aria-label="Limpiar filtro de rol"
                      onClick={(e) => {
                        e.stopPropagation();
                        setFiltroTipoPersona('todos');
                        setRolMenuAbierto(false);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          e.stopPropagation();
                          setFiltroTipoPersona('todos');
                          setRolMenuAbierto(false);
                        }
                      }}
                      className="p-0.5 rounded hover:bg-slate-200 text-slate-400 hover:text-slate-700"
                    >
                      <X className="w-3.5 h-3.5" />
                    </span>
                  )}
                  <ChevronDown className={`w-4 h-4 text-slate-500 transition-transform ${rolMenuAbierto ? 'rotate-180' : ''}`} />
                </span>
              </button>

              {rolMenuAbierto && (
                <div
                  role="listbox"
                  aria-label="Opciones de rol"
                  className="absolute right-0 left-0 mt-1 bg-white border border-slate-200 rounded-lg shadow-lg z-30 py-1"
                >
                  {OPCIONES_ROL.map((op) => {
                    const seleccionado = filtroTipoPersona === op.value;
                    return (
                      <button
                        key={op.value}
                        type="button"
                        role="option"
                        aria-selected={seleccionado}
                        onClick={() => {
                          setFiltroTipoPersona(seleccionado ? 'todos' : op.value);
                          setRolMenuAbierto(false);
                        }}
                        className={`w-full text-left px-3 py-2 text-sm transition-colors cursor-pointer flex items-center justify-between ${
                          seleccionado
                            ? 'bg-blue-50 text-[#1b2a4a] font-semibold'
                            : 'text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <span>{op.label}</span>
                        {seleccionado && <span className="text-xs text-[#1b2a4a]">✓</span>}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {errorFechas && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorFechas}</span>
            </div>
          )}
          {mensaje && (
            <div
              className={`p-3 rounded-lg border text-xs font-semibold flex items-center justify-between gap-2 ${
                mensaje.tipo === 'exito'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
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
                className="text-current opacity-70 hover:opacity-100 cursor-pointer font-bold px-1"
              >
                ×
              </button>
            </div>
          )}
        </div>

        {/* Tabla de Asistencias con Badges Exactos */}
        <div className="overflow-x-auto">
          {cargando ? (
            <div className="py-12 text-center text-slate-400 text-sm">Cargando control de asistencias...</div>
          ) : asistenciasFiltradas.length === 0 ? (
            <div className="py-12 text-center text-slate-400 text-sm space-y-2">
              <p>
                {busqueda.trim()
                  ? `No se encontraron asistencias que coincidan con "${busqueda.trim()}" para ${etiquetaRangoFechas}.`
                  : `No se registraron asistencias ni ausencias para ${etiquetaRangoFechas}.`}
              </p>
              {(fechaDesde || fechaHasta) && (
                <button
                  type="button"
                  onClick={() => {
                    setErrorFechas(null);
                    setFechaDesde('');
                    setFechaHasta('');
                  }}
                  className="inline-flex items-center px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
                >
                  Ver asistencias de todas las fechas
                </button>
              )}
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-bold uppercase tracking-wider text-slate-500 bg-slate-50/70">
                  <th className="py-3.5 px-4">FECHA</th>
                  <th className="py-3.5 px-4">PERSONA</th>
                  <th className="py-3.5 px-4">ROL</th>
                  <th className="py-3.5 px-4">TIPOLOGÍA / CÓMPUTO</th>
                  <th className="py-3.5 px-4">ACUMULADO RN-02 (L=25)</th>
                  <th className="py-3.5 px-4">COMENTARIO / OBSERVACIÓN</th>
                  <th className="py-3.5 px-4 text-right">ACCIONES</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {asistenciasFiltradas.map((a) => {
                  const pObj = typeof a.persona_id === 'object' ? a.persona_id : null;
                  const rn02Item = resolverPesoYTipologiaAsistencia({
                    tipologia: a.tipologia,
                    estado: a.estado,
                    peso_falta: a.peso_falta,
                    horario_llegada: a.horario_llegada,
                    comentario: a.comentario,
                  });
                  const esPresente = rn02Item.estadoBase === 'Presente';
                  const esTardanza = rn02Item.estadoBase === 'Tardanza';
                  const evalRn02 =
                    a.tipo_persona === 'Alumno'
                      ? a.inasistenciasRN02 || evaluarEstadoInasistenciasRN02(0)
                      : null;

                  return (
                    <tr key={a._id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-4 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                        {formatearFechaTabla(a.fecha)}
                        {a.horario_llegada && (
                          <span className="block text-[10px] text-slate-400">
                            {a.horario_llegada} hs
                          </span>
                        )}
                      </td>
                      <td className="py-4 px-4 font-bold text-slate-900">
                        {pObj ? `${pObj.apellido}, ${pObj.nombre}` : 'Persona N/A'}
                        {pObj?.dni && <span className="block text-xs font-normal text-slate-400 font-mono">DNI: {pObj.dni}</span>}
                      </td>
                      <td className="py-4 px-4 font-medium text-slate-600">
                        <span className="inline-block px-2.5 py-0.5 rounded bg-slate-100 text-slate-700 text-xs font-semibold">
                          {a.tipo_persona || pObj?.rol || 'Alumno'}
                        </span>
                      </td>
                      <td className="py-4 px-4">
                        <div className="flex flex-col items-start gap-1">
                          <span
                            className={`inline-flex items-center px-2.5 py-1 rounded-md text-xs font-bold border ${
                              esPresente
                                ? 'bg-[#d1e7dd] text-[#0f5132] border-[#badbcc]'
                                : esTardanza
                                ? 'bg-amber-50 text-amber-800 border-amber-300'
                                : 'bg-[#f8d7da] text-[#842029] border-[#f5c2c7]'
                            }`}
                          >
                            {rn02Item.tipologia}
                          </span>
                          <span className="text-[11px] font-mono tabular-nums text-slate-500">
                            Peso: {formatearPesoFaltaAr(rn02Item.peso)}
                          </span>
                        </div>
                      </td>
                      <td className="py-4 px-4">
                        {evalRn02 ? (
                          <div className="flex flex-col items-start gap-1">
                            <span
                              className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-[11px] font-bold border ${
                                evalRn02.semaforo === 'verde'
                                  ? 'bg-[#d1e7dd] text-[#0f5132] border-[#badbcc]'
                                  : evalRn02.semaforo === 'amarillo'
                                  ? 'bg-amber-50 text-amber-800 border-amber-300'
                                  : 'bg-[#f8d7da] text-[#842029] border-[#f5c2c7]'
                              }`}
                            >
                              {evalRn02.label}
                            </span>
                            <span className="text-[11px] font-mono tabular-nums text-slate-600">
                              {evalRn02.acumuladoTexto} / {evalRn02.limite} ({evalRn02.porcentajeTexto})
                            </span>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-4 px-4 text-xs text-slate-600 max-w-xs">
                        <div className="truncate">
                          {a.comentario || <span className="italic text-slate-400">Sin observaciones</span>}
                        </div>
                        {a.adjunto_nombre && (
                          a.adjunto_data ? (
                            <button
                              type="button"
                              onClick={() => descargarAdjuntoAsistencia(a)}
                              title={`Descargar ${a.adjunto_nombre}`}
                              className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-[10px] font-semibold cursor-pointer"
                            >
                              {a.adjunto_tipo === 'application/pdf' ? (
                                <FileText className="w-3 h-3" />
                              ) : (
                                <ImageIcon className="w-3 h-3" />
                              )}
                              <span className="truncate max-w-[160px]">{a.adjunto_nombre}</span>
                              <Download className="w-3 h-3" />
                            </button>
                          ) : (
                            <span className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-semibold">
                              <FileText className="w-3 h-3" />
                              {a.adjunto_nombre}
                            </span>
                          )
                        )}
                      </td>
                      <td className="py-4 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            onClick={() => handleOpenEditar(a)}
                            className="px-3 py-1 bg-[#e9ecef] hover:bg-slate-300 text-slate-800 font-semibold text-xs rounded-md transition-colors cursor-pointer border border-slate-300"
                          >
                            Editar
                          </button>
                          <button
                            onClick={() => setAsistenciaAEliminar(a)}
                            className="px-3 py-1 bg-[#dc3545] hover:bg-red-700 text-white font-semibold text-xs rounded-md transition-colors cursor-pointer"
                          >
                            Eliminar
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Modal Registrar / Editar Asistencia */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={modoEdicion ? 'Modificar Registro de Asistencia' : 'Nuevo Registro de Asistencia'}
      >
        <form onSubmit={handleGuardar} className="space-y-4">
          {errorModal && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorModal}</span>
            </div>
          )}
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">
              Categoría de Persona
            </label>
            <select
              value={tipoPersonaModal}
              onChange={(e) => {
                const nuevoTipo = e.target.value as 'Alumno' | 'Docente' | 'No Docente';
                setTipoPersonaModal(nuevoTipo);
                const p = personas.find((x) => x.rol === nuevoTipo);
                setPersonaIdModal(p ? p._id : '');
              }}
              disabled={modoEdicion}
              className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20 disabled:bg-slate-100 disabled:text-slate-500"
            >
              <option value="Alumno">Alumno</option>
              <option value="Docente">Docente</option>
              <option value="No Docente">No Docente</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">
              Seleccionar Persona
            </label>
            <select
              value={personaIdModal}
              onChange={(e) => setPersonaIdModal(e.target.value)}
              disabled={modoEdicion}
              className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20 disabled:bg-slate-100 disabled:text-slate-500"
              required
            >
              <option value="">Seleccione...</option>
              {personasModalFiltradas.map((p) => (
                <option key={p._id} value={p._id}>
                  {p.apellido}, {p.nombre} (DNI: {p.dni})
                </option>
              ))}
            </select>
          </div>

          {tipoPersonaModal === 'Alumno' ? (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">
                    Tipología Reglamentaria (RN-02)
                  </label>
                  <select
                    value={tipologiaModal}
                    onChange={(e) => {
                      const tip = e.target.value as TipologiaAsistenciaRN02;
                      setTipologiaModal(tip);
                      const cfg = TIPOLOGIAS_ASISTENCIA_RN02.find((t) => t.tipologia === tip);
                      if (cfg) setEstadoModal(cfg.estadoBase);
                    }}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20 font-semibold"
                  >
                    {TIPOLOGIAS_ASISTENCIA_RN02.map((t) => (
                      <option key={t.tipologia} value={t.tipologia}>
                        {t.etiquetaCorta}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">
                    Fecha
                  </label>
                  <input
                    type="date"
                    value={fechaModal}
                    onChange={(e) => setFechaModal(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">
                    Horario de Llegada (opcional — auto-calcula tardanza)
                  </label>
                  <input
                    type="time"
                    value={horarioLlegadaModal}
                    onChange={(e) => {
                      const val = e.target.value;
                      setHorarioLlegadaModal(val);
                      if (val && tipologiaModal.startsWith('Tardanza')) {
                        const personaObj = personas.find((p) => p._id === personaIdModal);
                        const sug = sugerirTardanzaPorHorario(val, personaObj?.turno);
                        setTipologiaModal(sug.tipologia);
                        setEstadoModal('Tardanza');
                      }
                    }}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
                  />
                </div>
                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs flex items-center justify-between">
                  <span className="font-semibold text-slate-600">Peso de cómputo:</span>
                  <span className="font-mono font-bold text-[#1b2a4a] tabular-nums">
                    {formatearPesoFaltaAr(
                      TIPOLOGIAS_ASISTENCIA_RN02.find((t) => t.tipologia === tipologiaModal)?.peso ?? 0
                    )}{' '}
                    falta
                  </span>
                </div>
              </div>
              <p className="text-[11px] text-slate-500">
                RN-02 (L=25): Regular &lt; 15 (Verde) · Preventivo 15 a 19,75 (Amarillo) · Alerta Crítica ≥ 20 (Rojo).
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">
                  Estado de Asistencia
                </label>
                <select
                  value={estadoModal}
                  onChange={(e) => setEstadoModal(e.target.value as 'Presente' | 'Ausente' | 'Tardanza')}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20 font-bold"
                >
                  <option value="Presente" className="text-emerald-700 font-bold">
                    Presente
                  </option>
                  <option value="Tardanza" className="text-amber-700 font-bold">
                    Tardanza
                  </option>
                  <option value="Ausente" className="text-rose-700 font-bold">
                    Ausente
                  </option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">
                  Fecha
                </label>
                <input
                  type="date"
                  value={fechaModal}
                  onChange={(e) => setFechaModal(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
                  required
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">
              Comentario / Justificación / Observación
            </label>
            <textarea
              value={comentarioModal}
              onChange={(e) => setComentarioModal(e.target.value)}
              placeholder="Ej: Presentó certificado médico, aviso de retiro anticipado, etc."
              rows={3}
              className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
            />
          </div>

          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide">
              Archivo adjunto / Certificado (opcional — PDF, PNG o JPG)
            </label>
            <input
              type="file"
              accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
              onChange={handleArchivoCertificado}
              className="block w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-[#1b2a4a] file:text-white hover:file:bg-[#243761] cursor-pointer"
            />
            {adjuntoNombreModal && (
              <div className="flex items-center justify-between text-xs bg-white px-2.5 py-1.5 rounded border border-slate-200">
                <span className="font-medium text-blue-700 truncate">{adjuntoNombreModal}</span>
                <button
                  type="button"
                  onClick={() => {
                    setAdjuntoNombreModal('');
                    setAdjuntoTipoModal('');
                    setAdjuntoDataModal('');
                  }}
                  className="text-rose-600 hover:underline font-semibold ml-2 cursor-pointer"
                >
                  Quitar
                </button>
              </div>
            )}
          </div>

          <div className="flex justify-end space-x-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-md transition-colors cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={guardando}
              className="px-4 py-2 bg-[#1d3557] hover:bg-[#152741] text-white text-xs font-semibold rounded-md transition-colors cursor-pointer"
            >
              {guardando ? 'Guardando...' : modoEdicion ? 'Actualizar' : 'Guardar'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Confirmar Eliminación */}
      <Modal
        isOpen={Boolean(asistenciaAEliminar)}
        onClose={() => {
          if (!eliminando) setAsistenciaAEliminar(null);
        }}
        title="Confirmar Eliminación"
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            ¿Confirma eliminar este registro de asistencia
            {asistenciaAEliminar && typeof asistenciaAEliminar.persona_id === 'object' && asistenciaAEliminar.persona_id
              ? ` de ${asistenciaAEliminar.persona_id.apellido}, ${asistenciaAEliminar.persona_id.nombre}`
              : ''}
            ?
          </p>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              disabled={eliminando}
              onClick={() => setAsistenciaAEliminar(null)}
              className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-md transition-colors cursor-pointer disabled:opacity-60"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={eliminando}
              onClick={handleConfirmarEliminar}
              className="px-4 py-2 bg-[#dc3545] hover:bg-red-700 text-white text-xs font-semibold rounded-md transition-colors cursor-pointer disabled:opacity-60"
            >
              {eliminando ? 'Eliminando...' : 'Eliminar'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
