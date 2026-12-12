/**
 * @archivo src/components/views/TutorBoletinView.tsx
 * @descripción Vista exclusiva en modo lectura para el rol Padre / Tutor en el Instituto José Peña.
 * @reglaDeNegocio
 * - Solo consulta en modo lectura de estudiantes vinculados al tutor mediante Parentesco y descarga de Libreta PDF.
 * - Multifiltro: DNI, Apellido, Nombre, Materia, Curso + botón Buscar.
 * - Al seleccionar un estudiante de los resultados, habilita "Descargar libreta" (PDF con Materia, 1° Trimestre, 2° Trimestre, 3° Trimestre, Sanciones, Inasistencias).
 * - Historial de Inasistencias: Fecha, Tipo de Inasistencia (Justificada/Injustificada), Motivo, Archivos Adjuntados (certificado).
 * - Historial de Sanciones: Fecha, Tipo de Sanción, Motivo.
 * - Sin etiqueta de Legajo en la ficha del estudiante.
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CalendarX,
  CheckCircle2,
  Download,
  Eye,
  FileText,
  Image as ImageIcon,
  Paperclip,
  RotateCcw,
  Search,
  UserCheck,
} from 'lucide-react';
import { IUser } from '../../types.js';
import { exportarLibretaTutorAPdf } from '../../utils/pdfBoletinEstudiante.js';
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

interface MateriaResumenHijo {
  materia_id: string;
  nombre_materia: string;
}

interface Hijo {
  _id: string;
  nombre: string;
  apellido: string;
  dni: string;
  tipo_vinculo: string;
  curso: string;
  seccion: string;
  turno: string;
  materias?: MateriaResumenHijo[];
}

interface ItemAcademico {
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

interface ItemInasistencia {
  id: string;
  fecha: string;
  materia_id?: string | null;
  materia: string;
  concepto: string;
  tipologia?: string;
  peso_falta?: number;
  horario_llegada?: string;
  justificada?: boolean;
  tipo_inasistencia?: string;
  motivo?: string;
  observacion: string;
  adjunto_nombre?: string;
  adjunto_tipo?: string;
  adjunto_data?: string;
  certificado_cargado?: boolean;
}

interface ItemSancion {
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
  tipo_sancion?: string;
  motivo?: string;
  observacion: string;
}

interface BoletinData {
  institucion: string;
  ciclo_lectivo: string;
  perfil: {
    id: string;
    nombre: string;
    apellido: string;
    dni: string;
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
    listado: ItemInasistencia[];
  };
  sanciones: {
    total: number;
    evaluacion?: EvaluacionSancionesRN02;
    convivenciaRN03?: ResumenConvivenciaRN03;
    listado: ItemSancion[];
  };
  tablaAcademica: ItemAcademico[];
}

interface FiltrosTutor {
  dni: string;
  apellido: string;
  nombre: string;
  materia: string;
  curso: string;
  fechaDesde: string;
  fechaHasta: string;
}

interface TutorBoletinViewProps {
  usuario: IUser | null;
}

const normalizarTexto = (valor: string): string =>
  String(valor || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

export const TutorBoletinView: React.FC<TutorBoletinViewProps> = () => {
  const [hijos, setHijos] = useState<Hijo[]>([]);
  const [estudianteSeleccionadoId, setEstudianteSeleccionadoId] = useState<string>('');
  const [boletin, setBoletin] = useState<BoletinData | null>(null);
  const [cargandoHijos, setCargandoHijos] = useState(true);
  const [cargandoBoletin, setCargandoBoletin] = useState(false);
  const [errorFechas, setErrorFechas] = useState<string | null>(null);

  // Multifiltro (borrador + aplicados al hacer clic en Buscar)
  const [dniDraft, setDniDraft] = useState('');
  const [apellidoDraft, setApellidoDraft] = useState('');
  const [nombreDraft, setNombreDraft] = useState('');
  const [materiaDraft, setMateriaDraft] = useState('');
  const [cursoDraft, setCursoDraft] = useState('');
  const [fechaDesdeDraft, setFechaDesdeDraft] = useState('');
  const [fechaHastaDraft, setFechaHastaDraft] = useState('');

  const [filtrosAplicados, setFiltrosAplicados] = useState<FiltrosTutor>({
    dni: '',
    apellido: '',
    nombre: '',
    materia: '',
    curso: '',
    fechaDesde: '',
    fechaHasta: '',
  });

  // Modales de solo lectura
  const [modalResumenActivo, setModalResumenActivo] = useState<'sanciones' | 'inasistencias' | null>(
    null
  );
  const [certificadoPreview, setCertificadoPreview] = useState<ItemInasistencia | null>(null);

  // 1. Cargar estudiantes relacionados con el tutor
  useEffect(() => {
    const fetchHijos = async () => {
      setCargandoHijos(true);
      try {
        const token = localStorage.getItem('token');
        const res = await fetch('/api/tutor/hijos', {
          headers: { Authorization: `Bearer ${token}` },
        });

        if (res.ok) {
          const data: Hijo[] = await res.json();
          setHijos(Array.isArray(data) ? data : []);
        }
      } catch (error) {
        console.error('Error al cargar hijos del tutor:', error);
      } finally {
        setCargandoHijos(false);
      }
    };

    fetchHijos();
  }, []);

  // 2. Cargar expediente del estudiante cuando el tutor lo selecciona o cambian fechas aplicadas
  useEffect(() => {
    if (!estudianteSeleccionadoId) {
      setBoletin(null);
      return;
    }

    const errFecha = validarRangoFechas(filtrosAplicados.fechaDesde, filtrosAplicados.fechaHasta);
    if (errFecha) {
      setErrorFechas(errFecha);
      return;
    }

    const fetchBoletin = async () => {
      setCargandoBoletin(true);
      try {
        const token = localStorage.getItem('token');
        const params = new URLSearchParams();
        if (filtrosAplicados.fechaDesde) params.append('fechaDesde', filtrosAplicados.fechaDesde);
        if (filtrosAplicados.fechaHasta) params.append('fechaHasta', filtrosAplicados.fechaHasta);
        const qs = params.toString();

        const res = await fetch(
          `/api/tutor/boletin/${estudianteSeleccionadoId}${qs ? `?${qs}` : ''}`,
          {
            headers: { Authorization: `Bearer ${token}` },
          }
        );

        if (res.ok) {
          const data: BoletinData = await res.json();
          setBoletin(data);
        } else {
          setBoletin(null);
        }
      } catch (error) {
        console.error('Error al cargar boletín del hijo:', error);
        setBoletin(null);
      } finally {
        setCargandoBoletin(false);
      }
    };

    fetchBoletin();
  }, [estudianteSeleccionadoId, filtrosAplicados.fechaDesde, filtrosAplicados.fechaHasta]);

  // Opciones únicas de Materias y Cursos de los estudiantes vinculados al tutor
  const opcionesMateria = useMemo(() => {
    const mapa = new Map<string, string>();
    hijos.forEach((h) => {
      (h.materias || []).forEach((m) => {
        const nombre = String(m.nombre_materia || '').trim();
        if (!nombre) return;
        const clave = normalizarTexto(nombre);
        if (!mapa.has(clave)) mapa.set(clave, nombre);
      });
    });
    return Array.from(mapa.values()).sort((a, b) => a.localeCompare(b, 'es'));
  }, [hijos]);

  const opcionesCurso = useMemo(() => {
    const mapa = new Map<string, string>();
    hijos.forEach((h) => {
      const curso = String(h.curso || '').trim();
      if (!curso) return;
      const clave = normalizarTexto(curso);
      if (!mapa.has(clave)) mapa.set(clave, curso);
    });
    return Array.from(mapa.values()).sort((a, b) => a.localeCompare(b, 'es', { numeric: true }));
  }, [hijos]);

  // Filtrado de estudiantes relacionados según multifiltro aplicado
  const hijosFiltrados = useMemo(() => {
    const dniQ = filtrosAplicados.dni.replace(/\D/g, '').trim();
    const apellidoQ = normalizarTexto(filtrosAplicados.apellido);
    const nombreQ = normalizarTexto(filtrosAplicados.nombre);
    const materiaQ = normalizarTexto(filtrosAplicados.materia);
    const cursoQ = normalizarTexto(filtrosAplicados.curso);

    return hijos.filter((h) => {
      if (dniQ && !String(h.dni || '').replace(/\D/g, '').includes(dniQ)) return false;
      if (apellidoQ && !normalizarTexto(h.apellido).includes(apellidoQ)) return false;
      if (nombreQ && !normalizarTexto(h.nombre).includes(nombreQ)) return false;
      if (cursoQ && normalizarTexto(h.curso) !== cursoQ) return false;
      if (materiaQ) {
        const tieneMateria = (h.materias || []).some(
          (m) => normalizarTexto(m.nombre_materia) === materiaQ
        );
        if (!tieneMateria) return false;
      }
      return true;
    });
  }, [hijos, filtrosAplicados]);

  const handleBuscar = (e: React.FormEvent) => {
    e.preventDefault();
    const errFecha = validarRangoFechas(fechaDesdeDraft, fechaHastaDraft);
    if (errFecha) {
      setErrorFechas(errFecha);
      return;
    }
    setErrorFechas(null);
    const nuevosFiltros: FiltrosTutor = {
      dni: dniDraft,
      apellido: apellidoDraft,
      nombre: nombreDraft,
      materia: materiaDraft,
      curso: cursoDraft,
      fechaDesde: fechaDesdeDraft,
      fechaHasta: fechaHastaDraft,
    };
    setFiltrosAplicados(nuevosFiltros);

    // Si había un estudiante seleccionado que ya no coincide con los filtros, limpiar selección
    if (estudianteSeleccionadoId) {
      const dniQ = nuevosFiltros.dni.replace(/\D/g, '').trim();
      const apellidoQ = normalizarTexto(nuevosFiltros.apellido);
      const nombreQ = normalizarTexto(nuevosFiltros.nombre);
      const materiaQ = normalizarTexto(nuevosFiltros.materia);
      const cursoQ = normalizarTexto(nuevosFiltros.curso);

      const estActual = hijos.find((h) => h._id === estudianteSeleccionadoId);
      const sigueCoincidiendo =
        estActual &&
        (!dniQ || String(estActual.dni || '').replace(/\D/g, '').includes(dniQ)) &&
        (!apellidoQ || normalizarTexto(estActual.apellido).includes(apellidoQ)) &&
        (!nombreQ || normalizarTexto(estActual.nombre).includes(nombreQ)) &&
        (!cursoQ || normalizarTexto(estActual.curso) === cursoQ) &&
        (!materiaQ ||
          (estActual.materias || []).some((m) => normalizarTexto(m.nombre_materia) === materiaQ));

      if (!sigueCoincidiendo) {
        setEstudianteSeleccionadoId('');
      }
    }
  };

  const handleLimpiarFiltros = () => {
    setDniDraft('');
    setApellidoDraft('');
    setNombreDraft('');
    setMateriaDraft('');
    setCursoDraft('');
    setFechaDesdeDraft('');
    setFechaHastaDraft('');
    setErrorFechas(null);
    setFiltrosAplicados({
      dni: '',
      apellido: '',
      nombre: '',
      materia: '',
      curso: '',
      fechaDesde: '',
      fechaHasta: '',
    });
  };

  const hayFiltrosActivos =
    filtrosAplicados.dni.trim() !== '' ||
    filtrosAplicados.apellido.trim() !== '' ||
    filtrosAplicados.nombre.trim() !== '' ||
    filtrosAplicados.materia !== '' ||
    filtrosAplicados.curso !== '' ||
    filtrosAplicados.fechaDesde !== '' ||
    filtrosAplicados.fechaHasta !== '';

  // Filas académicas del estudiante seleccionado (ordenadas ascendentemente por Materia y filtradas por Materia si aplica)
  const filasAcademicasVisibles = useMemo(() => {
    if (!boletin) return [];
    const ordenada = [...boletin.tablaAcademica].sort((a, b) =>
      a.materia.localeCompare(b.materia, 'es', { sensitivity: 'base' })
    );
    const matFiltroNorm = normalizarTexto(filtrosAplicados.materia);
    if (!matFiltroNorm) return ordenada;
    return ordenada.filter((m) => normalizarTexto(m.materia) === matFiltroNorm);
  }, [boletin, filtrosAplicados.materia]);

  // Promedio Total acumulado debajo de la grilla (misma lógica que Alumno/Estudiante)
  const { promedioTotalTexto, promedioTotalValor, cantidadMateriasPromediadas } = useMemo(() => {
    const promediosValidos = filasAcademicasVisibles
      .map((row) => {
        if (
          !row.promedioFinal ||
          row.promedioFinal === '-' ||
          row.promedioFinal.toLowerCase() === 'sin nota'
        ) {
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
  }, [filasAcademicasVisibles]);

  const handleDescargarLibreta = () => {
    if (!boletin) return;
    exportarLibretaTutorAPdf(boletin);
  };

  const handleDescargarCertificado = (item: ItemInasistencia) => {
    if (!item.adjunto_data) return;
    const link = document.createElement('a');
    link.href = item.adjunto_data;
    link.download = item.adjunto_nombre || `certificado_${item.fecha || 'inasistencia'}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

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

  if (cargandoHijos) {
    return (
      <div className="p-8 max-w-7xl mx-auto text-center text-slate-500 font-sans text-sm">
        Cargando estudiantes vinculados...
      </div>
    );
  }

  if (hijos.length === 0) {
    return (
      <div className="p-8 max-w-4xl mx-auto font-sans">
        <div className="bg-amber-50 border border-amber-200 p-6 rounded-xl text-amber-800 text-sm">
          <h3 className="font-bold text-base mb-1">Sin Estudiantes Vinculados</h3>
          <p>
            No se encontraron alumnos vinculados a su cuenta de tutor. Si cree que esto es un error,
            por favor comuníquese con la Preceptoría o Administración del Instituto José Peña.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 md:p-8 max-w-7xl mx-auto font-sans space-y-6">
      <AlertaPromedioBajoBanner />
      {/* 1. Multifiltro de Consulta de Estudiantes Relacionados (Solo lectura) */}
      <form
        onSubmit={handleBuscar}
        className="bg-white rounded-xl border border-slate-200/90 shadow-xs p-6 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h2 className="text-base font-bold text-[#1b2a4a]">
              Consulta de Estudiantes Vinculados (Multifiltro)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Busque entre los estudiantes asociados a su cuenta y seleccione uno para consultar su expediente y descargar la libreta en PDF.
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 text-[11px] font-bold border border-slate-200 self-start sm:self-center shrink-0">
            Solo lectura
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-3">
          <div>
            <label
              htmlFor="tutor-filtro-dni"
              className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1"
            >
              DNI
            </label>
            <input
              id="tutor-filtro-dni"
              type="text"
              value={dniDraft}
              onChange={(e) => setDniDraft(e.target.value.replace(/\D/g, ''))}
              placeholder="Ej: 48123456"
              className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
            />
          </div>

          <div>
            <label
              htmlFor="tutor-filtro-apellido"
              className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1"
            >
              Apellido
            </label>
            <input
              id="tutor-filtro-apellido"
              type="text"
              value={apellidoDraft}
              onChange={(e) => setApellidoDraft(e.target.value)}
              placeholder="Buscar por apellido"
              className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
            />
          </div>

          <div>
            <label
              htmlFor="tutor-filtro-nombre"
              className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1"
            >
              Nombre
            </label>
            <input
              id="tutor-filtro-nombre"
              type="text"
              value={nombreDraft}
              onChange={(e) => setNombreDraft(e.target.value)}
              placeholder="Buscar por nombre"
              className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
            />
          </div>

          <div>
            <label
              htmlFor="tutor-filtro-materia"
              className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1"
            >
              Materia
            </label>
            <ComboBox
              id="tutor-filtro-materia"
              value={materiaDraft}
              onChange={(e) => setMateriaDraft(e.target.value)}
              placeholder="Buscar materia..."
              className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-sm text-slate-800 font-medium focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20 cursor-pointer"
            >
              <option value="">Todas las materias</option>
              {opcionesMateria.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </ComboBox>
          </div>

          <div>
            <label
              htmlFor="tutor-filtro-curso"
              className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1"
            >
              Curso
            </label>
            <ComboBox
              id="tutor-filtro-curso"
              value={cursoDraft}
              onChange={(e) => setCursoDraft(e.target.value)}
              placeholder="Buscar curso..."
              className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-sm text-slate-800 font-medium focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20 cursor-pointer"
            >
              <option value="">Todos los cursos</option>
              {opcionesCurso.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </ComboBox>
          </div>

          <div>
            <label
              htmlFor="tutor-filtro-fecha-desde"
              className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1"
            >
              Fecha Desde
            </label>
            <input
              id="tutor-filtro-fecha-desde"
              type="date"
              value={fechaDesdeDraft}
              max={fechaHastaDraft || undefined}
              onChange={(e) => {
                const val = e.target.value;
                setFechaDesdeDraft(val);
                setErrorFechas(validarRangoFechas(val, fechaHastaDraft));
              }}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-sm text-slate-800 font-medium focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
            />
          </div>

          <div>
            <label
              htmlFor="tutor-filtro-fecha-hasta"
              className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1"
            >
              Fecha Hasta
            </label>
            <input
              id="tutor-filtro-fecha-hasta"
              type="date"
              value={fechaHastaDraft}
              min={fechaDesdeDraft || undefined}
              onChange={(e) => {
                const val = e.target.value;
                setFechaHastaDraft(val);
                setErrorFechas(validarRangoFechas(fechaDesdeDraft, val));
              }}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-sm text-slate-800 font-medium focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
            />
          </div>
        </div>

        {errorFechas && (
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorFechas}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3 pt-1">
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

      {/* 2. Listado de Estudiantes Relacionados Coincidentes */}
      <div className="bg-white rounded-xl border border-slate-200/90 shadow-xs overflow-hidden">
        <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="font-bold text-sm text-[#1b2a4a]">
              Estudiantes Relacionados ({hijosFiltrados.length})
            </h3>
            <p className="text-xs text-slate-500">
              Seleccione un estudiante de la lista para visualizar su libreta completa y habilitar la descarga en PDF.
            </p>
          </div>
        </div>

        {hijosFiltrados.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No se encontraron estudiantes vinculados que coincidan con los criterios de búsqueda.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500 bg-slate-50/50">
                  <th className="py-3 px-5">DNI</th>
                  <th className="py-3 px-5">Apellido y Nombre</th>
                  <th className="py-3 px-5">Curso y Sección</th>
                  <th className="py-3 px-5">Turno</th>
                  <th className="py-3 px-5">Vínculo</th>
                  <th className="py-3 px-5 text-right">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs text-slate-700">
                {hijosFiltrados.map((h) => {
                  const estaSeleccionado = h._id === estudianteSeleccionadoId;
                  return (
                    <tr
                      key={h._id}
                      onClick={() => setEstudianteSeleccionadoId(h._id)}
                      className={`cursor-pointer transition-colors ${
                        estaSeleccionado
                          ? 'bg-blue-50/70'
                          : 'hover:bg-slate-50/80'
                      }`}
                    >
                      <td className="py-3.5 px-5 font-mono font-semibold text-slate-800">
                        {h.dni}
                      </td>
                      <td className="py-3.5 px-5 font-bold text-[#1b2a4a]">
                        {h.apellido}, {h.nombre}
                      </td>
                      <td className="py-3.5 px-5 font-medium text-slate-700">
                        {h.curso} — {h.seccion}
                      </td>
                      <td className="py-3.5 px-5">{h.turno}</td>
                      <td className="py-3.5 px-5">
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold text-[11px]">
                          {h.tipo_vinculo}
                        </span>
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEstudianteSeleccionadoId(h._id);
                          }}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                            estaSeleccionado
                              ? 'bg-[#1b2a4a] text-white'
                              : 'bg-slate-100 hover:bg-[#1b2a4a] text-slate-700 hover:text-white border border-slate-200'
                          }`}
                        >
                          <UserCheck className="w-3.5 h-3.5" />
                          <span>{estaSeleccionado ? 'Seleccionado' : 'Seleccionar'}</span>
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

      {/* 3. Expediente del Estudiante Seleccionado */}
      {!estudianteSeleccionadoId ? (
        <div className="bg-slate-50 border border-dashed border-slate-300 rounded-xl p-8 text-center text-sm text-slate-500">
          Seleccione un estudiante en el listado superior para consultar sus calificaciones, inasistencias, sanciones y habilitar el botón <strong>Descargar libreta</strong>.
        </div>
      ) : cargandoBoletin || !boletin ? (
        <div className="py-12 text-center text-slate-400 text-sm">
          Cargando expediente escolar del estudiante...
        </div>
      ) : (
        <>
          {/* 3a. Encabezado del Estudiante (sin Legajo) + Descargar Libreta PDF */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-6 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="flex items-center space-x-4">
              <div className="w-14 h-14 rounded-full bg-[#1b2a4a]/10 border border-[#1b2a4a]/20 text-[#1b2a4a] flex items-center justify-center font-extrabold text-xl shrink-0">
                {boletin.perfil.nombre?.[0]}
                {boletin.perfil.apellido?.[0]}
              </div>
              <div>
                <h2 className="text-xl font-bold text-[#1b2a4a]">
                  {boletin.perfil.nombre} {boletin.perfil.apellido}
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  Documento (DNI):{' '}
                  <span className="font-semibold text-slate-700">{boletin.perfil.dni}</span>
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0">
              <div className="grid grid-cols-3 gap-3 bg-slate-50 p-3 rounded-lg border border-slate-200 text-center">
                <div className="px-3 py-1">
                  <span className="block text-[10px] uppercase font-bold text-slate-400 tracking-wider">
                    Año / Curso
                  </span>
                  <span className="text-sm font-extrabold text-[#1b2a4a]">
                    {boletin.perfil.curso}
                  </span>
                </div>
                <div className="px-3 py-1 border-l border-slate-200">
                  <span className="block text-[10px] uppercase font-bold text-slate-400 tracking-wider">
                    Sección
                  </span>
                  <span className="text-sm font-extrabold text-[#1b2a4a]">
                    {boletin.perfil.seccion}
                  </span>
                </div>
                <div className="px-3 py-1 border-l border-slate-200">
                  <span className="block text-[10px] uppercase font-bold text-slate-400 tracking-wider">
                    Turno
                  </span>
                  <span className="text-sm font-extrabold text-[#1b2a4a]">
                    {boletin.perfil.turno}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={handleDescargarLibreta}
                className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-lg bg-[#a4161a] hover:bg-[#801013] text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
              >
                <FileText className="w-4 h-4" />
                <span>Descargar libreta</span>
              </button>
            </div>
          </div>

          {/* 3b. Tarjetas Resumen (Sanciones RN-03 e Inasistencias RN-02 - clickeables, solo lectura) */}
          {(() => {
            const evalInas = boletin.inasistencias.rn02 || evaluarEstadoInasistenciasRN02(boletin.inasistencias.total);
            const evalSanc = boletin.sanciones.evaluacion || evaluarEstadoSancionesRN02(boletin.sanciones.total);
            const convRn03 = boletin.sanciones.convivenciaRN03;
            const esCondicional =
              boletin.perfil.estado_convivencia === 'Condicional' || Boolean(convRn03?.esCondicional);

            return (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <button
                    type="button"
                    onClick={() => setModalResumenActivo('sanciones')}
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
                    onClick={() => setModalResumenActivo('inasistencias')}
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
                        Notificación Disciplinaria RN-03 — Estado de Convivencia: Condicional
                      </p>
                      <p>
                        El estudiante registra una sanción grave / suspensión conforme al Acuerdo Escolar de Convivencia. Requiere intervención del Gabinete Psicopedagógico (
                        {convRn03 && convRn03.pendientesGabinete === 0
                          ? 'Intervención completada'
                          : `${convRn03?.pendientesGabinete ?? 1} pendiente(s)`}
                        ) y firma formal del Padre / Tutor (
                        {convRn03 && convRn03.pendientesFirmaTutor === 0
                          ? 'Firmada / Acuse de Recibo'
                          : `${convRn03?.pendientesFirmaTutor ?? 1} firma(s) pendiente(s)`}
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

          {/* 3c. Rendimiento Académico y Calificaciones (Solo lectura, orden ASC por Materia) */}
          <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs overflow-hidden">
            <div className="p-6 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-50/50">
              <div>
                <h3 className="font-bold text-base text-[#1b2a4a]">
                  Rendimiento Académico y Calificaciones
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Ordenado alfabéticamente de forma ascendente por materia. Vista de consulta en modo lectura.
                  {filtrosAplicados.materia
                    ? ` Filtrado por materia: ${filtrosAplicados.materia}.`
                    : ''}
                </p>
              </div>
              <span className="px-3 py-1 bg-[#1b2a4a]/10 text-[#1b2a4a] font-bold text-xs rounded-full border border-[#1b2a4a]/20 self-start sm:self-center">
                Ciclo Lectivo {boletin.ciclo_lectivo || '2026'}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-100 text-slate-600 text-xs font-bold uppercase tracking-wider border-b border-slate-200">
                    <th className="py-3.5 px-6">Materia</th>
                    <th className="py-3.5 px-4 text-center">1° Trimestre</th>
                    <th className="py-3.5 px-4 text-center">2° Trimestre</th>
                    <th className="py-3.5 px-4 text-center">3° Trimestre</th>
                    <th className="py-3.5 px-6 text-center">Promedio General</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filasAcademicasVisibles.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-400 text-xs">
                        No se encontraron materias para los criterios seleccionados.
                      </td>
                    </tr>
                  ) : (
                    filasAcademicasVisibles.map((m) => {
                      const estadoProm = evaluarEstadoPromedio(m.promedioFinal);

                      return (
                        <tr
                          key={m.materia_id || m.materia}
                          className="hover:bg-slate-50/80 transition-colors"
                        >
                          <td className="py-4 px-6 font-semibold text-[#1b2a4a]">{m.materia}</td>
                          <td className="py-4 px-4 text-center">{renderNotaCell(m.t1)}</td>
                          <td className="py-4 px-4 text-center">{renderNotaCell(m.t2)}</td>
                          <td className="py-4 px-4 text-center">{renderNotaCell(m.t3)}</td>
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
                        cantidadMateriasPromediadas === 1
                          ? 'materia calificada'
                          : 'materias calificadas'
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

          {/* 3d. Historial de Inasistencias: Fecha, Tipología RN-02 y Peso, Motivo, Archivos Adjuntados */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            {(() => {
              const evalInasHist =
                boletin.inasistencias.rn02 || evaluarEstadoInasistenciasRN02(boletin.inasistencias.total);
              return (
                <div className="p-4 bg-slate-50 border-b border-slate-200 font-bold text-sm text-[#1b2a4a] flex items-center justify-between gap-2">
                  <span>Historial de Inasistencias (RN-02)</span>
                  <span className={`px-2.5 py-0.5 rounded border text-xs font-bold tabular-nums ${evalInasHist.badgeClass}`}>
                    {evalInasHist.acumuladoTexto} / {evalInasHist.limite} ({evalInasHist.porcentajeTexto}) · {evalInasHist.label}
                  </span>
                </div>
              );
            })()}

            {boletin.inasistencias.listado.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400 italic">
                No registra inasistencias acumuladas.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      <th className="py-3 px-4 whitespace-nowrap">Fecha</th>
                      <th className="py-3 px-4 whitespace-nowrap">Tipología RN-02 / Peso</th>
                      <th className="py-3 px-4">Motivo</th>
                      <th className="py-3 px-4 whitespace-nowrap">Archivos Adjuntados</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-700">
                    {boletin.inasistencias.listado.map((item) => {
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
                      const tieneCert = Boolean(
                        item.certificado_cargado || item.adjunto_data || item.adjunto_nombre
                      );
                      return (
                        <tr key={item.id} className="hover:bg-slate-50/70">
                          <td className="py-3.5 px-4 font-mono font-semibold text-slate-700 whitespace-nowrap">
                            {item.fecha || '-'}
                            {item.horario_llegada ? (
                              <span className="block text-[10px] font-normal text-slate-500">
                                {item.horario_llegada} hs
                              </span>
                            ) : null}
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center px-2.5 py-0.5 rounded border text-[11px] font-bold tabular-nums ${badgeCls}`}
                            >
                              {rnItem.tipologia} ({formatearPesoFaltaAr(rnItem.peso)})
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-slate-800">
                            <div className="font-medium">
                              {item.motivo || item.observacion || `${rnItem.tipologia} — ${item.materia}`}
                            </div>
                            {item.materia && (
                              <span className="text-[11px] text-slate-500">
                                Materia: {item.materia}
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            {tieneCert ? (
                              <div className="inline-flex items-center gap-2">
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-blue-50 text-blue-800 border border-blue-200 font-semibold text-[11px]">
                                  <CheckCircle2 className="w-3.5 h-3.5 text-blue-600" />
                                  <span>
                                    Certificado: {item.adjunto_nombre || 'Archivo adjunto'}
                                  </span>
                                </span>
                                {item.adjunto_data && (
                                  <button
                                    type="button"
                                    onClick={() => setCertificadoPreview(item)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 font-semibold text-[11px] cursor-pointer"
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                    <span>Ver</span>
                                  </button>
                                )}
                              </div>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-slate-400 italic">
                                <Paperclip className="w-3.5 h-3.5" />
                                <span>Sin certificado adjunto</span>
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* 3e. Historial de Sanciones: Fecha, Tipificación RN-03, Motivo y Seguimiento */}
          {(() => {
            const evalSanc =
              boletin.sanciones.evaluacion ||
              evaluarEstadoSancionesRN02(boletin.sanciones.total);
            const evalInas =
              boletin.inasistencias.rn02 ||
              evaluarEstadoInasistenciasRN02(boletin.inasistencias.total);
            const convRn03 = boletin.sanciones.convivenciaRN03;
            const esCondicional =
              boletin.perfil.estado_convivencia === 'Condicional' || Boolean(convRn03?.esCondicional);
            return (
              <>
                <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
                  <div className="p-4 bg-slate-50 border-b border-slate-200 font-bold text-sm text-[#1b2a4a] flex flex-wrap items-center justify-between gap-2">
                    <span>Historial de Sanciones y Convivencia (RN-03)</span>
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2.5 py-0.5 rounded border text-xs font-bold tabular-nums ${evalSanc.badgeClass}`}
                      >
                        {evalSanc.cantidadTexto} · {evalSanc.label}
                      </span>
                      {esCondicional && (
                        <span className="px-2.5 py-0.5 rounded border text-xs font-bold bg-[#f8d7da] text-[#842029] border-[#f5c2c7]">
                          Estado: Condicional (RN-03)
                        </span>
                      )}
                    </div>
                  </div>

                  {boletin.sanciones.listado.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-400 italic">
                      Sin registros disciplinarios o sanciones.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-50/50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                            <th className="py-3 px-4 whitespace-nowrap">Fecha</th>
                            <th className="py-3 px-4 whitespace-nowrap">Tipificación RN-03</th>
                            <th className="py-3 px-4">Motivo / Seguimiento AEC</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-slate-700">
                          {boletin.sanciones.listado.map((item) => {
                            const cfg = resolverGravedadSancionRN03(
                              item.gravedad || item.tipo_sancion || item.sancion,
                              item.sancion
                            );
                            const peso = item.peso_sancion ?? cfg.pesoNumerico;
                            return (
                              <tr key={item.id} className="hover:bg-slate-50/70">
                                <td className="py-3.5 px-4 font-mono font-semibold text-slate-700 whitespace-nowrap">
                                  {item.fecha || '-'}
                                </td>
                                <td className="py-3.5 px-4 whitespace-nowrap">
                                  <div className="flex flex-col items-start gap-1">
                                    <span
                                      className={`inline-flex items-center px-2.5 py-1 rounded border text-[11px] font-bold ${cfg.badgeClass}`}
                                    >
                                      Nivel {cfg.nivel} · {cfg.gravedad}
                                    </span>
                                    <span className="text-[10px] font-semibold text-slate-500">
                                      {peso === 0
                                        ? 'Sin cómputo numérico (0)'
                                        : `Computa: ${formatearNumeroDecimalAr(peso)}`}
                                    </span>
                                  </div>
                                </td>
                                <td className="py-3.5 px-4 text-slate-800 space-y-1">
                                  <div className="font-medium">
                                    {item.motivo || item.observacion || item.materia}
                                  </div>
                                  <div className="text-[11px] text-slate-500">
                                    {item.materia ? `Materia: ${item.materia}` : ''}
                                    {item.articulo_aec ? ` · Art. AEC: ${item.articulo_aec}` : ''}
                                  </div>
                                  {item.descargo_alumno && (
                                    <div className="text-[11px] text-slate-600">
                                      <strong className="text-slate-700">Descargo:</strong> {item.descargo_alumno}
                                    </div>
                                  )}
                                  {(cfg.requiereGabinetePsicopedagogico || item.requiere_gabinete) && (
                                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                      <span className="px-2 py-0.5 rounded border bg-[#f8d7da] text-[#842029] border-[#f5c2c7] text-[10px] font-bold">
                                        Gabinete: {item.intervencion_gabinete_estado || 'Pendiente de intervención'}
                                      </span>
                                      <span className="px-2 py-0.5 rounded border bg-white text-slate-700 border-slate-300 text-[10px] font-bold">
                                        Firma Tutor:{' '}
                                        {item.estado_notificacion === 'Firmada / Acuse de Recibo'
                                          ? 'Firmada / Acuse de Recibo'
                                          : 'Pendiente firma'}
                                      </span>
                                    </div>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Modales de detalle rápido desde tarjetas resumen (Solo lectura) */}
                <Modal
                  isOpen={modalResumenActivo === 'sanciones'}
                  onClose={() => setModalResumenActivo(null)}
                  title={`Historial de Sanciones RN-03 (${evalSanc.cantidadTexto} · ${evalSanc.label})`}
                >
                  {boletin.sanciones.listado.length === 0 ? (
                    <div className="p-4 bg-[#d1e7dd] border border-[#badbcc] rounded-lg text-xs text-[#0f5132] font-medium">
                      El estudiante no registra sanciones disciplinarias ({evalSanc.label}).
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {boletin.sanciones.listado.map((sanc) => {
                        const cfg = resolverGravedadSancionRN03(
                          sanc.gravedad || sanc.tipo_sancion || sanc.sancion,
                          sanc.sancion
                        );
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
                                <span className="px-2 py-0.5 rounded bg-white/80 border border-slate-200 text-slate-700 font-semibold">
                                  {peso === 0 ? 'Sin cómputo (0)' : `Computa: ${formatearNumeroDecimalAr(peso)}`}
                                </span>
                              </div>
                            </div>
                            <p className="text-slate-800">
                              <span className="font-bold">Motivo:</span>{' '}
                              {sanc.motivo || sanc.observacion || sanc.materia}
                              {sanc.articulo_aec ? ` · Art. AEC: ${sanc.articulo_aec}` : ''}
                            </p>
                            {sanc.descargo_alumno && (
                              <p className="text-slate-700">
                                <span className="font-bold">Descargo:</span> {sanc.descargo_alumno}
                              </p>
                            )}
                            {(cfg.requiereGabinetePsicopedagogico || sanc.requiere_gabinete) && (
                              <div className="flex flex-wrap items-center gap-1.5 pt-1">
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

                <Modal
                  isOpen={modalResumenActivo === 'inasistencias'}
                  onClose={() => setModalResumenActivo(null)}
                  title={`Cómputo de Inasistencias RN-02 (${evalInas.acumuladoTexto} / ${evalInas.limiteAnual} · ${evalInas.label})`}
                >
                  {boletin.inasistencias.listado.length === 0 ? (
                    <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600 font-medium">
                      No registra asistencias o inasistencias computadas.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {boletin.inasistencias.listado.map((item) => {
                        const rnItem = resolverPesoYTipologiaAsistencia({
                          tipologia: item.tipologia,
                          valor: item.concepto,
                          peso_falta: item.peso_falta,
                          horario_llegada: item.horario_llegada,
                          observacion: item.observacion,
                        });
                        const itemBadgeCls =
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
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-[#1b2a4a]">
                                Fecha: <span className="font-mono">{item.fecha || '-'}</span>
                                {item.horario_llegada ? (
                                  <span className="ml-2 text-[11px] font-normal text-slate-500">
                                    ({item.horario_llegada} hs)
                                  </span>
                                ) : null}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded border font-semibold tabular-nums ${itemBadgeCls}`}
                              >
                                {rnItem.tipologia} ({formatearPesoFaltaAr(rnItem.peso)})
                              </span>
                            </div>
                            <p className="text-slate-800">
                              <span className="font-bold">Motivo:</span>{' '}
                              {item.motivo || item.observacion || `${rnItem.tipologia} — ${item.materia}`}
                            </p>
                            <p className="text-slate-600">
                              <span className="font-bold">Certificado adjunto:</span>{' '}
                              {item.certificado_cargado || item.adjunto_data || item.adjunto_nombre
                                ? item.adjunto_nombre || 'Certificado cargado'
                                : 'Sin certificado adjunto'}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </Modal>
              </>
            );
          })()}

          {/* Modal de vista previa / descarga de certificado (Solo lectura) */}
          <Modal
            isOpen={Boolean(certificadoPreview)}
            onClose={() => setCertificadoPreview(null)}
            title={`Certificado Adjunto — ${certificadoPreview?.fecha || ''}`}
          >
            {certificadoPreview && (
              <div className="space-y-4 text-xs">
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                  <div className="font-bold text-slate-800 flex items-center gap-1.5">
                    {certificadoPreview.adjunto_tipo === 'application/pdf' ? (
                      <FileText className="w-4 h-4 text-rose-600" />
                    ) : (
                      <ImageIcon className="w-4 h-4 text-blue-600" />
                    )}
                    <span>{certificadoPreview.adjunto_nombre || 'Certificado'}</span>
                  </div>
                  <p className="text-slate-600">
                    Motivo: {certificadoPreview.motivo || certificadoPreview.observacion || '-'}
                  </p>
                </div>

                {certificadoPreview.adjunto_data &&
                  certificadoPreview.adjunto_tipo?.startsWith('image/') && (
                    <div className="border border-slate-200 rounded-lg overflow-hidden bg-slate-100 flex justify-center p-2">
                      <img
                        src={certificadoPreview.adjunto_data}
                        alt={certificadoPreview.adjunto_nombre || 'Certificado médico'}
                        className="max-h-80 object-contain rounded"
                      />
                    </div>
                  )}

                {certificadoPreview.adjunto_data &&
                  certificadoPreview.adjunto_tipo === 'application/pdf' && (
                    <iframe
                      title="Vista previa certificado"
                      src={certificadoPreview.adjunto_data}
                      className="w-full h-80 border border-slate-200 rounded-lg"
                    />
                  )}

                <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                  {certificadoPreview.adjunto_data && (
                    <button
                      type="button"
                      onClick={() => handleDescargarCertificado(certificadoPreview)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1b2a4a] hover:bg-[#243761] text-white font-bold cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Descargar certificado</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setCertificadoPreview(null)}
                    className="px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer"
                  >
                    Cerrar
                  </button>
                </div>
              </div>
            )}
          </Modal>
        </>
      )}
    </div>
  );
};
