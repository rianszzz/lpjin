import React, { useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { WorkspaceShell } from '../app/WorkspaceShell';
import { useAppStore } from '../features/demo/demoStore';
import { formatRupiah } from '../lib/format';
import { Modal, StatePanel, StatusBadge } from '../components/Primitives';
import { IconCheck, IconDocument, IconLock } from '../components/Icons';

export const Gerbang3Page: React.FC = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { session, activeOrg, kegiatanList, posRAB, transaksiList, dokumenList, decideGate3 } = useAppStore();

  const keg = kegiatanList.find((k) => k.id === id) || kegiatanList[0];
  const isBendahara = session?.peran === 'bendahara';
  const isFinal = keg?.status === 'finalized';

  const [openRevision, setOpenRevision] = useState(false);
  const [revNote, setRevNote] = useState('');
  const [revErr, setRevErr] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const approvedTx = transaksiList.filter((t) => t.status_gerbang_1 === 'disetujui' || t.status_gerbang_1 === 'dikoreksi');
  const totalRealisasi = approvedTx.reduce((s, t) => s + t.total_nominal, 0);
  const saldoAkhir = (keg?.pagu_dana || 0) - totalRealisasi;

  const latestVersion = dokumenList.reduce((m, d) => Math.max(m, d.versi), 0);
  const latestDocs = dokumenList.filter((d) => d.versi === latestVersion);
  const canDownload = isFinal || isBendahara;

  const exportDemoCSV = () => {
    const header = 'Kode Pos,Nama Pos,Anggaran,Realisasi,Sisa';
    const lines = posRAB.map((r) => {
      const real = approvedTx.filter((t) => t.pos_rab_id === r.id).reduce((s, t) => s + t.total_nominal, 0);
      return `${r.kode_pos},"${r.nama_pos}",${r.total_anggaran},${real},${r.total_anggaran - real}`;
    });
    const blob = new Blob([[header, ...lines].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `buku-kas-${keg.id}-v${latestVersion || 1}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <WorkspaceShell>
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-ink">Gerbang 3: Pratinjau & Finalisasi Dokumen</h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Periksa Buku Kas Umum (.xlsx) dan draf LPJ (.docx) sebelum mengunci laporan menjadi FINAL.
          </p>
        </div>
        {latestVersion > 0 && (
          <StatusBadge
            tone={isFinal ? 'ok' : 'amber'}
            label={isFinal ? `FINAL v${latestVersion} (Terkunci)` : `DRAF v${latestVersion}`}
            icon={isFinal ? 'ok' : 'lock'}
          />
        )}
      </div>

      {latestVersion === 0 ? (
        <div className="mt-6">
          <StatePanel
            kind="empty"
            title="Dokumen belum dibuat"
            description="Selesaikan dan setujui Gerbang 2 terlebih dahulu agar sistem menyusun Buku Kas (.xlsx) dan draf LPJ (.docx)."
            actionLabel="Buka Gerbang 2"
            onAction={() => navigate(`/kegiatan/${keg.id}/gerbang-2`)}
          />
        </div>
      ) : (
        <>
          {!isBendahara && !isFinal && (
            <div className="mt-5 flex items-center gap-2.5 rounded-[8px] border border-amber/30 bg-amber-tint p-4 text-sm font-semibold text-amber-text">
              <IconLock className="h-4 w-4 shrink-0" />
              <span>Anda masuk sebagai Peninjau. Tautan unduh dokumen baru aktif setelah Bendahara memfinalisasi Gerbang 3.</span>
            </div>
          )}

          {/* Dua Panel Pratinjau: XLSX + DOCX (Design.md Bab 3.5) */}
          <div className="mt-6 grid gap-5 lg:grid-cols-12">
            {/* Panel Kiri: Pratinjau Buku Kas XLSX */}
            <section className="rounded-[8px] border border-border-subtle bg-surface p-5 lg:col-span-6">
              <div className="flex items-center justify-between gap-2 border-b border-border-subtle pb-3">
                <div className="flex items-center gap-2">
                  <IconDocument className="h-5 w-5 text-teal" />
                  <div>
                    <h2 className="text-base font-bold text-ink">Buku Kas Umum (.xlsx)</h2>
                    <p className="text-xs text-ink-muted">4 sheet berumus: Ringkasan, Buku Kas, Temuan, Jejak Audit</p>
                  </div>
                </div>
                {canDownload && (
                  <button
                    type="button"
                    onClick={exportDemoCSV}
                    className="min-h-[38px] rounded-[6px] border border-teal px-3 text-xs font-bold text-teal hover:bg-teal-tint"
                  >
                    Unduh {isFinal ? 'FINAL' : `DRAF v${latestVersion}`}
                  </button>
                )}
              </div>

              <div className="mt-4 grid grid-cols-3 gap-2 rounded-[6px] bg-surface-subtle p-3 text-xs">
                <div>
                  <div className="text-ink-muted">Pagu Dana</div>
                  <div className="mt-0.5 font-mono font-bold tabular-nums">{formatRupiah(keg.pagu_dana)}</div>
                </div>
                <div>
                  <div className="text-ink-muted">Realisasi</div>
                  <div className="mt-0.5 font-mono font-bold tabular-nums text-teal">{formatRupiah(totalRealisasi)}</div>
                </div>
                <div>
                  <div className="text-ink-muted">Saldo Akhir</div>
                  <div className="mt-0.5 font-mono font-bold tabular-nums">{formatRupiah(saldoAkhir)}</div>
                </div>
              </div>

              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-border-subtle bg-surface-subtle text-ink-secondary">
                    <tr>
                      <th className="px-2.5 py-2">Pos</th>
                      <th className="px-2.5 py-2 text-right">Anggaran</th>
                      <th className="px-2.5 py-2 text-right">Realisasi</th>
                      <th className="px-2.5 py-2 text-right">Sisa</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle/70">
                    {posRAB.map((r) => {
                      const real = approvedTx.filter((t) => t.pos_rab_id === r.id).reduce((s, t) => s + t.total_nominal, 0);
                      return (
                        <tr key={r.id}>
                          <td className="px-2.5 py-2 font-medium text-ink">
                            <span className="font-mono text-teal">{r.kode_pos}</span> {r.nama_pos}
                          </td>
                          <td className="px-2.5 py-2 text-right font-mono tabular-nums">{formatRupiah(r.total_anggaran)}</td>
                          <td className="px-2.5 py-2 text-right font-mono tabular-nums">{formatRupiah(real)}</td>
                          <td className="px-2.5 py-2 text-right font-mono font-bold tabular-nums">{formatRupiah(r.total_anggaran - real)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Panel Kanan: Pratinjau Draf LPJ DOCX */}
            <section className="rounded-[8px] border border-border-subtle bg-surface p-5 lg:col-span-6">
              <div className="flex items-center justify-between gap-2 border-b border-border-subtle pb-3">
                <div>
                  <h2 className="text-base font-bold text-ink">Pratinjau Draf LPJ (.docx)</h2>
                  <p className="text-xs text-ink-muted">Templat standar ormawa (Cover, BAB I–IV, Pengesahan, Lampiran)</p>
                </div>
                <StatusBadge tone={isFinal ? 'ok' : 'info'} label={`v${latestVersion}`} />
              </div>

              <article className="mt-4 space-y-3 rounded-[6px] border border-border-subtle bg-canvas p-4 text-sm leading-relaxed text-ink">
                <div className="border-b border-border-subtle pb-3 text-center">
                  <p className="font-mono text-[11px] uppercase tracking-wider text-ink-muted">
                    Laporan Pertanggungjawaban Keuangan
                  </p>
                  <h3 className="mt-1 text-base font-extrabold">{keg.nama}</h3>
                  <p className="text-xs text-ink-secondary">
                    {activeOrg.nama} • {activeOrg.institusi} ({keg.tanggal_mulai} s.d. {keg.tanggal_selesai})
                  </p>
                </div>

                <div>
                  <h4 className="font-bold text-teal">BAB I: Pendahuluan & Ringkasan</h4>
                  <p className="mt-1 text-xs text-ink-secondary">
                    Kegiatan {keg.nama} mengelola pagu dana sebesar {formatRupiah(keg.pagu_dana)} dengan total realisasi {formatRupiah(totalRealisasi)} dari {approvedTx.length} transaksi terverifikasi dan saldo akhir {formatRupiah(saldoAkhir)}.
                  </p>
                </div>

                <div>
                  <h4 className="font-bold text-teal">BAB IV: Lembar Pengesahan</h4>
                  <div className="mt-2 grid grid-cols-3 gap-2 text-center text-xs">
                    <div className="rounded-[4px] border border-border-subtle bg-surface p-2">
                      <div className="text-ink-muted">Ketua Pelaksana</div>
                      <div className="mt-4 font-bold">{keg.nama_ketua || '-'}</div>
                    </div>
                    <div className="rounded-[4px] border border-border-subtle bg-surface p-2">
                      <div className="text-ink-muted">Bendahara</div>
                      <div className="mt-4 font-bold">{keg.nama_bendahara || '-'}</div>
                    </div>
                    <div className="rounded-[4px] border border-border-subtle bg-surface p-2">
                      <div className="text-ink-muted">Pembina</div>
                      <div className="mt-4 font-bold">{keg.nama_pembina || '-'}</div>
                    </div>
                  </div>
                </div>
              </article>

              {latestDocs.some((d) => d.catatan_revisi) && (
                <p className="mt-3 rounded-[4px] bg-surface-subtle p-2.5 text-xs text-ink-secondary">
                  <strong>Catatan revisi v{latestVersion}:</strong> {latestDocs.find((d) => d.catatan_revisi)?.catatan_revisi}
                </p>
              )}
            </section>
          </div>

          {notice && (
            <div className="mt-4 flex items-center gap-2 rounded-[8px] bg-ok-bg px-4 py-3 text-sm font-semibold text-ok-text">
              <IconCheck className="h-4 w-4 shrink-0" />
              <span>{notice}</span>
            </div>
          )}

          {/* Sticky Decision Bar Gerbang 3 */}
          {isBendahara && !isFinal && (
            <div className="sticky bottom-3 mt-6 flex flex-col justify-between gap-3 rounded-[10px] border border-border-subtle bg-surface p-4 shadow-md sm:flex-row sm:items-center">
              <p className="text-sm font-semibold text-ink">
                Setelah difinalisasi, seluruh data kegiatan dan dokumen v{latestVersion} dikunci permanen.
              </p>
              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setRevNote('');
                    setRevErr(null);
                    setOpenRevision(true);
                  }}
                  className="min-h-[44px] rounded-[8px] border border-border-subtle px-4 text-sm font-bold text-ink hover:bg-surface-subtle"
                >
                  Minta Revisi
                </button>
                <button
                  type="button"
                  onClick={() => {
                    decideGate3('setuju');
                    setNotice(`Dokumen v${latestVersion} resmi dikunci sebagai FINAL dan siap diserahkan.`);
                  }}
                  className="min-h-[44px] rounded-[8px] bg-teal px-5 text-sm font-bold text-white hover:bg-teal-deep"
                >
                  Setujui dan Finalisasi
                </button>
              </div>
            </div>
          )}
        </>
      )}

      <Modal open={openRevision} title="Minta Revisi Dokumen" onClose={() => setOpenRevision(false)}>
        <p className="text-sm text-ink-secondary">
          Tuliskan bagian yang perlu diperbaiki (minimal 10 karakter). Sistem akan membuat versi baru (v{latestVersion + 1}) tanpa menghapus riwayat versi lama.
        </p>
        {revErr && <p className="mt-2 rounded-[6px] bg-danger-bg p-2 text-xs font-semibold text-danger-text">{revErr}</p>}
        <textarea
          rows={3}
          value={revNote}
          onChange={(e) => setRevNote(e.target.value)}
          placeholder="Contoh: Tambahkan penjelasan singkat mengenai penyesuaian harga konsumsi pada Bab I."
          className="mt-3 w-full rounded-[4px] border border-border-control p-3 text-sm"
        />
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={() => setOpenRevision(false)} className="min-h-[42px] rounded-[8px] border border-border-subtle px-4 text-sm font-semibold">Batal</button>
          <button
            type="button"
            onClick={() => {
              const err = decideGate3('revisi', revNote);
              if (err) {
                setRevErr(err);
              } else {
                setOpenRevision(false);
                setNotice(`Draf revisi v${latestVersion + 1} berhasil disusun.`);
              }
            }}
            className="min-h-[42px] rounded-[8px] bg-teal px-4 text-sm font-bold text-white hover:bg-teal-deep"
          >
            Susun Versi v{latestVersion + 1}
          </button>
        </div>
      </Modal>
    </WorkspaceShell>
  );
};
