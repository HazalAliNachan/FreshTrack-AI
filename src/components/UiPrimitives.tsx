import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, CheckCircle2, X } from 'lucide-react';

export interface ToastMessage {
  id: number;
  type: 'success' | 'error' | 'info';
  text: string;
}

export const ToastStack: React.FC<{
  toasts: ToastMessage[];
  onDismiss: (id: number) => void;
}> = ({ toasts, onDismiss }) => {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed bottom-5 right-5 z-[110] flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`ft-toast pointer-events-auto rounded-xl border px-4 py-3 shadow-lg flex items-start gap-2.5 text-xs font-medium ${
            t.type === 'error'
              ? 'border-[#991B1B]/30 bg-[#FEE2E2] text-[#991B1B]'
              : 'border-[#92DE64] bg-white text-[#111815]'
          }`}
        >
          {t.type === 'error' ? (
            <AlertTriangle className="h-4 w-4 text-[#991B1B] shrink-0 mt-0.5" />
          ) : (
            <CheckCircle2 className="h-4 w-4 text-[#183B37] shrink-0 mt-0.5" />
          )}
          <span className="flex-1 leading-relaxed">{t.text}</span>
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => onDismiss(t.id)}
            className="text-[#6B7270] hover:text-[#111815] cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
};

export const ConfirmModal: React.FC<{
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}> = ({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  danger = true,
  onConfirm,
  onCancel,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onCancel]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
      className="ft-backdrop fixed inset-0 z-[100] flex items-center justify-center bg-[#183B37]/40 backdrop-blur-[2px] p-4"
      onClick={onCancel}
    >
      <div
        className="ft-modal-panel w-full max-w-md rounded-2xl bg-white border border-[#E4E8E5] shadow-xl p-6 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <h3 id="confirm-modal-title" className="text-base font-bold text-[#111815]">
            {title}
          </h3>
          <button
            type="button"
            aria-label="Close dialog"
            onClick={onCancel}
            className="rounded-lg p-1 text-[#6B7270] hover:bg-[#ECEFED] hover:text-[#111815] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <p className="text-xs text-[#6B7270] leading-relaxed">{description}</p>
        <div className="flex items-center justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={onCancel}
            className="ft-btn rounded-lg border border-[#DDE3DF] bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#111815] hover:bg-[#ECEFED] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`ft-btn rounded-lg px-4 py-2 text-xs font-semibold text-white cursor-pointer ${
              danger
                ? 'bg-[#991B1B] hover:bg-[#7F1D1D]'
                : 'bg-[#183B37] hover:bg-[#122E2A]'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
