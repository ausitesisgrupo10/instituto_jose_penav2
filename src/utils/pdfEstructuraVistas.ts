/**
 * @archivo src/utils/pdfEstructuraVistas.ts
 * @descripción Generador del documento PDF oficial "Estructura del Proyecto y Vistas por Perfil"
 * del Sistema de Gestión Académica "Instituto José Peña".
 * Detalla la organización completa del repositorio (frontend, backend, modelos, middlewares,
 * utilidades PDF y fixtures) e incluye capturas representativas de las pantallas por cada perfil.
 */

import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

export const NOMBRE_ARCHIVO_PDF_ESTRUCTURA =
  'Estructura_Proyecto_y_Vistas_por_Perfil_Instituto_Jose_Pena.pdf';

export interface CapturaPantallaPdf {
  clave: string;
  perfil: string;
  tituloPantalla: string;
  subtitulo: string;
  modulosHabilitados: string;
  reglasClave: string;
  imagenBase64?: string;
}

const COLOR_NAVY: [number, number, number] = [27, 42, 74]; // #1b2a4a
const COLOR_BLUE: [number, number, number] = [37, 99, 235]; // #2563eb
const COLOR_GOLD: [number, number, number] = [197, 160, 89]; // #c5a059
const COLOR_TEXT: [number, number, number] = [30, 41, 59];
const COLOR_MUTED: [number, number, number] = [100, 116, 139];
const COLOR_BG_LIGHT: [number, number, number] = [248, 250, 252];

const ARBOL_REPOSITORIO = [
  'instituto-jose-pena/',
  '|-- server.ts                       # Entrada Express + Vite SPA (puerto 3000)',
  '|-- package.json                    # React 19, Express, Mongoose 9, jsPDF, SheetJS',
  '|-- vite.config.ts / tsconfig.json  # Configuración Vite y TypeScript estricto',
  '|-- public/                         # Recursos estáticos y PDFs institucionales',
  '\\-- src/',
  '    |-- App.tsx / main.tsx / types.ts  # Enrutamiento JWT, roles y contratos TS',
  '    |-- components/                 # 14 componentes (Sidebar, Header, campanas RN)',
  '    |   \\-- views/                  # 23 vistas diferenciadas por rol y módulo ABM',
  '    |-- routes/                     # 18 routers REST (/api/*) protegidos por rol',
  '    |-- controllers/                # 18 controladores con validaciones y auditoría',
  '    |-- services/                   # 4 servicios (alertas, auditoría, notif., Docs)',
  '    |-- models/                     # 14 esquemas/colecciones Mongoose en MongoDB',
  '    |-- middleware/                 # 3 middlewares (JWT+roles, titularidad, tutor)',
  '    |-- utils/                      # 13 utilidades (8 PDF, .xls, RN-01/RN-02/RN-03)',
  '    \\-- db/                         # Conexión MongoDB + 4 archivos de fixtures/seed',
].join('\n');

