/**
 * @archivo src/utils/pdfAuditoriaDgipe.ts
 * @descripción Generadores PDF oficiales A4 (jsPDF + autoTable) para auditoría e inspección DGIPE del Instituto José Peña:
 *   1) Acta Volante / Sábana de Calificaciones por Curso
 *   2) Libro de Disciplina y Convivencia Escolar
 */

import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { construirNombreArchivoPdf, obtenerTextoFechaHora } from './fechaHoraPdf.js';

const COLOR_NAVY: [number, number, number] = [24, 36, 59]; // #18243b
const COLOR_NAVY_ALT: [number, number, number] = [27, 42, 74]; // #1b2a4a
const COLOR_ROJO_INST: [number, number, number] = [164, 22, 26]; // #a4161a
const COLOR_BORDO: [number, number, number] = [132, 32, 41]; // #842029
const COLOR_VERDE: [number, number, number] = [15, 81, 50]; // #0f5132
const COLOR_TEXT: [number, number, number] = [30, 41, 59];
const COLOR_MUTED: [number, number, number] = [100, 116, 139];

export interface FilaSabanaPdf {
  dni: string;
  estudiante: string;
  cursoDivisionTurno: string;
  materia: string;
  t1: string;
  t2: string;
  t3: string;
  promedio: string;
  condicion: string;
}

export interface FilaDisciplinaPdf {
  fecha: string;
  estudianteDni: string;
  cursoDivisionTurno: string;
  gravedad: string;
  articuloAEC: string;
  observacion: string;
  descargoAlumno: string;
  estadoNotificacion: string;
  fechaNotificacionTutor: string;
  condicionalidadYGabinete?: string;
}

function dibujarMembreteInstitucional(
  doc: jsPDF,
  tituloDocumento: string,
  subtitulo: string,
  fechaHoraTexto: string,
  colorFranja: [number, number, number] = COLOR_ROJO_INST
): void {
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFillColor(...COLOR_NAVY);
  doc.rect(0, 0, pageWidth, 25, 'F');
  doc.setFillColor(...colorFranja);
  doc.rect(0, 25, pageWidth, 1.5, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12.5);
  doc.text('INSTITUTO JOSÉ PEÑA · DIRECCIÓN GENERAL DE INSTITUTOS PRIVADOS DE ENSEÑANZA (DGIPE)', 12, 9.5);

  doc.setFontSize(10.5);
  doc.text(tituloDocumento, 12, 16.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(subtitulo, 12, 22);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text(`Emitido: ${fechaHoraTexto}`, pageWidth - 12, 22, { align: 'right' });
}

function dibujarFirmaDireccionYPaginacion(
  doc: jsPDF,
  fechaHoraTexto: string,
  nombreDirector: string
): void {
  const totalPaginas = (doc as any).internal.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  // Bloque de firma al pie de la última página
  doc.setPage(totalPaginas);
  const lastY = ((doc as any).lastAutoTable?.finalY as number | undefined) || 60;
  let firmaY = lastY + 18;
  if (firmaY > pageHeight - 24) {
    doc.addPage();
    firmaY = 38;
  }

  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.35);

  // Firma Secretaría / Responsable
  doc.line(22, firmaY, 92, firmaY);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...COLOR_TEXT);
  doc.text('Secretaría Académica / Preceptoría', 57, firmaY + 4.5, { align: 'center' });

  // Firma y Sello Dirección
  doc.line(pageWidth - 95, firmaY, pageWidth - 20, firmaY);
  doc.setFont('helvetica', 'bold');
  doc.text(nombreDirector || 'Dirección Institucional', pageWidth - 57.5, firmaY + 4.5, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...COLOR_MUTED);
  doc.text('Firma y Sello del Director · Apto Inspección DGIPE', pageWidth - 57.5, firmaY + 8.5, {
    align: 'center',
  });

  // Numeración en todas las páginas
  for (let i = 1; i <= totalPaginas; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...COLOR_MUTED);
    doc.text(
      `Instituto José Peña — Documento Oficial de Auditoría · Descargado: ${fechaHoraTexto}`,
      12,
      pageHeight - 6
    );
    doc.text(`Página ${i} de ${totalPaginas}`, pageWidth - 12, pageHeight - 6, { align: 'right' });
  }
}

/**
 * Opción 1: Acta Volante / Sábana de Calificaciones por Curso (A4)
 */
