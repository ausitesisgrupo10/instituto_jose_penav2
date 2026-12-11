/**
 * @archivo src/routes/solicitudBajaRoutes.ts
 * @descripción Rutas Express para el circuito de solicitudes de Baja Lógica:
 * - No Docente solicita la baja (POST /api/solicitudes-baja)
 * - Director y No Docente consultan el estado (GET /api/solicitudes-baja)
 * - EXCLUSIVAMENTE Director confirma o rechaza (PATCH /api/solicitudes-baja/:id/resolver)
 */

import { Router } from 'express';
import { autenticarJWT, autorizarRoles } from '../middleware/authMiddleware.js';
import {
  crearSolicitudBajaLogica,
  listarSolicitudesBajaLogica,
  resolverSolicitudBajaLogica,
} from '../controllers/solicitudBajaController.js';

const router = Router();

router.use(autenticarJWT);

router.get('/', autorizarRoles('Director', 'No Docente'), listarSolicitudesBajaLogica);
router.post('/', autorizarRoles('No Docente'), crearSolicitudBajaLogica);
router.patch('/:id/resolver', autorizarRoles('Director'), resolverSolicitudBajaLogica);

export default router;
