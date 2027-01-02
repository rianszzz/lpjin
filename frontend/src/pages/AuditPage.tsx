import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router';
import { WorkspaceShell } from '../app/WorkspaceShell';
import { useAppStore } from '../features/demo/demoStore';
import { formatTimeWIB } from '../lib/format';
import { validateSafeText } from '../lib/sanitize';
import { Modal, StatePanel } from '../components/Primitives';
import type { JejakAudit } from '../lib/types';

function aktorTipeLabel(tipe: JejakAudit['aktor_tipe']): string {
  const map: Record<JejakAudit['aktor_tipe'], string> = {
    agen: 'Agen',
    bendahara: 'Bendahara',
    peninjau: 'Peninjau',
    sistem: 'Sistem',
  };
  return map[tipe];
}

function kategoriLabel(kategori: JejakAudit['kategori']): string {
  const map: Record<JejakAudit['kategori'], string> = {
    tool_call: 'Langkah agen',
    aturan: 'Aturan',
    koreksi: 'Koreksi',
    gerbang: 'Gerbang',
    klarifikasi: 'Klarifikasi',
    dokumen: 'Dokumen',
  };
  return map[kategori];
}

function kategoriDotClass(kategori: JejakAudit['kategori']): string {
  const map: Record<JejakAudit['kategori'], string> = {
    tool_call: 'bg-ink-muted',
    aturan: 'bg-ink-secondary',
    koreksi: 'bg-amber',
    gerbang: 'bg-teal',
    klarifikasi: 'bg-info-text',
    dokumen: 'bg-ok-text',
  };
  return map[kategori];
}

