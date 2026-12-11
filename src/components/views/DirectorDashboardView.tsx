/**
 * @archivo src/components/views/DirectorDashboardView.tsx
 * @descripción Tablero Directivo principal para el Rol Director del Instituto José Peña.
 * Ubica Accesos Rápidos sobre Resumen General, muestra los 7 indicadores institucionales interactivos
 * con grilla detallada ordenada de mayor a menor cantidad y botón Descargar todo (Archivo PDF).
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bell,
  Download,
  X,
  ArrowDownWideNarrow,
  Users,
  GraduationCap,
  CalendarX,
  AlertTriangle,
  XCircle,
  Award,
  TrendingUp,
  ShieldAlert,
  Search,
  RefreshCw,
  ArrowRight,
  CheckCircle2,
} from 'lucide-react';
import { IUser } from '../../types.js';
import { exportarPanelDirectivoCompletoAPdf } from '../../utils/pdfConsolidadoInstitucional.js';
import { evaluarEstadoPromedio } from '../../utils/estadoPromedio.js';
import {
  evaluarEstadoInasistenciasRN02,
  evaluarEstadoSancionesRN02,
  EvaluacionInasistenciasRN02,
  EvaluacionSancionesRN02,
  formatearNumeroDecimalAr,
} from '../../utils/inasistenciasRn02.js';
import {
  EstadoConvivenciaAlumno,
  ResumenConvivenciaRN03,
} from '../../utils/sancionesRn03.js';
import {
  AlertaTempranaItem,
  CategoriaAlertaTemprana,
  DIRECTOR_NOTIF_EVENT,
  DIRECTOR_OPEN_ALERTS_EVENT,
  RespuestaAlertasTempranas,
} from '../DirectorNotificacionesBell.js';

interface DirectorDashboardViewProps {
  usuario: IUser | null;
  onNavigate: (tab: any) => void;
}

type KpiKey =
  | 'alumnos'
  | 'docentes'
  | 'inasistencias'
  | 'sanciones'
  | 'desaprobados'
  | 'aprobados'
  | 'promedio';

interface AlumnoDetalleRow {
  id: string;
  dni: string;
  nombreCompleto: string;
  cursoDivision: string;
  turno: string;
  tutorPadre: string;
  inasistencias: number;
  inasistencias_rn02?: EvaluacionInasistenciasRN02;
  sanciones: number;
  sanciones_rn02?: EvaluacionSancionesRN02;
  estado_convivencia?: EstadoConvivenciaAlumno;
  convivencia_rn03?: ResumenConvivenciaRN03;
  promedio: number;
  estado: string;
}

interface DocenteDetalleRow {
  id: string;
  legajo: string;
  dni: string;
  nombreCompleto: string;
  categoria: string;
  asignatura: string;
  turno: string;
  materiasAsignadas: string;
  cantMaterias: number;
  inasistencias: number;
  estado: string;
}

interface InasistenciaDetalleRow {
  id: string;
  dni: string;
  nombreCompleto: string;
  rol: string;
  cursoArea: string;
  justificadas: number;
  injustificadas: number;
  cantidad: number;
  rn02?: EvaluacionInasistenciasRN02 | null;
  ultimaFecha: string;
  detalle: string;
}

interface SancionDetalleRow {
  id: string;
  dni: string;
  nombreCompleto: string;
  cursoDivision: string;
  turno: string;
  tutorPadre: string;
  cantidad: number;
  rn02?: EvaluacionSancionesRN02;
  estado_convivencia?: EstadoConvivenciaAlumno;
  convivencia_rn03?: ResumenConvivenciaRN03;
  ultimaFecha: string;
  detalle: string;
}

interface DesaprobadoDetalleRow {
  id: string;
  dni: string;
  nombreCompleto: string;
  cursoDivision: string;
  turno: string;
  materiasDetalle: string;
  cantidad: number;
  menorNota: number;
  promedio: number;
}

interface AprobadoDetalleRow {
  id: string;
  dni: string;
  nombreCompleto: string;
  cursoDivision: string;
  turno: string;
  materiasDetalle: string;
  cantidad: number;
  mayorNota: number;
  promedio: number;
}

interface PromedioDetalleRow {
  id: string;
  dni: string;
  nombreCompleto: string;
  cursoDivision: string;
  turno: string;
  notasCargadas: number;
  aprobadas: number;
  desaprobadas: number;
  promedio: number;
}

interface ResumenDirectivo {
  matriculaTotal: number;
  cantidadAlumnos: number;
  plantelDocente: number;
  inasistenciasGeneral: number;
  sancionesGeneral: number;
  desaprobadosGeneral: number;
  aprobadosGeneral: number;
  promedioAcademico: number;
  asistenciaGeneral: number;
  mesActual: string;
  detalles: {
    alumnos: AlumnoDetalleRow[];
    docentes: DocenteDetalleRow[];
    inasistencias: InasistenciaDetalleRow[];
    sanciones: SancionDetalleRow[];
    desaprobados: DesaprobadoDetalleRow[];
    aprobados: AprobadoDetalleRow[];
    promedios: PromedioDetalleRow[];
  };
}

export const DirectorDashboardView: React.FC<DirectorDashboardViewProps> = ({
  usuario,
  onNavigate,
}) => {
  const [resumen, setResumen] = useState<ResumenDirectivo | null>(null);
  const [cargando, setCargando] = useState(true);
  const [kpiSeleccionado, setKpiSeleccionado] = useState<KpiKey | null>(null);
  const [descargandoPdf, setDescargandoPdf] = useState(false);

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
  const [cargandoAlertas, setCargandoAlertas] = useState(true);
  const [errorAlertas, setErrorAlertas] = useState('');
  const [filtroAlertaCat, setFiltroAlertaCat] = useState<'todas' | CategoriaAlertaTemprana>('todas');
  const [busquedaAlerta, setBusquedaAlerta] = useState('');

  const cargarTableroYAlertas = useCallback(async () => {
    const token = localStorage.getItem('token');
    if (!token) return;
    setErrorAlertas('');

    try {
      const [resResumen, resAlertas] = await Promise.all([
        fetch('/api/director/resumen', {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch('/api/director/alertas-tempranas', {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);

      if (resResumen.ok) {
        const data: ResumenDirectivo = await resResumen.json();
        setResumen(data);
      }

      if (resAlertas.ok) {
        const dataAlertas: RespuestaAlertasTempranas = await resAlertas.json();
        setAlertasData(dataAlertas);
      } else {
        setErrorAlertas('No se pudieron cargar las alertas tempranas.');
      }
    } catch (err) {
      console.error('Error al obtener tablero directivo:', err);
      setErrorAlertas('Error de conexión al consultar alertas tempranas.');
    } finally {
      setCargando(false);
      setCargandoAlertas(false);
    }
  }, []);

  useEffect(() => {
    setCargando(true);
    setCargandoAlertas(true);
    void cargarTableroYAlertas();

    const onUpdated = () => {
      void cargarTableroYAlertas();
    };
    window.addEventListener(DIRECTOR_NOTIF_EVENT, onUpdated);
    return () => {
      window.removeEventListener(DIRECTOR_NOTIF_EVENT, onUpdated);
    };
  }, [cargarTableroYAlertas]);

  const alertasFiltradas = useMemo(() => {
    const q = busquedaAlerta.trim().toLowerCase();
    return alertasData.alertas.filter((a: AlertaTempranaItem) => {
      if (filtroAlertaCat !== 'todas' && a.categoria !== filtroAlertaCat) return false;
      if (!q) return true;
      return (
        a.nombreCompleto.toLowerCase().includes(q) ||
        a.dni.toLowerCase().includes(q) ||
        a.cursoDivision.toLowerCase().includes(q) ||
        a.detalle.toLowerCase().includes(q)
      );
    });
  }, [alertasData.alertas, filtroAlertaCat, busquedaAlerta]);

  const kpis: Array<{
    key: KpiKey;
    label: string;
    badge: string;
    value: string;
    icon: React.ComponentType<{ className?: string }>;
    accentClass: string;
  }> = [
    {
      key: 'alumnos',
      label: 'CANTIDAD DE ALUMNOS',
      badge: 'Activos',
      value: cargando ? '...' : String(resumen?.cantidadAlumnos ?? resumen?.matriculaTotal ?? 0),
      icon: GraduationCap,
      accentClass: 'bg-blue-50 text-blue-700 border-blue-100',
    },
    {
      key: 'docentes',
      label: 'PLANTEL DOCENTE',
      badge: 'Activos',
      value: cargando ? '...' : String(resumen?.plantelDocente ?? 0),
      icon: Users,
      accentClass: 'bg-indigo-50 text-indigo-700 border-indigo-100',
    },
    {
      key: 'inasistencias',
      label: 'INASISTENCIAS GENERAL',
      badge: resumen?.mesActual || 'Total',
      value: cargando ? '...' : formatearNumeroDecimalAr(resumen?.inasistenciasGeneral ?? 0),
      icon: CalendarX,
      accentClass: 'bg-amber-50 text-amber-700 border-amber-100',
    },
    {
      key: 'sanciones',
      label: 'SANCIONES GENERAL',
      badge: 'Disciplina',
      value: cargando ? '...' : formatearNumeroDecimalAr(resumen?.sancionesGeneral ?? 0),
      icon: AlertTriangle,
      accentClass: 'bg-rose-50 text-rose-700 border-rose-100',
    },
    {
      key: 'desaprobados',
      label: 'DESAPROBADOS GENERAL',
      badge: '< 6.00',
      value: cargando ? '...' : String(resumen?.desaprobadosGeneral ?? 0),
      icon: XCircle,
      accentClass: 'bg-red-50 text-red-700 border-red-100',
    },
    {
      key: 'aprobados',
      label: 'APROBADOS GENERAL',
      badge: '>= 6.00',
      value: cargando ? '...' : String(resumen?.aprobadosGeneral ?? 0),
      icon: Award,
      accentClass: 'bg-emerald-50 text-emerald-700 border-emerald-100',
    },
    (() => {
      const tieneNotasGlobal =
        (resumen?.detalles?.promedios?.some((p) => p.notasCargadas > 0) ?? false) ||
        (resumen?.promedioAcademico ?? 0) > 0;
      const epGlobal = evaluarEstadoPromedio(
        cargando ? null : tieneNotasGlobal ? resumen?.promedioAcademico ?? null : null
      );
      return {
        key: 'promedio' as KpiKey,
        label: 'PROMEDIO ACADÉMICO',
        badge: cargando
          ? 'Global'
          : epGlobal.valor !== null
          ? `${epGlobal.porcentajeTexto} · ${epGlobal.estadoLabel}`
          : epGlobal.estadoLabel,
        value: cargando
          ? '...'
          : epGlobal.valor !== null
          ? epGlobal.notaTextoComa
          : 'Sin evaluar',
        icon: TrendingUp,
        accentClass: cargando ? 'bg-slate-100 text-slate-600 border-slate-200' : epGlobal.badgeClass,
      };
    })(),
  ];

  const categoriasAlerta = [
    {
      key: 'promedio_desaprobado' as CategoriaAlertaTemprana,
      titulo: 'Promedio Trimestral Desaprobado',
      regla: 'Promedio menor a 4,00 (< 40%)',
      cantidad: alertasData.resumen.promedioDesaprobado,
      icon: GraduationCap,
      estadoTexto: alertasData.resumen.promedioDesaprobado > 0 ? 'Riesgo académico' : 'Sin casos',
    },
    {
      key: 'inasistencias_riesgo' as CategoriaAlertaTemprana,
      titulo: 'Riesgo de Condición Libre (RN-02)',
      regla: 'Preventivo: 15–19,75 (60–79%) · Crítico: ≥ 20 (≥ 80% de L=25)',
      cantidad: alertasData.resumen.inasistenciasRiesgo,
      icon: CalendarX,
      estadoTexto: alertasData.resumen.inasistenciasRiesgo > 0 ? 'Preventivo / Crítico' : 'Sin casos',
    },
    {
      key: 'sanciones_acumuladas' as CategoriaAlertaTemprana,
      titulo: 'Acumulación de Sanciones',
      regla: 'Más de 3 sanciones computables (Nivel 2 y 3 AEC)',
      cantidad: alertasData.resumen.sancionesAcumuladas,
      icon: ShieldAlert,
      estadoTexto: alertasData.resumen.sancionesAcumuladas > 0 ? 'Seguimiento AEC' : 'Sin casos',
    },
    {
      key: 'condicionalidad_convivencia' as CategoriaAlertaTemprana,
      titulo: 'Condicionalidad Convivencia (RN-03)',
      regla: 'Sanción grave / Suspensión → Condicional + Gabinete + Firma Tutor',
      cantidad: alertasData.resumen.condicionalesConvivencia ?? 0,
      icon: AlertTriangle,
      estadoTexto:
        (alertasData.resumen.condicionalesConvivencia ?? 0) > 0
          ? 'Gabinete y Firma Tutor'
          : 'Sin casos',
    },
  ];

  const handleDescargarTodoPdf = () => {
    if (!resumen) return;
    setDescargandoPdf(true);
    try {
      exportarPanelDirectivoCompletoAPdf({
        cantidadAlumnos: resumen.cantidadAlumnos ?? resumen.matriculaTotal ?? 0,
        plantelDocente: resumen.plantelDocente ?? 0,
        inasistenciasGeneral: resumen.inasistenciasGeneral ?? 0,
        sancionesGeneral: resumen.sancionesGeneral ?? 0,
        desaprobadosGeneral: resumen.desaprobadosGeneral ?? 0,
        aprobadosGeneral: resumen.aprobadosGeneral ?? 0,
        promedioAcademico: resumen.promedioAcademico ?? 0,
        detalles: resumen.detalles,
      });
    } finally {
      setDescargandoPdf(false);
    }
  };

  const kpiActualMeta = kpis.find((k) => k.key === kpiSeleccionado) || null;

  const renderGrillaDetalle = () => {
    if (!kpiSeleccionado || !resumen?.detalles) return null;

    return (
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden mt-2">
        <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <h4 className="text-sm font-bold text-[#1b2a4a]">
              Detalle — {kpiActualMeta?.label}
            </h4>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 text-[11px] font-semibold">
              <ArrowDownWideNarrow className="w-3.5 h-3.5" />
              Del más alto al más chico
            </span>
          </div>

          <button
            type="button"
            onClick={() => setKpiSeleccionado(null)}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            <span>Cerrar grilla</span>
          </button>
        </div>

        <div className="overflow-x-auto max-h-[480px] overflow-y-auto">
          {kpiSeleccionado === 'alumnos' && (
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-slate-100 text-slate-600 font-bold uppercase tracking-wider border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4">DNI</th>
                  <th className="py-3 px-4">Apellido y Nombre</th>
                  <th className="py-3 px-4">Curso / División</th>
                  <th className="py-3 px-4">Turno</th>
                  <th className="py-3 px-4">Tutor / Padre</th>
                  <th className="py-3 px-4 text-center">Inasistencias</th>
                  <th className="py-3 px-4 text-center">Sanciones</th>
                  <th className="py-3 px-4 text-center">Promedio</th>
                  <th className="py-3 px-4 text-center">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {resumen.detalles.alumnos.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-slate-400">
                      No hay alumnos activos registrados.
                    </td>
                  </tr>
                ) : (
                  resumen.detalles.alumnos.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50/80">
                      <td className="py-3 px-4 font-mono font-semibold text-slate-800">{row.dni}</td>
                      <td className="py-3 px-4 font-bold text-[#1b2a4a]">{row.nombreCompleto}</td>
                      <td className="py-3 px-4">{row.cursoDivision}</td>
                      <td className="py-3 px-4">{row.turno}</td>
                      <td className="py-3 px-4">{row.tutorPadre}</td>
                      <td className="py-3 px-4 text-center">
                        {(() => {
                          const rn = row.inasistencias_rn02 || evaluarEstadoInasistenciasRN02(row.inasistencias);
                          return (
                            <span
                              title={rn.descripcion}
                              className={`inline-block px-2 py-0.5 rounded border font-bold tabular-nums ${rn.badgeClass}`}
                            >
                              {rn.acumuladoTexto}/25 · {rn.label}
                            </span>
                          );
                        })()}
                      </td>
                      <td className="py-3 px-4 text-center">
                        {(() => {
                          const srn = row.sanciones_rn02 || evaluarEstadoSancionesRN02(row.sanciones);
                          const esCondicional =
                            row.estado_convivencia === 'Condicional' ||
                            Boolean(row.convivencia_rn03?.esCondicional);
                          return (
                            <div className="inline-flex flex-col items-center gap-1">
                              <span
                                className={`inline-block px-2 py-0.5 rounded border font-bold tabular-nums ${srn.badgeClass}`}
                              >
                                {srn.cantidadTexto} · {srn.label}
                              </span>
                              {esCondicional && (
                                <span className="inline-block px-2 py-0.5 rounded border text-[10px] font-bold bg-[#f8d7da] text-[#842029] border-[#f5c2c7]">
                                  Condicional (RN-03)
                                </span>
                              )}
                            </div>
                          );
                        })()}
                      </td>
                      <td className="py-3 px-4 text-center">
                        {(() => {
                          const ep = evaluarEstadoPromedio(row.promedio, {
                            tratarCeroComoSinEvaluar: true,
                          });
                          return (
                            <span
                              title={ep.estadoLabel}
                              className={`inline-block px-2 py-0.5 rounded border font-bold ${ep.badgeClass}`}
                            >
                              {ep.valor !== null ? `${ep.notaTextoComa} (${ep.porcentajeTexto})` : 'Sin evaluar'}
                            </span>
                          );
                        })()}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <div className="inline-flex flex-col items-center gap-1">
                          <span className="inline-block px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold">
                            {row.estado}
                          </span>
                          {(row.estado_convivencia === 'Condicional' || row.convivencia_rn03?.esCondicional) && (
                            <span className="inline-block px-2 py-0.5 rounded-full bg-[#f8d7da] text-[#842029] border border-[#f5c2c7] text-[10px] font-bold">
                              Condicional
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {kpiSeleccionado === 'docentes' && (
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-slate-100 text-slate-600 font-bold uppercase tracking-wider border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4">Legajo</th>
                  <th className="py-3 px-4">DNI</th>
                  <th className="py-3 px-4">Apellido y Nombre</th>
                  <th className="py-3 px-4">Categoría</th>
                  <th className="py-3 px-4">Asignatura</th>
                  <th className="py-3 px-4">Turno</th>
                  <th className="py-3 px-4">Materias Asignadas</th>
                  <th className="py-3 px-4 text-center">Cant. Materias</th>
                  <th className="py-3 px-4 text-center">Inasistencias</th>
                  <th className="py-3 px-4 text-center">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {resumen.detalles.docentes.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="py-8 text-center text-slate-400">
                      No hay docentes activos registrados.
                    </td>
                  </tr>
                ) : (
                  resumen.detalles.docentes.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50/80">
                      <td className="py-3 px-4 font-mono font-bold text-[#1d3557]">{row.legajo}</td>
                      <td className="py-3 px-4 font-mono">{row.dni}</td>
                      <td className="py-3 px-4 font-bold text-[#1b2a4a]">{row.nombreCompleto}</td>
                      <td className="py-3 px-4">{row.categoria}</td>
                      <td className="py-3 px-4">{row.asignatura}</td>
                      <td className="py-3 px-4">{row.turno}</td>
                      <td className="py-3 px-4 max-w-xs">{row.materiasAsignadas}</td>
                      <td className="py-3 px-4 text-center">
                        <span className="inline-block px-2 py-0.5 rounded bg-indigo-50 text-indigo-800 font-bold">
                          {row.cantMaterias}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-center font-semibold">{row.inasistencias}</td>
                      <td className="py-3 px-4 text-center">
                        <span className="inline-block px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold">
                          {row.estado}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {kpiSeleccionado === 'inasistencias' && (
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-slate-100 text-slate-600 font-bold uppercase tracking-wider border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4">DNI</th>
                  <th className="py-3 px-4">Apellido y Nombre</th>
                  <th className="py-3 px-4">Rol</th>
                  <th className="py-3 px-4">Curso / Área</th>
                  <th className="py-3 px-4 text-center">Justificadas</th>
                  <th className="py-3 px-4 text-center">Injustificadas</th>
                  <th className="py-3 px-4 text-center">Cant. Inasistencias</th>
                  <th className="py-3 px-4">Última Fecha</th>
                  <th className="py-3 px-4">Detalle / Motivo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {resumen.detalles.inasistencias.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-slate-400">
                      No se registran inasistencias en la institución.
                    </td>
                  </tr>
                ) : (
                  resumen.detalles.inasistencias.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50/80">
                      <td className="py-3 px-4 font-mono">{row.dni}</td>
                      <td className="py-3 px-4 font-bold text-[#1b2a4a]">{row.nombreCompleto}</td>
                      <td className="py-3 px-4">
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold">
                          {row.rol}
                        </span>
                      </td>
                      <td className="py-3 px-4">{row.cursoArea}</td>
                      <td className="py-3 px-4 text-center font-semibold text-emerald-700 tabular-nums">
                        {formatearNumeroDecimalAr(row.justificadas)}
                      </td>
                      <td className="py-3 px-4 text-center font-semibold text-rose-700 tabular-nums">
                        {formatearNumeroDecimalAr(row.injustificadas)}
                      </td>
                      <td className="py-3 px-4 text-center">
                        {(() => {
                          const rn =
                            row.rn02 ||
                            (row.rol === 'Alumno' ? evaluarEstadoInasistenciasRN02(row.cantidad) : null);
                          if (rn) {
                            return (
                              <span
                                title={rn.descripcion}
                                className={`inline-block px-2.5 py-0.5 rounded border font-bold tabular-nums ${rn.badgeClass}`}
                              >
                                {rn.acumuladoTexto}/25 · {rn.label}
                              </span>
                            );
                          }
                          return (
                            <span className="inline-block px-2.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 font-bold tabular-nums">
                              {formatearNumeroDecimalAr(row.cantidad)}
                            </span>
                          );
                        })()}
                      </td>
                      <td className="py-3 px-4 font-mono">{row.ultimaFecha}</td>
                      <td className="py-3 px-4 max-w-xs">{row.detalle}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {kpiSeleccionado === 'sanciones' && (
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-slate-100 text-slate-600 font-bold uppercase tracking-wider border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4">DNI</th>
                  <th className="py-3 px-4">Apellido y Nombre</th>
                  <th className="py-3 px-4">Curso / División</th>
                  <th className="py-3 px-4">Turno</th>
                  <th className="py-3 px-4">Tutor / Padre</th>
                  <th className="py-3 px-4 text-center">Cant. Sanciones</th>
                  <th className="py-3 px-4">Última Fecha</th>
                  <th className="py-3 px-4">Detalle / Motivos</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {resumen.detalles.sanciones.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-400">
                      No se registran sanciones disciplinarias.
                    </td>
                  </tr>
                ) : (
                  resumen.detalles.sanciones.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50/80">
                      <td className="py-3 px-4 font-mono">{row.dni}</td>
                      <td className="py-3 px-4 font-bold text-[#1b2a4a]">{row.nombreCompleto}</td>
                      <td className="py-3 px-4">{row.cursoDivision}</td>
                      <td className="py-3 px-4">{row.turno}</td>
                      <td className="py-3 px-4">{row.tutorPadre}</td>
                      <td className="py-3 px-4 text-center">
                        {(() => {
                          const srn = row.rn02 || evaluarEstadoSancionesRN02(row.cantidad);
                          const esCondicional =
                            row.estado_convivencia === 'Condicional' ||
                            Boolean(row.convivencia_rn03?.esCondicional);
                          return (
                            <div className="inline-flex flex-col items-center gap-1">
                              <span
                                className={`inline-block px-2.5 py-0.5 rounded border font-bold tabular-nums ${srn.badgeClass}`}
                              >
                                {srn.cantidadTexto} · {srn.label}
                              </span>
                              {esCondicional && (
                                <span className="inline-block px-2 py-0.5 rounded border text-[10px] font-bold bg-[#f8d7da] text-[#842029] border-[#f5c2c7]">
                                  Condicional (RN-03)
                                </span>
                              )}
                            </div>
                          );
                        })()}
                      </td>
                      <td className="py-3 px-4 font-mono">{row.ultimaFecha}</td>
                      <td className="py-3 px-4 max-w-md">
                        <span className="block">{row.detalle}</span>
                        {row.convivencia_rn03?.esCondicional && (
                          <span className="block text-[10px] font-semibold text-[#842029] mt-0.5">
                            Gabinete pendientes: {row.convivencia_rn03.pendientesGabinete} · Firma Tutor pendientes: {row.convivencia_rn03.pendientesFirmaTutor}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {kpiSeleccionado === 'desaprobados' && (
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-slate-100 text-slate-600 font-bold uppercase tracking-wider border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4">DNI</th>
                  <th className="py-3 px-4">Apellido y Nombre</th>
                  <th className="py-3 px-4">Curso / División</th>
                  <th className="py-3 px-4">Turno</th>
                  <th className="py-3 px-4">Detalle / Materias</th>
                  <th className="py-3 px-4 text-center">Cant. Desaprobados</th>
                  <th className="py-3 px-4 text-center">Menor Nota</th>
                  <th className="py-3 px-4 text-center">Promedio</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {resumen.detalles.desaprobados.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-400">
                      No se registran calificaciones desaprobadas (&lt; 6.00) actualmente.
                    </td>
                  </tr>
                ) : (
                  resumen.detalles.desaprobados.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50/80">
                      <td className="py-3 px-4 font-mono">{row.dni}</td>
                      <td className="py-3 px-4 font-bold text-[#1b2a4a]">{row.nombreCompleto}</td>
                      <td className="py-3 px-4">{row.cursoDivision}</td>
                      <td className="py-3 px-4">{row.turno}</td>
                      <td className="py-3 px-4 max-w-md">{row.materiasDetalle}</td>
                      <td className="py-3 px-4 text-center">
                        <span className="inline-block px-2.5 py-0.5 rounded bg-red-50 text-red-700 border border-red-200 font-bold">
                          {row.cantidad}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-center font-bold text-red-700">
                        {row.menorNota.toFixed(2)}
                      </td>
                      <td className="py-3 px-4 text-center">
                        {(() => {
                          const ep = evaluarEstadoPromedio(row.promedio);
                          return (
                            <span className={`inline-block px-2 py-0.5 rounded border font-bold ${ep.badgeClass}`}>
                              {ep.valor !== null ? `${ep.notaTextoComa} (${ep.porcentajeTexto})` : 'Sin evaluar'}
                            </span>
                          );
                        })()}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {kpiSeleccionado === 'aprobados' && (
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-slate-100 text-slate-600 font-bold uppercase tracking-wider border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4">DNI</th>
                  <th className="py-3 px-4">Apellido y Nombre</th>
                  <th className="py-3 px-4">Curso / División</th>
                  <th className="py-3 px-4">Turno</th>
                  <th className="py-3 px-4">Detalle / Materias</th>
                  <th className="py-3 px-4 text-center">Cant. Aprobados</th>
                  <th className="py-3 px-4 text-center">Mayor Nota</th>
                  <th className="py-3 px-4 text-center">Promedio</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {resumen.detalles.aprobados.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-400">
                      No se registran calificaciones aprobadas aún.
                    </td>
                  </tr>
                ) : (
                  resumen.detalles.aprobados.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50/80">
                      <td className="py-3 px-4 font-mono">{row.dni}</td>
                      <td className="py-3 px-4 font-bold text-[#1b2a4a]">{row.nombreCompleto}</td>
                      <td className="py-3 px-4">{row.cursoDivision}</td>
                      <td className="py-3 px-4">{row.turno}</td>
                      <td className="py-3 px-4 max-w-md">{row.materiasDetalle}</td>
                      <td className="py-3 px-4 text-center">
                        <span className="inline-block px-2.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold">
                          {row.cantidad}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-center font-bold text-emerald-700">
                        {row.mayorNota.toFixed(2)}
                      </td>
                      <td className="py-3 px-4 text-center">
                        {(() => {
                          const ep = evaluarEstadoPromedio(row.promedio);
                          return (
                            <span className={`inline-block px-2 py-0.5 rounded border font-bold ${ep.badgeClass}`}>
                              {ep.valor !== null ? `${ep.notaTextoComa} (${ep.porcentajeTexto})` : 'Sin evaluar'}
                            </span>
                          );
                        })()}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {kpiSeleccionado === 'promedio' && (
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-slate-100 text-slate-600 font-bold uppercase tracking-wider border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4">DNI</th>
                  <th className="py-3 px-4">Apellido y Nombre</th>
                  <th className="py-3 px-4">Curso / División</th>
                  <th className="py-3 px-4">Turno</th>
                  <th className="py-3 px-4 text-center">Notas / Eval.</th>
                  <th className="py-3 px-4 text-center">Aprobadas</th>
                  <th className="py-3 px-4 text-center">Desaprobadas</th>
                  <th className="py-3 px-4 text-center">Promedio Académico</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {resumen.detalles.promedios.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-400">
                      No hay promedios académicos calculados.
                    </td>
                  </tr>
                ) : (
                  resumen.detalles.promedios.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50/80">
                      <td className="py-3 px-4 font-mono">{row.dni}</td>
                      <td className="py-3 px-4 font-bold text-[#1b2a4a]">{row.nombreCompleto}</td>
                      <td className="py-3 px-4">{row.cursoDivision}</td>
                      <td className="py-3 px-4">{row.turno}</td>
                      <td className="py-3 px-4 text-center">{row.notasCargadas}</td>
                      <td className="py-3 px-4 text-center font-semibold text-emerald-700">{row.aprobadas}</td>
                      <td className="py-3 px-4 text-center font-semibold text-rose-700">{row.desaprobadas}</td>
                      <td className="py-3 px-4 text-center">
                        {(() => {
                          const ep = evaluarEstadoPromedio(row.promedio, {
                            tratarCeroComoSinEvaluar: row.notasCargadas === 0,
                          });
                          return (
                            <div className="inline-flex flex-col items-center gap-0.5">
                              <span
                                className={`inline-block px-2.5 py-0.5 rounded border font-bold ${ep.badgeClass}`}
                              >
                                {ep.valor !== null ? `${ep.notaTextoComa} (${ep.porcentajeTexto})` : 'Sin evaluar'}
                              </span>
                              <span className={`text-[10px] font-bold ${ep.textClass}`}>
                                {ep.estadoLabel}
                              </span>
                            </div>
                          );
                        })()}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="p-6 md:p-8 max-w-7xl mx-auto space-y-7 font-sans">
      {/* 1. Tarjeta de Bienvenida del Director */}
      <div className="bg-white rounded-2xl p-6 border border-slate-200/90 shadow-2xs flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-xl md:text-2xl font-extrabold text-[#1b2a4a] tracking-tight">
              ¡Bienvenido/a, {usuario?.nombre} {usuario?.apellido}!
            </h2>
            <span className="px-3 py-0.5 rounded-full bg-blue-50 text-blue-700 text-xs font-bold border border-blue-200/80">
              Director
            </span>
          </div>
          <p className="text-slate-500 text-sm mt-1">
            Panel del Sistema de Gestión Académica e Institucional — Instituto José Peña
          </p>
        </div>

        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-50 text-emerald-800 text-xs font-bold border border-emerald-200 shrink-0">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          <span>Período Lectivo 2026 Activo</span>
        </div>
      </div>

      {/* 2. Módulo de Alertas Tempranas y Notificaciones Directivas */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-[#1b2a4a]">
              Módulo de Alertas Tempranas y Notificaciones Directivas
            </h3>
            <p className="text-xs text-slate-500">
              Detección automática de promedio menor a 4,00, riesgo de condición libre RN-02 (≥ 15 / ≥ 20 sobre L=25), más de 3 sanciones y condicionalidad AEC (RN-03)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setCargandoAlertas(true);
                void cargarTableroYAlertas();
              }}
              disabled={cargandoAlertas}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${cargandoAlertas ? 'animate-spin' : ''}`} />
              <span>Actualizar</span>
            </button>

            <button
              type="button"
              onClick={() =>
                window.dispatchEvent(
                  new CustomEvent(DIRECTOR_OPEN_ALERTS_EVENT, {
                    detail: { categoria: filtroAlertaCat },
                  })
                )
              }
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#1b2a4a] hover:bg-[#23365c] text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
            >
              <Bell className="w-3.5 h-3.5 text-amber-300" />
              <span>Abrir Campana de Alertas ({alertasData.totalAlertas})</span>
            </button>
          </div>
        </div>

        {/* 4 Tarjetas resumen de detección automática */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {categoriasAlerta.map((cat) => {
            const IconComp = cat.icon;
            const activo = filtroAlertaCat === cat.key;
            const hayAlertas = cat.cantidad > 0;
            const esSancion = cat.key === 'sanciones_acumuladas';

            return (
              <button
                key={cat.key}
                type="button"
                onClick={() => setFiltroAlertaCat(activo ? 'todas' : cat.key)}
                className={`text-left bg-white rounded-xl p-5 border transition-colors cursor-pointer ${
                  activo
                    ? 'border-[#1b2a4a] ring-2 ring-[#1b2a4a]/15'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <p className="text-sm font-bold text-[#1b2a4a] leading-snug">{cat.titulo}</p>
                    <p className="text-xs text-slate-500">{cat.regla}</p>
                  </div>
                  <div
                    className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${
                      !hayAlertas
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : esSancion
                        ? 'bg-amber-50 text-amber-700 border-amber-200'
                        : 'bg-rose-50 text-[#a4161a] border-rose-200'
                    }`}
                  >
                    <IconComp className="w-4 h-4" />
                  </div>
                </div>

                <div className="mt-4 flex items-baseline justify-between gap-2 pt-3 border-t border-slate-100">
                  <div className="flex items-baseline gap-2">
                    <span className="text-2xl font-extrabold text-[#1b2a4a] tabular-nums">
                      {cargandoAlertas ? '...' : cat.cantidad}
                    </span>
                    <span className="text-xs text-slate-500">
                      {cat.cantidad === 1 ? 'alumno detectado' : 'alumnos detectados'}
                    </span>
                  </div>
                  <span
                    className={`text-xs font-bold ${
                      !hayAlertas
                        ? 'text-emerald-700'
                        : esSancion
                        ? 'text-amber-700'
                        : 'text-[#a4161a]'
                    }`}
                  >
                    {cat.estadoTexto}
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Panel centralizado de alertas detectadas */}
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
              <button
                type="button"
                onClick={() => setFiltroAlertaCat('todas')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  filtroAlertaCat === 'todas'
                    ? 'bg-white text-[#1b2a4a] shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Todas ({alertasData.totalAlertas})
              </button>
              <button
                type="button"
                onClick={() => setFiltroAlertaCat('promedio_desaprobado')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  filtroAlertaCat === 'promedio_desaprobado'
                    ? 'bg-white text-[#a4161a] shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Promedio &lt; 4 ({alertasData.resumen.promedioDesaprobado})
              </button>
              <button
                type="button"
                onClick={() => setFiltroAlertaCat('inasistencias_riesgo')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  filtroAlertaCat === 'inasistencias_riesgo'
                    ? 'bg-white text-[#a4161a] shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Inasistencias RN-02 ≥ 15 ({alertasData.resumen.inasistenciasRiesgo})
              </button>
              <button
                type="button"
                onClick={() => setFiltroAlertaCat('sanciones_acumuladas')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  filtroAlertaCat === 'sanciones_acumuladas'
                    ? 'bg-white text-amber-800 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Sanciones &gt; 3 ({alertasData.resumen.sancionesAcumuladas})
              </button>
              <button
                type="button"
                onClick={() => setFiltroAlertaCat('condicionalidad_convivencia')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  filtroAlertaCat === 'condicionalidad_convivencia'
                    ? 'bg-white text-[#842029] shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Condicional AEC ({alertasData.resumen.condicionalesConvivencia ?? 0})
              </button>
            </div>

            <div className="relative sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={busquedaAlerta}
                onChange={(e) => setBusquedaAlerta(e.target.value)}
                placeholder="Buscar por alumno, DNI o curso..."
                className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
              />
            </div>
          </div>

          {errorAlertas ? (
            <div className="p-6 text-center space-y-2">
              <p className="text-xs font-semibold text-[#a4161a]">{errorAlertas}</p>
              <button
                type="button"
                onClick={() => void cargarTableroYAlertas()}
                className="px-3 py-1.5 rounded-lg bg-[#1b2a4a] text-white text-xs font-semibold cursor-pointer"
              >
                Reintentar
              </button>
            </div>
          ) : cargandoAlertas ? (
            <div className="p-6 space-y-2.5">
              <div className="h-9 bg-slate-100 rounded animate-pulse" />
              <div className="h-9 bg-slate-100 rounded animate-pulse" />
            </div>
          ) : alertasFiltradas.length === 0 ? (
            <div className="py-8 px-6 text-center space-y-1.5">
              <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
              <p className="text-sm font-bold text-slate-800">
                No se detectaron alertas tempranas para los criterios seleccionados
              </p>
              <p className="text-xs text-slate-500">
                El sistema monitorea automáticamente promedios menores a 4,00, inasistencias RN-02 (≥ 15 Preventivo / ≥ 20 Crítico sobre L=25), más de 3 sanciones y sanciones graves RN-03 (Condicional).
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto max-h-72 overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 bg-slate-100 text-slate-600 font-bold border-b border-slate-200 z-10">
                  <tr>
                    <th className="py-2.5 px-4">DNI</th>
                    <th className="py-2.5 px-4">Estudiante</th>
                    <th className="py-2.5 px-4">Curso / Turno</th>
                    <th className="py-2.5 px-4">Tipo de Alerta</th>
                    <th className="py-2.5 px-4 text-center">Indicador</th>
                    <th className="py-2.5 px-4">Detalle / Tutor</th>
                    <th className="py-2.5 px-4 text-right">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-slate-700">
                  {alertasFiltradas.map((alerta) => {
                    const esCritica = alerta.semaforo === 'rojo' || alerta.severidad === 'critica';
                    return (
                      <tr key={alerta.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-2.5 px-4 font-mono tabular-nums font-semibold text-slate-700 whitespace-nowrap">
                          {alerta.dni}
                        </td>
                        <td className="py-2.5 px-4 font-bold text-[#1b2a4a] whitespace-nowrap">
                          {alerta.nombreCompleto}
                        </td>
                        <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap">
                          {alerta.cursoDivision} ({alerta.turno})
                        </td>
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          <span
                            className={`font-bold ${
                              esCritica ? 'text-[#a4161a]' : 'text-amber-700'
                            }`}
                          >
                            {alerta.tituloCategoria}
                          </span>
                          <span className="block text-[11px] text-slate-500">
                            {alerta.umbralTexto}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 text-center whitespace-nowrap">
                          <span
                            className={`inline-block px-2.5 py-0.5 rounded border font-extrabold tabular-nums ${
                              esCritica
                                ? 'bg-[#f8d7da] text-[#842029] border-[#f5c2c7]'
                                : 'bg-amber-50 text-amber-800 border-amber-300'
                            }`}
                          >
                            {alerta.valorPrincipal}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 max-w-xs">
                          <span className="block truncate font-medium text-slate-700" title={alerta.detalle}>
                            {alerta.detalle}
                          </span>
                          <span className="block text-[11px] text-slate-500 truncate">
                            Tutor: {alerta.tutorPadre}
                          </span>
                          {alerta.categoria === 'condicionalidad_convivencia' && (
                            <div className="flex flex-wrap items-center gap-1 mt-1">
                              <span
                                className={`inline-block px-1.5 py-0.5 rounded border text-[10px] font-bold ${
                                  alerta.estadoGabinete === 'Intervención completada'
                                    ? 'bg-[#d1e7dd] text-[#0f5132] border-[#badbcc]'
                                    : 'bg-amber-50 text-amber-800 border-amber-300'
                                }`}
                              >
                                Gabinete: {alerta.estadoGabinete || 'Pendiente'}
                              </span>
                              <span
                                className={`inline-block px-1.5 py-0.5 rounded border text-[10px] font-bold ${
                                  alerta.estadoNotificacionTutor === 'Firmada / Acuse de Recibo'
                                    ? 'bg-[#d1e7dd] text-[#0f5132] border-[#badbcc]'
                                    : 'bg-rose-50 text-rose-800 border-rose-200'
                                }`}
                              >
                                Firma: {alerta.estadoNotificacionTutor === 'Firmada / Acuse de Recibo' ? 'Firmada' : 'Pendiente'}
                              </span>
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onNavigate(alerta.rutaDestino)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-[#003566] font-bold text-xs cursor-pointer transition-colors"
                          >
                            <span>{alerta.rutaDestino === 'asistencias' ? 'Asistencias' : 'Gestionar'}</span>
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {/* 3. Resumen General de la Institución (7 indicadores interactivos + Descargar todo PDF) */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-[#1b2a4a]">Resumen General de la Institución</h3>
            <p className="text-xs text-slate-500">
              Datos consolidados en tiempo real — Hacé clic sobre un indicador para ver su grilla detallada
            </p>
          </div>

          <button
            type="button"
            disabled={cargando || !resumen || descargandoPdf}
            onClick={handleDescargarTodoPdf}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#1d3557] hover:bg-[#152741] text-white text-xs font-bold shadow-xs transition-colors cursor-pointer disabled:opacity-50"
          >
            <Download className="w-4 h-4" />
            <span>{descargandoPdf ? 'Generando PDF...' : 'Descargar todo (Archivo PDF)'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {kpis.map((kpi) => {
            const IconComp = kpi.icon;
            const activo = kpiSeleccionado === kpi.key;
            return (
              <button
                key={kpi.key}
                type="button"
                onClick={() => setKpiSeleccionado(activo ? null : kpi.key)}
                className={`text-left bg-white rounded-2xl p-5 border transition-all cursor-pointer ${
                  activo
                    ? 'border-[#1b2a4a] ring-2 ring-[#1b2a4a]/20 shadow-md -translate-y-0.5'
                    : 'border-slate-200/90 shadow-2xs hover:shadow-md hover:-translate-y-0.5'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    {kpi.label}
                  </span>
                  <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border ${kpi.accentClass}`}>
                    {kpi.badge}
                  </span>
                </div>
                <div className="mt-3 flex items-center justify-between gap-2">
                  <p className="text-3xl font-black tracking-tight text-[#1b2a4a]">
                    {kpi.value}
                  </p>
                  <div className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${kpi.accentClass}`}>
                    <IconComp className="w-4 h-4" />
                  </div>
                </div>
                <p className="text-[11px] font-semibold text-blue-700 mt-2">
                  {activo ? 'Ocultar detalle' : 'Ver grilla detallada →'}
                </p>
              </button>
            );
          })}
        </div>

        {renderGrillaDetalle()}
      </section>
    </div>
  );
};