const FRONTEND_ARCHIVOS: string[][] = [
  [
    'Núcleo SPA y Estado',
    'src/App.tsx\nsrc/main.tsx\nsrc/types.ts\nsrc/index.css',
    'Controla la sesión JWT, carga el perfil autenticado, selecciona la vista activa según el rol y define interfaces compartidas y tema Tailwind v4.',
  ],
  [
    'Navegación y Alertas',
    'Sidebar.tsx, Header.tsx, ShieldLogo.tsx\nDirectorNotificacionesBell.tsx\nPreceptoriaNotificacionesBell.tsx\nAcademicoNotificacionesBell.tsx\nAlertaPromedioBajoBanner.tsx',
    'Menú lateral filtrado por rol, cabecera responsive, campanas de alertas tempranas (promedio < 4, faltas RN-02 >= 15, > 3 sanciones, condicionalidad RN-03) y solicitudes de baja lógica.',
  ],
  [
    'Módulos Operativos Compartidos',
    'CalendarioAcademico.tsx\nCargaCalificacionesDocente.tsx\nDocenteMultifiltroRegistros.tsx\nDocenteRegistrosSancionesPanel.tsx\nSolicitarBajaModal.tsx\nModal.tsx, ManualGoogleDocsModal.tsx',
    'Agenda institucional por rango horario (solo editable por Director), carga de notas por cátedra, panel RN-02/RN-03 para docentes y modal de solicitud de baja lógica para No Docente.',
  ],
  [
    'Vistas Directivo y Admin (views/)',
    'DirectorDashboardView.tsx\nDirectorReportesView.tsx\nCalificacionesSancionesView.tsx\nAuditarView.tsx\nUsuariosView.tsx, CursosView.tsx\nSeccionesView.tsx, MateriasView.tsx\nParentescosView.tsx',
    'Tablero directivo con panel de alertas, auditoría en modo solo lectura con tickets TKT, gestión de estructura académica y administración integral de usuarios y vínculos.',
  ],
  [
    'Vistas Operativas, ABM y Boletines (views/)',
    'InicioView.tsx, LoginView.tsx\nAsistenciasView.tsx, RegistrosView.tsx\nConsultaPersonasView.tsx, ReportesView.tsx\nNoDocenteReportesView.tsx\nAbmAlumnosView.tsx, AbmDocentesView.tsx\nAbmNoDocentesView.tsx, AbmPadresView.tsx\nDocenteDashboardView.tsx\nAlumnoDashboardView.tsx, TutorBoletinView.tsx',
    'Pantallas ABM completas con multifiltro y exportaciones, control de asistencia diaria, panel de cursada docente y boletines en modo lectura para Alumno y Padre/Tutor.',
  ],
];

const BACKEND_ARCHIVOS: string[][] = [
  [
    'Servidor Principal',
    'server.ts',
    'Inicializa Express + CORS + JSON, conecta MongoDB antes de /api/*, monta los 18 routers REST, ejecuta limpieza periódica de eventos vencidos (+1h) y sirve Vite/dist en puerto 3000.',
  ],
  [
    'Rutas REST\n(src/routes/ — 18 archivos)',
    'authRoutes, userRoutes, cursoRoutes,\nseccionRoutes, materiaRoutes, parentescoRoutes,\nregistroRoutes, asistenciaDocenteRoutes,\nreporteRoutes, alumnoRoutes, docenteRoutes,\nnoDocenteRoutes, tutorRoutes, directorRoutes,\neventoAcademicoRoutes, notificacionRoutes,\nauditoriaRoutes, solicitudBajaRoutes',
    'Define endpoints REST con middleware autenticarJWT y autorizarRoles(). Restringe DELETE lógicos a Director, /api/auditoria a Director y No Docente, y /api/solicitudes-baja según rol.',
  ],
  [
    'Controladores\n(src/controllers/ — 18 archivos)',
    'authController, userController, cursoController,\nseccionController, materiaController,\nparentescoController, registroController,\nasistenciaDocenteController, reporteController,\nalumnoController, docenteController,\nnoDocenteController, tutorController,\ndirectorController, eventoAcademicoController,\nnotificacionController, auditoriaController,\nsolicitudBajaController',
    'Ejecuta validaciones RN-01/RN-02/RN-03, reglas de baja lógica (exclusiva Director o vía solicitud desde No Docente), cálculos trimestrales, trazabilidad de auditoría y generación de respuestas JSON.',
  ],
  [
    'Servicios de Dominio\n(src/services/ — 4 archivos)',
    'alertasTempranasService.ts\nauditoriaService.ts\nnotificacionPromedioService.ts\ngoogleDocsService.ts',
    'Detecta automáticamente promedios < 4, inasistencias >= 15 / >= 20 y > 3 sanciones; genera tickets atómicos TKT-AAAA-NNNNNN; dispara notificaciones a Alumnos y Padres (incluyendo formato exacto RN-03).',
  ],
];

