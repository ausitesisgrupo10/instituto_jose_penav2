/**
 * @archivo server.ts
 * @descripción Servidor principal Node.js con Express.js e integración Vite para el "Instituto José Peña".
 * @arquitectura REST API con MongoDB / Mongoose ODM y Middleware de seguridad JWT.
 */

import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { conectarBD, obtenerEstadoBD } from './src/db/database.js';

import authRoutes from './src/routes/authRoutes.js';
import userRoutes from './src/routes/userRoutes.ts';
import cursoRoutes from './src/routes/cursoRoutes.ts';
import seccionRoutes from './src/routes/seccionRoutes.ts';
import materiaRoutes from './src/routes/materiaRoutes.ts';
import parentescoRoutes from './src/routes/parentescoRoutes.ts';
import registroRoutes from './src/routes/registroRoutes.ts';
import asistenciaDocenteRoutes from './src/routes/asistenciaDocenteRoutes.ts';
import reporteRoutes from './src/routes/reporteRoutes.ts';
import alumnoRoutes from './src/routes/alumnoRoutes.ts';
import docenteRoutes from './src/routes/docenteRoutes.ts';
import noDocenteRoutes from './src/routes/noDocenteRoutes.ts';
import tutorRoutes from './src/routes/tutorRoutes.ts';
import mongoose from 'mongoose';
import eventoAcademicoRoutes from './src/routes/eventoAcademicoRoutes.ts';
import directorRoutes from './src/routes/directorRoutes.ts';
import notificacionRoutes from './src/routes/notificacionRoutes.ts';
import auditoriaRoutes from './src/routes/auditoriaRoutes.ts';
import solicitudBajaRoutes from './src/routes/solicitudBajaRoutes.ts';
import { limpiarEventosExpirados } from './src/controllers/eventoAcademicoController.js';

const PORT = 3000;
const HOST = '0.0.0.0';

/**
 * @función iniciarServidor
 * @descripción Configura e inicia la base de datos, middlewares de Express y enrutamiento REST.
 */
async function iniciarServidor() {
  const app = express();

  // Middlewares globales
  app.use(cors());
  app.use(express.json({ limit: '10mb' }));

  // Conexión a MongoDB (Atlas via MONGODB_URI o respaldo local/en memoria) iniciada tras enlazar el puerto 3000
  let dbReadyPromise: Promise<void> | null = null;
  let dbInitError: unknown = null;
  const asegurarConexionBD = () => {
    if (!dbReadyPromise) {
      dbReadyPromise = conectarBD().catch((err) => {
        dbInitError = err;
      });
    }
    return dbReadyPromise;
  };

  // Endpoint de salud (responde de inmediato para healthchecks)
  app.get('/api/health', (req, res) => {
    const estadoBd = obtenerEstadoBD();
    res.json({
      status: 'ok',
      institucion: 'Instituto José Peña',
      dbMode: estadoBd.modo,
      fecha: new Date().toISOString(),
    });
  });

  // Asegurar que la BD y el seeding inicial terminaron antes de atender rutas de negocio /api/*
  app.use('/api', async (req, res, next) => {
    try {
      await asegurarConexionBD();
      if (dbInitError) {
        throw dbInitError;
      }
      next();
    } catch (err) {
      next(err);
    }
  });

  // Rutas REST de la API del Instituto José Peña
  app.use('/api/auth', authRoutes);
  app.use('/api/usuarios', userRoutes);
  app.use('/api/cursos', cursoRoutes);
  app.use('/api/secciones', seccionRoutes);
  app.use('/api/materias', materiaRoutes);
  app.use('/api/parentescos', parentescoRoutes);
  app.use('/api/registros', registroRoutes);
  app.use('/api/registros-academicos', registroRoutes);
  app.use(
    '/api/calificaciones',
    (req, _res, next) => {
      if (req.method === 'GET' && !req.query.tipo) req.query.tipo = 'nota';
      if (req.method === 'POST' && req.body && !req.body.tipo) req.body.tipo = 'nota';
      next();
    },
    registroRoutes
  );
  app.use(
    '/api/sanciones',
    (req, _res, next) => {
      if (req.method === 'GET' && !req.query.tipo) req.query.tipo = 'sancion';
      if (req.method === 'POST' && req.body && !req.body.tipo) req.body.tipo = 'sancion';
      next();
    },
    registroRoutes
  );
  app.use('/api/asistencia-docente', asistenciaDocenteRoutes);
  app.use('/api/reportes', reporteRoutes);
  app.use('/api/alumnos', alumnoRoutes);
  app.use('/api/docentes', docenteRoutes);
  app.use('/api/no-docente', noDocenteRoutes);
  app.use('/api/tutor', tutorRoutes);
  app.use('/api/eventos-academicos', eventoAcademicoRoutes);
  app.use('/api/calendario', eventoAcademicoRoutes);
  app.use('/api/director', directorRoutes);
  app.use('/api/notificaciones', notificacionRoutes);
  app.use('/api/auditoria', auditoriaRoutes);
  app.use('/api/solicitudes-baja', solicitudBajaRoutes);

  // Configuración de Vite / Servidor Estático
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`🚀 Servidor del Instituto José Peña ejecutándose en http://${HOST}:${PORT}`);
    void asegurarConexionBD();
  });

  // Limpieza periódica cada 60 segundos para eliminar eventos 1 hora después de su finalización
  setInterval(() => {
    if (mongoose.connection.readyState === 1) {
      void limpiarEventosExpirados();
    }
  }, 60_000);
}

iniciarServidor().catch((error) => {
  console.error('❌ Error fatal al iniciar el servidor:', error);
});
