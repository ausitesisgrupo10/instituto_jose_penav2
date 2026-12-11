/**
 * @archivo src/utils/pdfConsolidadoInstitucional.ts
 * @descripción Generadores PDF institucionales (jsPDF + autoTable) para reportes de Nóminas,
 * Estudiantes Multifiltro, Registros Académicos y Boletines con sello de Fecha y Hora.
 */

import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  construirNombreArchivoPdf,
  obtenerTextoFechaHora,
} from './fechaHoraPdf.js';

const COLOR_NAVY: [number, number, number] = [27, 42, 74];
const COLOR_GOLD: [number, number, number] = [197, 160, 89];
const COLOR_TEXT: [number, number, number] = [30, 41, 59];
const COLOR_MUTED: [number, number, number] = [100, 116, 139];

export interface RegistroConsolidadoPdfItem {
  legajo?: string;
  dni?: string;
  apellido?: string;
  nombre?: string;
  rol?: string;
  rol_display?: string;
  cargo?: string;
  asignatura?: string;
  turno?: string;
  telefono?: string;
  email?: string;
  direccion?: string;
  ciudad?: string;
  estado?: string;
  fecha_inicio?: string;
  fecha_fin?: string;
  fecha_nacimiento?: string;
  curso?: string;
  division?: string;
  barrio?: string;
  localidad?: string;
  provincia?: string;
  contacto?: string;
  promedio_general?: number | string | null;
  sanciones?: number;
}

export interface FilaPdfRegistroAcademico {
  dni: string;
  apellido: string;
  nombre: string;
  curso: string;
  division: string;
  materia: string;
  nota: string;
  trimestre: string;
  promedioGeneralMateria: string;
  cantidadSanciones: number;
}

