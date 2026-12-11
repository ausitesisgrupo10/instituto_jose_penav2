/**
 * @archivo src/routes/registroRoutes.ts
 * @descripción Rutas de Express para Registros Académicos, Calificaciones, Sanciones, Auditoría y Períodos Trimestrales.
 */

import { Router } from 'express';
import {
  registrarCalificacion,
  listarRegistros,
  actualizarRegistro,
  eliminarRegistro,
  listarPeriodosTrimestre,
  cambiarEstadoPeriodoTrimestre,
  rectificarCalificacion,
  validarSancionConvivencia,
} from '../controllers/registroController.js';
import { autenticarJWT, autorizarRoles } from '../middleware/authMiddleware.js';
import { validarTitularidadMateria } from '../middleware/docenteAuthMiddleware.js';

const router = Router();

router.use(autenticarJWT);

// Períodos trimestrales (Abierto / Cerrado)
router.get('/periodos', listarPeriodosTrimestre);
router.put('/periodos/:trimestre', autorizarRoles('Admin', 'Director'), cambiarEstadoPeriodoTrimestre);

// Consultas y ABM de registros
router.get('/', listarRegistros);
router.post('/', autorizarRoles('Admin', 'Director', 'Docente', 'No Docente'), validarTitularidadMateria, registrarCalificacion);
router.post('/:id/rectificar', autorizarRoles('Admin', 'Director'), rectificarCalificacion);
router.put('/:id/validar', autorizarRoles('Admin', 'Director'), validarSancionConvivencia);
router.put('/:id', autorizarRoles('Admin', 'Director', 'Docente', 'No Docente'), validarTitularidadMateria, actualizarRegistro);
router.delete('/:id', autorizarRoles('Director'), eliminarRegistro);

export default router;
