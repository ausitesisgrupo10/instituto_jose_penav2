/**
 * @archivo src/utils/pdfBoletinEstudiante.ts
 * @descripción Generador oficial PDF (jsPDF + autoTable) del Boletín de Calificaciones
 * para los roles Alumno y Padre/Tutor, con sello de Fecha y Hora en documento y archivo.
 */

import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  construirNombreArchivoPdf,
  obtenerTextoFechaHora,
} from './fechaHoraPdf.js';
import {
  formatearNumeroDecimalAr,
  formatearPesoFaltaAr,
  redondearDosDecimales,
  evaluarEstadoInasistenciasRN02,
} from './inasistenciasRn02.js';

import {
  obtenerPesoSancionRN03,
  resolverGravedadSancionRN03,
} from './sancionesRn03.js';

export interface DatosBoletinPdf {
  ciclo_lectivo?: string;
  perfil: {
    nombre: string;
    apellido: string;
    dni: string;
    legajo?: string;
    curso: string;
    seccion: string;
    turno: string;
    estado_convivencia?: string;
  };
  inasistencias: {
    total: number;
    justificadas?: number;
    injustificadas?: number;
    rn02?: {
      label?: string;
      porcentajeTexto?: string;
    };
    listado: Array<{
      fecha: string;
      materia_id?: string | null;
      materia: string;
      concepto: string;
      tipologia?: string;
      peso_falta?: number;
      justificada?: boolean;
      motivo?: string;
      observacion: string;
    }>;
  };
  sanciones: {
    total: number;
    convivenciaRN03?: {
      estadoConvivencia?: string;
      esCondicional?: boolean;
    };
    listado: Array<{
      fecha: string;
      materia_id?: string | null;
      materia: string;
      sancion: string;
      gravedad?: string;
      nivel_gravedad?: 1 | 2 | 3;
      peso_sancion?: number;
      articulo_aec?: string;
      estado_notificacion?: string;
      intervencion_gabinete_estado?: string;
      motivo?: string;
      observacion: string;
    }>;
  };
  tablaAcademica: Array<{
    materia_id?: string;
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
  }>;
}

function formatearDecimalBoletin(valor: string | number | undefined | null): string {
  if (valor === undefined || valor === null) return 'Sin nota';
  const limpio = String(valor).trim();
  if (!limpio || limpio === '-' || limpio.toLowerCase() === 'sin nota') {
    return 'Sin nota';
  }
  const num = parseFloat(limpio.replace(',', '.'));
  return isNaN(num) ? limpio : num.toFixed(2);
}