const MODELOS_Y_MIDDLEWARES: string[][] = [
  [
    'Modelos Core y Estructura\n(src/models/)',
    'User.ts, Curso.ts, Seccion.ts,\nMateria.ts, Parentesco.ts',
    'Usuarios con DNI único, hash bcrypt y estado Activo/Inactivo; niveles y cursos; divisiones por turno; asignaturas con docente titular; vínculos Padre–Alumno.',
  ],
  [
    'Modelos Académicos y Asistencia\n(src/models/)',
    'RegistroAcademico.ts, RegistroDocente.ts,\nAsistencia.ts, AsistenciaDocente.ts,\nPeriodoTrimestre.ts',
    'Notas trimestrales/coloquios/recuperatorios, faltas ponderadas (0 / 0,25 / 0,50 / 1,00), sanciones AEC (niveles 1, 2 y 3 + Gabinete), actas docentes y cierre de trimestres.',
  ],
  [
    'Modelos Agenda, Alertas y Auditoría\n(src/models/)',
    'EventoAcademico.ts,\nNotificacionAcademica.ts,\nAuditLog.ts (y AuditCounter),\nSolicitudBajaLogica.ts',
    'Cronograma con fechas/horas desde–hasta, notificaciones tipadas (promedio_bajo, inasistencia_alerta, sancion_alerta), bitácora inmutable con contador atómico y solicitudes de baja pendientes.',
  ],
  [
    'Middlewares\n(src/middleware/ — 3 archivos)',
    'authMiddleware.ts\ndocenteAuthMiddleware.ts\nparentescoMiddleware.ts',
    'Valida token Bearer JWT y restringe por rol (autorizarRoles); verifica que el Docente solo opere sobre sus materias asignadas; garantiza que el Padre acceda únicamente a sus hijos vinculados.',
  ],
];

const UTILS_Y_FIXTURES: string[][] = [
  [
    'Generadores PDF\n(src/utils/ — 8 archivos)',
    'pdfBoletinEstudiante.ts\npdfAuditoriaDgipe.ts\npdfConsolidadoInstitucional.ts\npdfFaltasSancionesDocente.ts\npdfRegistrosDocente.ts\npdfReportes.ts\npdfDocumentacionTecnica.ts\npdfEstructuraVistas.ts + fechaHoraPdf.ts',
    'Generan en cliente/servidor mediante jsPDF + jspdf-autotable libretas escolares, actas DGIPE, consolidados institucionales, partes docentes, reportes segmentados y documentación técnica oficial con sello de fecha/hora.',
  ],
  [
    'Excel y Reglas de Negocio\n(src/utils/ — 5 archivos)',
    'exportExcel.ts (SheetJS)\nestadoPromedio.ts (RN-01)\ninasistenciasRn02.ts (RN-02)\nsancionesRn03.ts (RN-03)\ndateRangeFilter.ts',
    'Exporta planillas .xls reales desde filtros activos; aplica semáforos de rendimiento (Gris/Rojo <4/Amarillo 4-6,99/Verde 7-10), umbrales de inasistencia sobre L=25 y tipificación disciplinaria AEC.',
  ],
  [
    'Conexión BD y Fixtures\n(src/db/ — 6 archivos)',
    'database.ts, seedStandalone.ts\nseedDataset.ts\nestudiantesPdfDataset.ts (50)\ndocentesPdfDataset.ts (30)\nnoDocentesPdfDataset.ts (30)',
    'Conecta a MongoDB Atlas o MongoDB local/en memoria (.data/mongodb); siembra de forma idempotente 8 cursos, 14 secciones, materias, parentescos, 50 estudiantes PDF, 30 profesores, 30 no docentes y cuentas operativas.',
  ],
];

