/**
 * @archivo src/utils/pdfGestionDirectiva.ts
 * @descripción Motor unificado de generación de Reportes Ejecutivos en PDF (jsPDF + autoTable)
 * para Gestión Directiva del Instituto "José Peña" (Nivel Secundario).
 * Incluye encabezado institucional, filtros aplicados, KPIs resumidos arriba del detalle,
 * marca temporal dd-mm-aaaa hh:mm, trazabilidad no editable y bloque oficial de firmas.
 */

import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { IUser } from '../types.js';
import {
  construirNombreArchivoPdf,
  obtenerTextoFechaHora,
} from './fechaHoraPdf.js';

export type TipoReporteEjecutivoClient =
  | 'rendimiento_semaforo'
  | 'alertas_tempranas'
  | 'asistencias_consolidado'
  | 'convivencia_sanciones'
  | 'personal_novedades'
  | 'auditoria_cierre';

export interface ReporteKPIClient {
  id: string;
  label: string;
  valor: string | number;
  sublabel?: string;
  tono: 'neutral' | 'verde' | 'amarillo' | 'rojo' | 'navy';
}

export interface ReporteColumnaClient {
  key: string;
  label: string;
  align?: 'left' | 'center' | 'right';
  tipo?: 'texto' | 'numero' | 'fecha' | 'semaforo' | 'estado';
  anchoPdf?: number;
}

export interface ReporteFilaClient {
  id: string;
  celdas: Record<string, string | number>;
  semaforo?: 'verde' | 'amarillo' | 'rojo' | 'gris';
  tonoFila?: 'normal' | 'preventivo' | 'critico';
}

export interface ReporteEjecutivoClientPayload {
  tipoReporte: TipoReporteEjecutivoClient;
  titulo: string;
  subtitulo: string;
  proposito: string;
  nombreArchivoBase: string;
  orientacionPdf: 'portrait' | 'landscape';
  cicloLectivo: number;
  emitidoEnTexto: string;
  filtrosAplicados: Array<{ label: string; valor: string }>;
  opcionesFiltro: {
    cursosDivisiones: string[];
    periodosTrimestre?: Array<{
      trimestre: number;
      anioLectivo: number;
      estado: string;
      actualizadoPorNombre: string;
      fechaCambioTexto: string;
    }>;
  };
  kpis: ReporteKPIClient[];
  columnas: ReporteColumnaClient[];
  filas: ReporteFilaClient[];
  totalRegistros: number;
  notaMetodologica: string;
}

const COLOR_NAVY: [number, number, number] = [27, 42, 74];
const COLOR_GOLD: [number, number, number] = [197, 160, 89];
const COLOR_TEXT: [number, number, number] = [30, 41, 59];
const COLOR_MUTED: [number, number, number] = [100, 116, 139];
const COLOR_BORDER: [number, number, number] = [203, 213, 225];

function resolverPaletaTono(tono: ReporteKPIClient['tono']): {
  bg: [number, number, number];
  border: [number, number, number];
  text: [number, number, number];
  accent: [number, number, number];
} {
  switch (tono) {
    case 'verde':
      return {
        bg: [236, 253, 245],
        border: [167, 243, 208],
        text: [15, 81, 50],
        accent: [16, 185, 129],
      };
    case 'amarillo':
      return {
        bg: [255, 251, 235],
        border: [253, 230, 138],
        text: [146, 64, 14],
        accent: [245, 158, 11],
      };
    case 'rojo':
      return {
        bg: [254, 242, 242],
        border: [254, 202, 202],
        text: [153, 27, 27],
        accent: [220, 38, 38],
      };
    case 'navy':
      return {
        bg: [239, 246, 255],
        border: [191, 219, 254],
        text: [27, 42, 74],
        accent: [37, 99, 235],
      };
    default:
      return {
        bg: [248, 250, 252],
        border: [226, 232, 240],
        text: [51, 65, 85],
        accent: [100, 116, 139],
      };
  }
}

