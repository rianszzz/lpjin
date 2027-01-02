import React, { useEffect } from 'react';
import { useAppStore } from '../demo/demoStore';
import { StatusBadge } from '../../components/Primitives';
import { formatTimeWIB } from '../../lib/format';
import { IconActivity } from '../../components/Icons';

const TOOL_LABELS: Record<string, string> = {
  baca_bukti: 'Baca bukti',
  cocokkan_rab: 'Cocokkan RAB',
  periksa_bukti: 'Periksa aturan',
  minta_klarifikasi: 'Susun klarifikasi',
  buat_xlsx: 'Susun buku kas',
  buat_docx: 'Susun draf LPJ',
  gerbang_1: 'Gerbang 1',
};

const PROVIDER_LABELS: Record<string, string> = {
  'deepseek-flash': 'Pembaca nota',
  'pembaca-nota': 'Pembaca nota',
  'go-deterministic': 'Mesin aturan LPJin',
  'aturan-lpjin': 'Mesin aturan LPJin',
};

function getToolLabel(tool: string): string {
  return TOOL_LABELS[tool] ?? tool;
}

function getProviderLabel(provider: string): string {
  return PROVIDER_LABELS[provider] ?? provider;
}

export const AgentDrawer: React.FC = () => {
  const { drawerOpen, setDrawerOpen, timeline, sseFallbackPolling } = useAppStore();

  useEffect(() => {
    if (!drawerOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [drawerOpen, setDrawerOpen]);

  if (!drawerOpen) return null;

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-ink/35"
      role="dialog"
      aria-modal="true"
      aria-label="Aktivitas Agen LPJin"
      onClick={() => setDrawerOpen(false)}
    >
      <aside
        className="flex h-full w-full max-w-md flex-col border-l border-border-subtle bg-surface pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] shadow-xl" /* taste-skill-ignore */
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-border-subtle px-5 py-4">
          <div className="flex items-center gap-2.5">
            <IconActivity className="h-5 w-5 shrink-0 text-teal" />
            <div>
              <h2 className="text-base font-bold text-ink">Aktivitas Agen LPJin</h2>
              <p className="text-xs text-ink-secondary">
                {sseFallbackPolling
                  ? 'Menyambung ulang (mode pemantauan berkala aktif)'
                  : 'Pemantauan langkah agen dan gerbang secara langsung'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            className="inline-flex min-h-[44px] shrink-0 items-center rounded-[6px] border border-border-subtle px-3 text-sm font-semibold text-ink-secondary hover:bg-surface-subtle"
          >
            Tutup
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-5">
          {timeline.length === 0 ? (
            <p className="text-sm text-ink-secondary">Belum ada aktivitas agen pada kegiatan ini.</p>
          ) : (
            timeline.map((item) => (
              <div key={item.id} className="rounded-[8px] border border-border-subtle bg-canvas p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-ink">{getToolLabel(item.tool)}</span>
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
                            ? 'Perlu isi manual'
                            : 'Berjalan'
                    }
                  />
                </div>
                <p className="mt-1.5 text-sm text-ink">{item.summary}</p>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums text-ink-muted">
                  <span>{getProviderLabel(item.provider)}</span>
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
