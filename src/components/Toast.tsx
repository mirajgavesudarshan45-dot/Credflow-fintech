import { CheckCircle2, Info, X } from 'lucide-react';

export interface ToastMessage {
  id: number;
  text: string;
  tone?: 'success' | 'info';
}

interface ToastProps {
  toast: ToastMessage | null;
  onDismiss: () => void;
}

export function Toast({ toast, onDismiss }: ToastProps) {
  if (!toast) return null;

  const isSuccess = toast.tone !== 'info';

  return (
    <div
      role="status"
      aria-live="polite"
      className="no-print fixed bottom-20 md:bottom-6 right-4 left-4 sm:left-auto z-50 flex items-center justify-between gap-3 bg-[#142B52] text-white px-4 py-3 rounded-lg border border-[#1C3A6D] shadow-md max-w-md sm:min-w-[300px] transition-opacity duration-150"
    >
      <div className="flex items-center gap-2.5 text-sm leading-snug">
        {isSuccess ? (
          <CheckCircle2 className="w-4 h-4 text-[#4ADE80] shrink-0" aria-hidden="true" />
        ) : (
          <Info className="w-4 h-4 text-[#93C5FD] shrink-0" aria-hidden="true" />
        )}
        <span>{toast.text}</span>
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss notification"
        className="min-h-[32px] min-w-[32px] flex items-center justify-center text-white/75 hover:text-white rounded cursor-pointer shrink-0"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}
