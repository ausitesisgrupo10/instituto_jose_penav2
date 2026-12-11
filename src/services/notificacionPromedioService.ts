/**
 * @archivo src/services/notificacionPromedioService.ts
 * @descripción Servicio encargado de generar notificaciones automáticas para Estudiantes y Padres/Tutores:
 * 1. Promedio menor a 4,00 (< 40%) por asignatura -> Alumno + Padre/Tutor.
 * 2. Inasistencias acumuladas >= 15 (RN-02) -> Alumno + Padre/Tutor.
 * 3. Sanciones disciplinarias (RN-03) -> Padre/Tutor en el mismo formato en que fueron cargadas.
 */

import mongoose from 'mongoose';
import { RegistroAcademico } from '../models/RegistroAcademico.js';
import { User } from '../models/User.js';
import { Materia } from '../models/Materia.js';
import { Parentesco } from '../models/Parentesco.js';
import { NotificacionAcademica } from '../models/NotificacionAcademica.js';
import { formatearPorcentajePromedio } from '../utils/estadoPromedio.js';
import { calcularMapaInasistenciasRN02PorAlumno } from './alertasTempranasService.js';
import {
  evaluarEstadoInasistenciasRN02,
  redondearDosDecimales,
  UMBRAL_PREVENTIVO_INASISTENCIAS,
} from '../utils/inasistenciasRn02.js';
import {
  obtenerPesoSancionRN03,
  resolverGravedadSancionRN03,
} from '../utils/sancionesRn03.js';

interface EvaluarOpciones {
  origenMutacion?: boolean;
}

/**
 * Evalúa el promedio actual de un alumno en una asignatura y notifica a Estudiante y Padre/Tutor si es < 4,00.
 */
