/**
 * @archivo src/components/views/AlumnoDashboardView.tsx
 * @descripción Vista exclusiva y restringida para usuarios con rol 'Alumno' en el Instituto José Peña.
 * @estilo Tema Clean Minimalism con acento violeta #582EEF para la identidad de Estudiantes.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { FileText, Search, RotateCcw, Eye, AlertTriangle, CalendarX, AlertCircle } from 'lucide-react';
import { IUser } from '../../types.js';
import { exportarBoletinEstudianteAPdf } from '../../utils/pdfBoletinEstudiante.js';
import { Modal } from '../Modal.js';
import { ComboBox } from '../ComboBox.js';
import { validarRangoFechas } from '../../utils/dateRangeFilter.js';
import { evaluarEstadoPromedio } from '../../utils/estadoPromedio.js';
import { AlertaPromedioBajoBanner } from '../AlertaPromedioBajoBanner.js';
import {
  evaluarEstadoInasistenciasRN02,
  evaluarEstadoSancionesRN02,
  EvaluacionInasistenciasRN02,
  EvaluacionSancionesRN02,
  formatearNumeroDecimalAr,
  formatearPesoFaltaAr,
  resolverPesoYTipologiaAsistencia,
} from '../../utils/inasistenciasRn02.js';
import {
  EstadoConvivenciaAlumno,
  resolverGravedadSancionRN03,
  ResumenConvivenciaRN03,
} from '../../utils/sancionesRn03.js';

interface AlumnoDashboardViewProps {
  usuario: IUser | null;
}

interface InasistenciaDetalle {
  id: string;
  fecha: string;
  materia_id?: string | null;
  materia: string;
  concepto: string;
  tipologia?: string;
  peso_falta?: number;
  horario_llegada?: string;
  justificada?: boolean;
  motivo?: string;
  observacion: string;
}

interface SancionDetalle {
  id: string;
  fecha: string;
  materia_id?: string | null;
  materia: string;
  sancion: string;
  gravedad?: string;
  nivel_gravedad?: 1 | 2 | 3;
  peso_sancion?: number;
  computa_numerico?: boolean;
  articulo_aec?: string;
  descargo_alumno?: string;
  estado_notificacion?: string;
  requiere_gabinete?: boolean;
  intervencion_gabinete_estado?: string;
  intervencion_gabinete_observacion?: string;
  requiere_firma_tutor?: boolean;
  motivo?: string;
  observacion: string;
}

interface MateriaAcademicaRow {
  materia_id: string;
  materia: string;
  t1: string;
  t2: string;
  t3: string;
  promedioFinal: string;
  sanciones?: number;
  inasistenciasJust?: number;
  inasistenciasInjust?: number;
  inasistenciasTotal?: number;
  observacion?: string;
}

interface BoletinData {
  perfil: {
    id: string;
    nombre: string;
    apellido: string;
    dni: string;
    legajo?: string;
    curso: string;
    seccion: string;
    turno: string;
    estado_convivencia?: EstadoConvivenciaAlumno;
  };
  inasistencias: {
    total: number;
    justificadas?: number;
    injustificadas?: number;
    rn02?: EvaluacionInasistenciasRN02;
    listado: InasistenciaDetalle[];
  };
  sanciones: {
    total: number;
    evaluacion?: EvaluacionSancionesRN02;
    convivenciaRN03?: ResumenConvivenciaRN03;
    listado: SancionDetalle[];
  };
  tablaAcademica: MateriaAcademicaRow[];
}

interface FiltrosAplicados {
  materiaId: string;
  trimestre: '' | '1' | '2' | '3';
  fechaDesde: string;
  fechaHasta: string;
}

export const AlumnoDashboardView: React.FC<AlumnoDashboardViewProps> = () => {
  const [data, setData] = useState<BoletinData | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [errorFechas, setErrorFechas] = useState<string | null>(null);

  // Estado de modales de detalle (solo lectura)
  const [modalActivo, setModalActivo] = useState<'sanciones' | 'inasistencias' | null>(null);

  // Estado del multifiltro (borrador y aplicado al presionar Buscar)
  const [filtroMateriaDraft, setFiltroMateriaDraft] = useState<string>('');
  const [filtroTrimestreDraft, setFiltroTrimestreDraft] = useState<'' | '1' | '2' | '3'>('');
  const [fechaDesdeDraft, setFechaDesdeDraft] = useState<string>('');
  const [fechaHastaDraft, setFechaHastaDraft] = useState<string>('');

  const [filtrosAplicados, setFiltrosAplicados] = useState<FiltrosAplicados>({
    materiaId: '',
    trimestre: '',
    fechaDesde: '',
    fechaHasta: '',
  });

  const cargarBoletin = useCallback(async (desde = '', hasta = '') => {
    setCargando(true);
    setError(null);
    const token = localStorage.getItem('token');

    try {
      const params = new URLSearchParams();
      if (desde) params.append('fechaDesde', desde);
      if (hasta) params.append('fechaHasta', hasta);
      const qs = params.toString();

      const res = await fetch(`/api/alumnos/mi-boletin${qs ? `?${qs}` : ''}`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (res.ok) {
        const result = await res.json();
        setData(result);
      } else {
        const errData = await res.json().catch(() => ({}));
        setError(errData.error || 'Error al obtener datos del boletín.');
      }
    } catch {
      setError('No se pudo conectar con el servidor.');
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    cargarBoletin('', '');
  }, [cargarBoletin]);

  // Materias ordenadas ascendentemente para el desplegable y la grilla
  const materiasOrdenadas = useMemo(() => {
    if (!data) return [];
    return [...data.tablaAcademica].sort((a, b) =>
      a.materia.localeCompare(b.materia, 'es', { sensitivity: 'base' })
    );
  }, [data]);

  // Filas filtradas según el estado aplicado al presionar Buscar (por defecto orden ascendente por Materia)
  const filasFiltradas = useMemo(() => {
    return materiasOrdenadas.filter((row) => {
      if (filtrosAplicados.materiaId && row.materia_id !== filtrosAplicados.materiaId) {
        return false;
      }
      return true;
    });
  }, [materiasOrdenadas, filtrosAplicados]);

  // Promedio Total: suma de los promedios generales válidos dividido cantidad de materias con promedio
  const { promedioTotalTexto, promedioTotalValor, cantidadMateriasPromediadas } = useMemo(() => {
    const promediosValidos = filasFiltradas
      .map((row) => {
        if (!row.promedioFinal || row.promedioFinal === '-' || row.promedioFinal.toLowerCase() === 'sin nota') {
          return null;
        }
        const num = parseFloat(row.promedioFinal.replace(',', '.'));
        return isNaN(num) ? null : num;
      })
      .filter((val): val is number => val !== null);

    if (promediosValidos.length === 0) {
      return {
        promedioTotalTexto: 'Sin nota',
        promedioTotalValor: null as number | null,
        cantidadMateriasPromediadas: 0,
      };
    }

    const suma = promediosValidos.reduce((acc, curr) => acc + curr, 0);
    const promedio = suma / promediosValidos.length;
    return {
      promedioTotalTexto: promedio.toFixed(2),
      promedioTotalValor: promedio,
      cantidadMateriasPromediadas: promediosValidos.length,
    };
  }, [filasFiltradas]);

  const handleBuscar = async (e: React.FormEvent) => {
    e.preventDefault();
    const errFecha = validarRangoFechas(fechaDesdeDraft, fechaHastaDraft);
    if (errFecha) {
      setErrorFechas(errFecha);
      return;
    }
    setErrorFechas(null);
    const cambioRangoFechas =
      fechaDesdeDraft !== filtrosAplicados.fechaDesde ||
      fechaHastaDraft !== filtrosAplicados.fechaHasta;

    setFiltrosAplicados({
      materiaId: filtroMateriaDraft,
      trimestre: filtroTrimestreDraft,
      fechaDesde: fechaDesdeDraft,
      fechaHasta: fechaHastaDraft,
    });

    if (cambioRangoFechas) {
      await cargarBoletin(fechaDesdeDraft, fechaHastaDraft);
    }
  };

  const handleLimpiarFiltros = async () => {
    const teniaRangoFechas = Boolean(filtrosAplicados.fechaDesde || filtrosAplicados.fechaHasta);
    setFiltroMateriaDraft('');
    setFiltroTrimestreDraft('');
    setFechaDesdeDraft('');
    setFechaHastaDraft('');
    setErrorFechas(null);
    setFiltrosAplicados({
      materiaId: '',
      trimestre: '',
      fechaDesde: '',
      fechaHasta: '',
    });
    if (teniaRangoFechas) {
      await cargarBoletin('', '');
    }
  };

  const hayFiltrosActivos =
    filtrosAplicados.materiaId !== '' ||
    filtrosAplicados.trimestre !== '' ||
    filtrosAplicados.fechaDesde !== '' ||
    filtrosAplicados.fechaHasta !== '';

  const renderNotaCell = (valor: string) => {
    const tieneNota = valor && valor !== '-' && valor.toLowerCase() !== 'sin nota';
    if (!tieneNota) {
      return (
        <span className="inline-block px-2.5 py-1 bg-slate-50 text-slate-400 border border-slate-200/70 rounded text-xs font-medium">
          Sin nota
        </span>
      );
    }
    return (
      <span className="inline-block px-2.5 py-1 bg-slate-100 text-slate-800 rounded text-xs font-bold font-mono">
        {valor}
      </span>
    );
  };

  if (cargando) {
    return (
      <div className="p-8 text-center text-slate-500 font-medium text-sm">
        Cargando boletín del estudiante...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="p-8">
        <div className="p-4 bg-red-50 border border-red-200 text-red-700 rounded-lg text-sm">
          {error || 'No fue posible cargar el boletín.'}
        </div>
      </div>
    );
  }

  const trimestreSeleccionado = filtrosAplicados.trimestre;

  return (
    <div className="p-6 md:p-8 max-w-7xl mx-auto space-y-6 font-sans">
      {/* 1. Encabezado de Perfil (Solo Nombre y Apellido, Documento y descarga de Boletín) */}
      <div className="bg-white rounded-xl p-6 border border-slate-200/80 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="flex items-center space-x-4">
          <div className="w-14 h-14 rounded-full bg-[#582EEF]/10 border border-[#582EEF]/20 text-[#582EEF] flex items-center justify-center font-extrabold text-xl shrink-0">
            {data.perfil.nombre?.[0]}
            {data.perfil.apellido?.[0]}
          </div>
          <div>
            <h2 className="text-xl font-bold text-[#1b2a4a]">
              {data.perfil.nombre} {data.perfil.apellido}
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Documento (DNI): <span className="font-semibold text-slate-700">{data.perfil.dni}</span>
            </p>
          </div>
        </div>

        {/* Ficha de Asignación Educativa (Solo lectura) y Descarga Boletín PDF */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0">
          <div className="grid grid-cols-3 gap-3 bg-slate-50 p-3 rounded-lg border border-slate-200 text-center">
            <div className="px-3 py-1">
              <span className="block text-[10px] uppercase font-bold text-slate-400 tracking-wider">
                Año / Curso
              </span>
              <span className="text-sm font-extrabold text-[#1b2a4a]">{data.perfil.curso}</span>
            </div>
            <div className="px-3 py-1 border-l border-slate-200">
              <span className="block text-[10px] uppercase font-bold text-slate-400 tracking-wider">
                Sección
              </span>
              <span className="text-sm font-extrabold text-[#1b2a4a]">{data.perfil.seccion}</span>
            </div>
            <div className="px-3 py-1 border-l border-slate-200">
              <span className="block text-[10px] uppercase font-bold text-slate-400 tracking-wider">
                Turno
              </span>
              <span className="text-sm font-extrabold text-[#1b2a4a]">{data.perfil.turno}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() =>
              exportarBoletinEstudianteAPdf({
                ciclo_lectivo: '2026',
                perfil: data.perfil,
                inasistencias: data.inasistencias,
                sanciones: data.sanciones,
                tablaAcademica: data.tablaAcademica,
              })
            }
            className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
          >
            <FileText className="w-4 h-4" />
            <span>Descargar Boletín (PDF)</span>
          </button>
        </div>
      </div>

      <AlertaPromedioBajoBanner />

      {/* 2. Campos resumen sobre la grilla: Sanciones e Inasistencias RN-02 (clickeables para abrir modal de detalle) */}
      {(() => {
        const evalInas = data.inasistencias.rn02 || evaluarEstadoInasistenciasRN02(data.inasistencias.total);
        const evalSanc = data.sanciones.evaluacion || evaluarEstadoSancionesRN02(data.sanciones.total);
        const convRn03 = data.sanciones.convivenciaRN03;
        const esCondicional =
          data.perfil.estado_convivencia === 'Condicional' || Boolean(convRn03?.esCondicional);

        return (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <button
                type="button"
                onClick={() => setModalActivo('sanciones')}
                className="bg-white hover:bg-slate-50/70 rounded-xl p-5 border border-slate-200/90 hover:border-slate-300 shadow-xs flex items-center justify-between gap-3 transition-all text-left cursor-pointer group"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className={`w-11 h-11 rounded-lg border flex items-center justify-center shrink-0 ${esCondicional ? 'bg-[#f8d7da] text-[#842029] border-[#f5c2c7]' : evalSanc.badgeClass}`}>
                    <AlertTriangle className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-400 block">
                      Sanciones Disciplinarias (RN-03)
                    </span>
                    <div className="flex flex-wrap items-center gap-2 mt-0.5">
                      <span className="text-2xl font-extrabold text-[#1b2a4a] leading-tight tabular-nums">
                        {evalSanc.cantidadTexto}
                      </span>
                      <span className={`inline-block px-2 py-0.5 rounded border text-[11px] font-bold ${evalSanc.badgeClass}`}>
                        {evalSanc.label}
                      </span>
                      {esCondicional && (
                        <span className="inline-block px-2 py-0.5 rounded border text-[11px] font-bold bg-[#f8d7da] text-[#842029] border-[#f5c2c7]">
                          Estado: Condicional
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 text-slate-700 border border-slate-200 text-xs font-bold group-hover:bg-slate-200 transition-colors shrink-0">
                  <Eye className="w-3.5 h-3.5" />
                  <span>Ver detalle</span>
                </span>
              </button>

              <button
                type="button"
                onClick={() => setModalActivo('inasistencias')}
                className="bg-white hover:bg-slate-50/70 rounded-xl p-5 border border-slate-200/90 hover:border-slate-300 shadow-xs flex items-center justify-between gap-3 transition-all text-left cursor-pointer group"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className={`w-11 h-11 rounded-lg border flex items-center justify-center shrink-0 ${evalInas.badgeClass}`}>
                    <CalendarX className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-400 block">
                      Inasistencias RN-02 (L = {evalInas.limite})
                    </span>
                    <div className="flex flex-wrap items-center gap-2 mt-0.5">
                      <span className="text-2xl font-extrabold text-[#1b2a4a] leading-tight tabular-nums">
                        {evalInas.acumuladoTexto} / {evalInas.limite}
                      </span>
                      <span className={`inline-block px-2 py-0.5 rounded border text-[11px] font-bold tabular-nums ${evalInas.badgeClass}`}>
                        {evalInas.porcentajeTexto} · {evalInas.label}
                      </span>
                    </div>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 text-slate-700 border border-slate-200 text-xs font-bold group-hover:bg-slate-200 transition-colors shrink-0">
                  <Eye className="w-3.5 h-3.5" />
                  <span>Ver detalle</span>
                </span>
              </button>
            </div>

            {esCondicional && (
              <div className="rounded-xl border border-[#f5c2c7] bg-[#f8d7da]/55 p-4 flex items-start gap-3 text-xs text-[#842029]">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="font-bold">
                    Estado de Convivencia: Condicional (RN-03 · Acuerdo Escolar de Convivencia)
                  </p>
                  <p>
                    Registra sanción grave / suspensión. Requiere intervención del Gabinete Psicopedagógico (
                    {convRn03 && convRn03.pendientesGabinete === 0
                      ? 'Intervención completada'
                      : `${convRn03?.pendientesGabinete ?? 1} pendiente(s)`}
                    ) y firma del padre/tutor (
                    {convRn03 && convRn03.pendientesFirmaTutor === 0
                      ? 'Firmada / Acuse de Recibo'
                      : `${convRn03?.pendientesFirmaTutor ?? 1} firma pendiente`}
                    ).
                  </p>
                </div>
              </div>
            )}

            {evalInas.requiereNotificacionPreventiva && (
              <div
                className={`rounded-xl border p-4 flex items-start gap-3 text-xs ${
                  evalInas.requiereCitacionCritica
                    ? 'bg-[#f8d7da]/50 border-[#f5c2c7] text-[#842029]'
                    : 'bg-amber-50 border-amber-300 text-amber-900'
                }`}
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="font-bold">
                    {evalInas.descripcion} — Acumulado: {evalInas.acumuladoTexto} / {evalInas.limite} faltas ({evalInas.porcentajeTexto})
                  </p>
                  <p>{evalInas.accionRequerida}</p>
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {/* 3. Multifiltro (Materia, Trimestre + botón Buscar debajo) */}
      <form
        onSubmit={handleBuscar}
        className="bg-white rounded-xl p-6 border border-slate-200/80 shadow-xs space-y-4"
      >
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div>
            <h3 className="font-bold text-sm text-[#1b2a4a]">Filtro de Consulta Académica</h3>
            <p className="text-xs text-slate-500">
              Modo solo lectura. Seleccione los criterios y presione Buscar para filtrar el boletín.
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 text-[11px] font-bold border border-slate-200">
            Solo lectura
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label
              htmlFor="filtro-materia-alumno"
              className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5"
            >
              Materia
            </label>
            <ComboBox
              id="filtro-materia-alumno"
              value={filtroMateriaDraft}
              onChange={(e) => setFiltroMateriaDraft(e.target.value)}
              placeholder="Buscar materia..."
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-lg text-sm text-slate-800 font-medium focus:outline-none focus:ring-2 focus:ring-[#582EEF]/25 cursor-pointer"
            >
              <option value="">Todas las materias</option>
              {materiasOrdenadas.map((m) => (
                <option key={m.materia_id} value={m.materia_id}>
                  {m.materia}
                </option>
              ))}
            </ComboBox>
          </div>

          <div>
            <label
              htmlFor="filtro-trimestre-alumno"
              className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5"
            >
              Trimestre
            </label>
            <ComboBox
              id="filtro-trimestre-alumno"
              value={filtroTrimestreDraft}
              onChange={(e) => setFiltroTrimestreDraft(e.target.value as '' | '1' | '2' | '3')}
              placeholder="Buscar trimestre..."
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-lg text-sm text-slate-800 font-medium focus:outline-none focus:ring-2 focus:ring-[#582EEF]/25 cursor-pointer"
            >
              <option value="">Todos los trimestres</option>
              <option value="1">1° Trimestre</option>
              <option value="2">2° Trimestre</option>
              <option value="3">3° Trimestre</option>
            </ComboBox>
          </div>

          <div>
            <label
              htmlFor="filtro-fecha-desde-alumno"
              className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5"
            >
              Fecha Desde
            </label>
            <input
              id="filtro-fecha-desde-alumno"
              type="date"
              value={fechaDesdeDraft}
              max={fechaHastaDraft || undefined}
              onChange={(e) => {
                const val = e.target.value;
                setFechaDesdeDraft(val);
                setErrorFechas(validarRangoFechas(val, fechaHastaDraft));
              }}
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-lg text-sm text-slate-800 font-medium focus:outline-none focus:ring-2 focus:ring-[#582EEF]/25"
            />
          </div>

          <div>
            <label
              htmlFor="filtro-fecha-hasta-alumno"
              className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5"
            >
              Fecha Hasta
            </label>
            <input
              id="filtro-fecha-hasta-alumno"
              type="date"
              value={fechaHastaDraft}
              min={fechaDesdeDraft || undefined}
              onChange={(e) => {
                const val = e.target.value;
                setFechaHastaDraft(val);
                setErrorFechas(validarRangoFechas(fechaDesdeDraft, val));
              }}
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-lg text-sm text-slate-800 font-medium focus:outline-none focus:ring-2 focus:ring-[#582EEF]/25"
            />
          </div>
        </div>

        {errorFechas && (
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorFechas}</span>
          </div>
        )}

        {/* Botón Buscar debajo */}
        <div className="pt-2 flex flex-wrap items-center gap-3">
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#1b2a4a] hover:bg-[#132038] text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
          >
            <Search className="w-4 h-4" />
            <span>Buscar</span>
          </button>

          {hayFiltrosActivos && (
            <button
              type="button"
              onClick={handleLimpiarFiltros}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold border border-slate-200 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Limpiar filtros</span>
            </button>
          )}
        </div>
      </form>

      {/* 4. Grilla Académica por Materia (Solo lectura, ordenada ascendentemente por Materia) */}
      <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="p-6 border-b border-slate-200 flex items-center justify-between bg-slate-50/50">
          <div>
            <h3 className="font-bold text-base text-[#1b2a4a]">
              Boletín de Calificaciones por Materia
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Ordenado alfabéticamente de forma ascendente por materia. Vista de consulta en modo lectura.
            </p>
          </div>
          <span className="px-3 py-1 bg-[#582EEF]/10 text-[#582EEF] font-bold text-xs rounded-full border border-[#582EEF]/20">
            Ciclo Lectivo 2026
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-100 text-slate-600 text-xs font-bold uppercase tracking-wider border-b border-slate-200">
                <th className="py-3.5 px-6">Materia</th>
                {(!trimestreSeleccionado || trimestreSeleccionado === '1') && (
                  <th className="py-3.5 px-4 text-center">1° Trimestre</th>
                )}
                {(!trimestreSeleccionado || trimestreSeleccionado === '2') && (
                  <th className="py-3.5 px-4 text-center">2° Trimestre</th>
                )}
                {(!trimestreSeleccionado || trimestreSeleccionado === '3') && (
                  <th className="py-3.5 px-4 text-center">3° Trimestre</th>
                )}
                <th className="py-3.5 px-6 text-center">Promedio General</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filasFiltradas.length === 0 ? (
                <tr>
                  <td
                    colSpan={trimestreSeleccionado ? 3 : 5}
                    className="py-8 text-center text-slate-400 text-xs"
                  >
                    No se encontraron materias que coincidan con los filtros seleccionados.
                  </td>
                </tr>
              ) : (
                filasFiltradas.map((m) => {
                  const estadoProm = evaluarEstadoPromedio(m.promedioFinal);

                  return (
                    <tr key={m.materia_id || m.materia} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-4 px-6 font-semibold text-[#1b2a4a]">{m.materia}</td>

                      {(!trimestreSeleccionado || trimestreSeleccionado === '1') && (
                        <td className="py-4 px-4 text-center">{renderNotaCell(m.t1)}</td>
                      )}
                      {(!trimestreSeleccionado || trimestreSeleccionado === '2') && (
                        <td className="py-4 px-4 text-center">{renderNotaCell(m.t2)}</td>
                      )}
                      {(!trimestreSeleccionado || trimestreSeleccionado === '3') && (
                        <td className="py-4 px-4 text-center">{renderNotaCell(m.t3)}</td>
                      )}

                      <td className="py-4 px-6 text-center">
                        <div className="inline-flex flex-col items-center gap-0.5">
                          <span
                            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold font-mono border ${estadoProm.badgeClass}`}
                          >
                            {estadoProm.valor !== null ? (
                              <>
                                <span>{estadoProm.notaTextoComa}</span>
                                <span className="opacity-75">({estadoProm.porcentajeTexto})</span>
                              </>
                            ) : (
                              <span>Sin evaluar</span>
                            )}
                          </span>
                          <span className={`text-[10px] font-bold ${estadoProm.textClass}`}>
                            {estadoProm.estadoLabel}
                          </span>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Campo Promedio Total debajo de la grilla (Solo lectura) */}
        <div className="px-6 py-4 bg-slate-50/80 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-slate-600 block">
              Promedio Total
            </span>
            <span className="text-xs text-slate-500">
              {cantidadMateriasPromediadas > 0
                ? `Promedio general acumulado sobre ${cantidadMateriasPromediadas} ${
                    cantidadMateriasPromediadas === 1 ? 'materia calificada' : 'materias calificadas'
                  }.`
                : 'Sin calificaciones registradas para calcular el promedio total.'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {(() => {
              const estadoTotal = evaluarEstadoPromedio(promedioTotalValor);
              return (
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-sm font-extrabold font-mono border ${estadoTotal.badgeClass}`}
                  >
                    {estadoTotal.valor !== null ? (
                      <>
                        <span>{promedioTotalTexto.replace('.', ',')}</span>
                        <span className="text-xs opacity-80">({estadoTotal.porcentajeTexto})</span>
                      </>
                    ) : (
                      <span>Sin evaluar</span>
                    )}
                  </span>
                  <span className={`text-xs font-bold ${estadoTotal.textClass}`}>
                    {estadoTotal.estadoLabel}
                  </span>
                </div>
              );
            })()}
          </div>
        </div>
      </div>

      {/* Modal de Detalle de Sanciones (Solo lectura) */}
      <Modal
        isOpen={modalActivo === 'sanciones'}
        onClose={() => setModalActivo(null)}
        title={`Detalle de Sanciones RN-03 (${formatearNumeroDecimalAr(data.sanciones.total)} computables)`}
      >
        {data.sanciones.listado.length === 0 ? (
          <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800 font-medium">
            El estudiante no registra incidencias disciplinarias.
          </div>
        ) : (
          <div className="space-y-3">
            {data.sanciones.listado.map((sanc) => {
              const cfg = resolverGravedadSancionRN03(sanc.gravedad || sanc.sancion, sanc.sancion);
              const peso = sanc.peso_sancion ?? cfg.pesoNumerico;
              return (
                <div
                  key={sanc.id}
                  className={`p-3.5 border rounded-lg text-xs space-y-1.5 ${cfg.alertCardClass}`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-[#1b2a4a]">
                      Fecha: <span className="font-mono">{sanc.fecha || '-'}</span>
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className={`px-2 py-0.5 rounded border font-bold ${cfg.badgeClass}`}>
                        Nivel {cfg.nivel} · {cfg.gravedad}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-white/80 text-slate-700 border border-slate-200 font-semibold">
                        {peso === 0 ? 'Sin cómputo numérico (0)' : `Computa: ${formatearNumeroDecimalAr(peso)}`}
                      </span>
                    </div>
                  </div>
                  <p className="text-slate-800">
                    <span className="font-bold">Asignatura / Área:</span> {sanc.materia}
                    {sanc.articulo_aec ? ` · Art. AEC: ${sanc.articulo_aec}` : ''}
                  </p>
                  <p className="text-slate-700">
                    <span className="font-bold">Observación:</span>{' '}
                    {sanc.observacion || 'Sin observación registrada.'}
                  </p>
                  {sanc.descargo_alumno && (
                    <p className="text-slate-700">
                      <span className="font-bold">Descargo del estudiante:</span> {sanc.descargo_alumno}
                    </p>
                  )}
                  {(cfg.requiereGabinetePsicopedagogico || sanc.requiere_gabinete) && (
                    <div className="pt-1 flex flex-wrap items-center gap-1.5">
                      <span className="px-2 py-0.5 rounded border bg-[#f8d7da] text-[#842029] border-[#f5c2c7] text-[10px] font-bold">
                        Condicional (RN-03)
                      </span>
                      <span className="px-2 py-0.5 rounded border bg-white/80 text-slate-800 border-slate-300 text-[10px] font-bold">
                        Gabinete: {sanc.intervencion_gabinete_estado || 'Pendiente de intervención'}
                      </span>
                      <span className="px-2 py-0.5 rounded border bg-white/80 text-slate-800 border-slate-300 text-[10px] font-bold">
                        Firma Tutor:{' '}
                        {sanc.estado_notificacion === 'Firmada / Acuse de Recibo'
                          ? 'Firmada / Acuse de Recibo'
                          : 'Pendiente firma'}
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Modal>

      {/* Modal de Detalle de Inasistencias RN-02 (Solo lectura) */}
      <Modal
        isOpen={modalActivo === 'inasistencias'}
        onClose={() => setModalActivo(null)}
        title={`Detalle de Inasistencias RN-02 (${(data.inasistencias.rn02 || evaluarEstadoInasistenciasRN02(data.inasistencias.total)).acumuladoTexto} / 25)`}
      >
        {data.inasistencias.listado.length === 0 ? (
          <div className="p-4 bg-[#d1e7dd]/40 border border-[#badbcc] rounded-lg text-xs text-[#0f5132] font-medium">
            No registra inasistencias acumuladas (Estado Regular).
          </div>
        ) : (
          <div className="space-y-3">
            {data.inasistencias.listado.map((item) => {
              const rnItem = resolverPesoYTipologiaAsistencia({
                tipologia: item.tipologia,
                valor: item.concepto,
                peso_falta: item.peso_falta,
                horario_llegada: item.horario_llegada,
                observacion: item.observacion,
              });
              const badgeCls =
                rnItem.peso === 0
                  ? 'bg-[#d1e7dd] text-[#0f5132] border-[#badbcc]'
                  : rnItem.peso < 1
                  ? 'bg-amber-50 text-amber-800 border-amber-300'
                  : 'bg-[#f8d7da] text-[#842029] border-[#f5c2c7]';
              return (
                <div
                  key={item.id}
                  className="p-3.5 bg-slate-50/70 border border-slate-200 rounded-lg text-xs space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-[#1b2a4a]">
                      Fecha: <span className="font-mono">{item.fecha || '-'}</span>
                      {item.horario_llegada ? (
                        <span className="ml-2 text-slate-500 font-normal">({item.horario_llegada} hs)</span>
                      ) : null}
                    </span>
                    <span className={`px-2 py-0.5 rounded border font-bold tabular-nums ${badgeCls}`}>
                      {rnItem.tipologia} ({formatearPesoFaltaAr(rnItem.peso)})
                    </span>
                  </div>
                  <p className="text-slate-800">
                    <span className="font-bold">Motivo:</span>{' '}
                    {item.motivo || `${rnItem.tipologia} — ${item.materia}`}
                  </p>
                  <p className="text-slate-600">
                    <span className="font-bold">Observación:</span>{' '}
                    {item.observacion || 'Sin observación registrada.'}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </Modal>
    </div>
  );
};
