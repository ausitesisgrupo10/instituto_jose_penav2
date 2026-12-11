/**
 * @archivo src/components/Sidebar.tsx
 * @descripción Barra de navegación lateral con el tema "Clean Minimalism" para el Instituto José Peña.
 */

import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { ShieldLogo } from './ShieldLogo.js';
import { IUser } from '../types.js';

export type TabType =
  | 'inicio'
  | 'asistencias'
  | 'consulta_personas'
  | 'usuarios'
  | 'cursos'
  | 'secciones'
  | 'materias'
  | 'parentescos'
  | 'registros'
  | 'reportes'
  | 'inasistencias_docente'
  | 'abm_alumnos'
  | 'abm_docentes'
  | 'abm_no_docentes'
  | 'abm_padres'
  | 'calendario'
  | 'auditar';

interface SidebarProps {
  currentTab: TabType;
  onSelectTab: (tab: TabType) => void;
  usuario: IUser | null;
  onLogout: () => void;
  isOpen?: boolean;
  onClose?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentTab,
  onSelectTab,
  usuario,
  onLogout,
  isOpen = false,
  onClose,
}) => {
  const esDirector = usuario?.rol === 'Director';

  useEffect(() => {
    if (!isOpen || !onClose) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  const menuItems: { id: TabType; label: string; rolesAllowed?: string[]; icon: React.ReactNode }[] = [
    {
      id: 'inicio',
      label:
        usuario?.rol === 'Alumno'
          ? 'Mi Boletín'
          : usuario?.rol === 'Docente'
          ? 'Panel Docente'
          : esDirector
          ? 'Tablero Directivo'
          : 'Dashboard',
      rolesAllowed: ['Admin', 'Director', 'Docente', 'No Docente', 'Alumno'],
      icon: (
        <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
        </svg>
      ),
    },
    {
      id: 'asistencias',
      label: 'Control de Asistencias',
      rolesAllowed: ['Admin', 'Director', 'No Docente'],
      icon: (
        <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
        </svg>
      ),
    },
    {
      id: 'reportes',
      label: 'Reportes y Estadísticas',
      rolesAllowed: ['Admin', 'Director', 'No Docente'],
      icon: (
        <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
        </svg>
      ),
    },
    {
      id: 'registros',
      label:
        usuario?.rol === 'Padre'
          ? 'Expediente del Estudiante'
          : esDirector
          ? 'Calificaciones y Sanciones'
          : 'Registros y Sanciones',
      rolesAllowed: ['Admin', 'Director', 'Docente', 'No Docente', 'Padre'],
      icon: (
        <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01" />
        </svg>
      ),
    },
    {
      id: 'consulta_personas',
      label: esDirector ? 'Legajos' : 'Consulta de Personas',
      rolesAllowed: ['Admin', 'Director', 'No Docente'],
      icon: (
        <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
        </svg>
      ),
    },
    {
      id: 'abm_alumnos',
      label: 'ABM Alumno',
      rolesAllowed: ['Director', 'No Docente', 'Admin'],
      icon: (
        <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" />
        </svg>
      ),
    },
    {
      id: 'abm_docentes',
      label: 'ABM Docente',
      rolesAllowed: ['Director', 'No Docente', 'Admin'],
      icon: (
        <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
        </svg>
      ),
    },
    {
      id: 'abm_no_docentes',
      label: 'ABM No Docente',
      rolesAllowed: ['Director', 'No Docente', 'Admin'],
      icon: (
        <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
        </svg>
      ),
    },
    {
      id: 'abm_padres',
      label: 'ABM Padre/Tutor',
      rolesAllowed: ['Director', 'No Docente', 'Admin'],
      icon: (
        <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
        </svg>
      ),
    },
    {
      id: 'inasistencias_docente',
      label: 'Mis Inasistencias / Actas',
      rolesAllowed: ['Docente', 'No Docente'],
      icon: (
        <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
        </svg>
      ),
    },
    {
      id: 'calendario',
      label: 'Cronograma & Calendario Académico',
      rolesAllowed: ['Admin', 'Director', 'Docente', 'No Docente', 'Alumno', 'Padre'],
      icon: (
        <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
        </svg>
      ),
    },
    {
      id: 'auditar',
      label: 'Auditar',
      rolesAllowed: ['Director', 'No Docente'],
      icon: (
        <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
        </svg>
      ),
    },
    {
      id: 'usuarios',
      label: 'Usuarios',
      rolesAllowed: ['Admin'],
      icon: (
        <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
        </svg>
      ),
    },
    {
      id: 'cursos',
      label: 'Cursos',
      rolesAllowed: ['Admin'],
      icon: (
        <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 14v3m4-3v3m4-3v3M3 21h18M3 10h18M3 7l9-4 9 4M4 10h16v11H4V10z" />
        </svg>
      ),
    },
    {
      id: 'secciones',
      label: 'Secciones',
      rolesAllowed: ['Admin'],
      icon: (
        <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 6h16M4 10h16M4 14h16M4 18h16" />
        </svg>
      ),
    },
    {
      id: 'materias',
      label: 'Materias',
      rolesAllowed: ['Admin'],
      icon: (
        <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
        </svg>
      ),
    },
    {
      id: 'parentescos',
      label: 'Parentescos',
      rolesAllowed: ['Admin'],
      icon: (
        <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
        </svg>
      ),
    },
  ];

  const userRole = usuario?.rol || 'Alumno';
  const menuFiltrado = menuItems.filter((item) => {
    if (!item.rolesAllowed) return true;
    if (item.id === 'auditar') return item.rolesAllowed.includes(userRole);
    if (userRole === 'Admin') return true;
    return item.rolesAllowed.includes(userRole);
  });

  const getInitials = () => {
    if (!usuario) return 'JP';
    const n = usuario.nombre?.[0] || '';
    const a = usuario.apellido?.[0] || '';
    return `${n}${a}`.toUpperCase() || 'JP';
  };

  return (
    <>
      {isOpen && (
        <div
          onClick={onClose}
          aria-hidden="true"
          className="fixed inset-0 z-40 bg-slate-900/60 backdrop-blur-2xs lg:hidden"
        />
      )}

      <aside
        aria-label="Menú lateral principal"
        className={`fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw] flex flex-col text-white shadow-xl shrink-0 min-h-screen select-none font-sans transform transition-transform duration-200 ease-out lg:static lg:translate-x-0 lg:w-64 ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
        style={{ backgroundColor: '#1b2a4a' }}
      >
        {/* Cabecera Sidebar */}
        <div className="p-5 sm:p-6 flex items-center justify-between gap-2 border-b border-blue-900/50">
          <div className="flex items-center space-x-3 min-w-0">
            <div className="w-10 h-10 bg-white rounded-lg flex items-center justify-center p-1 shadow-xs shrink-0">
              <ShieldLogo size={32} />
            </div>
            <div className="flex flex-col min-w-0">
              <span className="font-bold text-sm tracking-tight text-white">INSTITUTO</span>
              <span className="text-xs opacity-70 text-white font-medium">JOSÉ PEÑA</span>
            </div>
          </div>

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar menú de navegación"
              className="lg:hidden inline-flex items-center justify-center w-10 h-10 rounded-lg text-white/80 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Menú de Navegación */}
        <nav className="flex-1 py-4 px-2 space-y-1 overflow-y-auto">
          <div className="px-4 py-2 text-[10px] uppercase tracking-wider opacity-40 font-bold text-white">
            Navegación Principal
          </div>
          {menuFiltrado.map((item) => {
            const isActive = currentTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onSelectTab(item.id)}
                className={`w-full flex items-center space-x-3 px-4 py-2.5 min-h-[44px] rounded-lg text-sm transition-all cursor-pointer ${
                  isActive
                    ? 'bg-blue-800/40 text-white font-bold border-l-4 border-white shadow-xs'
                    : 'text-white/80 hover:bg-blue-800/20 hover:text-white'
                }`}
              >
                {item.icon}
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Tarjeta Inferior de Usuario */}
        {usuario && (
          <div className="p-4">
            <div className="bg-blue-900/40 rounded-xl p-4 border border-blue-700/50">
              <div className="flex items-center space-x-3 mb-3">
                <div className={`w-8 h-8 rounded-full ${usuario.rol === 'Alumno' ? 'bg-[#582EEF]' : 'bg-blue-500'} flex items-center justify-center text-[10px] font-bold text-white shrink-0`}>
                  {getInitials()}
                </div>
                <div className="flex flex-col min-w-0">
                  <span className="text-xs font-bold truncate text-white">
                    {usuario.nombre} {usuario.apellido}
                  </span>
                  <span className="text-[9px] opacity-60 uppercase text-white tracking-wider">
                    {usuario.rol}
                  </span>
                </div>
              </div>
              <button
                onClick={onLogout}
                className="w-full py-2 bg-white/10 hover:bg-white/20 rounded text-[10px] font-bold text-white transition-colors cursor-pointer"
              >
                Cerrar sesión
              </button>
            </div>
          </div>
        )}
      </aside>
    </>
  );
};