export async function evaluarYNotificarPromedioMateria(
  alumnoIdRaw: unknown,
  materiaIdRaw: unknown,
  opciones: EvaluarOpciones = {}
): Promise<void> {
  if (!alumnoIdRaw || !materiaIdRaw) return;

  const alumnoIdStr = String((alumnoIdRaw as any)?._id || alumnoIdRaw);
  const materiaIdStr = String((materiaIdRaw as any)?._id || materiaIdRaw);

  if (
    !mongoose.Types.ObjectId.isValid(alumnoIdStr) ||
    !mongoose.Types.ObjectId.isValid(materiaIdStr)
  ) {
    return;
  }

  const notasDocs = await RegistroAcademico.find({
    alumno_id: alumnoIdStr,
    materia_id: materiaIdStr,
    tipo: 'nota',
    estado: { $ne: 'Inactivo' },
  }).select('valor');

  const valores: number[] = [];
  for (const doc of notasDocs) {
    const val = parseFloat(String(doc.valor || '').replace(',', '.'));
    if (!isNaN(val)) {
      valores.push(val);
    }
  }

  if (valores.length === 0) {
    if (opciones.origenMutacion) {
      await NotificacionAcademica.deleteMany({
        tipo: { $in: ['promedio_bajo', null] },
        alumno_id: alumnoIdStr,
        materia_id: materiaIdStr,
        leida: false,
      });
    }
    return;
  }

  const promedio = valores.reduce((acc, n) => acc + n, 0) / valores.length;

  if (promedio >= 4.0) {
    if (opciones.origenMutacion) {
      await NotificacionAcademica.deleteMany({
        tipo: { $in: ['promedio_bajo', null] },
        alumno_id: alumnoIdStr,
        materia_id: materiaIdStr,
        leida: false,
      });
    }
    return;
  }

  const [alumno, materia, parentescos] = await Promise.all([
    User.findById(alumnoIdStr).select('_id nombre apellido dni rol estado'),
    Materia.findById(materiaIdStr).select('_id nombre_materia'),
    Parentesco.find({ alumno_id: alumnoIdStr }).populate('padre_id', '_id rol estado'),
  ]);

  if (!alumno || !materia) return;

  const promedioRedondeado = Number(promedio.toFixed(2));
  const { porcentaje, porcentajeTexto } = formatearPorcentajePromedio(promedioRedondeado);
  const porcentajeNum = porcentaje ?? 0;

  const apellido = String(alumno.apellido || '').trim();
  const nombre = String(alumno.nombre || '').trim();
  const dni = String(alumno.dni || '-').trim();
  const asignatura = String(materia.nombre_materia || 'Asignatura').trim();
  const promedioComa = promedioRedondeado.toFixed(2).replace('.', ',');

  const mensaje = `Estudiante: ${apellido}, ${nombre} | DNI: ${dni} | Asignatura: ${asignatura} | Porcentaje obtenido: ${porcentajeTexto} (Promedio: ${promedioComa})`;

  const destinatarios: Array<{ id: mongoose.Types.ObjectId; rol: 'Alumno' | 'Padre' }> = [];
  const vistos = new Set<string>();

  if (alumno.estado !== 'Inactivo') {
    vistos.add(String(alumno._id));
    destinatarios.push({ id: alumno._id as mongoose.Types.ObjectId, rol: 'Alumno' });
  }

  for (const rel of parentescos as any[]) {
    const padre = rel.padre_id;
    if (padre && padre._id && padre.estado !== 'Inactivo') {
      const pid = String(padre._id);
      if (!vistos.has(pid)) {
        vistos.add(pid);
        destinatarios.push({ id: padre._id as mongoose.Types.ObjectId, rol: 'Padre' });
      }
    }
  }

  for (const dest of destinatarios) {
    if (opciones.origenMutacion) {
      const noLeidaExistente = await NotificacionAcademica.findOne({
        tipo: { $in: ['promedio_bajo', null] },
        destinatario_id: dest.id,
        alumno_id: alumno._id,
        materia_id: materia._id,
        leida: false,
      });

      if (noLeidaExistente) {
        if (noLeidaExistente.porcentajeTexto !== porcentajeTexto) {
          noLeidaExistente.tipo = 'promedio_bajo';
          noLeidaExistente.promedio = promedioRedondeado;
          noLeidaExistente.porcentaje = porcentajeNum;
          noLeidaExistente.porcentajeTexto = porcentajeTexto;
          noLeidaExistente.alumno_apellido = apellido;
          noLeidaExistente.alumno_nombre = nombre;
          noLeidaExistente.alumno_dni = dni;
          noLeidaExistente.asignatura = asignatura;
          noLeidaExistente.mensaje = mensaje;
          await noLeidaExistente.save();
        }
        continue;
      }
    } else {
      const yaNotificada = await NotificacionAcademica.findOne({
        tipo: { $in: ['promedio_bajo', null] },
        destinatario_id: dest.id,
        alumno_id: alumno._id,
        materia_id: materia._id,
        porcentajeTexto,
      }).select('_id');

      if (yaNotificada) {
        continue;
      }
    }

    await NotificacionAcademica.create({
      tipo: 'promedio_bajo',
      destinatario_id: dest.id,
      destinatario_rol: dest.rol,
      alumno_id: alumno._id,
      alumno_apellido: apellido,
      alumno_nombre: nombre,
      alumno_dni: dni,
      materia_id: materia._id,
      asignatura,
      promedio: promedioRedondeado,
      porcentaje: porcentajeNum,
      porcentajeTexto,
      mensaje,
      leida: false,
      fecha_lectura: null,
    });
  }
}

/**
 * Evalúa el acumulado ponderado de inasistencias RN-02 de un alumno.
 * Cuando alcanza 15 o más inasistencias, genera notificación automática para el Alumno y su Padre/Tutor vinculado.
 */
