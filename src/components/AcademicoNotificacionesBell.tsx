/**
 * @archivo src/components/AcademicoNotificacionesBell.tsx
 * @descripción Campana de notificaciones en el Header para Estudiantes (Alumno) y Padres/Tutores (Padre).
 * Muestra:
 * 1. Promedio menor a 4,00 (< 40%) (Alumno + Padre)
 * 2. Inasistencias acumuladas >= 15 (RN-02) (Alumno + Padre)
 * 3. Sanciones disciplinarias RN-03 en el mismo formato en que fueron cargadas (Padre/Tutor)
 */

import React, { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  AlertTriangle,
  CalendarX,
  ShieldAlert,
  Check,
  CheckCheck,
  X,
} from 'lucide-react';
import { INotificacionAcademica } from '../types.js';

export type NotificacionAcademicaItem = INotificacionAcademica;

export const ACADEMICO_NOTIF_EVENT = 'academico-notificaciones-updated';

export const AcademicoNotificacionesBell: React.FC = () => {
  const [abierto, setAbierto] = useState(false);
  const [notificaciones, setNotificaciones] = useState<NotificacionAcademicaItem[]>([]);
  const [noLeidas, setNoLeidas] = useState(0);
  const [cargando, setCargando] = useState(false);
  const [procesandoId, setProcesandoId] = useState<string | null>(null);

  const cargarNotificaciones = useCallback(async () => {
    try {
      const token = localStorage.getItem('token');
      if (!token) return;
      const res = await fetch('/api/notificaciones', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setNotificaciones(Array.isArray(data.notificaciones) ? data.notificaciones : []);
        setNoLeidas(Number(data.noLeidas || 0));
      }
    } catch (err) {
      console.error('Error al cargar notificaciones académicas:', err);
    }
  }, []);

  useEffect(() => {
    setCargando(true);
    cargarNotificaciones().finally(() => setCargando(false));

    const intervalId = window.setInterval(cargarNotificaciones, 15000);
    const onFocus = () => cargarNotificaciones();
    const onUpdated = () => cargarNotificaciones();

    window.addEventListener('focus', onFocus);
    window.addEventListener(ACADEMICO_NOTIF_EVENT, onUpdated);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener(ACADEMICO_NOTIF_EVENT, onUpdated);
    };
  }, [cargarNotificaciones]);

  const marcarLeida = async (id: string) => {
    setProcesandoId(id);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`/api/notificaciones/${id}/leer`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        await cargarNotificaciones();
        window.dispatchEvent(new Event(ACADEMICO_NOTIF_EVENT));
      }
    } catch (err) {
      console.error('Error al marcar notificación como leída:', err);
    } finally {
      setProcesandoId(null);
    }
  };

  const marcarTodasLeidas = async () => {
    setProcesandoId('__all__');
    try {
      const token = localStorage.getItem('token');
      const res = await fetch('/api/notificaciones/leer-todas', {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        await cargarNotificaciones();
        window.dispatchEvent(new Event(ACADEMICO_NOTIF_EVENT));
      }
    } catch (err) {
      console.error('Error al marcar todas como leídas:', err);
    } finally {
      setProcesandoId(null);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setAbierto(true);
          void cargarNotificaciones();
        }}
        className="relative inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition-colors cursor-pointer shadow-2xs"
        title="Notificaciones académicas, de asistencia y convivencia"
      >
        <Bell className={`w-4 h-4 ${noLeidas > 0 ? 'text-rose-600' : 'text-slate-500'}`} />
        <span className="hidden md:inline">Notificaciones</span>
        {noLeidas > 0 && (
          <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-md bg-rose-600 text-white text-[10px] font-extrabold shadow-xs tabular-nums">
            {noLeidas}
          </span>
        )}
      </button>

      {abierto && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
          onClick={() => setAbierto(false)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Cabecera */}
            <div className="px-6 py-4 bg-[#1b2a4a] text-white flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-rose-500/20 flex items-center justify-center">
                  <Bell className="w-5 h-5 text-rose-300" />
                </div>
                <div>
                  <h3 className="text-base font-bold leading-tight">
                    Notificaciones Académicas, Asistencia y Convivencia
                  </h3>
                  <p className="text-[11px] text-blue-100 mt-0.5">
                    Avisos automáticos por promedio &lt; 4,00, inasistencias ≥ 15 (RN-02) y sanciones (RN-03)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAbierto(false)}
                className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/10 cursor-pointer"
                aria-label="Cerrar notificaciones"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {noLeidas > 0 && (
              <div className="px-6 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
                <span className="text-xs font-semibold text-rose-700">
                  Tiene {noLeidas} {noLeidas === 1 ? 'notificación sin leer' : 'notificaciones sin leer'}
                </span>
                <button
                  type="button"
                  disabled={procesandoId === '__all__'}
                  onClick={marcarTodasLeidas}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  <CheckCheck className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Marcar todas como leídas</span>
                </button>
              </div>
            )}

            <div className="p-6 overflow-y-auto flex-1 space-y-3">
              {cargando ? (
                <div className="py-10 text-center text-slate-400 text-xs">
                  Cargando notificaciones...
                </div>
              ) : notificaciones.length === 0 ? (
                <div className="py-12 text-center space-y-2">
                  <Bell className="w-9 h-9 text-slate-300 mx-auto" />
                  <p className="text-sm font-bold text-slate-700">
                    No posee notificaciones registradas
                  </p>
                  <p className="text-xs text-slate-500">
                    Recibirá avisos automáticos ante promedios menores a 4,00, inasistencias acumuladas ≥ 15 o sanciones disciplinarias.
                  </p>
                </div>
              ) : (
                notificaciones.map((n) => {
                  const tipo = n.tipo || 'promedio_bajo';
                  const esInas = tipo === 'inasistencia_alerta';
                  const esSanc = tipo === 'sancion_alerta';
                  const esCriticaInas = esInas && Number(n.inasistencias_acumulado || 0) >= 20;

                  const cardStyle = n.leida
                    ? 'bg-slate-50/70 border-slate-200'
                    : esInas && !esCriticaInas
                      ? 'bg-amber-50/70 border-amber-300 shadow-2xs'
                      : 'bg-rose-50/70 border-rose-300 shadow-2xs';

                  return (
                    <div
                      key={n._id}
                      className={`rounded-xl border p-4 space-y-2.5 transition-colors ${cardStyle}`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          {esInas ? (
                            <CalendarX
                              className={`w-4 h-4 shrink-0 ${
                                n.leida
                                  ? 'text-slate-400'
                                  : esCriticaInas
                                    ? 'text-[#842029]'
                                    : 'text-amber-700'
                              }`}
                            />
                          ) : esSanc ? (
                            <ShieldAlert
                              className={`w-4 h-4 shrink-0 ${
                                n.leida ? 'text-slate-400' : 'text-[#842029]'
                              }`}
                            />
                          ) : (
                            <AlertTriangle
                              className={`w-4 h-4 shrink-0 ${n.leida ? 'text-slate-400' : 'text-rose-600'}`}
                            />
                          )}

                          <span className="px-2 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-extrabold uppercase text-[#1b2a4a]">
                            {esInas
                              ? 'Inasistencias RN-02'
                              : esSanc
                                ? `Sanción RN-03 · Nivel ${n.sancion_nivel || '-'}`
                                : 'Promedio < 4,00'}
                          </span>

                          <span className="text-xs font-extrabold text-[#1b2a4a]">
                            Estudiante: {n.alumno_apellido}, {n.alumno_nombre}
                          </span>

                          {!n.leida && (
                            <span className="px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold">
                              Nueva
                            </span>
                          )}
                        </div>

                        <span className="text-[11px] text-slate-500 tabular-nums">
                          {n.createdAt ? new Date(n.createdAt).toLocaleString('es-AR') : ''}
                        </span>
                      </div>

                      {esInas ? (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs bg-white/90 border border-slate-200/80 rounded-lg p-3">
                          <div>
                            <span className="block text-[10px] uppercase font-bold text-slate-400">
                              DNI
                            </span>
                            <span className="font-mono font-bold text-slate-800">{n.alumno_dni}</span>
                          </div>
                          <div>
                            <span className="block text-[10px] uppercase font-bold text-slate-400">
                              Faltas Acumuladas / Límite
                            </span>
                            <span className="font-bold text-slate-900 tabular-nums">
                              {String(n.inasistencias_acumulado ?? 0).replace('.', ',')} / {n.inasistencias_limite ?? 25} ({n.porcentajeTexto})
                            </span>
                          </div>
                          <div>
                            <span className="block text-[10px] uppercase font-bold text-slate-400">
                              Estado RN-02
                            </span>
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded border font-extrabold ${
                                esCriticaInas
                                  ? 'bg-[#f8d7da] text-[#842029] border-[#f5c2c7]'
                                  : 'bg-amber-50 text-amber-800 border-amber-300'
                              }`}
                            >
                              {n.inasistencias_estado || 'Preventivo'}
                            </span>
                          </div>
                        </div>
                      ) : esSanc ? (
                        <div className="bg-white/95 border border-slate-200/90 rounded-lg p-3 space-y-2 text-xs">
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                            <div>
                              <span className="block text-[10px] uppercase font-bold text-slate-400">
                                DNI
                              </span>
                              <span className="font-mono font-bold text-slate-800">{n.alumno_dni}</span>
                            </div>
                            <div>
                              <span className="block text-[10px] uppercase font-bold text-slate-400">
                                Asignatura
                              </span>
                              <span className="font-bold text-slate-800">{n.asignatura || 'General'}</span>
                            </div>
                            <div>
                              <span className="block text-[10px] uppercase font-bold text-slate-400">
                                Gravedad (RN-03)
                              </span>
                              <span className="font-bold text-[#842029]">
                                Nivel {n.sancion_nivel} · {n.sancion_gravedad}
                              </span>
                            </div>
                            <div>
                              <span className="block text-[10px] uppercase font-bold text-slate-400">
                                Peso / Fecha
                              </span>
                              <span className="font-bold text-slate-800 tabular-nums">
                                Peso: {n.sancion_peso ?? 0} · {n.sancion_fecha || '-'}
                              </span>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-100">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded border text-[10px] font-bold ${
                                n.sancion_estado_convivencia === 'Condicional'
                                  ? 'bg-[#f8d7da] text-[#842029] border-[#f5c2c7]'
                                  : 'bg-slate-100 text-slate-700 border-slate-300'
                              }`}
                            >
                              Convivencia: {n.sancion_estado_convivencia || 'Regular'}
                            </span>
                            {n.sancion_articulo_aec && (
                              <span className="inline-flex items-center px-2 py-0.5 rounded border bg-slate-50 text-slate-700 border-slate-200 text-[10px] font-bold">
                                Art. AEC: {n.sancion_articulo_aec}
                              </span>
                            )}
                            {n.sancion_requiere_gabinete && (
                              <span className="inline-flex items-center px-2 py-0.5 rounded border bg-amber-50 text-amber-800 border-amber-300 text-[10px] font-bold">
                                Gabinete Psicopedagógico: {n.sancion_gabinete_estado || 'Pendiente'}
                              </span>
                            )}
                            {n.sancion_requiere_firma_tutor && (
                              <span className="inline-flex items-center px-2 py-0.5 rounded border bg-rose-50 text-rose-800 border-rose-200 text-[10px] font-bold">
                                Requiere Firma del Tutor
                              </span>
                            )}
                            <span className="inline-flex items-center px-2 py-0.5 rounded border bg-blue-50 text-blue-800 border-blue-200 text-[10px] font-bold">
                              Estado: {n.sancion_estado_notificacion || 'Registrada'}
                            </span>
                          </div>

                          {(n.sancion_descargo || n.sancion_observacion) && (
                            <div className="text-[11px] text-slate-700 space-y-1 pt-1 border-t border-slate-100">
                              {n.sancion_descargo && (
                                <p>
                                  <strong>Descargo del alumno:</strong> {n.sancion_descargo}
                                </p>
                              )}
                              {n.sancion_observacion && (
                                <p>
                                  <strong>Observación / Motivo:</strong> {n.sancion_observacion}
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs bg-white/90 border border-slate-200/80 rounded-lg p-3">
                          <div>
                            <span className="block text-[10px] uppercase font-bold text-slate-400">
                              DNI
                            </span>
                            <span className="font-mono font-bold text-slate-800">{n.alumno_dni}</span>
                          </div>
                          <div>
                            <span className="block text-[10px] uppercase font-bold text-slate-400">
                              Asignatura
                            </span>
                            <span className="font-bold text-slate-800">{n.asignatura}</span>
                          </div>
                          <div>
                            <span className="block text-[10px] uppercase font-bold text-slate-400">
                              Porcentaje / Promedio
                            </span>
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-100 text-rose-800 border border-rose-300 font-extrabold">
                              {n.porcentajeTexto} ({Number(n.promedio || 0).toFixed(2).replace('.', ',')})
                            </span>
                          </div>
                        </div>
                      )}

                      <div className="flex items-center justify-between gap-2 pt-1">
                        <p className="text-[11px] text-slate-600">{n.mensaje}</p>
                        {!n.leida && (
                          <button
                            type="button"
                            disabled={procesandoId === n._id}
                            onClick={() => marcarLeida(n._id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white hover:bg-emerald-50 text-emerald-700 border border-emerald-300 text-[11px] font-bold shrink-0 cursor-pointer disabled:opacity-50"
                          >
                            <Check className="w-3 h-3" />
                            <span>Marcar leída</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
