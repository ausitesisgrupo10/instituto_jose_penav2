/**
 * @archivo src/App.tsx
 * @descripción Componente Principal de la Aplicación del Instituto José Peña.
 * @funcionalidad Maneja el estado de autenticación JWT, la sesión del usuario y la navegación entre vistas.
 */

import React, { useEffect, useState } from 'react';
import { TabType, Sidebar } from './components/Sidebar.js';
import { Header } from './components/Header.js';
import { LoginView } from './components/views/LoginView.js';
import { InicioView } from './components/views/InicioView.js';
import { UsuariosView } from './components/views/UsuariosView.js';
import { CursosView } from './components/views/CursosView.js';
import { SeccionesView } from './components/views/SeccionesView.js';
import { MateriasView } from './components/views/MateriasView.js';
import { ParentescosView } from './components/views/ParentescosView.js';
import { RegistrosView } from './components/views/RegistrosView.js';
import { CalificacionesSancionesView } from './components/views/CalificacionesSancionesView.js';
import { ReportesView } from './components/views/ReportesView.js';
import { DirectorReportesView } from './components/views/DirectorReportesView.js';
import { NoDocenteReportesView } from './components/views/NoDocenteReportesView.js';
import { DocenteDashboardView } from './components/views/DocenteDashboardView.js';
import { AsistenciasView } from './components/views/AsistenciasView.js';
import { ConsultaPersonasView } from './components/views/ConsultaPersonasView.js';
import { AbmAlumnosView } from './components/views/AbmAlumnosView.js';
import { AbmDocentesView } from './components/views/AbmDocentesView.js';
import { AbmNoDocentesView } from './components/views/AbmNoDocentesView.js';
import { AbmPadresView } from './components/views/AbmPadresView.js';
import { TutorBoletinView } from './components/views/TutorBoletinView.js';
import { AuditarView } from './components/views/AuditarView.js';
import { CalendarioAcademico } from './components/CalendarioAcademico.js';
import { IUser } from './types.js';

