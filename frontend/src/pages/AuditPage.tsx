import React, { useState } from 'react';
import { WorkspaceShell } from '../app/WorkspaceShell';
import { useAppStore } from '../features/demo/demoStore';
import { formatTimeWIB } from '../lib/format';
import { Modal, StatePanel, StatusBadge } from '../components/Primitives';
import type { JejakAudit } from '../lib/types';

export const AuditPage: React.FC = () => {
  const { auditLogs } = useAppStore();
  const [aktorFilter, setAktorFilter] = useState<'semua' | 'agen' | 'bendahara'>('semua');
  const [query, setQuery] = useState('');
  const [selectedDiff, setSelectedDiff] = useState<JejakAudit | null>(null);

  const filtered = auditLogs.filter((a) => {
    if (aktorFilter !== 'semua' && a.aktor_tipe !== aktorFilter) return false;
    if (query.trim()) {
      const q = query.toLowerCase();
      return (
        a.ringkasan.toLowerCase().includes(q) ||
        a.aksi.toLowerCase().includes(q) ||
        a.aktor_label.toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <WorkspaceShell>
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-ink">Jejak Audit (Append-Only)</h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Catatan kronologis permanen atas setiap pemanggilan tool agen dan keputusan Bendahara. Tidak dapat diubah atau dihapus.
          </p>
        </div>
      </div>

      <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-2">
          {(['semua', 'agen', 'bendahara'] as const).map((ak) => (
            <button
              key={ak}
              type="button"
              onClick={() => setAktorFilter(ak)}
              className={`min-h-[40px] rounded-[8px] border px-3.5 text-xs font-bold capitalize ${
                aktorFilter === ak
                  ? 'border-teal bg-teal text-white'
                  : 'border-border-subtle bg-surface text-ink-secondary hover:bg-surface-subtle'
              }`}
            >
              {ak === 'semua' ? 'Semua Aktor' : ak}
            </button>
          ))}
        </div>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Cari ringkasan, kode bukti, atau aksi..."
          className="min-h-[44px] w-full rounded-[4px] border border-border-control bg-surface px-3 text-sm sm:max-w-xs"
        />
      </div>

      <div className="mt-5">
        {filtered.length === 0 ? (
          <StatePanel
            kind="empty"
            title="Belum ada aktivitas yang cocok"
            description="Ubah filter pencarian untuk melihat seluruh catatan audit pada kegiatan ini."
          />
        ) : (
          <div className="overflow-x-auto rounded-[8px] border border-border-subtle bg-surface">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="border-b border-border-subtle bg-surface-subtle text-xs font-bold uppercase text-ink-secondary">
                <tr>
                  <th className="px-4 py-3">Waktu (WIB)</th>
                  <th className="px-4 py-3">Aktor</th>
                  <th className="px-4 py-3">Kategori</th>
                  <th className="px-4 py-3">Ringkasan</th>
                  <th className="px-4 py-3 text-right">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle/70">
                {filtered.map((a) => (
                  <tr key={a.id}>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-ink-muted">
                      {formatTimeWIB(a.created_at)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-ink">{a.aktor_label}</div>
                      <div className="font-mono text-[11px] text-ink-muted">{a.aktor_tipe}</div>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge
                        tone={a.kategori === 'gerbang' ? 'teal' : a.kategori === 'koreksi' ? 'amber' : 'neutral'}
                        label={a.kategori}
                      />
                    </td>
                    <td className="px-4 py-3 text-ink">{a.ringkasan}</td>
                    <td className="px-4 py-3 text-right">
                      {a.payload_diff ? (
                        <button
                          type="button"
                          onClick={() => setSelectedDiff(a)}
                          className="min-h-[36px] rounded-[6px] border border-border-subtle px-2.5 text-xs font-bold text-teal hover:bg-teal-tint"
                        >
                          Lihat Detail Diff
                        </button>
                      ) : (
                        <span className="font-mono text-xs text-ink-muted">-</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal open={selectedDiff !== null} title={`Detail Perubahan: ${selectedDiff?.aksi || ''}`} onClose={() => setSelectedDiff(null)}>
        <pre className="max-h-80 overflow-auto rounded-[6px] bg-surface-subtle p-3 font-mono text-xs text-ink">
          {JSON.stringify(selectedDiff?.payload_diff, null, 2)}
        </pre>
      </Modal>
    </WorkspaceShell>
  );
};
