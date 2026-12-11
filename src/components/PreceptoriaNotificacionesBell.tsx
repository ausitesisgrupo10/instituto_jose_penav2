/**
 * @archivo src/components/PreceptoriaNotificacionesBell.tsx
 * @descripción Campana de Alertas RN-02 para el rol No Docente (Preceptoría):
 * Muestra alumnos en Alerta Preventiva (15–19,75 faltas · Amarillo) y Alerta Crítica (>= 20 faltas · Rojo)
 * sobre el límite reglamentario anual L = 25.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  CalendarX,
  CheckCircle2,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { TabType } from './Sidebar.js';
import {
  AlertaTempranaItem,
  DIRECTOR_NOTIF_EVENT,
} from './DirectorNotificacionesBell.js';

export const PRECEPTORIA_NOTIF_EVENT = 'preceptoria-notificaciones-updated';

interface RespuestaAlertasPreceptoria {
  total: number;
  preventivas: number;
  criticas: number;
  limiteAnual: number;
  umbralPreventivo: number;
  umbralCritico: number;
  generadoEn: string;
  alertas: AlertaTempranaItem[];
}

interface PreceptoriaNotificacionesBellProps {
  onNavigate?: (tab: TabType) => void;
}

export const PreceptoriaNotificacionesBell: React.FC<PreceptoriaNotificacionesBellProps> = ({
  onNavigate,
}) => {
  const [abierto, setAbierto] = useState(false);
  const [filtroSemaforo, setFiltroSemaforo] = useState<'todas' | 'critica' | 'preventiva'>('todas');
  const [busqueda, setBusqueda] = useState('');
  const [cargando, setCargando] = useState(false);
  const [errorCarga, setErrorCarga] = useState('');
  const [data, setData] = useState<RespuestaAlertasPreceptoria>({
    total: 0,
    preventivas: 0,
    criticas: 0,
    limiteAnual: 25,
    umbralPreventivo: 15,
    umbralCritico: 20,
    generadoEn: '',
    alertas: [],
  });

  const cargarAlertas = useCallback(async () => {
    try {
      const token = localStorage.getItem('token');
      if (!token) return;
      setErrorCarga('');
      const res = await fetch('/api/no-docente/alertas-rn02', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const json: RespuestaAlertasPreceptoria = await res.json();
        setData({
          total: Number(json.total || 0),
          preventivas: Number(json.preventivas || 0),
          criticas: Number(json.criticas || 0),
          limiteAnual: Number(json.limiteAnual || 25),
          umbralPreventivo: Number(json.umbralPreventivo || 15),
          umbralCritico: Number(json.umbralCritico || 20),
          generadoEn: json.generadoEn || '',
          alertas: Array.isArray(json.alertas) ? json.alertas : [],
        });
      } else {
        setErrorCarga('No se pudieron cargar las alertas de inasistencias RN-02.');
      }
    } catch (err) {
      console.error('Error al cargar alertas RN-02 de preceptoría:', err);
      setErrorCarga('Error de conexión al consultar alertas RN-02.');
    }
  }, []);

  useEffect(() => {
    setCargando(true);
    void cargarAlertas().finally(() => setCargando(false));

    const intervalId = window.setInterval(cargarAlertas, 15000);
    const onFocus = () => {
      void cargarAlertas();
    };
    const onUpdated = () => {
      void cargarAlertas();
    };

    window.addEventListener('focus', onFocus);
    window.addEventListener(PRECEPTORIA_NOTIF_EVENT, onUpdated);
    window.addEventListener(DIRECTOR_NOTIF_EVENT, onUpdated);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener(PRECEPTORIA_NOTIF_EVENT, onUpdated);
      window.removeEventListener(DIRECTOR_NOTIF_EVENT, onUpdated);
    };
  }, [cargarAlertas]);

  const alertasFiltradas = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return data.alertas.filter((a) => {
      const esCritica = a.semaforo === 'rojo' || a.severidad === 'critica';
      if (filtroSemaforo === 'critica' && !esCritica) return false;
      if (filtroSemaforo === 'preventiva' && esCritica) return false;
      if (!q) return true;
      return (
        a.nombreCompleto.toLowerCase().includes(q) ||
        a.dni.toLowerCase().includes(q) ||
        a.cursoDivision.toLowerCase().includes(q) ||
        a.detalle.toLowerCase().includes(q)
      );
    });
  }, [data.alertas, filtroSemaforo, busqueda]);

  const irAAsistencias = () => {
    if (onNavigate) {
      onNavigate('asistencias');
    }
    setAbierto(false);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setAbierto(true);
          void cargarAlertas();
        }}
        className="relative inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition-colors cursor-pointer shadow-2xs whitespace-nowrap shrink-0"
        title="Alertas RN-02 de inasistencias para Preceptoría"
      >
        <Bell
          className={`w-4 h-4 ${
            data.criticas > 0
              ? 'text-[#a4161a]'
              : data.preventivas > 0
              ? 'text-amber-600'
              : 'text-slate-500'
          }`}
        />
        <span className="hidden md:inline">Alertas RN-02</span>
        {data.total > 0 && (
          <span
            className={`inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-md text-white text-[10px] font-extrabold tabular-nums ${
              data.criticas > 0 ? 'bg-[#a4161a]' : 'bg-amber-600'
            }`}
          >
            {data.total}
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
            <div className="px-6 py-4 bg-[#18243b] text-white flex items-center justify-between gap-4 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-white/10 flex items-center justify-center shrink-0">
                  <CalendarX className="w-5 h-5 text-amber-300" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-base font-bold leading-tight truncate">
                    Alertas RN-02 — Preceptoría y Riesgo de Condición Libre
                  </h3>
                  <p className="text-xs text-slate-200 mt-0.5 truncate">
                    Límite reglamentario anual L = {data.limiteAnual} · Regular &lt; 15 · Preventivo 15–19,75 · Crítico ≥ 20
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void cargarAlertas()}
                  title="Actualizar alertas"
                  className="p-2 rounded-lg text-white/80 hover:text-white hover:bg-white/10 cursor-pointer"
                >
                  <RefreshCw className={`w-4 h-4 ${cargando ? 'animate-spin' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={() => setAbierto(false)}
                  className="p-2 rounded-lg text-white/80 hover:text-white hover:bg-white/10 cursor-pointer"
                  aria-label="Cerrar alertas de preceptoría"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Leyenda de semáforos + filtros */}
            <div className="px-6 py-3 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
              <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
                <button
                  type="button"
                  onClick={() => setFiltroSemaforo('todas')}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    filtroSemaforo === 'todas'
                      ? 'bg-white text-[#1b2a4a] shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Todas ({data.total})
                </button>
                <button
                  type="button"
                  onClick={() => setFiltroSemaforo('critica')}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    filtroSemaforo === 'critica'
                      ? 'bg-white text-[#842029] shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Alerta Crítica ≥ 20 ({data.criticas})
                </button>
                <button
                  type="button"
                  onClick={() => setFiltroSemaforo('preventiva')}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    filtroSemaforo === 'preventiva'
                      ? 'bg-white text-amber-800 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Preventivo 15–19,75 ({data.preventivas})
                </button>
              </div>

              <div className="relative sm:w-56">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={busqueda}
                  onChange={(e) => setBusqueda(e.target.value)}
                  placeholder="Filtrar alumno o DNI..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
                />
              </div>
            </div>

            {/* Contenido */}
            <div className="p-6 overflow-y-auto flex-1 space-y-4">
              {errorCarga && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-[#842029] text-xs font-semibold">
                  {errorCarga}
                </div>
              )}

              {cargando ? (
                <div className="py-10 text-center text-slate-400 text-xs">
                  Consultando acumulado reglamentario RN-02...
                </div>
              ) : alertasFiltradas.length === 0 ? (
                <div className="py-10 text-center space-y-2">
                  <CheckCircle2 className="w-9 h-9 text-[#0f5132] mx-auto" />
                  <p className="text-sm font-bold text-slate-800">
                    Sin alumnos en alerta preventiva o crítica
                  </p>
                  <p className="text-xs text-slate-500">
                    Todos los estudiantes activos se encuentran en estado Regular (&lt; 15 faltas sobre L=25).
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
                  {alertasFiltradas.map((alerta) => {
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
                              <AlertTriangle className="w-3 h-3 shrink-0" />
                              <span>{esCritica ? 'Alerta Crítica' : 'Preventivo'}</span>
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

                          <p className="text-xs text-slate-600">
                            Tutor: <span className="font-semibold text-slate-800">{alerta.tutorPadre}</span>
                            {' · '}
                            {alerta.detalle}
                          </p>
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
                              onClick={irAAsistencias}
                              className="inline-flex items-center gap-1 text-xs font-bold text-[#003566] hover:underline cursor-pointer whitespace-nowrap"
                            >
                              <span>Ir a Asistencias</span>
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
          </div>
        </div>
      )}
    </>
  );
};