const MATRIZ_PERFILES: string[][] = [
  [
    'Director',
    'Tablero Directivo, Control de Asistencias, Reportes y Estadísticas, Calificaciones y Sanciones, Legajos, ABM Alumno/Docente/No Docente/Padre, Cronograma & Calendario, Auditar',
    'Supervisión integral y único rol habilitado para ejecutar bajas lógicas directas, aprobar/rechazar solicitudes de baja y gestionar eventos del calendario.',
  ],
  [
    'Administrador\n(Admin)',
    'Dashboard, Control de Asistencias, Reportes, Registros y Sanciones, Consulta de Personas, ABM Alumno/Docente/No Docente/Padre, Cronograma, Usuarios, Cursos, Secciones, Materias, Parentescos',
    'Configura usuarios, estructura académica (cursos, secciones, materias) y vínculos familiares. Sin acceso al módulo Auditar ni a bajas lógicas.',
  ],
  [
    'No Docente',
    'Dashboard, Control de Asistencias, Reportes y Estadísticas, Registros y Sanciones, Consulta de Personas, ABM Alumno/Docente/No Docente/Padre, Mis Inasistencias / Actas, Cronograma, Auditar',
    'Gestiona altas/ediciones ABM, asistencias y exportaciones Excel/PDF. Genera solicitudes de baja lógica para confirmación del Director y consulta Auditar en modo lectura.',
  ],
  [
    'Docente',
    'Panel Docente, Registros y Sanciones, Mis Inasistencias / Actas, Cronograma & Calendario Académico',
    'Carga calificaciones trimestrales exclusivamente en sus materias asignadas, registra faltas/tardanzas RN-02 y sanciones RN-03, y consulta calendario en lectura.',
  ],
  [
    'Alumno',
    'Mi Boletín, Cronograma & Calendario Académico',
    'Consulta en modo lectura su boletín por materia/trimestre con semáforo RN-01, acumulado RN-02 (alerta al llegar a >= 15 faltas), sanciones, descarga de libreta PDF y calendario.',
  ],
  [
    'Padre / Tutor',
    'Expediente del Estudiante (Boletín del Tutor), Cronograma & Calendario Académico',
    'Visualiza en modo lectura a sus hijos vinculados con multifiltro, descarga libreta PDF y recibe alertas automáticas de promedio < 4, inasistencias >= 15 y sanciones en formato completo.',
  ],
];

