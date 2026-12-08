import React, { useCallback, useEffect, useRef, useState } from 'react';

export type ToastVariant = 'info' | 'success' | 'warning' | 'error';

export interface Toast {
  id: string;
  message: string;
  variant: ToastVariant;
}

const VARIANT_STYLES: Record<ToastVariant, string> = {
  info: 'border-[#5B759B] text-[#93B4D4] bg-[#5B759B]/10',
  success: 'border-emerald-500/40 text-emerald-300 bg-emerald-500/10',
  warning: 'border-amber-400/40 text-amber-300 bg-amber-400/10',
  error: 'border-red-500/40 text-red-400 bg-red-500/10',
};

const VARIANT_ICONS: Record<ToastVariant, string> = {
  info: 'ℹ',
  success: '✓',
  warning: '⚠',
  error: '✕',
};

let _addToast: ((msg: string, variant?: ToastVariant) => void) | null = null;

/**
 * Imperative toast API — call from anywhere without prop-drilling.
 * @example toast('Filtro aplicado', 'success');
 */
export function toast(message: string, variant: ToastVariant = 'info') {
  _addToast?.(message, variant);
}

/**
 * Mount this once at the app root; it renders the toast stack and
 * registers the imperative `toast()` function above.
 */
export function ToastProvider() {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const timers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const remove = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
    const t = timers.current.get(id);
    if (t) {
      clearTimeout(t);
      timers.current.delete(id);
    }
  }, []);

  const add = useCallback(
    (message: string, variant: ToastVariant = 'info') => {
      const id = `${Date.now()}-${Math.random()}`;
      setToasts((prev) => [...prev.slice(-4), { id, message, variant }]);
      const t = setTimeout(() => remove(id), 3500);
      timers.current.set(id, t);
    },
    [remove]
  );

  useEffect(() => {
    _addToast = add;
    return () => {
      _addToast = null;
    };
  }, [add]);

  if (!toasts.length) return null;

  return (
    <div
      aria-live="polite"
      aria-atomic="false"
      className="fixed bottom-5 right-5 z-[9999] flex flex-col gap-2 pointer-events-none"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          role="status"
          className={`flex items-center gap-2 px-4 py-2.5 rounded-[8px] border text-xs font-mono shadow-lg pointer-events-auto backdrop-blur-sm ${VARIANT_STYLES[t.variant]}`}
          style={{ animation: 'subtleFadeSlide 0.25s cubic-bezier(0.16,1,0.3,1) forwards' }}
        >
          <span aria-hidden="true" className="font-bold">
            {VARIANT_ICONS[t.variant]}
          </span>
          <span>{t.message}</span>
          <button
            type="button"
            aria-label="Fechar notificação"
            onClick={() => remove(t.id)}
            className="ml-2 opacity-60 hover:opacity-100 cursor-pointer"
          >
            ✕
          </button>
        </div>
      ))}
    </div>
  );
}
