/**
 * @archivo src/controllers/reporteController.ts
 * @descripción Controlador para la consolidación de Reportes, KPIs y Estadísticas del Instituto José Peña.
 */

import { Response } from 'express';
import { User } from '../models/User.js';
import { Curso } from '../models/Curso.js';
import { Seccion } from '../models/Seccion.js';
import { Materia } from '../models/Materia.js';
import { RegistroAcademico } from '../models/RegistroAcademico.js';
import { AsistenciaDocente } from '../models/AsistenciaDocente.js';
import { AuthRequest } from '../middleware/authMiddleware.js';
import { obtenerPesoSancionRN03 } from '../utils/sancionesRn03.js';
import {
  generarPayloadReporteEjecutivo,
  TIPOS_REPORTE_EJECUTIVO,
  TipoReporteEjecutivo,
} from '../services/reportesEjecutivosService.js';
import {
  validarEnum,
  validarFechaStringYYYYMMDD,
  validarTexto,
} from '../utils/validadoresBackend.js';

/**
 * @función obtenerEstadisticasKPI
 * @descripción Calcula el número total de usuarios por rol, materias y cursos para el Dashboard.
 * @param {AuthRequest} req - Solicitud HTTP.
 * @param {Response} res - Respuesta HTTP con objeto IDashboardStats.
 */
export async function obtenerEstadisticasKPI(req: AuthRequest, res: Response): Promise<void> {
  try {
    const [
      totalUsuarios,
      totalAlumnos,
      totalDocentes,
      totalPadres,
      totalNoDocentes,
      totalMaterias,
      totalCursos,
      totalSecciones,
    ] = await Promise.all([
      User.countDocuments(),
      User.countDocuments({ rol: 'Alumno' }),
      User.countDocuments({ rol: 'Docente' }),
      User.countDocuments({ rol: 'Padre' }),
      User.countDocuments({ rol: 'No Docente' }),
      Materia.countDocuments(),
      Curso.countDocuments(),
      Seccion.countDocuments(),
    ]);

    res.json({
      totalUsuarios,
      totalAlumnos,
      totalDocentes,
      totalPadres,
      totalNoDocentes,
      totalMaterias,
      totalCursos,
      totalSecciones,
    });
  } catch (error: any) {
    res.status(500).json({ error: 'Error al obtener estadísticas del dashboard.', detalle: error.message });
  }
}

/**
 * @función generarReporteEstadistico
 * @descripción Genera datos analíticos agregados (distribución de notas, inasistencias por nivel, cumplimiento docente).
 * @param {AuthRequest} req - Solicitud HTTP.
 * @param {Response} res - Respuesta HTTP con conjuntos de datos para gráficos.
 * @reglaDeNegocio Utilizado por Administradores y No Docentes para visualización estadística.
 */
export async function generarReporteEstadistico(req: AuthRequest, res: Response): Promise<void> {
  try {
    const notas = await RegistroAcademico.find({ tipo: 'nota', estado: { $ne: 'Inactivo' } } as any);
    const inasistencias = await RegistroAcademico.find({ tipo: 'inasistencia', estado: { $ne: 'Inactivo' } } as any);
    const sanciones = await RegistroAcademico.find({ tipo: 'sancion', estado: { $ne: 'Inactivo' } } as any);
    const asistenciasDocentes = await AsistenciaDocente.find();

    // Rango de notas
    let aprobados = 0; // >= 6
    let promocionados = 0; // >= 8
    let desaprobados = 0; // < 6

    notas.forEach((n) => {
      const v = parseFloat(n.valor);
      if (!isNaN(v)) {
        if (v >= 8) promocionados++;
        else if (v >= 6) aprobados++;
        else desaprobados++;
      }
    });

    // Asistencia docente
    let docentesPresentes = 0;
    let docentesAusentes = 0;
    let docentesLicencia = 0;

    asistenciasDocentes.forEach((a) => {
      if (a.estado === 'Presente') docentesPresentes++;
      else if (a.estado === 'Ausente') docentesAusentes++;
      else docentesLicencia++;
    });

    res.json({
      resumenNotas: {
        promocionados,
        aprobados,
        desaprobados,
        total: notas.length,
      },
      resumenAsistenciaAlumnos: {
        totalInasistencias: inasistencias.length,
        totalSanciones: Number(
          sanciones
            .reduce(
              (acc: number, s: any) =>
                acc +
                obtenerPesoSancionRN03({
                  gravedad: s.gravedad,
                  valor: s.valor,
                  pesoSancion: s.pesoSancion,
                }),
              0
            )
            .toFixed(2)
        ),
      },
      resumenAsistenciaDocente: {
        presentes: docentesPresentes,
        ausentes: docentesAusentes,
        licencias: docentesLicencia,
      },
    });
  } catch (error: any) {
    res.status(500).json({ error: 'Error al generar reporte estadístico.', detalle: error.message });
  }
}