export async function evaluarYNotificarInasistenciasAlumno(
  alumnoIdRaw: unknown,
  opciones: EvaluarOpciones = {}
): Promise<void> {
  if (!alumnoIdRaw) return;
  const alumnoIdStr = String((alumnoIdRaw as any)?._id || alumnoIdRaw);
  if (!mongoose.Types.ObjectId.isValid(alumnoIdStr)) return;

  const [alumno, parentescos, mapaInas] = await Promise.all([
    User.findById(alumnoIdStr).select('_id nombre apellido dni rol estado perfil_metadata'),
    Parentesco.find({ alumno_id: alumnoIdStr }).populate('padre_id', '_id rol estado'),
    calcularMapaInasistenciasRN02PorAlumno([alumnoIdStr]),
  ]);

  if (!alumno || alumno.rol !== 'Alumno') return;

  const inasInfo = mapaInas.get(alumnoIdStr);
  const metaInas = Number(String(alumno.perfil_metadata?.inasistencias || 0).replace(',', '.'));
  const totalInas = redondearDosDecimales(
    Math.max(inasInfo?.acumulado || 0, isNaN(metaInas) ? 0 : metaInas)
  );

  if (totalInas < UMBRAL_PREVENTIVO_INASISTENCIAS) {
    if (opciones.origenMutacion) {
      await NotificacionAcademica.deleteMany({
        tipo: 'inasistencia_alerta',
        alumno_id: alumnoIdStr,
        leida: false,
      });
    }
    return;
  }

  const evalRn02 = evaluarEstadoInasistenciasRN02(totalInas);
  const apellido = String(alumno.apellido || '').trim();
  const nombre = String(alumno.nombre || '').trim();
  const dni = String(alumno.dni || '-').trim();

  const mensaje = `Estudiante: ${apellido}, ${nombre} | DNI: ${dni} | Inasistencias acumuladas: ${evalRn02.acumuladoTexto} / ${evalRn02.limite} (${evalRn02.porcentajeTexto}) | Estado: ${evalRn02.label} — ${evalRn02.accionRequerida}`;

  const destinatarios: Array<{ id: mongoose.Types.ObjectId; rol: 'Alumno' | 'Padre' }> = [];
  const vistos = new Set<string>();

  if (alumno.estado !== 'Inactivo') {
    vistos.add(String(alumno._id));
    destinatarios.push({ id: alumno._id as mongoose.Types.ObjectId, rol: 'Alumno' });
  }

  for (const rel of parentescos as any[]) {
    const padre = rel.padre_id;
    if (padre && padre._id && padre.estado !== 'Inactivo') {
      const pid = String(padre._id);
      if (!vistos.has(pid)) {
        vistos.add(pid);
        destinatarios.push({ id: padre._id as mongoose.Types.ObjectId, rol: 'Padre' });
      }
    }
  }

  for (const dest of destinatarios) {
    if (opciones.origenMutacion) {
      const noLeida = await NotificacionAcademica.findOne({
        tipo: 'inasistencia_alerta',
        destinatario_id: dest.id,
        alumno_id: alumno._id,
        leida: false,
      });

      if (noLeida) {
        if (
          noLeida.inasistencias_acumulado !== evalRn02.acumulado ||
          noLeida.inasistencias_estado !== evalRn02.label
        ) {
          noLeida.alumno_apellido = apellido;
          noLeida.alumno_nombre = nombre;
          noLeida.alumno_dni = dni;
          noLeida.inasistencias_acumulado = evalRn02.acumulado;
          noLeida.inasistencias_limite = evalRn02.limite;
          noLeida.inasistencias_porcentaje = evalRn02.porcentajeLimite;
          noLeida.inasistencias_estado = evalRn02.label;
          noLeida.porcentajeTexto = evalRn02.porcentajeTexto;
          noLeida.mensaje = mensaje;
          await noLeida.save();
        }
        continue;
      }
    } else {
      const yaNotificada = await NotificacionAcademica.findOne({
        tipo: 'inasistencia_alerta',
        destinatario_id: dest.id,
        alumno_id: alumno._id,
        inasistencias_acumulado: evalRn02.acumulado,
      }).select('_id');

      if (yaNotificada) {
        continue;
      }
    }

    await NotificacionAcademica.create({
      tipo: 'inasistencia_alerta',
      destinatario_id: dest.id,
      destinatario_rol: dest.rol,
      alumno_id: alumno._id,
      alumno_apellido: apellido,
      alumno_nombre: nombre,
      alumno_dni: dni,
      inasistencias_acumulado: evalRn02.acumulado,
      inasistencias_limite: evalRn02.limite,
      inasistencias_porcentaje: evalRn02.porcentajeLimite,
      inasistencias_estado: evalRn02.label,
      porcentajeTexto: evalRn02.porcentajeTexto,
      mensaje,
      leida: false,
      fecha_lectura: null,
    });
  }
}

