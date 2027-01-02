import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { WorkspaceShell } from '../app/WorkspaceShell';
import { useAppStore } from '../features/demo/demoStore';
import { formatRupiah, formatTimeWIB } from '../lib/format';
import { validateSafeText } from '../lib/sanitize';
import { HoldConfirmButton, Modal, StatePanel } from '../components/Primitives';
import { IconCheck, IconCheckCircle, IconDocument, IconDownload, IconLock } from '../components/Icons';
import { useToast } from '../components/Toast';

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function csvCell(v: string): string {
  const safe = /^[\s\t\r\n]*[=+\-@]|^[\t\r\n]/.test(v) ? `'${v}` : v;
  return `"${safe.replace(/"/g, '""')}"`;
}

export const Gerbang3Page: React.FC = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const {
    session,
    activeOrg,
    kegiatanList,
    posRAB,
    transaksiList,
    dokumenList,
    detailLoading,
    detailError,
    loadKegiatanDetail,
    getDokumenDownloadUrl,
    decideGate3,
  } = useAppStore();

  useEffect(() => {
    if (id) {
      void loadKegiatanDetail(id);
    }
  }, [id, loadKegiatanDetail]);

  const activeKegiatan = kegiatanList.find((k) => k.id === id) || kegiatanList[0];
  const isBendahara = session?.peran === 'bendahara';
  const isFinal = activeKegiatan?.status === 'finalized';

  const [openRevision, setOpenRevision] = useState(false);
  const [openConfirmFinal, setOpenConfirmFinal] = useState(false);
  const [catatanRevisi, setCatatanRevisi] = useState('');
  const [revErr, setRevErr] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const approvedTx = transaksiList.filter(
    (t) => t.status_gerbang_1 === 'disetujui' || t.status_gerbang_1 === 'dikoreksi',
  );
  const totalRealisasi = approvedTx.reduce((s, t) => s + t.total_nominal, 0);
  const saldoAkhir = (activeKegiatan?.pagu_dana || 0) - totalRealisasi;

  const latestVersion = dokumenList.reduce((m, d) => Math.max(m, d.versi), 0);
  const latestDocs = dokumenList.filter((d) => d.versi === latestVersion);
  const latestXlsx = latestDocs.find((d) => d.jenis === 'xlsx');
  const latestDocx = latestDocs.find((d) => d.jenis === 'docx');
  const canDownload = isFinal || isBendahara;

  const previousVersions = useMemo(() => {
    const map = new Map<number, { versi: number; created_at: string; catatan_revisi?: string | null }>();
    for (const doc of dokumenList) {
      if (doc.status === 'superseded') {
        const existing = map.get(doc.versi);
        if (!existing || (!existing.catatan_revisi && doc.catatan_revisi)) {
          map.set(doc.versi, {
            versi: doc.versi,
            created_at: doc.created_at,
            catatan_revisi: doc.catatan_revisi,
          });
        }
      }
    }
    return Array.from(map.values()).sort((a, b) => b.versi - a.versi);
  }, [dokumenList]);

  const exportFallbackCSV = () => {
    if (!activeKegiatan) return;
    const header = 'Kode Pos,Nama Pos,Anggaran,Realisasi,Sisa';
    const lines = posRAB.map((r) => {
      const real = approvedTx.filter((t) => t.pos_rab_id === r.id).reduce((s, t) => s + t.total_nominal, 0);
      return `${csvCell(r.kode_pos)},${csvCell(r.nama_pos)},${r.total_anggaran},${real},${r.total_anggaran - real}`;
    });
    const csvContent = `\uFEFF${[header, ...lines].join('\r\n')}`;
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `buku-kas-${activeKegiatan.id}-v${latestVersion || 1}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Buku Kas berhasil diunduh.');
  };

  const exportFallbackDoc = () => {
    if (!activeKegiatan) return;
    const rabRows = posRAB
      .map((r) => {
        const real = approvedTx.filter((t) => t.pos_rab_id === r.id).reduce((s, t) => s + t.total_nominal, 0);
        return `<tr>
          <td>${escapeHtml(r.kode_pos)}</td>
          <td>${escapeHtml(r.nama_pos)}</td>
          <td style="text-align:right">${escapeHtml(formatRupiah(r.total_anggaran))}</td>
          <td style="text-align:right">${escapeHtml(formatRupiah(real))}</td>
          <td style="text-align:right">${escapeHtml(formatRupiah(r.total_anggaran - real))}</td>
        </tr>`;
      })
      .join('');

    const txRows = approvedTx
      .map(
        (t) => `<tr>
          <td>${escapeHtml(t.kode_bukti)}</td>
          <td>${escapeHtml(t.tanggal_transaksi || '-')}</td>
          <td>${escapeHtml(t.nama_merchant || '-')}</td>
          <td>${escapeHtml(t.uraian)}</td>
          <td style="text-align:right">${escapeHtml(formatRupiah(t.total_nominal))}</td>
        </tr>`,
      )
      .join('');

    const statusText = isFinal ? `Final v${latestVersion || 1}` : `Draf v${latestVersion || 1}`;

    const htmlDoc = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40" lang="id">
<head>
  <meta charset="utf-8" />
  <title>LPJ ${escapeHtml(activeKegiatan.nama)}</title>
  <style>
    body { font-family: Arial, sans-serif; color: #1c1917; line-height: 1.5; font-size: 11pt; }
    h1, h2, h3 { color: #0f5c4d; }
    .cover { text-align: center; border-bottom: 2px solid #0f5c4d; padding-bottom: 16px; margin-bottom: 20px; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; margin-bottom: 16px; font-size: 10pt; }
    th, td { border: 1px solid #d6d3d1; padding: 6px 8px; text-align: left; }
    th { background-color: #f5f5f4; }
    .sig-table td { border: none; text-align: center; padding-top: 24px; width: 33.3%; }
  </style>
</head>
<body>
  <div class="cover">
    <p><strong>Laporan Pertanggungjawaban Keuangan (${escapeHtml(statusText)})</strong></p>
    <h1>${escapeHtml(activeKegiatan.nama)}</h1>
    <p>${escapeHtml(activeOrg.nama)} | ${escapeHtml(activeOrg.institusi)}</p>
    <p>Pelaksanaan: ${escapeHtml(activeKegiatan.tanggal_mulai)} s.d. ${escapeHtml(activeKegiatan.tanggal_selesai)}</p>
  </div>

  <h2>BAB I: Pendahuluan dan Ringkasan Anggaran</h2>
  <p>Kegiatan ${escapeHtml(activeKegiatan.nama)} dilaksanakan oleh ${escapeHtml(activeOrg.nama)} (${escapeHtml(activeOrg.institusi)}) pada ${escapeHtml(activeKegiatan.tanggal_mulai)} s.d. ${escapeHtml(activeKegiatan.tanggal_selesai)}.</p>
  <table>
    <tr><th>Pagu Dana</th><th>Total Realisasi</th><th>Saldo Akhir</th><th>Transaksi Terverifikasi</th></tr>
    <tr>
      <td>${escapeHtml(formatRupiah(activeKegiatan.pagu_dana))}</td>
      <td>${escapeHtml(formatRupiah(totalRealisasi))}</td>
      <td>${escapeHtml(formatRupiah(saldoAkhir))}</td>
      <td>${approvedTx.length} transaksi</td>
    </tr>
  </table>

  <h2>BAB II: Ringkasan Realisasi per Pos RAB</h2>
  <table>
    <thead>
      <tr><th>Kode Pos</th><th>Nama Pos</th><th>Anggaran</th><th>Realisasi</th><th>Sisa</th></tr>
    </thead>
    <tbody>${rabRows}</tbody>
  </table>

  <h2>BAB III: Rincian Transaksi Terverifikasi</h2>
  <table>
    <thead>
      <tr><th>Kode Bukti</th><th>Tanggal</th><th>Toko / Penerima</th><th>Uraian</th><th>Nominal</th></tr>
    </thead>
    <tbody>${txRows}</tbody>
  </table>

  <h2>BAB IV: Lembar Pengesahan</h2>
  <table class="sig-table">
    <tr>
      <td>Ketua Pelaksana<br /><br /><br /><strong>${escapeHtml(activeKegiatan.nama_ketua || '-')}</strong></td>
      <td>Bendahara<br /><br /><br /><strong>${escapeHtml(activeKegiatan.nama_bendahara || '-')}</strong></td>
      <td>Pembina<br /><br /><br /><strong>${escapeHtml(activeKegiatan.nama_pembina || '-')}</strong></td>
    </tr>
  </table>
</body>
</html>`;

    const blob = new Blob([`\uFEFF${htmlDoc}`], { type: 'application/msword;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lpj-${activeKegiatan.id}-v${latestVersion || 1}.doc`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Dokumen LPJ berhasil diunduh.');
  };

  const handleDownload = async (kind: 'xlsx' | 'docx') => {
    if (!activeKegiatan) return;
    const doc = kind === 'xlsx' ? latestXlsx : latestDocx;
    if (doc) {
      try {
        const signedUrl = await getDokumenDownloadUrl(doc.id, activeKegiatan.id);
        if (signedUrl) {
          window.open(signedUrl, '_blank', 'noopener,noreferrer');
          toast.success(kind === 'xlsx' ? 'Mengunduh Buku Kas (.xlsx)...' : 'Mengunduh Dokumen LPJ (.docx)...');
          return;
        }
      } catch {
        // Lanjut ke ekspor lokal bila signed URL tidak tersedia
      }
    }
    if (kind === 'xlsx') exportFallbackCSV();
    else exportFallbackDoc();
  };

  if (detailLoading && !activeKegiatan) {
    return (
      <WorkspaceShell pageTitle="Gerbang 3: Pratinjau dan Finalisasi">
        <StatePanel
          kind="loading"
          title="Memuat pratinjau dokumen"
          description="Mengambil dokumen Buku Kas Umum dan draf LPJ kegiatan Anda."
        />
      </WorkspaceShell>
    );
  }

  if (detailError && !activeKegiatan) {
    return (
      <WorkspaceShell pageTitle="Gerbang 3: Pratinjau dan Finalisasi">
        <StatePanel
          kind="error"
          title="Gagal memuat data Gerbang 3"
          description={detailError}
          actionLabel="Coba lagi"
          onAction={() => id && void loadKegiatanDetail(id, true)}
        />
      </WorkspaceShell>
    );
  }

  return (
    <WorkspaceShell pageTitle="Gerbang 3: Pratinjau dan Finalisasi">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-ink">Gerbang 3: Pratinjau &amp; Finalisasi</h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Periksa Buku Kas Umum dan draf LPJ sebelum mengunci laporan menjadi final.
          </p>
        </div>
        {latestVersion > 0 && (
          <div
            title={isFinal ? `Dokumen Final v${latestVersion} (Terkunci)` : `Draf v${latestVersion}`}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-secondary tabular-nums"
          >
            {isFinal ? (
              <IconCheckCircle className="h-4 w-4 shrink-0 text-ok-text" />
            ) : (
              <IconLock className="h-4 w-4 shrink-0 text-ink-muted" />
            )}
            <span>v{latestVersion}</span>
          </div>
        )}
      </div>

      {latestVersion === 0 || !activeKegiatan ? (
        <div className="mt-6">
          <StatePanel
            kind="empty"
            title="Dokumen belum dibuat"
            description="Selesaikan dan setujui Gerbang 2 terlebih dahulu agar sistem menyusun buku kas dan draf LPJ."
            actionLabel="Buka Gerbang 2"
            onAction={() => activeKegiatan && navigate(`/kegiatan/${activeKegiatan.id}/gerbang-2`)}
          />
        </div>
      ) : (
        <>
          {!isBendahara && !isFinal && (
            <div className="mt-5 flex items-center gap-2.5 rounded-[8px] border border-amber/30 bg-amber-tint p-4 text-sm font-semibold text-amber-text">
              <IconLock className="h-4 w-4 shrink-0" />
              <span>Anda masuk sebagai peninjau. Tautan unduh dokumen baru aktif setelah bendahara memfinalisasi Gerbang 3.</span>
            </div>
          )}

          {/* Dua Panel Pratinjau: Buku Kas + Draf LPJ */}
          <div className="mt-6 grid gap-5 lg:grid-cols-12">
            {/* Panel Kiri: Pratinjau Buku Kas */}
            <section className="rounded-[8px] border border-border-subtle bg-surface p-5 lg:col-span-6">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle pb-3">
                <div className="flex items-center gap-2.5">
                  <IconDocument className="h-5 w-5 shrink-0 text-teal" />
                  <div>
                    <h2 className="text-base font-bold text-ink">Buku Kas Umum (Excel / CSV)</h2>
                    <p className="text-xs text-ink-muted">4 lembar berformula: Ringkasan, Buku Kas, Temuan, Jejak Audit</p>
                  </div>
                </div>
                {canDownload && (
                  <button
                    type="button"
                    onClick={() => void handleDownload('xlsx')}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[6px] border border-teal px-3.5 text-xs font-bold text-teal hover:bg-teal-tint"
                  >
                    <IconDownload className="h-3.5 w-3.5" />
                    <span>Unduh {isFinal ? 'Final' : `Draf v${latestVersion}`}</span>
                  </button>
                )}
              </div>

              <div className="mt-4 grid grid-cols-1 gap-3 rounded-[6px] bg-surface-subtle p-3.5 text-xs sm:grid-cols-3">
                <div>
                  <div className="text-ink-muted">Pagu Dana</div>
                  <div className="mt-0.5 text-sm font-bold text-ink tabular-nums">{formatRupiah(activeKegiatan.pagu_dana)}</div>
                </div>
                <div>
                  <div className="text-ink-muted">Realisasi</div>
                  <div className="mt-0.5 text-sm font-bold text-teal tabular-nums">{formatRupiah(totalRealisasi)}</div>
                </div>
                <div>
                  <div className="text-ink-muted">Saldo Akhir</div>
                  <div className="mt-0.5 text-sm font-bold text-ink tabular-nums">{formatRupiah(saldoAkhir)}</div>
                </div>
              </div>

              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-border-subtle bg-surface-subtle text-ink-secondary">
                    <tr>
                      <th className="px-2.5 py-2 font-semibold">Pos</th>
                      <th className="px-2.5 py-2 text-right font-semibold">Anggaran</th>
                      <th className="px-2.5 py-2 text-right font-semibold">Realisasi</th>
                      <th className="px-2.5 py-2 text-right font-semibold">Sisa</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle/70">
                    {posRAB.map((r) => {
                      const real = approvedTx.filter((t) => t.pos_rab_id === r.id).reduce((s, t) => s + t.total_nominal, 0);
                      return (
                        <tr key={r.id}>
                          <td className="px-2.5 py-2 font-medium text-ink">
                            <span className="font-semibold text-teal tabular-nums">{r.kode_pos}</span> {r.nama_pos}
                          </td>
                          <td className="px-2.5 py-2 text-right tabular-nums">{formatRupiah(r.total_anggaran)}</td>
                          <td className="px-2.5 py-2 text-right tabular-nums">{formatRupiah(real)}</td>
                          <td className="px-2.5 py-2 text-right font-bold tabular-nums">{formatRupiah(r.total_anggaran - real)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Panel Kanan: Pratinjau Draf LPJ */}
            <section className="rounded-[8px] border border-border-subtle bg-surface p-5 lg:col-span-6">
              <div className="flex items-start justify-between gap-3 border-b border-border-subtle pb-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <IconDocument className="h-5 w-5 shrink-0 text-teal" />
                  <div className="min-w-0">
                    <div className="flex items-baseline gap-2">
                      <h2 className="truncate text-base font-bold text-ink">
                        {isFinal ? 'Dokumen LPJ Final (.docx)' : 'Pratinjau Draf LPJ (.docx)'}
                      </h2>
                      <span className="shrink-0 text-xs font-medium text-ink-muted tabular-nums">v{latestVersion}</span>
                    </div>
                    <p className="text-xs text-ink-muted">Sampul, BAB I s.d. IV, Pengesahan, Lampiran</p>
                  </div>
                </div>
                {canDownload && (
                  <button
                    type="button"
                    onClick={() => void handleDownload('docx')}
                    className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-[6px] border border-teal px-3.5 text-xs font-bold text-teal hover:bg-teal-tint"
                  >
                    <IconDownload className="h-3.5 w-3.5 shrink-0" />
                    <span>{isFinal ? 'Unduh Final' : `Unduh Draf v${latestVersion}`}</span>
                  </button>
                )}
              </div>

              <article className="mt-4 space-y-3 rounded-[6px] border border-border-subtle bg-canvas p-4 text-sm leading-relaxed text-ink">
                <div className="border-b border-border-subtle pb-3 text-center">
                  <p className="text-xs font-semibold text-ink-muted">
                    Laporan Pertanggungjawaban Keuangan
                  </p>
                  <h3 className="mt-1 text-base font-extrabold text-ink">{activeKegiatan.nama}</h3>
                  <p className="text-xs text-ink-secondary">
                    {activeOrg.nama} · {activeOrg.institusi} ({activeKegiatan.tanggal_mulai} s.d. {activeKegiatan.tanggal_selesai})
                  </p>
                </div>

                <div>
                  <h4 className="font-bold text-teal">BAB I: Pendahuluan &amp; Ringkasan</h4>
                  <p className="mt-1 text-xs text-ink-secondary">
                    Kegiatan {activeKegiatan.nama} mengelola pagu dana sebesar {formatRupiah(activeKegiatan.pagu_dana)} dengan total realisasi{' '}
                    {formatRupiah(totalRealisasi)} dari {approvedTx.length} transaksi terverifikasi dan saldo akhir {formatRupiah(saldoAkhir)}.
                  </p>
                </div>

                <div>
                  <h4 className="font-bold text-teal">BAB IV: Lembar Pengesahan</h4>
                  <div className="mt-3 grid grid-cols-1 gap-5 border-t border-border-subtle pt-4 text-center text-xs sm:grid-cols-3">
                    <div>
                      <div className="text-ink-muted">Ketua Pelaksana</div>
                      <div className="mx-auto mt-7 w-32 border-b border-border-subtle pb-1 font-bold text-ink">
                        {activeKegiatan.nama_ketua || '-'}
                      </div>
                    </div>
                    <div>
                      <div className="text-ink-muted">Bendahara</div>
                      <div className="mx-auto mt-7 w-32 border-b border-border-subtle pb-1 font-bold text-ink">
                        {activeKegiatan.nama_bendahara || '-'}
                      </div>
                    </div>
                    <div>
                      <div className="text-ink-muted">Pembina</div>
                      <div className="mx-auto mt-7 w-32 border-b border-border-subtle pb-1 font-bold text-ink">
                        {activeKegiatan.nama_pembina || '-'}
                      </div>
                    </div>
                  </div>
                </div>
              </article>

              {latestDocs.some((d) => d.catatan_revisi) && (
                <p className="mt-3 rounded-[6px] bg-surface-subtle p-2.5 text-xs text-ink-secondary">
                  <strong>Catatan revisi v{latestVersion}:</strong> {latestDocs.find((d) => d.catatan_revisi)?.catatan_revisi}
                </p>
              )}
            </section>
          </div>

          {/* Riwayat versi dokumen sebelumnya */}
          {previousVersions.length > 0 && (
            <section className="mt-5 rounded-[8px] border border-border-subtle bg-surface p-5">
              <h2 className="text-base font-bold text-ink">Riwayat versi dokumen</h2>
              <p className="mt-0.5 text-xs text-ink-secondary">
                Versi terdahulu tetap disimpan sebagai arsip revisi sebelum penyusunan versi terbaru.
              </p>
              <ul className="mt-3 divide-y divide-border-subtle/70">
                {previousVersions.map((ver) => (
                  <li key={ver.versi} className="flex flex-col justify-between gap-1.5 py-2.5 text-xs sm:flex-row sm:items-center">
                    <div>
                      <span className="font-bold text-ink tabular-nums">Versi v{ver.versi}</span>
                      <span className="ml-2 text-ink-muted tabular-nums">{formatTimeWIB(ver.created_at)}</span>
                      {ver.catatan_revisi && (
                        <p className="mt-0.5 text-ink-secondary">Catatan: {ver.catatan_revisi}</p>
                      )}
                    </div>
                    <span className="text-xs font-medium text-ink-muted">Digantikan</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {notice && (
            <div className="mt-4 flex items-center gap-2 rounded-[8px] border border-ok-text/20 bg-ok-bg px-4 py-3 text-sm font-semibold text-ok-text">
              <IconCheck className="h-4 w-4 shrink-0" />
              <span>{notice}</span>
            </div>
          )}

          {/* Bilah Keputusan Gerbang 3 */}
          {isBendahara && !isFinal && (
            <div className="lpj-sticky-bar mt-6 flex flex-col justify-between gap-3 rounded-[8px] border border-border-subtle bg-surface p-4 sm:flex-row sm:items-center md:sticky md:bottom-3 md:z-20">
              <p className="text-sm font-semibold text-ink">
                Setelah difinalisasi, seluruh data kegiatan dan dokumen v{latestVersion} dikunci permanen.
              </p>
              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setCatatanRevisi('');
                    setRevErr(null);
                    setOpenRevision(true);
                  }}
                  className="min-h-[44px] rounded-[6px] border border-border-subtle px-4 text-sm font-bold text-ink hover:bg-surface-subtle disabled:opacity-60"
                >
                  Minta Revisi
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setOpenConfirmFinal(true)}
                  className="min-h-[44px] rounded-[6px] bg-teal px-5 text-sm font-bold text-white hover:bg-teal-deep disabled:opacity-60"
                >
                  Setujui dan Finalisasi
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {/* Modal Konfirmasi Finalisasi */}
      <Modal
        open={openConfirmFinal}
        title="Konfirmasi Finalisasi LPJ"
        onClose={() => !busy && setOpenConfirmFinal(false)}
        hideCloseButton
      >
        <p className="text-sm text-ink-secondary">
          Finalisasi akan mengunci seluruh data kegiatan, transaksi, dan dokumen v{latestVersion} secara permanen sehingga tidak dapat diubah lagi. Peninjau juga dapat langsung mengunduh dokumen final setelah tahap ini.
        </p>
        <p className="mt-3 text-xs font-medium text-ink-muted">
          Tahan tombol <strong className="text-ink">Ya</strong> selama 1,5 detik untuk mengonfirmasi finalisasi.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => setOpenConfirmFinal(false)}
            className="min-h-[44px] rounded-[6px] border border-border-subtle px-4 text-sm font-semibold text-ink hover:bg-surface-subtle disabled:opacity-60"
          >
            Batal
          </button>
          <HoldConfirmButton
            label={busy ? 'Memfinalisasi...' : 'Ya'}
            durationMs={1500}
            onConfirm={async () => {
              if (!activeKegiatan || busy) return;
              setBusy(true);
              try {
                const err = await decideGate3('setuju', undefined, activeKegiatan.id);
                if (err) {
                  toast.error(err);
                  return;
                }
                setOpenConfirmFinal(false);
                setNotice(`Dokumen v${latestVersion} resmi dikunci sebagai final dan siap diserahkan.`);
                toast.success('Dokumen LPJ resmi dikunci sebagai final.');
              } finally {
                setBusy(false);
              }
            }}
          />
        </div>
      </Modal>

      {/* Modal Minta Revisi */}
      <Modal open={openRevision} title="Minta Revisi Dokumen" onClose={() => !busy && setOpenRevision(false)}>
        <p className="text-sm text-ink-secondary">
          Tuliskan bagian yang perlu diperbaiki (minimal 10 karakter). Sistem akan membuat versi baru (v{latestVersion + 1}) tanpa menghapus riwayat versi lama.
        </p>
        {revErr && (
          <p role="alert" className="mt-2 rounded-[6px] border border-danger/25 bg-danger-bg p-2.5 text-xs font-semibold text-danger-text">
            {revErr}
          </p>
        )}
        <label htmlFor="revision-note-textarea" className="mt-3 block text-xs font-bold text-ink">
          Catatan revisi
        </label>
        <textarea
          id="revision-note-textarea"
          rows={3}
          maxLength={2000}
          value={catatanRevisi}
          onChange={(e) => {
            setCatatanRevisi(e.target.value);
            if (revErr) setRevErr(null);
          }}
          placeholder="Contoh: Tambahkan penjelasan singkat mengenai penyesuaian harga konsumsi pada Bab I."
          className="mt-1.5 w-full rounded-[6px] border border-border-control bg-surface p-3 text-sm"
        />
        <p className="mt-1.5 text-xs text-ink-muted tabular-nums">
          {catatanRevisi.trim().length}/10 karakter minimal
        </p>
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => setOpenRevision(false)}
            className="min-h-[44px] rounded-[6px] border border-border-subtle px-4 text-sm font-semibold text-ink hover:bg-surface-subtle disabled:opacity-60"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              if (!activeKegiatan) return;
              const vCatatan = validateSafeText(catatanRevisi, 'Catatan revisi', {
                required: true,
                maxLen: 2000,
              });
              if (!vCatatan.ok) {
                setRevErr(vCatatan.error);
                toast.error(vCatatan.error);
                return;
              }
              if (vCatatan.value.length < 10) {
                const msg = 'Catatan revisi minimal 10 karakter.';
                setRevErr(msg);
                toast.error(msg);
                return;
              }
              setBusy(true);
              try {
                const err = await decideGate3('revisi', vCatatan.value, activeKegiatan.id);
                if (err) {
                  setRevErr(err);
                  toast.error(err);
                } else {
                  setOpenRevision(false);
                  setNotice(`Draf revisi v${latestVersion + 1} berhasil disusun.`);
                  toast.success(`Draf revisi v${latestVersion + 1} berhasil disusun.`);
                }
              } finally {
                setBusy(false);
              }
            }}
            className="min-h-[44px] rounded-[6px] bg-teal px-4 text-sm font-bold text-white hover:bg-teal-deep disabled:opacity-60"
          >
            {busy ? 'Menyusun...' : `Susun Versi v${latestVersion + 1}`}
          </button>
        </div>
      </Modal>
    </WorkspaceShell>
  );
};
