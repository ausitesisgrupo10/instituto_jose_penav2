/**
 * @archivo src/components/DirectorNotificacionesBell.tsx
 * @descripción Campana centralizada de notificaciones directivas en la cabecera:
 * 1. Alertas Tempranas automáticas (Promedio trimestral < 4, Inasistencias RN-02 L=25 [Preventivo 15-19,75 / Crítico >=20], Sanciones > 3).
 * 2. Solicitudes de inasistencia de Docentes y Personal No Docente (Aprobar / Desaprobar).
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bell,
  CheckCircle2,
  XCircle,
  X,
  Clock,
  FileText,
  Image as ImageIcon,
  Download,
  AlertCircle,
  AlertTriangle,
  GraduationCap,
  CalendarX,
  ShieldAlert,
  ArrowRight,
  RefreshCw,
  Search,
  UserX,
} from 'lucide-react';
import { TabType } from './Sidebar.js';
import { ISolicitudBajaLogica } from '../types.js';

export interface SolicitudInasistenciaItem {
  id: string;
  solicitante: {
    id: string;
    nombre: string;
    apellido: string;
    dni: string;
    rol: string;
  };
  fecha: string;
  estado: 'Pendiente' | 'Aprobada' | 'Desaprobada';
  motivo: string;
  observacion: string;
  motivo_rechazo: string;
  revisado_por: string;
  fecha_revision: string;
  adjunto_nombre: string;
  adjunto_tipo: string;
  adjunto_data: string;
  createdAt: string;
}

export type CategoriaAlertaTemprana =
  | 'promedio_desaprobado'
  | 'inasistencias_riesgo'
  | 'sanciones_acumuladas'
  | 'condicionalidad_convivencia';

export interface AlertaTempranaItem {
  id: string;
  categoria: CategoriaAlertaTemprana;
  tituloCategoria: string;
  severidad: 'critica' | 'alta';
  semaforo?: 'verde' | 'amarillo' | 'rojo';
  estadoEtiqueta?: string;
  requiereCitacion?: boolean;
  estadoConvivencia?: 'Regular' | 'Condicional';
  requiereGabinete?: boolean;
  estadoGabinete?: string;
  requiereFirmaTutor?: boolean;
  estadoNotificacionTutor?: string;
  alumnoId: string;
  dni: string;
  apellido: string;
  nombre: string;
  nombreCompleto: string;
  cursoDivision: string;
  turno: string;
  tutorPadre: string;
  trimestre?: number;
  valorPrincipal: string;
  valorNumerico: number;
  umbralTexto: string;
  detalle: string;
  rutaDestino: 'registros' | 'asistencias' | 'abm_alumnos';
}

export interface RespuestaAlertasTempranas {
  totalAlertas: number;
  resumen: {
    promedioDesaprobado: number;
    inasistenciasRiesgo: number;
    inasistenciasPreventivas?: number;
    inasistenciasCriticas?: number;
    sancionesAcumuladas: number;
    condicionalesConvivencia?: number;
    alumnosUnicosEnRiesgo: number;
  };
  generadoEn: string;
  alertas: AlertaTempranaItem[];
}

export const DIRECTOR_NOTIF_EVENT = 'director-notificaciones-updated';
export const DIRECTOR_OPEN_ALERTS_EVENT = 'director-abrir-alertas-tempranas';
export const SOLICITUD_BAJA_EVENT = 'solicitudes-baja-updated';

interface DirectorNotificacionesBellProps {
  onNavigate?: (tab: TabType) => void;
}

export const DirectorNotificacionesBell: React.FC<DirectorNotificacionesBellProps> = ({
  onNavigate,
}) => {
  const [abierto, setAbierto] = useState(false);
  const [pestana, setPestana] = useState<'alertas' | 'bajas' | 'pendientes' | 'historial'>('alertas');
  const [filtroCategoria, setFiltroCategoria] = useState<'todas' | CategoriaAlertaTemprana>('todas');
  const [busquedaAlerta, setBusquedaAlerta] = useState('');

  const [alertasData, setAlertasData] = useState<RespuestaAlertasTempranas>({
    totalAlertas: 0,
    resumen: {
      promedioDesaprobado: 0,
      inasistenciasRiesgo: 0,
      sancionesAcumuladas: 0,
      condicionalesConvivencia: 0,
      alumnosUnicosEnRiesgo: 0,
    },
    generadoEn: '',
    alertas: [],
  });
  const [pendientes, setPendientes] = useState<SolicitudInasistenciaItem[]>([]);
  const [historial, setHistorial] = useState<SolicitudInasistenciaItem[]>([]);
  const [bajasPendientes, setBajasPendientes] = useState<ISolicitudBajaLogica[]>([]);
  const [bajasHistorial, setBajasHistorial] = useState<ISolicitudBajaLogica[]>([]);
  const [rechazandoBajaId, setRechazandoBajaId] = useState<string | null>(null);
  const [motivoRechazoBaja, setMotivoRechazoBaja] = useState('');
  const [procesandoBajaId, setProcesandoBajaId] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);
  const [errorCarga, setErrorCarga] = useState('');

  // Estado para desaprobación de solicitud de inasistencia con motivo obligatorio
  const [desaprobandoId, setDesaprobandoId] = useState<string | null>(null);
  const [motivoRechazo, setMotivoRechazo] = useState('');
  const [errorAccion, setErrorAccion] = useState('');
  const [procesandoId, setProcesandoId] = useState<string | null>(null);

  const cargarNotificaciones = useCallback(async () => {
    try {
      const token = localStorage.getItem('token');
      if (!token) return;
      setErrorCarga('');

      const [resAlertas, resSolicitudes, resBajas] = await Promise.all([
        fetch('/api/director/alertas-tempranas', {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch('/api/director/notificaciones-inasistencias', {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch('/api/solicitudes-baja', {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);

      if (resAlertas.ok) {
        const dataA: RespuestaAlertasTempranas = await resAlertas.json();
        setAlertasData(dataA);
      } else {
        setErrorCarga('No se pudieron actualizar algunas alertas tempranas.');
      }

      if (resSolicitudes.ok) {
        const dataS = await resSolicitudes.json();
        setPendientes(dataS.pendientes || []);
        setHistorial(dataS.historial || []);
      }

      if (resBajas.ok) {
        const dataB = await resBajas.json();
        setBajasPendientes(dataB.pendientes || []);
        setBajasHistorial(dataB.historial || []);
      }
    } catch (err) {
      console.error('Error al cargar notificaciones directivas:', err);
      setErrorCarga('Error de conexión al consultar las notificaciones directivas.');
    }
  }, []);

  useEffect(() => {
    setCargando(true);
    cargarNotificaciones().finally(() => setCargando(false));

    const intervalId = window.setInterval(cargarNotificaciones, 15000);
    const onFocus = () => {
      void cargarNotificaciones();
    };
    const onUpdated = () => {
      void cargarNotificaciones();
    };
    const onOpenAlerts = (ev: Event) => {
      const customEv = ev as CustomEvent<{ categoria?: 'todas' | CategoriaAlertaTemprana }>;
      setPestana('alertas');
      if (customEv.detail?.categoria) {
        setFiltroCategoria(customEv.detail.categoria);
      }
      setAbierto(true);
      void cargarNotificaciones();
    };

    window.addEventListener('focus', onFocus);
    window.addEventListener(DIRECTOR_NOTIF_EVENT, onUpdated);
    window.addEventListener(DIRECTOR_OPEN_ALERTS_EVENT, onOpenAlerts);
    window.addEventListener(SOLICITUD_BAJA_EVENT, onUpdated);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener(DIRECTOR_NOTIF_EVENT, onUpdated);
      window.removeEventListener(DIRECTOR_OPEN_ALERTS_EVENT, onOpenAlerts);
      window.removeEventListener(SOLICITUD_BAJA_EVENT, onUpdated);
    };
  }, [cargarNotificaciones]);

  const alertasFiltradas = useMemo(() => {
    const q = busquedaAlerta.trim().toLowerCase();
    return alertasData.alertas.filter((a) => {
      if (filtroCategoria !== 'todas' && a.categoria !== filtroCategoria) return false;
      if (!q) return true;
      return (
        a.nombreCompleto.toLowerCase().includes(q) ||
        a.dni.toLowerCase().includes(q) ||
        a.cursoDivision.toLowerCase().includes(q) ||
        a.detalle.toLowerCase().includes(q)
      );
    });
  }, [alertasData.alertas, filtroCategoria, busquedaAlerta]);

  const handleResolverBaja = async (
    id: string,
    accion: 'aprobar' | 'rechazar',
    motivo?: string
  ) => {
    setErrorAccion('');
    if (accion === 'rechazar' && (!motivo || motivo.trim() === '')) {
      setErrorAccion('Debe indicar el motivo de rechazo para la solicitud de baja.');
      return;
    }

    setProcesandoBajaId(id);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`/api/solicitudes-baja/${id}/resolver`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          accion,
          motivo_rechazo: accion === 'rechazar' ? motivo?.trim() : '',
        }),
      });

      if (res.ok) {
        setRechazandoBajaId(null);
        setMotivoRechazoBaja('');
        await cargarNotificaciones();
        window.dispatchEvent(new Event(DIRECTOR_NOTIF_EVENT));
        window.dispatchEvent(new Event(SOLICITUD_BAJA_EVENT));
      } else {
        const err = await res.json().catch(() => ({}));
        setErrorAccion(err.error || 'No se pudo resolver la solicitud de baja lógica.');
      }
    } catch {
      setErrorAccion('Error de conexión con el servidor.');
    } finally {
      setProcesandoBajaId(null);
    }
  };

  const handleResolver = async (
    id: string,
    accion: 'aprobar' | 'desaprobar',
    motivo?: string
  ) => {
    setErrorAccion('');
    if (accion === 'desaprobar' && (!motivo || motivo.trim() === '')) {
      setErrorAccion('Debe indicar el motivo de desaprobación.');
      return;
    }

    setProcesandoId(id);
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
        await cargarNotificaciones();
        window.dispatchEvent(new Event(DIRECTOR_NOTIF_EVENT));
      } else {
        const err = await res.json().catch(() => ({}));
        setErrorAccion(err.error || 'No se pudo procesar la solicitud.');
      }
    } catch {
      setErrorAccion('Error de conexión con el servidor.');
    } finally {
      setProcesandoId(null);
    }
  };

  const descargarConstancia = (item: SolicitudInasistenciaItem) => {
    if (!item.adjunto_data) return;
    const link = document.createElement('a');
    link.href = item.adjunto_data;
    link.download = item.adjunto_nombre || `constancia_${item.fecha}.pdf`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const irAModuloAlerta = (ruta: TabType) => {
    if (onNavigate) {
      onNavigate(ruta);
    }
    setAbierto(false);
  };

  const cantidadPendientes = pendientes.length;
  const cantidadBajasPendientes = bajasPendientes.length;
  const totalAlertas = alertasData.totalAlertas;
  const totalGeneral = totalAlertas + cantidadPendientes + cantidadBajasPendientes;

  const getIconoCategoria = (cat: CategoriaAlertaTemprana) => {
    if (cat === 'promedio_desaprobado') return GraduationCap;
    if (cat === 'inasistencias_riesgo') return CalendarX;
    return ShieldAlert;
  };

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setAbierto(true);
          void cargarNotificaciones();
        }}
        className="relative inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition-colors cursor-pointer shadow-2xs whitespace-nowrap shrink-0"
        title="Alertas tempranas y notificaciones directivas"
      >
        <Bell className={`w-4 h-4 ${totalGeneral > 0 ? 'text-[#a4161a]' : 'text-slate-500'}`} />
        <span className="hidden md:inline">Alertas y Notificaciones</span>
        {totalGeneral > 0 && (
          <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-md bg-[#a4161a] text-white text-[10px] font-extrabold tabular-nums">
            {totalGeneral}
          </span>
        )}
      </button>

      {abierto && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
          onClick={() => setAbierto(false)}
        >
          <div
            className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Cabecera */}
            <div className="px-6 py-4 bg-[#1b2a4a] text-white flex items-center justify-between gap-4 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-white/10 flex items-center justify-center shrink-0">
                  <Bell className="w-5 h-5 text-amber-300" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-base font-bold leading-tight truncate">
                    Centro de Alertas Tempranas y Notificaciones Directivas
                  </h3>
                  <p className="text-xs text-slate-200 mt-0.5 truncate">
                    Detección automática de riesgo académico, inasistencias RN-02, sanciones, condicionalidad (RN-03) y solicitudes
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void cargarNotificaciones()}
                  title="Actualizar alertas"
                  className="p-2 rounded-lg text-white/80 hover:text-white hover:bg-white/10 cursor-pointer"
                >
                  <RefreshCw className={`w-4 h-4 ${cargando ? 'animate-spin' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={() => setAbierto(false)}
                  className="p-2 rounded-lg text-white/80 hover:text-white hover:bg-white/10 cursor-pointer"
                  aria-label="Cerrar notificaciones"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Pestañas principales */}
            <div className="px-6 pt-3 border-b border-slate-200 flex flex-wrap items-center gap-5 bg-slate-50 shrink-0">
              <button
                type="button"
                onClick={() => setPestana('alertas')}
                className={`pb-2.5 text-xs font-bold border-b-2 transition-colors cursor-pointer flex items-center gap-2 whitespace-nowrap ${
                  pestana === 'alertas'
                    ? 'border-[#1b2a4a] text-[#1b2a4a]'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <AlertTriangle className="w-3.5 h-3.5 text-[#a4161a]" />
                <span>Alertas Tempranas</span>
                <span className="px-2 py-0.5 rounded bg-rose-100 text-[#842029] text-[10px] font-extrabold tabular-nums">
                  {totalAlertas}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setPestana('bajas')}
                className={`pb-2.5 text-xs font-bold border-b-2 transition-colors cursor-pointer flex items-center gap-2 whitespace-nowrap ${
                  pestana === 'bajas'
                    ? 'border-[#1b2a4a] text-[#1b2a4a]'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <UserX className="w-3.5 h-3.5 text-rose-700" />
                <span>Solicitudes de Baja</span>
                <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-800 text-[10px] font-extrabold tabular-nums">
                  {cantidadBajasPendientes}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setPestana('pendientes')}
                className={`pb-2.5 text-xs font-bold border-b-2 transition-colors cursor-pointer flex items-center gap-2 whitespace-nowrap ${
                  pestana === 'pendientes'
                    ? 'border-[#1b2a4a] text-[#1b2a4a]'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <span>Solicitudes de Inasistencia</span>
                <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-extrabold tabular-nums">
                  {cantidadPendientes}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setPestana('historial')}
                className={`pb-2.5 text-xs font-bold border-b-2 transition-colors cursor-pointer flex items-center gap-2 whitespace-nowrap ${
                  pestana === 'historial'
                    ? 'border-[#1b2a4a] text-[#1b2a4a]'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <span>Historial Resuelto</span>
                <span className="px-2 py-0.5 rounded bg-slate-200 text-slate-700 text-[10px] font-bold tabular-nums">
                  {historial.length + bajasHistorial.length}
                </span>
              </button>
            </div>

            {/* Contenido */}
            <div className="p-6 overflow-y-auto flex-1 space-y-4">
              {errorCarga && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{errorCarga}</span>
                </div>
              )}

              {errorAccion && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{errorAccion}</span>
                </div>
              )}

              {cargando ? (
                <div className="py-10 text-center text-slate-400 text-xs">
                  Analizando indicadores y notificaciones directivas...
                </div>
              ) : pestana === 'alertas' ? (
                <div className="space-y-4">
                  {/* Barra de filtros por categoría + buscador */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200">
                    <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
                      <button
                        type="button"
                        onClick={() => setFiltroCategoria('todas')}
                        className={`px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                          filtroCategoria === 'todas'
                            ? 'bg-white text-[#1b2a4a] shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Todas ({alertasData.totalAlertas})
                      </button>
                      <button
                        type="button"
                        onClick={() => setFiltroCategoria('promedio_desaprobado')}
                        className={`px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                          filtroCategoria === 'promedio_desaprobado'
                            ? 'bg-white text-[#a4161a] shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Promedio &lt; 4 ({alertasData.resumen.promedioDesaprobado})
                      </button>
                      <button
                        type="button"
                        onClick={() => setFiltroCategoria('inasistencias_riesgo')}
                        className={`px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                          filtroCategoria === 'inasistencias_riesgo'
                            ? 'bg-white text-[#a4161a] shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Inasistencias RN-02 ≥ 15 ({alertasData.resumen.inasistenciasRiesgo})
                      </button>
                      <button
                        type="button"
                        onClick={() => setFiltroCategoria('sanciones_acumuladas')}
                        className={`px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                          filtroCategoria === 'sanciones_acumuladas'
                            ? 'bg-white text-amber-800 shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Sanciones &gt; 3 ({alertasData.resumen.sancionesAcumuladas})
                      </button>
                      <button
                        type="button"
                        onClick={() => setFiltroCategoria('condicionalidad_convivencia')}
                        className={`px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                          filtroCategoria === 'condicionalidad_convivencia'
                            ? 'bg-white text-[#842029] shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Condicional AEC ({alertasData.resumen.condicionalesConvivencia ?? 0})
                      </button>
                    </div>

                    <div className="relative sm:w-56">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={busquedaAlerta}
                        onChange={(e) => setBusquedaAlerta(e.target.value)}
                        placeholder="Filtrar alumno o DNI..."
                        className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
                      />
                    </div>
                  </div>

                  {alertasFiltradas.length === 0 ? (
                    <div className="py-10 text-center space-y-2">
                      <CheckCircle2 className="w-9 h-9 text-emerald-600 mx-auto" />
                      <p className="text-sm font-bold text-slate-800">
                        Sin alertas activas en esta categoría
                      </p>
                      <p className="text-xs text-slate-500">
                        Ningún estudiante supera actualmente los umbrales de riesgo seleccionados.
                      </p>
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
                      {alertasFiltradas.map((alerta) => {
                        const IconCat = getIconoCategoria(alerta.categoria);
                        const esCritica = alerta.semaforo === 'rojo' || alerta.severidad === 'critica';

                        return (
                          <div
                            key={alerta.id}
                            className="p-4 bg-white hover:bg-slate-50/70 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                          >
                            <div className="space-y-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border text-[11px] font-bold ${
                                    esCritica
                                      ? 'bg-[#f8d7da] text-[#842029] border-[#f5c2c7]'
                                      : 'bg-amber-50 text-amber-800 border-amber-300'
                                  }`}
                                >
                                  <IconCat className="w-3.5 h-3.5 shrink-0" />
                                  <span>{alerta.estadoEtiqueta || (esCritica ? 'Alerta Crítica' : 'Preventivo')}</span>
                                </span>
                                <span className="text-xs font-bold text-slate-700">
                                  {alerta.tituloCategoria}
                                </span>
                                <span className="text-slate-300" aria-hidden="true">
                                  ·
                                </span>
                                <span className="text-xs font-medium text-slate-500">
                                  {alerta.umbralTexto}
                                </span>
                              </div>

                              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                                <span className="text-sm font-bold text-[#1b2a4a]">
                                  {alerta.nombreCompleto}
                                </span>
                                <span className="text-xs font-mono tabular-nums text-slate-600">
                                  DNI {alerta.dni}
                                </span>
                                <span className="text-slate-300" aria-hidden="true">
                                  ·
                                </span>
                                <span className="text-xs text-slate-600">
                                  {alerta.cursoDivision} ({alerta.turno})
                                </span>
                              </div>

                              <p className="text-xs text-slate-500">
                                Tutor: <span className="font-medium text-slate-700">{alerta.tutorPadre}</span>
                                {' · '}
                                {alerta.detalle}
                              </p>
                              {alerta.categoria === 'condicionalidad_convivencia' && (
                                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                                  <span className="inline-flex items-center px-2 py-0.5 rounded border bg-[#f8d7da]/70 text-[#842029] border-[#f5c2c7] text-[10px] font-bold">
                                    Convivencia: {alerta.estadoConvivencia || 'Condicional'}
                                  </span>
                                  <span
                                    className={`inline-flex items-center px-2 py-0.5 rounded border text-[10px] font-bold ${
                                      alerta.estadoGabinete === 'Intervención completada'
                                        ? 'bg-[#d1e7dd] text-[#0f5132] border-[#badbcc]'
                                        : 'bg-amber-50 text-amber-800 border-amber-300'
                                    }`}
                                  >
                                    Gabinete: {alerta.estadoGabinete || 'Pendiente de intervención'}
                                  </span>
                                  <span
                                    className={`inline-flex items-center px-2 py-0.5 rounded border text-[10px] font-bold ${
                                      alerta.estadoNotificacionTutor === 'Firmada / Acuse de Recibo'
                                        ? 'bg-[#d1e7dd] text-[#0f5132] border-[#badbcc]'
                                        : 'bg-rose-50 text-rose-800 border-rose-200'
                                    }`}
                                  >
                                    Firma Tutor: {alerta.estadoNotificacionTutor || 'Pendiente firma'}
                                  </span>
                                </div>
                              )}
                            </div>

                            <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0">
                              <span
                                className={`inline-flex items-center px-2.5 py-1 rounded-md border text-xs font-extrabold tabular-nums whitespace-nowrap ${
                                  esCritica
                                    ? 'bg-[#f8d7da] text-[#842029] border-[#f5c2c7]'
                                    : 'bg-amber-50 text-amber-800 border-amber-300'
                                }`}
                              >
                                {alerta.valorPrincipal}
                              </span>

                              {onNavigate && (
                                <button
                                  type="button"
                                  onClick={() => irAModuloAlerta(alerta.rutaDestino)}
                                  className="inline-flex items-center gap-1 text-xs font-bold text-[#003566] hover:underline cursor-pointer whitespace-nowrap"
                                >
                                  <span>
                                    {alerta.rutaDestino === 'asistencias'
                                      ? 'Ir a Asistencias'
                                      : alerta.rutaDestino === 'abm_alumnos'
                                      ? 'Ir a Alumnos'
                                      : alerta.categoria === 'condicionalidad_convivencia' ||
                                          alerta.categoria === 'sanciones_acumuladas'
                                      ? 'Ir a Registros y Sanciones'
                                      : 'Ir a Calificaciones'}
                                  </span>
                                  <ArrowRight className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : pestana === 'bajas' ? (
                bajasPendientes.length === 0 ? (
                  <div className="py-12 text-center space-y-2">
                    <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto" />
                    <p className="text-sm font-bold text-slate-700">
                      No hay solicitudes de baja lógica pendientes
                    </p>
                    <p className="text-xs text-slate-500">
                      Cuando el rol No Docente solicite una baja lógica (alumnos, personal o registros),
                      aparecerá aquí para su confirmación exclusiva como Director.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {bajasPendientes.map((item) => {
                      const estaRechazando = rechazandoBajaId === item._id;
                      const procesando = procesandoBajaId === item._id;
                      return (
                        <div
                          key={item._id}
                          className="rounded-xl border border-rose-200 bg-rose-50/40 p-4 space-y-3"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="px-2 py-0.5 rounded bg-[#1b2a4a] text-white text-[10px] font-bold uppercase">
                                  {item.objetivo_tipo}
                                </span>
                                <span className="text-sm font-bold text-slate-900">
                                  {item.objetivo_apellido}, {item.objetivo_nombre}
                                </span>
                                <span className="text-xs font-mono text-slate-600 tabular-nums">
                                  DNI {item.objetivo_dni}
                                </span>
                              </div>
                              <p className="text-xs text-slate-600 mt-1">
                                Solicitado por:{' '}
                                <strong className="text-slate-800">
                                  {item.solicitante_apellido}, {item.solicitante_nombre}
                                </strong>{' '}
                                (DNI {item.solicitante_dni} · {item.solicitante_rol})
                              </p>
                              {item.objetivo_detalle && (
                                <p className="text-[11px] text-slate-500 mt-0.5">
                                  Detalle: {item.objetivo_detalle}
                                  {item.ticket_solicitud ? ` · Ticket: ${item.ticket_solicitud}` : ''}
                                </p>
                              )}
                            </div>
                            <span className="text-[11px] text-slate-500 tabular-nums">
                              {item.createdAt ? new Date(item.createdAt).toLocaleString('es-AR') : ''}
                            </span>
                          </div>

                          <div className="bg-white rounded-lg border border-slate-200 p-3 text-xs">
                            <span className="font-bold text-slate-900">Motivo de la baja:</span>{' '}
                            <span className="text-slate-700">{item.motivo}</span>
                          </div>

                          {estaRechazando ? (
                            <div className="bg-rose-50 border border-rose-200 rounded-lg p-3 space-y-2.5">
                              <label className="block text-xs font-bold text-rose-900">
                                Motivo del rechazo <span className="text-rose-600">*</span>
                              </label>
                              <textarea
                                rows={2}
                                value={motivoRechazoBaja}
                                onChange={(e) => setMotivoRechazoBaja(e.target.value)}
                                placeholder="Indique por qué se rechaza la solicitud de baja lógica..."
                                className="w-full px-3 py-2 text-xs rounded-lg border border-rose-300 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-rose-400"
                              />
                              <div className="flex items-center justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRechazandoBajaId(null);
                                    setMotivoRechazoBaja('');
                                    setErrorAccion('');
                                  }}
                                  className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-slate-700 text-xs font-bold hover:bg-slate-50 cursor-pointer"
                                >
                                  Cancelar
                                </button>
                                <button
                                  type="button"
                                  disabled={procesando}
                                  onClick={() =>
                                    void handleResolverBaja(item._id, 'rechazar', motivoRechazoBaja)
                                  }
                                  className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                                >
                                  {procesando ? 'Guardando...' : 'Confirmar Rechazo'}
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex items-center justify-end gap-2 pt-1">
                              <button
                                type="button"
                                disabled={procesando}
                                onClick={() => {
                                  setRechazandoBajaId(item._id);
                                  setMotivoRechazoBaja('');
                                  setErrorAccion('');
                                }}
                                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-white hover:bg-rose-50 text-rose-700 border border-rose-300 text-xs font-bold transition-colors cursor-pointer disabled:opacity-60"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                Rechazar
                              </button>
                              <button
                                type="button"
                                disabled={procesando}
                                onClick={() => void handleResolverBaja(item._id, 'aprobar')}
                                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#a4161a] hover:bg-[#841215] text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-60 shadow-2xs"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                {procesando ? 'Confirmando...' : 'Confirmar Baja Lógica'}
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )
              ) : pestana === 'pendientes' ? (
                pendientes.length === 0 ? (
                  <div className="py-12 text-center space-y-2">
                    <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto" />
                    <p className="text-sm font-bold text-slate-700">
                      No hay solicitudes pendientes
                    </p>
                    <p className="text-xs text-slate-500">
                      Cuando un Docente o Personal No Docente cargue una solicitud de inasistencia,
                      aparecerá aquí para su aprobación o desaprobación.
                    </p>
                  </div>
                ) : (
                  pendientes.map((item) => {
                    const estaDesaprobando = desaprobandoId === item.id;
                    const procesando = procesandoId === item.id;

                    return (
                      <div
                        key={item.id}
                        className="rounded-xl border border-amber-200 bg-amber-50/40 p-4 space-y-3"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-bold text-slate-900">
                                {item.solicitante.apellido}, {item.solicitante.nombre}
                              </span>
                              <span className="text-xs text-slate-500">
                                {item.solicitante.rol}
                              </span>
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                                <Clock className="w-3 h-3" />
                                Pendiente
                              </span>
                            </div>
                            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                              DNI: <strong className="text-slate-700">{item.solicitante.dni}</strong> · Fecha de inasistencia:{' '}
                              <strong className="text-slate-800">{item.fecha}</strong>
                            </p>
                          </div>

                          {item.adjunto_data && (
                            <button
                              type="button"
                              onClick={() => descargarConstancia(item)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white hover:bg-blue-50 text-blue-700 border border-blue-200 text-xs font-bold cursor-pointer"
                            >
                              {item.adjunto_tipo === 'application/pdf' ? (
                                <FileText className="w-3.5 h-3.5" />
                              ) : (
                                <ImageIcon className="w-3.5 h-3.5" />
                              )}
                              <span className="max-w-[140px] truncate">
                                {item.adjunto_nombre || 'Constancia'}
                              </span>
                              <Download className="w-3 h-3" />
                            </button>
                          )}
                        </div>

                        <div className="bg-white rounded-lg border border-slate-200/80 p-3 text-xs space-y-1">
                          <p className="text-slate-700">
                            <span className="font-bold text-slate-900">Motivo:</span> {item.motivo}
                          </p>
                          {item.observacion && (
                            <p className="text-slate-600">
                              <span className="font-bold text-slate-800">Observación:</span>{' '}
                              {item.observacion}
                            </p>
                          )}
                        </div>

                        {estaDesaprobando ? (
                          <div className="bg-rose-50 border border-rose-200 rounded-lg p-3 space-y-2.5">
                            <label className="block text-xs font-bold text-rose-900">
                              Indique el motivo de desaprobación <span className="text-rose-600">*</span>
                            </label>
                            <textarea
                              rows={2}
                              value={motivoRechazo}
                              onChange={(e) => setMotivoRechazo(e.target.value)}
                              placeholder="Ej: Falta presentar certificado médico oficial, superposición con mesa de examen..."
                              className="w-full px-3 py-2 text-xs rounded-lg border border-rose-300 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-rose-400"
                            />
                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setDesaprobandoId(null);
                                  setMotivoRechazo('');
                                  setErrorAccion('');
                                }}
                                className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-slate-700 text-xs font-bold hover:bg-slate-50 cursor-pointer"
                              >
                                Cancelar
                              </button>
                              <button
                                type="button"
                                disabled={procesando}
                                onClick={() => void handleResolver(item.id, 'desaprobar', motivoRechazo)}
                                className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                              >
                                {procesando ? 'Guardando...' : 'Confirmar Desaprobación'}
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-center justify-end gap-2 pt-1">
                            <button
                              type="button"
                              disabled={procesando}
                              onClick={() => {
                                setDesaprobandoId(item.id);
                                setMotivoRechazo('');
                                setErrorAccion('');
                              }}
                              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold transition-colors cursor-pointer disabled:opacity-60"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              Desaprobar
                            </button>
                            <button
                              type="button"
                              disabled={procesando}
                              onClick={() => void handleResolver(item.id, 'aprobar')}
                              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-60 shadow-2xs"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              {procesando ? 'Procesando...' : 'Aprobar'}
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })
                )
              ) : historial.length === 0 && bajasHistorial.length === 0 ? (
                <div className="py-12 text-center text-slate-400 text-xs">
                  Aún no hay solicitudes resueltas en el historial.
                </div>
              ) : (
                <div className="space-y-3">
                  {bajasHistorial.map((b) => (
                    <div
                      key={b._id}
                      className="rounded-xl border border-slate-200 bg-white p-4 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-300 text-[10px] font-bold uppercase text-slate-700">
                            Baja · {b.objetivo_tipo}
                          </span>
                          <span className="text-sm font-bold text-slate-900">
                            {b.objetivo_apellido}, {b.objetivo_nombre} (DNI {b.objetivo_dni})
                          </span>
                        </div>
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded text-xs font-bold border ${
                            b.estado === 'Aprobada'
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : 'bg-rose-50 text-rose-800 border-rose-200'
                          }`}
                        >
                          {b.estado === 'Aprobada' ? (
                            <CheckCircle2 className="w-3 h-3" />
                          ) : (
                            <XCircle className="w-3 h-3" />
                          )}
                          {b.estado}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600">
                        <strong className="text-slate-800">Solicitante:</strong>{' '}
                        {b.solicitante_apellido}, {b.solicitante_nombre} ·{' '}
                        <strong className="text-slate-800">Motivo:</strong> {b.motivo}
                      </p>
                      {b.estado === 'Rechazada' && b.motivo_rechazo && (
                        <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
                          <span className="font-bold">Motivo de rechazo:</span> {b.motivo_rechazo}
                        </div>
                      )}
                    </div>
                  ))}
                  {historial.map((item) => (
                    <div
                      key={item.id}
                      className="rounded-xl border border-slate-200 bg-white p-4 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-slate-900">
                            {item.solicitante.apellido}, {item.solicitante.nombre}
                          </span>
                          <span className="text-xs text-slate-500">
                            {item.solicitante.rol}
                          </span>
                        </div>
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded text-xs font-bold border ${
                            item.estado === 'Aprobada'
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : 'bg-rose-50 text-rose-800 border-rose-200'
                          }`}
                        >
                          {item.estado === 'Aprobada' ? (
                            <CheckCircle2 className="w-3 h-3" />
                          ) : (
                            <XCircle className="w-3 h-3" />
                          )}
                          {item.estado}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600">
                        <strong className="text-slate-800">Fecha:</strong> {item.fecha} ·{' '}
                        <strong className="text-slate-800">Motivo:</strong> {item.motivo}
                      </p>
                      {item.estado === 'Desaprobada' && item.motivo_rechazo && (
                        <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
                          <span className="font-bold">Motivo de desaprobación:</span>{' '}
                          {item.motivo_rechazo}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
