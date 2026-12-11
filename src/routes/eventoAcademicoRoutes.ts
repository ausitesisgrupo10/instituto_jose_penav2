/**
 * @archivo src/routes/eventoAcademicoRoutes.ts
 * @descripción Rutas de Express para el Calendario Académico Institucional del Instituto José Peña.
 */

import { Router, Response, NextFunction } from 'express';
import {
  listarEventosAcademicos,
  obtenerProximosEventos,
  crearEventoAcademico,
  actualizarEventoAcademico,
  eliminarEventoAcademico,
  restablecerEventosDefault,
} from '../controllers/eventoAcademicoController.js';
import { autenticarJWT, AuthRequest } from '../middleware/authMiddleware.js';

const router = Router();

// Middleware estricto: únicamente el Director puede crear, editar, eliminar o restablecer eventos
function soloDirector(req: AuthRequest, res: Response, next: NextFunction): void {
  if (!req.usuario) {
    res.status(401).json({ error: 'No autenticado.' });
    return;
  }
  if (req.usuario.rol !== 'Director') {
    res.status(403).json({
      error: `Acceso denegado. El rol ${req.usuario.rol} solo tiene acceso de lectura al calendario.`,
    });
    return;
  }
  next();
}

// Todas las rutas del calendario requieren autenticación JWT
router.use(autenticarJWT);

/**
 * @ruta GET /api/eventos-academicos
 * @descripción Listado de eventos académicos en modo lectura para todos los roles.
 */
router.get('/', listarEventosAcademicos);

/**
 * @ruta GET /api/eventos-academicos/proximos
 * @descripción Próximos eventos destacados a partir de hoy (solo lectura).
 */
router.get('/proximos', obtenerProximosEventos);

/**
 * @ruta POST /api/eventos-academicos
 * @descripción Crear un nuevo evento en el calendario (Exclusivo Director).
 */
router.post('/', soloDirector, crearEventoAcademico);

/**
 * @ruta PUT /api/eventos-academicos/:id
 * @descripción Actualizar un evento existente (Exclusivo Director).
 */
router.put('/:id', soloDirector, actualizarEventoAcademico);

/**
 * @ruta DELETE /api/eventos-academicos/:id
 * @descripción Eliminar un evento (Exclusivo Director).
 */
router.delete('/:id', soloDirector, eliminarEventoAcademico);

/**
 * @ruta POST /api/eventos-academicos/restablecer
 * @descripción Restablece los eventos oficiales por defecto para 2026 (Exclusivo Director).
 */
router.post('/restablecer', soloDirector, restablecerEventosDefault);

export default router;