export function exportarPDFGestionDirectiva(
  payload: ReporteEjecutivoClientPayload,
  usuario?: IUser | null
): string {
  const ahora = new Date();
  const fechaHoraTexto = obtenerTextoFechaHora(ahora); // dd-mm-aaaa hh:mm

  const doc = new jsPDF({
    orientation: payload.orientacionPdf || 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 12;
  const contentWidth = pageWidth - marginX * 2;

  const responsableNombre = usuario
    ? `${usuario.apellido || ''}, ${usuario.nombre || ''} (${usuario.rol || 'Director'}${usuario.dni ? ` · DNI ${usuario.dni}` : ''})`
    : 'Equipo Directivo · Instituto José Peña';

  // 1. Encabezado Institucional Oficial
  doc.setFillColor(...COLOR_NAVY);
  doc.rect(0, 0, pageWidth, 25, 'F');
  doc.setFillColor(...COLOR_GOLD);
  doc.rect(0, 25, pageWidth, 1.4, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('INSTITUTO "JOSÉ PEÑA" · NIVEL SECUNDARIO · REPORTE OFICIAL DE GESTIÓN', marginX, 7.5);

  doc.setFontSize(13.5);
  doc.text(payload.titulo, marginX, 14.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  const subtituloRecortado = doc.splitTextToSize(payload.subtitulo, contentWidth - 68)[0] || payload.subtitulo;
  doc.text(subtituloRecortado, marginX, 20.5);

  // Bloque derecho de emisión en dd-mm-aaaa hh:mm
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text(`Emitido: ${fechaHoraTexto}`, pageWidth - marginX, 10, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text('Instantánea no editable · Archivo institucional', pageWidth - marginX, 15.5, { align: 'right' });
  doc.text(`Registros: ${payload.totalRegistros}`, pageWidth - marginX, 20.5, { align: 'right' });

  // 2. Metadatos de Emisión y Filtros Aplicados
  let cursorY = 30.5;
  const filtrosLinea = payload.filtrosAplicados
    .map((f) => `${f.label}: ${f.valor}`)
    .join('   |   ');
  const filtrosWrapped = doc.splitTextToSize(`Filtros aplicados: ${filtrosLinea}`, contentWidth - 6);
  const metaBoxHeight = 8 + filtrosWrapped.length * 3.8;

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(...COLOR_BORDER);
  doc.setLineWidth(0.25);
  doc.roundedRect(marginX, cursorY, contentWidth, metaBoxHeight, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...COLOR_NAVY);
  doc.text(`Responsable de emisión: ${responsableNombre}`, marginX + 3, cursorY + 4.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...COLOR_MUTED);
  doc.text(filtrosWrapped, marginX + 3, cursorY + 9);

  cursorY += metaBoxHeight + 3.5;

  // 3. Bloque de Indicadores Resumidos (KPIs) arriba del detalle
  if (payload.kpis && payload.kpis.length > 0) {
    const kpis = payload.kpis.slice(0, 5);
    const gap = 3;
    const cardW = (contentWidth - gap * (kpis.length - 1)) / kpis.length;
    const cardH = 16.5;

    kpis.forEach((kpi, idx) => {
      const x = marginX + idx * (cardW + gap);
      const pal = resolverPaletaTono(kpi.tono);

      doc.setFillColor(...pal.bg);
      doc.setDrawColor(...pal.border);
      doc.setLineWidth(0.25);
      doc.roundedRect(x, cursorY, cardW, cardH, 1.4, 1.4, 'FD');

      // Barra superior sutil
      doc.setFillColor(...pal.accent);
      doc.rect(x, cursorY, cardW, 1.1, 'F');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.8);
      doc.setTextColor(...COLOR_MUTED);
      const lbl = doc.splitTextToSize(kpi.label.toUpperCase(), cardW - 4)[0] || kpi.label;
      doc.text(lbl, x + 2.5, cursorY + 5);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11.5);
      doc.setTextColor(...pal.text);
      doc.text(String(kpi.valor), x + 2.5, cursorY + 11.2);

      if (kpi.sublabel) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.5);
        doc.setTextColor(...COLOR_MUTED);
        const sub = doc.splitTextToSize(kpi.sublabel, cardW - 4)[0] || kpi.sublabel;
        doc.text(sub, x + 2.5, cursorY + 14.8);
      }
    });

    cursorY += cardH + 3.5;
  }

  // 4. Nota Metodológica / Regla Aplicada
  if (payload.notaMetodologica) {
    const notaLines = doc.splitTextToSize(payload.notaMetodologica, contentWidth);
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.2);
    doc.setTextColor(...COLOR_MUTED);
    doc.text(notaLines, marginX, cursorY + 2);
    cursorY += notaLines.length * 3.4 + 2.5;
  }

  // 5. Tabla Detallada Fila por Fila
  const head = [payload.columnas.map((c) => c.label)];
  const body =
    payload.filas.length > 0
      ? payload.filas.map((f) =>
          payload.columnas.map((c) => {
            const val = f.celdas[c.key];
            return val !== undefined && val !== null && val !== '' ? String(val) : '-';
          })
        )
      : [[`Sin registros para los criterios seleccionados al ${fechaHoraTexto}.`, ...payload.columnas.slice(1).map(() => '')]];

  // Escalar anchos proporcionalmente al contentWidth disponible
  const sumaAnchos = payload.columnas.reduce((acc, c) => acc + (c.anchoPdf || 25), 0);
  const columnStyles: Record<number, any> = {};
  payload.columnas.forEach((col, index) => {
    const w = ((col.anchoPdf || 25) / sumaAnchos) * contentWidth;
    columnStyles[index] = {
      cellWidth: w,
      halign: col.align || 'left',
    };
  });

  autoTable(doc, {
    startY: cursorY,
    margin: { left: marginX, right: marginX, bottom: 18 },
    head,
    body,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 7.4,
      cellPadding: { top: 2.1, right: 2.2, bottom: 2.1, left: 2.2 },
      textColor: COLOR_TEXT,
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
      valign: 'middle',
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: COLOR_NAVY,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.5,
      halign: 'left',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles,
    didParseCell: (hookData) => {
      if (hookData.section === 'head') {
        const col = payload.columnas[hookData.column.index];
        if (col?.align) hookData.cell.styles.halign = col.align;
        return;
      }
      if (hookData.section !== 'body' || payload.filas.length === 0) return;

      const fila = payload.filas[hookData.row.index];
      const col = payload.columnas[hookData.column.index];
      if (!fila || !col) return;

      if (col.tipo === 'semaforo' || col.key === 'condicionalidad') {
        const txt = String(hookData.cell.raw || '').toLowerCase();
        if (
          fila.semaforo === 'rojo' ||
          txt.includes('rojo') ||
          txt.includes('crítica') ||
          txt.includes('critica') ||
          txt.includes('desaprobado') ||
          txt.includes('condicional') ||
          txt.includes('ausente') ||
          txt.includes('desaprobada')
        ) {
          hookData.cell.styles.fillColor = [254, 226, 226];
          hookData.cell.styles.textColor = [153, 27, 27];
          hookData.cell.styles.fontStyle = 'bold';
        } else if (
          fila.semaforo === 'amarillo' ||
          txt.includes('amarillo') ||
          txt.includes('prevent') ||
          txt.includes('recuper') ||
          txt.includes('pendiente') ||
          txt.includes('apercib') ||
          txt.includes('tardanza') ||
          txt.includes('licencia')
        ) {
          hookData.cell.styles.fillColor = [254, 243, 199];
          hookData.cell.styles.textColor = [146, 64, 14];
          hookData.cell.styles.fontStyle = 'bold';
        } else if (
          fila.semaforo === 'verde' ||
          txt.includes('verde') ||
          txt.includes('aprobado') ||
          txt.includes('aprobada') ||
          txt.includes('regular') ||
          txt.includes('presente')
        ) {
          hookData.cell.styles.fillColor = [209, 250, 229];
          hookData.cell.styles.textColor = [6, 95, 70];
          hookData.cell.styles.fontStyle = 'bold';
        } else {
          hookData.cell.styles.fillColor = [241, 245, 249];
          hookData.cell.styles.textColor = [71, 85, 105];
        }
      }
    },
  });

  // 6. Bloque Oficial de Firmas y Validez Institucional
  const finalY = (doc as any).lastAutoTable?.finalY || cursorY + 20;
  let sigY = finalY + 12;
  if (sigY + 22 > pageHeight - 16) {
    doc.addPage();
    sigY = 26;
  }

  doc.setDrawColor(...COLOR_BORDER);
  doc.setLineWidth(0.3);
  doc.line(marginX, sigY - 4, pageWidth - marginX, sigY - 4);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(...COLOR_MUTED);
  doc.text(
    `Constancia de emisión inmutable: Este documento refleja el estado exacto de la base de datos del Instituto "José Peña" al ${fechaHoraTexto} y se emite en formato PDF no editable para archivo administrativo.`,
    marginX,
    sigY
  );

  const firmaY = sigY + 14;
  const firmaW = 58;
  doc.setDrawColor(100, 116, 139);
  doc.line(marginX + 14, firmaY, marginX + 14 + firmaW, firmaY);
  doc.line(pageWidth - marginX - 14 - firmaW, firmaY, pageWidth - marginX - 14, firmaY);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.setTextColor(...COLOR_NAVY);
  doc.text('Dirección / Rectoría', marginX + 14 + firmaW / 2, firmaY + 4, { align: 'center' });
  doc.text('Secretaría Académica', pageWidth - marginX - 14 - firmaW / 2, firmaY + 4, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(...COLOR_MUTED);
  doc.text('Instituto "José Peña" · Nivel Secundario', marginX + 14 + firmaW / 2, firmaY + 7.5, {
    align: 'center',
  });
  doc.text(`Emitido el ${fechaHoraTexto}`, pageWidth - marginX - 14 - firmaW / 2, firmaY + 7.5, {
    align: 'center',
  });

  // 7. Pie de Página en todas las páginas con trazabilidad + numeración
  const totalPaginas = (doc as any).internal.getNumberOfPages();
  for (let i = 1; i <= totalPaginas; i++) {
    doc.setPage(i);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.2);
    doc.line(marginX, pageHeight - 10, pageWidth - marginX, pageHeight - 10);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(...COLOR_MUTED);
    doc.text(
      `Instituto "José Peña" (Nivel Secundario) · Documento no editable · Emitido: ${fechaHoraTexto}`,
      marginX,
      pageHeight - 5.5
    );
    doc.text(`Página ${i} de ${totalPaginas}`, pageWidth - marginX, pageHeight - 5.5, {
      align: 'right',
    });
  }

  const nombreArchivo = construirNombreArchivoPdf(payload.nombreArchivoBase, ahora);
  doc.save(nombreArchivo);
  return nombreArchivo;
}
