/**
 * @archivo src/components/views/DirectorReportesView.tsx
 * @descripción Centro de Reportes Ejecutivos para el Rol Director (Instituto "José Peña" · Nivel Secundario).
 * Reúne los 6 reportes estratégicos en PDF con KPIs previos al detalle, filtros contextuales,
 * previsualización tabular en tiempo real y sello inmutable dd-mm-aaaa hh:mm.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  FileDown,
  FileSpreadsheet,
  Filter,
  Loader2,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { IUser } from '../../types.js';
import { ComboBox } from '../ComboBox.js';
import { NoDocenteReportesView } from './NoDocenteReportesView.js';
import {
  exportarPDFGestionDirectiva,
  ReporteEjecutivoClientPayload,
  ReporteKPIClient,
  TipoReporteEjecutivoClient,
} from '../../utils/pdfGestionDirectiva.js';
import { obtenerTextoFechaHora } from '../../utils/fechaHoraPdf.js';
import { validarRangoFechas } from '../../utils/dateRangeFilter.js';

interface DirectorReportesViewProps {
  usuario: IUser | null;
}

interface CatalogoReporteMeta {
  id: TipoReporteEjecutivoClient;
  tituloCorto: string;
  descripcion: string;
  focoLabel: string;
  icon: React.ReactNode;
}

const CATALOGO_REPORTES: CatalogoReporteMeta[] = [
  {
    id: 'rendimiento_semaforo',
    tituloCorto: 'Rendimiento Académico y Semáforo',
    descripcion: 'Notas trimestrales (T1–T3), promedio (P) y foco en recuperación.',
    focoLabel: 'Solo en recuperación / desaprobados (< 7,00)',
    icon: <BarChart3 className="w-4 h-4 shrink-0" />,
  },
  {
    id: 'alertas_tempranas',
    tituloCorto: 'Alertas Tempranas',
    descripcion: 'Inasistencias 15–19,75 y ≥ 20 (L=25), promedios < 4 y estado Condicional.',
    focoLabel: 'Solo alertas críticas',
    icon: <AlertTriangle className="w-4 h-4 shrink-0" />,
  },
  {
    id: 'asistencias_consolidado',
    tituloCorto: 'Consolidado de Asistencias',
    descripcion: 'Fracciones (0 / 0,25 / 0,50 / 1,00), porcentaje del límite anual y riesgo libre.',
    focoLabel: 'Solo en Alerta Preventiva o Crítica (≥ 15)',
    icon: <CalendarClock className="w-4 h-4 shrink-0" />,
  },
  {
    id: 'convivencia_sanciones',
    tituloCorto: 'Convivencia, Sanciones y AEC',
    descripcion: 'Niveles 1–3, condicionalidad y notificación o firma del tutor.',
    focoLabel: 'Solo Nivel 3 / Estado Condicional',
    icon: <ShieldAlert className="w-4 h-4 shrink-0" />,
  },
  {
    id: 'personal_novedades',
    tituloCorto: 'Inasistencias del Personal',
    descripcion: 'Agentes Docentes y No Docentes, licencias, actas y estado de confirmación.',
    focoLabel: 'Excluir presentes (solo novedades)',
    icon: <Users className="w-4 h-4 shrink-0" />,
  },
  {
    id: 'auditoria_cierre',
    tituloCorto: 'Auditoría y Cierre Trimestral',
    descripcion: 'Estado T1–T3, tickets TKT, rectificaciones y usuario responsable.',
    focoLabel: 'Solo cambios críticos / rectificaciones',
    icon: <ShieldCheck className="w-4 h-4 shrink-0" />,
  },
];

const FILAS_POR_PAGINA = 12;

function resolverEstiloKpi(tono: ReporteKPIClient['tono']): {
  topBar: string;
  valorText: string;
} {
  switch (tono) {
    case 'verde':
      return { topBar: 'bg-emerald-600', valorText: 'text-emerald-800' };
    case 'amarillo':
      return { topBar: 'bg-amber-500', valorText: 'text-amber-800' };
    case 'rojo':
      return { topBar: 'bg-rose-600', valorText: 'text-rose-800' };
    case 'navy':
      return { topBar: 'bg-[#1b2a4a]', valorText: 'text-[#1b2a4a]' };
    default:
      return { topBar: 'bg-slate-400', valorText: 'text-slate-900' };
  }
}

function renderCeldaSemaforo(textoRaw: string | number, semaforo?: string) {
  const texto = String(textoRaw ?? '-');
  const low = texto.toLowerCase();
  const esRojo =
    semaforo === 'rojo' ||
    low.includes('rojo') ||
    low.includes('crítica') ||
    low.includes('critica') ||
    low.includes('desaprobado') ||
    low.includes('condicional') ||
    low.includes('ausente') ||
    low.includes('desaprobada');
  const esAmarillo =
    !esRojo &&
    (semaforo === 'amarillo' ||
      low.includes('amarillo') ||
      low.includes('prevent') ||
      low.includes('recuper') ||
      low.includes('pendiente') ||
      low.includes('apercib') ||
      low.includes('tardanza') ||
      low.includes('licencia') ||
      low.includes('seguimiento'));
  const esVerde =
    !esRojo &&
    !esAmarillo &&
    (semaforo === 'verde' ||
      low.includes('verde') ||
      low.includes('aprobado') ||
      low.includes('aprobada') ||
      low.includes('regular') ||
      low.includes('presente') ||
      low.includes('completada') ||
      low.includes('firmada'));

  const cls = esRojo
    ? 'bg-rose-50 text-rose-900 border-rose-200'
    : esAmarillo
      ? 'bg-amber-50 text-amber-900 border-amber-200'
      : esVerde
        ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
        : 'bg-slate-100 text-slate-700 border-slate-200';

  const dot = esRojo
    ? 'bg-rose-600'
    : esAmarillo
      ? 'bg-amber-500'
      : esVerde
        ? 'bg-emerald-600'
        : 'bg-slate-400';

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border text-[11px] font-semibold whitespace-nowrap ${cls}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dot}`} />
      <span>{texto}</span>
    </span>
  );
}

export const DirectorReportesView: React.FC<DirectorReportesViewProps> = ({ usuario }) => {
  const [modoVista, setModoVista] = useState<'ejecutivos' | 'multifiltro'>('ejecutivos');
  const [tipoReporte, setTipoReporte] = useState<TipoReporteEjecutivoClient>('rendimiento_semaforo');

  // Filtros contextuales compartidos
  const [cursoDivision, setCursoDivision] = useState('Todos');
  const [trimestre, setTrimestre] = useState<'todos' | '1' | '2' | '3'>('todos');
  const [fechaDesde, setFechaDesde] = useState('');
  const [fechaHasta, setFechaHasta] = useState('');
  const [soloRiesgo, setSoloRiesgo] = useState(false);
  const [semaforo, setSemaforo] = useState<'todos' | 'verde' | 'amarillo' | 'rojo' | 'gris'>('todos');
  const [categoria, setCategoria] = useState('todas');
  const [nivelGravedad, setNivelGravedad] = useState<'todos' | '1' | '2' | '3'>('todos');
  const [rolPersonal, setRolPersonal] = useState<'Todos' | 'Docente' | 'No Docente'>('Todos');
  const [estadoFiltro, setEstadoFiltro] = useState('todos');
  const [search, setSearch] = useState('');

  // Estado de respuesta
  const [payload, setPayload] = useState<ReporteEjecutivoClientPayload | null>(null);
  const [cargando, setCargando] = useState(true);
  const [exportandoPdf, setExportandoPdf] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [exitoPdfMsg, setExitoPdfMsg] = useState<string | null>(null);
  const [paginaActual, setPaginaActual] = useState(1);

  const reporteActivoMeta = useMemo(
    () => CATALOGO_REPORTES.find((r) => r.id === tipoReporte) || CATALOGO_REPORTES[0],
    [tipoReporte]
  );

  const consultarReporte = useCallback(
    async (paramsOverride?: Partial<{
      tipoReporte: TipoReporteEjecutivoClient;
      cursoDivision: string;
      trimestre: 'todos' | '1' | '2' | '3';
      fechaDesde: string;
      fechaHasta: string;
      soloRiesgo: boolean;
      semaforo: 'todos' | 'verde' | 'amarillo' | 'rojo' | 'gris';
      categoria: string;
      nivelGravedad: 'todos' | '1' | '2' | '3';
      rolPersonal: 'Todos' | 'Docente' | 'No Docente';
      estadoFiltro: string;
      search: string;
    }>) => {
      const f = {
        tipoReporte: paramsOverride?.tipoReporte ?? tipoReporte,
        cursoDivision: paramsOverride?.cursoDivision ?? cursoDivision,
        trimestre: paramsOverride?.trimestre ?? trimestre,
        fechaDesde: paramsOverride?.fechaDesde ?? fechaDesde,
        fechaHasta: paramsOverride?.fechaHasta ?? fechaHasta,
        soloRiesgo: paramsOverride?.soloRiesgo ?? soloRiesgo,
        semaforo: paramsOverride?.semaforo ?? semaforo,
        categoria: paramsOverride?.categoria ?? categoria,
        nivelGravedad: paramsOverride?.nivelGravedad ?? nivelGravedad,
        rolPersonal: paramsOverride?.rolPersonal ?? rolPersonal,
        estadoFiltro: paramsOverride?.estadoFiltro ?? estadoFiltro,
        search: paramsOverride?.search ?? search,
      };

      const errFecha = validarRangoFechas(f.fechaDesde, f.fechaHasta);
      if (errFecha) {
        setErrorMsg(errFecha);
        return;
      }

      setCargando(true);
      setErrorMsg(null);
      try {
        const token = localStorage.getItem('token');
        const qs = new URLSearchParams();
        qs.set('tipoReporte', f.tipoReporte);
        if (f.cursoDivision && f.cursoDivision !== 'Todos') qs.set('cursoDivision', f.cursoDivision);
        if (f.trimestre !== 'todos') qs.set('trimestre', f.trimestre);
        if (f.fechaDesde) qs.set('fechaDesde', f.fechaDesde);
        if (f.fechaHasta) qs.set('fechaHasta', f.fechaHasta);
        if (f.soloRiesgo) qs.set('soloRiesgo', 'true');
        if (f.semaforo !== 'todos') qs.set('semaforo', f.semaforo);
        if (f.categoria !== 'todas') qs.set('categoria', f.categoria);
        if (f.nivelGravedad !== 'todos') qs.set('nivelGravedad', f.nivelGravedad);
        if (f.rolPersonal !== 'Todos') qs.set('rolPersonal', f.rolPersonal);
        if (f.estadoFiltro !== 'todos') qs.set('estado', f.estadoFiltro);
        if (f.search.trim()) qs.set('search', f.search.trim());

        const res = await fetch(`/api/reportes/ejecutivo?${qs.toString()}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) {
          const errBody = await res.json().catch(() => ({}));
          throw new Error(errBody.error || 'No se pudo obtener el reporte solicitado.');
        }

        const data: ReporteEjecutivoClientPayload = await res.json();
        setPayload(data);
        setPaginaActual(1);
      } catch (err: any) {
        setErrorMsg(err.message || 'Error de conexión al generar vista previa del reporte.');
      } finally {
        setCargando(false);
      }
    },
    [
      tipoReporte,
      cursoDivision,
      trimestre,
      fechaDesde,
      fechaHasta,
      soloRiesgo,
      semaforo,
      categoria,
      nivelGravedad,
      rolPersonal,
      estadoFiltro,
      search,
    ]
  );

  // Al cambiar de tipo de reporte, resetear filtros específicos incompatibles y consultar
  const seleccionarTipoReporte = (nuevoTipo: TipoReporteEjecutivoClient) => {
    setTipoReporte(nuevoTipo);
    setSoloRiesgo(false);
    setSemaforo('todos');
    setCategoria('todas');
    setNivelGravedad('todos');
    setRolPersonal('Todos');
    setEstadoFiltro('todos');
    setTrimestre('todos');
    setExitoPdfMsg(null);
    consultarReporte({
      tipoReporte: nuevoTipo,
      soloRiesgo: false,
      semaforo: 'todos',
      categoria: 'todas',
      nivelGravedad: 'todos',
      rolPersonal: 'Todos',
      estadoFiltro: 'todos',
      trimestre: 'todos',
    });
  };

  useEffect(() => {
    consultarReporte({ tipoReporte: 'rendimiento_semaforo' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleLimpiarFiltros = () => {
    setCursoDivision('Todos');
    setTrimestre('todos');
    setFechaDesde('');
    setFechaHasta('');
    setSoloRiesgo(false);
    setSemaforo('todos');
    setCategoria('todas');
    setNivelGravedad('todos');
    setRolPersonal('Todos');
    setEstadoFiltro('todos');
    setSearch('');
    setExitoPdfMsg(null);
    consultarReporte({
      cursoDivision: 'Todos',
      trimestre: 'todos',
      fechaDesde: '',
      fechaHasta: '',
      soloRiesgo: false,
      semaforo: 'todos',
      categoria: 'todas',
      nivelGravedad: 'todos',
      rolPersonal: 'Todos',
      estadoFiltro: 'todos',
      search: '',
    });
  };

  const handleAplicarFiltros = (e: React.FormEvent) => {
    e.preventDefault();
    setExitoPdfMsg(null);
    consultarReporte();
  };

  const handleToggleSoloRiesgo = () => {
    const nuevo = !soloRiesgo;
    setSoloRiesgo(nuevo);
    setExitoPdfMsg(null);
    consultarReporte({ soloRiesgo: nuevo });
  };

  const handleDescargarPdf = () => {
    if (!payload) return;
    setExportandoPdf(true);
    setErrorMsg(null);
    try {
      const archivo = exportarPDFGestionDirectiva(payload, usuario);
      setExitoPdfMsg(`PDF generado y descargado: ${archivo} (${obtenerTextoFechaHora()})`);
    } catch (err: any) {
      setErrorMsg(err.message || 'No se pudo generar el archivo PDF.');
    } finally {
      setExportandoPdf(false);
    }
  };

  const filas = payload?.filas || [];
  const totalPaginas = Math.max(1, Math.ceil(filas.length / FILAS_POR_PAGINA));
  const inicioIdx = (paginaActual - 1) * FILAS_POR_PAGINA;
  const finIdx = Math.min(inicioIdx + FILAS_POR_PAGINA, filas.length);
  const filasPagina = filas.slice(inicioIdx, finIdx);
  const cursosDisponibles = payload?.opcionesFiltro?.cursosDivisiones || [];
  const periodosTrimestre = payload?.opcionesFiltro?.periodosTrimestre || [];

  const usaCursoDivision =
    tipoReporte === 'rendimiento_semaforo' ||
    tipoReporte === 'alertas_tempranas' ||
    tipoReporte === 'asistencias_consolidado' ||
    tipoReporte === 'convivencia_sanciones';
  const usaTrimestre = tipoReporte === 'rendimiento_semaforo' || tipoReporte === 'auditoria_cierre';
  const usaFechas = tipoReporte !== 'alertas_tempranas';

  return (
    <div className="p-5 md:p-8 max-w-7xl mx-auto space-y-6 font-sans text-slate-800">
      {/* Cabecera Institucional Limpia */}
      <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-4 border-b border-slate-200">
        <div className="space-y-1">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Instituto "José Peña" · Nivel Secundario · Dirección
          </p>
          <h1 className="text-2xl font-bold text-[#1b2a4a] tracking-tight">
            Centro de Reportes Oficiales
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Selector de Modo de Vista */}
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5">
            <button
              type="button"
              onClick={() => setModoVista('ejecutivos')}
              className={`px-3 py-2 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                modoVista === 'ejecutivos'
                  ? 'bg-white text-[#1b2a4a] shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              6 Reportes Directivos
            </button>
            <button
              type="button"
              onClick={() => setModoVista('multifiltro')}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                modoVista === 'multifiltro'
                  ? 'bg-white text-[#1b2a4a] shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
              <span>Nómina Multifiltro</span>
            </button>
          </div>

          {modoVista === 'ejecutivos' && (
            <button
              type="button"
              onClick={handleDescargarPdf}
              disabled={cargando || exportandoPdf || !payload}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#1b2a4a] hover:bg-[#243761] text-white text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              {exportandoPdf ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              ) : (
                <FileDown className="w-4 h-4 shrink-0" />
              )}
              <span>Descargar PDF</span>
            </button>
          )}
        </div>
      </header>

      {modoVista === 'multifiltro' ? (
        <NoDocenteReportesView sinContenedor />
      ) : (
        <>
          {/* 1. Selector Práctico de los 6 Reportes de Gestión */}
          <section aria-label="Tipos de reporte de gestión" className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                1. Seleccione el reporte a emitir
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {CATALOGO_REPORTES.map((item, idx) => {
                const activo = tipoReporte === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => seleccionarTipoReporte(item.id)}
                    className={`text-left p-3.5 rounded-xl border transition-colors cursor-pointer flex items-start gap-3 ${
                      activo
                        ? 'bg-[#1b2a4a] border-[#1b2a4a] text-white'
                        : 'bg-white border-slate-200 text-slate-800 hover:border-slate-300 hover:bg-slate-50/70'
                    }`}
                  >
                    <div
                      className={`mt-0.5 w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                        activo ? 'bg-white/15 text-[#e5c47d]' : 'bg-slate-100 text-[#1b2a4a]'
                      }`}
                    >
                      {item.icon}
                    </div>
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`text-[11px] font-mono font-semibold ${
                            activo ? 'text-[#e5c47d]' : 'text-slate-400'
                          }`}
                        >
                          0{idx + 1}
                        </span>
                        <span className="text-xs font-bold truncate">{item.tituloCorto}</span>
                      </div>
                      <p
                        className={`text-[11px] leading-snug line-clamp-2 ${
                          activo ? 'text-slate-200' : 'text-slate-500'
                        }`}
                      >
                        {item.descripcion}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 2. Barra de Filtros Contextuales */}
          <section
            aria-label="Filtros del reporte"
            className="bg-white rounded-xl border border-slate-200 p-4 space-y-3"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2 text-xs font-bold text-[#1b2a4a]">
                <Filter className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <span>2. Filtros del corte · {reporteActivoMeta.tituloCorto}</span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleToggleSoloRiesgo}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    soloRiesgo
                      ? 'bg-rose-50 border-rose-300 text-rose-800'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <ClipboardCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>{reporteActivoMeta.focoLabel}</span>
                </button>

                <button
                  type="button"
                  onClick={handleLimpiarFiltros}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                  <span>Limpiar</span>
                </button>
              </div>
            </div>

            <form
              onSubmit={handleAplicarFiltros}
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end"
            >
              {/* Búsqueda rápida */}
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Buscar estudiante, agente, DNI, materia o ticket
                </label>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Ej. García, 45123..., Matemática, TKT-..."
                    className="w-full pl-8 pr-3 py-2 text-xs rounded-lg border border-slate-300 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/30 focus:border-[#1b2a4a]"
                  />
                </div>
              </div>

              {/* Curso / División */}
              {usaCursoDivision && (
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Curso / División
                  </label>
                  <ComboBox
                    value={cursoDivision}
                    onChange={(e) => setCursoDivision(e.target.value)}
                    placeholder="Buscar curso / división..."
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/30"
                  >
                    <option value="Todos">Todos</option>
                    {cursosDisponibles.map((cd) => (
                      <option key={cd} value={cd}>
                        {cd}
                      </option>
                    ))}
                  </ComboBox>
                </div>
              )}

              {/* Trimestre */}
              {usaTrimestre && (
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Trimestre
                  </label>
                  <ComboBox
                    value={trimestre}
                    onChange={(e) => setTrimestre(e.target.value as 'todos' | '1' | '2' | '3')}
                    placeholder="Buscar trimestre..."
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/30"
                  >
                    <option value="todos">Todos (T1–T3)</option>
                    <option value="1">1° Trimestre</option>
                    <option value="2">2° Trimestre</option>
                    <option value="3">3° Trimestre</option>
                  </ComboBox>
                </div>
              )}

              {/* Filtro específico por tipo de reporte */}
              {tipoReporte === 'rendimiento_semaforo' && (
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Semáforo Académico
                  </label>
                  <ComboBox
                    value={semaforo}
                    onChange={(e) => setSemaforo(e.target.value as any)}
                    placeholder="Buscar estado..."
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/30"
                  >
                    <option value="todos">Todos los estados</option>
                    <option value="verde">Verde · Aprobado (≥ 7)</option>
                    <option value="amarillo">Amarillo · Recuperación (4–6,99)</option>
                    <option value="rojo">Rojo · Desaprobado (&lt; 4)</option>
                    <option value="gris">Gris · Sin evaluar</option>
                  </ComboBox>
                </div>
              )}

              {tipoReporte === 'alertas_tempranas' && (
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Eje de Alerta
                  </label>
                  <ComboBox
                    value={categoria}
                    onChange={(e) => setCategoria(e.target.value)}
                    placeholder="Buscar eje de alerta..."
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/30"
                  >
                    <option value="todas">Todas las alertas</option>
                    <option value="inasistencias_riesgo">Inasistencias (≥ 15 / L=25)</option>
                    <option value="promedio_desaprobado">Promedio Desaprobado (&lt; 4,00)</option>
                    <option value="condicionalidad_convivencia">Estado Condicional</option>
                    <option value="sanciones_acumuladas">Sanciones Acumuladas (&gt; 3)</option>
                  </ComboBox>
                </div>
              )}

              {tipoReporte === 'asistencias_consolidado' && (
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Estado de Asistencia
                  </label>
                  <ComboBox
                    value={semaforo}
                    onChange={(e) => setSemaforo(e.target.value as any)}
                    placeholder="Buscar estado..."
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/30"
                  >
                    <option value="todos">Todos los estados</option>
                    <option value="verde">Verde · Regular (&lt; 15)</option>
                    <option value="amarillo">Amarillo · Preventiva (15–19,75)</option>
                    <option value="rojo">Rojo · Crítica (≥ 20)</option>
                  </ComboBox>
                </div>
              )}

              {tipoReporte === 'convivencia_sanciones' && (
                <>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Nivel AEC
                    </label>
                    <ComboBox
                      value={nivelGravedad}
                      onChange={(e) => setNivelGravedad(e.target.value as any)}
                      placeholder="Buscar nivel AEC..."
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/30"
                    >
                      <option value="todos">Todos los niveles</option>
                      <option value="1">Nivel 1 · Observación</option>
                      <option value="2">Nivel 2 · Apercibimiento</option>
                      <option value="3">Nivel 3 · Sanción Grave</option>
                    </ComboBox>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Seguimiento
                    </label>
                    <ComboBox
                      value={estadoFiltro}
                      onChange={(e) => setEstadoFiltro(e.target.value)}
                      placeholder="Buscar seguimiento..."
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/30"
                    >
                      <option value="todos">Todos</option>
                      <option value="condicional">Estado Condicional</option>
                      <option value="pendiente_firma">Pendiente Firma Tutor</option>
                    </ComboBox>
                  </div>
                </>
              )}

              {tipoReporte === 'personal_novedades' && (
                <>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Rol del Personal
                    </label>
                    <ComboBox
                      value={rolPersonal}
                      onChange={(e) => setRolPersonal(e.target.value as any)}
                      placeholder="Buscar rol..."
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/30"
                    >
                      <option value="Todos">Docente y No Docente</option>
                      <option value="Docente">Solo Docente</option>
                      <option value="No Docente">Solo No Docente</option>
                    </ComboBox>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Confirmación / Tipo
                    </label>
                    <ComboBox
                      value={estadoFiltro}
                      onChange={(e) => setEstadoFiltro(e.target.value)}
                      placeholder="Buscar estado..."
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/30"
                    >
                      <option value="todos">Todos los estados</option>
                      <option value="Pendiente">Pendiente</option>
                      <option value="Aprobada">Aprobada</option>
                      <option value="Desaprobada">Desaprobada</option>
                      <option value="Ausente">Ausente</option>
                      <option value="Licencia">Licencia</option>
                      <option value="Tardanza">Tardanza</option>
                      <option value="Presente">Presente</option>
                    </ComboBox>
                  </div>
                </>
              )}

              {tipoReporte === 'auditoria_cierre' && (
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Módulo Auditado
                  </label>
                  <ComboBox
                    value={categoria}
                    onChange={(e) => setCategoria(e.target.value)}
                    placeholder="Buscar módulo..."
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/30"
                  >
                    <option value="todas">Todos los módulos</option>
                    <option value="calificacion">Calificaciones / Rectificaciones</option>
                    <option value="asistencia">Asistencias</option>
                    <option value="sancion">Sanciones / Convivencia</option>
                    <option value="usuario_vinculo">Usuarios, Roles y Bajas Lógicas</option>
                  </ComboBox>
                </div>
              )}

              {/* Rango de Fechas */}
              {usaFechas && (
                <>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Fecha Desde
                    </label>
                    <input
                      type="date"
                      value={fechaDesde}
                      max={fechaHasta || undefined}
                      onChange={(e) => {
                        const val = e.target.value;
                        setFechaDesde(val);
                        setErrorMsg(validarRangoFechas(val, fechaHasta));
                      }}
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white text-slate-800 tabular-nums focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/30"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Fecha Hasta
                    </label>
                    <input
                      type="date"
                      value={fechaHasta}
                      min={fechaDesde || undefined}
                      onChange={(e) => {
                        const val = e.target.value;
                        setFechaHasta(val);
                        setErrorMsg(validarRangoFechas(fechaDesde, val));
                      }}
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white text-slate-800 tabular-nums focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/30"
                    />
                  </div>
                </>
              )}

              <div>
                <button
                  type="submit"
                  disabled={cargando}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-slate-900 hover:bg-[#1b2a4a] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                >
                  {cargando ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  ) : (
                    <Search className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>Actualizar vista</span>
                </button>
              </div>
            </form>
          </section>

          {/* Mensajes de Error o Descarga Exitosa */}
          {errorMsg && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
              {errorMsg}
            </div>
          )}

          {exitoPdfMsg && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{exitoPdfMsg}</span>
            </div>
          )}

          {/* Estado de Períodos Trimestrales en Reporte de Auditoría y Cierre */}
          {tipoReporte === 'auditoria_cierre' && periodosTrimestre.length > 0 && (
            <section className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {periodosTrimestre.map((p) => {
                const cerrado = p.estado === 'cerrado';
                return (
                  <div
                    key={p.trimestre}
                    className="bg-white rounded-xl border border-slate-200 px-4 py-3 flex items-center justify-between gap-3"
                  >
                    <div>
                      <p className="text-xs font-bold text-[#1b2a4a]">
                        {p.trimestre}° Trimestre · Ciclo {p.anioLectivo}
                      </p>
                      <p className="text-[11px] text-slate-500 tabular-nums">
                        {p.actualizadoPorNombre} · {p.fechaCambioTexto}
                      </p>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded border text-[11px] font-semibold whitespace-nowrap ${
                        cerrado
                          ? 'bg-slate-100 text-slate-800 border-slate-300'
                          : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      }`}
                    >
                      {cerrado ? 'Cerrado' : 'Abierto'}
                    </span>
                  </div>
                );
              })}
            </section>
          )}

          {/* 3. Indicadores Resumidos (KPIs) arriba del detalle */}
          <section aria-label="Indicadores del reporte" className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                3. Resumen ejecutivo (incluido al inicio del PDF)
              </h2>
              {payload && (
                <p className="text-[11px] text-slate-500 tabular-nums">
                  Corte: <span className="font-mono font-medium text-slate-700">{payload.emitidoEnTexto}</span>
                  {' · '}
                  {payload.totalRegistros} registro(s) filtrados
                </p>
              )}
            </div>

            {cargando && !payload ? (
              <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
                {[1, 2, 3, 4, 5].map((n) => (
                  <div
                    key={n}
                    className="h-20 rounded-xl border border-slate-200 bg-white animate-pulse"
                  />
                ))}
              </div>
            ) : (
              <div
                className={`grid grid-cols-2 sm:grid-cols-3 ${
                  (payload?.kpis?.length || 0) === 4 ? 'lg:grid-cols-4' : 'lg:grid-cols-5'
                } gap-3`}
              >
                {(payload?.kpis || []).map((kpi) => {
                  const st = resolverEstiloKpi(kpi.tono);
                  return (
                    <div
                      key={kpi.id}
                      className="bg-white rounded-xl border border-slate-200 overflow-hidden"
                    >
                      <div className={`h-1 w-full ${st.topBar}`} />
                      <div className="p-3.5 space-y-1">
                        <p className="text-[11px] font-semibold text-slate-500 truncate">
                          {kpi.label}
                        </p>
                        <p className={`text-xl font-bold tabular-nums tracking-tight ${st.valorText}`}>
                          {kpi.valor}
                        </p>
                        {kpi.sublabel && (
                          <p className="text-[11px] text-slate-500 truncate">{kpi.sublabel}</p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* 4. Previsualización Tabular Exacta del PDF */}
          <section aria-label="Detalle de registros del reporte" className="space-y-2.5">
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
              {/* Barra superior de contexto */}
              <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-col md:flex-row md:items-center justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-[#1b2a4a] truncate">
                    {payload?.titulo || reporteActivoMeta.tituloCorto}
                  </h3>
                  <p className="text-[11px] text-slate-500 truncate">
                    {payload?.proposito || reporteActivoMeta.descripcion}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleDescargarPdf}
                  disabled={cargando || exportandoPdf || !payload}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-[#1b2a4a] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                >
                  <FileDown className="w-3.5 h-3.5 shrink-0" />
                  <span>Descargar PDF ({payload?.totalRegistros ?? 0})</span>
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[#1b2a4a] font-semibold">
                      {(payload?.columnas || []).map((col) => (
                        <th
                          key={col.key}
                          className={`py-3 px-3.5 whitespace-nowrap ${
                            col.align === 'right' ? 'text-right' : 'text-left'
                          }`}
                        >
                          {col.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-700">
                    {cargando ? (
                      <tr>
                        <td
                          colSpan={Math.max(1, payload?.columnas.length || 6)}
                          className="py-12 text-center text-slate-500"
                        >
                          <div className="inline-flex items-center gap-2">
                            <Loader2 className="w-4 h-4 animate-spin text-[#1b2a4a]" />
                            <span>Consolidando registros desde la base institucional...</span>
                          </div>
                        </td>
                      </tr>
                    ) : filasPagina.length === 0 ? (
                      <tr>
                        <td
                          colSpan={Math.max(1, payload?.columnas.length || 6)}
                          className="py-12 text-center text-slate-500"
                        >
                          No existen registros que coincidan con los filtros aplicados. Ajuste el curso, rango de fechas o búsqueda.
                        </td>
                      </tr>
                    ) : (
                      filasPagina.map((fila) => (
                        <tr key={fila.id} className="hover:bg-slate-50/80 transition-colors">
                          {(payload?.columnas || []).map((col, idxCol) => {
                            const valor = fila.celdas[col.key] ?? '-';
                            const esNumericaOFecha =
                              col.tipo === 'numero' || col.tipo === 'fecha' || col.align === 'right';
                            const esSemaforo =
                              col.tipo === 'semaforo' || col.key === 'condicionalidad';

                            return (
                              <td
                                key={col.key}
                                className={`py-2.5 px-3.5 ${
                                  col.align === 'right' ? 'text-right' : 'text-left'
                                } ${esNumericaOFecha ? 'tabular-nums whitespace-nowrap' : ''} ${
                                  idxCol === 0 ? 'font-semibold text-slate-900 whitespace-nowrap' : ''
                                }`}
                              >
                                {esSemaforo ? (
                                  renderCeldaSemaforo(valor, fila.semaforo)
                                ) : (
                                  <span className="break-words">{String(valor)}</span>
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {/* Pie de tabla: Paginación */}
              <div className="px-4 py-3 bg-slate-50/70 border-t border-slate-200 flex items-center justify-end gap-3 text-[11px] text-slate-500">
                <div className="flex items-center gap-3 shrink-0 tabular-nums">
                  <span>
                    {filas.length === 0
                      ? '0 de 0 registros'
                      : `Mostrando ${inicioIdx + 1}–${finIdx} de ${filas.length}`}
                  </span>
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setPaginaActual((p) => Math.max(1, p - 1))}
                      disabled={paginaActual <= 1}
                      aria-label="Página anterior"
                      className="p-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 disabled:opacity-40 cursor-pointer"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setPaginaActual((p) => Math.min(totalPaginas, p + 1))}
                      disabled={paginaActual >= totalPaginas}
                      aria-label="Página siguiente"
                      className="p-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 disabled:opacity-40 cursor-pointer"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </section>
        </>
      )}
    </div>
  );
};