export function exportarActaVolanteSabanaPdf(opciones: {
  filas: FilaSabanaPdf[];
  criteriosResumen: string;
  promedioGlobal: string;
  nombreDirector: string;
}): string {
  const { filas, criteriosResumen, promedioGlobal, nombreDirector } = opciones;
  const ahora = new Date();
  const fechaHoraTexto = obtenerTextoFechaHora(ahora);

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  dibujarMembreteInstitucional(
    doc,
    'ACTA VOLANTE / SÁBANA DE CALIFICACIONES POR CURSO',
    `${criteriosResumen} · Promedio del corte: ${promedioGlobal}`,
    fechaHoraTexto,
    COLOR_NAVY_ALT
  );

  autoTable(doc, {
    startY: 31,
    margin: { left: 10, right: 10, bottom: 16 },
    head: [
      [
        '#',
        'DNI',
        'Estudiante',
        'Curso / División (Turno)',
        'Materia',
        '1° Trim.',
        '2° Trim.',
        '3° Trim.',
        'Prom. Final',
        'Condición DGIPE',
      ],
    ],
    body:
      filas.length > 0
        ? filas.map((f, idx) => [
            String(idx + 1),
            f.dni || '-',
            f.estudiante || '-',
            f.cursoDivisionTurno || '-',
            f.materia || '-',
            f.t1 || '-',
            f.t2 || '-',
            f.t3 || '-',
            f.promedio || '-',
            f.condicion || '-',
          ])
        : [['-', '-', 'Sin calificaciones registradas para los filtros seleccionados', '-', '-', '-', '-', '-', '-', '-']],
    styles: {
      font: 'helvetica',
      fontSize: 7.5,
      cellPadding: 2,
      textColor: COLOR_TEXT,
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
      valign: 'middle',
    },
    headStyles: {
      fillColor: COLOR_NAVY,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.5,
    },
    columnStyles: {
      0: { cellWidth: 9, halign: 'center' },
      1: { cellWidth: 21, halign: 'center' },
      2: { cellWidth: 44 },
      3: { cellWidth: 42 },
      4: { cellWidth: 44 },
      5: { cellWidth: 18, halign: 'center' },
      6: { cellWidth: 18, halign: 'center' },
      7: { cellWidth: 18, halign: 'center' },
      8: { cellWidth: 22, halign: 'center', fontStyle: 'bold' },
      9: { cellWidth: 38, halign: 'center' },
    },
    didParseCell: (data) => {
      if (data.section === 'body' && data.column.index === 9) {
        const val = String(data.cell.raw || '');
        if (val === 'Regular') {
          data.cell.styles.textColor = COLOR_VERDE;
          data.cell.styles.fontStyle = 'bold';
        } else if (val === 'Coloquio Diciembre') {
          data.cell.styles.textColor = [146, 64, 14];
          data.cell.styles.fontStyle = 'bold';
        } else if (val === 'Examen Febrero') {
          data.cell.styles.textColor = COLOR_ROJO_INST;
          data.cell.styles.fontStyle = 'bold';
        }
      }
    },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  dibujarFirmaDireccionYPaginacion(doc, fechaHoraTexto, nombreDirector);
  const nombreArchivo = construirNombreArchivoPdf('Acta_Volante_Sabana_Calificaciones', ahora);
  doc.save(nombreArchivo);
  return nombreArchivo;
}

/**
 * Opción 2: Libro de Disciplina y Convivencia Escolar (A4)
 */
export function exportarLibroDisciplinaPdf(opciones: {
  filas: FilaDisciplinaPdf[];
  criteriosResumen: string;
  pendientesFirma: number;
  nombreDirector: string;
}): string {
  const { filas, criteriosResumen, pendientesFirma, nombreDirector } = opciones;
  const ahora = new Date();
  const fechaHoraTexto = obtenerTextoFechaHora(ahora);

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  dibujarMembreteInstitucional(
    doc,
    'LIBRO OFICIAL DE DISCIPLINA Y CONVIVENCIA ESCOLAR (AEC)',
    `${criteriosResumen} · Total actas: ${filas.length} · Pendientes de acuse tutor: ${pendientesFirma}`,
    fechaHoraTexto,
    COLOR_BORDO
  );

  autoTable(doc, {
    startY: 31,
    margin: { left: 10, right: 10, bottom: 16 },
    head: [
      [
        '#',
        'Fecha',
        'Estudiante (DNI)',
        'Curso / Div. (Turno)',
        'Gravedad (RN-03)',
        'Artículo AEC',
        'Hecho / Motivo',
        'Descargo del Alumno',
        'Estado Legal / Gabinete',
        'Notif. Tutor',
      ],
    ],
    body:
      filas.length > 0
        ? filas.map((f, idx) => [
            String(idx + 1),
            f.fecha || '-',
            f.estudianteDni || '-',
            f.cursoDivisionTurno || '-',
            f.gravedad || '-',
            f.articuloAEC || 'Sin especificar',
            f.observacion || '-',
            f.descargoAlumno || 'Sin descargo asentado',
            f.condicionalidadYGabinete
              ? `${f.estadoNotificacion || 'Registrada'}\n${f.condicionalidadYGabinete}`
              : f.estadoNotificacion || 'Registrada',
            f.fechaNotificacionTutor || 'Pendiente',
          ])
        : [['-', '-', 'Sin sanciones disciplinarias registradas para los filtros actuales', '-', '-', '-', '-', '-', '-', '-']],
    styles: {
      font: 'helvetica',
      fontSize: 7.0,
      cellPadding: 1.8,
      textColor: COLOR_TEXT,
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
      overflow: 'linebreak',
      valign: 'middle',
    },
    headStyles: {
      fillColor: COLOR_NAVY,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.2,
    },
    columnStyles: {
      0: { cellWidth: 8, halign: 'center' },
      1: { cellWidth: 20, halign: 'center' },
      2: { cellWidth: 34 },
      3: { cellWidth: 30 },
      4: { cellWidth: 28, halign: 'center' },
      5: { cellWidth: 23 },
      6: { cellWidth: 42 },
      7: { cellWidth: 37 },
      8: { cellWidth: 35, halign: 'center' },
      9: { cellWidth: 20, halign: 'center' },
    },
    didParseCell: (data) => {
      if (data.section === 'body' && data.column.index === 8) {
        const val = String(data.cell.raw || '');
        if (val === 'Firmada / Acuse de Recibo') {
          data.cell.styles.textColor = COLOR_VERDE;
          data.cell.styles.fontStyle = 'bold';
        } else if (val === 'Registrada') {
          data.cell.styles.textColor = COLOR_BORDO;
          data.cell.styles.fontStyle = 'bold';
        }
      }
    },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  dibujarFirmaDireccionYPaginacion(doc, fechaHoraTexto, nombreDirector);
  const nombreArchivo = construirNombreArchivoPdf('Libro_Disciplina_Convivencia', ahora);
  doc.save(nombreArchivo);
  return nombreArchivo;
}
