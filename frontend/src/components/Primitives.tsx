import React, { useEffect } from 'react';
import { IconAlert, IconCheck, IconLock } from './Icons';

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
    {icon === 'ok' && <IconCheck className="h-3.5 w-3.5" />}
    {icon === 'alert' && <IconAlert className="h-3.5 w-3.5" />}
    {icon === 'lock' && <IconLock className="h-3.5 w-3.5" />}
    {label}
  </span>
);

export const Modal: React.FC<{
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}> = ({ open, title, onClose, children }) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-[12px] border border-border-subtle bg-surface p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between gap-4">
          <h2 id="modal-title" className="text-lg font-bold text-ink">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] rounded-[8px] border border-border-subtle px-2.5 text-sm font-semibold text-ink-secondary hover:bg-surface-subtle"
            aria-label="Tutup dialog"
          >
            Tutup
          </button>
        </div>
        {children}
      </div>
    </div>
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
      {kind === 'error' ? <IconAlert className="h-5 w-5 text-danger" /> : <span className="font-mono text-sm font-semibold">{kind === 'loading' ? '...' : '0'}</span>}
    </div>
    <h3 className="text-base font-bold text-ink">{title}</h3>
    <p className="mx-auto mt-1 max-w-md text-sm text-ink-secondary">{description}</p>
    {actionLabel && onAction && (
      <button
        type="button"
        onClick={onAction}
        className="mt-4 inline-flex min-h-[44px] items-center justify-center rounded-[8px] bg-teal px-4 py-2 text-sm font-semibold text-white hover:bg-teal-deep"
      >
        {actionLabel}
      </button>
    )}
  </div>
);
