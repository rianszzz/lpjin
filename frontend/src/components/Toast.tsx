import React, { createContext, useCallback, useContext, useState } from 'react';
import { IconAlert, IconCheck, IconClose } from './Icons';

export type ToastKind = 'success' | 'error' | 'info';

interface ToastItem {
  id: string;
  kind: ToastKind;
  message: string;
}

interface ToastContextValue {
  showToast: (message: string, kind?: ToastKind) => void;
  success: (message: string) => void;
  error: (message: string) => void;
  info: (message: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [items, setItems] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const showToast = useCallback((message: string, kind: ToastKind = 'info') => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setItems((prev) => [...prev.slice(-2), { id, kind, message }]);
    window.setTimeout(() => {
      setItems((prev) => prev.filter((item) => item.id !== id));
    }, 4500);
  }, []);

  const success = useCallback((message: string) => showToast(message, 'success'), [showToast]);
  const error = useCallback((message: string) => showToast(message, 'error'), [showToast]);
  const info = useCallback((message: string) => showToast(message, 'info'), [showToast]);

  return (
    <ToastContext.Provider value={{ showToast, success, error, info }}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-4 top-[calc(env(safe-area-inset-top)+0.75rem)] z-[60] flex flex-col items-center gap-2 sm:inset-x-auto sm:top-4 sm:right-6 sm:items-end sm:max-w-md"
      >
        {items.map((item) => {
          const styleMap: Record<ToastKind, string> = {
            success: 'border-ok-text/20 bg-ok-bg text-ok-text',
            error: 'border-danger/25 bg-danger-bg text-danger-text',
            info: 'border-teal/20 bg-surface text-ink',
          };
          return (
            <div
              key={item.id}
              role={item.kind === 'error' ? 'alert' : 'status'}
              className={`pointer-events-auto flex w-full items-center justify-between gap-3 rounded-[8px] border px-3.5 py-2.5 text-sm font-medium shadow-lg ${styleMap[item.kind]}`} /* taste-skill-ignore */
            >
              <span className="flex items-center gap-2.5">
                {item.kind === 'success' && <IconCheck className="h-4 w-4 shrink-0" />}
                {item.kind === 'error' && <IconAlert className="h-4 w-4 shrink-0" />}
                <span>{item.message}</span>
              </span>
              <button
                type="button"
                onClick={() => dismiss(item.id)}
                aria-label="Tutup notifikasi"
                className="inline-flex min-h-[36px] min-w-[36px] shrink-0 items-center justify-center rounded-[6px] opacity-80 hover:opacity-100"
              >
                <IconClose className="h-4 w-4" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
};

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    return {
      showToast: () => {},
      success: () => {},
      error: () => {},
      info: () => {},
    };
  }
  return ctx;
}