export default function App() {
  const [usuario, setUsuario] = useState<IUser | null>(null);
  const [token, setToken] = useState<string | null>(localStorage.getItem('token'));
  const [currentTab, setCurrentTab] = useState<TabType>('inicio');
  const [cargandoSesion, setCargandoSesion] = useState(true);
  const [loginError, setLoginError] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Verificar la validez del token guardado al iniciar
  useEffect(() => {
    const verificarSesion = async () => {
      const storedToken = localStorage.getItem('token');
      if (!storedToken) {
        setCargandoSesion(false);
        return;
      }

      try {
        const res = await fetch('/api/auth/me', {
          headers: { Authorization: `Bearer ${storedToken}` },
        });

        if (res.ok) {
          const userObj = await res.json();
          setUsuario(userObj);
          setToken(storedToken);
          if (userObj.rol === 'Padre') {
            setCurrentTab('registros');
          }
        } else {
          localStorage.removeItem('token');
          setToken(null);
          setUsuario(null);
        }
      } catch (err) {
        console.error('Error al verificar sesión:', err);
        localStorage.removeItem('token');
        setToken(null);
      } finally {
        setCargandoSesion(false);
      }
    };

    verificarSesion();
  }, []);

  // Función de Login
  const handleLogin = async (dni: string, password: string) => {
    setLoginError('');
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dni, password }),
      });

      const data = await res.json();

      if (res.ok && data.token) {
        localStorage.setItem('token', data.token);
        setToken(data.token);
        setUsuario(data.usuario);
        if (data.usuario?.rol === 'Padre') {
          setCurrentTab('registros');
        } else {
          setCurrentTab('inicio');
        }
      } else {
        setLoginError(data.error || 'Error de credenciales.');
      }
    } catch (err) {
      setLoginError('No se pudo conectar con el servidor.');
    }
  };

  // Función de Logout
  const handleLogout = () => {
    localStorage.removeItem('token');
    setToken(null);
    setUsuario(null);
    setCurrentTab('inicio');
    setMobileMenuOpen(false);
  };

  // Mapeo de títulos de encabezado según pestaña seleccionada
  const getTabTitle = (tab: TabType): string => {
    if (tab === 'calendario') {
      return 'Cronograma & Calendario Académico';
    }
    if (usuario?.rol === 'Padre') {
      return 'Expediente del Estudiante (Boletín del Tutor)';
    }
    if (usuario?.rol === 'Alumno') {
      return 'Mi Boletín Académico';
    }
    if (usuario?.rol === 'Docente') {
      if (tab === 'inicio') return 'Panel Docente';
      if (tab === 'inasistencias_docente') return 'Mis Inasistencias y Actas';
    }
    if (usuario?.rol === 'Director') {
      if (tab === 'inicio') return 'Inicio';
      if (tab === 'reportes') return 'Reportes y Estadísticas';
      if (tab === 'registros') return 'Calificaciones y Sanciones';
      if (tab === 'consulta_personas') return 'Legajos';
      if (tab === 'asistencias') return 'Control de Asistencias';
      if (tab === 'abm_alumnos') return 'ABM Alumno';
      if (tab === 'abm_docentes') return 'ABM Docente';
      if (tab === 'abm_no_docentes') return 'ABM No Docente';
      if (tab === 'abm_padres') return 'ABM Padre / Tutor';
    }
    switch (tab) {
      case 'inicio':
        return 'Inicio';
      case 'asistencias':
        return 'Control de Asistencias (Alumnos y Docentes)';
      case 'consulta_personas':
        return 'Registro Unificado / Consulta de Personas';
      case 'usuarios':
        return 'Gestión de Usuarios';
      case 'cursos':
        return 'Cursos';
      case 'secciones':
        return 'Secciones y Divisiones';
      case 'materias':
        return 'Materias Curriculares';
      case 'parentescos':
        return 'Parentescos';
      case 'registros':
        return usuario?.rol === 'Admin' ? 'Calificaciones y Sanciones' : 'Registros y Sanciones Académicas';
      case 'reportes':
        return 'Reportes y Estadísticas';
      case 'inasistencias_docente':
        return 'Mis Inasistencias y Actas';
      case 'abm_alumnos':
        return 'ABM de Alumnos';
      case 'abm_docentes':
        return 'ABM Docente';
      case 'abm_no_docentes':
        return 'ABM No Docente';
      case 'abm_padres':
        return 'ABM Padre / Tutor';
      case 'auditar':
        return 'Auditar — Trazabilidad del Sistema';
      default:
        return 'Inicio';
    }
  };

  // Renderizar la vista correspondiente a la pestaña activa
  const renderCurrentView = () => {
    if (currentTab === 'calendario') {
      return (
        <div className="p-4 md:p-6 max-w-2xl mx-auto w-full">
          <CalendarioAcademico usuario={usuario} onNavigateToSection={setCurrentTab} />
        </div>
      );
    }
    if (usuario?.rol === 'Padre') {
      return <TutorBoletinView usuario={usuario} />;
    }
    if (usuario?.rol === 'Alumno') {
      return <InicioView usuario={usuario} onNavigate={setCurrentTab} />;
    }
    switch (currentTab) {
      case 'inicio':
        return <InicioView usuario={usuario} onNavigate={setCurrentTab} />;
      case 'asistencias':
        return <AsistenciasView usuario={usuario} />;
      case 'consulta_personas':
        return <ConsultaPersonasView />;
      case 'inasistencias_docente':
        return <DocenteDashboardView usuario={usuario} tabInicial="inasistencias" />;
      case 'abm_alumnos':
        return <AbmAlumnosView usuario={usuario} />;
      case 'abm_docentes':
        return <AbmDocentesView usuario={usuario} />;
      case 'abm_no_docentes':
        return <AbmNoDocentesView usuario={usuario} />;
      case 'abm_padres':
        return <AbmPadresView usuario={usuario} />;
      case 'auditar':
        return <AuditarView />;
      case 'usuarios':
        return <UsuariosView usuario={usuario} />;
      case 'cursos':
        return <CursosView />;
      case 'secciones':
        return <SeccionesView />;
      case 'materias':
        return <MateriasView />;
      case 'parentescos':
        return <ParentescosView />;
      case 'registros':
        if (usuario?.rol === 'Director' || usuario?.rol === 'Admin') {
          return <CalificacionesSancionesView usuario={usuario} />;
        }
        return <RegistrosView usuario={usuario} />;
      case 'reportes':
        if (usuario?.rol === 'Director') {
          return <DirectorReportesView usuario={usuario} />;
        }
        if (usuario?.rol === 'No Docente') {
          return <NoDocenteReportesView />;
        }
        return <ReportesView usuario={usuario} />;
      default:
        return <InicioView usuario={usuario} onNavigate={setCurrentTab} />;
    }
  };

  if (cargandoSesion) {
    return (
      <div className="min-h-screen bg-[#18243b] flex items-center justify-center text-white text-sm font-sans">
        Cargando Sistema del Instituto José Peña...
      </div>
    );
  }

  // Pantalla de Login si no hay usuario autenticado
  if (!token || !usuario) {
    return <LoginView onLogin={handleLogin} errorMsg={loginError} />;
  }

  // Interfaz Principal Dashboard
  return (
    <div className="flex min-h-screen bg-[#f4f6f9] font-sans antialiased text-slate-800 overflow-x-hidden">
      <Sidebar
        currentTab={currentTab}
        onSelectTab={(tab) => {
          setCurrentTab(tab);
          setMobileMenuOpen(false);
        }}
        usuario={usuario}
        onLogout={handleLogout}
        isOpen={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0 min-h-screen overflow-y-auto">
        <Header
          title={getTabTitle(currentTab)}
          usuario={usuario}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onNavigate={setCurrentTab}
        />
        <main className="flex-1 pb-12">{renderCurrentView()}</main>
      </div>
    </div>
  );
}