export function exportarBoletinEstudianteAPdf(boletin: DatosBoletinPdf): string {
  const ahora = new Date();
  const fechaHoraTexto = obtenerTextoFechaHora(ahora);

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const azulMarino: [number, number, number] = [27, 42, 74];
  const bordoInstitucional: [number, number, number] = [164, 22, 26];
  const grisFondo: [number, number, number] = [244, 246, 249];

  // Encabezado con Membrete Oficial (297mm ancho A4 horizontal)
  doc.setFillColor(...azulMarino);
  doc.rect(0, 0, 297, 26, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text('INSTITUTO JOSÉ PEÑA', 14, 11);

  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text('BOLETÍN CONSOLIDADO DE CALIFICACIONES, ASISTENCIAS Y SANCIONES', 14, 18);
  doc.text(`CICLO LECTIVO ${boletin.ciclo_lectivo || '2026'}`, 283, 11, { align: 'right' });
  doc.text(`Fecha y Hora: ${fechaHoraTexto}`, 283, 18, { align: 'right' });

  // Ficha del Estudiante
  doc.setFillColor(...grisFondo);
  doc.roundedRect(14, 31, 269, 20, 2, 2, 'F');

  doc.setTextColor(30, 41, 59);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(`${boletin.perfil.apellido}, ${boletin.perfil.nombre}`, 18, 39);

  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text(
    `DNI: ${boletin.perfil.dni}   |   Curso / Sección: ${boletin.perfil.curso} - ${boletin.perfil.seccion} (${boletin.perfil.turno})`,
    18,
    46
  );

  // Totales de Sanciones e Inasistencias en cabecera
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(214, 34, 65, 14, 2, 2, 'FD');

  const evalRn02Pdf = evaluarEstadoInasistenciasRN02(boletin.inasistencias.total);
  const esCondicionalPdf =
    boletin.perfil.estado_convivencia === 'Condicional' ||
    Boolean(boletin.sanciones.convivenciaRN03?.esCondicional);
  doc.setTextColor(...bordoInstitucional);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text(
    `Sanciones: ${formatearNumeroDecimalAr(boletin.sanciones.total)}${esCondicionalPdf ? ' · Condicional (RN-03)' : ''}`,
    217,
    40
  );
  doc.text(
    `Inasistencias: ${formatearNumeroDecimalAr(boletin.inasistencias.total)} / 25 (${evalRn02Pdf.label})`,
    217,
    45.5
  );

  // Construir filas consolidadas ordenadas ascendentemente por Materia
  const materiasOrdenadas = [...boletin.tablaAcademica].sort((a, b) =>
    a.materia.localeCompare(b.materia, 'es', { sensitivity: 'base' })
  );

  const idsMateriasTabla = new Set(
    materiasOrdenadas.map((m) => String(m.materia_id || '')).filter(Boolean)
  );

  const rowsTabla = materiasOrdenadas.map((m) => {
    const matId = String(m.materia_id || '');
    const sancionesNum =
      typeof m.sanciones === 'number'
        ? m.sanciones
        : redondearDosDecimales(
            boletin.sanciones.listado
              .filter((s) => (matId && s.materia_id === matId) || s.materia === m.materia)
              .reduce(
                (acc, s) =>
                  acc +
                  obtenerPesoSancionRN03({
                    gravedad: s.gravedad || s.sancion,
                    valor: s.sancion,
                    pesoSancion: s.peso_sancion,
                  }),
                0
              )
          );

    const inasistMat = boletin.inasistencias.listado.filter(
      (i) => (matId && i.materia_id === matId) || i.materia === m.materia
    );
    const sumarPeso = (arr: typeof inasistMat) =>
      redondearDosDecimales(
        arr.reduce((acc, item) => acc + (typeof item.peso_falta === 'number' ? item.peso_falta : 1), 0)
      );
    const inasJust =
      typeof m.inasistenciasJust === 'number'
        ? m.inasistenciasJust
        : sumarPeso(inasistMat.filter((i) => i.justificada));
    const inasInjust =
      typeof m.inasistenciasInjust === 'number'
        ? m.inasistenciasInjust
        : sumarPeso(inasistMat.filter((i) => !i.justificada));
    const inasTotal =
      typeof m.inasistenciasTotal === 'number'
        ? m.inasistenciasTotal
        : redondearDosDecimales(inasJust + inasInjust);

    const obsTexto = String(m.observacion || '').trim().slice(0, 1000);

    return [
      m.materia,
      formatearDecimalBoletin(m.t1),
      formatearDecimalBoletin(m.t2),
      formatearDecimalBoletin(m.t3),
      formatearDecimalBoletin(m.promedioFinal),
      formatearNumeroDecimalAr(sancionesNum),
      formatearNumeroDecimalAr(inasJust),
      formatearNumeroDecimalAr(inasInjust),
      formatearNumeroDecimalAr(inasTotal),
      obsTexto,
    ];
  });

  // Si existen sanciones o inasistencias generales no asociadas a una materia específica de la grilla,
  // agregarlas en fila consolidada "General / Preceptoría" para cuadrar los totales.
  const sancionesSinMateria = boletin.sanciones.listado.filter(
    (s) =>
      (!s.materia_id || !idsMateriasTabla.has(String(s.materia_id))) &&
      !materiasOrdenadas.some((m) => m.materia === s.materia)
  );
  const inasistSinMateria = boletin.inasistencias.listado.filter(
    (i) =>
      (!i.materia_id || !idsMateriasTabla.has(String(i.materia_id))) &&
      !materiasOrdenadas.some((m) => m.materia === i.materia)
  );

  if (sancionesSinMateria.length > 0 || inasistSinMateria.length > 0) {
    const justGen = redondearDosDecimales(
      inasistSinMateria
        .filter((i) => i.justificada)
        .reduce((acc, item) => acc + (typeof item.peso_falta === 'number' ? item.peso_falta : 1), 0)
    );
    const injustGen = redondearDosDecimales(
      inasistSinMateria
        .filter((i) => !i.justificada)
        .reduce((acc, item) => acc + (typeof item.peso_falta === 'number' ? item.peso_falta : 1), 0)
    );
    const totalGen = redondearDosDecimales(justGen + injustGen);
    const obsGen = Array.from(
      new Set(
        [
          ...sancionesSinMateria.map((s) => s.observacion),
          ...inasistSinMateria.map((i) => i.observacion),
        ]
          .map((o) => String(o || '').trim())
          .filter(Boolean)
      )
    )
      .join(' | ')
      .slice(0, 1000);

    const sancionesGenPeso = redondearDosDecimales(
      sancionesSinMateria.reduce(
        (acc, s) =>
          acc +
          obtenerPesoSancionRN03({
            gravedad: s.gravedad || s.sancion,
            valor: s.sancion,
            pesoSancion: s.peso_sancion,
          }),
        0
      )
    );

    rowsTabla.push([
      'General / Preceptoría',
      '-',
      '-',
      '-',
      '-',
      formatearNumeroDecimalAr(sancionesGenPeso),
      formatearNumeroDecimalAr(justGen),
      formatearNumeroDecimalAr(injustGen),
      formatearNumeroDecimalAr(totalGen),
      obsGen,
    ]);
  }

  // Grilla Consolidada (10 columnas exactas)
  autoTable(doc, {
    startY: 56,
    head: [
      [
        'Materia',
        '1° Trimestre',
        '2° Trimestre',
        '3° Trimestre',
        'Promedio General',
        'Sanciones',
        'Inasist. Just.',
        'Inasist. Injust.',
        'Inasist. Total',
        'Observación',
      ],
    ],
    body: rowsTabla,
    theme: 'grid',
    headStyles: {
      fillColor: azulMarino,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8,
      halign: 'center',
      valign: 'middle',
    },
    columnStyles: {
      0: { halign: 'left', fontStyle: 'bold', cellWidth: 36 },
      1: { halign: 'center', cellWidth: 20 },
      2: { halign: 'center', cellWidth: 20 },
      3: { halign: 'center', cellWidth: 20 },
      4: { halign: 'center', fontStyle: 'bold', cellWidth: 23 },
      5: { halign: 'center', cellWidth: 18 },
      6: { halign: 'center', cellWidth: 20 },
      7: { halign: 'center', cellWidth: 21 },
      8: { halign: 'center', fontStyle: 'bold', cellWidth: 20 },
      9: { halign: 'left', cellWidth: 71 },
    },
    styles: {
      fontSize: 7.5,
      cellPadding: 2.5,
      overflow: 'linebreak',
      valign: 'middle',
    },
  });

  const finalY = ((doc as any).lastAutoTable?.finalY || 120) + 8;

  if (boletin.inasistencias.listado.length > 0 || boletin.sanciones.listado.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(...azulMarino);
    doc.text('DETALLE DE INASISTENCIAS Y SANCIONES', 14, finalY);

    const rowsObs = [
      ...boletin.inasistencias.listado.map((i) => {
        const pesoLabel = formatearPesoFaltaAr(typeof i.peso_falta === 'number' ? i.peso_falta : 1);
        return [
          `${i.tipologia || (i.justificada ? 'Inasistencia justificada' : 'Inasistencia injustificada')} (${pesoLabel})`,
          i.fecha,
          i.motivo || `${i.materia}: ${i.concepto}`,
          String(i.observacion || '').trim().slice(0, 1000),
        ];
      }),
      ...boletin.sanciones.listado.map((s) => {
        const cfg = resolverGravedadSancionRN03(s.gravedad || s.sancion, s.sancion);
        const peso = obtenerPesoSancionRN03({
          gravedad: s.gravedad || s.sancion,
          valor: s.sancion,
          pesoSancion: s.peso_sancion,
        });
        const obsExtras = [
          String(s.observacion || '').trim(),
          s.articulo_aec ? `Art. AEC: ${s.articulo_aec}` : '',
          cfg.requiereGabinetePsicopedagogico
            ? `Gabinete: ${s.intervencion_gabinete_estado || 'Pendiente'} | Firma Tutor: ${
                s.estado_notificacion === 'Firmada / Acuse de Recibo' ? 'Firmada' : 'Pendiente'
              }`
            : '',
        ]
          .filter(Boolean)
          .join(' · ')
          .slice(0, 1000);
        return [
          `Nivel ${cfg.nivel}: ${cfg.gravedad} (${peso === 0 ? 'Sin cómputo' : formatearNumeroDecimalAr(peso)})`,
          s.fecha,
          s.motivo || `${cfg.gravedad} — ${s.materia}`,
          obsExtras,
        ];
      }),
    ];

    autoTable(doc, {
      startY: finalY + 3,
      head: [['TIPO', 'FECHA', 'MOTIVO', 'OBSERVACIÓN']],
      body: rowsObs,
      theme: 'striped',
      headStyles: {
        fillColor: [100, 116, 139],
        textColor: [255, 255, 255],
        fontSize: 8,
      },
      styles: {
        fontSize: 7.5,
        cellPadding: 2.2,
        overflow: 'linebreak',
      },
    });
  }

  const pageHeight = doc.internal.pageSize.height;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(148, 163, 184);

  doc.line(14, pageHeight - 18, 74, pageHeight - 18);
  doc.text('Firma Preceptoría / Dirección', 14, pageHeight - 13);

  doc.text(`Documento emitido el ${fechaHoraTexto}`, 283, pageHeight - 13, {
    align: 'right',
  });

  const nombreArchivo = construirNombreArchivoPdf(
    `Boletin_${boletin.perfil.apellido}_${boletin.perfil.nombre}`,
    ahora
  );
  doc.save(nombreArchivo);
  return nombreArchivo;
}

/**
 * Exportación PDF oficial de Libreta del Estudiante para el rol Padre / Tutor.
 * Columnas principales exactas: Materia, 1° Trimestre, 2° Trimestre, 3° Trimestre, Sanciones, Inasistencias.
 * No incluye etiqueta Legajo.
 */
export function exportarLibretaTutorAPdf(boletin: DatosBoletinPdf): string {
  const ahora = new Date();
  const fechaHoraTexto = obtenerTextoFechaHora(ahora);

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const azulMarino: [number, number, number] = [27, 42, 74];
  const bordoInstitucional: [number, number, number] = [164, 22, 26];
  const grisFondo: [number, number, number] = [244, 246, 249];

  // Membrete oficial
  doc.setFillColor(...azulMarino);
  doc.rect(0, 0, 297, 26, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text('INSTITUTO JOSÉ PEÑA', 14, 11);

  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text('LIBRETA DE CALIFICACIONES, SANCIONES E INASISTENCIAS', 14, 18);
  doc.text(`CICLO LECTIVO ${boletin.ciclo_lectivo || '2026'}`, 283, 11, { align: 'right' });
  doc.text(`Fecha y Hora: ${fechaHoraTexto}`, 283, 18, { align: 'right' });

  // Ficha del Estudiante (sin Legajo)
  doc.setFillColor(...grisFondo);
  doc.roundedRect(14, 31, 269, 20, 2, 2, 'F');

  doc.setTextColor(30, 41, 59);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(`${boletin.perfil.apellido}, ${boletin.perfil.nombre}`, 18, 39);

  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text(
    `DNI: ${boletin.perfil.dni}   |   Curso / Sección: ${boletin.perfil.curso} - ${boletin.perfil.seccion} (${boletin.perfil.turno})`,
    18,
    46
  );

  // Totales resumen
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(214, 34, 65, 14, 2, 2, 'FD');

  const evalRn02Tutor = evaluarEstadoInasistenciasRN02(boletin.inasistencias.total);
  const esCondicionalTutor =
    boletin.perfil.estado_convivencia === 'Condicional' ||
    Boolean(boletin.sanciones.convivenciaRN03?.esCondicional);
  doc.setTextColor(...bordoInstitucional);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text(
    `Sanciones: ${formatearNumeroDecimalAr(boletin.sanciones.total)}${esCondicionalTutor ? ' · Condicional (RN-03)' : ''}`,
    217,
    40
  );
  doc.text(
    `Inasistencias: ${formatearNumeroDecimalAr(boletin.inasistencias.total)} / 25 (${evalRn02Tutor.label})`,
    217,
    45.5
  );

  const materiasOrdenadas = [...boletin.tablaAcademica].sort((a, b) =>
    a.materia.localeCompare(b.materia, 'es', { sensitivity: 'base' })
  );

  const idsMateriasTabla = new Set(
    materiasOrdenadas.map((m) => String(m.materia_id || '')).filter(Boolean)
  );

  const rowsLibreta = materiasOrdenadas.map((m) => {
    const matId = String(m.materia_id || '');
    const sancionesNum =
      typeof m.sanciones === 'number'
        ? m.sanciones
        : redondearDosDecimales(
            boletin.sanciones.listado
              .filter((s) => (matId && s.materia_id === matId) || s.materia === m.materia)
              .reduce(
                (acc, s) =>
                  acc +
                  obtenerPesoSancionRN03({
                    gravedad: s.gravedad || s.sancion,
                    valor: s.sancion,
                    pesoSancion: s.peso_sancion,
                  }),
                0
              )
          );

    const inasistMat = boletin.inasistencias.listado.filter(
      (i) => (matId && i.materia_id === matId) || i.materia === m.materia
    );
    const inasTotal =
      typeof m.inasistenciasTotal === 'number'
        ? m.inasistenciasTotal
        : redondearDosDecimales(
            inasistMat.reduce(
              (acc, item) => acc + (typeof item.peso_falta === 'number' ? item.peso_falta : 1),
              0
            )
          );

    return [
      m.materia,
      formatearDecimalBoletin(m.t1),
      formatearDecimalBoletin(m.t2),
      formatearDecimalBoletin(m.t3),
      formatearNumeroDecimalAr(sancionesNum),
      formatearNumeroDecimalAr(inasTotal),
    ];
  });

  const sancionesSinMateria = boletin.sanciones.listado.filter(
    (s) =>
      (!s.materia_id || !idsMateriasTabla.has(String(s.materia_id))) &&
      !materiasOrdenadas.some((m) => m.materia === s.materia)
  );
  const inasistSinMateria = boletin.inasistencias.listado.filter(
    (i) =>
      (!i.materia_id || !idsMateriasTabla.has(String(i.materia_id))) &&
      !materiasOrdenadas.some((m) => m.materia === i.materia)
  );

  if (sancionesSinMateria.length > 0 || inasistSinMateria.length > 0) {
    const totalGen = redondearDosDecimales(
      inasistSinMateria.reduce(
        (acc, item) => acc + (typeof item.peso_falta === 'number' ? item.peso_falta : 1),
        0
      )
    );
    const sancionesGenTutor = redondearDosDecimales(
      sancionesSinMateria.reduce(
        (acc, s) =>
          acc +
          obtenerPesoSancionRN03({
            gravedad: s.gravedad || s.sancion,
            valor: s.sancion,
            pesoSancion: s.peso_sancion,
          }),
        0
      )
    );
    rowsLibreta.push([
      'General / Preceptoría',
      '-',
      '-',
      '-',
      formatearNumeroDecimalAr(sancionesGenTutor),
      formatearNumeroDecimalAr(totalGen),
    ]);
  }

  // Grilla principal de la Libreta (6 columnas exactas)
  autoTable(doc, {
    startY: 56,
    head: [
      [
        'Materia',
        '1° Trimestre',
        '2° Trimestre',
        '3° Trimestre',
        'Sanciones',
        'Inasistencias',
      ],
    ],
    body: rowsLibreta,
    theme: 'grid',
    headStyles: {
      fillColor: azulMarino,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 9,
      halign: 'center',
      valign: 'middle',
    },
    columnStyles: {
      0: { halign: 'left', fontStyle: 'bold', cellWidth: 94 },
      1: { halign: 'center', cellWidth: 35 },
      2: { halign: 'center', cellWidth: 35 },
      3: { halign: 'center', cellWidth: 35 },
      4: { halign: 'center', cellWidth: 35 },
      5: { halign: 'center', cellWidth: 35 },
    },
    styles: {
      fontSize: 8.5,
      cellPadding: 3,
      overflow: 'linebreak',
      valign: 'middle',
    },
  });

  const pageHeight = doc.internal.pageSize.height;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(148, 163, 184);

  doc.line(14, pageHeight - 18, 74, pageHeight - 18);
  doc.text('Firma Preceptoría / Dirección', 14, pageHeight - 13);

  doc.text(`Documento emitido el ${fechaHoraTexto}`, 283, pageHeight - 13, {
    align: 'right',
  });

  const nombreArchivo = construirNombreArchivoPdf(
    `Libreta_${boletin.perfil.apellido}_${boletin.perfil.nombre}`,
    ahora
  );
  doc.save(nombreArchivo);
  return nombreArchivo;
}

