import { useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, Loader2, X } from 'lucide-react';
import { EASE_EXACT } from './MotionPrimitives';

interface ConfirmModalProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  loading?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}

export function ConfirmModal({
  open,
  title,
  description,
  confirmLabel = 'Eliminar',
  cancelLabel = 'Cancelar',
  loading = false,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !loading) {
        onCancel();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, loading, onCancel]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16, ease: EASE_EXACT }}
          onClick={() => {
            if (!loading) onCancel();
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="confirm-modal-title"
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.2, ease: EASE_EXACT }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border hairline bg-[#17181B] p-6 shadow-2xl space-y-5"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="h-9 w-9 shrink-0 rounded-xl border border-rose-500/25 bg-rose-500/10 flex items-center justify-center text-rose-400">
                  <AlertTriangle className="h-4 w-4" strokeWidth={1.5} />
                </div>
                <div className="space-y-1">
                  <h3
                    id="confirm-modal-title"
                    className="text-sm font-semibold text-[#F4F4F5] leading-snug"
                  >
                    {title}
                  </h3>
                  <p className="text-xs text-[#A1A6B0] leading-relaxed">{description}</p>
                </div>
              </div>
              <button
                type="button"
                disabled={loading}
                onClick={onCancel}
                aria-label="Cerrar"
                className="rounded-lg p-1 text-[#6C717C] hover:text-[#F4F4F5] hover:bg-[#24262B] transition-colors disabled:opacity-50"
              >
                <X className="h-4 w-4" strokeWidth={1.5} />
              </button>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                disabled={loading}
                onClick={onCancel}
                className="rounded-[10px] border hairline bg-[#1E2024] hover:bg-[#26282E] px-4 py-2 text-xs font-medium text-[#A1A6B0] hover:text-[#F4F4F5] transition-colors disabled:opacity-50"
              >
                {cancelLabel}
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={onConfirm}
                className="inline-flex items-center justify-center gap-1.5 rounded-[10px] bg-rose-500 hover:bg-rose-400 px-4 py-2 text-xs font-medium text-white transition-colors disabled:opacity-60"
              >
                {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.75} />}
                {confirmLabel}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