/**
 * Envía al Padre/Tutor vinculado una notificación de Sanción Disciplinaria (RN-03)
 * conservando exactamente el mismo formato en el que fue cargada.
 */
export async function notificarSancionAPadre(
  registroRaw: any,
  opciones: EvaluarOpciones = {}
): Promise<void> {
  if (!registroRaw || registroRaw.tipo !== 'sancion' || registroRaw.estado === 'Inactivo') return;

  const alumnoIdStr = String(registroRaw.alumno_id?._id || registroRaw.alumno_id || '');
  const materiaIdStr = String(registroRaw.materia_id?._id || registroRaw.materia_id || '');
  const sancionIdStr = String(registroRaw._id || '');

  if (
    !mongoose.Types.ObjectId.isValid(alumnoIdStr) ||
    !mongoose.Types.ObjectId.isValid(sancionIdStr)
  ) {
    return;
  }

  const [alumno, materia, parentescos] = await Promise.all([
    User.findById(alumnoIdStr).select('_id nombre apellido dni estado'),
    mongoose.Types.ObjectId.isValid(materiaIdStr)
      ? Materia.findById(materiaIdStr).select('_id nombre_materia')
      : Promise.resolve(null),
    Parentesco.find({ alumno_id: alumnoIdStr }).populate('padre_id', '_id rol estado'),
  ]);

  if (!alumno) return;

  const cfg = resolverGravedadSancionRN03(registroRaw.gravedad, registroRaw.valor);
  const peso = obtenerPesoSancionRN03({
    gravedad: registroRaw.gravedad,
    valor: registroRaw.valor,
    pesoSancion: registroRaw.pesoSancion,
  });

  const apellido = String(alumno.apellido || '').trim();
  const nombre = String(alumno.nombre || '').trim();
  const dni = String(alumno.dni || '-').trim();
  const asignatura = String(
    materia?.nombre_materia || registroRaw.materia_id?.nombre_materia || 'Convivencia / General'
  ).trim();
  const articuloAEC = String(registroRaw.articuloAEC || '').trim();
  const descargo = String(registroRaw.descargoAlumno || '').trim();
  const observacion = String(registroRaw.observacion || '').trim();
  const estadoConvivencia = cfg.cambiaEstadoACondicional ? 'Condicional' : 'Regular';
  const gabEstado = cfg.requiereGabinetePsicopedagogico
    ? String(registroRaw.intervencionGabineteEstado || 'Pendiente de intervención')
    : 'No requerida';
  const estadoNotif = String(registroRaw.estadoNotificacion || 'Registrada');
  const fechaISO = registroRaw.fecha
    ? new Date(registroRaw.fecha).toISOString().split('T')[0]
    : new Date().toISOString().split('T')[0];

  const partesMensaje = [
    `Estudiante: ${apellido}, ${nombre} | DNI: ${dni}`,
    `Nivel ${cfg.nivel} · ${cfg.gravedad} (Peso: ${peso})`,
    `Asignatura: ${asignatura}`,
    articuloAEC ? `Artículo AEC: ${articuloAEC}` : '',
    `Estado Convivencia: ${estadoConvivencia}`,
    cfg.requiereGabinetePsicopedagogico ? `Gabinete Psicopedagógico: ${gabEstado}` : '',
    cfg.requiereFirmaTutor ? 'Requiere Firma del Tutor' : '',
    `Estado: ${estadoNotif}`,
    `Fecha: ${fechaISO}`,
    descargo ? `Descargo: ${descargo}` : '',
    observacion ? `Observación: ${observacion}` : '',
  ].filter(Boolean);

  const mensaje = partesMensaje.join(' | ');

  const padresIds = new Set<string>();
  for (const rel of parentescos as any[]) {
    const padre = rel.padre_id;
    if (padre && padre._id && padre.estado !== 'Inactivo') {
      padresIds.add(String(padre._id));
    }
  }

  for (const pid of padresIds) {
    if (opciones.origenMutacion) {
      const noLeida = await NotificacionAcademica.findOne({
        tipo: 'sancion_alerta',
        destinatario_id: pid,
        sancion_id: sancionIdStr,
        leida: false,
      });

      if (noLeida) {
        noLeida.alumno_apellido = apellido;
        noLeida.alumno_nombre = nombre;
        noLeida.alumno_dni = dni;
        noLeida.materia_id = materia?._id || null;
        noLeida.asignatura = asignatura;
        noLeida.sancion_nivel = cfg.nivel;
        noLeida.sancion_gravedad = cfg.gravedad;
        noLeida.sancion_peso = peso;
        noLeida.sancion_articulo_aec = articuloAEC;
        noLeida.sancion_descargo = descargo;
        noLeida.sancion_estado_convivencia = estadoConvivencia;
        noLeida.sancion_requiere_gabinete = cfg.requiereGabinetePsicopedagogico;
        noLeida.sancion_gabinete_estado = gabEstado;
        noLeida.sancion_requiere_firma_tutor = cfg.requiereFirmaTutor;
        noLeida.sancion_estado_notificacion = estadoNotif;
        noLeida.sancion_observacion = observacion;
        noLeida.sancion_fecha = fechaISO;
        noLeida.mensaje = mensaje;
        await noLeida.save();
        continue;
      }
    } else {
      const yaExiste = await NotificacionAcademica.findOne({
        tipo: 'sancion_alerta',
        destinatario_id: pid,
        sancion_id: sancionIdStr,
      }).select('_id');

      if (yaExiste) continue;
    }

    await NotificacionAcademica.create({
      tipo: 'sancion_alerta',
      destinatario_id: pid,
      destinatario_rol: 'Padre',
      alumno_id: alumno._id,
      alumno_apellido: apellido,
      alumno_nombre: nombre,
      alumno_dni: dni,
      materia_id: materia?._id || null,
      asignatura,
      sancion_id: sancionIdStr,
      sancion_nivel: cfg.nivel,
      sancion_gravedad: cfg.gravedad,
      sancion_peso: peso,
      sancion_articulo_aec: articuloAEC,
      sancion_descargo: descargo,
      sancion_estado_convivencia: estadoConvivencia,
      sancion_requiere_gabinete: cfg.requiereGabinetePsicopedagogico,
      sancion_gabinete_estado: gabEstado,
      sancion_requiere_firma_tutor: cfg.requiereFirmaTutor,
      sancion_estado_notificacion: estadoNotif,
      sancion_observacion: observacion,
      sancion_fecha: fechaISO,
      mensaje,
      leida: false,
      fecha_lectura: null,
    });
  }
}

