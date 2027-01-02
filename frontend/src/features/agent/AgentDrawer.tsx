import React, { useEffect } from 'react';
import { useAppStore } from '../demo/demoStore';
import { StatusBadge } from '../../components/Primitives';
import { formatTimeWIB } from '../../lib/format';
import { IconActivity } from '../../components/Icons';

export const AgentDrawer: React.FC = () => {
  const { drawerOpen, setDrawerOpen, timeline, sseFallbackPolling } = useAppStore();

  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerOpen, setDrawerOpen]);

  if (!drawerOpen) return null;

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-ink/35" role="dialog" aria-modal="true" aria-label="Panel Eksekusi Agen" onClick={() => setDrawerOpen(false)}>
      <aside
        className="flex h-full w-full max-w-md flex-col border-l border-border-subtle bg-surface shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-border-subtle px-5 py-4">
          <div className="flex items-center gap-2">
            <IconActivity className="h-5 w-5 text-teal" />
            <div>
              <h2 className="text-base font-bold text-ink">Aktivitas Agen LPJin</h2>
              <p className="text-xs text-ink-secondary">
                {sseFallbackPolling ? 'Menyambung ulang (mode pemantauan berkala aktif)' : 'Pemantauan tool & gerbang secara langsung'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            className="min-h-[44px] rounded-[8px] border border-border-subtle px-3 text-sm font-semibold text-ink-secondary hover:bg-surface-subtle"
          >
            Tutup
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-5">
          {timeline.length === 0 ? (
            <p className="text-sm text-ink-secondary">Belum ada pemanggilan tool pada kegiatan ini.</p>
          ) : (
            timeline.map((item) => (
              <div key={item.id} className="rounded-[8px] border border-border-subtle bg-canvas p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-ink">{item.tool}</span>
                  <StatusBadge
                    tone={
                      item.status === 'done'
                        ? 'ok'
                        : item.status === 'waiting_gate'
                          ? 'amber'
                          : item.status === 'failed'
                            ? 'danger'
                            : 'info'
                    }
                    label={
                      item.status === 'done'
                        ? 'Selesai'
                        : item.status === 'waiting_gate'
                          ? 'Menunggu Gerbang'
                          : item.status === 'failed'
                            ? 'Gagal / Manual'
                            : 'Berjalan'
                    }
                  />
                </div>
                <p className="mt-1.5 text-sm text-ink">{item.summary}</p>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-ink-muted">
                  <span>{item.provider}</span>
                  <span>
                    {item.durasi_ms ? `${item.durasi_ms} ms • ` : ''}
                    {formatTimeWIB(item.timestamp)}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>
      </aside>
    </div>
  );
};
