/**
 * @archivo src/components/Header.tsx
 * @descripción Encabezado superior de contenido principal con botón de menú móvil tipo hamburguesa, título de sección e información del sistema.
 */

import React from 'react';
import { Menu } from 'lucide-react';
import { IUser } from '../types.js';
import { DirectorNotificacionesBell } from './DirectorNotificacionesBell.js';
import { AcademicoNotificacionesBell } from './AcademicoNotificacionesBell.js';
import { PreceptoriaNotificacionesBell } from './PreceptoriaNotificacionesBell.js';

import { TabType } from './Sidebar.js';

interface HeaderProps {
  title: string;
  usuario?: IUser | null;
  onOpenMobileMenu?: () => void;
  onNavigate?: (tab: TabType) => void;
}

export const Header: React.FC<HeaderProps> = ({
  title,
  usuario,
  onOpenMobileMenu,
  onNavigate,
}) => {
  return (
    <header className="h-16 bg-white border-b border-slate-200 px-3 sm:px-6 lg:px-8 flex items-center justify-between gap-3 shadow-2xs shrink-0 select-none">
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        {onOpenMobileMenu && (
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Abrir menú de navegación"
            className="lg:hidden inline-flex items-center justify-center w-11 h-11 rounded-lg text-slate-700 hover:bg-slate-100 active:bg-slate-200 transition-colors cursor-pointer shrink-0"
          >
            <Menu className="w-5 h-5" />
          </button>
        )}

        <div className="flex flex-col min-w-0">
          <span className="text-[10px] text-slate-400 uppercase tracking-widest font-bold truncate">
            Sistema de Gestión Académica
          </span>
          <h1 className="text-base sm:text-lg font-bold text-slate-800 tracking-tight capitalize leading-tight truncate">
            {title}
          </h1>
        </div>
      </div>

      <div className="flex items-center space-x-3 shrink-0">
        {usuario?.rol === 'Director' && <DirectorNotificacionesBell onNavigate={onNavigate} />}
        {usuario?.rol === 'No Docente' && <PreceptoriaNotificacionesBell onNavigate={onNavigate} />}
        {(usuario?.rol === 'Alumno' || usuario?.rol === 'Padre') && (
          <AcademicoNotificacionesBell />
        )}

        <div className="hidden sm:flex items-center px-3 py-1 bg-slate-100 rounded-full border border-slate-200 text-xs text-slate-600 font-medium">
          <span className="w-2 h-2 rounded-full bg-emerald-500 mr-2 animate-pulse"></span>
          Ciclo Lectivo 2026
        </div>
      </div>
    </header>
  );
};