/**
 * Sincroniza alertas faltantes para una lista de alumnos:
 * - Promedios < 4,00
 * - Inasistencias >= 15 (RN-02)
 * - Sanciones disciplinarias activas (RN-03) para tutores
 */
export async function sincronizarNotificacionesParaAlumnos(alumnoIds: unknown[]): Promise<void> {
  const idsValidos = Array.from(
    new Set(
      alumnoIds
        .map((id) => String((id as any)?._id || id || ''))
        .filter((id) => mongoose.Types.ObjectId.isValid(id))
    )
  );
  if (idsValidos.length === 0) return;

  const objectIds = idsValidos.map((id) => new mongoose.Types.ObjectId(id));

  const [paresNotas, sancionesActivas] = await Promise.all([
    RegistroAcademico.aggregate([
      {
        $match: {
          alumno_id: { $in: objectIds },
          tipo: 'nota',
          estado: { $ne: 'Inactivo' },
        },
      },
      {
        $group: {
          _id: { alumno_id: '$alumno_id', materia_id: '$materia_id' },
        },
      },
    ]),
    RegistroAcademico.find({
      alumno_id: { $in: objectIds },
      tipo: 'sancion',
      estado: { $ne: 'Inactivo' },
    }).populate('materia_id', 'nombre_materia'),
  ]);

  for (const par of paresNotas) {
    await evaluarYNotificarPromedioMateria(par._id.alumno_id, par._id.materia_id, {
      origenMutacion: false,
    });
  }

  for (const aid of idsValidos) {
    await evaluarYNotificarInasistenciasAlumno(aid, { origenMutacion: false });
  }

  for (const sanc of sancionesActivas) {
    await notificarSancionAPadre(sanc, { origenMutacion: false });
  }
}
