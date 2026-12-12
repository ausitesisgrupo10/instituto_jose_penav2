/**
 * @archivo src/components/views/AuditarView.tsx
 * @descripción Módulo Auditar (estrictamente solo lectura) para los roles Director y No Docente.
 * Visualiza la trazabilidad de cambios críticos del sistema con número de ticket autogenerado,
 * Apellido, Nombre, DNI y acción generada.
 */

import React, { useCallback, useEffect, useState } from 'react';
import {
  ShieldCheck,
  Search,
  RefreshCw,
  Eye,
  X,
  Lock,
  ChevronLeft,
  ChevronRight,
  GraduationCap,
  CalendarCheck2,
  Scale,
  Users,
} from 'lucide-react';
import { CategoriaAuditoria, IAuditLog } from '../../types.js';
import { ComboBox } from '../ComboBox.js';

interface RespuestaAuditoria {
  registros: IAuditLog[];
  total: number;
  page: number;
  limit: number;
  totalPaginas: number;
  resumen: {
    totalGlobal: number;
    calificacion: number;
    asistencia: number;
    sancion: number;
    usuario_vinculo: number;
  };
}

const CATEGORIA_META: Record<
  CategoriaAuditoria,
  { label: string; badgeClass: string }
> = {
  calificacion: {
    label: 'Calificaciones (RN-01)',
    badgeClass: 'bg-blue-50 text-blue-800 border-blue-200',
  },
  asistencia: {
    label: 'Asistencias (RN-02)',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-300',
  },
  sancion: {
    label: 'Sanciones / Convivencia (RN-03)',
    badgeClass: 'bg-rose-50 text-[#842029] border-rose-200',
  },
  usuario_vinculo: {
    label: 'Usuarios, Roles y Vínculos',
    badgeClass: 'bg-slate-100 text-slate-800 border-slate-300',
  },
};

