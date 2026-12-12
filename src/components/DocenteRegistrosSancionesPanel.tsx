/**
 * @archivo src/components/DocenteRegistrosSancionesPanel.tsx
 * @descripción Módulo de Registros y Sanciones exclusivo para el Rol Docente.
 * Permite cargar y modificar Asistencias/Faltas y Sanciones únicamente sobre los alumnos
 * inscriptos en la asignatura, curso y división asignados al profesor, buscar por DNI o Fecha (calendario)
 * con botón Buscar y orden ASC, y descargar Todo o por Criterio en formato PDF.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Edit3,
  FileText,
  Loader2,
  Plus,
  RotateCcw,
  Search,
} from 'lucide-react';
import { IRegistroAcademico, IUser, GravedadSancion } from '../types.js';
import { Modal } from './Modal.js';
import { ComboBox } from './ComboBox.js';
import {
  exportarFaltasSancionesDocenteAPdf,
  FaltaSancionPdfRow,
} from '../utils/pdfFaltasSancionesDocente.js';
import { validarRangoFechas } from '../utils/dateRangeFilter.js';
import {
  TIPOLOGIAS_ASISTENCIA_RN02,
  TipologiaAsistenciaRN02,
  formatearNumeroDecimalAr,
  formatearPesoFaltaAr,
  redondearDosDecimales,
  resolverPesoYTipologiaAsistencia,
  sugerirTardanzaPorHorario,
} from '../utils/inasistenciasRn02.js';
import {
  NIVELES_GRAVEDAD_RN03,
  obtenerPesoSancionRN03,
  resolverGravedadSancionRN03,
} from '../utils/sancionesRn03.js';
import { DIRECTOR_NOTIF_EVENT } from './DirectorNotificacionesBell.js';

interface AlumnoAsignatura {
  id: string;
  nombre: string;
  apellido: string;
  dni: string;
  legajo?: string;
  curso?: string;
  division?: string;
}

interface MateriaDocenteItem {
  materia_id: string;
  nombre_materia: string;
  seccion_id?: string | null;
  seccion: string;
  curso: string;
  alumnos: AlumnoAsignatura[];
}

interface DocenteRegistrosSancionesPanelProps {
  usuario: IUser | null;
}

const CONCEPTOS_ASISTENCIA_RN02 = TIPOLOGIAS_ASISTENCIA_RN02;

function extraerFechaIso(fechaRaw?: string): string {
  if (!fechaRaw) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(fechaRaw)) {
    return fechaRaw.slice(0, 10);
  }
  const d = new Date(fechaRaw);
  return isNaN(d.getTime()) ? '' : d.toISOString().split('T')[0];
}

function formatearFechaAr(fechaRaw?: string): string {
  const iso = extraerFechaIso(fechaRaw);
  if (!iso) return '-';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

export const DocenteRegistrosSancionesPanel: React.FC<DocenteRegistrosSancionesPanelProps> = ({
  usuario,
}) => {
  // Materias del docente y alumnos estrictamente inscriptos en su curso/división
  const [materiasDocente, setMateriasDocente] = useState<MateriaDocenteItem[]>([]);
  const [registros, setRegistros] = useState<IRegistroAcademico[]>([]);
  const [cargando, setCargando] = useState(true);
  const [buscando, setBuscando] = useState(false);
  const [descargandoPdf, setDescargandoPdf] = useState<'todo' | 'filtrado' | null>(null);

  // Filtros de búsqueda (DNI, Fecha Desde / Hasta + Tipo)
  const [dniFiltro, setDniFiltro] = useState('');
  const [fechaDesde, setFechaDesde] = useState('');
  const [fechaHasta, setFechaHasta] = useState('');
  const [tipoFiltro, setTipoFiltro] = useState<'todos' | 'inasistencia' | 'sancion'>('todos');
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [feedbackExito, setFeedbackExito] = useState<string | null>(null);

  const fechaDesdeRef = useRef<HTMLInputElement | null>(null);
  const fechaHastaRef = useRef<HTMLInputElement | null>(null);
  const fechaModalRef = useRef<HTMLInputElement | null>(null);

  // Modal Crear / Modificar Asistencia o Sanción
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modoEdicion, setModoEdicion] = useState(false);
  const [registroEditandoId, setRegistroEditandoId] = useState<string | null>(null);
  const [tipoModal, setTipoModal] = useState<'inasistencia' | 'sancion'>('inasistencia');
  const [materiaIdModal, setMateriaIdModal] = useState('');
  const [alumnoIdModal, setAlumnoIdModal] = useState('');
  const [valorModal, setValorModal] = useState('Inasistencia injustificada');
  const [articuloAECModal, setArticuloAECModal] = useState('');
  const [descargoAlumnoModal, setDescargoAlumnoModal] = useState('');
  const [horarioRegistroModal, setHorarioRegistroModal] = useState('');
  const [fechaModal, setFechaModal] = useState(() => new Date().toISOString().split('T')[0]);
  const [observacionModal, setObservacionModal] = useState('');
  const [errorModal, setErrorModal] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  const abrirCalendario = (ref: React.RefObject<HTMLInputElement | null>) => {
    const input = ref.current as (HTMLInputElement & { showPicker?: () => void }) | null;
    if (input) {
      input.focus();
      try {
        input.showPicker?.();
      } catch {
        // Fallback nativo
      }
    }
  };

  // Cargar materias asignadas al docente con sus alumnos del curso y división correspondientes
  const cargarMisMaterias = useCallback(async () => {
    const token = localStorage.getItem('token');
    try {
      const res = await fetch('/api/docentes/mis-materias', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data: MateriaDocenteItem[] = await res.json();
        setMateriasDocente(Array.isArray(data) ? data : []);
      }
    } catch (err) {
      console.error('Error al cargar materias del docente:', err);
    }
  }, []);

  // Consultar faltas y sanciones del docente (orden ASC)
  const consultarRegistros = useCallback(
    async (criterios?: {
      dni?: string;
      fechaDesde?: string;
      fechaHasta?: string;
      tipo?: 'todos' | 'inasistencia' | 'sancion';
    }) => {
      const dniVal = (criterios?.dni ?? dniFiltro).replace(/\D/g, '').trim();
      const desdeVal = (criterios?.fechaDesde ?? fechaDesde).trim();
      const hastaVal = (criterios?.fechaHasta ?? fechaHasta).trim();
      const tipoVal = criterios?.tipo ?? tipoFiltro;

      const errFecha = validarRangoFechas(desdeVal, hastaVal);
      if (errFecha) {
        setErrorBanner(errFecha);
        return;
      }

      setBuscando(true);
      setErrorBanner(null);
      try {
        const token = localStorage.getItem('token');
        const params = new URLSearchParams();
        params.append('soloMisMaterias', 'true');
        params.append('orden', 'asc');
        if (tipoVal === 'todos') {
          params.append('tipos', 'inasistencia,sancion');
        } else {
          params.append('tipos', tipoVal);
        }
        if (dniVal) params.append('dni', dniVal);
        if (desdeVal) params.append('fechaDesde', desdeVal);
        if (hastaVal) params.append('fechaHasta', hastaVal);

        const res = await fetch(`/api/registros?${params.toString()}`, {
          headers: { Authorization: `Bearer ${token}` },
        });

        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.error || 'No se pudieron consultar los registros de faltas y sanciones.');
        }

        const data: IRegistroAcademico[] = await res.json();
        setRegistros(Array.isArray(data) ? data : []);
      } catch (err: any) {
        setErrorBanner(err.message || 'Error al consultar registros.');
      } finally {
        setCargando(false);
        setBuscando(false);
      }
    },
    [dniFiltro, fechaDesde, fechaHasta, tipoFiltro]
  );

  useEffect(() => {
    cargarMisMaterias();
    consultarRegistros({ dni: '', fechaDesde: '', fechaHasta: '', tipo: 'todos' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Orden ASC garantizado en cliente (Fecha ASC, luego DNI ASC)
  const registrosOrdenadosAsc = useMemo(() => {
    const copia = [...registros];
    copia.sort((a, b) => {
      const fa = extraerFechaIso(a.fecha);
      const fb = extraerFechaIso(b.fecha);
      if (fa !== fb) return fa.localeCompare(fb);
      const aluA = typeof a.alumno_id === 'object' ? a.alumno_id : null;
      const aluB = typeof b.alumno_id === 'object' ? b.alumno_id : null;
      const dniA = String(aluA?.dni || '');
      const dniB = String(aluB?.dni || '');
      return dniA.localeCompare(dniB);
    });
    return copia;
  }, [registros]);

  // Alumnos permitidos según la asignatura seleccionada en el modal (estrictamente su curso y división)
  const materiaSeleccionadaModal = useMemo(
    () => materiasDocente.find((m) => String(m.materia_id) === String(materiaIdModal)) || null,
    [materiasDocente, materiaIdModal]
  );

  const alumnosPermitidosModal = useMemo(
    () => materiaSeleccionadaModal?.alumnos || [],
    [materiaSeleccionadaModal]
  );

  // Abrir Modal para Cargar Asistencia o Cargar Sanción
  const handleOpenCrear = (tipoInicial: 'inasistencia' | 'sancion') => {
    setErrorBanner(null);
    setFeedbackExito(null);
    setErrorModal(null);
    setModoEdicion(false);
    setRegistroEditandoId(null);
    setTipoModal(tipoInicial);

    const primeraMat = materiasDocente[0] || null;
    setMateriaIdModal(primeraMat ? String(primeraMat.materia_id) : '');
    setAlumnoIdModal(primeraMat?.alumnos?.[0] ? String(primeraMat.alumnos[0].id) : '');
    setValorModal(
      tipoInicial === 'inasistencia'
        ? 'Inasistencia injustificada'
        : 'Observación / Llamado de atención'
    );
    setArticuloAECModal('');
    setDescargoAlumnoModal('');
    setHorarioRegistroModal('');
    setFechaModal(new Date().toISOString().split('T')[0]);
    setObservacionModal('');
    setIsModalOpen(true);
  };

  // Abrir Modal para Modificar un registro existente
  const handleOpenEditar = (reg: IRegistroAcademico) => {
    const aluObj = typeof reg.alumno_id === 'object' ? reg.alumno_id : null;
    const matObj = typeof reg.materia_id === 'object' ? reg.materia_id : null;
    const tipoReg = reg.tipo === 'sancion' ? 'sancion' : 'inasistencia';

    setErrorBanner(null);
    setFeedbackExito(null);
    setErrorModal(null);
    setModoEdicion(true);
    setRegistroEditandoId(reg._id);
    setTipoModal(tipoReg);
    setMateriaIdModal(matObj?._id ? String(matObj._id) : String(reg.materia_id));
    setAlumnoIdModal(aluObj?._id ? String(aluObj._id) : String(reg.alumno_id));
    if (tipoReg === 'inasistencia') {
      const rn02 = resolverPesoYTipologiaAsistencia({
        tipologiaAsistencia: reg.tipologiaAsistencia,
        valor: reg.valor,
        peso_falta: reg.peso_falta,
        horarioRegistro: reg.horarioRegistro,
        observacion: reg.observacion,
      });
      setValorModal(rn02.tipologia);
      setHorarioRegistroModal(reg.horarioRegistro || '');
      setArticuloAECModal('');
      setDescargoAlumnoModal('');
    } else {
      const cfgSanc = resolverGravedadSancionRN03(reg.gravedad, reg.valor);
      setValorModal(cfgSanc.gravedad);
      setArticuloAECModal(reg.articuloAEC || '');
      setDescargoAlumnoModal(reg.descargoAlumno || '');
      setHorarioRegistroModal('');
    }
    setFechaModal(extraerFechaIso(reg.fecha) || new Date().toISOString().split('T')[0]);
    setObservacionModal(reg.observacion || '');
    setIsModalOpen(true);
  };

  // Cambio de asignatura en modal: reinicia alumno para exigir selección válida del curso y división
  const handleCambioMateriaModal = (nuevaMateriaId: string) => {
    setMateriaIdModal(nuevaMateriaId);
    const mat = materiasDocente.find((m) => String(m.materia_id) === String(nuevaMateriaId));
    setAlumnoIdModal(mat?.alumnos?.[0] ? String(mat.alumnos[0].id) : '');
  };

  // Guardar (Crear o Modificar)
  const handleGuardarModal = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorModal(null);

    if (!materiaIdModal) {
      setErrorModal('Debe seleccionar una de sus asignaturas.');
      return;
    }
    if (!alumnoIdModal) {
      setErrorModal(
        'Debe seleccionar un estudiante inscripto en el curso y división de la asignatura.'
      );
      return;
    }
    if (!valorModal.trim()) {
      setErrorModal('Debe indicar el concepto o estado.');
      return;
    }
    if (!fechaModal) {
      setErrorModal('Debe seleccionar una fecha.');
      return;
    }

    // Validación adicional en cliente: el alumno debe pertenecer a la materia seleccionada
    const pertenece = alumnosPermitidosModal.some(
      (a) => String(a.id) === String(alumnoIdModal)
    );
    if (!pertenece && !modoEdicion) {
      setErrorModal(
        'El estudiante seleccionado no pertenece al curso y división de la asignatura.'
      );
      return;
    }

    setGuardando(true);
    try {
      const token = localStorage.getItem('token');
      const headers = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      };

      const cfgInas =
        tipoModal === 'inasistencia'
          ? CONCEPTOS_ASISTENCIA_RN02.find((t) => t.tipologia === valorModal) ||
            CONCEPTOS_ASISTENCIA_RN02[4]
          : null;

      const cfgSanc =
        tipoModal === 'sancion' ? resolverGravedadSancionRN03(valorModal) : null;

      const payload: Record<string, any> = {
        alumno_id: alumnoIdModal,
        materia_id: materiaIdModal,
        tipo: tipoModal,
        valor: cfgInas ? cfgInas.tipologia : cfgSanc ? cfgSanc.gravedad : valorModal.trim(),
        tipologiaAsistencia: cfgInas ? cfgInas.tipologia : undefined,
        peso_falta: cfgInas ? cfgInas.peso : undefined,
        horarioRegistro: tipoModal === 'inasistencia' ? horarioRegistroModal.trim() : undefined,
        fecha: fechaModal,
        observacion: observacionModal.trim(),
      };

      if (cfgSanc) {
        payload.gravedad = cfgSanc.gravedad;
        payload.articuloAEC = articuloAECModal.trim();
        payload.descargoAlumno = descargoAlumnoModal.trim();
      }

      const url =
        modoEdicion && registroEditandoId
          ? `/api/registros/${registroEditandoId}`
          : '/api/registros';
      const method = modoEdicion && registroEditandoId ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers,
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorModal(data.error || 'No se pudo guardar el registro.');
        return;
      }

      setIsModalOpen(false);
      setFeedbackExito(
        modoEdicion
          ? 'Registro actualizado correctamente y sincronizado en el legajo del alumno.'
          : tipoModal === 'inasistencia'
          ? 'Asistencia / falta registrada correctamente en el legajo del alumno.'
          : cfgSanc?.cambiaEstadoACondicional
          ? 'Sanción grave registrada: estado de convivencia pasado a "Condicional" y alerta enviada al Panel Directivo.'
          : 'Incidencia disciplinaria registrada correctamente en el legajo del alumno.'
      );
      await consultarRegistros();
      window.dispatchEvent(new Event(DIRECTOR_NOTIF_EVENT));
    } catch {
      setErrorModal('No se pudo conectar con el servidor.');
    } finally {
      setGuardando(false);
    }
  };

  // Buscar con criterios
  const handleBuscar = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedbackExito(null);
    consultarRegistros({ dni: dniFiltro, fechaDesde, fechaHasta, tipo: tipoFiltro });
  };

  // Limpiar criterios y restaurar listado ASC
  const handleLimpiar = () => {
    setDniFiltro('');
    setFechaDesde('');
    setFechaHasta('');
    setTipoFiltro('todos');
    setErrorBanner(null);
    setFeedbackExito(null);
    consultarRegistros({ dni: '', fechaDesde: '', fechaHasta: '', tipo: 'todos' });
  };

  // Formatear filas para PDF
  const mapearParaPdf = (lista: IRegistroAcademico[]): FaltaSancionPdfRow[] => {
    const ordenada = [...lista].sort((a, b) => {
      const fa = extraerFechaIso(a.fecha);
      const fb = extraerFechaIso(b.fecha);
      if (fa !== fb) return fa.localeCompare(fb);
      const aluA = typeof a.alumno_id === 'object' ? a.alumno_id : null;
      const aluB = typeof b.alumno_id === 'object' ? b.alumno_id : null;
      return String(aluA?.dni || '').localeCompare(String(aluB?.dni || ''));
    });

    return ordenada.map((r) => {
      const aluObj = typeof r.alumno_id === 'object' ? r.alumno_id : null;
      const matObj = typeof r.materia_id === 'object' ? r.materia_id : null;
      const secObj = matObj && typeof matObj.seccion_id === 'object' ? matObj.seccion_id : null;
      const curObj = secObj && typeof secObj.curso_id === 'object' ? secObj.curso_id : null;

      const cursoDivision =
        curObj?.nombre_curso && secObj?.nombre_seccion
          ? `${curObj.nombre_curso} - ${secObj.nombre_seccion}`
          : secObj?.nombre_seccion || 'Sin asignar';

      const cfgSancPdf =
        r.tipo === 'sancion' ? resolverGravedadSancionRN03(r.gravedad, r.valor) : null;

      return {
        fecha: formatearFechaAr(r.fecha),
        dni: aluObj?.dni || '-',
        apellidoNombre: aluObj ? `${aluObj.apellido}, ${aluObj.nombre}` : 'N/A',
        cursoDivision,
        asignatura: matObj?.nombre_materia || '-',
        tipo: r.tipo === 'sancion' ? 'Sanción (RN-03)' : 'Asistencia / Falta',
        valor: cfgSancPdf
          ? `Nivel ${cfgSancPdf.nivel} · ${cfgSancPdf.gravedad}${cfgSancPdf.computaNumericamente ? '' : ' (0 comp.)'}`
          : r.valor || '-',
        observacion: r.observacion || '-',
      };
    });
  };

  // Descargar Todo en formato PDF
  const handleDescargarTodoPdf = async () => {
    setDescargandoPdf('todo');
    setErrorBanner(null);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(
        '/api/registros?soloMisMaterias=true&tipos=inasistencia,sancion&orden=asc',
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'No se pudieron obtener los registros para descargar.');
      }
      const data: IRegistroAcademico[] = await res.json();
      if (!Array.isArray(data) || data.length === 0) {
        setErrorBanner('No hay registros de asistencias, faltas o sanciones para descargar en PDF.');
        return;
      }

      exportarFaltasSancionesDocenteAPdf({
        registros: mapearParaPdf(data),
        esDescargaTotal: true,
        docenteNombre: usuario ? `${usuario.apellido}, ${usuario.nombre}` : '',
        docenteDni: usuario?.dni || '',
      });
    } catch (err: any) {
      setErrorBanner(err.message || 'Error al generar el PDF completo.');
    } finally {
      setDescargandoPdf(null);
    }
  };

  // Descargar según un criterio en formato PDF
  const handleDescargarFiltradoPdf = async () => {
    const dniLimpio = dniFiltro.replace(/\D/g, '').trim();
    const desdeLimpia = fechaDesde.trim();
    const hastaLimpia = fechaHasta.trim();

    const errFecha = validarRangoFechas(desdeLimpia, hastaLimpia);
    if (errFecha) {
      setErrorBanner(errFecha);
      return;
    }

    const hayCriterio = Boolean(dniLimpio || desdeLimpia || hastaLimpia || tipoFiltro !== 'todos');

    if (!hayCriterio) {
      setErrorBanner(
        'Para usar "Descargar", ingrese al menos un criterio de búsqueda (DNI, Fecha Desde/Hasta o Tipo) o utilice "Descargar Todo".'
      );
      return;
    }

    setDescargandoPdf('filtrado');
    setErrorBanner(null);
    try {
      const token = localStorage.getItem('token');
      const params = new URLSearchParams();
      params.append('soloMisMaterias', 'true');
      params.append('orden', 'asc');
      params.append('tipos', tipoFiltro === 'todos' ? 'inasistencia,sancion' : tipoFiltro);
      if (dniLimpio) params.append('dni', dniLimpio);
      if (desdeLimpia) params.append('fechaDesde', desdeLimpia);
      if (hastaLimpia) params.append('fechaHasta', hastaLimpia);

      const res = await fetch(`/api/registros?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'No se pudieron obtener los registros filtrados.');
      }
      const data: IRegistroAcademico[] = await res.json();
      if (!Array.isArray(data) || data.length === 0) {
        setErrorBanner('No se encontraron faltas o sanciones coincidentes con el criterio ingresado para descargar en PDF.');
        return;
      }

      const criteriosTexto: string[] = [];
      if (dniLimpio) criteriosTexto.push(`DNI: ${dniLimpio}`);
      if (desdeLimpia) criteriosTexto.push(`Desde: ${formatearFechaAr(desdeLimpia)}`);
      if (hastaLimpia) criteriosTexto.push(`Hasta: ${formatearFechaAr(hastaLimpia)}`);
      if (tipoFiltro !== 'todos') {
        criteriosTexto.push(`Tipo: ${tipoFiltro === 'sancion' ? 'Sanciones' : 'Asistencias / Faltas'}`);
      }

      exportarFaltasSancionesDocenteAPdf({
        registros: mapearParaPdf(data),
        esDescargaTotal: false,
        docenteNombre: usuario ? `${usuario.apellido}, ${usuario.nombre}` : '',
        docenteDni: usuario?.dni || '',
        criteriosTexto,
      });
    } catch (err: any) {
      setErrorBanner(err.message || 'Error al generar el PDF filtrado.');
    } finally {
      setDescargandoPdf(null);
    }
  };

  // Estadísticas rápidas visibles (computadas según pesos RN-02)
  const totalFaltas = useMemo(
    () =>
      redondearDosDecimales(
        registrosOrdenadosAsc
          .filter((r) => r.tipo === 'inasistencia')
          .reduce((acc, r) => {
            const rn02 = resolverPesoYTipologiaAsistencia({
              tipologiaAsistencia: r.tipologiaAsistencia,
              valor: r.valor,
              peso_falta: r.peso_falta,
              horarioRegistro: r.horarioRegistro,
              observacion: r.observacion,
            });
            return acc + rn02.peso;
          }, 0)
      ),
    [registrosOrdenadosAsc]
  );

  const totalPresentes = useMemo(
    () =>
      registrosOrdenadosAsc.filter((r) => {
        if (r.tipo !== 'inasistencia') return false;
        const rn02 = resolverPesoYTipologiaAsistencia({
          tipologiaAsistencia: r.tipologiaAsistencia,
          valor: r.valor,
          peso_falta: r.peso_falta,
          horarioRegistro: r.horarioRegistro,
          observacion: r.observacion,
        });
        return rn02.estadoBase === 'Presente';
      }).length,
    [registrosOrdenadosAsc]
  );

  const totalSanciones = useMemo(
    () =>
      redondearDosDecimales(
        registrosOrdenadosAsc
          .filter((r) => r.tipo === 'sancion')
          .reduce(
            (acc, r) =>
              acc +
              obtenerPesoSancionRN03({
                gravedad: r.gravedad,
                valor: r.valor,
                pesoSancion: r.pesoSancion,
              }),
            0
          )
      ),
    [registrosOrdenadosAsc]
  );

  const totalActasSancion = useMemo(
    () => registrosOrdenadosAsc.filter((r) => r.tipo === 'sancion').length,
    [registrosOrdenadosAsc]
  );

  return (
    <div className="p-6 md:p-8 max-w-7xl mx-auto font-sans space-y-6">
      {/* Cabecera Institucional + Acciones de Carga (igual flujo que No Docente para Asistencias y Sanciones) */}
      <section className="bg-white rounded-xl border border-slate-200/80 shadow-xs p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg md:text-xl font-bold text-[#1b2a4a]">
              Asistencias, Faltas y Sanciones por Asignatura
            </h2>
            {materiasDocente.length > 0 && (
              <span className="px-2.5 py-0.5 rounded-md bg-indigo-50 text-indigo-800 border border-indigo-200 text-xs font-bold">
                {materiasDocente
                  .map((m) => `${m.nombre_materia} (${m.curso} ${m.seccion})`)
                  .join(' • ')}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500">
            Carga y modifica asistencias, faltas y sanciones únicamente para los alumnos inscriptos en tu asignatura, curso y división. Todos los cambios impactan en el boletín y registro del alumno.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => handleOpenCrear('inasistencia')}
            disabled={materiasDocente.length === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#1d3557] hover:bg-[#152741] text-white text-xs font-bold shadow-xs transition-colors cursor-pointer disabled:opacity-50"
          >
            <ClipboardCheck className="w-4 h-4" />
            <span>+ Cargar Asistencia</span>
          </button>

          <button
            type="button"
            onClick={() => handleOpenCrear('sancion')}
            disabled={materiasDocente.length === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer disabled:opacity-50"
          >
            <AlertTriangle className="w-4 h-4" />
            <span>+ Cargar Sanción</span>
          </button>
        </div>
      </section>

      {/* Resumen Rápido */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-xl border border-slate-200/80 p-4 flex items-center justify-between shadow-xs">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Asistencias (Presente)
            </p>
            <p className="text-2xl font-extrabold text-emerald-700 mt-0.5">{totalPresentes}</p>
          </div>
          <div className="w-10 h-10 rounded-lg bg-[#d1e7dd] text-[#0f5132] flex items-center justify-center">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200/80 p-4 flex items-center justify-between shadow-xs">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Cómputo Faltas / Tardanzas (RN-02)
            </p>
            <p className="text-2xl font-extrabold text-amber-700 mt-0.5 tabular-nums">
              {formatearNumeroDecimalAr(totalFaltas)}
            </p>
          </div>
          <div className="w-10 h-10 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center">
            <ClipboardCheck className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200/80 p-4 flex items-center justify-between shadow-xs">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Sanciones Computadas (RN-03)
            </p>
            <p className="text-2xl font-extrabold text-rose-700 mt-0.5 tabular-nums">
              {formatearNumeroDecimalAr(totalSanciones)}
            </p>
            <span className="text-[10px] text-slate-500 tabular-nums">
              de {totalActasSancion} {totalActasSancion === 1 ? 'incidencia' : 'incidencias'} AEC
            </span>
          </div>
          <div className="w-10 h-10 rounded-lg bg-[#f8d7da] text-[#842029] flex items-center justify-center">
            <AlertTriangle className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Buscador por DNI o Fecha (Calendario) + Descargas PDF + Botón Buscar */}
      <section className="bg-white rounded-xl border border-slate-200/80 shadow-xs overflow-hidden">
        <form onSubmit={handleBuscar} className="p-6 border-b border-slate-200 space-y-4 bg-slate-50/50">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Búsqueda por DNI */}
            <div>
              <label htmlFor="rs-dni" className="block text-xs font-bold text-slate-600 mb-1.5">
                Buscar por DNI del Alumno
              </label>
              <input
                id="rs-dni"
                type="text"
                inputMode="numeric"
                value={dniFiltro}
                onChange={(e) => setDniFiltro(e.target.value)}
                placeholder="Ej: 48123456"
                className="w-full text-xs px-3 py-2.5 rounded-lg border border-slate-300 bg-white text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              />
            </div>

            {/* Fecha Desde */}
            <div>
              <label htmlFor="rs-fecha-desde" className="block text-xs font-bold text-slate-600 mb-1.5">
                Fecha Desde
              </label>
              <div className="relative" onClick={() => abrirCalendario(fechaDesdeRef)}>
                <Calendar className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={fechaDesdeRef}
                  id="rs-fecha-desde"
                  type="date"
                  value={fechaDesde}
                  max={fechaHasta || undefined}
                  onChange={(e) => {
                    const val = e.target.value;
                    setFechaDesde(val);
                    setErrorBanner(validarRangoFechas(val, fechaHasta));
                  }}
                  className="w-full text-xs pl-9 pr-3 py-2.5 rounded-lg border border-slate-300 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 cursor-pointer"
                />
              </div>
            </div>

            {/* Fecha Hasta */}
            <div>
              <label htmlFor="rs-fecha-hasta" className="block text-xs font-bold text-slate-600 mb-1.5">
                Fecha Hasta
              </label>
              <div className="relative" onClick={() => abrirCalendario(fechaHastaRef)}>
                <Calendar className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={fechaHastaRef}
                  id="rs-fecha-hasta"
                  type="date"
                  value={fechaHasta}
                  min={fechaDesde || undefined}
                  onChange={(e) => {
                    const val = e.target.value;
                    setFechaHasta(val);
                    setErrorBanner(validarRangoFechas(fechaDesde, val));
                  }}
                  className="w-full text-xs pl-9 pr-3 py-2.5 rounded-lg border border-slate-300 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 cursor-pointer"
                />
              </div>
            </div>

            {/* Tipo */}
            <div>
              <label htmlFor="rs-tipo" className="block text-xs font-bold text-slate-600 mb-1.5">
                Tipo de Registro
              </label>
              <ComboBox
                id="rs-tipo"
                value={tipoFiltro}
                onChange={(e) => setTipoFiltro(e.target.value as 'todos' | 'inasistencia' | 'sancion')}
                placeholder="Buscar tipo..."
                className="w-full text-xs px-3 py-2.5 rounded-lg border border-slate-300 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              >
                <option value="todos">Todos (Faltas y Sanciones)</option>
                <option value="inasistencia">Asistencias / Faltas</option>
                <option value="sancion">Sanciones</option>
              </ComboBox>
            </div>
          </div>

          {errorBanner && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorBanner}</span>
            </div>
          )}

          {feedbackExito && (
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{feedbackExito}</span>
            </div>
          )}

          {/* Barra de botones: Descargar Todo PDF, Descargar criterio PDF, Limpiar y Buscar */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-slate-200/70">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleDescargarTodoPdf}
                disabled={buscando || descargandoPdf !== null}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer disabled:opacity-60"
              >
                {descargandoPdf === 'todo' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <FileText className="w-3.5 h-3.5" />
                )}
                <span>{descargandoPdf === 'todo' ? 'Generando PDF...' : 'Descargar Todo'}</span>
              </button>

              <button
                type="button"
                onClick={handleDescargarFiltradoPdf}
                disabled={buscando || descargandoPdf !== null}
                title="Descargar en PDF según los criterios ingresados (DNI, Fecha o Tipo)"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1d3557] hover:bg-[#152741] text-white text-xs font-bold shadow-xs transition-colors cursor-pointer disabled:opacity-60"
              >
                {descargandoPdf === 'filtrado' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                <span>{descargandoPdf === 'filtrado' ? 'Generando PDF...' : 'Descargar'}</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleLimpiar}
                disabled={buscando}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Limpiar</span>
              </button>

              <button
                type="submit"
                disabled={buscando}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer disabled:opacity-60"
              >
                {buscando ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Search className="w-3.5 h-3.5" />
                )}
                <span>{buscando ? 'Buscando...' : 'Buscar'}</span>
              </button>
            </div>
          </div>
        </form>

        {/* Encabezado de tabla */}
        <div className="px-6 py-3 bg-white border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-500">
            Registros de faltas y sanciones ordenados de forma <strong>ASC</strong> (por Fecha y DNI).
          </span>
          <span className="px-2.5 py-1 rounded-md bg-slate-100 text-slate-700 border border-slate-200 text-xs font-bold">
            {registrosOrdenadosAsc.length}{' '}
            {registrosOrdenadosAsc.length === 1 ? 'registro' : 'registros'}
          </span>
        </div>

        {/* Tabla de Resultados */}
        <div className="overflow-x-auto">
          {cargando ? (
            <div className="py-12 text-center text-slate-400 text-sm">
              Cargando asistencias, faltas y sanciones...
            </div>
          ) : registrosOrdenadosAsc.length === 0 ? (
            <div className="py-12 text-center text-slate-400 text-sm">
              No se encontraron registros de faltas o sanciones para los criterios seleccionados.
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-100 text-slate-600 font-bold uppercase tracking-wider border-b border-slate-200">
                  <th className="py-3.5 px-4">Fecha (ASC)</th>
                  <th className="py-3.5 px-4">DNI</th>
                  <th className="py-3.5 px-4">Alumno</th>
                  <th className="py-3.5 px-4">Curso y División</th>
                  <th className="py-3.5 px-4">Asignatura</th>
                  <th className="py-3.5 px-4">Tipo</th>
                  <th className="py-3.5 px-4">Concepto / Valor</th>
                  <th className="py-3.5 px-4">Observación</th>
                  <th className="py-3.5 px-4 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {registrosOrdenadosAsc.map((r) => {
                  const aluObj = typeof r.alumno_id === 'object' ? r.alumno_id : null;
                  const matObj = typeof r.materia_id === 'object' ? r.materia_id : null;
                  const secObj = matObj && typeof matObj.seccion_id === 'object' ? matObj.seccion_id : null;
                  const curObj = secObj && typeof secObj.curso_id === 'object' ? secObj.curso_id : null;
                  const cursoDivision =
                    curObj?.nombre_curso && secObj?.nombre_seccion
                      ? `${curObj.nombre_curso} - ${secObj.nombre_seccion}`
                      : secObj?.nombre_seccion || 'Sin asignar';

                  const esSancion = r.tipo === 'sancion';
                  const rn02Row = !esSancion
                    ? resolverPesoYTipologiaAsistencia({
                        tipologiaAsistencia: r.tipologiaAsistencia,
                        valor: r.valor,
                        peso_falta: r.peso_falta,
                        horarioRegistro: r.horarioRegistro,
                        observacion: r.observacion,
                      })
                    : null;
                  const esPresente = rn02Row?.estadoBase === 'Presente';
                  const esTardanza = rn02Row?.estadoBase === 'Tardanza';

                  return (
                    <tr key={r._id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3.5 px-4 font-mono font-semibold text-slate-700 whitespace-nowrap">
                        {formatearFechaAr(r.fecha)}
                        {!esSancion && r.horarioRegistro && (
                          <span className="block text-[10px] text-slate-400">
                            {r.horarioRegistro} hs
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-slate-600 whitespace-nowrap">
                        {aluObj?.dni || '-'}
                      </td>
                      <td className="py-3.5 px-4 font-bold text-[#1b2a4a] whitespace-nowrap">
                        {aluObj ? `${aluObj.apellido}, ${aluObj.nombre}` : 'N/A'}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span className="inline-block px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold border border-slate-200">
                          {cursoDivision}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 font-medium text-slate-800 whitespace-nowrap">
                        {matObj?.nombre_materia || '-'}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-[11px] font-bold border ${
                            esSancion
                              ? 'bg-[#f8d7da] text-[#842029] border-[#f5c2c7]'
                              : esPresente
                              ? 'bg-[#d1e7dd] text-[#0f5132] border-[#badbcc]'
                              : esTardanza
                              ? 'bg-amber-50 text-amber-800 border-amber-300'
                              : 'bg-[#f8d7da] text-[#842029] border-[#f5c2c7]'
                          }`}
                        >
                          {esSancion
                            ? 'Sanción'
                            : esPresente
                            ? 'Regular (Asistencia)'
                            : esTardanza
                            ? 'Preventivo (Tardanza)'
                            : 'Falta Computada'}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 font-bold text-slate-900 whitespace-nowrap">
                        {esSancion ? (
                          (() => {
                            const cfgSanc = resolverGravedadSancionRN03(r.gravedad, r.valor);
                            return (
                              <div>
                                <span
                                  className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold border ${cfgSanc.badgeClass}`}
                                >
                                  Nivel {cfgSanc.nivel} · {cfgSanc.gravedad}
                                </span>
                                <span className="block text-[10px] font-normal text-slate-500 mt-0.5 tabular-nums">
                                  {cfgSanc.computaNumericamente
                                    ? `Computa ${obtenerPesoSancionRN03(r)} sanc.`
                                    : 'Preventiva (sin cómputo numérico)'}
                                  {cfgSanc.cambiaEstadoACondicional
                                    ? ' · Condicional · Gabinete + Firma Tutor'
                                    : ''}
                                </span>
                              </div>
                            );
                          })()
                        ) : (
                          <div>
                            <span>{rn02Row?.tipologia}</span>
                            <span className="block text-[10px] font-mono tabular-nums font-normal text-slate-500">
                              Peso RN-02: {formatearPesoFaltaAr(rn02Row?.peso ?? 0)}
                            </span>
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-slate-600 max-w-xs truncate">
                        {r.observacion || <span className="italic text-slate-400">Sin observaciones</span>}
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleOpenEditar(r)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#e9ecef] hover:bg-slate-300 text-slate-800 font-semibold text-xs rounded-md transition-colors cursor-pointer border border-slate-300"
                          >
                            <Edit3 className="w-3 h-3" />
                            <span>Editar</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </section>

      {/* Modal Cargar / Modificar Asistencia o Sanción */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={
          modoEdicion
            ? tipoModal === 'sancion'
              ? 'Modificar Sanción Disciplinaria'
              : 'Modificar Registro de Asistencia / Falta'
            : tipoModal === 'sancion'
            ? 'Cargar Nueva Sanción Disciplinaria'
            : 'Cargar Registro de Asistencia / Falta'
        }
      >
        <form onSubmit={handleGuardarModal} className="space-y-4">
          {errorModal && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorModal}</span>
            </div>
          )}

          {/* Tipo */}
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">
              Tipo de Registro
            </label>
            <ComboBox
              value={tipoModal}
              onChange={(e) => {
                const nuevo = e.target.value as 'inasistencia' | 'sancion';
                setTipoModal(nuevo);
                setValorModal(
                  nuevo === 'inasistencia'
                    ? 'Inasistencia injustificada'
                    : 'Observación / Llamado de atención'
                );
              }}
              placeholder="Buscar tipo..."
              className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
            >
              <option value="inasistencia">Asistencia / Inasistencia (RN-02)</option>
              <option value="sancion">Sanción Disciplinaria (RN-03 · AEC)</option>
            </ComboBox>
          </div>

          {/* Asignatura (Curso y División) */}
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">
              Asignatura (Curso y División)
            </label>
            <ComboBox
              value={materiaIdModal}
              onChange={(e) => handleCambioMateriaModal(e.target.value)}
              disabled={modoEdicion}
              placeholder="Buscar asignatura..."
              className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20 disabled:bg-slate-100 disabled:text-slate-600"
              required
            >
              <option value="">Seleccione asignatura...</option>
              {materiasDocente.map((m) => (
                <option key={m.materia_id} value={m.materia_id}>
                  {m.nombre_materia} — {m.curso} ({m.seccion})
                </option>
              ))}
            </ComboBox>
          </div>

          {/* Alumno (estrictamente filtrado al curso y división de la asignatura) */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide">
                Estudiante del Curso y División
              </label>
              {materiaSeleccionadaModal && (
                <span className="text-[11px] font-semibold text-indigo-700">
                  {alumnosPermitidosModal.length} inscripto(s) en {materiaSeleccionadaModal.curso}{' '}
                  {materiaSeleccionadaModal.seccion}
                </span>
              )}
            </div>
            <ComboBox
              value={alumnoIdModal}
              onChange={(e) => setAlumnoIdModal(e.target.value)}
              disabled={modoEdicion || alumnosPermitidosModal.length === 0}
              placeholder="Buscar estudiante por apellido, nombre o DNI..."
              className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20 disabled:bg-slate-100 disabled:text-slate-600"
              required
            >
              {alumnosPermitidosModal.length === 0 ? (
                <option value="">Sin alumnos inscriptos en este curso y división</option>
              ) : (
                <>
                  <option value="">Seleccione estudiante...</option>
                  {alumnosPermitidosModal.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.apellido}, {a.nombre} (DNI: {a.dni})
                    </option>
                  ))}
                </>
              )}
            </ComboBox>
          </div>

          {tipoModal === 'inasistencia' ? (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">
                    Tipología Reglamentaria (RN-02)
                  </label>
                  <ComboBox
                    value={
                      CONCEPTOS_ASISTENCIA_RN02.some((c) => c.tipologia === valorModal)
                        ? valorModal
                        : 'Inasistencia injustificada'
                    }
                    onChange={(e) => setValorModal(e.target.value as TipologiaAsistenciaRN02)}
                    placeholder="Buscar tipología..."
                    className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
                  >
                    {CONCEPTOS_ASISTENCIA_RN02.map((opt) => (
                      <option key={opt.tipologia} value={opt.tipologia}>
                        {opt.etiquetaCorta}
                      </option>
                    ))}
                  </ComboBox>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">
                    Fecha
                  </label>
                  <div className="relative" onClick={() => abrirCalendario(fechaModalRef)}>
                    <input
                      ref={fechaModalRef}
                      type="date"
                      value={fechaModal}
                      onChange={(e) => setFechaModal(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20 cursor-pointer"
                      required
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">
                    Horario de Llegada (opcional)
                  </label>
                  <input
                    type="time"
                    value={horarioRegistroModal}
                    onChange={(e) => {
                      const val = e.target.value;
                      setHorarioRegistroModal(val);
                      if (val && valorModal.startsWith('Tardanza')) {
                        const sug = sugerirTardanzaPorHorario(val);
                        setValorModal(sug.tipologia);
                      }
                    }}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
                  />
                </div>
                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs flex items-center justify-between">
                  <span className="font-semibold text-slate-600">Peso RN-02:</span>
                  <span className="font-mono font-bold text-[#1b2a4a] tabular-nums">
                    {formatearPesoFaltaAr(
                      CONCEPTOS_ASISTENCIA_RN02.find((c) => c.tipologia === valorModal)?.peso ?? 1
                    )}{' '}
                    falta
                  </span>
                </div>
              </div>
              <p className="text-[11px] text-slate-500">
                Límite anual L=25: Verde Regular (&lt;15) · Amarillo Preventivo (15–19,75) · Rojo Alerta Crítica (≥20).
              </p>
            </div>
          ) : (
            (() => {
              const cfgModal = resolverGravedadSancionRN03(valorModal);
              return (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">
                        Nivel de Gravedad AEC (RN-03)
                      </label>
                      <ComboBox
                        value={cfgModal.gravedad}
                        onChange={(e) => setValorModal(e.target.value as GravedadSancion)}
                        placeholder="Buscar nivel AEC..."
                        className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
                      >
                        {NIVELES_GRAVEDAD_RN03.map((n) => (
                          <option key={n.gravedad} value={n.gravedad}>
                            {n.etiquetaCorta}
                          </option>
                        ))}
                      </ComboBox>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">
                        Fecha
                      </label>
                      <div className="relative" onClick={() => abrirCalendario(fechaModalRef)}>
                        <input
                          ref={fechaModalRef}
                          type="date"
                          value={fechaModal}
                          onChange={(e) => setFechaModal(e.target.value)}
                          className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20 cursor-pointer"
                          required
                        />
                      </div>
                    </div>
                  </div>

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
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">
                      Artículo AEC (opcional)
                    </label>
                    <input
                      type="text"
                      value={articuloAECModal}
                      onChange={(e) => setArticuloAECModal(e.target.value)}
                      placeholder="Ej: Art. 16 inc. b — Falta de respeto / convivencia"
                      className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">
                      Descargo del Alumno (opcional)
                    </label>
                    <textarea
                      rows={2}
                      value={descargoAlumnoModal}
                      onChange={(e) => setDescargoAlumnoModal(e.target.value)}
                      placeholder="Derecho a ser oído: versión o compromiso escrito del estudiante..."
                      className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
                    />
                  </div>
                </div>
              );
            })()
          )}

          {/* Observación */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide">
                Observación / Motivo
              </label>
              <span className="text-[10px] font-semibold text-slate-400">
                {observacionModal.length}/1000
              </span>
            </div>
            <textarea
              value={observacionModal}
              maxLength={1000}
              onChange={(e) => setObservacionModal(e.target.value.slice(0, 1000))}
              placeholder="Ej: Inasistencia sin justificación, retiro anticipado o detalle de la sanción..."
              rows={2}
              className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
            />
          </div>

          <div className="pt-4 flex justify-end gap-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-md transition-colors cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={guardando || (!modoEdicion && alumnosPermitidosModal.length === 0)}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#1d3557] hover:bg-[#152741] text-white text-xs font-semibold rounded-md transition-colors cursor-pointer disabled:opacity-60"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>
                {guardando ? 'Guardando...' : modoEdicion ? 'Guardar Cambios' : 'Guardar Registro'}
              </span>
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