function dibujarEncabezadoPagina(doc: jsPDF, subtitulo: string, pagina: number) {
  const pageWidth = doc.internal.pageSize.getWidth();
  doc.setFillColor(...COLOR_NAVY);
  doc.rect(0, 0, pageWidth, 23, 'F');
  doc.setFillColor(...COLOR_GOLD);
  doc.rect(0, 23, pageWidth, 1.4, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('INSTITUTO JOSÉ PEÑA — SISTEMA DE GESTIÓN ACADÉMICA', 14, 10.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(subtitulo, 14, 17.5);

  doc.setFontSize(8);
  doc.text(`Estructura y Vistas por Perfil  |  Pág. ${pagina}`, pageWidth - 14, 17.5, {
    align: 'right',
  });
}

function dibujarPieDePagina(doc: jsPDF) {
  const totalPages = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const fechaStr = new Date().toLocaleDateString('es-AR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });

  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setDrawColor(226, 232, 240);
    doc.line(14, pageHeight - 12, pageWidth - 14, pageHeight - 12);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(...COLOR_MUTED);
    doc.text(
      `Documentación de Arquitectura, Repositorio y Capturas por Perfil • Generado el ${fechaStr}`,
      14,
      pageHeight - 7
    );
    doc.text(`Página ${i} de ${totalPages}`, pageWidth - 14, pageHeight - 7, { align: 'right' });
  }
}

export function construirPdfEstructuraYVistasPorPerfil(
  capturas: CapturaPantallaPdf[]
): jsPDF {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // ================= PÁGINA 1: RESUMEN Y ÁRBOL DEL REPOSITORIO =================
  dibujarEncabezadoPagina(
    doc,
    'Estructura del Proyecto, Organización del Repositorio y Vistas por Perfil',
    1
  );

  doc.setFillColor(...COLOR_BG_LIGHT);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(14, 28, pageWidth - 28, 22, 2, 2, 'FD');

  doc.setTextColor(...COLOR_NAVY);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('1. Arquitectura y Organización del Repositorio', 18, 34.5);

  doc.setTextColor(...COLOR_TEXT);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.1);
  const intro = doc.splitTextToSize(
    'El sistema opera como una aplicación Full-Stack en TypeScript (React 19 + Vite + Express + MongoDB/Mongoose) organizada por separación clara de responsabilidades: interfaz modular por perfil, enrutamiento REST, controladores, servicios de reglas de negocio, modelos ODM, middlewares de seguridad, utilidades PDF/Excel y fixtures persistentes.',
    pageWidth - 36
  );
  doc.text(intro, 18, 39.5);

  // Bloque visual del árbol del repositorio
  doc.setFillColor(15, 23, 42);
  doc.roundedRect(14, 54, pageWidth - 28, 70, 2, 2, 'F');
  doc.setTextColor(226, 232, 240);
  doc.setFont('courier', 'normal');
  doc.setFontSize(6.7);
  const lineasArbol = ARBOL_REPOSITORIO.split('\n');
  let yTree = 60;
  for (const linea of lineasArbol) {
    doc.text(linea, 18, yTree);
    yTree += 4.2;
  }

  // Resumen cuantitativo rápido
  autoTable(doc, {
    startY: 129,
    head: [['Capa del Repositorio', 'Ubicación', 'Cantidad', 'Responsabilidad Principal']],
    body: [
      ['Frontend SPA', 'src/ + components/ + views/', '4 + 14 + 23', 'Vistas diferenciadas para 6 perfiles, tablas multifiltro, campanas y formularios ABM.'],
      ['Backend API REST', 'server.ts + routes/ + controllers/ + services/', '1 + 18 + 18 + 4', 'Endpoints seguros /api/*, lógica académica, auditoría y alertas automáticas.'],
      ['Modelos Mongoose', 'src/models/', '14 modelos', 'Colecciones MongoDB para legajos, notas, asistencias RN-02, sanciones RN-03, agenda y tickets.'],
      ['Middlewares', 'src/middleware/', '3 archivos', 'Autenticación JWT, control de acceso por rol, titularidad docente y vínculo familiar.'],
      ['Utilidades PDF / Excel / RN', 'src/utils/', '13 módulos', '8 generadores PDF (jsPDF), exportación .xls (SheetJS) y reglas RN-01/RN-02/RN-03.'],
      ['Fixtures y Persistencia', 'src/db/', '6 archivos', 'Conexión MongoDB y carga idempotente de 50 alumnos, 30 docentes y 30 no docentes.'],
    ],
    theme: 'grid',
    rowPageBreak: 'avoid',
    styles: { fontSize: 7.5, cellPadding: 2.1, textColor: COLOR_TEXT, lineColor: [226, 232, 240] },
    headStyles: { fillColor: COLOR_NAVY, textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 7.9 },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { cellWidth: 36, fontStyle: 'bold', textColor: COLOR_NAVY },
      1: { cellWidth: 48, font: 'courier', fontSize: 6.9, textColor: COLOR_BLUE },
      2: { cellWidth: 23, halign: 'center', fontStyle: 'bold' },
      3: { cellWidth: 75 },
    },
    margin: { left: 14, right: 14, top: 28, bottom: 16 },
  });

  // ================= PÁGINA 2: FRONTEND Y BACKEND EN DETALLE =================
  doc.addPage();
  dibujarEncabezadoPagina(doc, 'Detalle de Módulos: Frontend y Backend (Rutas, Controladores y Servicios)', doc.getNumberOfPages());

  doc.setTextColor(...COLOR_NAVY);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('2. Organización del Frontend (React 19 + Tailwind CSS v4)', 14, 31);

  autoTable(doc, {
    startY: 34,
    head: [['Subsistema', 'Archivos Clave', 'Descripción Funcional']],
    body: FRONTEND_ARCHIVOS,
    theme: 'grid',
    rowPageBreak: 'avoid',
    styles: { fontSize: 7.3, cellPadding: 2.0, textColor: COLOR_TEXT, valign: 'top', lineColor: [226, 232, 240] },
    headStyles: { fillColor: COLOR_NAVY, textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 7.8 },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { cellWidth: 36, fontStyle: 'bold', textColor: COLOR_NAVY },
      1: { cellWidth: 62, font: 'courier', fontSize: 6.7, textColor: COLOR_BLUE },
      2: { cellWidth: 84 },
    },
    margin: { left: 14, right: 14, top: 28, bottom: 16 },
    didDrawPage: (data) => {
      if (data.pageNumber > 1) {
        dibujarEncabezadoPagina(
          doc,
          'Organización del Frontend (Continuación)',
          doc.getNumberOfPages()
        );
      }
    },
  });

  const yAfterFront = (doc as any).lastAutoTable.finalY + 6;
  doc.setTextColor(...COLOR_NAVY);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('3. Organización del Backend (Express + Rutas + Controladores + Servicios)', 14, yAfterFront);

  autoTable(doc, {
    startY: yAfterFront + 3,
    head: [['Capa Backend', 'Archivos del Repositorio', 'Responsabilidad']],
    body: BACKEND_ARCHIVOS,
    theme: 'grid',
    rowPageBreak: 'avoid',
    styles: { fontSize: 7.3, cellPadding: 2.0, textColor: COLOR_TEXT, valign: 'top', lineColor: [226, 232, 240] },
    headStyles: { fillColor: [30, 58, 138], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 7.8 },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { cellWidth: 36, fontStyle: 'bold', textColor: COLOR_NAVY },
      1: { cellWidth: 62, font: 'courier', fontSize: 6.7, textColor: COLOR_BLUE },
      2: { cellWidth: 84 },
    },
    margin: { left: 14, right: 14, top: 28, bottom: 16 },
    didDrawPage: (data) => {
      if (data.pageNumber > 1) {
        dibujarEncabezadoPagina(
          doc,
          'Organización del Backend (Continuación)',
          doc.getNumberOfPages()
        );
      }
    },
  });

  // ================= PÁGINA SIGUIENTE: MODELOS, MIDDLEWARES, UTILS PDF Y FIXTURES =================
  doc.addPage();
  dibujarEncabezadoPagina(doc, 'Modelos Mongoose, Middlewares, Utilidades PDF y Fixtures', doc.getNumberOfPages());

  doc.setTextColor(...COLOR_NAVY);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('4. Modelos de Base de Datos (MongoDB) y Middlewares de Seguridad', 14, 31);

  autoTable(doc, {
    startY: 34,
    head: [['Categoría', 'Archivos', 'Propósito y Reglas Aplicadas']],
    body: MODELOS_Y_MIDDLEWARES,
    theme: 'grid',
    rowPageBreak: 'avoid',
    styles: { fontSize: 7.3, cellPadding: 2.0, textColor: COLOR_TEXT, valign: 'top', lineColor: [226, 232, 240] },
    headStyles: { fillColor: COLOR_NAVY, textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 7.8 },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { cellWidth: 38, fontStyle: 'bold', textColor: COLOR_NAVY },
      1: { cellWidth: 58, font: 'courier', fontSize: 6.8, textColor: COLOR_BLUE },
      2: { cellWidth: 86 },
    },
    margin: { left: 14, right: 14, top: 28, bottom: 16 },
  });

  const yAfterMod = (doc as any).lastAutoTable.finalY + 6;
  doc.setTextColor(...COLOR_NAVY);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('5. Utilidades PDF, Exportadores y Fixtures de Datos', 14, yAfterMod);

  autoTable(doc, {
    startY: yAfterMod + 3,
    head: [['Bloque', 'Archivos del Repositorio', 'Detalle Técnico']],
    body: UTILS_Y_FIXTURES,
    theme: 'grid',
    rowPageBreak: 'avoid',
    styles: { fontSize: 7.3, cellPadding: 2.0, textColor: COLOR_TEXT, valign: 'top', lineColor: [226, 232, 240] },
    headStyles: { fillColor: [30, 58, 138], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 7.8 },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { cellWidth: 38, fontStyle: 'bold', textColor: COLOR_NAVY },
      1: { cellWidth: 58, font: 'courier', fontSize: 6.8, textColor: COLOR_BLUE },
      2: { cellWidth: 86 },
    },
    margin: { left: 14, right: 14, top: 28, bottom: 16 },
  });

  // ================= PÁGINA SIGUIENTE: MATRIZ DE PERFILES Y VISTAS HABILITADAS =================
  doc.addPage();
  dibujarEncabezadoPagina(doc, 'Matriz de Permisos y Vistas Habilitadas por Perfil', doc.getNumberOfPages());

  doc.setTextColor(...COLOR_NAVY);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('6. Matriz de Pantallas Habilitadas por Rol Institucional', 14, 31);

  doc.setTextColor(...COLOR_TEXT);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(
    'El componente Sidebar.tsx y los middlewares del servidor garantizan que cada usuario visualice y opere únicamente los módulos autorizados para su perfil:',
    14,
    36.5
  );

  autoTable(doc, {
    startY: 40,
    head: [['Perfil / Rol', 'Pantallas y Módulos Habilitados', 'Alcance Operativo y Reglas Clave']],
    body: MATRIZ_PERFILES,
    theme: 'grid',
    rowPageBreak: 'avoid',
    styles: { fontSize: 7.4, cellPadding: 2.2, textColor: COLOR_TEXT, valign: 'top', lineColor: [226, 232, 240] },
    headStyles: { fillColor: COLOR_NAVY, textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 7.9 },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { cellWidth: 26, fontStyle: 'bold', textColor: COLOR_NAVY },
      1: { cellWidth: 74, textColor: COLOR_BLUE },
      2: { cellWidth: 82 },
    },
    margin: { left: 14, right: 14, top: 28, bottom: 16 },
  });

  // ================= PÁGINAS DE CAPTURAS REPRESENTATIVAS (2 POR PÁGINA) =================
  const imgWidthMm = 156;
  const imgHeightMm = imgWidthMm * (760 / 1280); // ~92.6 mm (proporción 1280x760 exacta)

  for (let idx = 0; idx < capturas.length; idx += 2) {
    doc.addPage();
    const numPag = doc.getNumberOfPages();
    const esPrimeraDeCapturas = idx === 0;
    dibujarEncabezadoPagina(
      doc,
      'Capturas Representativas de Pantallas Habilitadas por Perfil',
      numPag
    );

    let yCursor = 28;
    if (esPrimeraDeCapturas) {
      doc.setTextColor(...COLOR_NAVY);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.text('7. Capturas Representativas del Sistema en Ejecución por Perfil', 14, yCursor + 2);
      yCursor += 5.5;
    }

    const par = capturas.slice(idx, idx + 2);
    for (const cap of par) {
      // Tarjeta de cabecera descriptiva
      doc.setFillColor(...COLOR_BG_LIGHT);
      doc.setDrawColor(203, 213, 225);
      doc.roundedRect(14, yCursor, pageWidth - 28, 17, 1.5, 1.5, 'FD');

      // Badge de perfil
      doc.setFillColor(...COLOR_NAVY);
      doc.roundedRect(17, yCursor + 2.5, 34, 5.5, 1, 1, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.text(cap.perfil.toUpperCase(), 34, yCursor + 6.2, { align: 'center' });

      // Título de pantalla
      doc.setTextColor(...COLOR_NAVY);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.2);
      doc.text(cap.tituloPantalla, 54, yCursor + 6.3);

      // Descripción corta
      doc.setTextColor(...COLOR_TEXT);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.text(`Módulos: ${cap.modulosHabilitados}`, 17, yCursor + 11.2, {
        maxWidth: pageWidth - 34,
      });
      doc.setTextColor(...COLOR_MUTED);
      doc.text(`Reglas / Alcance: ${cap.reglasClave}`, 17, yCursor + 15, {
        maxWidth: pageWidth - 34,
      });

      const yImg = yCursor + 18.5;
      const xImg = (pageWidth - imgWidthMm) / 2;

      if (cap.imagenBase64) {
        doc.setDrawColor(148, 163, 184);
        doc.setLineWidth(0.35);
        doc.rect(xImg - 0.5, yImg - 0.5, imgWidthMm + 1, imgHeightMm + 1);
        doc.addImage(cap.imagenBase64, 'PNG', xImg, yImg, imgWidthMm, imgHeightMm, undefined, 'FAST');
      }

      yCursor = yImg + imgHeightMm + 5.5;
    }
  }

  dibujarPieDePagina(doc);
  return doc;
}
