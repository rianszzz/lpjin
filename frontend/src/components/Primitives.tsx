import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { IconAlert, IconCheck, IconDocument, IconLock, IconSpinner } from './Icons';

export type BadgeTone = 'ok' | 'amber' | 'danger' | 'info' | 'neutral' | 'teal';

const toneClass: Record<BadgeTone, string> = {
  ok: 'bg-ok-bg text-ok-text border-ok-text/15',
  amber: 'bg-amber-tint text-amber-text border-amber/20',
  danger: 'bg-danger-bg text-danger-text border-danger/20',
  info: 'bg-info-bg text-info-text border-info-text/15',
  teal: 'bg-teal-tint text-teal-deep border-teal/20',
  neutral: 'bg-surface-subtle text-ink-secondary border-border-subtle',
};

export const StatusBadge: React.FC<{
  tone: BadgeTone;
  label: string;
  icon?: 'ok' | 'alert' | 'lock' | 'none';
}> = ({ tone, label, icon = 'none' }) => (
  <span className={`inline-flex items-center gap-1.5 rounded-[4px] border px-2 py-0.5 text-xs font-semibold ${toneClass[tone]}`}>
    {icon === 'ok' && <IconCheck className="h-3.5 w-3.5 shrink-0" />}
    {icon === 'alert' && <IconAlert className="h-3.5 w-3.5 shrink-0" />}
    {icon === 'lock' && <IconLock className="h-3.5 w-3.5 shrink-0" />}
    {label}
  </span>
);

export const Modal: React.FC<{
  open: boolean;
  title: string;
  onClose: () => void;
  hideCloseButton?: boolean;
  children: React.ReactNode;
}> = ({ open, title, onClose, hideCloseButton = false, children }) => {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const prevFocus = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      if (e.key === 'Tab' && dialogRef.current) {
        const focusable = dialogRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', onKey);
    const firstBtn = dialogRef.current?.querySelector<HTMLElement>('input, textarea, select, button');
    firstBtn?.focus();

    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
      prevFocus?.focus();
    };
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-[12px] border border-border-subtle bg-surface p-5 shadow-xl sm:p-6" /* taste-skill-ignore */
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between gap-4">
          <h2 id={titleId} className="text-lg font-bold text-ink">
            {title}
          </h2>
          {!hideCloseButton && (
            <button
              type="button"
              onClick={onClose}
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[6px] border border-border-subtle px-3 text-sm font-semibold text-ink-secondary hover:bg-surface-subtle"
              aria-label="Tutup dialog"
            >
              Tutup
            </button>
          )}
        </div>
        {children}
      </div>
    </div>
  );
};

export const HoldConfirmButton: React.FC<{
  label?: string;
  durationMs?: number;
  onConfirm: () => void;
  disabled?: boolean;
}> = ({ label = 'Ya', durationMs = 1500, onConfirm, disabled = false }) => {
  const [holding, setHolding] = useState(false);
  const [progress, setProgress] = useState(0);
  const [completed, setCompleted] = useState(false);

  const rafRef = useRef<number | null>(null);
  const startRef = useRef<number>(0);
  const confirmedRef = useRef(false);

  const stopHold = useCallback((reset: boolean) => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setHolding(false);
    if (reset && !confirmedRef.current) {
      setProgress(0);
    }
  }, []);

  const startHold = useCallback(() => {
    if (disabled || confirmedRef.current || holding) return;
    setHolding(true);
    startRef.current = performance.now();

    const tick = (now: number) => {
      const elapsed = now - startRef.current;
      const ratio = Math.min(1, elapsed / durationMs);
      setProgress(ratio);

      if (ratio >= 1) {
        confirmedRef.current = true;
        setCompleted(true);
        stopHold(false);
        window.setTimeout(() => {
          onConfirm();
        }, 120);
        return;
      }

      rafRef.current = window.requestAnimationFrame(tick);
    };

    rafRef.current = window.requestAnimationFrame(tick);
  }, [disabled, durationMs, holding, onConfirm, stopHold]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  return (
    <button
      type="button"
      disabled={disabled}
      onPointerDown={(e) => {
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        startHold();
      }}
      onPointerUp={() => stopHold(true)}
      onPointerLeave={() => stopHold(true)}
      onPointerCancel={() => stopHold(true)}
      onKeyDown={(e) => {
        if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
          e.preventDefault();
          startHold();
        }
      }}
      onKeyUp={(e) => {
        if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault();
          stopHold(true);
        }
      }}
      onBlur={() => stopHold(true)}
      aria-label={`Tahan tombol ${label} selama ${(durationMs / 1000).toFixed(1)} detik untuk mengonfirmasi`}
      className={`relative inline-flex min-h-[44px] min-w-[96px] select-none touch-none items-center justify-center overflow-hidden rounded-[6px] border border-teal bg-teal/90 px-6 text-sm font-bold text-white transition-transform duration-150 ease-out hover:bg-teal disabled:cursor-not-allowed disabled:opacity-50 ${
        holding ? 'scale-[0.98] ring-2 ring-teal/35 ring-offset-1' : ''
      } ${completed ? 'bg-ok-text border-ok-text' : ''}`}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 origin-left bg-teal-deep"
        style={{
          transform: `scaleX(${progress})`,
          transition: holding ? 'none' : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[3px] origin-left bg-[#8EE3C8]"
        style={{
          transform: `scaleX(${progress})`,
          transition: holding ? 'none' : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      />
      <span className="relative z-10 inline-flex items-center gap-1.5">
        {completed ? <IconCheck className="h-4 w-4" /> : null}
        <span>{label}</span>
      </span>
    </button>
  );
};

export const StatePanel: React.FC<{
  kind: 'empty' | 'loading' | 'error';
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}> = ({ kind, title, description, actionLabel, onAction }) => (
  <div className="rounded-[8px] border border-border-subtle bg-surface p-6 text-center">
    <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-[8px] bg-surface-subtle text-ink-secondary">
      {kind === 'error' && <IconAlert className="h-5 w-5 text-danger" />}
      {kind === 'loading' && <IconSpinner className="h-5 w-5 text-teal" />}
      {kind === 'empty' && <IconDocument className="h-5 w-5 text-ink-muted" />}
    </div>
    <h3 className="text-base font-bold text-ink">{title}</h3>
    <p className="mx-auto mt-1 max-w-md text-sm text-ink-secondary">{description}</p>
    {actionLabel && onAction && (
      <button
        type="button"
        onClick={onAction}
        className="mt-4 inline-flex min-h-[44px] items-center justify-center rounded-[6px] bg-teal px-4 py-2 text-sm font-semibold text-white hover:bg-teal-deep"
      >
        {actionLabel}
      </button>
    )}
  </div>
);