function dibujarCabeceraLandscape(
  doc: jsPDF,
  titulo: string,
  subtitulo: string,
  fechaHoraTexto: string
): void {
  const pageWidth = doc.internal.pageSize.getWidth();
  doc.setFillColor(...COLOR_NAVY);
  doc.rect(0, 0, pageWidth, 24, 'F');
  doc.setFillColor(...COLOR_GOLD);
  doc.rect(0, 24, pageWidth, 1.5, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.text(titulo, 12, 10.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(subtitulo, 12, 18);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text(`Fecha y Hora: ${fechaHoraTexto}`, pageWidth - 12, 18, { align: 'right' });
}

function agregarNumeracionPaginas(doc: jsPDF, fechaHoraTexto: string): void {
  const totalPaginas = (doc as any).internal.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  for (let i = 1; i <= totalPaginas; i++) {
    doc.setPage(i);
    doc.setFontSize(7.5);
    doc.setTextColor(...COLOR_MUTED);
    doc.text(
      `Instituto José Peña — Emitido: ${fechaHoraTexto}`,
      12,
      pageHeight - 5
    );
    doc.text(
      `Página ${i} de ${totalPaginas}`,
      pageWidth - 12,
      pageHeight - 5,
      { align: 'right' }
    );
  }
}

/**
 * 1. Reportes Consolidados (No Docente / Director):
 * Descarga nómina de Docentes, No Docentes, Estudiantes y/o Otros Roles en PDF con fecha y hora.
 */
export function exportarReporteConsolidadoAPdf(opciones: {
  datos: RegistroConsolidadoPdfItem[];
  esDescargaTotal: boolean;
  nombreBaseArchivo: string;
  criteriosTexto?: string[];
}): string {
  const { datos, esDescargaTotal, nombreBaseArchivo, criteriosTexto = [] } = opciones;
  const ahora = new Date();
  const fechaHoraTexto = obtenerTextoFechaHora(ahora);

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const subtitulo = esDescargaTotal
    ? `Reporte Institucional Completo — Total de registros: ${datos.length}`
    : `Reporte Filtrado (${criteriosTexto.join(' | ') || 'Criterios aplicados'}) — Registros: ${datos.length}`;

  dibujarCabeceraLandscape(
    doc,
    'Instituto José Peña — Reporte Institucional y Estadísticas',
    subtitulo,
    fechaHoraTexto
  );

  const docentesYNoDocentes = datos.filter(
    (r) => r.rol === 'Docente' || r.rol === 'No Docente'
  );
  const estudiantes = datos.filter((r) => r.rol === 'Alumno');
  const otrosRoles = datos.filter(
    (r) => r.rol !== 'Docente' && r.rol !== 'No Docente' && r.rol !== 'Alumno'
  );

  let startY = 30;

  if (docentesYNoDocentes.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(...COLOR_NAVY);
    doc.text(`Nómina de Personal Docente y No Docente (${docentesYNoDocentes.length})`, 12, startY);

    autoTable(doc, {
      startY: startY + 2.5,
      margin: { left: 8, right: 8, bottom: 12 },
      head: [
        [
          'Legajo',
          'DNI',
          'Apellido',
          'Nombre',
          'Rol',
          'Asignatura',
          'Turno',
          'Teléfono',
          'Email',
          'Dirección',
          'Ciudad',
          'Estado',
          'F. Inicio',
          'F. Fin',
        ],
      ],
      body: docentesYNoDocentes.map((r) => [
        r.legajo || '-',
        r.dni || '-',
        r.apellido || '-',
        r.nombre || '-',
        r.rol || '-',
        r.asignatura || '-',
        r.turno || '-',
        r.telefono || '-',
        r.email || '-',
        r.direccion || '-',
        r.ciudad || '-',
        r.estado || 'Activo',
        r.fecha_inicio || '-',
        r.fecha_fin || '-',
      ]),
      styles: {
        font: 'helvetica',
        fontSize: 6.3,
        cellPadding: 1.5,
        textColor: COLOR_TEXT,
        lineColor: [226, 232, 240],
        lineWidth: 0.15,
        overflow: 'linebreak',
      },
      headStyles: {
        fillColor: COLOR_NAVY,
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 6.3,
      },
      alternateRowStyles: { fillColor: [248, 250, 252] },
    });

    startY = ((doc as any).lastAutoTable?.finalY || startY) + 8;
  }

  if (estudiantes.length > 0) {
    if (startY > 170) {
      doc.addPage();
      dibujarCabeceraLandscape(
        doc,
        'Instituto José Peña — Reporte Institucional y Estadísticas',
        subtitulo,
        fechaHoraTexto
      );
      startY = 30;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(...COLOR_NAVY);
    doc.text(`Nómina de Estudiantes (${estudiantes.length})`, 12, startY);

    autoTable(doc, {
      startY: startY + 2.5,
      margin: { left: 8, right: 8, bottom: 12 },
      head: [
        [
          'Nombre',
          'Apellido',
          'DNI',
          'Rol',
          'Estado',
          'F. Nac.',
          'Curso',
          'Div.',
          'Turno',
          'Dirección',
          'Barrio',
          'Localidad',
          'Provincia',
          'Contacto',
          'Prom.',
          'Sanc.',
        ],
      ],
      body: estudiantes.map((r) => [
        r.nombre || '-',
        r.apellido || '-',
        r.dni || '-',
        r.rol || 'Alumno',
        r.estado || 'Activo',
        r.fecha_nacimiento || '-',
        r.curso || '-',
        r.division || '-',
        r.turno || '-',
        r.direccion || '-',
        r.barrio || '-',
        r.localidad || '-',
        r.provincia || '-',
        r.contacto || '-',
        r.promedio_general !== '' && r.promedio_general !== undefined && r.promedio_general !== null
          ? Number(r.promedio_general).toFixed(2)
          : '-',
        String(r.sanciones ?? 0),
      ]),
      styles: {
        font: 'helvetica',
        fontSize: 6.0,
        cellPadding: 1.4,
        textColor: COLOR_TEXT,
        lineColor: [226, 232, 240],
        lineWidth: 0.15,
        overflow: 'linebreak',
      },
      headStyles: {
        fillColor: COLOR_NAVY,
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 6.0,
      },
      alternateRowStyles: { fillColor: [248, 250, 252] },
    });

    startY = ((doc as any).lastAutoTable?.finalY || startY) + 8;
  }

  if (otrosRoles.length > 0) {
    if (startY > 170) {
      doc.addPage();
      dibujarCabeceraLandscape(
        doc,
        'Instituto José Peña — Reporte Institucional y Estadísticas',
        subtitulo,
        fechaHoraTexto
      );
      startY = 30;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(...COLOR_NAVY);
    doc.text(`Otros Roles (${otrosRoles.length})`, 12, startY);

    autoTable(doc, {
      startY: startY + 2.5,
      margin: { left: 8, right: 8, bottom: 12 },
      head: [
        [
          'Legajo',
          'DNI',
          'Apellido',
          'Nombre',
          'Rol',
          'Cargo',
          'Turno',
          'Teléfono',
          'Email',
          'Dirección',
          'Ciudad',
          'Estado',
        ],
      ],
      body: otrosRoles.map((r) => [
        r.legajo || '-',
        r.dni || '-',
        r.apellido || '-',
        r.nombre || '-',
        r.rol_display || r.rol || '-',
        r.cargo || '-',
        r.turno || '-',
        r.telefono || '-',
        r.email || '-',
        r.direccion || '-',
        r.ciudad || '-',
        r.estado || 'Activo',
      ]),
      styles: {
        font: 'helvetica',
        fontSize: 6.5,
        cellPadding: 1.6,
        textColor: COLOR_TEXT,
        lineColor: [226, 232, 240],
        lineWidth: 0.15,
        overflow: 'linebreak',
      },
      headStyles: {
        fillColor: COLOR_NAVY,
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 6.5,
      },
      alternateRowStyles: { fillColor: [248, 250, 252] },
    });
  }

  agregarNumeracionPaginas(doc, fechaHoraTexto);
  const nombreArchivo = construirNombreArchivoPdf(nombreBaseArchivo, ahora);
  doc.save(nombreArchivo);
  return nombreArchivo;
}

/**
 * 2. Exportación PDF para Buscador Multifiltro de Estudiantes (No Docente InicioView):
 */
export function exportarEstudiantesMultifiltroAPdf(
  registros: RegistroConsolidadoPdfItem[],
  nombreBaseArchivo: string
): string {
  return exportarReporteConsolidadoAPdf({
    datos: registros.map((r) => ({ ...r, rol: 'Alumno' })),
    esDescargaTotal: nombreBaseArchivo.includes('Todos'),
    nombreBaseArchivo,
  });
}

/**
 * 3. Exportación PDF para Registros Académicos / Calificaciones (reemplaza exportación Excel):
 */
export function exportarRegistrosAcademicosAPdf(
  filas: FilaPdfRegistroAcademico[],
  nombreBaseArchivo: string = 'Registros_y_Sanciones',
  tituloReporte: string = 'Instituto José Peña — Reporte de Registros Académicos'
): string {
  const ahora = new Date();
  const fechaHoraTexto = obtenerTextoFechaHora(ahora);

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  dibujarCabeceraLandscape(
    doc,
    tituloReporte,
    `Total de registros exportados: ${filas.length}`,
    fechaHoraTexto
  );

  autoTable(doc, {
    startY: 29,
    margin: { left: 10, right: 10, bottom: 12 },
    head: [
      [
        '#',
        'DNI',
        'Apellido',
        'Nombre',
        'Curso',
        'División',
        'Materia',
        'Nota / Valor',
        'Trimestre',
        'Prom. Gral. Materia',
        'Sanciones',
      ],
    ],
    body: filas.map((f, idx) => [
      String(idx + 1),
      f.dni || '-',
      f.apellido || '-',
      f.nombre || '-',
      f.curso || '-',
      f.division || '-',
      f.materia || '-',
      f.nota || '-',
      f.trimestre || '-',
      f.promedioGeneralMateria || '-',
      String(f.cantidadSanciones ?? 0),
    ]),
    styles: {
      font: 'helvetica',
      fontSize: 7.5,
      cellPadding: 2,
      textColor: COLOR_TEXT,
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: COLOR_NAVY,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.5,
    },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  agregarNumeracionPaginas(doc, fechaHoraTexto);
  const nombreArchivo = construirNombreArchivoPdf(nombreBaseArchivo, ahora);
  doc.save(nombreArchivo);
  return nombreArchivo;
}

export interface DocenteAbmPdfItem {
  legajo?: string;
  dni?: string;
  apellido?: string;
  nombre?: string;
  localidad?: string;
  ciudad?: string;
  direccion?: string;
  telefono?: string;
  area_materia?: string;
  categoria?: string;
  fecha_inicio?: string;
  fecha_fin?: string;
  estado?: string;
  cant_inasistencias_justificadas?: number;
  cant_inasistencias_injustificadas?: number;
  cant_actas?: number;
}

/**
 * 4. Exportación PDF exclusiva para el módulo ABM Docente:
 * Columnas: Legajo, DNI, Apellido y Nombre, Localidad, Dirección, Teléfono, Asignatura,
 * Categoría, Inicio, Fin, Estado, Cant. Inasistencias Justificadas,
 * Cant. Inasistencias Injustificadas, Actas.
 */
export function exportarReporteAbmDocentesAPdf(
  datos: DocenteAbmPdfItem[],
  criteriosTexto: string[] = [],
  nombreBaseArchivo: string = 'Reporte_ABM_Docentes'
): string {
  const ahora = new Date();
  const fechaHoraTexto = obtenerTextoFechaHora(ahora);

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const subtitulo =
    criteriosTexto.length > 0
      ? `Nómina Docente Filtrada (${criteriosTexto.join(' | ')}) — Registros: ${datos.length}`
      : `Nómina Docente Completa — Total de registros: ${datos.length}`;

  dibujarCabeceraLandscape(
    doc,
    'Instituto José Peña — Reporte ABM Docente',
    subtitulo,
    fechaHoraTexto
  );

  autoTable(doc, {
    startY: 29,
    margin: { left: 6, right: 6, bottom: 12 },
    head: [
      [
        'Legajo',
        'DNI',
        'Apellido y Nombre',
        'Localidad',
        'Dirección',
        'Teléfono',
        'Asignatura',
        'Categoría',
        'Inicio',
        'Fin',
        'Estado',
        'Cant. Inasistencias Justificadas',
        'Cant. Inasistencias Injustificadas',
        'Actas',
      ],
    ],
    body: datos.map((d) => {
      const apellidoNombre = [d.apellido, d.nombre].filter(Boolean).join(', ') || '-';
      return [
        d.legajo || '-',
        d.dni || '-',
        apellidoNombre,
        d.localidad || d.ciudad || 'Córdoba',
        d.direccion || '-',
        d.telefono || '-',
        d.area_materia || '-',
        d.categoria || '-',
        d.fecha_inicio || '-',
        d.fecha_fin || '-',
        d.estado || 'Activo',
        String(d.cant_inasistencias_justificadas ?? 0),
        String(d.cant_inasistencias_injustificadas ?? 0),
        String(d.cant_actas ?? 0),
      ];
    }),
    styles: {
      font: 'helvetica',
      fontSize: 5.8,
      cellPadding: 1.3,
      textColor: COLOR_TEXT,
      lineColor: [226, 232, 240],
      lineWidth: 0.15,
      overflow: 'linebreak',
      valign: 'middle',
    },
    headStyles: {
      fillColor: COLOR_NAVY,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 5.8,
      halign: 'center',
    },
    columnStyles: {
      0: { cellWidth: 18 },
      1: { cellWidth: 17 },
      2: { cellWidth: 31 },
      3: { cellWidth: 18 },
      4: { cellWidth: 32 },
      5: { cellWidth: 21 },
      6: { cellWidth: 28 },
      7: { cellWidth: 16, halign: 'center' },
      8: { cellWidth: 17, halign: 'center' },
      9: { cellWidth: 17, halign: 'center' },
      10: { cellWidth: 14, halign: 'center' },
      11: { cellWidth: 22, halign: 'center' },
      12: { cellWidth: 22, halign: 'center' },
      13: { cellWidth: 12, halign: 'center' },
    },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  agregarNumeracionPaginas(doc, fechaHoraTexto);
  const nombreArchivo = construirNombreArchivoPdf(nombreBaseArchivo, ahora);
  doc.save(nombreArchivo);
  return nombreArchivo;
}

export interface PanelDirectivoPdfPayload {
  cantidadAlumnos: number;
  plantelDocente: number;
  inasistenciasGeneral: number;
  sancionesGeneral: number;
  desaprobadosGeneral: number;
  aprobadosGeneral: number;
  promedioAcademico: number;
  detalles: {
    alumnos: Array<{
      dni: string;
      nombreCompleto: string;
      cursoDivision: string;
      turno: string;
      tutorPadre: string;
      inasistencias: number;
      sanciones: number;
      promedio: number;
      estado: string;
    }>;
    docentes: Array<{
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
    }>;
    inasistencias: Array<{
      dni: string;
      nombreCompleto: string;
      rol: string;
      cursoArea: string;
      justificadas: number;
      injustificadas: number;
      cantidad: number;
      ultimaFecha: string;
      detalle: string;
    }>;
    sanciones: Array<{
      dni: string;
      nombreCompleto: string;
      cursoDivision: string;
      turno: string;
      tutorPadre: string;
      cantidad: number;
      ultimaFecha: string;
      detalle: string;
    }>;
    desaprobados: Array<{
      dni: string;
      nombreCompleto: string;
      cursoDivision: string;
      turno: string;
      materiasDetalle: string;
      cantidad: number;
      menorNota: number;
      promedio: number;
    }>;
    aprobados: Array<{
      dni: string;
      nombreCompleto: string;
      cursoDivision: string;
      turno: string;
      materiasDetalle: string;
      cantidad: number;
      mayorNota: number;
      promedio: number;
    }>;
    promedios: Array<{
      dni: string;
      nombreCompleto: string;
      cursoDivision: string;
      turno: string;
      notasCargadas: number;
      aprobadas: number;
      desaprobadas: number;
      promedio: number;
    }>;
  };
}

/**
 * 5. Panel Directivo Completo (Director):
 * Descarga en un único PDF el resumen general de los 7 indicadores y todas sus grillas relacionadas
 * ordenadas del mayor al menor valor numérico.
 */
export function exportarPanelDirectivoCompletoAPdf(payload: PanelDirectivoPdfPayload): string {
  const ahora = new Date();
  const fechaHoraTexto = obtenerTextoFechaHora(ahora);
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  dibujarCabeceraLandscape(
    doc,
    'Instituto José Peña — Panel Directivo (Consolidado General)',
    'Resumen Institucional y Grillas Detalladas (Ordenadas de Mayor a Menor)',
    fechaHoraTexto
  );

  let startY = 30;

  const tablaConfigBase = {
    margin: { left: 8, right: 8, bottom: 12 },
    styles: {
      font: 'helvetica' as const,
      fontSize: 6.5,
      cellPadding: 1.5,
      textColor: COLOR_TEXT,
      lineColor: [226, 232, 240] as [number, number, number],
      lineWidth: 0.15,
      overflow: 'linebreak' as const,
    },
    headStyles: {
      fillColor: COLOR_NAVY,
      textColor: [255, 255, 255] as [number, number, number],
      fontStyle: 'bold' as const,
      fontSize: 6.5,
    },
    alternateRowStyles: { fillColor: [248, 250, 252] as [number, number, number] },
  };

  const agregarSeccion = (
    titulo: string,
    head: string[][],
    body: string[][]
  ) => {
    if (startY > 168) {
      doc.addPage();
      dibujarCabeceraLandscape(
        doc,
        'Instituto José Peña — Panel Directivo (Consolidado General)',
        titulo,
        fechaHoraTexto
      );
      startY = 30;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(...COLOR_NAVY);
    doc.text(titulo, 10, startY);

    autoTable(doc, {
      ...tablaConfigBase,
      startY: startY + 2.5,
      head,
      body: body.length > 0 ? body : [['Sin registros cargados para este indicador', ...Array(Math.max(0, head[0].length - 1)).fill('-')]],
    });

    startY = ((doc as any).lastAutoTable?.finalY || startY) + 8;
  };

  agregarSeccion(
    'Resumen General de Indicadores Institucionales',
    [['Indicador', 'Valor Actual']],
    [
      ['Cantidad de Alumnos (Activos)', String(payload.cantidadAlumnos)],
      ['Plantel Docente (Activos)', String(payload.plantelDocente)],
      ['Inasistencias General', String(payload.inasistenciasGeneral)],
      ['Sanciones General', String(payload.sancionesGeneral)],
      ['Desaprobados General', String(payload.desaprobadosGeneral)],
      ['Aprobados General', String(payload.aprobadosGeneral)],
      ['Promedio Académico Global', payload.promedioAcademico.toFixed(2)],
    ]
  );

  agregarSeccion(
    `1. Cantidad de Alumnos (${payload.detalles.alumnos.length}) — Mayor a menor promedio`,
    [['DNI', 'Apellido y Nombre', 'Curso / División', 'Turno', 'Tutor / Padre', 'Inasist.', 'Sanc.', 'Promedio', 'Estado']],
    payload.detalles.alumnos.map((a) => [
      a.dni,
      a.nombreCompleto,
      a.cursoDivision,
      a.turno,
      a.tutorPadre,
      String(a.inasistencias),
      String(a.sanciones),
      a.promedio.toFixed(2),
      a.estado,
    ])
  );

  agregarSeccion(
    `2. Plantel Docente (${payload.detalles.docentes.length}) — Mayor a menor carga de materias`,
    [['Legajo', 'DNI', 'Apellido y Nombre', 'Categoría', 'Asignatura', 'Turno', 'Materias Asignadas', 'Cant. Mat.', 'Inasist.', 'Estado']],
    payload.detalles.docentes.map((d) => [
      d.legajo,
      d.dni,
      d.nombreCompleto,
      d.categoria,
      d.asignatura,
      d.turno,
      d.materiasAsignadas,
      String(d.cantMaterias),
      String(d.inasistencias),
      d.estado,
    ])
  );

  agregarSeccion(
    `3. Inasistencias General (Total: ${payload.inasistenciasGeneral}) — Mayor a menor cantidad`,
    [['DNI', 'Apellido y Nombre', 'Rol', 'Curso / Área', 'Justificadas', 'Injustificadas', 'Total Inasist.', 'Última Fecha', 'Detalle / Motivo']],
    payload.detalles.inasistencias.map((i) => [
      i.dni,
      i.nombreCompleto,
      i.rol,
      i.cursoArea,
      String(i.justificadas),
      String(i.injustificadas),
      String(i.cantidad),
      i.ultimaFecha,
      i.detalle,
    ])
  );

  agregarSeccion(
    `4. Sanciones General (Total: ${payload.sancionesGeneral}) — Mayor a menor cantidad`,
    [['DNI', 'Apellido y Nombre', 'Curso / División', 'Turno', 'Tutor / Padre', 'Cant. Sanciones', 'Última Fecha', 'Detalle']],
    payload.detalles.sanciones.map((s) => [
      s.dni,
      s.nombreCompleto,
      s.cursoDivision,
      s.turno,
      s.tutorPadre,
      String(s.cantidad),
      s.ultimaFecha,
      s.detalle,
    ])
  );

  agregarSeccion(
    `5. Desaprobados General (Total: ${payload.desaprobadosGeneral}) — Mayor a menor cantidad`,
    [['DNI', 'Apellido y Nombre', 'Curso / División', 'Turno', 'Detalle / Materias', 'Cant. Desapr.', 'Menor Nota', 'Promedio']],
    payload.detalles.desaprobados.map((d) => [
      d.dni,
      d.nombreCompleto,
      d.cursoDivision,
      d.turno,
      d.materiasDetalle,
      String(d.cantidad),
      d.menorNota.toFixed(2),
      d.promedio.toFixed(2),
    ])
  );

  agregarSeccion(
    `6. Aprobados General (Total: ${payload.aprobadosGeneral}) — Mayor a menor cantidad`,
    [['DNI', 'Apellido y Nombre', 'Curso / División', 'Turno', 'Detalle / Materias', 'Cant. Aprob.', 'Mayor Nota', 'Promedio']],
    payload.detalles.aprobados.map((a) => [
      a.dni,
      a.nombreCompleto,
      a.cursoDivision,
      a.turno,
      a.materiasDetalle,
      String(a.cantidad),
      a.mayorNota.toFixed(2),
      a.promedio.toFixed(2),
    ])
  );

  agregarSeccion(
    `7. Promedio Académico Global (${payload.promedioAcademico.toFixed(2)}) — Mayor a menor promedio`,
    [['DNI', 'Apellido y Nombre', 'Curso / División', 'Turno', 'Notas Cargadas', 'Aprobadas', 'Desaprobadas', 'Promedio']],
    payload.detalles.promedios.map((p) => [
      p.dni,
      p.nombreCompleto,
      p.cursoDivision,
      p.turno,
      String(p.notasCargadas),
      String(p.aprobadas),
      String(p.desaprobadas),
      p.promedio.toFixed(2),
    ])
  );

  agregarNumeracionPaginas(doc, fechaHoraTexto);
  const nombreArchivo = construirNombreArchivoPdf('Reporte_Directivo_Consolidado', ahora);
  doc.save(nombreArchivo);
  return nombreArchivo;
}