export const AuditarView: React.FC = () => {
  const [data, setData] = useState<RespuestaAuditoria>({
    registros: [],
    total: 0,
    page: 1,
    limit: 30,
    totalPaginas: 1,
    resumen: {
      totalGlobal: 0,
      calificacion: 0,
      asistencia: 0,
      sancion: 0,
      usuario_vinculo: 0,
    },
  });
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [categoria, setCategoria] = useState<'todas' | CategoriaAuditoria>('todas');
  const [rolFiltro, setRolFiltro] = useState('Todos');
  const [fechaDesde, setFechaDesde] = useState('');
  const [fechaHasta, setFechaHasta] = useState('');
  const [page, setPage] = useState(1);

  const [detalleSeleccionado, setDetalleSeleccionado] = useState<IAuditLog | null>(null);

  const cargarAuditoria = useCallback(async () => {
    setCargando(true);
    setError('');
    try {
      const token = localStorage.getItem('token');
      const params = new URLSearchParams();
      params.set('page', String(page));
      params.set('limit', '30');
      if (search.trim()) params.set('search', search.trim());
      if (categoria !== 'todas') params.set('categoria', categoria);
      if (rolFiltro !== 'Todos') params.set('rol', rolFiltro);
      if (fechaDesde) params.set('fechaDesde', fechaDesde);
      if (fechaHasta) params.set('fechaHasta', fechaHasta);

      const res = await fetch(`/api/auditoria?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setError(err.error || 'No se pudo cargar el registro de auditoría.');
        return;
      }

      const json: RespuestaAuditoria = await res.json();
      setData(json);
    } catch {
      setError('Error de conexión al consultar la trazabilidad del sistema.');
    } finally {
      setCargando(false);
    }
  }, [page, search, categoria, rolFiltro, fechaDesde, fechaHasta]);

  useEffect(() => {
    void cargarAuditoria();
  }, [cargarAuditoria]);

  const limpiarFiltros = () => {
    setSearch('');
    setCategoria('todas');
    setRolFiltro('Todos');
    setFechaDesde('');
    setFechaHasta('');
    setPage(1);
  };

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-5">
      {/* Cabecera de solo lectura */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-lg bg-[#1b2a4a] text-white flex items-center justify-center shrink-0">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-extrabold text-[#1b2a4a]">
                Módulo Auditar — Trazabilidad del Sistema
              </h2>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 border border-slate-300 text-slate-700 text-[11px] font-bold">
                <Lock className="w-3 h-3" />
                Solo Lectura
              </span>
            </div>
            <p className="text-xs text-slate-600 mt-1 max-w-3xl">
              Registro inmutable con número de ticket autogenerado para operaciones críticas:
              Calificaciones y recuperatorios (RN-01), Asistencias y tardanzas (RN-02),
              Sanciones, Gabinete y estado Condicional (RN-03), y Usuarios, Roles, Vínculos y Bajas lógicas.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void cargarAuditoria()}
          disabled={cargando}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#1b2a4a] hover:bg-[#142038] text-white text-xs font-bold transition-colors cursor-pointer shrink-0 disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${cargando ? 'animate-spin' : ''}`} />
          <span>Actualizar</span>
        </button>
      </div>

      {/* KPIs por dominio auditado */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <button
          type="button"
          onClick={() => {
            setCategoria('todas');
            setPage(1);
          }}
          className={`text-left p-4 rounded-xl border transition-all cursor-pointer ${
            categoria === 'todas'
              ? 'bg-[#1b2a4a] text-white border-[#1b2a4a] shadow-xs'
              : 'bg-white text-slate-800 border-slate-200 hover:border-slate-300'
          }`}
        >
          <p className={`text-[11px] font-bold uppercase tracking-wide ${categoria === 'todas' ? 'text-blue-200' : 'text-slate-500'}`}>
            Total Tickets
          </p>
          <p className="text-2xl font-extrabold tabular-nums mt-1">
            {data.resumen.totalGlobal}
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setCategoria('calificacion');
            setPage(1);
          }}
          className={`text-left p-4 rounded-xl border transition-all cursor-pointer ${
            categoria === 'calificacion'
              ? 'bg-blue-50 border-blue-400 ring-1 ring-blue-400'
              : 'bg-white border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wide text-blue-700">
              Calificaciones
            </span>
            <GraduationCap className="w-4 h-4 text-blue-600" />
          </div>
          <p className="text-2xl font-extrabold tabular-nums text-slate-900 mt-1">
            {data.resumen.calificacion}
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setCategoria('asistencia');
            setPage(1);
          }}
          className={`text-left p-4 rounded-xl border transition-all cursor-pointer ${
            categoria === 'asistencia'
              ? 'bg-amber-50 border-amber-400 ring-1 ring-amber-400'
              : 'bg-white border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wide text-amber-800">
              Asistencias
            </span>
            <CalendarCheck2 className="w-4 h-4 text-amber-600" />
          </div>
          <p className="text-2xl font-extrabold tabular-nums text-slate-900 mt-1">
            {data.resumen.asistencia}
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setCategoria('sancion');
            setPage(1);
          }}
          className={`text-left p-4 rounded-xl border transition-all cursor-pointer ${
            categoria === 'sancion'
              ? 'bg-rose-50 border-rose-400 ring-1 ring-rose-400'
              : 'bg-white border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wide text-[#842029]">
              Sanciones RN-03
            </span>
            <Scale className="w-4 h-4 text-[#842029]" />
          </div>
          <p className="text-2xl font-extrabold tabular-nums text-slate-900 mt-1">
            {data.resumen.sancion}
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setCategoria('usuario_vinculo');
            setPage(1);
          }}
          className={`text-left p-4 rounded-xl border transition-all cursor-pointer col-span-2 lg:col-span-1 ${
            categoria === 'usuario_vinculo'
              ? 'bg-slate-100 border-slate-500 ring-1 ring-slate-500'
              : 'bg-white border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wide text-slate-700">
              Usuarios / Bajas
            </span>
            <Users className="w-4 h-4 text-slate-600" />
          </div>
          <p className="text-2xl font-extrabold tabular-nums text-slate-900 mt-1">
            {data.resumen.usuario_vinculo}
          </p>
        </button>
      </div>

      {/* Barra de filtros */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
          <div className="lg:col-span-2">
            <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
              Buscar por Ticket, Apellido, Nombre, DNI o Acción
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Ej: TKT-2026-000001, Gómez, DNI..."
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
              Categoría
            </label>
            <ComboBox
              value={categoria}
              onChange={(e) => {
                setCategoria(e.target.value as any);
                setPage(1);
              }}
              placeholder="Buscar categoría..."
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
            >
              <option value="todas">Todas las categorías</option>
              <option value="calificacion">Calificaciones (RN-01)</option>
              <option value="asistencia">Asistencias (RN-02)</option>
              <option value="sancion">Sanciones y Convivencia (RN-03)</option>
              <option value="usuario_vinculo">Usuarios, Roles, Vínculos y Bajas</option>
            </ComboBox>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
              Rol Responsable
            </label>
            <ComboBox
              value={rolFiltro}
              onChange={(e) => {
                setRolFiltro(e.target.value);
                setPage(1);
              }}
              placeholder="Buscar rol..."
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
            >
              <option value="Todos">Todos los roles</option>
              <option value="Director">Director</option>
              <option value="No Docente">No Docente</option>
              <option value="Docente">Docente</option>
              <option value="Admin">Admin</option>
            </ComboBox>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
              Fecha Desde
            </label>
            <input
              type="date"
              value={fechaDesde}
              onChange={(e) => {
                setFechaDesde(e.target.value);
                setPage(1);
              }}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
            />
          </div>

          <div className="flex items-end gap-2">
            <div className="flex-1">
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                Fecha Hasta
              </label>
              <input
                type="date"
                value={fechaHasta}
                onChange={(e) => {
                  setFechaHasta(e.target.value);
                  setPage(1);
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
              />
            </div>
            {(search || categoria !== 'todas' || rolFiltro !== 'Todos' || fechaDesde || fechaHasta) && (
              <button
                type="button"
                onClick={limpiarFiltros}
                className="px-2.5 py-2 rounded-lg border border-slate-300 hover:bg-slate-50 text-xs font-bold text-slate-600 cursor-pointer shrink-0"
                title="Limpiar filtros"
              >
                Limpiar
              </button>
            )}
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
          {error}
        </div>
      )}

      {/* Tabla de auditoría en modo solo lectura */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold text-slate-700">
            Mostrando <span className="tabular-nums text-[#1b2a4a]">{data.registros.length}</span> de{' '}
            <span className="tabular-nums text-[#1b2a4a]">{data.total}</span> eventos auditados
          </span>
          <span className="text-[11px] text-slate-500">
            Modo lectura estricto · Sin edición ni eliminación de tickets
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4 whitespace-nowrap">Ticket</th>
                <th className="py-3 px-4 whitespace-nowrap">Fecha / Hora</th>
                <th className="py-3 px-4 whitespace-nowrap">Apellido</th>
                <th className="py-3 px-4 whitespace-nowrap">Nombre</th>
                <th className="py-3 px-4 whitespace-nowrap">DNI</th>
                <th className="py-3 px-4 whitespace-nowrap">Categoría</th>
                <th className="py-3 px-4">Acción que generó</th>
                <th className="py-3 px-4 text-center whitespace-nowrap">Detalle</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {cargando ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-400">
                    Cargando registros de auditoría...
                  </td>
                </tr>
              ) : data.registros.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-400">
                    No hay eventos registrados que coincidan con los filtros seleccionados.
                  </td>
                </tr>
              ) : (
                data.registros.map((reg) => {
                  const catMeta = CATEGORIA_META[reg.categoria] || CATEGORIA_META.usuario_vinculo;
                  return (
                    <tr key={reg._id} className="hover:bg-slate-50/80 transition-colors align-top">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className="inline-flex items-center px-2 py-0.5 rounded bg-slate-100 border border-slate-300 font-mono text-[11px] font-extrabold text-[#1b2a4a] tabular-nums">
                          {reg.ticket}
                        </span>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-slate-600 tabular-nums">
                        {reg.createdAt ? new Date(reg.createdAt).toLocaleString('es-AR') : '-'}
                      </td>
                      <td className="py-3 px-4 font-bold text-slate-900">
                        <div>{reg.actor_apellido || '-'}</div>
                        {reg.objetivo_apellido && (
                          <div className="text-[11px] font-normal text-slate-500 mt-0.5">
                            Afectado: <span className="font-semibold text-slate-700">{reg.objetivo_apellido}</span>
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-800">
                        <div>{reg.actor_nombre || '-'}</div>
                        {reg.objetivo_nombre && (
                          <div className="text-[11px] font-normal text-slate-500 mt-0.5">
                            {reg.objetivo_nombre}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-mono font-bold text-slate-800 tabular-nums">
                          {reg.actor_dni || '-'}
                        </div>
                        <div className="text-[10px] font-semibold text-slate-500 uppercase">
                          {reg.actor_rol}
                        </div>
                        {reg.objetivo_dni && (
                          <div className="text-[10px] font-mono text-slate-500 mt-0.5 tabular-nums">
                            Obj. DNI {reg.objetivo_dni}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded border text-[11px] font-bold ${catMeta.badgeClass}`}
                        >
                          {catMeta.label}
                        </span>
                      </td>
                      <td className="py-3 px-4 min-w-[260px]">
                        <p className="font-bold text-[#1b2a4a]">{reg.accion}</p>
                        {reg.detalle && (
                          <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                            {reg.detalle}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setDetalleSeleccionado(reg)}
                          className="inline-flex items-center justify-center p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-600 hover:text-[#1b2a4a] cursor-pointer"
                          title="Ver ticket completo (solo lectura)"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Paginación */}
        {data.totalPaginas > 1 && (
          <div className="px-5 py-3 border-t border-slate-200 bg-slate-50/70 flex items-center justify-between text-xs">
            <span className="text-slate-600">
              Página <strong className="text-slate-900">{data.page}</strong> de{' '}
              <strong className="text-slate-900">{data.totalPaginas}</strong>
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={data.page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-bold disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Anterior</span>
              </button>
              <button
                type="button"
                disabled={data.page >= data.totalPaginas}
                onClick={() => setPage((p) => Math.min(data.totalPaginas, p + 1))}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-bold disabled:opacity-40 cursor-pointer"
              >
                <span>Siguiente</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Modal de detalle (Solo lectura) */}
      {detalleSeleccionado && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
          onClick={() => setDetalleSeleccionado(null)}
        >
          <div
            className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-[#1b2a4a] text-white flex items-center justify-between">
              <div>
                <span className="text-[11px] font-mono uppercase tracking-wider text-blue-200">
                  Ticket de Auditoría (Solo Lectura)
                </span>
                <h3 className="text-base font-extrabold">{detalleSeleccionado.ticket}</h3>
              </div>
              <button
                type="button"
                onClick={() => setDetalleSeleccionado(null)}
                className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3 bg-slate-50 p-3.5 rounded-lg border border-slate-200">
                <div>
                  <span className="block text-[10px] font-bold uppercase text-slate-400">
                    Responsable (Apellido y Nombre)
                  </span>
                  <span className="font-bold text-slate-900">
                    {detalleSeleccionado.actor_apellido}, {detalleSeleccionado.actor_nombre}
                  </span>
                </div>
                <div>
                  <span className="block text-[10px] font-bold uppercase text-slate-400">
                    DNI y Rol
                  </span>
                  <span className="font-mono font-bold text-slate-800">
                    {detalleSeleccionado.actor_dni} ({detalleSeleccionado.actor_rol})
                  </span>
                </div>
                {detalleSeleccionado.objetivo_apellido && (
                  <>
                    <div>
                      <span className="block text-[10px] font-bold uppercase text-slate-400">
                        Persona / Estudiante Afectado
                      </span>
                      <span className="font-bold text-slate-900">
                        {detalleSeleccionado.objetivo_apellido}, {detalleSeleccionado.objetivo_nombre}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px] font-bold uppercase text-slate-400">
                        DNI Objetivo
                      </span>
                      <span className="font-mono font-bold text-slate-800">
                        {detalleSeleccionado.objetivo_dni || '-'} ({detalleSeleccionado.objetivo_rol || '-'})
                      </span>
                    </div>
                  </>
                )}
                <div>
                  <span className="block text-[10px] font-bold uppercase text-slate-400">
                    Fecha y Hora
                  </span>
                  <span className="font-semibold text-slate-800 tabular-nums">
                    {new Date(detalleSeleccionado.createdAt).toLocaleString('es-AR')}
                  </span>
                </div>
                <div>
                  <span className="block text-[10px] font-bold uppercase text-slate-400">
                    Categoría
                  </span>
                  <span className="font-bold text-slate-800">
                    {CATEGORIA_META[detalleSeleccionado.categoria]?.label || detalleSeleccionado.categoria}
                  </span>
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="block text-[10px] font-bold uppercase text-slate-400">
                  Acción generada
                </span>
                <p className="font-bold text-[#1b2a4a] text-sm">{detalleSeleccionado.accion}</p>
                {detalleSeleccionado.detalle && (
                  <p className="text-slate-700 bg-slate-50 p-3 rounded-lg border border-slate-200 leading-relaxed">
                    {detalleSeleccionado.detalle}
                  </p>
                )}
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={() => setDetalleSeleccionado(null)}
                  className="px-4 py-2 rounded-lg bg-[#1b2a4a] hover:bg-[#142038] text-white font-bold cursor-pointer"
                >
                  Cerrar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
