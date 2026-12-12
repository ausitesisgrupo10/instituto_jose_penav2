/**
 * @archivo src/components/views/RegistrosView.tsx
 * @descripción Vista para la consulta y gestión de Registros Académicos (Calificaciones, Inasistencias, Sanciones).
 * @reglaDeNegocio Muestra la columna CURSO Y SECCIÓN y restringe edición/eliminación según titularidad docente o rol administrativo.
 */

import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, FileText, Lock, Pencil, Search, UserX, X } from 'lucide-react';
import {
  EstadoIntervencionGabinete,
  EstadoNotificacionSancion,
  GravedadSancion,
  IMateria,
  IRegistroAcademico,
  IUser,
} from '../../types.js';
import { Modal } from '../Modal.js';
import { ComboBox } from '../ComboBox.js';
import { SolicitarBajaModal } from '../SolicitarBajaModal.js';
import { DocenteRegistrosSancionesPanel } from '../DocenteRegistrosSancionesPanel.js';
import {
  exportarRegistrosAcademicosAPdf,
  FilaPdfRegistroAcademico,
} from '../../utils/pdfConsolidadoInstitucional.js';
import { validarRangoFechas, fechaEnRango } from '../../utils/dateRangeFilter.js';
import { evaluarEstadoPromedio } from '../../utils/estadoPromedio.js';
import {
  TIPOLOGIAS_ASISTENCIA_RN02,
  TipologiaAsistenciaRN02,
  evaluarEstadoInasistenciasRN02,
  evaluarEstadoSancionesRN02,
  formatearNumeroDecimalAr,
  formatearPesoFaltaAr,
  redondearDosDecimales,
  resolverPesoYTipologiaAsistencia,
  sugerirTardanzaPorHorario,
} from '../../utils/inasistenciasRn02.js';
import {
  ESTADOS_GABINETE_OPCIONES,
  NIVELES_GRAVEDAD_RN03,
  evaluarResumenConvivenciaRN03,
  obtenerPesoSancionRN03,
  resolverGravedadSancionRN03,
} from '../../utils/sancionesRn03.js';
import { DIRECTOR_NOTIF_EVENT, SOLICITUD_BAJA_EVENT } from '../DirectorNotificacionesBell.js';
import { PRECEPTORIA_NOTIF_EVENT } from '../PreceptoriaNotificacionesBell.js';

interface RegistrosViewProps {
  usuario: IUser | null;
}

const ESTADOS_NOTIFICACION_OPCIONES: EstadoNotificacionSancion[] = [
  'Registrada',
  'Validada por Dirección',
  'Notificada al Tutor',
  'Firmada / Acuse de Recibo',
];

