# Sistema de Gestión Educativa — Instituto José Peña

Plataforma web integral de gestión académica, administrativa, control de asistencia, seguimiento disciplinario y emisión de informes oficiales desarrollada para el **Instituto José Peña**.

* **URL en Producción:** <https://instituto-jose-pena2.onrender.com>
* **Repositorio Oficial:** `ausitesisgrupo10/instituto_jose_penav2` (rama `main`)
* **Base de Datos en la Nube:** MongoDB Atlas (`Cluster0` — Base `instituto_jose_pena`)

---

## 1. Estructura del Proyecto

La solución sigue una arquitectura cliente-servidor unificada en TypeScript/JavaScript, donde el servidor Express expone la API REST y sirve los activos estáticos compilados del frontend en React.

```text
instituto_jose_penav2/
├── src/                        # Código fuente del frontend (React 19 + Vite + Tailwind CSS)
│   ├── components/             # Componentes reutilizables de interfaz, modales y tablas
│   ├── pages/                  # Vistas por módulo (Dashboard, Asistencias, Reportes, Boletín, ABM, etc.)
│   ├── context/                # Manejo de sesión, autenticación JWT y rol activo
│   └── services/               # Clientes HTTP para comunicación con los endpoints de la API REST
├── server.ts                   # Punto de entrada del servidor Express/TypeScript y montaje en producción
├── dist/                       # Artefactos compilados para producción (generados en build)
│   ├── index.html              # Entrada HTML compilada por Vite
│   ├── assets/                 # Bundles JS/CSS optimizados del frontend
│   └── server.cjs              # Servidor backend empaquetado con esbuild (CommonJS)
├── .data/                      # Directorio de almacenamiento local de contingencia (solo fallback)
├── package.json                # Dependencias, scripts de desarrollo, compilación y arranque
└── README.md                   # Documentación técnica, método actual y guía de accesos
```

---

## 2. Método Actual (`Current Method`)

### 2.1. Stack Tecnológico

* **Frontend:** React 19, Vite 6, Tailwind CSS, Lucide Icons, `jspdf` + `jspdf-autotable` (generación de reportes en PDF no editable).
* **Backend:** Node.js, Express, TypeScript, empaquetado productivo mediante `esbuild`.
* **Seguridad y Autenticación:** JSON Web Tokens (`jsonwebtoken`) para control de sesión y `bcryptjs` para el cifrado irreversible de contraseñas.
* **Persistencia:** MongoDB Atlas (v8.0, región AWS `sa-east-1`) operado mediante **Mongoose**.

### 2.2. Arquitectura de Persistencia y Seeding No Destructivo

El backend implementa una estrategia de conexión resiliente e idempotente:

1. **Conexión Primaria a MongoDB Atlas:** Al detectar la variable de entorno `MONGODB_URI`, Mongoose establece conexión directa con el clúster en la nube (`instituto_jose_pena`).
2. **Mecanismo de Respaldo (Fallback):** Únicamente si `MONGODB_URI` no está configurada o ante una contingencia aislada de red, el servidor utiliza `MongoMemoryServer` (`.data/mongodb`) para mantener la operatividad en entornos locales.
3. **Seeding Idempotente (Sin Borrado Destructivo):**
   * Al iniciar, el sistema verifica `User.countDocuments() === 0`.
   * Si la base ya contiene registros, se omite cualquier reinicialización para preservar altas, bajas y modificaciones realizadas en producción ante reinicios o nuevos despliegues.
   * Sobre base vacía, siembra automáticamente el dataset institucional: **8 cursos**, **14 divisiones** (turnos mañana y tarde), **136 usuarios** con claves cifradas, **5 materias** y **5 vínculos de parentesco**.

### 2.3. Flujo de Compilación, Despliegue y Ejecución

* **Instalación y Desarrollo Local:**

  ```bash
  npm install
  npm run dev
  ```

  *(Levanta el entorno en modo desarrollo utilizando `tsx server.ts`.)*

* **Compilación para Producción (`Build Command` en Render):**

  ```bash
  npm install && npm run build
  ```

  *(Ejecuta `vite build` para generar el cliente estático en `dist/` y `esbuild server.ts --bundle --platform=node --format=cjs --packages=external --sourcemap --outfile=dist/server.cjs` para empaquetar el servidor.)*

