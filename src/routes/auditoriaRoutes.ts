/**
 * @archivo src/routes/auditoriaRoutes.ts
 * @descripción Rutas REST estrictamente de solo lectura para el módulo Auditar.
 * Accesible exclusivamente para los roles Director y No Docente.
 */

import { Router } from 'express';
import { autenticarJWT, autorizarRoles } from '../middleware/authMiddleware.js';
import { listarRegistrosAuditoria } from '../controllers/auditoriaController.js';

const router = Router();

router.use(autenticarJWT);

// Solo lectura (GET): Director y No Docente
router.get('/', autorizarRoles('Director', 'No Docente'), listarRegistrosAuditoria);

export default router;