export const RegistrosView: React.FC<RegistrosViewProps> = ({ usuario }) => {
  const [registros, setRegistros] = useState<IRegistroAcademico[]>([]);
  const [alumnos, setAlumnos] = useState<IUser[]>([]);
  const [materias, setMaterias] = useState<IMateria[]>([]);
  const [cargando, setCargando] = useState(true);

  // Filtros Avanzados y Búsqueda Multicriterio
  const [busquedaTexto, setBusquedaTexto] = useState<string>('');
  const [tipoFiltro, setTipoFiltro] = useState<string>('todos');
  const [cursoSeccionFiltro, setCursoSeccionFiltro] = useState<string>('todos');
  const [alumnoFiltro, setAlumnoFiltro] = useState<string>('todos');
  const [dniBusquedaInput, setDniBusquedaInput] = useState<string>('');
  const [dniFiltroAplicado, setDniFiltroAplicado] = useState<string>('');
  const [fechaDesde, setFechaDesde] = useState<string>('');
  const [fechaHasta, setFechaHasta] = useState<string>('');
  const [errorFechas, setErrorFechas] = useState<string | null>(null);
  const [mensajeEstado, setMensajeEstado] = useState<{ tipo: 'exito' | 'error'; texto: string } | null>(null);

  // Modal Estado (Crear / Editar)
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modoEdicion, setModoEdicion] = useState(false);
  const [registroEditandoId, setRegistroEditandoId] = useState<string | null>(null);
  const [errorModal, setErrorModal] = useState<string>('');

  // Modal confirmación Baja Lógica (Exclusivo Director)
  const [registroABajar, setRegistroABajar] = useState<IRegistroAcademico | null>(null);
  const [procesandoBaja, setProcesandoBaja] = useState(false);

  // Modal Solicitud de Baja Lógica (No Docente -> Director)
  const [pendientesBajaIds, setPendientesBajaIds] = useState<Set<string>>(new Set());
  const [solicitudBajaObjetivo, setSolicitudBajaObjetivo] = useState<IRegistroAcademico | null>(null);

  // Campos de formulario modal
  const [alumnoIdModal, setAlumnoIdModal] = useState('');
  const [materiaIdModal, setMateriaIdModal] = useState('');
  const [tipoModal, setTipoModal] = useState<'nota' | 'inasistencia' | 'sancion'>('nota');
  const [trimestreModal, setTrimestreModal] = useState<number>(1);
  const [tipologiaModal, setTipologiaModal] = useState<TipologiaAsistenciaRN02>('Inasistencia injustificada');
  const [horarioRegistroModal, setHorarioRegistroModal] = useState('');
  const [valorModal, setValorModal] = useState('');
  const [gravedadModal, setGravedadModal] = useState<GravedadSancion>('Observación / Llamado de atención');
  const [articuloAECModal, setArticuloAECModal] = useState('');
  const [descargoAlumnoModal, setDescargoAlumnoModal] = useState('');
  const [estadoNotificacionModal, setEstadoNotificacionModal] =
    useState<EstadoNotificacionSancion>('Registrada');
  const [intervencionGabineteEstadoModal, setIntervencionGabineteEstadoModal] =
    useState<EstadoIntervencionGabinete>('No requerida');
  const [intervencionGabineteObsModal, setIntervencionGabineteObsModal] = useState('');
  const [observacionModal, setObservacionModal] = useState('');
  const [fechaModal, setFechaModal] = useState(new Date().toISOString().split('T')[0]);
  const [adjuntoNombreModal, setAdjuntoNombreModal] = useState('');
  const [adjuntoTipoModal, setAdjuntoTipoModal] = useState('');
  const [adjuntoDataModal, setAdjuntoDataModal] = useState('');
  const [guardando, setGuardando] = useState(false);

  const userRol = usuario?.rol || 'Alumno';
  const esDirector = userRol === 'Director';
  const esNoDocente = userRol === 'No Docente';
  const esAutoridad = userRol === 'Director' || userRol === 'Admin';

  // Obtener nombre formateado de Curso y Sección para un registro
  const getCursoSeccionText = (r: IRegistroAcademico): string => {
    const matObj = typeof r.materia_id === 'object' ? r.materia_id : null;
    if (!matObj) return 'Sin asignar';
    const secObj = typeof matObj.seccion_id === 'object' ? matObj.seccion_id : null;
    if (!secObj) return 'Sin asignar';
    const curObj = typeof secObj.curso_id === 'object' ? secObj.curso_id : null;

    const curso = curObj?.nombre_curso || '';
    const seccion = secObj.nombre_seccion || '';

    if (curso && seccion) return `${curso} - ${seccion}`;
    if (seccion) return seccion;
    return 'Sin asignar';
  };

  const resolverMateriaPorAlumno = (alumnoId: string): string => {
    const alu = alumnos.find((a) => String(a._id) === String(alumnoId));
    const secId =
      typeof alu?.seccion_id === 'object' ? alu.seccion_id?._id : alu?.seccion_id;
    if (secId) {
      const matMatch = materias.find((m) => {
        const mSecId = typeof m.seccion_id === 'object' ? m.seccion_id?._id : m.seccion_id;
        return String(mSecId) === String(secId);
      });
      if (matMatch) return matMatch._id;
    }
    return materias[0]?._id || '';
  };

  const obtenerCursoDivisionTurnoModal = (alumnoId: string, materiaId: string) => {
    const matObj = materias.find((m) => String(m._id) === String(materiaId));
    const secMat = matObj && typeof matObj.seccion_id === 'object' ? matObj.seccion_id : null;
    const curMat = secMat && typeof secMat.curso_id === 'object' ? secMat.curso_id : null;

    const aluObj = alumnos.find((a) => String(a._id) === String(alumnoId));
    const secAlu = aluObj && typeof aluObj.seccion_id === 'object' ? aluObj.seccion_id : null;
    const curAlu = aluObj && typeof aluObj.curso_id === 'object' ? aluObj.curso_id : null;
    const metaAlu = aluObj?.perfil_metadata || {};

    const curso =
      (modoEdicion ? curMat?.nombre_curso : curAlu?.nombre_curso) ||
      curAlu?.nombre_curso ||
      curMat?.nombre_curso ||
      metaAlu.curso ||
      'Sin asignar';

    const division =
      (modoEdicion ? secMat?.nombre_seccion : secAlu?.nombre_seccion) ||
      secAlu?.nombre_seccion ||
      secMat?.nombre_seccion ||
      metaAlu.division ||
      metaAlu.seccion ||
      'Sin asignar';

    const turno =
      (modoEdicion ? secMat?.turno : aluObj?.turno || secAlu?.turno) ||
      aluObj?.turno ||
      secAlu?.turno ||
      secMat?.turno ||
      metaAlu.turno ||
      'Mañana';

    return { curso, division, turno };
  };

  const handleBuscarPorDni = () => {
    const dniLimpio = dniBusquedaInput.replace(/\D/g, '').trim();
    setDniFiltroAplicado(dniLimpio);
  };

  const cargarPendientesBaja = useCallback(async () => {
    if (!esDirector && !esNoDocente) return;
    try {
      const token = localStorage.getItem('token');
      const res = await fetch('/api/solicitudes-baja?estado=Pendiente', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        const ids = new Set<string>(
          (data.pendientes || [])
            .filter((s: any) => s.objetivo_tipo === 'RegistroAcademico')
            .map((s: any) => String(s.objetivo_id))
        );
        setPendientesBajaIds(ids);
      }
    } catch {
      // Silencioso
    }
  }, [esDirector, esNoDocente]);

  const fetchDatos = useCallback(async () => {
    setCargando(true);
    try {
      const token = localStorage.getItem('token');
      const headers = { Authorization: `Bearer ${token}` };

      const [resReg, resUsers, resMat] = await Promise.all([
        fetch('/api/registros', { headers }),
        fetch('/api/usuarios', { headers }),
        fetch('/api/materias', { headers }),
      ]);

      if (resReg.ok) {
        const dataReg = await resReg.json();
        setRegistros(dataReg);
      }

      if (resUsers.ok) {
        const dataUsers: IUser[] = await resUsers.json();
        setAlumnos(dataUsers.filter((u) => u.rol === 'Alumno'));
      }

      if (resMat.ok) {
        const dataMat = await resMat.json();
        setMaterias(dataMat);
      }
      await cargarPendientesBaja();
    } catch (err) {
      console.error('Error al obtener registros académicos:', err);
    } finally {
      setCargando(false);
    }
  }, [cargarPendientesBaja]);

  useEffect(() => {
    if (userRol === 'Docente') return;
    fetchDatos();
  }, [userRol, fetchDatos]);

  useEffect(() => {
    if (userRol === 'Docente') return;
    const handler = () => {
      fetchDatos();
    };
    window.addEventListener(SOLICITUD_BAJA_EVENT, handler);
    return () => window.removeEventListener(SOLICITUD_BAJA_EVENT, handler);
  }, [userRol, fetchDatos]);

  // Extraer lista única de Cursos/Secciones presentes en los registros
  const listaCursosSecciones = Array.from(
    new Set(registros.map((r) => getCursoSeccionText(r)).filter((cs) => cs !== 'Sin asignar'))
  );

  // Filtrado multicriterio en el frontend
  const registrosFiltrados = registros.filter((r) => {
    if (validarRangoFechas(fechaDesde, fechaHasta)) return false;

    const aluObj = typeof r.alumno_id === 'object' ? r.alumno_id : null;
    const matObj = typeof r.materia_id === 'object' ? r.materia_id : null;
    const cursoSeccion = getCursoSeccionText(r);

    // Filtro por tipo
    if (tipoFiltro !== 'todos' && r.tipo !== tipoFiltro) return false;

    // Filtro por curso/sección
    if (cursoSeccionFiltro !== 'todos' && cursoSeccion !== cursoSeccionFiltro) return false;

    // Filtro por alumno específico (select para Admin/Director o DNI para No Docente)
    if (esNoDocente) {
      if (dniFiltroAplicado) {
        const dniAlu = String(aluObj?.dni || '').replace(/\D/g, '');
        if (!dniAlu.includes(dniFiltroAplicado)) return false;
      }
    } else if (alumnoFiltro !== 'todos' && String(aluObj?._id) !== String(alumnoFiltro)) {
      return false;
    }

    // Filtro por rango de fechas
    if ((fechaDesde || fechaHasta) && !fechaEnRango(r.fecha, fechaDesde, fechaHasta)) return false;

    // Búsqueda por texto (Nombre, Apellido, DNI, Materia, Concepto/Valor, Curso/Sección)
    if (busquedaTexto.trim() !== '') {
      const query = busquedaTexto.toLowerCase();
      const nombreCompleto = `${aluObj?.nombre || ''} ${aluObj?.apellido || ''} ${aluObj?.apellido || ''} ${aluObj?.nombre || ''} ${aluObj?.dni || ''}`.toLowerCase();
      const materiaNombre = (matObj?.nombre_materia || '').toLowerCase();
      const valorText = (r.valor || '').toLowerCase();
      const observacionText = (r.observacion || '').toLowerCase();
      const csText = cursoSeccion.toLowerCase();

      const coincide =
        nombreCompleto.includes(query) ||
        materiaNombre.includes(query) ||
        valorText.includes(query) ||
        observacionText.includes(query) ||
        csText.includes(query);

      if (!coincide) return false;
    }

    return true;
  });

  // Cálculo de resumen para Alumnos / Padres
  const calcularResumenAlumno = () => {
    const notas = registros.filter((r) => r.tipo === 'nota');
    const inasistencias = registros.filter((r) => r.tipo === 'inasistencia');
    const sanciones = registros.filter((r) => r.tipo === 'sancion');

    let suma = 0;
    let cantNotas = 0;
    notas.forEach((n) => {
      const val = parseFloat(n.valor);
      if (!isNaN(val)) {
        suma += val;
        cantNotas++;
      }
    });

    const promedioNum = cantNotas > 0 ? Number((suma / cantNotas).toFixed(2)) : null;

    const totalInasistenciasPonderadas = redondearDosDecimales(
      inasistencias.reduce((acc, r) => {
        const res = resolverPesoYTipologiaAsistencia({
          tipologiaAsistencia: r.tipologiaAsistencia,
          valor: r.valor,
          peso_falta: r.peso_falta,
          horarioRegistro: r.horarioRegistro,
          observacion: r.observacion,
        });
        return acc + res.peso;
      }, 0)
    );

    const rn02 = evaluarEstadoInasistenciasRN02(totalInasistenciasPonderadas);
    const convivenciaRN03 = evaluarResumenConvivenciaRN03(sanciones);
    const evalSanciones = evaluarEstadoSancionesRN02(convivenciaRN03.pesoNumericoComputado);

    return {
      promedioNum,
      totalInasistencias: totalInasistenciasPonderadas,
      totalSanciones: convivenciaRN03.pesoNumericoComputado,
      convivenciaRN03,
      rn02,
      evalSanciones,
    };
  };

  const resumen = calcularResumenAlumno();
  const estadoPromedioResumen = evaluarEstadoPromedio(resumen.promedioNum);

  const promedioNotasFiltradas = (() => {
    const notas = registrosFiltrados.filter((r) => r.tipo === 'nota');
    let suma = 0;
    let cant = 0;
    notas.forEach((n) => {
      const val = parseFloat(n.valor);
      if (!isNaN(val)) {
        suma += val;
        cant++;
      }
    });
    return cant > 0 ? Number((suma / cant).toFixed(2)) : null;
  })();
  const estadoPromedioFiltrado = evaluarEstadoPromedio(promedioNotasFiltradas);

  // Abrir modal en modo creación
  const handleOpenModalCrear = () => {
    setModoEdicion(false);
    setRegistroEditandoId(null);
    setErrorModal('');

    // Filtrar materias asignadas si es docente
    const materiasDisponibles =
      userRol === 'Docente'
        ? materias.filter((m) => {
            const docId = typeof m.docente_id === 'object' ? m.docente_id?._id : m.docente_id;
            return String(docId) === String(usuario?._id);
          })
        : materias;

    const primerAlumnoId = alumnos[0]?._id || '';
    setAlumnoIdModal(primerAlumnoId);
    setMateriaIdModal(
      esNoDocente
        ? resolverMateriaPorAlumno(primerAlumnoId)
        : materiasDisponibles[0]?._id || materias[0]?._id || ''
    );
    setValorModal('');
    setTipologiaModal('Inasistencia injustificada');
    setHorarioRegistroModal('');
    setGravedadModal('Observación / Llamado de atención');
    setArticuloAECModal('');
    setDescargoAlumnoModal('');
    setEstadoNotificacionModal(esAutoridad ? 'Validada por Dirección' : 'Registrada');
    setIntervencionGabineteEstadoModal('No requerida');
    setIntervencionGabineteObsModal('');
    setTrimestreModal(1);
    setObservacionModal('');
    setFechaModal(new Date().toISOString().split('T')[0]);
    setAdjuntoNombreModal('');
    setAdjuntoTipoModal('');
    setAdjuntoDataModal('');

    if (userRol === 'Docente') setTipoModal('nota');
    else if (userRol === 'No Docente') {
      setTipoModal('inasistencia');
      setValorModal('Inasistencia injustificada');
    } else setTipoModal('nota');

    setIsModalOpen(true);
  };

  // Abrir modal en modo edición
  const handleOpenModalEditar = (r: IRegistroAcademico) => {
    const aluObj = typeof r.alumno_id === 'object' ? r.alumno_id : null;
    const matObj = typeof r.materia_id === 'object' ? r.materia_id : null;

    setModoEdicion(true);
    setRegistroEditandoId(r._id);
    setErrorModal('');
    setAlumnoIdModal(aluObj?._id || String(r.alumno_id));
    setMateriaIdModal(matObj?._id || String(r.materia_id));
    setTipoModal(r.tipo as any);
    if (r.tipo === 'inasistencia') {
      const rn02 = resolverPesoYTipologiaAsistencia({
        tipologiaAsistencia: r.tipologiaAsistencia,
        valor: r.valor,
        peso_falta: r.peso_falta,
        horarioRegistro: r.horarioRegistro,
        observacion: r.observacion,
      });
      setTipologiaModal(rn02.tipologia);
      setHorarioRegistroModal(r.horarioRegistro || '');
      setValorModal(rn02.tipologia);
      setGravedadModal('Observación / Llamado de atención');
      setArticuloAECModal('');
      setDescargoAlumnoModal('');
      setEstadoNotificacionModal('Registrada');
      setIntervencionGabineteEstadoModal('No requerida');
      setIntervencionGabineteObsModal('');
    } else if (r.tipo === 'sancion') {
      const cfgSanc = resolverGravedadSancionRN03(r.gravedad, r.valor);
      setGravedadModal(cfgSanc.gravedad);
      setValorModal(cfgSanc.gravedad);
      setArticuloAECModal(r.articuloAEC || '');
      setDescargoAlumnoModal(r.descargoAlumno || '');
      setEstadoNotificacionModal(r.estadoNotificacion || 'Registrada');
      setIntervencionGabineteEstadoModal(
        r.intervencionGabineteEstado ||
          (cfgSanc.requiereGabinetePsicopedagogico ? 'Pendiente de intervención' : 'No requerida')
      );
      setIntervencionGabineteObsModal(r.intervencionGabineteObservacion || '');
      setTipologiaModal('Inasistencia injustificada');
      setHorarioRegistroModal('');
    } else {
      setValorModal(r.valor);
      setTipologiaModal('Inasistencia injustificada');
      setHorarioRegistroModal('');
      setGravedadModal('Observación / Llamado de atención');
      setArticuloAECModal('');
      setDescargoAlumnoModal('');
      setEstadoNotificacionModal('Registrada');
      setIntervencionGabineteEstadoModal('No requerida');
      setIntervencionGabineteObsModal('');
    }
    setTrimestreModal(r.trimestre || 1);
    setFechaModal(r.fecha ? new Date(r.fecha).toISOString().split('T')[0] : new Date().toISOString().split('T')[0]);
    setObservacionModal(r.observacion || '');
    setAdjuntoNombreModal(r.adjunto_nombre || '');
    setAdjuntoTipoModal(r.adjunto_tipo || '');
    setAdjuntoDataModal(r.adjunto_data || '');

    setIsModalOpen(true);
  };

  const handleArchivoCertificadoRegistro = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setErrorModal('El certificado no debe superar los 2 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setAdjuntoNombreModal(file.name);
      setAdjuntoTipoModal(file.type || 'application/octet-stream');
      setAdjuntoDataModal(typeof reader.result === 'string' ? reader.result : '');
    };
    reader.readAsDataURL(file);
  };

  // Guardar (Crear o Editar)
  const handleGuardar = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorModal('');
    const materiaFinal = materiaIdModal || resolverMateriaPorAlumno(alumnoIdModal);
    const cfgSanc = tipoModal === 'sancion' ? resolverGravedadSancionRN03(gravedadModal) : null;
    const valorFinal =
      tipoModal === 'inasistencia'
        ? tipologiaModal
        : tipoModal === 'sancion'
        ? cfgSanc!.gravedad
        : valorModal;
    if (!alumnoIdModal || !materiaFinal || !valorFinal.trim()) {
      setErrorModal('Por favor complete todos los campos requeridos.');
      return;
    }

    const cfgInas =
      tipoModal === 'inasistencia'
        ? TIPOLOGIAS_ASISTENCIA_RN02.find((t) => t.tipologia === tipologiaModal) ||
          TIPOLOGIAS_ASISTENCIA_RN02[4]
        : null;

    setGuardando(true);
    try {
      const token = localStorage.getItem('token');
      const headers = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      };

      const payload: Record<string, any> = {
        alumno_id: alumnoIdModal,
        materia_id: materiaFinal,
        tipo: tipoModal,
        valor: valorFinal,
        trimestre: tipoModal === 'nota' ? trimestreModal : undefined,
        tipologiaAsistencia: cfgInas ? cfgInas.tipologia : undefined,
        peso_falta: cfgInas ? cfgInas.peso : undefined,
        horarioRegistro: tipoModal === 'inasistencia' ? horarioRegistroModal.trim() : undefined,
        fecha: fechaModal,
        observacion: observacionModal,
        adjunto_nombre: tipoModal === 'inasistencia' ? adjuntoNombreModal : '',
        adjunto_tipo: tipoModal === 'inasistencia' ? adjuntoTipoModal : '',
        adjunto_data: tipoModal === 'inasistencia' ? adjuntoDataModal : '',
      };

      if (tipoModal === 'sancion' && cfgSanc) {
        payload.gravedad = cfgSanc.gravedad;
        payload.articuloAEC = articuloAECModal.trim();
        payload.descargoAlumno = descargoAlumnoModal.trim();
        if (esAutoridad) {
          payload.estadoNotificacion = estadoNotificacionModal;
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
      }

      let res: Response;
      if (modoEdicion && registroEditandoId) {
        res = await fetch(`/api/registros/${registroEditandoId}`, {
          method: 'PUT',
          headers,
          body: JSON.stringify(payload),
        });
      } else {
        res = await fetch('/api/registros', {
          method: 'POST',
          headers,
          body: JSON.stringify(payload),
        });
      }

      if (res.ok) {
        setIsModalOpen(false);
        setMensajeEstado({
          tipo: 'exito',
          texto: modoEdicion
            ? 'Registro académico actualizado correctamente.'
            : 'Registro académico creado correctamente.',
        });
        fetchDatos();
        window.dispatchEvent(new Event(PRECEPTORIA_NOTIF_EVENT));
        window.dispatchEvent(new Event(DIRECTOR_NOTIF_EVENT));
      } else {
        const errData = await res.json().catch(() => ({}));
        setErrorModal(errData.error || 'Error al procesar el registro académico.');
      }
    } catch (err) {
      console.error('Error al guardar registro:', err);
      setErrorModal('No se pudo conectar con el servidor.');
    } finally {
      setGuardando(false);
    }
  };

  // Baja lógica del registro
  const handleConfirmarBajaLogica = async () => {
    if (!registroABajar) return;
    setProcesandoBaja(true);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`/api/registros/${registroABajar._id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });

      if (res.ok) {
        setRegistroABajar(null);
        setMensajeEstado({
          tipo: 'exito',
          texto: 'Registro académico dado de baja correctamente (baja lógica).',
        });
        fetchDatos();
        window.dispatchEvent(new Event(PRECEPTORIA_NOTIF_EVENT));
        window.dispatchEvent(new Event(DIRECTOR_NOTIF_EVENT));
      } else {
        const errData = await res.json().catch(() => ({}));
        setRegistroABajar(null);
        setMensajeEstado({
          tipo: 'error',
          texto: errData.error || 'Error al dar de baja el registro.',
        });
      }
    } catch (err) {
      console.error('Error al dar de baja registro:', err);
      setRegistroABajar(null);
      setMensajeEstado({
        tipo: 'error',
        texto: 'Error de conexión al procesar la baja lógica.',
      });
    } finally {
      setProcesandoBaja(false);
    }
  };

  // Exportar registros filtrados a PDF con todas las columnas solicitadas + fecha y hora
  const handleExportarPdf = () => {
    if (registrosFiltrados.length === 0) return;

    const notasPorAlumnoMateria = new Map<string, number[]>();
    const sancionesPorAlumno = new Map<string, number>();

    registros.forEach((r) => {
      const aluId = String(typeof r.alumno_id === 'object' ? r.alumno_id?._id : r.alumno_id);
      const matId = String(typeof r.materia_id === 'object' ? r.materia_id?._id : r.materia_id);

      if (r.tipo === 'nota') {
        const valNum = parseFloat(r.valor);
        if (!isNaN(valNum)) {
          const key = `${aluId}__${matId}`;
          const arr = notasPorAlumnoMateria.get(key) || [];
          arr.push(valNum);
          notasPorAlumnoMateria.set(key, arr);
        }
      } else if (r.tipo === 'sancion') {
        const pesoSanc = obtenerPesoSancionRN03({
          gravedad: r.gravedad,
          valor: r.valor,
          pesoSancion: r.pesoSancion,
        });
        sancionesPorAlumno.set(aluId, (sancionesPorAlumno.get(aluId) || 0) + pesoSanc);
      }
    });

    const filas: FilaPdfRegistroAcademico[] = registrosFiltrados.map((r) => {
      const aluObj = typeof r.alumno_id === 'object' ? r.alumno_id : null;
      const matObj = typeof r.materia_id === 'object' ? r.materia_id : null;
      const secObj = matObj && typeof matObj.seccion_id === 'object' ? matObj.seccion_id : null;
      const curObj = secObj && typeof secObj.curso_id === 'object' ? secObj.curso_id : null;

      const aluId = String(aluObj?._id || r.alumno_id || '');
      const matId = String(matObj?._id || r.materia_id || '');

      const notasAluMat = notasPorAlumnoMateria.get(`${aluId}__${matId}`) || [];
      const promedioMateria =
        notasAluMat.length > 0
          ? (notasAluMat.reduce((acc, val) => acc + val, 0) / notasAluMat.length).toFixed(2)
          : '-';

      const notaTexto =
        r.tipo === 'nota'
          ? !isNaN(parseFloat(r.valor))
            ? parseFloat(r.valor).toFixed(2)
            : r.valor
          : r.valor || '-';

      const trimestreTexto =
        r.tipo === 'nota' ? (r.trimestre ? `${r.trimestre}° Trimestre` : '1° Trimestre') : '-';

      return {
        dni: aluObj?.dni || '-',
        apellido: aluObj?.apellido || '-',
        nombre: aluObj?.nombre || '-',
        curso: curObj?.nombre_curso || '-',
        division: secObj?.nombre_seccion || '-',
        materia: matObj?.nombre_materia || '-',
        nota: notaTexto,
        trimestre: trimestreTexto,
        promedioGeneralMateria: promedioMateria,
        cantidadSanciones: sancionesPorAlumno.get(aluId) || 0,
      };
    });

    exportarRegistrosAcademicosAPdf(filas, 'Registros_y_Sanciones');
  };

  if (userRol === 'Docente') {
    return <DocenteRegistrosSancionesPanel usuario={usuario} />;
  }

  return (
    <div className="p-8 max-w-7xl mx-auto font-sans space-y-6">
      {/* Tarjeta Resumen para Alumnos / Padres */}
      {(userRol === 'Alumno' || userRol === 'Padre') && (
        <div className="bg-white rounded-xl p-6 border border-slate-200 shadow-xs grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className={`p-4 border rounded-lg text-center ${estadoPromedioResumen.cardClass}`}>
            <p className={`text-xs font-bold uppercase tracking-wider ${estadoPromedioResumen.textClass}`}>
              Promedio General
            </p>
            <p className={`text-3xl font-extrabold mt-1 ${estadoPromedioResumen.textClass}`}>
              {estadoPromedioResumen.valor !== null
                ? `${estadoPromedioResumen.notaTextoComa} (${estadoPromedioResumen.porcentajeTexto})`
                : 'Sin evaluar'}
            </p>
            <span
              className={`mt-1.5 inline-block px-2.5 py-0.5 rounded-md text-[11px] font-bold border ${estadoPromedioResumen.badgeClass}`}
            >
              {estadoPromedioResumen.estadoLabel}
            </span>
          </div>
          <div className={`p-4 border rounded-lg text-center ${resumen.rn02.cardClass}`}>
            <p className={`text-xs font-bold uppercase tracking-wider ${resumen.rn02.textClass}`}>
              Inasistencias RN-02 (L=25)
            </p>
            <p className={`text-3xl font-extrabold mt-1 tabular-nums ${resumen.rn02.textClass}`}>
              {resumen.rn02.acumuladoTexto} / 25
            </p>
            <span
              className={`mt-1.5 inline-block px-2.5 py-0.5 rounded-md text-[11px] font-bold border ${resumen.rn02.badgeClass}`}
            >
              {resumen.rn02.label} ({resumen.rn02.porcentajeTexto})
            </span>
          </div>
          <div className="p-4 bg-white border border-slate-200 rounded-lg text-center">
            <p className="text-xs font-bold text-slate-600 uppercase tracking-wider">Sanciones (RN-03)</p>
            <p className={`text-3xl font-extrabold mt-1 tabular-nums ${resumen.evalSanciones.textClass}`}>
              {formatearNumeroDecimalAr(resumen.totalSanciones)}
            </p>
            <div className="mt-1.5 flex flex-wrap items-center justify-center gap-1.5">
              <span
                className={`inline-block px-2.5 py-0.5 rounded-md text-[11px] font-bold border ${resumen.evalSanciones.badgeClass}`}
              >
                {resumen.evalSanciones.label}
              </span>
              {resumen.convivenciaRN03.esCondicional && (
                <span className="inline-block px-2.5 py-0.5 rounded-md text-[11px] font-bold border bg-[#f8d7da] text-[#842029] border-[#f5c2c7]">
                  Estado: Condicional (RN-03)
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Contenedor Principal */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        {/* Barra de Búsqueda y Filtros Multicriterio */}
        <div className="p-6 border-b border-slate-100 flex flex-col gap-4">
          <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
            {/* Input de Búsqueda por Texto */}
            <div className="relative flex-1">
              <span className="absolute inset-y-0 left-0 flex items-center pl-3 pointer-events-none text-slate-400">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
              </span>
              <input
                type="text"
                value={busquedaTexto}
                onChange={(e) => setBusquedaTexto(e.target.value)}
                placeholder="Buscar por Alumno, Materia, Concepto o Curso/Sección..."
                className="w-full pl-9 pr-4 py-2 border border-slate-300 rounded-lg text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
              />
            </div>

            {/* Botones de Acción: Descargar PDF y Cargar Registro */}
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleExportarPdf}
                disabled={registrosFiltrados.length === 0}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white font-semibold text-sm rounded-lg shadow-2xs transition-colors cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <FileText className="w-4 h-4" />
                <span>Descargar PDF</span>
              </button>

              {(userRol === 'Admin' || userRol === 'Director' || userRol === 'Docente' || userRol === 'No Docente') && (
                <button
                  onClick={handleOpenModalCrear}
                  className="px-5 py-2 bg-[#1b2a4a] hover:bg-[#23365c] text-white font-semibold text-sm rounded-lg shadow-2xs transition-colors cursor-pointer flex items-center justify-center gap-2"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v16m8-8H4" />
                  </svg>
                  + Nuevo registro
                </button>
              )}
            </div>
          </div>

          {/* Desplegables de Filtro */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-1">
            {/* Filtro por Tipo */}
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                Tipo de Registro
              </label>
              <ComboBox
                value={tipoFiltro}
                onChange={(e) => setTipoFiltro(e.target.value)}
                className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
              >
                <option value="todos">Todos los Tipos</option>
                <option value="nota">Calificaciones (Notas)</option>
                <option value="inasistencia">Inasistencias</option>
                <option value="sancion">Sanciones</option>
              </ComboBox>
            </div>

            {/* Filtro por Curso y Sección */}
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                Curso y Sección
              </label>
              <ComboBox
                value={cursoSeccionFiltro}
                onChange={(e) => setCursoSeccionFiltro(e.target.value)}
                className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
              >
                <option value="todos">Todos los Cursos / Secciones</option>
                {listaCursosSecciones.map((cs, idx) => (
                  <option key={idx} value={cs}>
                    {cs}
                  </option>
                ))}
              </ComboBox>
            </div>

            {/* Filtro por Alumno (DNI + Buscar para No Docente, desplegable para otros roles) */}
            {esNoDocente ? (
              <div>
                <label htmlFor="reg-buscar-dni" className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                  Alumno Específico (DNI)
                </label>
                <div className="flex items-center gap-1.5">
                  <div className="relative flex-1 min-w-0">
                    <input
                      id="reg-buscar-dni"
                      type="text"
                      value={dniBusquedaInput}
                      onChange={(e) => {
                        const soloDigitos = e.target.value.replace(/\D/g, '');
                        setDniBusquedaInput(soloDigitos);
                        if (!soloDigitos) setDniFiltroAplicado('');
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleBuscarPorDni();
                        }
                      }}
                      placeholder="DNI del alumno..."
                      className="w-full pl-3 pr-7 py-1.5 border border-slate-300 rounded-lg text-sm font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
                    />
                    {(dniBusquedaInput || dniFiltroAplicado) && (
                      <button
                        type="button"
                        onClick={() => {
                          setDniBusquedaInput('');
                          setDniFiltroAplicado('');
                        }}
                        aria-label="Limpiar búsqueda por DNI"
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={handleBuscarPorDni}
                    className="px-3 py-1.5 bg-[#1b2a4a] hover:bg-[#23365c] text-white text-xs font-bold rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1 shrink-0"
                  >
                    <Search className="w-3.5 h-3.5" />
                    <span>Buscar</span>
                  </button>
                </div>
              </div>
            ) : (userRol === 'Admin' || userRol === 'Director' || userRol === 'Docente') && (
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                  Alumno Específico
                </label>
                <ComboBox
                  value={alumnoFiltro}
                  onChange={(e) => setAlumnoFiltro(e.target.value)}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
                >
                  <option value="todos">Todos los Alumnos</option>
                  {alumnos.map((a) => (
                    <option key={a._id} value={a._id}>
                      {a.apellido}, {a.nombre} (DNI: {a.dni})
                    </option>
                  ))}
                </ComboBox>
              </div>
            )}

            {/* Fecha Desde */}
            <div>
              <label htmlFor="reg-fecha-desde" className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                Fecha Desde
              </label>
              <input
                id="reg-fecha-desde"
                type="date"
                value={fechaDesde}
                max={fechaHasta || undefined}
                onChange={(e) => {
                  const val = e.target.value;
                  setFechaDesde(val);
                  setErrorFechas(validarRangoFechas(val, fechaHasta));
                }}
                className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
              />
            </div>

            {/* Fecha Hasta */}
            <div>
              <label htmlFor="reg-fecha-hasta" className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                Fecha Hasta
              </label>
              <input
                id="reg-fecha-hasta"
                type="date"
                value={fechaHasta}
                min={fechaDesde || undefined}
                onChange={(e) => {
                  const val = e.target.value;
                  setFechaHasta(val);
                  setErrorFechas(validarRangoFechas(fechaDesde, val));
                }}
                className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
              />
            </div>
          </div>

          {errorFechas && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorFechas}</span>
            </div>
          )}
          {mensajeEstado && (
            <div
              className={`p-3 rounded-lg border text-xs font-semibold flex items-center justify-between gap-2 ${
                mensajeEstado.tipo === 'exito'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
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
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}
          {!(userRol === 'Alumno' || userRol === 'Padre') && (
            <div className="pt-1 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-bold uppercase tracking-wider text-slate-500">
                  Promedio General (notas filtradas):
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-extrabold border ${estadoPromedioFiltrado.badgeClass}`}
                >
                  {estadoPromedioFiltrado.valor !== null ? (
                    <>
                      <span>{estadoPromedioFiltrado.notaTextoComa}</span>
                      <span className="opacity-80">({estadoPromedioFiltrado.porcentajeTexto})</span>
                      <span>— {estadoPromedioFiltrado.estadoLabel}</span>
                    </>
                  ) : (
                    <span>Sin evaluar</span>
                  )}
                </span>
              </div>
              <span className="text-[11px] text-slate-400 font-medium">
                {registrosFiltrados.length} {registrosFiltrados.length === 1 ? 'registro visible' : 'registros visibles'}
              </span>
            </div>
          )}
        </div>

        {/* Tabla de Registros Académicos */}
        <div className="overflow-x-auto p-6">
          {cargando ? (
            <div className="py-12 text-center text-slate-400 text-sm">Cargando registros académicos...</div>
          ) : registrosFiltrados.length === 0 ? (
            <div className="py-12 text-center text-slate-400 text-sm">
              No se encontraron registros académicos que coincidan con los criterios.
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-bold uppercase tracking-wider text-slate-500 bg-slate-50/70">
                  <th className="py-3.5 px-4">ALUMNO</th>
                  <th className="py-3.5 px-4">CURSO Y SECCIÓN</th>
                  <th className="py-3.5 px-4">MATERIA</th>
                  <th className="py-3.5 px-4">TIPO</th>
                  <th className="py-3.5 px-4">CONCEPTO / VALOR</th>
                  <th className="py-3.5 px-4">FECHA</th>
                  <th className="py-3.5 px-4">OBSERVACIÓN</th>
                  {(userRol === 'Admin' || userRol === 'Director' || userRol === 'Docente' || userRol === 'No Docente') && (
                    <th className="py-3.5 px-4 text-right">ACCIONES</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {registrosFiltrados.map((r) => {
                  const aluObj = typeof r.alumno_id === 'object' ? r.alumno_id : null;
                  const matObj = typeof r.materia_id === 'object' ? r.materia_id : null;
                  const cursoSeccionText = getCursoSeccionText(r);

                  // Verificar si el docente logueado es titular de la materia
                  const docIdMateria = typeof matObj?.docente_id === 'object' ? matObj?.docente_id?._id : matObj?.docente_id;
                  const esTitularDocente =
                    userRol === 'Admin' ||
                    userRol === 'Director' ||
                    userRol === 'No Docente' ||
                    (userRol === 'Docente' && String(docIdMateria) === String(usuario?._id));

                  return (
                    <tr key={r._id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-4 px-4 font-semibold text-slate-900">
                        {aluObj ? `${aluObj.apellido}, ${aluObj.nombre}` : 'N/A'}
                      </td>
                      <td className="py-4 px-4 font-medium text-slate-600">
                        <span className="inline-block px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-xs font-semibold">
                          {cursoSeccionText}
                        </span>
                      </td>
                      <td className="py-4 px-4 font-medium text-slate-800">{matObj?.nombre_materia || 'N/A'}</td>
                      <td className="py-4 px-4 capitalize">
                        <span
                          className={`inline-block px-2.5 py-1 text-xs font-bold rounded-md ${
                            r.tipo === 'nota'
                              ? 'bg-blue-50 text-blue-800 border border-blue-200'
                              : r.tipo === 'inasistencia'
                              ? 'bg-amber-50 text-amber-800 border border-amber-200'
                              : 'bg-red-50 text-red-800 border border-red-200'
                          }`}
                        >
                          {r.tipo}
                        </span>
                      </td>
                      <td className="py-4 px-4 font-bold text-slate-900">
                        {r.tipo === 'inasistencia' ? (
                          (() => {
                            const rn02Row = resolverPesoYTipologiaAsistencia({
                              tipologiaAsistencia: r.tipologiaAsistencia,
                              valor: r.valor,
                              peso_falta: r.peso_falta,
                              horarioRegistro: r.horarioRegistro,
                              observacion: r.observacion,
                            });
                            return (
                              <div className="flex flex-col items-start gap-1">
                                <span
                                  className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-bold border ${
                                    rn02Row.estadoBase === 'Presente'
                                      ? 'bg-[#d1e7dd] text-[#0f5132] border-[#badbcc]'
                                      : rn02Row.estadoBase === 'Tardanza'
                                      ? 'bg-amber-50 text-amber-800 border-amber-300'
                                      : 'bg-[#f8d7da] text-[#842029] border-[#f5c2c7]'
                                  }`}
                                >
                                  {rn02Row.tipologia}
                                </span>
                                <span className="text-[11px] font-mono tabular-nums font-normal text-slate-500">
                                  Peso: {formatearPesoFaltaAr(rn02Row.peso)}
                                  {r.horarioRegistro ? ` · ${r.horarioRegistro} hs` : ''}
                                </span>
                              </div>
                            );
                          })()
                        ) : r.tipo === 'sancion' ? (
                          (() => {
                            const cfgSanc = resolverGravedadSancionRN03(r.gravedad, r.valor);
                            const gabEstado =
                              r.intervencionGabineteEstado ||
                              (cfgSanc.requiereGabinetePsicopedagogico
                                ? 'Pendiente de intervención'
                                : 'No requerida');
                            return (
                              <div className="flex flex-col items-start gap-1">
                                <span
                                  className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-bold border ${cfgSanc.badgeClass}`}
                                >
                                  Nivel {cfgSanc.nivel} · {cfgSanc.gravedad}
                                </span>
                                <span className="text-[11px] font-normal text-slate-500 tabular-nums">
                                  {cfgSanc.computaNumericamente
                                    ? `Computa ${obtenerPesoSancionRN03(r)} sanc.`
                                    : 'Registro preventivo (sin cómputo)'}
                                  {r.articuloAEC ? ` · ${r.articuloAEC}` : ''}
                                </span>
                                {cfgSanc.cambiaEstadoACondicional && (
                                  <span className="text-[10px] font-bold text-[#842029]">
                                    Condicional · Gabinete: {gabEstado} · Tutor:{' '}
                                    {r.estadoNotificacion === 'Firmada / Acuse de Recibo'
                                      ? 'Firmado'
                                      : 'Firma pend.'}
                                  </span>
                                )}
                              </div>
                            );
                          })()
                        ) : (
                          <>
                            {r.valor}
                            {r.tipo === 'nota' && r.trimestre && (
                              <span className="ml-1 text-xs font-normal text-slate-400">({r.trimestre}° Trim.)</span>
                            )}
                          </>
                        )}
                      </td>
                      <td className="py-4 px-4 text-xs font-mono">
                        {r.fecha ? new Date(r.fecha).toLocaleDateString('es-AR') : '-'}
                      </td>
                      <td className="py-4 px-4 text-xs text-slate-500 max-w-xs truncate">{r.observacion || '-'}</td>
                      {(userRol === 'Admin' || userRol === 'Director' || userRol === 'Docente' || userRol === 'No Docente') && (
                        <td className="py-4 px-4 text-right whitespace-nowrap">
                          {esTitularDocente ? (
                            <div className="inline-flex items-center gap-2">
                              {esNoDocente ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleOpenModalEditar(r)}
                                    title="Modificar registro"
                                    aria-label="Modificar registro"
                                    className="p-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md transition-colors cursor-pointer border border-slate-200"
                                  >
                                    <Pencil className="w-4 h-4" />
                                  </button>
                                  {pendientesBajaIds.has(r._id) ? (
                                    <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-amber-50 text-amber-800 text-[10px] font-semibold border border-amber-200">
                                      <Lock className="w-3 h-3" />
                                      Baja pendiente
                                    </span>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => setSolicitudBajaObjetivo(r)}
                                      title="Solicitar baja lógica al Director"
                                      aria-label="Solicitar baja lógica al Director"
                                      className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 font-semibold text-xs rounded-md transition-colors cursor-pointer border border-amber-200"
                                    >
                                      <UserX className="w-3.5 h-3.5" />
                                      <span>Solicitar Baja</span>
                                    </button>
                                  )}
                                </>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleOpenModalEditar(r)}
                                    className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs rounded-md transition-colors cursor-pointer border border-slate-200"
                                  >
                                    Editar
                                  </button>
                                  {esDirector && (
                                    <button
                                      type="button"
                                      onClick={() => setRegistroABajar(r)}
                                      className="px-2.5 py-1 bg-[#dc3545] hover:bg-red-700 text-white font-semibold text-xs rounded-md transition-colors cursor-pointer"
                                    >
                                      Eliminar
                                    </button>
                                  )}
                                </>
                              )}
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400 italic">Lectura</span>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Modal Cargar / Editar Registro Académico */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={modoEdicion ? 'Modificar Registro Académico' : 'Nuevo Registro Académico'}
      >
        <form onSubmit={handleGuardar} className="space-y-4">
          {errorModal && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorModal}</span>
            </div>
          )}
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">
              Alumno
            </label>
            <ComboBox
              value={alumnoIdModal}
              onChange={(e) => {
                const nuevoAluId = e.target.value;
                setAlumnoIdModal(nuevoAluId);
                if (esNoDocente && !modoEdicion) {
                  setMateriaIdModal(resolverMateriaPorAlumno(nuevoAluId));
                }
              }}
              disabled={modoEdicion}
              className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20 disabled:bg-slate-100 disabled:text-slate-500"
              required
            >
              <option value="">Seleccione Alumno...</option>
              {alumnos.map((a) => (
                <option key={a._id} value={a._id}>
                  {a.apellido}, {a.nombre} (DNI: {a.dni})
                </option>
              ))}
            </ComboBox>
          </div>

          {esNoDocente ? (
            (() => {
              const infoCurso = obtenerCursoDivisionTurnoModal(alumnoIdModal, materiaIdModal);
              return (
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">
                      Curso
                    </label>
                    <input
                      type="text"
                      value={infoCurso.curso}
                      readOnly
                      className="w-full px-3 py-2 border border-slate-200 rounded-md text-sm bg-slate-100 text-slate-700 font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">
                      División
                    </label>
                    <input
                      type="text"
                      value={infoCurso.division}
                      readOnly
                      className="w-full px-3 py-2 border border-slate-200 rounded-md text-sm bg-slate-100 text-slate-700 font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">
                      Turno
                    </label>
                    <input
                      type="text"
                      value={infoCurso.turno}
                      readOnly
                      className="w-full px-3 py-2 border border-slate-200 rounded-md text-sm bg-slate-100 text-slate-700 font-semibold"
                    />
                  </div>
                </div>
              );
            })()
          ) : (
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">
                Materia
              </label>
              <ComboBox
                value={materiaIdModal}
                onChange={(e) => setMateriaIdModal(e.target.value)}
                disabled={modoEdicion}
                className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20 disabled:bg-slate-100 disabled:text-slate-500"
                required
              >
                <option value="">Seleccione Materia...</option>
                {materias.map((m) => {
                  const docId = typeof m.docente_id === 'object' ? m.docente_id?._id : m.docente_id;
                  const esPropia = String(docId) === String(usuario?._id);
                  return (
                    <option key={m._id} value={m._id}>
                      {m.nombre_materia} {userRol === 'Docente' ? (esPropia ? '(Mi Asignatura)' : '(Otro Docente)') : ''}
                    </option>
                  );
                })}
              </ComboBox>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">
                Tipo
              </label>
              <ComboBox
                value={tipoModal}
                onChange={(e) => {
                  const nuevoTipo = e.target.value as 'nota' | 'inasistencia' | 'sancion';
                  setTipoModal(nuevoTipo);
                  if (nuevoTipo === 'inasistencia') {
                    setValorModal(tipologiaModal);
                  } else if (nuevoTipo === 'sancion') {
                    setValorModal(gravedadModal);
                  }
                }}
                className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
              >
                <option value="nota">Calificación (Nota)</option>
                <option value="inasistencia">Inasistencia / Asistencia (RN-02)</option>
                <option value="sancion">Sanción Disciplinaria (RN-03)</option>
              </ComboBox>
            </div>

            {tipoModal === 'nota' && (
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">
                  Trimestre
                </label>
                <ComboBox
                  value={trimestreModal}
                  onChange={(e) => setTrimestreModal(Number(e.target.value))}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
                >
                  <option value={1}>1° Trimestre</option>
                  <option value={2}>2° Trimestre</option>
                  <option value={3}>3° Trimestre</option>
                </ComboBox>
              </div>
            )}
          </div>

          {tipoModal === 'inasistencia' ? (
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">
                  Tipología Reglamentaria (RN-02)
                </label>
                <ComboBox
                  value={tipologiaModal}
                  onChange={(e) => {
                    const tip = e.target.value as TipologiaAsistenciaRN02;
                    setTipologiaModal(tip);
                    setValorModal(tip);
                  }}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
                >
                  {TIPOLOGIAS_ASISTENCIA_RN02.map((t) => (
                    <option key={t.tipologia} value={t.tipologia}>
                      {t.etiquetaCorta}
                    </option>
                  ))}
                </ComboBox>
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
                      if (val && tipologiaModal.startsWith('Tardanza')) {
                        const infoCurso = obtenerCursoDivisionTurnoModal(alumnoIdModal, materiaIdModal);
                        const sug = sugerirTardanzaPorHorario(val, infoCurso.turno);
                        setTipologiaModal(sug.tipologia);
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
                      TIPOLOGIAS_ASISTENCIA_RN02.find((t) => t.tipologia === tipologiaModal)?.peso ?? 1
                    )}{' '}
                    falta
                  </span>
                </div>
              </div>
              <p className="text-[11px] text-slate-500">
                Límite anual L=25: Verde Regular (&lt;15) · Amarillo Preventivo (15–19,75) · Rojo Alerta Crítica (≥20).
              </p>
            </div>
          ) : tipoModal === 'sancion' ? (
            (() => {
              const cfgModal = resolverGravedadSancionRN03(gravedadModal);
              return (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">
                      Nivel de Gravedad AEC (RN-03)
                    </label>
                    <ComboBox
                      value={cfgModal.gravedad}
                      onChange={(e) => {
                        const nueva = e.target.value as GravedadSancion;
                        const cfgNueva = resolverGravedadSancionRN03(nueva);
                        setGravedadModal(cfgNueva.gravedad);
                        setValorModal(cfgNueva.gravedad);
                        if (cfgNueva.requiereGabinetePsicopedagogico) {
                          if (intervencionGabineteEstadoModal === 'No requerida') {
                            setIntervencionGabineteEstadoModal('Pendiente de intervención');
                          }
                        } else {
                          setIntervencionGabineteEstadoModal('No requerida');
                        }
                      }}
                      className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
                    >
                      {NIVELES_GRAVEDAD_RN03.map((n) => (
                        <option key={n.gravedad} value={n.gravedad}>
                          {n.etiquetaCorta}
                        </option>
                      ))}
                    </ComboBox>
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
                      placeholder="Versión o compromiso escrito del estudiante..."
                      className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
                    />
                  </div>

                  {esAutoridad && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">
                          Estado Notificación / Firma Tutor
                        </label>
                        <ComboBox
                          value={estadoNotificacionModal}
                          onChange={(e) =>
                            setEstadoNotificacionModal(e.target.value as EstadoNotificacionSancion)
                          }
                          className="w-full px-3 py-2 border border-slate-300 rounded-md text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
                        >
                          {ESTADOS_NOTIFICACION_OPCIONES.map((est) => (
                            <option key={est} value={est}>
                              {est}
                            </option>
                          ))}
                        </ComboBox>
                      </div>
                      {cfgModal.requiereGabinetePsicopedagogico && (
                        <div>
                          <label className="block text-xs font-bold text-[#842029] uppercase tracking-wide mb-1">
                            Gabinete Psicopedagógico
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
                            className="w-full px-3 py-2 border border-[#f5c2c7] rounded-md text-xs font-semibold bg-[#f8d7da]/30 text-[#842029]"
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
                      )}
                    </div>
                  )}

                  {esAutoridad && cfgModal.requiereGabinetePsicopedagogico && (
                    <div>
                      <label className="block text-xs font-bold text-[#842029] uppercase tracking-wide mb-1">
                        Observación del Gabinete Psicopedagógico
                      </label>
                      <input
                        type="text"
                        value={intervencionGabineteObsModal}
                        onChange={(e) => setIntervencionGabineteObsModal(e.target.value)}
                        placeholder="Registro de entrevista, acuerdo o citación..."
                        className="w-full px-3 py-2 border border-[#f5c2c7] rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-[#842029]/20"
                      />
                    </div>
                  )}
                </div>
              );
            })()
          ) : (
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">
                Calificación (0,00 - 10,00)
              </label>
              <input
                type="text"
                value={valorModal}
                onChange={(e) => setValorModal(e.target.value)}
                placeholder="Ej: 8, 9.50, 10"
                className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
                required
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">
              Fecha
            </label>
            <input
              type="date"
              value={fechaModal}
              onChange={(e) => setFechaModal(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
              required
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide">
                Observación
              </label>
              <span className="text-[10px] font-semibold text-slate-400">
                {observacionModal.length}/1000
              </span>
            </div>
            <textarea
              value={observacionModal}
              maxLength={1000}
              onChange={(e) => setObservacionModal(e.target.value.slice(0, 1000))}
              placeholder="Detalles adicionales u observaciones pedagógicas (máx. 1000 caracteres)..."
              rows={2}
              className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
            />
          </div>

          {tipoModal === 'inasistencia' && (
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide">
                Certificado / Archivo adjunto (opcional — PDF, PNG o JPG)
              </label>
              <input
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
                onChange={handleArchivoCertificadoRegistro}
                className="block w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-[#1b2a4a] file:text-white hover:file:bg-[#243761] cursor-pointer"
              />
              {adjuntoNombreModal && (
                <div className="flex items-center justify-between text-xs bg-white px-2.5 py-1.5 rounded border border-slate-200">
                  <span className="font-medium text-blue-700 truncate">{adjuntoNombreModal}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setAdjuntoNombreModal('');
                      setAdjuntoTipoModal('');
                      setAdjuntoDataModal('');
                    }}
                    className="text-rose-600 hover:underline font-semibold ml-2 cursor-pointer"
                  >
                    Quitar
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="pt-4 flex justify-end gap-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-md transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={guardando}
              className="px-4 py-2 bg-[#1b2a4a] hover:bg-[#23365c] text-white text-xs font-semibold rounded-md transition-colors cursor-pointer"
            >
              {guardando ? 'Guardando...' : modoEdicion ? 'Actualizar' : 'Guardar'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Confirmación Baja Lógica */}
      <Modal
        isOpen={Boolean(registroABajar)}
        onClose={() => {
          if (!procesandoBaja) setRegistroABajar(null);
        }}
        title="Confirmar Baja Lógica"
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            ¿Confirma realizar la baja lógica de este registro académico
            {registroABajar && typeof registroABajar.alumno_id === 'object' && registroABajar.alumno_id
              ? ` del alumno ${registroABajar.alumno_id.apellido}, ${registroABajar.alumno_id.nombre}`
              : ''}
            ? El registro pasará a estado Inactivo y dejará de mostrarse en el listado activo.
          </p>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              disabled={procesandoBaja}
              onClick={() => setRegistroABajar(null)}
              className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-md transition-colors cursor-pointer disabled:opacity-60"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={procesandoBaja}
              onClick={handleConfirmarBajaLogica}
              className="px-4 py-2 bg-[#dc3545] hover:bg-red-700 text-white text-xs font-semibold rounded-md transition-colors cursor-pointer disabled:opacity-60"
            >
              {procesandoBaja ? 'Procesando...' : 'Confirmar Baja'}
            </button>
          </div>
        </div>
      </Modal>

      {/* Modal Solicitud de Baja Lógica (No Docente -> Director) */}
      <SolicitarBajaModal
        abierto={Boolean(solicitudBajaObjetivo)}
        objetivoTipo="RegistroAcademico"
        objetivoId={solicitudBajaObjetivo?._id || ''}
        objetivoTitulo={
          solicitudBajaObjetivo && typeof solicitudBajaObjetivo.alumno_id === 'object' && solicitudBajaObjetivo.alumno_id
            ? `${solicitudBajaObjetivo.alumno_id.apellido}, ${solicitudBajaObjetivo.alumno_id.nombre} (DNI ${solicitudBajaObjetivo.alumno_id.dni})`
            : 'Registro Académico'
        }
        objetivoDetalle={
          solicitudBajaObjetivo
            ? `${
                solicitudBajaObjetivo.tipo === 'nota'
                  ? 'Calificación'
                  : solicitudBajaObjetivo.tipo === 'inasistencia'
                  ? 'Inasistencia'
                  : 'Sanción'
              }: ${solicitudBajaObjetivo.valor} — ${
                typeof solicitudBajaObjetivo.materia_id === 'object'
                  ? solicitudBajaObjetivo.materia_id?.nombre_materia
                  : ''
              }`
            : ''
        }
        onClose={() => setSolicitudBajaObjetivo(null)}
        onSuccess={(msg) => {
          setMensajeEstado({ tipo: 'exito', texto: msg });
          cargarPendientesBaja();
        }}
      />
    </div>
  );
};