* **Ejecución en Producción (`Start Command` en Render):**

  ```bash
  npm start
  ```

  *(Inicia `node dist/server.cjs` escuchando en el puerto asignado por el entorno.)*

### 2.4. Variables de Entorno Requeridas

Para ejecutar el sistema en producción (Render) o en un entorno local conectado a la nube, deben configurarse las siguientes variables:

| Variable | Descripción | Ejemplo / Valor |
| :--- | :--- | :--- |
| `MONGODB_URI` | Cadena de conexión SRV hacia MongoDB Atlas apuntando a la base `instituto_jose_pena`. | `mongodb+srv://<usuario>:<password>@cluster0.yxfghlz.mongodb.net/instituto_jose_pena?retryWrites=true&w=majority` |
| `NODE_ENV` | Define el modo de ejecución del servidor y la entrega de archivos estáticos compilados. | `production` |
| `JWT_SECRET` | Clave secreta utilizada para firmar y verificar los tokens de autenticación de usuarios. | `<clave_secreta_segura>` |

---

## 3. Accesos y Operación por Roles (RBAC)

### 3.1. Ingreso a la Plataforma

1. Acceder desde cualquier navegador web actualizado a **<https://instituto-jose-pena2.onrender.com>**.
2. En la pantalla de inicio de sesión, ingresar el **DNI** registrado (sin puntos ni espacios) y la **contraseña** asignada.
3. El sistema identifica el rol del usuario y habilita dinámicamente los módulos correspondientes en la barra de navegación lateral.

### 3.2. Perfiles y Permisos Disponibles

| Rol | Módulos Habilitados en Navegación | Capacidades Principales |
| :--- | :--- | :--- |
| **ADMIN** | `Dashboard`, `Control de Asistencias`, `Reportes y Estadísticas`, `Registros y Sanciones`, `Consulta de Personas`, `ABM Alumno`, `ABM Docente`, `ABM No Docente`, `Mis Inasistencias / Actas`, `Cronograma & Calendario`, `Usuarios`, `Cursos`, `Secciones`, `Materias`, `Parentescos` | Control total del sistema, gestión de usuarios y blanqueo de claves, configuración académica estructural, vinculación de parentescos, carga de asistencia general, alta de eventos en calendario y exportación de reportes en **PDF no editable**. |
| **DIRECTOR** | `Tablero Directivo`, `Control de Asistencias`, `Reportes y Estadísticas`, `Calificaciones y Sanciones`, `Legajos`, `ABM Docente`, `ABM No Docente`, `Cronograma & Calendario` | Supervisión ejecutiva, control de asistencia de alumnos (por curso/sección/fecha) y personal (por usuario), emisión de reportes institucionales en **PDF no editable**, gestión de personal y publicación de eventos en el calendario. |
| **DOCENTE** | `Panel Docente`, `Registros y Sanciones`, `Mis Inasistencias / Actas`, `Cronograma & Calendario` | Carga de calificaciones, registro de asistencias por materia y carga de observaciones/sanciones en sus cursos asignados; consulta de justificaciones y actas propias y agenda escolar. |
| **NO DOCENTE** | `Mis Inasistencias / Actas`, `Cronograma & Calendario` | Consulta de historial personal de inasistencias, estado de justificaciones, actas administrativas y calendario institucional. |
| **ALUMNO** | `Mi Boletín`, `Cronograma & Calendario` | Visualización de promedio general, porcentaje de asistencia, calificaciones detalladas por asignatura, descarga de boletín oficial en **PDF no editable** y consulta de fechas escolares. |
| **PADRE / TUTOR** | `Registros y Sanciones`, `Cronograma & Calendario` | Seguimiento en tiempo real de calificaciones, asistencias y sanciones de los hijos vinculados mediante el módulo de Parentescos, descarga permanente de reportes oficiales en **PDF no editable** y consulta de calendario. |

---

## 4. Criterios Clave de Integridad y Seguridad

* **Inalterabilidad de Informes:** Todos los boletines y reportes estadísticos se exportan exclusivamente en formato **PDF no editable**, evitando alteraciones accidentales o confusiones en comunicaciones entre docentes, directivos y familias.
* **Trazabilidad en Tiempo Real:** Cada alta, calificación, asistencia o evento registrado desde la interfaz web se persiste de forma inmediata en MongoDB Atlas con marcas temporales (`createdAt`, `updatedAt`).