/**
 * @archivo src/components/CalendarioAcademico.tsx
 * @descripción Componente interactivo de Calendario Académico Institucional del Instituto José Peña.
 * Exclusivo para gestión por el Director (exámenes, coloquios, recuperatorios, actos, días especiales,
 * pre-matrícula y matrícula) con rango fecha/hora Desde-Hasta y modo solo lectura para el resto de roles.
 */

import React, { useEffect, useState, useMemo, useCallback } from 'react';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  MapPin,
  Users,
  GraduationCap,
  Sparkles,
  Search,
  Filter,
  Plus,
  X,
  AlertCircle,
  FileText,
  Award,
  Sun,
  ClipboardCheck,
  BookOpen,
  CheckCircle,
  CalendarDays,
  RefreshCw,
  Star,
  UserCheck,
  Pencil,
  Trash2,
  Eye,
} from 'lucide-react';
import { IEventoAcademico, TipoEventoAcademico, ICurso, IMateria, IUser } from '../types.js';
import { validarRangoFechas } from '../utils/dateRangeFilter.js';
import { ComboBox } from './ComboBox.js';

interface CalendarioAcademicoProps {
  usuario?: IUser | null;
  onNavigateToSection?: (section: string) => void;
}

const MESES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

const DIAS_SEMANA = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const TURNOS_EVENTO = ['Todos', 'Mañana', 'Tarde', 'Noche'] as const;

// Tipos habilitados exclusivamente para carga por el Director
const TIPOS_DIRECTOR: { value: TipoEventoAcademico; label: string }[] = [
  { value: 'Examen', label: 'Fechas de exámenes' },
  { value: 'Coloquio', label: 'Coloquios' },
  { value: 'Recuperatorio', label: 'Recuperatorios' },
  { value: 'Acto', label: 'Fechas de actos' },
  { value: 'Dia_Especial', label: 'Días especiales' },
  { value: 'Pre_Matricula', label: 'Fecha de pre matrícula' },
  { value: 'Matricula', label: 'Matrícula' },
];

// Tipos con ventana máxima de 1 mes de anticipación y eliminación automática 1 hora después de finalizar
const TIPOS_VENTANA_LIMITADA: TipoEventoAcademico[] = [
  'Examen',
  'Coloquio',
  'Recuperatorio',
  'Pre_Matricula',
  'Inscripcion',
  'Matricula',
];

const CONFIG_TIPOS: Record<
  TipoEventoAcademico,
  {
    label: string;
    shortLabel: string;
    bg: string;
    text: string;
    border: string;
    dot: string;
    pillActive: string;
    pillIdle: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  Examen: {
    label: 'Fechas de Exámenes',
    shortLabel: 'Exámenes',
    bg: 'bg-amber-50',
    text: 'text-amber-900',
    border: 'border-amber-200',
    dot: 'bg-amber-500',
    pillActive: 'bg-amber-600 text-white shadow-xs',
    pillIdle: 'bg-white text-amber-800 border border-amber-200 hover:bg-amber-50',
    icon: GraduationCap,
  },
  Coloquio: {
    label: 'Coloquios',
    shortLabel: 'Coloquios',
    bg: 'bg-orange-50',
    text: 'text-orange-900',
    border: 'border-orange-200',
    dot: 'bg-orange-500',
    pillActive: 'bg-orange-600 text-white shadow-xs',
    pillIdle: 'bg-white text-orange-800 border border-orange-200 hover:bg-orange-50',
    icon: BookOpen,
  },
  Recuperatorio: {
    label: 'Recuperatorios',
    shortLabel: 'Recuperatorios',
    bg: 'bg-rose-50',
    text: 'text-rose-900',
    border: 'border-rose-200',
    dot: 'bg-rose-500',
    pillActive: 'bg-rose-600 text-white shadow-xs',
    pillIdle: 'bg-white text-rose-800 border border-rose-200 hover:bg-rose-50',
    icon: RefreshCw,
  },
  Acto: {
    label: 'Fechas de Actos',
    shortLabel: 'Actos',
    bg: 'bg-blue-50',
    text: 'text-blue-900',
    border: 'border-blue-200',
    dot: 'bg-blue-600',
    pillActive: 'bg-blue-600 text-white shadow-xs',
    pillIdle: 'bg-white text-blue-800 border border-blue-200 hover:bg-blue-50',
    icon: Award,
  },
  Dia_Especial: {
    label: 'Días Especiales',
    shortLabel: 'Días Especiales',
    bg: 'bg-teal-50',
    text: 'text-teal-900',
    border: 'border-teal-200',
    dot: 'bg-teal-500',
    pillActive: 'bg-teal-600 text-white shadow-xs',
    pillIdle: 'bg-white text-teal-800 border border-teal-200 hover:bg-teal-50',
    icon: Star,
  },
  Pre_Matricula: {
    label: 'Fecha de Pre-Matrícula',
    shortLabel: 'Pre-Matrícula',
    bg: 'bg-purple-50',
    text: 'text-purple-900',
    border: 'border-purple-200',
    dot: 'bg-purple-500',
    pillActive: 'bg-purple-600 text-white shadow-xs',
    pillIdle: 'bg-white text-purple-800 border border-purple-200 hover:bg-purple-50',
    icon: FileText,
  },
  Matricula: {
    label: 'Matrícula',
    shortLabel: 'Matrícula',
    bg: 'bg-emerald-50',
    text: 'text-emerald-900',
    border: 'border-emerald-200',
    dot: 'bg-emerald-500',
    pillActive: 'bg-emerald-600 text-white shadow-xs',
    pillIdle: 'bg-white text-emerald-800 border border-emerald-200 hover:bg-emerald-50',
    icon: UserCheck,
  },
  Reunion_Padres: {
    label: 'Reuniones de Padres',
    shortLabel: 'Reuniones',
    bg: 'bg-indigo-50',
    text: 'text-indigo-900',
    border: 'border-indigo-200',
    dot: 'bg-indigo-600',
    pillActive: 'bg-indigo-600 text-white shadow-xs',
    pillIdle: 'bg-white text-indigo-800 border border-indigo-200 hover:bg-indigo-50',
    icon: Users,
  },
  Feriado: {
    label: 'Feriados y Asuetos',
    shortLabel: 'Feriados',
    bg: 'bg-emerald-50',
    text: 'text-emerald-900',
    border: 'border-emerald-200',
    dot: 'bg-emerald-500',
    pillActive: 'bg-emerald-600 text-white shadow-xs',
    pillIdle: 'bg-white text-emerald-800 border border-emerald-200 hover:bg-emerald-50',
    icon: Sun,
  },
  Cierre_Notas: {
    label: 'Cierre de Calificaciones',
    shortLabel: 'Cierre Notas',
    bg: 'bg-rose-50',
    text: 'text-rose-900',
    border: 'border-rose-200',
    dot: 'bg-rose-500',
    pillActive: 'bg-rose-600 text-white shadow-xs',
    pillIdle: 'bg-white text-rose-800 border border-rose-200 hover:bg-rose-50',
    icon: ClipboardCheck,
  },
  Jornada_Docente: {
    label: 'Jornadas Pedagógicas (PNFP)',
    shortLabel: 'Jornadas',
    bg: 'bg-cyan-50',
    text: 'text-cyan-900',
    border: 'border-cyan-200',
    dot: 'bg-cyan-500',
    pillActive: 'bg-cyan-600 text-white shadow-xs',
    pillIdle: 'bg-white text-cyan-800 border border-cyan-200 hover:bg-cyan-50',
    icon: BookOpen,
  },
  Inscripcion: {
    label: 'Inscripciones',
    shortLabel: 'Inscripciones',
    bg: 'bg-purple-50',
    text: 'text-purple-900',
    border: 'border-purple-200',
    dot: 'bg-purple-500',
    pillActive: 'bg-purple-600 text-white shadow-xs',
    pillIdle: 'bg-white text-purple-800 border border-purple-200 hover:bg-purple-50',
    icon: FileText,
  },
  Otro: {
    label: 'Eventos Generales',
    shortLabel: 'Otros',
    bg: 'bg-slate-50',
    text: 'text-slate-900',
    border: 'border-slate-200',
    dot: 'bg-slate-400',
    pillActive: 'bg-slate-700 text-white shadow-xs',
    pillIdle: 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50',
    icon: CalendarDays,
  },
};

