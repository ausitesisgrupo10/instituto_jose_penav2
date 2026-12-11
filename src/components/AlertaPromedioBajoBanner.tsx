/**
 * @archivo src/components/AlertaPromedioBajoBanner.tsx
 * @descripción Banner visible dentro del panel de Estudiante y Padre/Tutor cuando existen notificaciones
 * no leídas de promedio < 4,00, inasistencias >= 15 (RN-02) o sanciones disciplinarias (RN-03).
 */

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CalendarX,
  Check,
  CheckCheck,
  ShieldAlert,
} from 'lucide-react';
import {
  ACADEMICO_NOTIF_EVENT,
  NotificacionAcademicaItem,
} from './AcademicoNotificacionesBell.js';

interface AlertaPromedioBajoBannerProps {
  alumnoIdFiltro?: string;
}

export const AlertaPromedioBajoBanner: React.FC<AlertaPromedioBajoBannerProps> = ({
  alumnoIdFiltro,
}) => {
  const [notificaciones, setNotificaciones] = useState<NotificacionAcademicaItem[]>([]);
  const [procesandoId, setProcesandoId] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    try {
      const token = localStorage.getItem('token');
      if (!token) return;
      const res = await fetch('/api/notificaciones', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        const lista: NotificacionAcademicaItem[] = Array.isArray(data.notificaciones)
          ? data.notificaciones
          : [];
        setNotificaciones(lista.filter((n) => !n.leida));
      }
    } catch {
      // Silencioso en banner secundario
    }
  }, []);

  useEffect(() => {
    void cargar();
    const onUpdated = () => {
      void cargar();
    };
    window.addEventListener(ACADEMICO_NOTIF_EVENT, onUpdated);
    window.addEventListener('focus', onUpdated);
    return () => {
      window.removeEventListener(ACADEMICO_NOTIF_EVENT, onUpdated);
      window.removeEventListener('focus', onUpdated);
    };
  }, [cargar]);

  const visibles = alumnoIdFiltro
    ? notificaciones.filter((n) => String(n.alumno_id) === String(alumnoIdFiltro))
    : notificaciones;

  if (visibles.length === 0) return null;

  const marcarLeida = async (id: string) => {
    setProcesandoId(id);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`/api/notificaciones/${id}/leer`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        await cargar();
        window.dispatchEvent(new Event(ACADEMICO_NOTIF_EVENT));
      }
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
        await cargar();
        window.dispatchEvent(new Event(ACADEMICO_NOTIF_EVENT));
      }
    } finally {
      setProcesandoId(null);
    }
  };

  return (
    <section
      aria-label="Notificaciones institucionales activas"
      className="bg-rose-50 border border-rose-300 rounded-xl p-4 sm:p-5 space-y-3 shadow-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-rose-600 text-white flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-extrabold text-rose-900">
              Alertas y Notificaciones Institucionales Activas ({visibles.length})
            </h3>
            <p className="text-xs text-rose-700">
              Avisos automáticos sobre rendimiento académico (&lt; 4,00), inasistencias (≥ 15 faltas) y régimen de convivencia.
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={procesandoId === '__all__'}
          onClick={marcarTodasLeidas}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-rose-100 text-rose-800 border border-rose-300 text-xs font-bold cursor-pointer disabled:opacity-50"
        >
          <CheckCheck className="w-3.5 h-3.5" />
          <span>Marcar todas leídas</span>
        </button>
      </div>

      <div className="space-y-2">
        {visibles.map((n) => {
          const tipo = n.tipo || 'promedio_bajo';
          const esInas = tipo === 'inasistencia_alerta';
          const esSanc = tipo === 'sancion_alerta';

          return (
            <div
              key={n._id}
              className="bg-white border border-rose-200 rounded-lg px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
            >
              <div className="space-y-1 text-slate-800">
                <div className="flex flex-wrap items-center gap-2">
                  {esInas ? (
                    <CalendarX className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                  ) : esSanc ? (
                    <ShieldAlert className="w-3.5 h-3.5 text-[#842029] shrink-0" />
                  ) : (
                    <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                  )}
                  <span className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-[10px] font-bold uppercase text-slate-700">
                    {esInas
                      ? 'Inasistencias ≥ 15'
                      : esSanc
                        ? `Sanción Nivel ${n.sancion_nivel || '-'}`
                        : 'Promedio < 4,00'}
                  </span>
                  <p className="font-bold text-[#1b2a4a]">
                    Estudiante: {n.alumno_apellido}, {n.alumno_nombre}{' '}
                    <span className="font-mono text-slate-600 font-semibold">· DNI: {n.alumno_dni}</span>
                  </p>
                </div>

                {esInas ? (
                  <p className="text-slate-700">
                    Inasistencias acumuladas:{' '}
                    <strong className="text-slate-900 tabular-nums">
                      {String(n.inasistencias_acumulado ?? 0).replace('.', ',')} / {n.inasistencias_limite ?? 25} ({n.porcentajeTexto})
                    </strong>{' '}
                    · Estado:{' '}
                    <span className="inline-block px-2 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300 font-extrabold">
                      {n.inasistencias_estado || 'Preventivo'}
                    </span>
                  </p>
                ) : esSanc ? (
                  <div className="text-slate-700 space-y-0.5">
                    <p>
                      <strong className="text-[#842029]">
                        Nivel {n.sancion_nivel} · {n.sancion_gravedad}
                      </strong>{' '}
                      (Peso: {n.sancion_peso ?? 0}) · Asignatura:{' '}
                      <strong className="text-slate-900">{n.asignatura || 'General'}</strong> ·
                      Convivencia:{' '}
                      <span className="font-bold text-[#842029]">
                        {n.sancion_estado_convivencia || 'Regular'}
                      </span>
                      {n.sancion_articulo_aec ? ` · ${n.sancion_articulo_aec}` : ''}
                    </p>
                    {(n.sancion_gabinete_estado || n.sancion_observacion) && (
                      <p className="text-[11px] text-slate-600">
                        {n.sancion_requiere_gabinete
                          ? `Gabinete: ${n.sancion_gabinete_estado} · `
                          : ''}
                        {n.sancion_requiere_firma_tutor ? 'Requiere Firma del Tutor · ' : ''}
                        {n.sancion_observacion ? `Obs: ${n.sancion_observacion}` : ''}
                      </p>
                    )}
                  </div>
                ) : (
                  <p className="text-slate-700">
                    Asignatura: <strong className="text-slate-900">{n.asignatura}</strong> · Porcentaje:{' '}
                    <span className="inline-block px-2 py-0.5 rounded bg-rose-100 text-rose-800 border border-rose-300 font-extrabold">
                      {n.porcentajeTexto} ({Number(n.promedio || 0).toFixed(2).replace('.', ',')})
                    </span>
                  </p>
                )}
              </div>

              <button
                type="button"
                disabled={procesandoId === n._id}
                onClick={() => marcarLeida(n._id)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 font-bold text-[11px] shrink-0 self-start sm:self-center cursor-pointer disabled:opacity-50"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Confirmar lectura</span>
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
};
