/**
 * @archivo src/components/views/CalificacionesSancionesView.tsx
 * @descripción Módulo Directivo "Calificaciones y Sanciones" del Instituto José Peña (apto auditoría e inspección DGIPE).
 * @reglaDeNegocio Organizado en 4 niveles jerárquicos sin scroll horizontal:
 *   1) Micro-KPIs Reactivos (Promedio General, Riesgo Pedagógico, Sanciones Pendientes de Firma, Estado del Período)
 *   2) Pestañas de Dominio (Calificaciones y Trayectorias [Detallada/Sábana] | Convivencia y Sanciones) + Barra de Acción
 *   3) Filtros Inteligentes multicriterio
 *   4) Tabla compacta sin desbordamiento lateral + Modales de Carga/Rectificación, Auditoría/Historial y Control de Trimestres
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  History,
  Lock,
  Pencil,
  Plus,
  RotateCcw,
  Scale,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Unlock,
  UserCheck,
  X,
} from 'lucide-react';
import { ComboBox } from '../ComboBox.js';
import {
  CondicionNota,
  EstadoNotificacionSancion,
  EstadoTrimestre,
  GravedadSancion,
  IMateria,
  IPeriodoTrimestre,
  IRegistroAcademico,
  IUser,
  SemaforoNota,
} from '../../types.js';
import { Modal } from '../Modal.js';
import { fechaEnRango, validarRangoFechas } from '../../utils/dateRangeFilter.js';
import { evaluarEstadoPromedio } from '../../utils/estadoPromedio.js';
import {
  exportarActaVolanteSabanaPdf,
  exportarLibroDisciplinaPdf,
  FilaDisciplinaPdf,
  FilaSabanaPdf,
} from '../../utils/pdfAuditoriaDgipe.js';
import {
  evaluarEstadoSancionesRN02,
  formatearNumeroDecimalAr,
  redondearDosDecimales,
} from '../../utils/inasistenciasRn02.js';
import {
  ESTADOS_GABINETE_OPCIONES,
  NIVELES_GRAVEDAD_RN03,
  evaluarResumenConvivenciaRN03,
  obtenerPesoSancionRN03,
  resolverGravedadSancionRN03,
} from '../../utils/sancionesRn03.js';
import { DIRECTOR_NOTIF_EVENT } from '../DirectorNotificacionesBell.js';
import { EstadoIntervencionGabinete } from '../../types.js';

interface CalificacionesSancionesViewProps {
  usuario: IUser | null;
}

type TabDominio = 'calificaciones' | 'sanciones';
type ModoVistaCalificaciones = 'detallada' | 'sabana';

const TIPOS_EVALUACION = [
  'Examen Parcial',
  'Trabajo Práctico',
  'Evaluación Integradora',
  'Cierre Trimestral',
  'Desempeño Áulico',
  'Coloquio / Recuperatorio',
];

const ESTADOS_NOTIFICACION_OPCIONES: EstadoNotificacionSancion[] = [
  'Registrada',
  'Validada por Dirección',
  'Notificada al Tutor',
  'Firmada / Acuse de Recibo',
];

const ARTICULOS_AEC_SUGERIDOS = [
  'Art. 14 inc. a — Uso indebido de dispositivos móviles',
  'Art. 16 inc. b — Falta de respeto a pares o personal docente',
  'Art. 19 inc. c — Alteración del orden en el aula',
  'Art. 22 inc. a — Daño o descuido de mobiliario escolar',
  'Art. 25 — Incumplimiento reiterado de pautas de convivencia',
];

function calcularSemaforoCliente(valorRaw: string | number | null | undefined): {
  semaforo: SemaforoNota;
  condicion: CondicionNota;
} {
  const res = evaluarEstadoPromedio(valorRaw);
  return { semaforo: res.semaforo, condicion: res.estadoLabel };
}

function formatearFechaAr(fechaRaw?: string | null): string {
  if (!fechaRaw) return '-';
  const d = new Date(fechaRaw);
  if (isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('es-AR');
}

function formatearFechaHoraAr(fechaRaw?: string | null): string {
  if (!fechaRaw) return '-';
  const d = new Date(fechaRaw);
  if (isNaN(d.getTime())) return '-';
  return `${d.toLocaleDateString('es-AR')} ${d.toLocaleTimeString('es-AR', {
    hour: '2-digit',
    minute: '2-digit',
  })}`;
}

function obtenerNombreUsuarioRef(ref: any): string {
  if (!ref) return 'Sistema / Registro histórico';
  if (typeof ref === 'object') {
    const ap = ref.apellido || '';
    const nom = ref.nombre || '';
    const rol = ref.rol ? ` (${ref.rol})` : '';
    return `${ap}${ap && nom ? ', ' : ''}${nom}${rol}`.trim() || 'Usuario del sistema';
  }
  return String(ref);
}

export const CalificacionesSancionesView: React.FC<CalificacionesSancionesViewProps> = ({
  usuario,
}) => {
  const [registros, setRegistros] = useState<IRegistroAcademico[]>([]);
  const [alumnos, setAlumnos] = useState<IUser[]>([]);
  const [materias, setMaterias] = useState<IMateria[]>([]);
  const [periodos, setPeriodos] = useState<IPeriodoTrimestre[]>([
    { trimestre: 1, anioLectivo: 2026, estado: 'abierto' },
    { trimestre: 2, anioLectivo: 2026, estado: 'abierto' },
    { trimestre: 3, anioLectivo: 2026, estado: 'abierto' },
  ]);
  const [cargando, setCargando] = useState(true);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [mensajeEstado, setMensajeEstado] = useState<{
    tipo: 'exito' | 'error';
    texto: string;
  } | null>(null);

  // Navegación de dominio y subvista
  const [tabActiva, setTabActiva] = useState<TabDominio>('calificaciones');
  const [modoVistaNotas, setModoVistaNotas] = useState<ModoVistaCalificaciones>('detallada');

  // Filtros Inteligentes
  const [busqueda, setBusqueda] = useState('');
  const [trimestreFiltro, setTrimestreFiltro] = useState<'todos' | '1' | '2' | '3'>('todos');
  const [cursoSeccionFiltro, setCursoSeccionFiltro] = useState('todos');
  const [turnoFiltro, setTurnoFiltro] = useState<'todos' | 'Mañana' | 'Tarde'>('todos');
  const [dniFiltro, setDniFiltro] = useState('');
  const [fechaDesde, setFechaDesde] = useState('');
  const [fechaHasta, setFechaHasta] = useState('');
  const [errorFechas, setErrorFechas] = useState<string | null>(null);

  // Filtros rápidos desde Micro-KPIs
  const [soloRiesgoPedagogico, setSoloRiesgoPedagogico] = useState(false);
  const [soloPendientesFirma, setSoloPendientesFirma] = useState(false);

  // Menú desplegable Exportar PDF Oficial
  const [menuPdfAbierto, setMenuPdfAbierto] = useState(false);
  const menuPdfRef = useRef<HTMLDivElement | null>(null);

  // Modales
  const [modalFormAbierto, setModalFormAbierto] = useState(false);
  const [modoEdicion, setModoEdicion] = useState(false);
  const [registroEditando, setRegistroEditando] = useState<IRegistroAcademico | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [errorModal, setErrorModal] = useState('');

  // Campos del Modal Inteligente
  const [tipoModal, setTipoModal] = useState<'nota' | 'sancion'>('nota');
  const [alumnoIdModal, setAlumnoIdModal] = useState('');
  const [materiaIdModal, setMateriaIdModal] = useState('');
  const [trimestreModal, setTrimestreModal] = useState<number>(1);
  const [tipoEvaluacionModal, setTipoEvaluacionModal] = useState('Examen Parcial');
  const [valorModal, setValorModal] = useState('');
  const [fechaModal, setFechaModal] = useState(() => new Date().toISOString().split('T')[0]);
  const [observacionModal, setObservacionModal] = useState('');
  const [motivoRectificacionModal, setMotivoRectificacionModal] = useState('');
  // Campos Sanción (RN-03)
  const [gravedadModal, setGravedadModal] = useState<GravedadSancion>('Observación / Llamado de atención');
  const [articuloAECModal, setArticuloAECModal] = useState('');
  const [descargoAlumnoModal, setDescargoAlumnoModal] = useState('');
  const [estadoNotificacionModal, setEstadoNotificacionModal] =
    useState<EstadoNotificacionSancion>('Validada por Dirección');
  const [fechaNotificacionTutorModal, setFechaNotificacionTutorModal] = useState('');
  const [intervencionGabineteEstadoModal, setIntervencionGabineteEstadoModal] =
    useState<EstadoIntervencionGabinete>('No requerida');
  const [intervencionGabineteObsModal, setIntervencionGabineteObsModal] = useState('');

  // Modal Auditoría / Historial
  const [registroAuditoria, setRegistroAuditoria] = useState<IRegistroAcademico | null>(null);
  const [actualizandoEstadoLegal, setActualizandoEstadoLegal] = useState(false);

  // Modal Control de Períodos
  const [modalPeriodosAbierto, setModalPeriodosAbierto] = useState(false);
  const [procesandoPeriodo, setProcesandoPeriodo] = useState<number | null>(null);

  // Modal Confirmación Baja Lógica
  const [registroABajar, setRegistroABajar] = useState<IRegistroAcademico | null>(null);
  const [procesandoBaja, setProcesandoBaja] = useState(false);

  const esAutoridad = usuario?.rol === 'Director' || usuario?.rol === 'Admin';

  // Cerrar dropdown PDF al hacer click fuera
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuPdfRef.current && !menuPdfRef.current.contains(e.target as Node)) {
        setMenuPdfAbierto(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuPdfAbierto(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const cargarDatos = useCallback(async () => {
    setCargando(true);
    setErrorCarga(null);
    try {
      const token = localStorage.getItem('token');
      const headers = { Authorization: `Bearer ${token}` };

      const [resReg, resUsers, resMat, resPer] = await Promise.all([
        fetch('/api/registros-academicos?tipos=nota,sancion', { headers }),
        fetch('/api/usuarios', { headers }),
        fetch('/api/materias', { headers }),
        fetch('/api/registros-academicos/periodos', { headers }),
      ]);

      if (!resReg.ok) {
        throw new Error('No se pudieron cargar las calificaciones y sanciones.');
      }

      const dataReg = await resReg.json();
      setRegistros(Array.isArray(dataReg) ? dataReg : []);

      if (resUsers.ok) {
        const dataUsers: IUser[] = await resUsers.json();
        const soloAlumnos = (Array.isArray(dataUsers) ? dataUsers : [])
          .filter((u) => u.rol === 'Alumno' && u.estado !== 'Inactivo')
          .sort((a, b) =>
            `${a.apellido} ${a.nombre}`.localeCompare(`${b.apellido} ${b.nombre}`, 'es')
          );
        setAlumnos(soloAlumnos);
      }

      if (resMat.ok) {
        const dataMat = await resMat.json();
        setMaterias(Array.isArray(dataMat) ? dataMat : []);
      }

      if (resPer.ok) {
        const dataPer = await resPer.json();
        if (Array.isArray(dataPer) && dataPer.length > 0) {
          setPeriodos(dataPer);
        }
      }
    } catch (err: any) {
      console.error('Error al cargar módulo Calificaciones y Sanciones:', err);
      setErrorCarga(err.message || 'Error de conexión al cargar los datos.');
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    cargarDatos();
  }, [cargarDatos]);

  // Helpers para extraer Curso, División y Turno de forma consistente
  const obtenerMetaCursoRegistro = useCallback((r: IRegistroAcademico) => {
    const matObj = typeof r.materia_id === 'object' ? r.materia_id : null;
    const secMat = matObj && typeof matObj.seccion_id === 'object' ? matObj.seccion_id : null;
    const curMat = secMat && typeof secMat.curso_id === 'object' ? secMat.curso_id : null;

    const aluObj = typeof r.alumno_id === 'object' ? r.alumno_id : null;
    const secAlu = aluObj && typeof aluObj.seccion_id === 'object' ? aluObj.seccion_id : null;
    const curAlu = aluObj && typeof aluObj.curso_id === 'object' ? aluObj.curso_id : null;

    const curso =
      curMat?.nombre_curso || curAlu?.nombre_curso || aluObj?.perfil_metadata?.curso || 'Sin curso';
    const division =
      secMat?.nombre_seccion ||
      secAlu?.nombre_seccion ||
      aluObj?.perfil_metadata?.seccion ||
      'Sin div.';
    const turno =
      secMat?.turno || aluObj?.turno || secAlu?.turno || aluObj?.perfil_metadata?.turno || 'Mañana';

    const divisionCorta = division.replace(/^Divisi[oó]n\s+/i, 'Div. ');
    const cursoSeccion = `${curso} - ${divisionCorta}`;
    const etiquetaCompleta = `${curso} - ${divisionCorta} (${turno})`;

    return { curso, division, turno, cursoSeccion, etiquetaCompleta };
  }, []);

  const mapaPeriodos = useMemo(() => {
    const map = new Map<number, EstadoTrimestre>();
    periodos.forEach((p) => map.set(p.trimestre, p.estado));
    return map;
  }, [periodos]);

  const listaCursosSecciones = useMemo(() => {
    const set = new Set<string>();
    registros.forEach((r) => {
      const { cursoSeccion } = obtenerMetaCursoRegistro(r);
      if (cursoSeccion && !cursoSeccion.includes('Sin curso')) {
        set.add(cursoSeccion);
      }
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'es'));
  }, [registros, obtenerMetaCursoRegistro]);

  // Filtro base (aplica buscador, trimestre, curso/sección, turno, alumno y fechas)
  const registrosBaseFiltrados = useMemo(() => {
    if (validarRangoFechas(fechaDesde, fechaHasta)) return [];

    return registros.filter((r) => {
      const aluObj = typeof r.alumno_id === 'object' ? r.alumno_id : null;
      const matObj = typeof r.materia_id === 'object' ? r.materia_id : null;
      const metaCurso = obtenerMetaCursoRegistro(r);

      if (trimestreFiltro !== 'todos' && r.tipo === 'nota') {
        if (String(r.trimestre || 1) !== trimestreFiltro) return false;
      }

      if (cursoSeccionFiltro !== 'todos' && metaCurso.cursoSeccion !== cursoSeccionFiltro) {
        return false;
      }

      if (turnoFiltro !== 'todos' && metaCurso.turno !== turnoFiltro) {
        return false;
      }

      const dniLimpio = dniFiltro.replace(/\D/g, '').trim();
      if (dniLimpio !== '') {
        const dniAlu = String(aluObj?.dni || '').replace(/\D/g, '');
        if (!dniAlu.includes(dniLimpio)) {
          return false;
        }
      }

      if ((fechaDesde || fechaHasta) && !fechaEnRango(r.fecha, fechaDesde, fechaHasta)) {
        return false;
      }

      if (busqueda.trim() !== '') {
        const q = busqueda.toLowerCase().trim();
        const textoAlu = `${aluObj?.apellido || ''} ${aluObj?.nombre || ''} ${aluObj?.dni || ''}`.toLowerCase();
        const textoMat = (matObj?.nombre_materia || '').toLowerCase();
        const textoVal = `${r.valor || ''} ${r.observacion || ''} ${r.articuloAEC || ''} ${r.gravedad || ''} ${r.tipoEvaluacion || ''}`.toLowerCase();
        if (
          !textoAlu.includes(q) &&
          !textoMat.includes(q) &&
          !textoVal.includes(q) &&
          !metaCurso.etiquetaCompleta.toLowerCase().includes(q)
        ) {
          return false;
        }
      }

      return true;
    });
  }, [
    registros,
    trimestreFiltro,
    cursoSeccionFiltro,
    turnoFiltro,
    dniFiltro,
    fechaDesde,
    fechaHasta,
    busqueda,
    obtenerMetaCursoRegistro,
  ]);

  // Subconjuntos por dominio (Calificaciones vs Sanciones)
  const notasFiltradasBase = useMemo(
    () => registrosBaseFiltrados.filter((r) => r.tipo === 'nota'),
    [registrosBaseFiltrados]
  );

  const sancionesFiltradasBase = useMemo(
    () => registrosBaseFiltrados.filter((r) => r.tipo === 'sancion'),
    [registrosBaseFiltrados]
  );

  const sancionesPorAlumnoResumen = useMemo(() => {
    const porAlumno = new Map<string, IRegistroAcademico[]>();
    registros
      .filter((r) => r.tipo === 'sancion')
      .forEach((s) => {
        const aluId = String(typeof s.alumno_id === 'object' ? s.alumno_id?._id : s.alumno_id || '');
        if (!aluId) return;
        const arr = porAlumno.get(aluId) || [];
        arr.push(s);
        porAlumno.set(aluId, arr);
      });
    const pesos = new Map<string, number>();
    const condicionales = new Map<string, boolean>();
    porAlumno.forEach((lista, aluId) => {
      const aluObj = typeof lista[0]?.alumno_id === 'object' ? lista[0].alumno_id : null;
      const resConv = evaluarResumenConvivenciaRN03(
        lista,
        aluObj?.perfil_metadata?.estado_convivencia
      );
      pesos.set(aluId, resConv.pesoNumericoComputado);
      condicionales.set(aluId, resConv.esCondicional);
    });
    return { pesos, condicionales };
  }, [registros]);

  const sancionesAcumuladasPorAlumno = sancionesPorAlumnoResumen.pesos;

  const notasVisibles = useMemo(() => {
    if (!soloRiesgoPedagogico) return notasFiltradasBase;
    return notasFiltradasBase.filter((n) => {
      const val = parseFloat(String(n.valor).replace(',', '.'));
      return !isNaN(val) && val < 7.0;
    });
  }, [notasFiltradasBase, soloRiesgoPedagogico]);

  const sancionesVisibles = useMemo(() => {
    if (!soloPendientesFirma) return sancionesFiltradasBase;
    return sancionesFiltradasBase.filter(
      (s) => (s.estadoNotificacion || 'Registrada') !== 'Firmada / Acuse de Recibo'
    );
  }, [sancionesFiltradasBase, soloPendientesFirma]);

  // Micro-KPIs Reactivos
  const kpis = useMemo(() => {
    let suma = 0;
    let count = 0;
    const alumnosEnRiesgo = new Set<string>();
    let notasEnRiesgo = 0;

    notasFiltradasBase.forEach((n) => {
      const num = parseFloat(String(n.valor).replace(',', '.'));
      if (!isNaN(num)) {
        suma += num;
        count++;
        if (num < 7.0) {
          notasEnRiesgo++;
          const aluId = String(typeof n.alumno_id === 'object' ? n.alumno_id?._id : n.alumno_id);
          if (aluId) alumnosEnRiesgo.add(aluId);
        }
      }
    });

    const promedioNum = count > 0 ? suma / count : null;
    const estadoPromedio = evaluarEstadoPromedio(promedioNum);
    const semaforoPromedio = {
      semaforo: estadoPromedio.semaforo,
      condicion: estadoPromedio.estadoLabel,
    };

    const sancionesPendientesFirma = sancionesFiltradasBase.filter((s) => {
      const cfg = resolverGravedadSancionRN03(s.gravedad, s.valor);
      return (cfg.requiereFirmaTutor || cfg.requiereNotificacionEscrita) &&
        (s.estadoNotificacion || 'Registrada') !== 'Firmada / Acuse de Recibo';
    }).length;

    const totalSancionesComputadas = redondearDosDecimales(
      sancionesFiltradasBase.reduce(
        (acc, s) =>
          acc +
          obtenerPesoSancionRN03({
            gravedad: s.gravedad,
            valor: s.valor,
            pesoSancion: s.pesoSancion,
          }),
        0
      )
    );

    const cerradosCount = periodos.filter((p) => p.estado === 'cerrado').length;
    const estadoPeriodoActual: EstadoTrimestre | 'mixto' =
      trimestreFiltro !== 'todos'
        ? mapaPeriodos.get(Number(trimestreFiltro)) || 'abierto'
        : cerradosCount === 3
          ? 'cerrado'
          : cerradosCount === 0
            ? 'abierto'
            : 'mixto';

    return {
      promedioTexto: promedioNum !== null ? promedioNum.toFixed(2) : '--',
      estadoPromedio,
      cantidadNotas: count,
      semaforoPromedio,
      alumnosEnRiesgoCount: alumnosEnRiesgo.size,
      notasEnRiesgoCount: notasEnRiesgo,
      sancionesPendientesFirma,
      totalSanciones: totalSancionesComputadas,
      totalActasSancion: sancionesFiltradasBase.length,
      estadoPeriodoActual,
      cerradosCount,
    };
  }, [notasFiltradasBase, sancionesFiltradasBase, periodos, trimestreFiltro, mapaPeriodos]);

  // Agrupación para Vista Sábana por Curso y PDF Acta Volante
  interface FilaSabana {
    key: string;
    dni: string;
    estudiante: string;
    cursoDivisionTurno: string;
    materia: string;
    t1: number | null;
    t2: number | null;
    t3: number | null;
    promedio: number | null;
    semaforo: SemaforoNota;
    condicion: CondicionNota;
  }

  const filasSabana = useMemo<FilaSabana[]>(() => {
    const map = new Map<
      string,
      {
        dni: string;
        estudiante: string;
        cursoDivisionTurno: string;
        materia: string;
        t1Vals: number[];
        t2Vals: number[];
        t3Vals: number[];
      }
    >();

    notasVisibles.forEach((n) => {
      const aluObj = typeof n.alumno_id === 'object' ? n.alumno_id : null;
      const matObj = typeof n.materia_id === 'object' ? n.materia_id : null;
      const aluId = String(aluObj?._id || n.alumno_id || '');
      const matId = String(matObj?._id || n.materia_id || '');
      const key = `${aluId}__${matId}`;
      const meta = obtenerMetaCursoRegistro(n);

      if (!map.has(key)) {
        map.set(key, {
          dni: aluObj?.dni || '-',
          estudiante: aluObj ? `${aluObj.apellido}, ${aluObj.nombre}` : 'N/A',
          cursoDivisionTurno: meta.etiquetaCompleta,
          materia: matObj?.nombre_materia || 'Sin materia',
          t1Vals: [],
          t2Vals: [],
          t3Vals: [],
        });
      }

      const entry = map.get(key)!;
      const valNum = parseFloat(String(n.valor).replace(',', '.'));
      if (!isNaN(valNum)) {
        const trim = Number(n.trimestre || 1);
        if (trim === 1) entry.t1Vals.push(valNum);
        else if (trim === 2) entry.t2Vals.push(valNum);
        else entry.t3Vals.push(valNum);
      }
    });

    const avg = (arr: number[]) =>
      arr.length > 0 ? arr.reduce((a, b) => a + b, 0) / arr.length : null;

    return Array.from(map.entries())
      .map(([key, item]) => {
        const t1 = avg(item.t1Vals);
        const t2 = avg(item.t2Vals);
        const t3 = avg(item.t3Vals);
        const allTrim = [t1, t2, t3].filter((v): v is number => v !== null);
        const promedio = allTrim.length > 0 ? avg(allTrim) : null;
        const calc = calcularSemaforoCliente(promedio);
        return {
          key,
          dni: item.dni,
          estudiante: item.estudiante,
          cursoDivisionTurno: item.cursoDivisionTurno,
          materia: item.materia,
          t1,
          t2,
          t3,
          promedio,
          semaforo: calc.semaforo,
          condicion: calc.condicion,
        };
      })
      .sort((a, b) => a.estudiante.localeCompare(b.estudiante, 'es'));
  }, [notasVisibles, obtenerMetaCursoRegistro]);

  // Limpiar filtros
  const hayFiltrosActivos =
    busqueda.trim() !== '' ||
    trimestreFiltro !== 'todos' ||
    cursoSeccionFiltro !== 'todos' ||
    turnoFiltro !== 'todos' ||
    dniFiltro.trim() !== '' ||
    fechaDesde !== '' ||
    fechaHasta !== '' ||
    soloRiesgoPedagogico ||
    soloPendientesFirma;

  const handleLimpiarFiltros = () => {
    setBusqueda('');
    setTrimestreFiltro('todos');
    setCursoSeccionFiltro('todos');
    setTurnoFiltro('todos');
    setDniFiltro('');
    setFechaDesde('');
    setFechaHasta('');
    setErrorFechas(null);
    setSoloRiesgoPedagogico(false);
    setSoloPendientesFirma(false);
  };

  // Abrir Modal Nuevo Registro
  const handleAbrirNuevo = () => {
    setModoEdicion(false);
    setRegistroEditando(null);
    setErrorModal('');
    setTipoModal(tabActiva === 'sanciones' ? 'sancion' : 'nota');
    setAlumnoIdModal(alumnos[0]?._id || '');
    setMateriaIdModal(materias[0]?._id || '');
    setTrimestreModal(trimestreFiltro !== 'todos' ? Number(trimestreFiltro) : 1);
    setTipoEvaluacionModal('Examen Parcial');
    setValorModal('');
    setFechaModal(new Date().toISOString().split('T')[0]);
    setObservacionModal('');
    setMotivoRectificacionModal('');
    setGravedadModal('Observación / Llamado de atención');
    setArticuloAECModal('');
    setDescargoAlumnoModal('');
    setEstadoNotificacionModal('Validada por Dirección');
    setFechaNotificacionTutorModal('');
    setIntervencionGabineteEstadoModal('No requerida');
    setIntervencionGabineteObsModal('');
    setModalFormAbierto(true);
  };

  // Abrir Modal Editar / Rectificar / Validar
  const handleAbrirEditar = (r: IRegistroAcademico) => {
    const aluObj = typeof r.alumno_id === 'object' ? r.alumno_id : null;
    const matObj = typeof r.materia_id === 'object' ? r.materia_id : null;
    const cfgSanc = resolverGravedadSancionRN03(r.gravedad, r.valor);

    setModoEdicion(true);
    setRegistroEditando(r);
    setErrorModal('');
    setTipoModal(r.tipo === 'sancion' ? 'sancion' : 'nota');
    setAlumnoIdModal(aluObj?._id || String(r.alumno_id));
    setMateriaIdModal(matObj?._id || String(r.materia_id));
    setTrimestreModal(r.trimestre || 1);
    setTipoEvaluacionModal(r.tipoEvaluacion || 'Examen Parcial');
    setValorModal(r.valor || '');
    setFechaModal(
      r.fecha ? new Date(r.fecha).toISOString().split('T')[0] : new Date().toISOString().split('T')[0]
    );
    setObservacionModal(r.observacion || '');
    setMotivoRectificacionModal('');
    setGravedadModal(cfgSanc.gravedad);
    setArticuloAECModal(r.articuloAEC || '');
    setDescargoAlumnoModal(r.descargoAlumno || '');
    setEstadoNotificacionModal(r.estadoNotificacion || 'Registrada');
    setFechaNotificacionTutorModal(
      r.fechaNotificacionTutor ? new Date(r.fechaNotificacionTutor).toISOString().split('T')[0] : ''
    );
    setIntervencionGabineteEstadoModal(
      r.intervencionGabineteEstado ||
        (cfgSanc.requiereGabinetePsicopedagogico ? 'Pendiente de intervención' : 'No requerida')
    );
    setIntervencionGabineteObsModal(r.intervencionGabineteObservacion || '');
    setModalFormAbierto(true);
  };

  const notaEditandoTrimestreCerrado = useMemo(() => {
    if (!modoEdicion || !registroEditando || registroEditando.tipo !== 'nota') return false;
    return (
      registroEditando.estadoTrimestre === 'cerrado' ||
      mapaPeriodos.get(Number(trimestreModal || 1)) === 'cerrado'
    );
  }, [modoEdicion, registroEditando, mapaPeriodos, trimestreModal]);

  const handleGuardarRegistro = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorModal('');

    if (!alumnoIdModal || !materiaIdModal) {
      setErrorModal('Debe seleccionar un estudiante y una asignatura.');
      return;
    }

    if (tipoModal === 'nota') {
      const valNorm = valorModal.trim().replace(',', '.');
      const num = parseFloat(valNorm);
      if (isNaN(num) || num < 0 || num > 10) {
        setErrorModal('Ingrese una calificación numérica válida entre 0,00 y 10,00.');
        return;
      }
      if (
        modoEdicion &&
        notaEditandoTrimestreCerrado &&
        registroEditando &&
        num.toFixed(2) !== parseFloat(String(registroEditando.valor).replace(',', '.')).toFixed(2) &&
        !motivoRectificacionModal.trim()
      ) {
        setErrorModal(
          'El trimestre se encuentra cerrado. Debe registrar el motivo de rectificación para la auditoría DGIPE.'
        );
        return;
      }
    }

    setGuardando(true);
    try {
      const token = localStorage.getItem('token');
      const headers = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      };

      const payload: Record<string, any> = {
        alumno_id: alumnoIdModal,
        materia_id: materiaIdModal,
        tipo: tipoModal,
        fecha: fechaModal,
        observacion: observacionModal,
      };

      if (tipoModal === 'nota') {
        payload.valor = valorModal;
        payload.trimestre = trimestreModal;
        payload.tipoEvaluacion = tipoEvaluacionModal;
        if (motivoRectificacionModal.trim()) {
          payload.motivoRectificacion = motivoRectificacionModal.trim();
        }
      } else {
        const cfgSanc = resolverGravedadSancionRN03(gravedadModal);
        payload.gravedad = cfgSanc.gravedad;
        payload.valor = cfgSanc.gravedad;
        payload.articuloAEC = articuloAECModal;
        payload.descargoAlumno = descargoAlumnoModal;
        payload.estadoNotificacion = estadoNotificacionModal;
        if (fechaNotificacionTutorModal) {
          payload.fechaNotificacionTutor = fechaNotificacionTutorModal;
        }
        if (cfgSanc.requiereGabinetePsicopedagogico) {
          payload.intervencionGabineteEstado =
            intervencionGabineteEstadoModal === 'No requerida'
              ? 'Pendiente de intervención'
              : intervencionGabineteEstadoModal;
          payload.intervencionGabineteObservacion = intervencionGabineteObsModal.trim();
        } else {
          payload.intervencionGabineteEstado = 'No requerida';
          payload.intervencionGabineteObservacion = '';
        }
      }

      const endpoint =
        modoEdicion && registroEditando
          ? `/api/registros-academicos/${registroEditando._id}`
          : '/api/registros-academicos';
      const method = modoEdicion && registroEditando ? 'PUT' : 'POST';

      const res = await fetch(endpoint, {
        method,
        headers,
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        setErrorModal(errData.error || 'No se pudo guardar el registro.');
        return;
      }

      setModalFormAbierto(false);
      setMensajeEstado({
        tipo: 'exito',
        texto: modoEdicion
          ? tipoModal === 'nota' && notaEditandoTrimestreCerrado
            ? 'Rectificación ejecutada y asentada en el historial de auditoría.'
            : 'Registro actualizado correctamente.'
          : 'Nuevo registro incorporado correctamente.',
      });
      await cargarDatos();
      window.dispatchEvent(new Event(DIRECTOR_NOTIF_EVENT));
    } catch (err) {
      console.error('Error al guardar registro:', err);
      setErrorModal('No se pudo conectar con el servidor.');
    } finally {
      setGuardando(false);
    }
  };

  // Cambiar estado Abierto / Cerrado de un trimestre
  const handleTogglePeriodoTrimestre = async (
    trimestre: 1 | 2 | 3,
    nuevoEstado: EstadoTrimestre
  ) => {
    setProcesandoPeriodo(trimestre);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`/api/registros-academicos/periodos/${trimestre}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ estado: nuevoEstado }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'No se pudo actualizar el estado del trimestre.');
      }

      setMensajeEstado({
        tipo: 'exito',
        texto: `${trimestre}° Trimestre ${
          nuevoEstado === 'cerrado' ? 'cerrado (edición docente bloqueada)' : 'reabierto'
        } correctamente.`,
      });
      await cargarDatos();
    } catch (err: any) {
      setMensajeEstado({
        tipo: 'error',
        texto: err.message || 'Error al actualizar el trimestre.',
      });
    } finally {
      setProcesandoPeriodo(null);
    }
  };

  // Avanzar o validar estado legal desde el modal de auditoría
  const handleAvanzarEstadoSancionRapido = async (
    sancion: IRegistroAcademico,
    nuevoEstado?: EstadoNotificacionSancion,
    nuevoEstadoGabinete?: EstadoIntervencionGabinete
  ) => {
    setActualizandoEstadoLegal(true);
    try {
      const token = localStorage.getItem('token');
      const bodyPayload: Record<string, any> = {};
      if (nuevoEstado) bodyPayload.estadoNotificacion = nuevoEstado;
      if (nuevoEstadoGabinete) bodyPayload.intervencionGabineteEstado = nuevoEstadoGabinete;

      const res = await fetch(`/api/registros-academicos/${sancion._id}/validar`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(bodyPayload),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'No se pudo actualizar el estado legal.');
      }

      const actualizado: IRegistroAcademico = await res.json();
      setRegistroAuditoria(actualizado);
      setMensajeEstado({
        tipo: 'exito',
        texto: nuevoEstadoGabinete
          ? `Seguimiento de Gabinete Psicopedagógico actualizado a "${nuevoEstadoGabinete}".`
          : `Expediente actualizado a "${nuevoEstado}".`,
      });
      await cargarDatos();
      window.dispatchEvent(new Event(DIRECTOR_NOTIF_EVENT));
    } catch (err: any) {
      setMensajeEstado({
        tipo: 'error',
        texto: err.message || 'Error al validar expediente.',
      });
    } finally {
      setActualizandoEstadoLegal(false);
    }
  };

  // Baja Lógica
  const handleConfirmarBaja = async () => {
    if (!registroABajar) return;
    setProcesandoBaja(true);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`/api/registros-academicos/${registroABajar._id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'No se pudo completar la baja lógica.');
      }
      setRegistroABajar(null);
      setMensajeEstado({
        tipo: 'exito',
        texto: 'Registro dado de baja lógicamente (conservado para trazabilidad).',
      });
      await cargarDatos();
      window.dispatchEvent(new Event(DIRECTOR_NOTIF_EVENT));
    } catch (err: any) {
      setRegistroABajar(null);
      setMensajeEstado({
        tipo: 'error',
        texto: err.message || 'Error al dar de baja el registro.',
      });
    } finally {
      setProcesandoBaja(false);
    }
  };

  // Exportar PDF Oficial (Opción 1: Acta Volante / Sábana, Opción 2: Libro de Disciplina)
  const construirResumenFiltrosTexto = () => {
    const partes = [
      `Trimestre: ${trimestreFiltro === 'todos' ? 'Todos' : `${trimestreFiltro}°`}`,
      `Curso: ${cursoSeccionFiltro === 'todos' ? 'Todos' : cursoSeccionFiltro}`,
      `Turno: ${turnoFiltro === 'todos' ? 'Todos' : turnoFiltro}`,
      ...(dniFiltro.trim() ? [`DNI: ${dniFiltro.trim()}`] : []),
    ];
    return partes.join(' · ');
  };

  const nombreDirector = usuario ? `${usuario.apellido}, ${usuario.nombre}` : 'Dirección Institucional';

  const handleExportarActaVolante = () => {
    setMenuPdfAbierto(false);
    const filasPdf: FilaSabanaPdf[] = filasSabana.map((f) => ({
      dni: f.dni,
      estudiante: f.estudiante,
      cursoDivisionTurno: f.cursoDivisionTurno,
      materia: f.materia,
      t1: f.t1 !== null ? f.t1.toFixed(2) : '-',
      t2: f.t2 !== null ? f.t2.toFixed(2) : '-',
      t3: f.t3 !== null ? f.t3.toFixed(2) : '-',
      promedio: f.promedio !== null ? f.promedio.toFixed(2) : '-',
      condicion: f.condicion,
    }));
    const archivo = exportarActaVolanteSabanaPdf({
      filas: filasPdf,
      criteriosResumen: construirResumenFiltrosTexto(),
      promedioGlobal: kpis.promedioTexto,
      nombreDirector,
    });
    setMensajeEstado({
      tipo: 'exito',
      texto: `Acta Volante / Sábana descargada (${archivo}).`,
    });
  };

  const handleExportarLibroDisciplina = () => {
    setMenuPdfAbierto(false);
    const filasPdf: FilaDisciplinaPdf[] = sancionesVisibles.map((s) => {
      const aluObj = typeof s.alumno_id === 'object' ? s.alumno_id : null;
      const meta = obtenerMetaCursoRegistro(s);
      const cfg = resolverGravedadSancionRN03(s.gravedad, s.valor);
      const gabEstado = s.intervencionGabineteEstado || (cfg.requiereGabinetePsicopedagogico ? 'Pendiente de intervención' : 'No requerida');
      return {
        fecha: formatearFechaAr(s.fecha),
        estudianteDni: aluObj ? `${aluObj.apellido}, ${aluObj.nombre} (${aluObj.dni})` : 'N/A',
        cursoDivisionTurno: meta.etiquetaCompleta,
        gravedad: `${cfg.gravedad} (Nivel ${cfg.nivel}${cfg.computaNumericamente ? '' : ' · Sin cómputo'})`,
        articuloAEC: s.articuloAEC || 'Sin especificar',
        observacion: s.observacion || '-',
        descargoAlumno: s.descargoAlumno || 'Sin descargo asentado',
        estadoNotificacion: s.estadoNotificacion || 'Registrada',
        fechaNotificacionTutor: s.fechaNotificacionTutor
          ? formatearFechaAr(s.fechaNotificacionTutor)
          : 'Pendiente',
        condicionalidadYGabinete: cfg.cambiaEstadoACondicional
          ? `Condicional · Gabinete: ${gabEstado}`
          : '',
      };
    });
    const archivo = exportarLibroDisciplinaPdf({
      filas: filasPdf,
      criteriosResumen: construirResumenFiltrosTexto(),
      pendientesFirma: kpis.sancionesPendientesFirma,
      nombreDirector,
    });
    setMensajeEstado({
      tipo: 'exito',
      texto: `Libro de Disciplina y Convivencia descargado (${archivo}).`,
    });
  };

  // Render helpers semáforo / estado legal (color + texto explícito, sin depender solo de color)
  const renderBadgeSemaforo = (semaforo?: SemaforoNota, condicion?: CondicionNota) => {
    const sem = semaforo || 'gris';
    const cond = condicion || (sem === 'gris' ? 'Sin evaluar' : 'Aprobado');
    if (sem === 'gris') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-100 text-slate-600 border border-slate-300 whitespace-nowrap">
          <span>{cond}</span>
        </span>
      );
    }
    if (sem === 'verde') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-50 text-[#0f5132] border border-emerald-300 whitespace-nowrap">
          <CheckCircle2 className="w-3 h-3 shrink-0" />
          <span>{cond}</span>
        </span>
      );
    }
    if (sem === 'amarillo') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-300 whitespace-nowrap">
          <AlertTriangle className="w-3 h-3 shrink-0" />
          <span>{cond}</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-rose-50 text-[#a4161a] border border-rose-300 whitespace-nowrap">
        <AlertCircle className="w-3 h-3 shrink-0" />
        <span>{cond}</span>
      </span>
    );
  };

  const renderBadgeGravedad = (gravedad?: GravedadSancion, valor?: string) => {
    const cfg = resolverGravedadSancionRN03(gravedad, valor);
    if (cfg.nivel === 3) {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-[#a4161a] text-white whitespace-nowrap">
          <ShieldAlert className="w-3 h-3 shrink-0" />
          <span>Nivel 3 · {cfg.gravedad}</span>
        </span>
      );
    }
    if (cfg.nivel === 2) {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-50 text-amber-900 border border-amber-300 whitespace-nowrap">
          <AlertTriangle className="w-3 h-3 shrink-0" />
          <span>Nivel 2 · {cfg.gravedad}</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-100 text-slate-700 border border-slate-300 whitespace-nowrap">
        <AlertCircle className="w-3 h-3 shrink-0" />
        <span>Nivel 1 · Observación (0 comp.)</span>
      </span>
    );
  };

  const renderBadgeEstadoNotificacion = (estado?: EstadoNotificacionSancion) => {
    const est = estado || 'Registrada';
    switch (est) {
      case 'Firmada / Acuse de Recibo':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[#0f5132]/10 text-[#0f5132] border border-[#0f5132]/25">
            <FileCheck2 className="w-3 h-3 shrink-0" />
            <span>Acuse de Recibo</span>
          </span>
        );
      case 'Notificada al Tutor':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[#003566]/10 text-[#003566] border border-[#003566]/25">
            <UserCheck className="w-3 h-3 shrink-0" />
            <span>Notificada al Tutor</span>
          </span>
        );
      case 'Validada por Dirección':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[#1b2a4a]/10 text-[#1b2a4a] border border-[#1b2a4a]/25">
            <ShieldCheck className="w-3 h-3 shrink-0" />
            <span>Validada Dirección</span>
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-100 text-slate-700 border border-slate-300">
            <ClipboardList className="w-3 h-3 shrink-0" />
            <span>Registrada</span>
          </span>
        );
    }
  };

  const handleBotonPeriodoRapido = () => {
    if (trimestreFiltro === 'todos') {
      setModalPeriodosAbierto(true);
      return;
    }
    const trimNum = Number(trimestreFiltro) as 1 | 2 | 3;
    const estadoActual = mapaPeriodos.get(trimNum) || 'abierto';
    const siguienteEstado: EstadoTrimestre = estadoActual === 'abierto' ? 'cerrado' : 'abierto';
    void handleTogglePeriodoTrimestre(trimNum, siguienteEstado);
  };

  return (
    <div className="p-6 max-w-7xl mx-auto font-sans space-y-5 text-slate-800">
      {/* Mensajes de estado globales */}
      {mensajeEstado && (
        <div
          role="status"
          className={`px-4 py-3 rounded-lg border text-xs font-semibold flex items-center justify-between gap-3 ${
            mensajeEstado.tipo === 'exito'
              ? 'bg-[#0f5132]/10 border-[#0f5132]/25 text-[#0f5132]'
              : 'bg-[#a4161a]/10 border-[#a4161a]/25 text-[#a4161a]'
          }`}
        >
          <div className="flex items-center gap-2">
            {mensajeEstado.tipo === 'exito' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{mensajeEstado.texto}</span>
          </div>
          <button
            type="button"
            onClick={() => setMensajeEstado(null)}
            className="opacity-70 hover:opacity-100 cursor-pointer"
            aria-label="Cerrar mensaje"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* NIVEL 1: MICRO-KPIS SUPERIORES REACTIVOS (4 TARJETAS COMPACTAS) */}
      <section aria-label="Indicadores de auditoría académica" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {/* KPI 1: Promedio General */}
        <div className={`rounded-xl border p-4 flex flex-col justify-between gap-2 ${kpis.estadoPromedio.cardClass}`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-700">Promedio General</span>
            {renderBadgeSemaforo(kpis.estadoPromedio.semaforo, kpis.estadoPromedio.estadoLabel)}
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <div className="flex items-baseline gap-1.5">
              <span className={`text-2xl font-bold tabular-nums tracking-tight ${kpis.estadoPromedio.textClass}`}>
                {kpis.estadoPromedio.valor !== null ? kpis.estadoPromedio.notaTextoComa : '--'}
              </span>
              {kpis.estadoPromedio.valor !== null && (
                <span className={`text-xs font-extrabold tabular-nums ${kpis.estadoPromedio.textClass}`}>
                  ({kpis.estadoPromedio.porcentajeTexto})
                </span>
              )}
            </div>
            <span className="text-[11px] text-slate-600 tabular-nums">
              {kpis.cantidadNotas} {kpis.cantidadNotas === 1 ? 'calificación' : 'calificaciones'}
            </span>
          </div>
        </div>

        {/* KPI 2: Alumnos en Riesgo Pedagógico (Interactivo) */}
        <button
          type="button"
          onClick={() => {
            const activar = !soloRiesgoPedagogico;
            setSoloRiesgoPedagogico(activar);
            setTabActiva('calificaciones');
            setModoVistaNotas('detallada');
          }}
          className={`text-left rounded-xl border p-4 flex flex-col justify-between gap-2 transition-colors cursor-pointer ${
            soloRiesgoPedagogico
              ? 'bg-[#a4161a]/5 border-[#a4161a] ring-1 ring-[#a4161a]/30'
              : 'bg-white border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between gap-2 w-full">
            <span className="text-xs font-semibold text-slate-600">Riesgo Pedagógico (&lt; 7,00)</span>
            <span
              className={`text-[11px] font-semibold px-2 py-0.5 rounded-md whitespace-nowrap ${
                soloRiesgoPedagogico
                  ? 'bg-[#a4161a] text-white'
                  : 'bg-[#a4161a]/10 text-[#a4161a]'
              }`}
            >
              {soloRiesgoPedagogico ? 'Filtro activo' : 'Filtrar'}
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-2 w-full">
            <span className="text-2xl font-bold text-[#a4161a] tabular-nums tracking-tight">
              {kpis.alumnosEnRiesgoCount}
            </span>
            <span className="text-[11px] text-slate-500 tabular-nums">
              {kpis.notasEnRiesgoCount} notas debajo de 7,00
            </span>
          </div>
        </button>

        {/* KPI 3: Sanciones Pendientes de Firma (Interactivo) */}
        <button
          type="button"
          onClick={() => {
            const activar = !soloPendientesFirma;
            setSoloPendientesFirma(activar);
            setTabActiva('sanciones');
          }}
          className={`text-left rounded-xl border p-4 flex flex-col justify-between gap-2 transition-colors cursor-pointer ${
            soloPendientesFirma
              ? 'bg-[#842029]/5 border-[#842029] ring-1 ring-[#842029]/30'
              : 'bg-white border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between gap-2 w-full">
            <span className="text-xs font-semibold text-slate-600">Sanciones Pend. de Firma</span>
            <span
              className={`text-[11px] font-semibold px-2 py-0.5 rounded-md whitespace-nowrap ${
                soloPendientesFirma
                  ? 'bg-[#842029] text-white'
                  : 'bg-[#842029]/10 text-[#842029]'
              }`}
            >
              {soloPendientesFirma ? 'Filtro activo' : 'Ver actas'}
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-2 w-full">
            <span className="text-2xl font-bold text-[#842029] tabular-nums tracking-tight">
              {kpis.sancionesPendientesFirma}
            </span>
            <span className="text-[11px] text-slate-500 tabular-nums">
              de {kpis.totalActasSancion} actas ({formatearNumeroDecimalAr(kpis.totalSanciones)} comp.)
            </span>
          </div>
        </button>

        {/* KPI 4: Estado del Período */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-600">
              {trimestreFiltro === 'todos' ? 'Estado de Trimestres' : `Estado ${trimestreFiltro}° Trimestre`}
            </span>
            {kpis.estadoPeriodoActual === 'cerrado' ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[#842029]/10 text-[#842029] border border-[#842029]/25">
                <Lock className="w-3 h-3 shrink-0" />
                <span>Cerrado</span>
              </span>
            ) : kpis.estadoPeriodoActual === 'mixto' ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-300">
                <Lock className="w-3 h-3 shrink-0" />
                <span>{kpis.cerradosCount}/3 Cerrados</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[#0f5132]/10 text-[#0f5132] border border-[#0f5132]/25">
                <Unlock className="w-3 h-3 shrink-0" />
                <span>Abierto</span>
              </span>
            )}
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500 truncate">
              {trimestreFiltro === 'todos'
                ? 'Inmutabilidad docente por período'
                : kpis.estadoPeriodoActual === 'cerrado'
                  ? 'Solo rectificación directiva'
                  : 'Carga docente habilitada'}
            </span>
            {esAutoridad && (
              <button
                type="button"
                disabled={procesandoPeriodo !== null}
                onClick={handleBotonPeriodoRapido}
                className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-[#1b2a4a] hover:bg-[#18243b] text-white transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                {trimestreFiltro === 'todos'
                  ? 'Gestionar'
                  : kpis.estadoPeriodoActual === 'cerrado'
                    ? 'Reabrir'
                    : 'Cerrar Trimestre'}
              </button>
            )}
          </div>
        </div>
      </section>

      {/* CONTENEDOR PRINCIPAL: TABS, ACCIONES, FILTROS Y TABLA */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-visible">
        {/* NIVEL 2: PESTAÑAS DE DOMINIO Y BARRA DE ACCIÓN */}
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            {/* Tabs principales */}
            <div
              role="tablist"
              aria-label="Secciones de gestión académica y disciplinaria"
              className="inline-flex p-1 bg-slate-100 rounded-lg border border-slate-200"
            >
              <button
                type="button"
                role="tab"
                aria-selected={tabActiva === 'calificaciones'}
                onClick={() => setTabActiva('calificaciones')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  tabActiva === 'calificaciones'
                    ? 'bg-[#1b2a4a] text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <BookOpen className="w-3.5 h-3.5 shrink-0" />
                <span>Calificaciones y Trayectorias ({notasVisibles.length})</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tabActiva === 'sanciones'}
                onClick={() => setTabActiva('sanciones')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  tabActiva === 'sanciones'
                    ? 'bg-[#842029] text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Scale className="w-3.5 h-3.5 shrink-0" />
                <span>Convivencia y Sanciones ({sancionesVisibles.length})</span>
              </button>
            </div>

            {/* Selector Vista Detallada vs Vista Sábana en Tab 1 */}
            {tabActiva === 'calificaciones' && (
              <div className="inline-flex p-0.5 bg-slate-50 rounded-lg border border-slate-200">
                <button
                  type="button"
                  onClick={() => setModoVistaNotas('detallada')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    modoVistaNotas === 'detallada'
                      ? 'bg-white text-[#18243b] border border-slate-200'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  Vista Detallada
                </button>
                <button
                  type="button"
                  onClick={() => setModoVistaNotas('sabana')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    modoVistaNotas === 'sabana'
                      ? 'bg-white text-[#18243b] border border-slate-200'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <FileSpreadsheet className="w-3 h-3 shrink-0" />
                  <span>Vista Sábana por Curso</span>
                </button>
              </div>
            )}
          </div>

          {/* Barra de Acción Derecha */}
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Botón desplegable Exportar PDF Oficial */}
            <div className="relative" ref={menuPdfRef}>
              <button
                type="button"
                onClick={() => setMenuPdfAbierto((prev) => !prev)}
                aria-expanded={menuPdfAbierto}
                aria-haspopup="menu"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#003566]/30 bg-white hover:bg-[#003566]/5 text-[#003566] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <FileText className="w-4 h-4 shrink-0" />
                <span>Exportar PDF Oficial</span>
                <ChevronDown className="w-3.5 h-3.5 shrink-0" />
              </button>

              {menuPdfAbierto && (
                <div
                  role="menu"
                  className="absolute right-0 mt-1.5 w-80 bg-white rounded-xl border border-slate-200 shadow-lg py-1.5 z-30"
                >
                  <div className="px-3 py-1.5 text-[11px] font-semibold text-slate-500 border-b border-slate-100">
                    Documentación Oficial A4 · Apta DGIPE
                  </div>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleExportarActaVolante}
                    className="w-full text-left px-3 py-2.5 hover:bg-slate-50 transition-colors flex items-start gap-2.5 cursor-pointer"
                  >
                    <FileSpreadsheet className="w-4 h-4 text-[#003566] mt-0.5 shrink-0" />
                    <div>
                      <p className="text-xs font-semibold text-[#18243b]">
                        Acta Volante / Sábana de Calificaciones
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Consolidado por curso, 3 trimestres, condición y firma directiva.
                      </p>
                    </div>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleExportarLibroDisciplina}
                    className="w-full text-left px-3 py-2.5 hover:bg-slate-50 transition-colors flex items-start gap-2.5 cursor-pointer border-t border-slate-100"
                  >
                    <Scale className="w-4 h-4 text-[#842029] mt-0.5 shrink-0" />
                    <div>
                      <p className="text-xs font-semibold text-[#18243b]">
                        Libro de Disciplina y Convivencia
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Actas AEC, descargo, notificación a tutores y acuse de recibo.
                      </p>
                    </div>
                  </button>
                </div>
              )}
            </div>

            {/* Botón + Nuevo Registro */}
            <button
              type="button"
              onClick={handleAbrirNuevo}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1b2a4a] hover:bg-[#18243b] text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>Nuevo Registro</span>
            </button>
          </div>
        </div>

        {/* NIVEL 3: FILTROS INTELIGENTES */}
        <div className="px-5 py-4 bg-slate-50/70 border-b border-slate-200 space-y-3">
          <div className="flex flex-col md:flex-row items-stretch md:items-center gap-3">
            {/* Buscador */}
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder="Buscar por Alumno, DNI, Materia, Concepto o Artículo AEC..."
                className="w-full pl-9 pr-8 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
              />
              {busqueda && (
                <button
                  type="button"
                  onClick={() => setBusqueda('')}
                  aria-label="Limpiar búsqueda"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {hayFiltrosActivos && (
              <button
                type="button"
                onClick={handleLimpiarFiltros}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Limpiar filtros</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
            {/* Trimestre */}
            <div>
              <label htmlFor="dir-trimestre" className="block text-[11px] font-semibold text-slate-600 mb-1">
                Trimestre
              </label>
              <ComboBox
                id="dir-trimestre"
                value={trimestreFiltro}
                onChange={(e) => setTrimestreFiltro(e.target.value as any)}
                className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
              >
                <option value="todos">Todos los Trimestres</option>
                <option value="1">1° Trimestre</option>
                <option value="2">2° Trimestre</option>
                <option value="3">3° Trimestre</option>
              </ComboBox>
            </div>

            {/* Curso y Sección */}
            <div>
              <label htmlFor="dir-curso" className="block text-[11px] font-semibold text-slate-600 mb-1">
                Curso y Sección
              </label>
              <ComboBox
                id="dir-curso"
                value={cursoSeccionFiltro}
                onChange={(e) => setCursoSeccionFiltro(e.target.value)}
                className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
              >
                <option value="todos">Todos los Cursos</option>
                {listaCursosSecciones.map((cs) => (
                  <option key={cs} value={cs}>
                    {cs}
                  </option>
                ))}
              </ComboBox>
            </div>

            {/* Turno */}
            <div>
              <label htmlFor="dir-turno" className="block text-[11px] font-semibold text-slate-600 mb-1">
                Turno
              </label>
              <ComboBox
                id="dir-turno"
                value={turnoFiltro}
                onChange={(e) => setTurnoFiltro(e.target.value as any)}
                className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
              >
                <option value="todos">Todos</option>
                <option value="Mañana">Mañana</option>
                <option value="Tarde">Tarde</option>
              </ComboBox>
            </div>

            {/* Filtrar por DNI del Estudiante */}
            <div>
              <label htmlFor="dir-dni-alumno" className="block text-[11px] font-semibold text-slate-600 mb-1">
                DNI del Estudiante
              </label>
              <div className="flex items-center gap-1">
                <div className="relative flex-1 min-w-0">
                  <input
                    id="dir-dni-alumno"
                    type="text"
                    inputMode="numeric"
                    value={dniFiltro}
                    onChange={(e) => setDniFiltro(e.target.value.replace(/\D/g, ''))}
                    placeholder="DNI del alumno..."
                    className="w-full pl-2.5 pr-6 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-mono tabular-nums text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
                  />
                  {dniFiltro && (
                    <button
                      type="button"
                      onClick={() => setDniFiltro('')}
                      aria-label="Limpiar DNI"
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setDniFiltro((prev) => prev.replace(/\D/g, '').trim())}
                  title="Buscar por DNI"
                  aria-label="Buscar por DNI"
                  className="px-2.5 py-1.5 bg-[#1b2a4a] hover:bg-[#18243b] text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer inline-flex items-center justify-center shrink-0"
                >
                  <Search className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Fecha Desde */}
            <div>
              <label htmlFor="dir-desde" className="block text-[11px] font-semibold text-slate-600 mb-1">
                Fecha Desde
              </label>
              <input
                id="dir-desde"
                type="date"
                value={fechaDesde}
                max={fechaHasta || undefined}
                onChange={(e) => {
                  const val = e.target.value;
                  setFechaDesde(val);
                  setErrorFechas(validarRangoFechas(val, fechaHasta));
                }}
                className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
              />
            </div>

            {/* Fecha Hasta */}
            <div>
              <label htmlFor="dir-hasta" className="block text-[11px] font-semibold text-slate-600 mb-1">
                Fecha Hasta
              </label>
              <input
                id="dir-hasta"
                type="date"
                value={fechaHasta}
                min={fechaDesde || undefined}
                onChange={(e) => {
                  const val = e.target.value;
                  setFechaHasta(val);
                  setErrorFechas(validarRangoFechas(fechaDesde, val));
                }}
                className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
              />
            </div>
          </div>

          {errorFechas && (
            <div className="p-2.5 rounded-lg bg-[#a4161a]/10 border border-[#a4161a]/25 text-[#a4161a] text-xs font-semibold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorFechas}</span>
            </div>
          )}
        </div>

        {/* NIVEL 4: TABLA OPTIMIZADA SIN DESBORDAMIENTO HORIZONTAL */}
        <div className="w-full">
          {cargando ? (
            <div className="p-6 space-y-2.5" aria-busy="true">
              {[1, 2, 3, 4, 5].map((i) => (
                <div key={i} className="h-11 bg-slate-100 rounded-lg animate-pulse" />
              ))}
            </div>
          ) : errorCarga ? (
            <div className="p-10 text-center space-y-3">
              <AlertCircle className="w-7 h-7 text-[#a4161a] mx-auto" />
              <p className="text-sm font-semibold text-slate-800">{errorCarga}</p>
              <button
                type="button"
                onClick={cargarDatos}
                className="px-4 py-2 rounded-lg bg-[#1b2a4a] text-white text-xs font-semibold cursor-pointer"
              >
                Reintentar
              </button>
            </div>
          ) : tabActiva === 'calificaciones' ? (
            modoVistaNotas === 'detallada' ? (
              notasVisibles.length === 0 ? (
                <div className="py-12 px-6 text-center space-y-2">
                  <p className="text-sm font-semibold text-slate-700">
                    No se encontraron calificaciones para los filtros aplicados.
                  </p>
                  <p className="text-xs text-slate-500">
                    Ajuste el trimestre, curso o búsqueda, o cargue una nueva evaluación.
                  </p>
                </div>
              ) : (
                <table className="w-full table-fixed border-collapse text-left">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                      <th className="py-3 px-4 w-[28%]">Estudiante y Curso</th>
                      <th className="py-3 px-3 w-[23%]">Materia y Evaluación</th>
                      <th className="py-3 px-3 w-[11%] text-right">Nota</th>
                      <th className="py-3 px-3 w-[22%]">Semáforo y Condición</th>
                      <th className="py-3 px-4 w-[16%] text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {notasVisibles.map((r) => {
                      const aluObj = typeof r.alumno_id === 'object' ? r.alumno_id : null;
                      const matObj = typeof r.materia_id === 'object' ? r.materia_id : null;
                      const meta = obtenerMetaCursoRegistro(r);
                      const calc = calcularSemaforoCliente(r.valor);
                      const sem = r.semaforo || calc.semaforo;
                      const cond = r.condicion || calc.condicion;
                      const estaCerrado =
                        r.estadoTrimestre === 'cerrado' ||
                        mapaPeriodos.get(Number(r.trimestre || 1)) === 'cerrado';
                      const cantRectificaciones = r.historialCambios?.length || 0;

                      return (
                        <tr key={r._id} className="hover:bg-slate-50/80 transition-colors">
                          {/* Celda compactada de 2 líneas: Alumno + Curso/Sección/Turno */}
                          <td className="py-3 px-4 min-w-0">
                            <div className="font-semibold text-[#18243b] truncate">
                              {aluObj ? `${aluObj.apellido}, ${aluObj.nombre}` : 'N/A'}
                              {aluObj?.dni && (
                                <span className="ml-1.5 text-[11px] font-normal text-slate-500 font-mono tabular-nums">
                                  · {aluObj.dni}
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate mt-0.5">
                              {meta.etiquetaCompleta}
                            </div>
                          </td>

                          {/* Materia + Evaluación / Trimestre */}
                          <td className="py-3 px-3 min-w-0">
                            <div className="font-semibold text-slate-800 truncate">
                              {matObj?.nombre_materia || 'Sin asignatura'}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate mt-0.5 tabular-nums">
                              {r.tipoEvaluacion || 'Evaluación'} · {r.trimestre || 1}° Trim. ·{' '}
                              {formatearFechaAr(r.fecha)}
                            </div>
                          </td>

                          {/* Nota numérica tabular + indicador de bloqueo */}
                          <td className="py-3 px-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              {estaCerrado && (
                                <span title="Trimestre cerrado — Solo rectificación directiva">
                                  <Lock className="w-3.5 h-3.5 text-[#842029]" />
                                </span>
                              )}
                              <span className="text-sm font-bold text-[#18243b] tabular-nums">
                                {!isNaN(parseFloat(String(r.valor).replace(',', '.')))
                                  ? parseFloat(String(r.valor).replace(',', '.')).toFixed(2)
                                  : r.valor}
                              </span>
                            </div>
                          </td>

                          {/* Semáforo + Condición */}
                          <td className="py-3 px-3 min-w-0">
                            <div className="flex flex-col items-start gap-1">
                              {renderBadgeSemaforo(sem, cond)}
                              {cantRectificaciones > 0 && (
                                <span className="text-[10px] font-medium text-[#003566] tabular-nums">
                                  {cantRectificaciones}{' '}
                                  {cantRectificaciones === 1 ? 'rectificación' : 'rectificaciones'}
                                </span>
                              )}
                            </div>
                          </td>

                          {/* Acciones */}
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => setRegistroAuditoria(r)}
                                title="Ver Auditoría / Historial"
                                aria-label="Ver Auditoría e Historial"
                                className="p-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-[#003566] transition-colors cursor-pointer"
                              >
                                <History className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleAbrirEditar(r)}
                                title={estaCerrado ? 'Rectificar nota (Auditoría)' : 'Editar calificación'}
                                aria-label={
                                  estaCerrado ? 'Rectificar nota' : 'Editar calificación'
                                }
                                className="p-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-[#1b2a4a] transition-colors cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              {usuario?.rol === 'Director' && (
                                <button
                                  type="button"
                                  onClick={() => setRegistroABajar(r)}
                                  title="Dar de baja lógica"
                                  aria-label="Dar de baja lógica"
                                  className="p-1.5 rounded-md bg-[#a4161a] hover:bg-[#842029] text-white transition-colors cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )
            ) : /* VISTA SÁBANA POR CURSO */
            filasSabana.length === 0 ? (
              <div className="py-12 px-6 text-center text-xs text-slate-500">
                No hay calificaciones disponibles para generar la sábana del curso.
              </div>
            ) : (
              <table className="w-full table-fixed border-collapse text-left">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                    <th className="py-3 px-4 w-[27%]">Estudiante y Curso</th>
                    <th className="py-3 px-3 w-[21%]">Materia</th>
                    <th className="py-3 px-2 w-[8%] text-right">1° T</th>
                    <th className="py-3 px-2 w-[8%] text-right">2° T</th>
                    <th className="py-3 px-2 w-[8%] text-right">3° T</th>
                    <th className="py-3 px-2 w-[9%] text-right">Prom.</th>
                    <th className="py-3 px-4 w-[19%]">Condición DGIPE</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filasSabana.map((f) => (
                    <tr key={f.key} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4 min-w-0">
                        <div className="font-semibold text-[#18243b] truncate">
                          {f.estudiante}
                          <span className="ml-1.5 text-[11px] font-normal text-slate-500 font-mono tabular-nums">
                            · {f.dni}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 truncate mt-0.5">
                          {f.cursoDivisionTurno}
                        </div>
                      </td>
                      <td className="py-3 px-3 font-medium text-slate-800 truncate">
                        {f.materia}
                      </td>
                      <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-700">
                        {f.t1 !== null ? f.t1.toFixed(2) : '-'}
                      </td>
                      <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-700">
                        {f.t2 !== null ? f.t2.toFixed(2) : '-'}
                      </td>
                      <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-700">
                        {f.t3 !== null ? f.t3.toFixed(2) : '-'}
                      </td>
                      <td className="py-3 px-2 text-right font-bold tabular-nums">
                        {(() => {
                          const ep = evaluarEstadoPromedio(f.promedio);
                          return (
                            <span
                              className={`inline-block px-2 py-0.5 rounded border text-[11px] font-bold ${ep.badgeClass}`}
                            >
                              {ep.valor !== null ? `${ep.notaTextoComa} (${ep.porcentajeTexto})` : 'Sin evaluar'}
                            </span>
                          );
                        })()}
                      </td>
                      <td className="py-3 px-4">{renderBadgeSemaforo(f.semaforo, f.condicion)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          ) : /* TAB 2: CONVIVENCIA Y SANCIONES */
          sancionesVisibles.length === 0 ? (
            <div className="py-12 px-6 text-center space-y-2">
              <p className="text-sm font-semibold text-slate-700">
                No se encontraron sanciones disciplinarias para los filtros actuales.
              </p>
              <p className="text-xs text-slate-500">
                Todas las actas de convivencia que coincidan con el corte aparecerán aquí.
              </p>
            </div>
          ) : (
            <table className="w-full table-fixed border-collapse text-left">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                  <th className="py-3 px-4 w-[25%]">Estudiante y Curso</th>
                  <th className="py-3 px-3 w-[21%]">Gravedad y Art. AEC</th>
                  <th className="py-3 px-3 w-[22%]">Hecho y Descargo</th>
                  <th className="py-3 px-3 w-[17%]">Estado Legal</th>
                  <th className="py-3 px-4 w-[15%] text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {sancionesVisibles.map((s) => {
                  const aluObj = typeof s.alumno_id === 'object' ? s.alumno_id : null;
                  const aluId = String(aluObj?._id || s.alumno_id || '');
                  const meta = obtenerMetaCursoRegistro(s);
                  const totalSancAlu = sancionesAcumuladasPorAlumno.get(aluId) || 0;
                  const evSanc = evaluarEstadoSancionesRN02(totalSancAlu);
                  const cfgSanc = resolverGravedadSancionRN03(s.gravedad, s.valor);
                  const esCondicional =
                    sancionesPorAlumnoResumen.condicionales.get(aluId) ||
                    cfgSanc.cambiaEstadoACondicional;
                  const gabEstado =
                    s.intervencionGabineteEstado ||
                    (cfgSanc.requiereGabinetePsicopedagogico ? 'Pendiente de intervención' : 'No requerida');

                  return (
                    <tr key={s._id} className="hover:bg-slate-50/80 transition-colors">
                      {/* Celda compactada de 2 líneas */}
                      <td className="py-3 px-4 min-w-0">
                        <div className="font-semibold text-[#18243b] truncate">
                          {aluObj ? `${aluObj.apellido}, ${aluObj.nombre}` : 'N/A'}
                          {aluObj?.dni && (
                            <span className="ml-1.5 text-[11px] font-normal text-slate-500 font-mono tabular-nums">
                              · {aluObj.dni}
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                          <span className="text-[11px] text-slate-500 truncate">
                            {meta.etiquetaCompleta}
                          </span>
                          <span
                            className={`inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] font-bold tabular-nums whitespace-nowrap ${evSanc.badgeClass}`}
                          >
                            {formatearNumeroDecimalAr(totalSancAlu)} comp. · {evSanc.label}
                          </span>
                          {esCondicional && (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] font-bold bg-[#f8d7da] text-[#842029] border-[#f5c2c7] whitespace-nowrap">
                              Condicional (RN-03)
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Gravedad + Art. AEC + Fecha */}
                      <td className="py-3 px-3 min-w-0 space-y-1">
                        <div>{renderBadgeGravedad(s.gravedad, s.valor)}</div>
                        <div className="text-[11px] text-slate-600 truncate tabular-nums">
                          {s.articuloAEC ? s.articuloAEC : 'AEC sin especificar'} ·{' '}
                          {formatearFechaAr(s.fecha)}
                        </div>
                      </td>

                      {/* Hecho / Descargo */}
                      <td className="py-3 px-3 min-w-0">
                        <div className="text-slate-700 truncate font-medium">
                          {s.observacion || 'Sin descripción registrada'}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate mt-0.5">
                          {s.descargoAlumno
                            ? `Descargo: ${s.descargoAlumno}`
                            : 'Sin descargo del alumno'}
                        </div>
                      </td>

                      {/* Estado Legal + Notificación Tutor + Gabinete RN-03 */}
                      <td className="py-3 px-3 min-w-0 space-y-1">
                        <div>{renderBadgeEstadoNotificacion(s.estadoNotificacion)}</div>
                        {cfgSanc.requiereGabinetePsicopedagogico && (
                          <div className="text-[10px] font-semibold text-[#842029] truncate">
                            Gabinete: {gabEstado}
                          </div>
                        )}
                        <div className="text-[10px] text-slate-500 tabular-nums truncate">
                          {s.fechaNotificacionTutor
                            ? `Notif.: ${formatearFechaAr(s.fechaNotificacionTutor)}`
                            : cfgSanc.requiereFirmaTutor
                            ? 'Firma tutor requerida'
                            : 'Sin notificación al tutor'}
                        </div>
                      </td>

                      {/* Acciones */}
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => setRegistroAuditoria(s)}
                            title="Ver Auditoría y Expediente Legal"
                            aria-label="Ver Auditoría y Expediente Legal"
                            className="p-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-[#003566] transition-colors cursor-pointer"
                          >
                            <History className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAbrirEditar(s)}
                            title="Editar o Validar Sanción"
                            aria-label="Editar o Validar Sanción"
                            className="p-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-[#1b2a4a] transition-colors cursor-pointer"
                          >
                            <ShieldCheck className="w-3.5 h-3.5" />
                          </button>
                          {usuario?.rol === 'Director' && (
                            <button
                              type="button"
                              onClick={() => setRegistroABajar(s)}
                              title="Dar de baja lógica"
                              aria-label="Dar de baja lógica"
                              className="p-1.5 rounded-md bg-[#a4161a] hover:bg-[#842029] text-white transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* MODAL INTELIGENTE: CARGA / EDICIÓN / RECTIFICACIÓN / VALIDACIÓN */}
      <Modal
        isOpen={modalFormAbierto}
        onClose={() => setModalFormAbierto(false)}
        title={
          modoEdicion
            ? tipoModal === 'nota'
              ? notaEditandoTrimestreCerrado
                ? 'Rectificar Calificación (Trimestre Cerrado)'
                : 'Modificar Calificación'
              : 'Editar y Validar Sanción (Convivencia)'
            : 'Nuevo Registro Académico / Convivencia'
        }
      >
        <form onSubmit={handleGuardarRegistro} className="space-y-4">
          {errorModal && (
            <div className="p-3 rounded-lg bg-[#a4161a]/10 border border-[#a4161a]/25 text-[#a4161a] text-xs font-semibold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorModal}</span>
            </div>
          )}

          {notaEditandoTrimestreCerrado && (
            <div className="p-3 rounded-lg bg-[#842029]/10 border border-[#842029]/25 text-[#842029] text-xs space-y-1">
              <div className="font-bold flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5" />
                <span>Período Cerrado — Rectificación Exclusiva de Dirección</span>
              </div>
              <p className="text-[11px]">
                Toda modificación quedará asentada en el historial de auditoría con nota anterior, nota nueva, usuario y motivo.
              </p>
            </div>
          )}

          {/* Selector inteligente Calificación vs Sanción (solo en alta) */}
          {!modoEdicion && (
            <div>
              <span className="block text-xs font-semibold text-slate-700 mb-1.5">
                Dominio del Registro
              </span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setTipoModal('nota')}
                  className={`py-2 px-3 rounded-lg text-xs font-semibold border transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
                    tipoModal === 'nota'
                      ? 'bg-[#1b2a4a] text-white border-[#1b2a4a]'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>Calificación</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTipoModal('sancion')}
                  className={`py-2 px-3 rounded-lg text-xs font-semibold border transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
                    tipoModal === 'sancion'
                      ? 'bg-[#842029] text-white border-[#842029]'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <Scale className="w-3.5 h-3.5" />
                  <span>Sanción Disciplinaria</span>
                </button>
              </div>
            </div>
          )}

          {/* Estudiante y Materia */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Estudiante</label>
              <ComboBox
                value={alumnoIdModal}
                onChange={(e) => setAlumnoIdModal(e.target.value)}
                disabled={modoEdicion}
                required
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs text-slate-800 disabled:bg-slate-100"
              >
                <option value="">Seleccione estudiante...</option>
                {alumnos.map((a) => (
                  <option key={a._id} value={a._id}>
                    {a.apellido}, {a.nombre} ({a.dni})
                  </option>
                ))}
              </ComboBox>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {tipoModal === 'nota' ? 'Materia' : 'Materia / Espacio de Referencia'}
              </label>
              <ComboBox
                value={materiaIdModal}
                onChange={(e) => setMateriaIdModal(e.target.value)}
                disabled={modoEdicion}
                required
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs text-slate-800 disabled:bg-slate-100"
              >
                <option value="">Seleccione asignatura...</option>
                {materias.map((m) => (
                  <option key={m._id} value={m._id}>
                    {m.nombre_materia}
                  </option>
                ))}
              </ComboBox>
            </div>
          </div>

          {tipoModal === 'nota' ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Trimestre
                  </label>
                  <ComboBox
                    value={trimestreModal}
                    onChange={(e) => setTrimestreModal(Number(e.target.value))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs text-slate-800"
                  >
                    <option value={1}>1° Trimestre</option>
                    <option value={2}>2° Trimestre</option>
                    <option value={3}>3° Trimestre</option>
                  </ComboBox>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tipo de Evaluación
                  </label>
                  <ComboBox
                    value={tipoEvaluacionModal}
                    onChange={(e) => setTipoEvaluacionModal(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs text-slate-800"
                  >
                    {TIPOS_EVALUACION.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </ComboBox>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nota (0,00 - 10,00)
                  </label>
                  <input
                    type="text"
                    value={valorModal}
                    onChange={(e) => setValorModal(e.target.value)}
                    placeholder="Ej: 8,50"
                    required
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-semibold text-[#18243b] tabular-nums"
                  />
                </div>
              </div>

              {/* Previsualización instantánea de Semáforo y Condición DGIPE */}
              {valorModal.trim() && !isNaN(parseFloat(valorModal.replace(',', '.'))) && (
                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between text-xs">
                  <span className="text-slate-600 font-medium">
                    Clasificación automática DGIPE:
                  </span>
                  {(() => {
                    const prev = calcularSemaforoCliente(valorModal);
                    return renderBadgeSemaforo(prev.semaforo, prev.condicion);
                  })()}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Fecha</label>
                <input
                  type="date"
                  value={fechaModal}
                  onChange={(e) => setFechaModal(e.target.value)}
                  required
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs text-slate-800"
                />
              </div>

              {modoEdicion && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Motivo de Rectificación / Cambio {notaEditandoTrimestreCerrado ? '*' : '(opcional)'}
                  </label>
                  <input
                    type="text"
                    value={motivoRectificacionModal}
                    onChange={(e) => setMotivoRectificacionModal(e.target.value)}
                    required={notaEditandoTrimestreCerrado}
                    placeholder="Ej: Revisión de examen integrador según Acta N° 14..."
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs text-slate-800"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Observación Pedagógica
                </label>
                <textarea
                  rows={2}
                  value={observacionModal}
                  onChange={(e) => setObservacionModal(e.target.value)}
                  placeholder="Observaciones adicionales..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs text-slate-800"
                />
              </div>
            </>
          ) : (
            /* CAMPOS ESPECÍFICOS DE SANCIÓN DISCIPLINARIA (RN-03 · AEC) */
            (() => {
              const cfgModal = resolverGravedadSancionRN03(gravedadModal);
              return (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Nivel de Gravedad (RN-03 · AEC)
                      </label>
                      <ComboBox
                        value={cfgModal.gravedad}
                        onChange={(e) => {
                          const nueva = e.target.value as GravedadSancion;
                          const cfgNueva = resolverGravedadSancionRN03(nueva);
                          setGravedadModal(cfgNueva.gravedad);
                          if (cfgNueva.requiereGabinetePsicopedagogico) {
                            if (intervencionGabineteEstadoModal === 'No requerida') {
                              setIntervencionGabineteEstadoModal('Pendiente de intervención');
                            }
                          } else {
                            setIntervencionGabineteEstadoModal('No requerida');
                          }
                        }}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-semibold text-slate-800"
                      >
                        {NIVELES_GRAVEDAD_RN03.map((n) => (
                          <option key={n.gravedad} value={n.gravedad}>
                            {n.etiquetaCorta}
                          </option>
                        ))}
                      </ComboBox>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Fecha del Hecho
                      </label>
                      <input
                        type="date"
                        value={fechaModal}
                        onChange={(e) => setFechaModal(e.target.value)}
                        required
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs text-slate-800"
                      />
                    </div>
                  </div>

                  {/* Aviso reglamentario dinámico según Nivel RN-03 */}
                  <div className={`p-3 rounded-lg border text-[11px] space-y-1 ${cfgModal.alertCardClass}`}>
                    <div className="font-bold flex items-center justify-between gap-2">
                      <span>
                        Nivel {cfgModal.nivel} · {cfgModal.gravedad}
                      </span>
                      <span className="font-mono tabular-nums">
                        {cfgModal.computaNumericamente
                          ? `Computa ${cfgModal.pesoNumerico} sanción`
                          : 'Sin cómputo numérico (0)'}
                      </span>
                    </div>
                    <p>{cfgModal.descripcionReglamentaria}</p>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Artículo AEC (Acuerdo Escolar de Convivencia)
                    </label>
                    <input
                      type="text"
                      list="lista-articulos-aec"
                      value={articuloAECModal}
                      onChange={(e) => setArticuloAECModal(e.target.value)}
                      placeholder="Ej: Art. 14 inc. a — Uso indebido de dispositivos móviles"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs text-slate-800"
                    />
                    <datalist id="lista-articulos-aec">
                      {ARTICULOS_AEC_SUGERIDOS.map((art) => (
                        <option key={art} value={art} />
                      ))}
                    </datalist>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Descripción del Hecho
                    </label>
                    <textarea
                      rows={2}
                      value={observacionModal}
                      onChange={(e) => setObservacionModal(e.target.value)}
                      placeholder="Detalle objetivo de la situación registrada..."
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs text-slate-800"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Descargo del Alumno
                    </label>
                    <textarea
                      rows={2}
                      value={descargoAlumnoModal}
                      onChange={(e) => setDescargoAlumnoModal(e.target.value)}
                      placeholder="Derecho a ser oído: versión o compromiso escrito del estudiante..."
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs text-slate-800"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        {cfgModal.requiereFirmaTutor
                          ? 'Estado de Notificación y Firma del Tutor (Obligatoria)'
                          : 'Estado de Notificación'}
                      </label>
                      <ComboBox
                        value={estadoNotificacionModal}
                        onChange={(e) =>
                          setEstadoNotificacionModal(e.target.value as EstadoNotificacionSancion)
                        }
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs text-slate-800"
                      >
                        {ESTADOS_NOTIFICACION_OPCIONES.map((est) => (
                          <option key={est} value={est}>
                            {est}
                          </option>
                        ))}
                      </ComboBox>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Fecha Notificación al Tutor
                      </label>
                      <input
                        type="date"
                        value={fechaNotificacionTutorModal}
                        onChange={(e) => setFechaNotificacionTutorModal(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs text-slate-800"
                      />
                    </div>
                  </div>

                  {cfgModal.requiereGabinetePsicopedagogico && (
                    <div className="p-3 rounded-lg bg-[#f8d7da]/35 border border-[#f5c2c7] space-y-2.5">
                      <div className="text-xs font-bold text-[#842029]">
                        Seguimiento Obligatorio — Gabinete Psicopedagógico (Condicionalidad RN-03)
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] font-semibold text-[#842029] mb-1">
                            Estado de Intervención del Gabinete
                          </label>
                          <ComboBox
                            value={
                              intervencionGabineteEstadoModal === 'No requerida'
                                ? 'Pendiente de intervención'
                                : intervencionGabineteEstadoModal
                            }
                            onChange={(e) =>
                              setIntervencionGabineteEstadoModal(
                                e.target.value as EstadoIntervencionGabinete
                              )
                            }
                            className="w-full px-3 py-2 border border-[#f5c2c7] bg-white rounded-lg text-xs font-semibold text-slate-800"
                          >
                            {ESTADOS_GABINETE_OPCIONES.filter((g) => g !== 'No requerida').map(
                              (estGab) => (
                                <option key={estGab} value={estGab}>
                                  {estGab}
                                </option>
                              )
                            )}
                          </ComboBox>
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-[#842029] mb-1">
                            Observación del Gabinete Psicopedagógico
                          </label>
                          <input
                            type="text"
                            value={intervencionGabineteObsModal}
                            onChange={(e) => setIntervencionGabineteObsModal(e.target.value)}
                            placeholder="Ej: Citación a familia, acta de acuerdo firmada..."
                            className="w-full px-3 py-2 border border-[#f5c2c7] bg-white rounded-lg text-xs text-slate-800"
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </>
              );
            })()
          )}

          <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setModalFormAbierto(false)}
              className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={guardando}
              className="px-4 py-2 rounded-lg bg-[#1b2a4a] hover:bg-[#18243b] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {guardando
                ? 'Guardando...'
                : modoEdicion
                  ? tipoModal === 'nota' && notaEditandoTrimestreCerrado
                    ? 'Asentar Rectificación'
                    : 'Guardar Cambios'
                  : 'Registrar'}
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL DE AUDITORÍA, TRAZABILIDAD E HISTORIAL */}
      <Modal
        isOpen={Boolean(registroAuditoria)}
        onClose={() => setRegistroAuditoria(null)}
        title={
          registroAuditoria?.tipo === 'sancion'
            ? 'Auditoría y Expediente Legal de Convivencia'
            : 'Auditoría e Historial de Calificación'
        }
      >
        {registroAuditoria && (
          <div className="space-y-4 text-xs text-slate-700">
            {/* Datos de cabecera */}
            <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-sm text-[#18243b]">
                  {typeof registroAuditoria.alumno_id === 'object'
                    ? `${registroAuditoria.alumno_id.apellido}, ${registroAuditoria.alumno_id.nombre}`
                    : 'Estudiante'}
                </span>
                <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                  {formatearFechaAr(registroAuditoria.fecha)}
                </span>
              </div>
              <p className="text-[11px] text-slate-600">
                {obtenerMetaCursoRegistro(registroAuditoria).etiquetaCompleta} ·{' '}
                {typeof registroAuditoria.materia_id === 'object'
                  ? registroAuditoria.materia_id.nombre_materia
                  : 'Materia'}
              </p>
            </div>

            {/* Trazabilidad de Usuarios */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 p-3 rounded-lg border border-slate-200">
              <div>
                <span className="text-[11px] font-semibold text-slate-500 block">Cargado por</span>
                <span className="font-semibold text-slate-800">
                  {obtenerNombreUsuarioRef(registroAuditoria.creadoPor)}
                </span>
              </div>
              <div>
                <span className="text-[11px] font-semibold text-slate-500 block">
                  Última modificación
                </span>
                <span className="font-semibold text-slate-800">
                  {registroAuditoria.actualizadoPor
                    ? obtenerNombreUsuarioRef(registroAuditoria.actualizadoPor)
                    : 'Sin modificaciones posteriores'}
                </span>
              </div>
              {registroAuditoria.validadoPor && (
                <div className="sm:col-span-2 pt-2 border-t border-slate-100">
                  <span className="text-[11px] font-semibold text-slate-500 block">
                    Validado por Dirección
                  </span>
                  <span className="font-semibold text-[#0f5132]">
                    {obtenerNombreUsuarioRef(registroAuditoria.validadoPor)} ·{' '}
                    {formatearFechaHoraAr(registroAuditoria.fechaValidacion)}
                  </span>
                </div>
              )}
            </div>

            {registroAuditoria.tipo === 'nota' ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between p-3 rounded-lg border border-slate-200">
                  <div>
                    <span className="text-[11px] text-slate-500 block">
                      Nota vigente ({registroAuditoria.trimestre || 1}° Trimestre ·{' '}
                      {registroAuditoria.estadoTrimestre === 'cerrado' ? 'Cerrado' : 'Abierto'})
                    </span>
                    <span className="text-xl font-bold text-[#18243b] tabular-nums">
                      {registroAuditoria.valor}
                    </span>
                  </div>
                  {renderBadgeSemaforo(registroAuditoria.semaforo, registroAuditoria.condicion)}
                </div>

                <div>
                  <h4 className="text-xs font-bold text-[#18243b] mb-2">
                    Historial de Rectificaciones y Cambios (
                    {registroAuditoria.historialCambios?.length || 0})
                  </h4>
                  {!registroAuditoria.historialCambios ||
                  registroAuditoria.historialCambios.length === 0 ? (
                    <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-slate-500">
                      La calificación conserva su valor original sin rectificaciones posteriores.
                    </div>
                  ) : (
                    <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                      {registroAuditoria.historialCambios.map((h, idx) => (
                        <div
                          key={idx}
                          className="p-3 rounded-lg border border-slate-200 bg-white space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-[#18243b] tabular-nums">
                              {h.notaAnterior} → {h.notaNueva}
                            </span>
                            <span className="text-[11px] text-slate-500 tabular-nums">
                              {formatearFechaHoraAr(h.fecha)}
                            </span>
                          </div>
                          <p className="text-slate-700">{h.motivo}</p>
                          <p className="text-[11px] text-slate-500">
                            Autorizó:{' '}
                            {h.usuarioNombre || obtenerNombreUsuarioRef(h.usuarioAutorizo)}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              /* DETALLE LEGAL DE SANCIÓN */
              (() => {
                const cfgAud = resolverGravedadSancionRN03(
                  registroAuditoria.gravedad,
                  registroAuditoria.valor
                );
                const gabActual =
                  registroAuditoria.intervencionGabineteEstado ||
                  (cfgAud.requiereGabinetePsicopedagogico
                    ? 'Pendiente de intervención'
                    : 'No requerida');
                return (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg border border-slate-200">
                      {renderBadgeGravedad(registroAuditoria.gravedad, registroAuditoria.valor)}
                      {renderBadgeEstadoNotificacion(registroAuditoria.estadoNotificacion)}
                    </div>

                    {cfgAud.cambiaEstadoACondicional && (
                      <div className="p-3 rounded-lg bg-[#f8d7da]/45 border border-[#f5c2c7] text-[#842029] space-y-1">
                        <div className="font-bold flex items-center justify-between gap-2">
                          <span>Estado de Convivencia: Condicional (RN-03)</span>
                          <span>Gabinete: {gabActual}</span>
                        </div>
                        {registroAuditoria.intervencionGabineteObservacion && (
                          <p className="text-[11px]">
                            Obs. Gabinete: {registroAuditoria.intervencionGabineteObservacion}
                          </p>
                        )}
                      </div>
                    )}

                    <div className="space-y-2 p-3 rounded-lg border border-slate-200">
                      <div>
                        <span className="text-[11px] font-semibold text-slate-500 block">
                          Artículo AEC
                        </span>
                        <p className="font-semibold text-slate-800">
                          {registroAuditoria.articuloAEC || 'Sin especificar'}
                        </p>
                      </div>
                      <div>
                        <span className="text-[11px] font-semibold text-slate-500 block">
                          Descripción del Hecho
                        </span>
                        <p className="text-slate-700">
                          {registroAuditoria.observacion || 'Sin descripción registrada'}
                        </p>
                      </div>
                      <div>
                        <span className="text-[11px] font-semibold text-slate-500 block">
                          Descargo del Alumno
                        </span>
                        <p className="text-slate-700 bg-slate-50 p-2 rounded border border-slate-200 mt-0.5">
                          {registroAuditoria.descargoAlumno ||
                            'No se asentó descargo escrito del estudiante.'}
                        </p>
                      </div>
                      <div>
                        <span className="text-[11px] font-semibold text-slate-500 block">
                          Fecha de Notificación al Tutor
                        </span>
                        <p className="font-semibold text-slate-800 tabular-nums">
                          {registroAuditoria.fechaNotificacionTutor
                            ? formatearFechaAr(registroAuditoria.fechaNotificacionTutor)
                            : 'Pendiente de notificación'}
                        </p>
                      </div>
                    </div>

                    {/* Acciones rápidas del flujo legal y Gabinete Psicopedagógico */}
                    {esAutoridad && (
                      <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-3">
                        <div>
                          <span className="text-[11px] font-semibold text-slate-600 block mb-1.5">
                            Avanzar Flujo Legal y Firma del Tutor:
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            {ESTADOS_NOTIFICACION_OPCIONES.map((est) => {
                              const esActual =
                                (registroAuditoria.estadoNotificacion || 'Registrada') === est;
                              return (
                                <button
                                  key={est}
                                  type="button"
                                  disabled={actualizandoEstadoLegal || esActual}
                                  onClick={() =>
                                    handleAvanzarEstadoSancionRapido(registroAuditoria, est)
                                  }
                                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer disabled:cursor-default ${
                                    esActual
                                      ? 'bg-[#1b2a4a] text-white border-[#1b2a4a]'
                                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                                  }`}
                                >
                                  {est}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {cfgAud.requiereGabinetePsicopedagogico && (
                          <div className="pt-2 border-t border-slate-200">
                            <span className="text-[11px] font-semibold text-[#842029] block mb-1.5">
                              Seguimiento de Gabinete Psicopedagógico (RN-03):
                            </span>
                            <div className="flex flex-wrap gap-1.5">
                              {ESTADOS_GABINETE_OPCIONES.filter((g) => g !== 'No requerida').map(
                                (estGab) => {
                                  const esActualGab = gabActual === estGab;
                                  return (
                                    <button
                                      key={estGab}
                                      type="button"
                                      disabled={actualizandoEstadoLegal || esActualGab}
                                      onClick={() =>
                                        handleAvanzarEstadoSancionRapido(
                                          registroAuditoria,
                                          undefined,
                                          estGab
                                        )
                                      }
                                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer disabled:cursor-default ${
                                        esActualGab
                                          ? 'bg-[#842029] text-white border-[#842029]'
                                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                                      }`}
                                    >
                                      {estGab}
                                    </button>
                                  );
                                }
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })()
            )}

            <div className="pt-3 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => setRegistroAuditoria(null)}
                className="px-4 py-2 rounded-lg bg-[#1b2a4a] hover:bg-[#18243b] text-white text-xs font-semibold cursor-pointer"
              >
                Cerrar
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* MODAL GESTIÓN DE PERÍODOS (CERRAR / REABRIR TRIMESTRES) */}
      <Modal
        isOpen={modalPeriodosAbierto}
        onClose={() => setModalPeriodosAbierto(false)}
        title="Control de Cierre de Trimestres"
      >
        <div className="space-y-4 text-xs text-slate-700">
          <p className="text-slate-600">
            Al cerrar un trimestre, los docentes quedan inhabilitados para modificar calificaciones y toda corrección requiere rectificación auditada de Dirección.
          </p>
          <div className="space-y-2.5">
            {([1, 2, 3] as const).map((trim) => {
              const p = periodos.find((x) => x.trimestre === trim);
              const estado = p?.estado || 'abierto';
              const esCerrado = estado === 'cerrado';
              return (
                <div
                  key={trim}
                  className="p-3 rounded-lg border border-slate-200 flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="font-bold text-[#18243b] flex items-center gap-2">
                      <span>{trim}° Trimestre · Ciclo 2026</span>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                          esCerrado
                            ? 'bg-[#842029]/10 text-[#842029]'
                            : 'bg-[#0f5132]/10 text-[#0f5132]'
                        }`}
                      >
                        {esCerrado ? 'Cerrado' : 'Abierto'}
                      </span>
                    </div>
                    {p?.actualizadoPorNombre && (
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Último cambio: {p.actualizadoPorNombre} ({formatearFechaHoraAr(p.fechaCambio)})
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={procesandoPeriodo === trim}
                    onClick={() =>
                      handleTogglePeriodoTrimestre(trim, esCerrado ? 'abierto' : 'cerrado')
                    }
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50 ${
                      esCerrado
                        ? 'bg-[#0f5132] hover:bg-[#0c4128] text-white'
                        : 'bg-[#842029] hover:bg-[#6a1a21] text-white'
                    }`}
                  >
                    {procesandoPeriodo === trim
                      ? 'Procesando...'
                      : esCerrado
                        ? 'Reabrir'
                        : 'Cerrar Trimestre'}
                  </button>
                </div>
              );
            })}
          </div>
          <div className="pt-2 border-t border-slate-200 flex justify-end">
            <button
              type="button"
              onClick={() => setModalPeriodosAbierto(false)}
              className="px-4 py-2 rounded-lg bg-[#1b2a4a] text-white text-xs font-semibold cursor-pointer"
            >
              Listo
            </button>
          </div>
        </div>
      </Modal>

      {/* MODAL CONFIRMACIÓN BAJA LÓGICA */}
      <Modal
        isOpen={Boolean(registroABajar)}
        onClose={() => {
          if (!procesandoBaja) setRegistroABajar(null);
        }}
        title="Confirmar Baja Lógica"
      >
        <div className="space-y-4 text-xs text-slate-700">
          <p className="text-sm text-slate-600">
            ¿Confirma dar de baja lógicamente este registro{' '}
            {registroABajar && typeof registroABajar.alumno_id === 'object'
              ? `de ${registroABajar.alumno_id.apellido}, ${registroABajar.alumno_id.nombre}`
              : ''}
            ? El documento permanecerá en la base de datos con estado Inactivo para resguardo institucional.
          </p>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              disabled={procesandoBaja}
              onClick={() => setRegistroABajar(null)}
              className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={procesandoBaja}
              onClick={handleConfirmarBaja}
              className="px-4 py-2 rounded-lg bg-[#a4161a] hover:bg-[#842029] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {procesandoBaja ? 'Procesando...' : 'Confirmar Baja'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
