/**
 * @archivo src/components/SolicitarBajaModal.tsx
 * @descripción Modal reutilizable para que el rol No Docente genere una solicitud de baja lógica,
 * enviándola como notificación al Director para su confirmación o rechazo.
 */

import React, { useEffect, useState } from 'react';
import { AlertCircle, Send, UserX, X } from 'lucide-react';
import { TipoObjetivoBaja } from '../types.js';
import { SOLICITUD_BAJA_EVENT } from './DirectorNotificacionesBell.js';

interface SolicitarBajaModalProps {
  abierto: boolean;
  objetivoTipo: TipoObjetivoBaja;
  objetivoId: string;
  objetivoTitulo: string;
  objetivoDetalle?: string;
  onClose: () => void;
  onSuccess: (mensajeConfirmacion: string) => void;
}

export const SolicitarBajaModal: React.FC<SolicitarBajaModalProps> = ({
  abierto,
  objetivoTipo,
  objetivoId,
  objetivoTitulo,
  objetivoDetalle,
  onClose,
  onSuccess,
}) => {
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    if (abierto) {
      setMotivo('');
      setError('');
      setEnviando(false);
    }
  }, [abierto, objetivoId]);

  if (!abierto) return null;

  const handleEnviar = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const motivoLimpio = motivo.trim();
    if (motivoLimpio.length < 3) {
      setError('Debe indicar el motivo de la solicitud de baja (mínimo 3 caracteres).');
      return;
    }

    setEnviando(true);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch('/api/solicitudes-baja', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          objetivo_tipo: objetivoTipo,
          objetivo_id: objetivoId,
          motivo: motivoLimpio,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'No se pudo generar la solicitud de baja lógica.');
        return;
      }

      window.dispatchEvent(new Event(SOLICITUD_BAJA_EVENT));
      const ticketTxt = data?.solicitud?.ticket_solicitud
        ? ` (Ticket ${data.solicitud.ticket_solicitud})`
        : '';
      onSuccess(
        `Solicitud de baja lógica enviada al Director para confirmar la inactivación de ${objetivoTitulo}${ticketTxt}.`
      );
      onClose();
    } catch {
      setError('Error de conexión con el servidor al enviar la solicitud.');
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
      onClick={() => {
        if (!enviando) onClose();
      }}
    >
      <div
        className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 bg-[#1b2a4a] text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <UserX className="w-4 h-4 text-amber-300 shrink-0" />
            <div>
              <h4 className="text-sm font-bold">Solicitar Baja Lógica al Director</h4>
              <p className="text-[11px] text-blue-100 mt-0.5">
                El Director recibirá la notificación para confirmar la baja.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={enviando}
            onClick={onClose}
            className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/10 cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleEnviar} className="p-5 space-y-4">
          <div className="p-3 rounded-xl bg-amber-50/80 border border-amber-200 space-y-1">
            <span className="inline-block px-2 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-bold uppercase tracking-wider">
              {objetivoTipo === 'RegistroAcademico' ? 'Registro Académico' : objetivoTipo}
            </span>
            <p className="text-xs font-bold text-slate-900">{objetivoTitulo}</p>
            {objetivoDetalle && (
              <p className="text-[11px] text-slate-600">{objetivoDetalle}</p>
            )}
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
              Motivo de la solicitud de baja <span className="text-rose-600">*</span>
            </label>
            <textarea
              rows={3}
              required
              maxLength={400}
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              placeholder="Ej: Pase a otra institución, cambio de turno, duplicado o egreso..."
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#1b2a4a]/20"
            />
            <div className="flex items-center justify-between mt-1 text-[10px] text-slate-400">
              <span>El registro permanecerá Activo hasta que el Director confirme.</span>
              <span>{motivo.length}/400</span>
            </div>
          </div>

          <div className="pt-2 border-t border-slate-100 flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={enviando}
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={enviando}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shadow-xs cursor-pointer disabled:opacity-60"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{enviando ? 'Enviando...' : 'Enviar Solicitud al Director'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