/**
 * @función obtenerReporteEjecutivo
 * @descripción Genera el conjunto estructurado (metadatos, KPIs, columnas y filas normalizadas)
 * para los 6 Reportes Ejecutivos en PDF de Gestión Directiva.
 */
export async function obtenerReporteEjecutivo(req: AuthRequest, res: Response): Promise<void> {
  try {
    const q = req.query as Record<string, unknown>;

    const vTipo = validarEnum(
      q.tipoReporte ?? 'rendimiento_semaforo',
      TIPOS_REPORTE_EJECUTIVO,
      'tipoReporte',
      { obligatorio: true, defaultValor: 'rendimiento_semaforo' }
    );
    if (!vTipo.ok || !vTipo.value) {
      res.status(400).json({ error: vTipo.error });
      return;
    }

    const vTrim = validarEnum(q.trimestre ?? 'todos', ['todos', '1', '2', '3'] as const, 'trimestre', {
      defaultValor: 'todos',
    });
    if (!vTrim.ok) {
      res.status(400).json({ error: vTrim.error });
      return;
    }

    const vSem = validarEnum(
      q.semaforo ?? 'todos',
      ['todos', 'verde', 'amarillo', 'rojo', 'gris'] as const,
      'semaforo',
      { defaultValor: 'todos' }
    );
    if (!vSem.ok) {
      res.status(400).json({ error: vSem.error });
      return;
    }

    const vNivel = validarEnum(
      q.nivelGravedad ?? 'todos',
      ['todos', '1', '2', '3'] as const,
      'nivelGravedad',
      { defaultValor: 'todos' }
    );
    if (!vNivel.ok) {
      res.status(400).json({ error: vNivel.error });
      return;
    }

    const vRolPers = validarEnum(
      q.rolPersonal ?? 'Todos',
      ['Todos', 'Docente', 'No Docente'] as const,
      'rolPersonal',
      { defaultValor: 'Todos' }
    );
    if (!vRolPers.ok) {
      res.status(400).json({ error: vRolPers.error });
      return;
    }

    const vDesde = validarFechaStringYYYYMMDD(q.fechaDesde, 'Fecha Desde', false);
    if (!vDesde.ok) {
      res.status(400).json({ error: vDesde.error });
      return;
    }

    const vHasta = validarFechaStringYYYYMMDD(q.fechaHasta, 'Fecha Hasta', false);
    if (!vHasta.ok) {
      res.status(400).json({ error: vHasta.error });
      return;
    }

    if (vDesde.value && vHasta.value && vDesde.value > vHasta.value) {
      res.status(400).json({ error: 'La "Fecha Desde" no puede ser posterior a la "Fecha Hasta".' });
      return;
    }

    const vCurso = validarTexto(q.cursoDivision, 'cursoDivision', { maxLen: 120, defaultValor: 'Todos' });
    if (!vCurso.ok) {
      res.status(400).json({ error: vCurso.error });
      return;
    }

    const vCat = validarTexto(q.categoria, 'categoria', { maxLen: 80, defaultValor: 'todas' });
    if (!vCat.ok) {
      res.status(400).json({ error: vCat.error });
      return;
    }

    const vEstado = validarTexto(q.estado, 'estado', { maxLen: 80, defaultValor: 'todos' });
    if (!vEstado.ok) {
      res.status(400).json({ error: vEstado.error });
      return;
    }

    const vSearch = validarTexto(q.search, 'search', { maxLen: 120, defaultValor: '' });
    if (!vSearch.ok) {
      res.status(400).json({ error: vSearch.error });
      return;
    }

    const soloRiesgo = String(q.soloRiesgo || '').toLowerCase() === 'true';

    const payload = await generarPayloadReporteEjecutivo({
      tipoReporte: vTipo.value as TipoReporteEjecutivo,
      cursoDivision: vCurso.value || 'Todos',
      trimestre: (vTrim.value || 'todos') as 'todos' | '1' | '2' | '3',
      fechaDesde: vDesde.value || '',
      fechaHasta: vHasta.value || '',
      soloRiesgo,
      semaforo: (vSem.value || 'todos') as 'todos' | 'verde' | 'amarillo' | 'rojo' | 'gris',
      categoria: vCat.value || 'todas',
      nivelGravedad: (vNivel.value || 'todos') as 'todos' | '1' | '2' | '3',
      rolPersonal: (vRolPers.value || 'Todos') as 'Todos' | 'Docente' | 'No Docente',
      estado: vEstado.value || 'todos',
      search: vSearch.value || '',
    });

    res.json(payload);
  } catch (error: any) {
    console.error('❌ Error al generar reporte ejecutivo:', error);
    res.status(500).json({
      error: 'Error interno al consolidar el reporte ejecutivo.',
      detalle: error.message,
    });
  }
}