function formatearFechaLocalIso(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function calcularFechaMaximaUnMesIso(base: Date = new Date()): string {
  const year = base.getFullYear();
  const month = base.getMonth() + 1;
  const day = base.getDate();
  const targetYear = month > 11 ? year + 1 : year;
  const targetMonth = month % 12;
  const ultimoDiaMesObjetivo = new Date(targetYear, targetMonth + 1, 0).getDate();
  const clampedDay = Math.min(day, ultimoDiaMesObjetivo);
  return formatearFechaLocalIso(new Date(targetYear, targetMonth, clampedDay));
}

function obtenerRangoEvento(ev: IEventoAcademico): { inicio: string; fin: string } {
  const inicio = ev.fechaDesde || ev.fecha;
  const fin = ev.fechaHasta || ev.fechaFin || inicio;
  return { inicio, fin: fin >= inicio ? fin : inicio };
}

function eventoSuperponeRango(
  evInicio: string,
  evFin: string,
  filtroDesde: string,
  filtroHasta: string
): boolean {
  if (filtroDesde && evFin < filtroDesde) return false;
  if (filtroHasta && evInicio > filtroHasta) return false;
  return true;
}

function obtenerHorarioDisplay(ev: IEventoAcademico): string {
  if (ev.horaDesde && ev.horaHasta) {
    return `${ev.horaDesde} - ${ev.horaHasta} hs`;
  }
  return ev.hora || 'Horario Escolar';
}

export const CalendarioAcademico: React.FC<CalendarioAcademicoProps> = ({ usuario }) => {
  const hoyReal = new Date();
  const hoyIso = formatearFechaLocalIso(hoyReal);
  const maxFechaUnMes = calcularFechaMaximaUnMesIso(hoyReal);

  const [mesActual, setMesActual] = useState<number>(hoyReal.getMonth());
  const [anoActual, setAnoActual] = useState<number>(hoyReal.getFullYear());
  const [vista, setVista] = useState<'grilla' | 'agenda'>('grilla');
  const [ahoraTick, setAhoraTick] = useState<number>(() => Date.now());

  // Filtros
  const [filtroTipo, setFiltroTipo] = useState<string>('Todos');
  const [filtroTurno, setFiltroTurno] = useState<string>('Todos');
  const [busqueda, setBusqueda] = useState<string>('');
  const [fechaDesde, setFechaDesde] = useState<string>('');
  const [fechaHasta, setFechaHasta] = useState<string>('');
  const [errorFechas, setErrorFechas] = useState<string | null>(null);

  // Datos
  const [eventos, setEventos] = useState<IEventoAcademico[]>([]);
  const [cursosCatalogo, setCursosCatalogo] = useState<string[]>([]);
  const [materiasCatalogo, setMateriasCatalogo] = useState<string[]>([]);
  const [cargando, setCargando] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Modales y feedback
  const [eventoSeleccionado, setEventoSeleccionado] = useState<IEventoAcademico | null>(null);
  const [mostrarModalCrear, setMostrarModalCrear] = useState<boolean>(false);
  const [eventoEditandoId, setEventoEditandoId] = useState<string | null>(null);
  const [diaSeleccionadoModal, setDiaSeleccionadoModal] = useState<string | null>(null);
  const [mensajeExito, setMensajeExito] = useState<string | null>(null);
  const [errorFormulario, setErrorFormulario] = useState<string | null>(null);
  const [copiadoOk, setCopiadoOk] = useState<boolean>(false);
  const [confirmandoEliminacion, setConfirmandoEliminacion] = useState<boolean>(false);
  const [eventoAEliminar, setEventoAEliminar] = useState<IEventoAcademico | null>(null);
  const [eventoEditandoOriginal, setEventoEditandoOriginal] = useState<IEventoAcademico | null>(null);
  const [eliminando, setEliminando] = useState<boolean>(false);

  // Formulario evento (solo Director)
  const [nuevoTitulo, setNuevoTitulo] = useState('');
  const [nuevoTipo, setNuevoTipo] = useState<TipoEventoAcademico>('Examen');
  const [nuevaFechaDesde, setNuevaFechaDesde] = useState(hoyIso);
  const [nuevaFechaHasta, setNuevaFechaHasta] = useState(hoyIso);
  const [nuevaHoraDesde, setNuevaHoraDesde] = useState('08:00');
  const [nuevaHoraHasta, setNuevaHoraHasta] = useState('10:00');
  const [nuevoLugar, setNuevoLugar] = useState('Aulas del Instituto');
  const [nuevoCurso, setNuevoCurso] = useState('Todos');
  const [nuevaMateria, setNuevaMateria] = useState('Todos');
  const [nuevoTurno, setNuevoTurno] = useState('Todos');
  const [nuevaDescripcion, setNuevaDescripcion] = useState('');
  const [guardando, setGuardando] = useState(false);

  // Únicamente el rol Director puede gestionar (crear, editar, eliminar); el resto es estrictamente lectura
  const puedeGestionar = usuario?.rol === 'Director';

  const cargarEventos = useCallback(async (silencioso = false) => {
    if (!silencioso) setCargando(true);
    setError(null);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch('/api/eventos-academicos', {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (!res.ok) {
        throw new Error('No se pudieron obtener los eventos académicos.');
      }

      const data = await res.json();
      setEventos(data.eventos || []);
      setAhoraTick(Date.now());
    } catch (err: unknown) {
      console.error('Error al cargar calendario académico:', err);
      const msg = err instanceof Error ? err.message : 'Error al conectar con el servidor.';
      setError(msg);
    } finally {
      if (!silencioso) setCargando(false);
    }
  }, []);

  useEffect(() => {
    if (!puedeGestionar) return;
    const cargarCatalogos = async () => {
      try {
        const token = localStorage.getItem('token');
        const headers = { Authorization: `Bearer ${token}` };
        const [resCursos, resMaterias] = await Promise.all([
          fetch('/api/cursos', { headers }),
          fetch('/api/materias', { headers }),
        ]);

        if (resCursos.ok) {
          const dataCursos: ICurso[] = await resCursos.json();
          const nombresCursos = Array.from(
            new Set(
              (Array.isArray(dataCursos) ? dataCursos : [])
                .map((c) => c.nombre_curso?.trim())
                .filter(
                  (n): n is string =>
                    Boolean(n) && n !== 'Todos' && !/^sala\s*(de\s*)?5$/i.test(n)
                )
            )
          ).sort((a, b) => a.localeCompare(b, 'es'));
          setCursosCatalogo(nombresCursos);
        }

        if (resMaterias.ok) {
          const dataMaterias: IMateria[] = await resMaterias.json();
          const nombresMaterias = Array.from(
            new Set(
              (Array.isArray(dataMaterias) ? dataMaterias : [])
                .map((m) => m.nombre_materia?.trim())
                .filter((n): n is string => Boolean(n) && n !== 'Todos')
            )
          ).sort((a, b) => a.localeCompare(b, 'es'));
          setMateriasCatalogo(nombresMaterias);
        }
      } catch (err) {
        console.error('Error al cargar cursos y materias del calendario:', err);
      }
    };
    void cargarCatalogos();
  }, [puedeGestionar]);

  useEffect(() => {
    void cargarEventos();
    const timerReloj = setInterval(() => {
      setAhoraTick(Date.now());
    }, 30_000);
    const timerSync = setInterval(() => {
      void cargarEventos(true);
    }, 60_000);
    return () => {
      clearInterval(timerReloj);
      clearInterval(timerSync);
    };
  }, [cargarEventos]);

  // Ocultar de inmediato cualquier evento cuyo tiempo de expiración (1h post-evento) ya se cumplió
  const eventosVigentes = useMemo(() => {
    return eventos.filter((ev) => {
      if (!ev.expiraEn) return true;
      const expMs = new Date(ev.expiraEn).getTime();
      return Number.isNaN(expMs) || expMs > ahoraTick;
    });
  }, [eventos, ahoraTick]);

  // Filtrado reactivo en cliente
  const eventosFiltrados = useMemo(() => {
    if (validarRangoFechas(fechaDesde, fechaHasta)) {
      return [];
    }
    return eventosVigentes.filter((ev) => {
      if (filtroTipo !== 'Todos' && ev.tipo !== filtroTipo) {
        return false;
      }
      const evTurno = ev.turno || 'Todos';
      if (filtroTurno !== 'Todos' && evTurno !== 'Todos' && evTurno !== filtroTurno) {
        return false;
      }
      if (fechaDesde || fechaHasta) {
        const { inicio, fin } = obtenerRangoEvento(ev);
        if (!eventoSuperponeRango(inicio, fin, fechaDesde, fechaHasta)) {
          return false;
        }
      }
      if (busqueda.trim() !== '') {
        const q = busqueda.toLowerCase().trim();
        const coincideTitulo = ev.titulo.toLowerCase().includes(q);
        const coincideDesc = (ev.descripcion || '').toLowerCase().includes(q);
        const coincideMateria = (ev.materia_nombre || '').toLowerCase().includes(q);
        const coincideLugar = (ev.lugar || '').toLowerCase().includes(q);
        const coincideCurso = (ev.curso_nombre || '').toLowerCase().includes(q);
        const coincideTurno = (ev.turno || '').toLowerCase().includes(q);
        if (
          !coincideTitulo &&
          !coincideDesc &&
          !coincideMateria &&
          !coincideLugar &&
          !coincideCurso &&
          !coincideTurno
        ) {
          return false;
        }
      }
      return true;
    });
  }, [eventosVigentes, filtroTipo, filtroTurno, busqueda, fechaDesde, fechaHasta]);

  // Filtros legacy visibles solo si existen eventos históricos de esas categorías
  const tiposLegacyPresentes = useMemo(() => {
    const legacy: TipoEventoAcademico[] = ['Reunion_Padres', 'Feriado', 'Cierre_Notas', 'Jornada_Docente'];
    return legacy.filter((t) => eventosVigentes.some((e) => e.tipo === t));
  }, [eventosVigentes]);

  // Próximos eventos destacados
  const proximosEventos = useMemo(() => {
    const refStr = `${anoActual}-${String(mesActual + 1).padStart(2, '0')}-01`;
    const ordenados = [...eventosFiltrados].sort((a, b) =>
      obtenerRangoEvento(a).inicio.localeCompare(obtenerRangoEvento(b).inicio)
    );
    const futuros = ordenados.filter((e) => obtenerRangoEvento(e).fin >= refStr);
    return (futuros.length > 0 ? futuros : ordenados).slice(0, 5);
  }, [eventosFiltrados, anoActual, mesActual]);

  const irMesAnterior = () => {
    if (mesActual === 0) {
      setMesActual(11);
      setAnoActual((prev) => prev - 1);
    } else {
      setMesActual((prev) => prev - 1);
    }
  };

  const irMesSiguiente = () => {
    if (mesActual === 11) {
      setMesActual(0);
      setAnoActual((prev) => prev + 1);
    } else {
      setMesActual((prev) => prev + 1);
    }
  };

  const irAHoy = () => {
    const ahora = new Date();
    setMesActual(ahora.getMonth());
    setAnoActual(ahora.getFullYear());
  };

  // Matriz del calendario considerando rangos multi-día (fechaDesde .. fechaHasta)
  const matrizCalendario = useMemo(() => {
    const primerDiaMes = new Date(anoActual, mesActual, 1);
    const ultimoDiaMes = new Date(anoActual, mesActual + 1, 0);

    let diaInicioSemana = primerDiaMes.getDay() - 1;
    if (diaInicioSemana === -1) diaInicioSemana = 6;

    const totalDiasMes = ultimoDiaMes.getDate();
    const ultimoDiaMesAnterior = new Date(anoActual, mesActual, 0).getDate();
    const celdas = [];

    const eventosDelDia = (fechaStr: string) =>
      eventosFiltrados.filter((e) => {
        const { inicio, fin } = obtenerRangoEvento(e);
        return fechaStr >= inicio && fechaStr <= fin;
      });

    for (let i = diaInicioSemana - 1; i >= 0; i--) {
      const diaNum = ultimoDiaMesAnterior - i;
      const mesPrev = mesActual === 0 ? 11 : mesActual - 1;
      const anoPrev = mesActual === 0 ? anoActual - 1 : anoActual;
      const fechaStr = `${anoPrev}-${String(mesPrev + 1).padStart(2, '0')}-${String(diaNum).padStart(2, '0')}`;
      celdas.push({
        dia: diaNum,
        fechaStr,
        esMesActual: false,
        eventos: eventosDelDia(fechaStr),
      });
    }

    for (let d = 1; d <= totalDiasMes; d++) {
      const fechaStr = `${anoActual}-${String(mesActual + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      celdas.push({
        dia: d,
        fechaStr,
        esMesActual: true,
        eventos: eventosDelDia(fechaStr),
      });
    }

    const resto = celdas.length % 7;
    if (resto > 0) {
      const diasFaltantes = 7 - resto;
      for (let s = 1; s <= diasFaltantes; s++) {
        const mesSig = mesActual === 11 ? 0 : mesActual + 1;
        const anoSig = mesActual === 11 ? anoActual + 1 : anoActual;
        const fechaStr = `${anoSig}-${String(mesSig + 1).padStart(2, '0')}-${String(s).padStart(2, '0')}`;
        celdas.push({
          dia: s,
          fechaStr,
          esMesActual: false,
          eventos: eventosDelDia(fechaStr),
        });
      }
    }

    return celdas;
  }, [anoActual, mesActual, eventosFiltrados]);

  const abrirModalNuevoEvento = (fechaSugerida?: string) => {
    if (!puedeGestionar) return;
    const baseFecha = fechaSugerida && fechaSugerida >= hoyIso ? fechaSugerida : hoyIso;
    setEventoEditandoId(null);
    setEventoEditandoOriginal(null);
    setErrorFormulario(null);
    setNuevoTitulo('');
    setNuevoTipo('Examen');
    setNuevaFechaDesde(baseFecha > maxFechaUnMes ? hoyIso : baseFecha);
    setNuevaFechaHasta(baseFecha > maxFechaUnMes ? hoyIso : baseFecha);
    setNuevaHoraDesde('08:00');
    setNuevaHoraHasta('10:00');
    setNuevoLugar('Aulas del Instituto');
    setNuevoCurso('Todos');
    setNuevaMateria('Todos');
    setNuevoTurno('Todos');
    setNuevaDescripcion('');
    setMostrarModalCrear(true);
  };

  const abrirModalEditarEvento = (ev: IEventoAcademico) => {
    if (!puedeGestionar) return;
    const { inicio, fin } = obtenerRangoEvento(ev);
    setEventoEditandoId(ev._id);
    setEventoEditandoOriginal(ev);
    setErrorFormulario(null);
    setNuevoTitulo(ev.titulo);
    setNuevoTipo(ev.tipo || 'Examen');
    setNuevaFechaDesde(inicio);
    setNuevaFechaHasta(fin);
    setNuevaHoraDesde(ev.horaDesde || '08:00');
    setNuevaHoraHasta(ev.horaHasta || '10:00');
    setNuevoLugar(ev.lugar || 'Sede Institucional');
    const cursoInicial = ev.curso_nombre?.trim();
    setNuevoCurso(
      cursoInicial && !/^sala\s*(de\s*)?5$/i.test(cursoInicial) ? cursoInicial : 'Todos'
    );
    setNuevaMateria(ev.materia_nombre?.trim() || 'Todos');
    setNuevoTurno(ev.turno?.trim() || 'Todos');
    setNuevaDescripcion(ev.descripcion || '');
    setDiaSeleccionadoModal(null);
    setEventoSeleccionado(null);
    setMostrarModalCrear(true);
  };

  const esTipoLimitado = TIPOS_VENTANA_LIMITADA.includes(nuevoTipo);

  const handleGuardarEvento = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!puedeGestionar) return;
    setErrorFormulario(null);

    if (!nuevoTitulo.trim() || !nuevaFechaDesde || !nuevaFechaHasta || !nuevaHoraDesde || !nuevaHoraHasta) {
      setErrorFormulario('Completá el título, tipo, rango de fechas y rango de horas.');
      return;
    }

    const errRango = validarRangoFechas(nuevaFechaDesde, nuevaFechaHasta);
    if (errRango) {
      setErrorFormulario(errRango);
      return;
    }

    if (nuevaFechaDesde === nuevaFechaHasta && nuevaHoraDesde >= nuevaHoraHasta) {
      setErrorFormulario('La Hora Desde debe ser menor que la Hora Hasta para un evento del mismo día.');
      return;
    }

    const esEdicionSinCambioFechasSemilla =
      Boolean(eventoEditandoId && eventoEditandoOriginal) &&
      !eventoEditandoOriginal?.expiraEn &&
      nuevaFechaDesde === (eventoEditandoOriginal?.fechaDesde || eventoEditandoOriginal?.fecha) &&
      nuevaFechaHasta ===
        (eventoEditandoOriginal?.fechaHasta ||
          eventoEditandoOriginal?.fechaFin ||
          eventoEditandoOriginal?.fecha);

    if (esTipoLimitado && !esEdicionSinCambioFechasSemilla) {
      if (nuevaFechaDesde > maxFechaUnMes || nuevaFechaHasta > maxFechaUnMes) {
        setErrorFormulario(
          `Este tipo de evento solo puede cargarse hasta un mes antes (máximo hasta el ${formatearFechaLarga(maxFechaUnMes)}).`
        );
        return;
      }
      const [fy, fm, fd] = nuevaFechaHasta.split('-').map(Number);
      const [hh, mm] = nuevaHoraHasta.split(':').map(Number);
      const finMs = new Date(fy, fm - 1, fd, hh, mm, 0, 0).getTime() + 60 * 60 * 1000;
      if (nuevaFechaHasta < hoyIso || finMs <= Date.now()) {
        setErrorFormulario('La fecha y hora de finalización del evento ya superaron el margen de vigencia.');
        return;
      }
    }

    setGuardando(true);
    try {
      const token = localStorage.getItem('token');
      const endpoint = eventoEditandoId
        ? `/api/eventos-academicos/${eventoEditandoId}`
        : '/api/eventos-academicos';
      const method = eventoEditandoId ? 'PUT' : 'POST';

      const res = await fetch(endpoint, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          titulo: nuevoTitulo.trim(),
          descripcion: nuevaDescripcion.trim(),
          tipo: nuevoTipo,
          fechaDesde: nuevaFechaDesde,
          fechaHasta: nuevaFechaHasta,
          horaDesde: nuevaHoraDesde,
          horaHasta: nuevaHoraHasta,
          lugar: nuevoLugar.trim(),
          curso_nombre: nuevoCurso || 'Todos',
          materia_nombre: nuevaMateria || 'Todos',
          turno: nuevoTurno || 'Todos',
          responsable: usuario ? `${usuario.nombre} ${usuario.apellido}` : 'Dirección Institucional',
        }),
      });

      const data = await res.json();
      if (res.ok) {
        setMensajeExito(
          eventoEditandoId
            ? 'Evento actualizado correctamente en el calendario.'
            : 'Evento institucional publicado en el calendario.'
        );
        setTimeout(() => setMensajeExito(null), 4000);
        setMostrarModalCrear(false);
        setEventoEditandoId(null);
        setEventoEditandoOriginal(null);
        await cargarEventos();
      } else {
        setErrorFormulario(data.error || 'No se pudo guardar el evento.');
      }
    } catch (err) {
      console.error('Error al guardar evento:', err);
      setErrorFormulario('Error de conexión al intentar guardar el evento.');
    } finally {
      setGuardando(false);
    }
  };

  const handleEliminarEvento = async (id: string) => {
    if (!puedeGestionar) return;
    setEliminando(true);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`/api/eventos-academicos/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        setMensajeExito('Evento eliminado del calendario.');
        setTimeout(() => setMensajeExito(null), 4000);
        setEventoSeleccionado(null);
        setEventoAEliminar(null);
        setConfirmandoEliminacion(false);
        await cargarEventos();
      }
    } catch (err) {
      console.error('Error al eliminar evento:', err);
    } finally {
      setEliminando(false);
    }
  };

  const formatearFechaLarga = (fechaStr: string) => {
    try {
      const partes = fechaStr.split('-');
      if (partes.length === 3) {
        const anio = partes[0];
        const mes = parseInt(partes[1], 10) - 1;
        const dia = parseInt(partes[2], 10);
        return `${dia} de ${MESES[mes]} de ${anio}`;
      }
      return fechaStr;
    } catch {
      return fechaStr;
    }
  };

  const formatearRangoFecha = (ev: IEventoAcademico) => {
    const { inicio, fin } = obtenerRangoEvento(ev);
    if (inicio === fin) return formatearFechaLarga(inicio);
    return `Del ${formatearFechaLarga(inicio)} al ${formatearFechaLarga(fin)}`;
  };

  const prefijoMesActual = `${anoActual}-${String(mesActual + 1).padStart(2, '0')}`;
  const eventosEnMesActual = eventosFiltrados.filter((e) => {
    const { inicio, fin } = obtenerRangoEvento(e);
    return (
      inicio.startsWith(prefijoMesActual) ||
      fin.startsWith(prefijoMesActual) ||
      (inicio <= `${prefijoMesActual}-01` && fin >= `${prefijoMesActual}-01`)
    );
  }).length;

  const aniosDisponibles = useMemo(() => {
    const base = hoyReal.getFullYear();
    return Array.from(new Set([base - 1, base, base + 1, anoActual])).sort((a, b) => a - b);
  }, [anoActual]);

  return (
    <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm overflow-hidden font-sans">
      {/* Notificación de éxito */}
      {mensajeExito && (
        <div className="bg-emerald-600 text-white px-5 py-2.5 text-xs font-medium flex items-center justify-between transition-all">
          <div className="flex items-center gap-2">
            <CheckCircle className="w-4 h-4 text-emerald-200 shrink-0" />
            <span>{mensajeExito}</span>
          </div>
          <button
            type="button"
            onClick={() => setMensajeExito(null)}
            className="text-emerald-100 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Cabecera Principal del Calendario */}
      <div className="p-4 md:p-5 bg-gradient-to-r from-[#17253d] via-[#1e3256] to-[#17253d] text-white">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/10 text-slate-200 text-[10px] font-semibold border border-white/10">
              <CalendarIcon className="w-3 h-3 text-amber-400" />
              <span>Agenda Académica Oficial · {anoActual}</span>
            </div>
            <h2 className="text-lg md:text-xl font-extrabold tracking-tight text-white">
              Calendario Institucional
            </h2>
            <p className="text-slate-300 text-xs leading-snug">
              Exámenes, coloquios, recuperatorios, actos, días especiales, pre-matrícula y matrícula.
            </p>
          </div>

          {/* Botones de acción rápida y switch de vista */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="bg-white/10 p-0.5 rounded-lg flex items-center border border-white/10">
              <button
                type="button"
                onClick={() => setVista('grilla')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${
                  vista === 'grilla'
                    ? 'bg-white text-[#17253d] shadow-xs'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Grilla
              </button>
              <button
                type="button"
                onClick={() => setVista('agenda')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${
                  vista === 'agenda'
                    ? 'bg-white text-[#17253d] shadow-xs'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Agenda
              </button>
            </div>

            {puedeGestionar ? (
              <button
                type="button"
                onClick={() => abrirModalNuevoEvento()}
                title="Crear nuevo evento académico"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] font-bold transition-all shadow-sm cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Crear Evento</span>
              </button>
            ) : (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10 text-slate-200 text-[10px] font-semibold border border-white/15">
                <Eye className="w-3 h-3 text-slate-300" />
                <span>Solo lectura</span>
              </span>
            )}
          </div>
        </div>

        {/* Fila de Controles de Navegación del Mes */}
        <div className="mt-4 pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={irMesAnterior}
              className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
              aria-label="Mes anterior"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-1.5">
              <ComboBox
                value={mesActual}
                onChange={(e) => setMesActual(parseInt(e.target.value, 10))}
                placeholder="Mes..."
                className="w-32 bg-white/10 text-white placeholder:text-white/70 font-bold text-xs md:text-sm rounded-lg px-2 py-1 border border-white/10 focus:outline-none focus:ring-2 focus:ring-amber-400 cursor-pointer"
              >
                {MESES.map((m, idx) => (
                  <option key={m} value={idx} className="text-slate-900 bg-white">
                    {m}
                  </option>
                ))}
              </ComboBox>

              <ComboBox
                value={anoActual}
                onChange={(e) => setAnoActual(parseInt(e.target.value, 10))}
                placeholder="Año..."
                className="w-20 bg-white/10 text-white placeholder:text-white/70 font-bold text-xs md:text-sm rounded-lg px-2 py-1 border border-white/10 focus:outline-none focus:ring-2 focus:ring-amber-400 cursor-pointer"
              >
                {aniosDisponibles.map((y) => (
                  <option key={y} value={y} className="text-slate-900 bg-white">
                    {y}
                  </option>
                ))}
              </ComboBox>
            </div>

            <button
              type="button"
              onClick={irMesSiguiente}
              className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
              aria-label="Mes siguiente"
            >
              <ChevronRight className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={irAHoy}
              className="ml-1 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-semibold text-slate-200 hover:text-white transition-colors border border-white/10 cursor-pointer"
            >
              Mes Actual
            </button>
          </div>

          <div className="flex items-center gap-2 text-[11px] text-slate-300">
            <span className="inline-block w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
            <span>
              <strong>{eventosEnMesActual}</strong> en {MESES[mesActual]}
            </span>
          </div>
        </div>
      </div>

      {/* Barra de Filtros y Búsqueda */}
      <div className="p-3 md:px-5 border-b border-slate-100 bg-slate-50/70 space-y-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1 mr-1">
            <Filter className="w-3 h-3" />
            <span>Filtrar:</span>
          </span>

          <button
            type="button"
            onClick={() => setFiltroTipo('Todos')}
            className={`px-2 py-1 rounded-full text-[11px] font-semibold transition-all cursor-pointer ${
              filtroTipo === 'Todos'
                ? 'bg-[#17253d] text-white shadow-xs'
                : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
            }`}
          >
            Todos ({eventosVigentes.length})
          </button>

          {TIPOS_DIRECTOR.map(({ value }) => {
            const conf = CONFIG_TIPOS[value];
            const Icono = conf.icon;
            return (
              <button
                key={value}
                type="button"
                onClick={() => setFiltroTipo(value)}
                className={`px-2 py-1 rounded-full text-[11px] font-semibold transition-all flex items-center gap-1 cursor-pointer ${
                  filtroTipo === value ? conf.pillActive : conf.pillIdle
                }`}
              >
                <Icono className="w-3 h-3" />
                <span>{conf.shortLabel}</span>
              </button>
            );
          })}

          {tiposLegacyPresentes.map((tipoLegacy) => {
            const conf = CONFIG_TIPOS[tipoLegacy];
            const Icono = conf.icon;
            return (
              <button
                key={tipoLegacy}
                type="button"
                onClick={() => setFiltroTipo(tipoLegacy)}
                className={`px-2 py-1 rounded-full text-[11px] font-semibold transition-all flex items-center gap-1 cursor-pointer ${
                  filtroTipo === tipoLegacy ? conf.pillActive : conf.pillIdle
                }`}
              >
                <Icono className="w-3 h-3" />
                <span>{conf.shortLabel}</span>
              </button>
            );
          })}
        </div>

        {/* Filtro por Turno, Fechas y Buscador */}
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <ComboBox
              value={filtroTurno}
              onChange={(e) => setFiltroTurno(e.target.value)}
              placeholder="Buscar turno..."
              className="w-40 text-[11px] font-medium bg-white text-slate-700 border border-slate-200 rounded-lg px-2 py-1 focus:outline-none focus:ring-1 focus:ring-[#17253d] cursor-pointer"
            >
              <option value="Todos">Todos los turnos</option>
              <option value="Mañana">Turno Mañana</option>
              <option value="Tarde">Turno Tarde</option>
              <option value="Noche">Turno Noche</option>
            </ComboBox>

            <div className="flex items-center gap-1">
              <label htmlFor="cal-fecha-desde" className="text-[10px] font-bold text-slate-500">
                Desde:
              </label>
              <input
                id="cal-fecha-desde"
                type="date"
                value={fechaDesde}
                max={fechaHasta || undefined}
                onChange={(e) => {
                  const val = e.target.value;
                  setFechaDesde(val);
                  setErrorFechas(validarRangoFechas(val, fechaHasta));
                }}
                className="text-[11px] bg-white text-slate-700 border border-slate-200 rounded-lg px-1.5 py-1 focus:outline-none focus:ring-1 focus:ring-[#17253d]"
              />
            </div>

            <div className="flex items-center gap-1">
              <label htmlFor="cal-fecha-hasta" className="text-[10px] font-bold text-slate-500">
                Hasta:
              </label>
              <input
                id="cal-fecha-hasta"
                type="date"
                value={fechaHasta}
                min={fechaDesde || undefined}
                onChange={(e) => {
                  const val = e.target.value;
                  setFechaHasta(val);
                  setErrorFechas(validarRangoFechas(fechaDesde, val));
                }}
                className="text-[11px] bg-white text-slate-700 border border-slate-200 rounded-lg px-1.5 py-1 focus:outline-none focus:ring-1 focus:ring-[#17253d]"
              />
            </div>

            <div className="relative flex-1 min-w-[140px]">
              <Search className="w-3 h-3 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder="Buscar materia o evento..."
                className="w-full text-[11px] pl-7 pr-6 py-1 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-[#17253d]"
              />
              {busqueda && (
                <button
                  type="button"
                  onClick={() => setBusqueda('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>

          {errorFechas && (
            <div className="p-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-[11px] font-semibold flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{errorFechas}</span>
            </div>
          )}
        </div>
      </div>

      {/* Contenido Principal */}
      <div className="p-3 md:p-4">
        {cargando ? (
          <div className="p-8 text-center text-slate-400 text-xs flex flex-col items-center justify-center gap-2">
            <div className="w-6 h-6 border-2 border-[#17253d] border-t-transparent rounded-full animate-spin"></div>
            <span>Cargando eventos académicos...</span>
          </div>
        ) : error ? (
          <div className="p-4 text-center text-rose-600 bg-rose-50 rounded-xl border border-rose-200 text-xs">
            {error}
          </div>
        ) : vista === 'grilla' ? (
          <div className="space-y-2">
            <div className="grid grid-cols-7 gap-1 text-center">
              {DIAS_SEMANA.map((dia, idx) => (
                <div
                  key={dia}
                  className={`py-1 text-[10px] font-bold uppercase tracking-wider rounded-md ${
                    idx >= 5 ? 'text-slate-400 bg-slate-50' : 'text-slate-700 bg-slate-100/70'
                  }`}
                >
                  {dia}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1">
              {matrizCalendario.map((celda, idx) => {
                const esHoy = celda.fechaStr === hoyIso;
                const esFinDeSemana = idx % 7 === 5 || idx % 7 === 6;
                const interactivo = celda.eventos.length > 0 || (puedeGestionar && celda.esMesActual);

                return (
                  <div
                    key={`${celda.fechaStr}-${idx}`}
                    onClick={() => {
                      if (celda.eventos.length > 0) {
                        setDiaSeleccionadoModal(celda.fechaStr);
                      } else if (puedeGestionar && celda.esMesActual) {
                        abrirModalNuevoEvento(celda.fechaStr);
                      }
                    }}
                    className={`min-h-[52px] md:min-h-[60px] p-1 rounded-lg border transition-all flex flex-col justify-between ${
                      interactivo ? 'cursor-pointer' : 'cursor-default'
                    } ${
                      celda.esMesActual
                        ? esFinDeSemana
                          ? 'bg-slate-50/50 border-slate-200 hover:border-slate-300'
                          : 'bg-white border-slate-200/80 hover:border-indigo-300 hover:shadow-xs'
                        : 'bg-slate-100/40 border-slate-100 text-slate-300 opacity-60'
                    } ${esHoy ? 'ring-2 ring-indigo-500/80 bg-indigo-50/20' : ''}`}
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className={`text-[10px] font-bold w-4.5 h-4.5 flex items-center justify-center rounded-full ${
                          esHoy
                            ? 'bg-indigo-600 text-white font-extrabold shadow-2xs'
                            : celda.esMesActual
                            ? 'text-slate-800'
                            : 'text-slate-400'
                        }`}
                      >
                        {celda.dia}
                      </span>

                      {celda.eventos.length > 0 && (
                        <span className="text-[9px] font-bold px-1 rounded-full bg-slate-100 text-slate-600">
                          {celda.eventos.length}
                        </span>
                      )}
                    </div>

                    <div className="mt-0.5 space-y-0.5 flex-1 overflow-hidden">
                      {celda.eventos.slice(0, 1).map((ev) => {
                        const conf = CONFIG_TIPOS[ev.tipo] || CONFIG_TIPOS.Otro;
                        return (
                          <div
                            key={ev._id}
                            onClick={(e) => {
                              e.stopPropagation();
                              setConfirmandoEliminacion(false);
                              setCopiadoOk(false);
                              setEventoSeleccionado(ev);
                            }}
                            className={`text-[9px] leading-tight px-1 py-0.5 rounded border font-medium truncate flex items-center gap-1 transition-all cursor-pointer ${conf.bg} ${conf.text} ${conf.border}`}
                            title={`${ev.titulo} (${obtenerHorarioDisplay(ev)})`}
                          >
                            <span className={`w-1 h-1 rounded-full shrink-0 ${conf.dot}`}></span>
                            <span className="truncate">{ev.titulo}</span>
                          </div>
                        );
                      })}

                      {celda.eventos.length > 1 && (
                        <div
                          onClick={(e) => {
                            e.stopPropagation();
                            setDiaSeleccionadoModal(celda.fechaStr);
                          }}
                          className="text-[9px] font-bold text-slate-500 hover:text-indigo-600 hover:underline text-center leading-none cursor-pointer"
                        >
                          +{celda.eventos.length - 1} más
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {eventosFiltrados.length === 0 ? (
              <div className="p-10 text-center text-slate-400 text-xs bg-slate-50 rounded-xl">
                No se encontraron actividades que coincidan con los filtros seleccionados.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {eventosFiltrados.map((ev) => {
                  const conf = CONFIG_TIPOS[ev.tipo] || CONFIG_TIPOS.Otro;
                  const Icono = conf.icon;
                  const { inicio, fin } = obtenerRangoEvento(ev);
                  const partesFecha = inicio.split('-');
                  const mesNum = parseInt(partesFecha[1], 10) - 1;
                  const diaNum = partesFecha[2];

                  return (
                    <div
                      key={ev._id}
                      onClick={() => {
                        setConfirmandoEliminacion(false);
                        setCopiadoOk(false);
                        setEventoSeleccionado(ev);
                      }}
                      className="py-3 hover:bg-slate-50/80 rounded-xl px-3 transition-all flex flex-col md:flex-row items-start md:items-center justify-between gap-3 cursor-pointer group"
                    >
                      <div className="flex items-start gap-3">
                        <div className="w-12 h-12 rounded-xl bg-slate-100 border border-slate-200/80 flex flex-col items-center justify-center text-center shrink-0 group-hover:border-indigo-300 group-hover:bg-indigo-50/50 transition-colors">
                          <span className="text-[10px] font-bold uppercase text-slate-500">
                            {MESES[mesNum]?.slice(0, 3)}
                          </span>
                          <span className="text-base font-extrabold text-[#17253d] leading-none">
                            {diaNum}
                          </span>
                        </div>

                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full border ${conf.bg} ${conf.text} ${conf.border}`}
                            >
                              <Icono className="w-3 h-3" />
                              <span>{conf.label}</span>
                            </span>

                            {ev.curso_nombre && ev.curso_nombre !== 'Todos' && (
                              <span className="text-[10px] font-medium text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-md">
                                {ev.curso_nombre}
                              </span>
                            )}

                            {ev.materia_nombre && ev.materia_nombre !== 'Todos' && (
                              <span className="text-[10px] font-medium text-slate-600 bg-slate-100 px-2 py-0.5 rounded-md">
                                {ev.materia_nombre}
                              </span>
                            )}

                            {ev.turno && ev.turno !== 'Todos' && (
                              <span className="text-[10px] font-medium text-amber-800 bg-amber-50 px-2 py-0.5 rounded-md">
                                Turno {ev.turno}
                              </span>
                            )}
                          </div>

                          <h4 className="text-sm font-bold text-slate-900 group-hover:text-indigo-700 transition-colors">
                            {ev.titulo}
                          </h4>

                          {inicio !== fin && (
                            <p className="text-[11px] font-semibold text-indigo-700">
                              {formatearRangoFecha(ev)}
                            </p>
                          )}

                          {ev.descripcion && (
                            <p className="text-xs text-slate-600 line-clamp-2 max-w-xl leading-relaxed">
                              {ev.descripcion}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-row md:flex-col items-end gap-1.5 text-[11px] text-slate-500 shrink-0 w-full md:w-auto justify-between md:justify-center pt-2 md:pt-0 border-t md:border-t-0 border-slate-100">
                        <div className="space-y-0.5 text-left md:text-right">
                          <div className="flex items-center gap-1 md:justify-end">
                            <Clock className="w-3.5 h-3.5 text-slate-400" />
                            <span className="font-semibold text-slate-700">{obtenerHorarioDisplay(ev)}</span>
                          </div>
                          <div className="flex items-center gap-1 md:justify-end">
                            <MapPin className="w-3.5 h-3.5 text-slate-400" />
                            <span>{ev.lugar || 'Instituto José Peña'}</span>
                          </div>
                        </div>

                        {puedeGestionar && (
                          <div className="flex items-center gap-1.5 pt-0.5">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                abrirModalEditarEvento(ev);
                              }}
                              title="Modificar evento"
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100 text-[11px] font-bold border border-indigo-200 cursor-pointer"
                            >
                              <Pencil className="w-3 h-3" />
                              <span>Modificar</span>
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setEventoAEliminar(ev);
                              }}
                              title="Eliminar evento"
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100 text-[11px] font-bold border border-rose-200 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Eliminar</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Próximos Hitos Destacados */}
        <div className="mt-4 pt-4 border-t border-slate-100">
          <div className="flex items-center justify-between mb-2.5">
            <div className="flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-amber-500" />
              <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                Próximos Hitos Destacados
              </h3>
            </div>
            <span className="text-[11px] text-slate-400">Cronograma vigente</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {proximosEventos.slice(0, 3).map((item) => {
              const conf = CONFIG_TIPOS[item.tipo] || CONFIG_TIPOS.Otro;
              const Icono = conf.icon;
              return (
                <div
                  key={item._id}
                  onClick={() => {
                    setConfirmandoEliminacion(false);
                    setCopiadoOk(false);
                    setEventoSeleccionado(item);
                  }}
                  className="p-2.5 rounded-lg border border-slate-200/90 hover:border-indigo-300 hover:shadow-xs transition-all bg-white flex flex-col justify-between cursor-pointer space-y-1.5"
                >
                  <div>
                    <div className="flex items-center justify-between gap-1 mb-1">
                      <span
                        className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full border flex items-center gap-1 truncate ${conf.bg} ${conf.text} ${conf.border}`}
                      >
                        <Icono className="w-2.5 h-2.5 shrink-0" />
                        <span className="truncate">{conf.label}</span>
                      </span>
                    </div>

                    <h5 className="font-bold text-xs text-slate-800 line-clamp-1">{item.titulo}</h5>
                    <p className="text-[10px] text-slate-500 mt-0.5 line-clamp-1">
                      {formatearRangoFecha(item)}
                    </p>
                  </div>

                  <div className="flex items-center justify-between text-[10px] text-slate-500 pt-1.5 border-t border-slate-100 gap-1">
                    <span className="font-medium text-slate-700 truncate">
                      {obtenerHorarioDisplay(item)}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      {puedeGestionar && (
                        <>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              abrirModalEditarEvento(item);
                            }}
                            title="Modificar evento"
                            aria-label={`Modificar ${item.titulo}`}
                            className="p-1 rounded bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200 cursor-pointer"
                          >
                            <Pencil className="w-2.5 h-2.5" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setEventoAEliminar(item);
                            }}
                            title="Eliminar evento"
                            aria-label={`Eliminar ${item.titulo}`}
                            className="p-1 rounded bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200 cursor-pointer"
                          >
                            <Trash2 className="w-2.5 h-2.5" />
                          </button>
                        </>
                      )}
                      <span className="text-indigo-600 font-semibold hover:underline">Ver →</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* ================= MODAL: DETALLE DE EVENTO ================= */}
      {eventoSeleccionado && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-2xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl overflow-hidden border border-slate-200">
            {(() => {
              const conf = CONFIG_TIPOS[eventoSeleccionado.tipo] || CONFIG_TIPOS.Otro;
              const Icono = conf.icon;
              return (
                <div className={`p-5 border-b ${conf.bg} ${conf.border}`}>
                  <div className="flex items-center justify-between">
                    <span
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${conf.bg} ${conf.text} ${conf.border}`}
                    >
                      <Icono className="w-3.5 h-3.5" />
                      <span>{conf.label}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setEventoSeleccionado(null);
                        setConfirmandoEliminacion(false);
                      }}
                      className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-black/5 cursor-pointer"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>
                  <h3 className="text-lg font-bold text-slate-900 mt-3">{eventoSeleccionado.titulo}</h3>
                </div>
              );
            })()}

            <div className="p-5 space-y-4 text-sm text-slate-700">
              <div className="grid grid-cols-2 gap-4 bg-slate-50 p-4 rounded-xl border border-slate-100">
                <div>
                  <span className="text-[11px] uppercase font-bold text-slate-400 block">
                    Rango de Fechas
                  </span>
                  <p className="font-semibold text-slate-800 mt-0.5 text-xs">
                    {formatearRangoFecha(eventoSeleccionado)}
                  </p>
                </div>
                <div>
                  <span className="text-[11px] uppercase font-bold text-slate-400 block">
                    Horario (Desde - Hasta)
                  </span>
                  <p className="font-semibold text-slate-800 mt-0.5 text-xs">
                    {obtenerHorarioDisplay(eventoSeleccionado)}
                  </p>
                </div>
                <div>
                  <span className="text-[11px] uppercase font-bold text-slate-400 block">Lugar / Aula</span>
                  <p className="font-semibold text-slate-800 mt-0.5 text-xs">
                    {eventoSeleccionado.lugar || 'Instituto José Peña'}
                  </p>
                </div>
                <div>
                  <span className="text-[11px] uppercase font-bold text-slate-400 block">
                    Curso / Turno
                  </span>
                  <p className="font-semibold text-slate-800 mt-0.5 text-xs">
                    Curso: {eventoSeleccionado.curso_nombre || 'Todos'} · Turno:{' '}
                    {eventoSeleccionado.turno || 'Todos'}
                  </p>
                </div>
              </div>

              {eventoSeleccionado.expiraEn && (
                <div className="px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px] flex items-center gap-2">
                  <Clock className="w-3.5 h-3.5 shrink-0 text-amber-600" />
                  <span>
                    Este evento se eliminará automáticamente 1 hora después de su finalización (
                    {new Date(eventoSeleccionado.expiraEn).toLocaleString('es-AR', {
                      dateStyle: 'short',
                      timeStyle: 'short',
                    })}
                    ).
                  </span>
                </div>
              )}

              <div>
                <span className="text-[11px] uppercase font-bold text-slate-400 block">
                  Materia
                </span>
                <p className="font-semibold text-indigo-700 text-xs">
                  {eventoSeleccionado.materia_nombre || 'Todos'}
                </p>
              </div>

              {eventoSeleccionado.descripcion && (
                <div>
                  <span className="text-[11px] uppercase font-bold text-slate-400 block mb-1">
                    Temario y Descripción Oficial
                  </span>
                  <p className="text-slate-600 bg-white p-3 rounded-lg border border-slate-200 leading-relaxed text-xs">
                    {eventoSeleccionado.descripcion}
                  </p>
                </div>
              )}

              {eventoSeleccionado.responsable && (
                <div className="text-xs text-slate-500 pt-2 border-t border-slate-100 flex items-center justify-between">
                  <span>
                    Coordinado por: <strong>{eventoSeleccionado.responsable}</strong>
                  </span>
                  <span className="text-[10px] text-slate-400">Instituto José Peña</span>
                </div>
              )}

              {puedeGestionar && confirmandoEliminacion && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-rose-900">
                    ¿Confirmar eliminación de este evento?
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmandoEliminacion(false)}
                      className="px-2.5 py-1 rounded-lg text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      disabled={eliminando}
                      onClick={() => handleEliminarEvento(eventoSeleccionado._id)}
                      className="px-2.5 py-1 rounded-lg text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 cursor-pointer disabled:opacity-50"
                    >
                      {eliminando ? 'Eliminando...' : 'Sí, eliminar'}
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="p-4 bg-slate-50 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard.writeText(
                    `Evento Académico: ${eventoSeleccionado.titulo}\nFecha: ${formatearRangoFecha(
                      eventoSeleccionado
                    )}\nHorario: ${obtenerHorarioDisplay(eventoSeleccionado)}\nLugar: ${
                      eventoSeleccionado.lugar
                    }\nInstituto José Peña`
                  );
                  setCopiadoOk(true);
                  setTimeout(() => setCopiadoOk(false), 2500);
                }}
                className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 hover:underline cursor-pointer"
              >
                {copiadoOk ? '¡Recordatorio copiado!' : 'Copiar Recordatorio'}
              </button>

              <div className="flex items-center gap-2">
                {puedeGestionar && (
                  <>
                    <button
                      type="button"
                      onClick={() => abrirModalEditarEvento(eventoSeleccionado)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100 text-xs font-bold border border-indigo-200 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Modificar</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmandoEliminacion(true)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100 text-xs font-bold border border-rose-200 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Eliminar</span>
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setEventoSeleccionado(null);
                    setConfirmandoEliminacion(false);
                  }}
                  className="px-4 py-1.5 bg-[#17253d] hover:bg-[#203254] text-white rounded-xl text-xs font-bold transition-colors cursor-pointer"
                >
                  Cerrar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================= MODAL: LISTADO DE EVENTOS DEL DÍA SELECCIONADO ================= */}
      {diaSeleccionadoModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-2xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl overflow-hidden border border-slate-200">
            <div className="p-5 bg-[#17253d] text-white flex items-center justify-between">
              <div>
                <span className="text-xs text-slate-300 uppercase tracking-wider font-semibold">
                  Actividades del Día
                </span>
                <h3 className="text-lg font-bold mt-0.5">{formatearFechaLarga(diaSeleccionadoModal)}</h3>
              </div>
              <button
                type="button"
                onClick={() => setDiaSeleccionadoModal(null)}
                className="p-1 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 max-h-[60vh] overflow-y-auto space-y-3">
              {(() => {
                const eventosDelDia = eventosFiltrados.filter((e) => {
                  const { inicio, fin } = obtenerRangoEvento(e);
                  return diaSeleccionadoModal >= inicio && diaSeleccionadoModal <= fin;
                });
                if (eventosDelDia.length === 0) {
                  return (
                    <div className="p-6 text-center text-slate-500 text-sm">
                      No hay actividades programadas para esta fecha.
                    </div>
                  );
                }
                return eventosDelDia.map((ev) => {
                  const conf = CONFIG_TIPOS[ev.tipo] || CONFIG_TIPOS.Otro;
                  const Icono = conf.icon;
                  return (
                    <div
                      key={ev._id}
                      onClick={() => {
                        setDiaSeleccionadoModal(null);
                        setConfirmandoEliminacion(false);
                        setCopiadoOk(false);
                        setEventoSeleccionado(ev);
                      }}
                      className={`p-4 rounded-xl border transition-all hover:shadow-xs cursor-pointer ${conf.bg} ${conf.border}`}
                    >
                      <div className="flex items-center justify-between mb-1.5">
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full border flex items-center gap-1 ${conf.bg} ${conf.text} ${conf.border}`}
                        >
                          <Icono className="w-3 h-3" />
                          <span>{conf.label}</span>
                        </span>
                        <span className="text-xs font-semibold text-slate-600">
                          {obtenerHorarioDisplay(ev)}
                        </span>
                      </div>
                      <h4 className="font-bold text-sm text-slate-900">{ev.titulo}</h4>
                      {ev.descripcion && (
                        <p className="text-xs text-slate-600 mt-1 line-clamp-2">{ev.descripcion}</p>
                      )}
                      <div className="mt-2 pt-2 border-t border-black/5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                        <span>Lugar: {ev.lugar}</span>
                        <div className="flex items-center gap-2">
                          {puedeGestionar && (
                            <>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  abrirModalEditarEvento(ev);
                                }}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white/90 text-indigo-700 hover:bg-indigo-50 border border-indigo-200 font-bold cursor-pointer"
                              >
                                <Pencil className="w-3 h-3" />
                                <span>Modificar</span>
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setEventoAEliminar(ev);
                                }}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white/90 text-rose-700 hover:bg-rose-50 border border-rose-200 font-bold cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>Eliminar</span>
                              </button>
                            </>
                          )}
                          <span className="font-semibold text-indigo-700">Ver ficha →</span>
                        </div>
                      </div>
                    </div>
                  );
                });
              })()}
            </div>

            <div className="p-4 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-2">
              {puedeGestionar ? (
                <button
                  type="button"
                  onClick={() => {
                    const fecha = diaSeleccionadoModal;
                    setDiaSeleccionadoModal(null);
                    abrirModalNuevoEvento(fecha);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Crear evento en este día</span>
                </button>
              ) : (
                <span />
              )}

              <button
                type="button"
                onClick={() => setDiaSeleccionadoModal(null)}
                className="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-800 rounded-xl text-xs font-bold transition-colors cursor-pointer"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= MODAL: AGENDAR / EDITAR EVENTO (EXCLUSIVO DIRECTOR) ================= */}
      {puedeGestionar && mostrarModalCrear && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-2xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl overflow-hidden border border-slate-200">
            <div className="p-5 bg-[#17253d] text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Plus className="w-5 h-5 text-amber-400" />
                <h3 className="text-lg font-bold">
                  {eventoEditandoId ? 'Modificar Evento Académico' : 'Crear Evento Académico'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setMostrarModalCrear(false);
                  setErrorFormulario(null);
                  setEventoEditandoOriginal(null);
                }}
                className="p-1 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleGuardarEvento} className="p-5 space-y-4 max-h-[78vh] overflow-y-auto">
              {errorFormulario && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{errorFormulario}</span>
                </div>
              )}

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Título del Evento / Hito *
                </label>
                <input
                  type="text"
                  required
                  value={nuevoTitulo}
                  onChange={(e) => setNuevoTitulo(e.target.value)}
                  placeholder="Ej: Mesa de Examen de Matemática, Acto de Colación..."
                  className="w-full text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#17253d]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Tipo de Evento (Solo Director) *
                  </label>
                  <ComboBox
                    value={nuevoTipo}
                    onChange={(e) => {
                      const nextTipo = e.target.value as TipoEventoAcademico;
                      setNuevoTipo(nextTipo);
                      setErrorFormulario(null);
                    }}
                    placeholder="Buscar tipo de evento..."
                    className="w-full text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#17253d]"
                  >
                    {TIPOS_DIRECTOR.map((op) => (
                      <option key={op.value} value={op.value}>
                        {op.label}
                      </option>
                    ))}
                    {eventoEditandoId &&
                      eventoEditandoOriginal &&
                      !TIPOS_DIRECTOR.some((op) => op.value === eventoEditandoOriginal.tipo) && (
                        <option value={eventoEditandoOriginal.tipo}>
                          {CONFIG_TIPOS[eventoEditandoOriginal.tipo]?.label || eventoEditandoOriginal.tipo}
                        </option>
                      )}
                  </ComboBox>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Lugar / Aula</label>
                  <input
                    type="text"
                    value={nuevoLugar}
                    onChange={(e) => setNuevoLugar(e.target.value)}
                    placeholder="Ej: Aula Magna, Patio Central..."
                    className="w-full text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#17253d]"
                  />
                </div>
              </div>

              {esTipoLimitado && (
                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-[11px] flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                  <span>
                    Solo se puede cargar hasta 1 mes antes (máximo hasta el{' '}
                    <strong>{formatearFechaLarga(maxFechaUnMes)}</strong>) y se eliminará automáticamente{' '}
                    <strong>1 hora después</strong> de finalizada la fecha y hora del evento.
                  </span>
                </div>
              )}

              {/* Rango de Fechas y Horas (Desde - Hasta) */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Fecha Desde *</label>
                  <input
                    type="date"
                    required
                    value={nuevaFechaDesde}
                    min={esTipoLimitado && !eventoEditandoId ? hoyIso : undefined}
                    max={esTipoLimitado ? maxFechaUnMes : undefined}
                    onChange={(e) => {
                      const val = e.target.value;
                      setNuevaFechaDesde(val);
                      if (!nuevaFechaHasta || val > nuevaFechaHasta) {
                        setNuevaFechaHasta(val);
                      }
                    }}
                    className="w-full text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#17253d]"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Fecha Hasta *</label>
                  <input
                    type="date"
                    required
                    value={nuevaFechaHasta}
                    min={nuevaFechaDesde || (esTipoLimitado && !eventoEditandoId ? hoyIso : undefined)}
                    max={esTipoLimitado ? maxFechaUnMes : undefined}
                    onChange={(e) => setNuevaFechaHasta(e.target.value)}
                    className="w-full text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#17253d]"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Hora Desde *</label>
                  <input
                    type="time"
                    required
                    value={nuevaHoraDesde}
                    onChange={(e) => setNuevaHoraDesde(e.target.value)}
                    className="w-full text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#17253d]"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Hora Hasta *</label>
                  <input
                    type="time"
                    required
                    value={nuevaHoraHasta}
                    onChange={(e) => setNuevaHoraHasta(e.target.value)}
                    className="w-full text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#17253d]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Curso</label>
                  <ComboBox
                    value={nuevoCurso}
                    onChange={(e) => setNuevoCurso(e.target.value)}
                    placeholder="Buscar curso..."
                    className="w-full text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#17253d] cursor-pointer"
                  >
                    <option value="Todos">Todos</option>
                    {Array.from(
                      new Set(
                        [...cursosCatalogo, ...(nuevoCurso && nuevoCurso !== 'Todos' ? [nuevoCurso] : [])]
                          .filter((c) => !/^sala\s*(de\s*)?5$/i.test(c.trim()))
                      )
                    ).map((curso) => (
                      <option key={curso} value={curso}>
                        {curso}
                      </option>
                    ))}
                  </ComboBox>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Materia</label>
                  <ComboBox
                    value={nuevaMateria}
                    onChange={(e) => setNuevaMateria(e.target.value)}
                    placeholder="Buscar materia..."
                    className="w-full text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#17253d] cursor-pointer"
                  >
                    <option value="Todos">Todos</option>
                    {Array.from(
                      new Set(
                        [...materiasCatalogo, ...(nuevaMateria && nuevaMateria !== 'Todos' ? [nuevaMateria] : [])]
                      )
                    ).map((materia) => (
                      <option key={materia} value={materia}>
                        {materia}
                      </option>
                    ))}
                  </ComboBox>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Turno</label>
                  <ComboBox
                    value={nuevoTurno}
                    onChange={(e) => setNuevoTurno(e.target.value)}
                    placeholder="Buscar turno..."
                    className="w-full text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#17253d] cursor-pointer"
                  >
                    {TURNOS_EVENTO.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </ComboBox>
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Descripción / Pautas Institucionales
                </label>
                <textarea
                  rows={3}
                  value={nuevaDescripcion}
                  onChange={(e) => setNuevaDescripcion(e.target.value)}
                  placeholder="Temario, requisitos de inscripción o indicaciones generales..."
                  className="w-full text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#17253d]"
                />
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setMostrarModalCrear(false);
                    setErrorFormulario(null);
                    setEventoEditandoOriginal(null);
                  }}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={guardando}
                  className="px-5 py-2.5 rounded-xl text-xs font-bold bg-[#17253d] hover:bg-[#203254] text-white shadow-xs cursor-pointer disabled:opacity-50"
                >
                  {guardando
                    ? 'Guardando...'
                    : eventoEditandoId
                    ? 'Guardar Cambios'
                    : 'Publicar en Calendario'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= MODAL: CONFIRMAR ELIMINACIÓN DE EVENTO (EXCLUSIVO DIRECTOR) ================= */}
      {puedeGestionar && eventoAEliminar && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-2xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl overflow-hidden border border-slate-200">
            <div className="p-4 bg-rose-700 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Trash2 className="w-4 h-4 text-rose-200" />
                <h3 className="text-sm font-bold">Eliminar Evento Académico</h3>
              </div>
              <button
                type="button"
                onClick={() => setEventoAEliminar(null)}
                className="p-1 rounded-lg text-rose-100 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs text-slate-700">
              <p>
                ¿Confirmás eliminar el evento{' '}
                <strong className="text-slate-900">{eventoAEliminar.titulo}</strong> del calendario?
              </p>
              <p className="text-[11px] text-slate-500">
                {formatearRangoFecha(eventoAEliminar)} · {obtenerHorarioDisplay(eventoAEliminar)}
              </p>
            </div>
            <div className="p-4 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setEventoAEliminar(null)}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={eliminando}
                onClick={() => handleEliminarEvento(eventoAEliminar._id)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 cursor-pointer disabled:opacity-50"
              >
                {eliminando ? 'Eliminando...' : 'Sí, eliminar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
