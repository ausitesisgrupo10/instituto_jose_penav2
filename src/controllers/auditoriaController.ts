/**
 * @archivo src/controllers/auditoriaController.ts
 * @descripción Controlador REST estrictamente de solo lectura para el módulo Auditar (roles Director y No Docente).
 */

import { Response } from 'express';
import { AuthRequest } from '../middleware/authMiddleware.js';
import { consultarAuditoriaSoloLectura } from '../services/auditoriaService.js';
import {
  ROLES_USUARIO_VALIDOS,
  validarDecimalEnRango,
  validarEnum,
  validarFechaStringYYYYMMDD,
  validarTexto,
} from '../utils/validadoresBackend.js';

const CATEGORIAS_FILTRO_AUDITORIA = [
  'todas',
  'calificacion',
  'asistencia',
  'sancion',
  'usuario_vinculo',
] as const;

const ROLES_FILTRO_AUDITORIA = ['Todos', 'todos', ...ROLES_USUARIO_VALIDOS] as const;

export async function listarRegistrosAuditoria(req: AuthRequest, res: Response): Promise<void> {
  try {
    const searchCheck = validarTexto(req.query.search, 'búsqueda', {
      obligatorio: false,
      maxLen: 120,
      defaultValor: '',
    });
    if (!searchCheck.ok) {
      res.status(400).json({ error: searchCheck.error });
      return;
    }

    const catCheck = validarEnum(
      req.query.categoria,
      CATEGORIAS_FILTRO_AUDITORIA,
      'categoría de auditoría',
      { obligatorio: false }
    );
    if (!catCheck.ok) {
      res.status(400).json({ error: catCheck.error });
      return;
    }

    const rolCheck = validarEnum(
      req.query.rol,
      ROLES_FILTRO_AUDITORIA,
      'rol de auditoría',
      { obligatorio: false }
    );
    if (!rolCheck.ok) {
      res.status(400).json({ error: rolCheck.error });
      return;
    }

    const desdeCheck = validarFechaStringYYYYMMDD(req.query.fechaDesde, 'Fecha Desde', false);
    if (!desdeCheck.ok) {
      res.status(400).json({ error: desdeCheck.error });
      return;
    }

    const hastaCheck = validarFechaStringYYYYMMDD(req.query.fechaHasta, 'Fecha Hasta', false);
    if (!hastaCheck.ok) {
      res.status(400).json({ error: hastaCheck.error });
      return;
    }

    const fechaDesde = desdeCheck.value || undefined;
    const fechaHasta = hastaCheck.value || undefined;
    if (fechaDesde && fechaHasta && fechaDesde > fechaHasta) {
      res.status(400).json({ error: 'La "Fecha Desde" no puede ser mayor que la "Fecha Hasta".' });
      return;
    }

    const pageCheck = validarDecimalEnRango(req.query.page, 1, 100000, 'página', {
      obligatorio: false,
      defaultValor: 1,
      maxDecimales: 0,
    });
    if (!pageCheck.ok) {
      res.status(400).json({ error: pageCheck.error });
      return;
    }

    const limitCheck = validarDecimalEnRango(req.query.limit, 1, 200, 'límite por página', {
      obligatorio: false,
      defaultValor: 50,
      maxDecimales: 0,
    });
    if (!limitCheck.ok) {
      res.status(400).json({ error: limitCheck.error });
      return;
    }

    const rolNormalizado = rolCheck.value === 'todos' ? 'Todos' : rolCheck.value;

    const resultado = await consultarAuditoriaSoloLectura({
      search: searchCheck.value || undefined,
      categoria: catCheck.value,
      rol: rolNormalizado,
      fechaDesde,
      fechaHasta,
      page: pageCheck.value ?? 1,
      limit: limitCheck.value ?? 50,
    });

    res.json(resultado);
  } catch (error: any) {
    console.error('❌ Error al consultar auditoría:', error);
    res.status(500).json({ error: 'Error al consultar el historial de auditoría.', detalle: error.message });
  }
}
