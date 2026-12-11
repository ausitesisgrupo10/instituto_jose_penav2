/**
 * @archivo src/routes/notificacionRoutes.ts
 * @descripción Rutas REST para notificaciones académicas de promedio < 4,00 (< 40%).
 */

import { Router } from 'express';
import { autenticarJWT } from '../middleware/authMiddleware.js';
import {
  listarMisNotificaciones,
  marcarNotificacionLeida,
  marcarTodasNotificacionesLeidas,
} from '../controllers/notificacionController.js';

const router = Router();

router.use(autenticarJWT);

router.get('/', listarMisNotificaciones);
router.patch('/leer-todas', marcarTodasNotificacionesLeidas);
router.patch('/:id/leer', marcarNotificacionLeida);

export default router;