export const AuditPage: React.FC = () => {
  const { id } = useParams();
  const { auditLogs, detailLoading, detailError, loadKegiatanDetail } = useAppStore();
  const [aktorFilter, setAktorFilter] = useState<'semua' | 'agen' | 'bendahara'>('semua');
  const [kategori, setKategori] = useState<'semua' | JejakAudit['kategori']>('semua');
  const [query, setQuery] = useState('');
  const [queryError, setQueryError] = useState<string | null>(null);
  const [selectedDiff, setSelectedDiff] = useState<JejakAudit | null>(null);

  useEffect(() => {
    if (id) {
      void loadKegiatanDetail(id);
    }
  }, [id, loadKegiatanDetail]);

  const validatedQuery = validateSafeText(query, 'Kata kunci pencarian', { maxLen: 200 });
  const safeSearch = validatedQuery.ok ? validatedQuery.value.toLowerCase() : '';

  const filtered = auditLogs.filter((a) => {
    if (aktorFilter !== 'semua' && a.aktor_tipe !== aktorFilter) return false;
    if (kategori !== 'semua' && a.kategori !== kategori) return false;
    if (safeSearch) {
      return (
        a.ringkasan.toLowerCase().includes(safeSearch) ||
        a.aksi.toLowerCase().includes(safeSearch) ||
        a.aktor_label.toLowerCase().includes(safeSearch) ||
        kategoriLabel(a.kategori).toLowerCase().includes(safeSearch)
      );
    }
    return true;
  });

  if (detailLoading && auditLogs.length === 0) {
    return (
      <WorkspaceShell pageTitle="Jejak Audit">
        <StatePanel
          kind="loading"
          title="Memuat jejak audit"
          description="Mengambil catatan kronologis permanen untuk kegiatan ini."
        />
      </WorkspaceShell>
    );
  }

  if (detailError && auditLogs.length === 0) {
    return (
      <WorkspaceShell pageTitle="Jejak Audit">
        <StatePanel
          kind="error"
          title="Gagal memuat jejak audit"
          description={detailError}
          actionLabel="Coba lagi"
          onAction={() => id && void loadKegiatanDetail(id, true)}
        />
      </WorkspaceShell>
    );
  }

  return (
    <WorkspaceShell pageTitle="Jejak Audit">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-ink">Jejak Audit</h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Catatan kronologis permanen untuk setiap langkah agen dan keputusan bendahara. Catatan ini tidak dapat diubah atau dihapus.
          </p>
        </div>
      </div>

      <div className="mt-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          {(['semua', 'agen', 'bendahara'] as const).map((ak) => (
            <button
              key={ak}
              type="button"
              onClick={() => setAktorFilter(ak)}
              className={`min-h-[44px] rounded-[6px] border px-3.5 text-xs font-bold transition-colors ${
                aktorFilter === ak
                  ? 'border-teal bg-teal text-white'
                  : 'border-border-subtle bg-surface text-ink-secondary hover:bg-surface-subtle'
              }`}
            >
              {ak === 'semua' ? 'Semua Aktor' : ak === 'agen' ? 'Agen' : 'Bendahara'}
            </button>
          ))}

          <div>
            <label htmlFor="audit-category" className="sr-only">
              Filter kategori jejak audit
            </label>
            <select
              id="audit-category"
              value={kategori}
              onChange={(e) => setKategori(e.target.value as 'semua' | JejakAudit['kategori'])}
              className="min-h-[44px] rounded-[6px] border border-border-control bg-surface px-3 text-xs font-semibold text-ink"
            >
              <option value="semua">Semua kategori</option>
              <option value="tool_call">Langkah agen</option>
              <option value="gerbang">Gerbang</option>
              <option value="koreksi">Koreksi</option>
              <option value="klarifikasi">Klarifikasi</option>
              <option value="dokumen">Dokumen</option>
              <option value="aturan">Aturan</option>
            </select>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            const res = validateSafeText(query, 'Kata kunci pencarian', { maxLen: 200 });
            setQueryError(res.ok ? null : res.error);
          }}
          className="w-full lg:max-w-xs"
        >
          <label htmlFor="audit-search" className="sr-only">
            Cari jejak audit
          </label>
          <input
            id="audit-search"
            type="search"
            maxLength={200}
            value={query}
            onChange={(e) => {
              const next = e.target.value;
              setQuery(next);
              const res = validateSafeText(next, 'Kata kunci pencarian', { maxLen: 200 });
              setQueryError(res.ok ? null : res.error);
            }}
            placeholder="Cari ringkasan, kode bukti, atau pelaku..."
            className="min-h-[44px] w-full rounded-[6px] border border-border-control bg-surface px-3 text-sm"
          />
          {queryError && (
            <p role="alert" className="mt-1.5 text-xs font-semibold text-danger-text">
              {queryError}
            </p>
          )}
        </form>
      </div>

      <div className="mt-5">
        {filtered.length === 0 ? (
          <StatePanel
            kind="empty"
            title="Belum ada aktivitas yang cocok"
            description="Ubah atau atur ulang filter pencarian untuk melihat seluruh catatan audit pada kegiatan ini."
            actionLabel="Reset filter"
            onAction={() => {
              setAktorFilter('semua');
              setKategori('semua');
              setQuery('');
              setQueryError(null);
            }}
          />
        ) : (
          <>
            {/* Kartu responsif mobile (< 768px) */}
            <div className="space-y-3 md:hidden">
              {filtered.map((a) => (
                <article key={a.id} className="rounded-[8px] border border-border-subtle bg-surface p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs text-ink-muted tabular-nums">{formatTimeWIB(a.created_at)}</span>
                    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-medium text-ink-secondary">
                      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${kategoriDotClass(a.kategori)}`} aria-hidden="true" />
                      <span>{kategoriLabel(a.kategori)}</span>
                    </span>
                  </div>
                  <div className="mt-2">
                    <div className="text-sm font-semibold text-ink">{a.aktor_label}</div>
                    <div className="text-xs text-ink-muted">{aktorTipeLabel(a.aktor_tipe)}</div>
                  </div>
                  <p className="mt-2 text-sm text-ink">{a.ringkasan}</p>
                  {a.payload_diff && (
                    <div className="mt-3">
                      <button
                        type="button"
                        onClick={() => setSelectedDiff(a)}
                        className="inline-flex min-h-[44px] items-center rounded-[6px] border border-border-subtle px-3.5 text-xs font-bold text-teal hover:bg-teal-tint"
                      >
                        Lihat perubahan
                      </button>
                    </div>
                  )}
                </article>
              ))}
            </div>

            {/* Tabel desktop (>= 768px) */}
            <div className="hidden overflow-x-auto rounded-[8px] border border-border-subtle bg-surface md:block">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border-subtle bg-surface-subtle text-xs font-bold text-ink-secondary">
                  <tr>
                    <th className="px-4 py-3">Waktu (WIB)</th>
                    <th className="px-4 py-3">Aktor</th>
                    <th className="px-4 py-3">Kategori</th>
                    <th className="px-4 py-3">Ringkasan</th>
                    <th className="px-4 py-3 text-right">Perubahan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle/70">
                  {filtered.map((a) => (
                    <tr key={a.id}>
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-ink-muted tabular-nums">
                        {formatTimeWIB(a.created_at)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-ink">{a.aktor_label}</div>
                        <div className="text-xs text-ink-muted">{aktorTipeLabel(a.aktor_tipe)}</div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <span className="inline-flex items-center gap-2 text-xs font-medium text-ink-secondary">
                          <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${kategoriDotClass(a.kategori)}`} aria-hidden="true" />
                          <span>{kategoriLabel(a.kategori)}</span>
                        </span>
                      </td>
                      <td className="px-4 py-3 text-ink">{a.ringkasan}</td>
                      <td className="px-4 py-3 text-right">
                        {a.payload_diff ? (
                          <button
                            type="button"
                            onClick={() => setSelectedDiff(a)}
                            className="inline-flex min-h-[44px] items-center rounded-[6px] border border-border-subtle px-3 text-xs font-bold text-teal hover:bg-teal-tint"
                          >
                            Lihat perubahan
                          </button>
                        ) : (
                          <span className="text-xs text-ink-muted">-</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      <Modal open={selectedDiff !== null} title="Rincian Perubahan" onClose={() => setSelectedDiff(null)}>
        {selectedDiff && (
          <p className="mb-3 text-sm text-ink-secondary">{selectedDiff.ringkasan}</p>
        )}
        <pre className="max-h-80 overflow-auto rounded-[6px] border border-border-subtle bg-surface-subtle p-3 text-xs text-ink">
          <code className="font-mono">{JSON.stringify(selectedDiff?.payload_diff, null, 2)}</code>
        </pre>
      </Modal>
    </WorkspaceShell>
  );
};
