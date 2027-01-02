import React, { useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { WorkspaceShell } from '../app/WorkspaceShell';
import { useAppStore } from '../features/demo/demoStore';
import { buildMailtoLink, buildWhatsAppLink, formatRupiah } from '../lib/format';
import { Modal, StatePanel } from '../components/Primitives';
import {
  IconAlert,
  IconCheck,
  IconCheckCircle,
  IconClock,
  IconEdit,
  IconInfo,
  IconLock,
  IconXCircle,
} from '../components/Icons';
import { useToast } from '../components/Toast';
import type { Klarifikasi, Temuan } from '../lib/types';

function decisionLabel(status: Temuan['status_gerbang_2']): string {
  const map: Record<Temuan['status_gerbang_2'], string> = {
    menunggu: 'Menunggu keputusan',
    diterima: 'Diterima',
    ditolak: 'Ditolak',
    dikoreksi: 'Dikoreksi',
  };
  return map[status];
}

function klarifikasiStatusLabel(status: Klarifikasi['status']): string {
  const map: Record<Klarifikasi['status'], string> = {
    draft_terkunci: 'Terkunci',
    siap_kirim: 'Siap dikirim',
    terkirim: 'Terkirim',
    selesai_terklarifikasi: 'Selesai',
    dilewati: 'Dilewati',
  };
  return map[status];
}

export const Gerbang2Page: React.FC = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const {
    session,
    kegiatanList,
    posRAB,
    transaksiList,
    temuanList,
    klarifikasiList,
    overridePosRAB,
    decideTemuan,
    approveGate2AndBuildDocs,
    updateKlarifikasiStatus,
  } = useAppStore();

  const activeKegiatan = kegiatanList.find((k) => k.id === id) || kegiatanList[0];
  const isBendahara = session?.peran === 'bendahara';
  const isFinal = activeKegiatan?.status === 'finalized';

  const [filter, setFilter] = useState<'semua' | 'kritis' | 'peringatan' | 'ambigu' | 'klarifikasi'>('semua');
  const [rejectModalId, setRejectModalId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectErr, setRejectErr] = useState<string | null>(null);
  const [gateErr, setGateErr] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const ambiguousTx = transaksiList.filter(
    (t) => (t.status_gerbang_1 === 'disetujui' || t.status_gerbang_1 === 'dikoreksi') && t.status_cocok_rab === 'ambigu',
  );
  const kritisPending = temuanList.filter((t) => t.keparahan === 'kritis' && t.status_gerbang_2 === 'menunggu').length;
  const visibleTemuan = temuanList.filter((t) => {
    if (filter === 'kritis') return t.keparahan === 'kritis';
    if (filter === 'peringatan') return t.keparahan === 'peringatan';
    return true;
  });

  const canCloseGate2 = isBendahara && !isFinal && kritisPending === 0 && ambiguousTx.length === 0;

  const isFilteredEmpty =
    (filter === 'kritis' && visibleTemuan.length === 0) ||
    (filter === 'peringatan' && visibleTemuan.length === 0) ||
    (filter === 'ambigu' && ambiguousTx.length === 0) ||
    (filter === 'klarifikasi' && klarifikasiList.length === 0);

  const emptyFilterCopy: Record<Exclude<typeof filter, 'semua'>, { title: string; desc: string }> = {
    kritis: {
      title: 'Tidak ada temuan kritis',
      desc: 'Saat ini tidak ada temuan dengan tingkat keparahan kritis pada kegiatan ini.',
    },
    peringatan: {
      title: 'Tidak ada temuan peringatan',
      desc: 'Saat ini tidak ada temuan peringatan yang perlu ditinjau.',
    },
    ambigu: {
      title: 'Tidak ada Pos RAB ambigu',
      desc: 'Seluruh transaksi yang disetujui sudah memiliki pemetaan Pos RAB yang jelas.',
    },
    klarifikasi: {
      title: 'Belum ada draf klarifikasi',
      desc: 'Belum ada pesan klarifikasi panitia yang perlu dikirim untuk kegiatan ini.',
    },
  };

  const handleCopyKlarifikasi = async (kl: Klarifikasi) => {
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error('Papan klip tidak tersedia pada peramban ini.');
      }
      await navigator.clipboard.writeText(kl.draf_pesan);
      const err = updateKlarifikasiStatus(kl.id, 'terkirim', 'copy', undefined, activeKegiatan?.id);
      if (err) {
        toast.error(err);
        return;
      }
      setCopiedId(kl.id);
      toast.success('Pesan klarifikasi disalin ke papan klip.');
    } catch {
      toast.error('Gagal menyalin pesan ke papan klip. Salin teks secara manual.');
    }
  };

  return (
    <WorkspaceShell pageTitle="Gerbang 2: Kepatuhan RAB">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-ink">Gerbang 2: Kepatuhan RAB & Klarifikasi</h1>
        <p className="mt-1 text-sm text-ink-secondary">
          Periksa temuan aturan bukti, tentukan pos RAB yang masih ambigu, dan tinjau draf pesan klarifikasi sebelum menyusun buku kas serta LPJ.
        </p>
      </div>

      {/* Filter ringkas */}
      <div className="mt-5 flex flex-wrap gap-2">
        {[
          { key: 'semua', label: `Semua (${temuanList.length})` },
          { key: 'kritis', label: `Kritis (${temuanList.filter((t) => t.keparahan === 'kritis').length})` },
          { key: 'peringatan', label: `Peringatan (${temuanList.filter((t) => t.keparahan === 'peringatan').length})` },
          { key: 'ambigu', label: `Pos Ambigu (${ambiguousTx.length})` },
          { key: 'klarifikasi', label: `Draf Klarifikasi (${klarifikasiList.length})` },
        ].map((f) => (
          <button
            key={f.key}
            type="button"
            onClick={() => setFilter(f.key as typeof filter)}
            className={`min-h-[44px] rounded-[6px] border px-3.5 text-xs font-bold tabular-nums transition-colors ${
              filter === f.key
                ? 'border-teal bg-teal text-white'
                : 'border-border-subtle bg-surface text-ink-secondary hover:bg-surface-subtle'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* Banner 0 Anomali (AUD-03) */}
      {filter === 'semua' && temuanList.length === 0 && ambiguousTx.length === 0 && (
        <div className="mt-5 flex items-center gap-3 rounded-[8px] border border-ok-text/20 bg-ok-bg p-4 text-sm font-semibold text-ok-text">
          <IconCheck className="h-5 w-5 shrink-0" />
          <span>Semua bukti patuh terhadap RAB dan aturan ormawa. Anda dapat langsung menyusun buku kas dan draf LPJ.</span>
        </div>
      )}

      {/* State kosong saat filter aktif tidak menemukan data */}
      {filter !== 'semua' && isFilteredEmpty && (
        <div className="mt-6">
          <StatePanel
            kind="empty"
            title={emptyFilterCopy[filter].title}
            description={emptyFilterCopy[filter].desc}
            actionLabel="Tampilkan semua"
            onAction={() => setFilter('semua')}
          />
        </div>
      )}

      {/* Pemetaan Pos RAB Ambigu (AUD-02) */}
      {(filter === 'semua' || filter === 'ambigu') && ambiguousTx.length > 0 && (
        <section className="mt-6 space-y-3">
          <h2 className="text-base font-bold text-ink">
            Pemetaan Pos RAB Ambigu ({ambiguousTx.length})
          </h2>
          {ambiguousTx.map((tx) => (
            <div
              key={tx.id}
              className="flex flex-col justify-between gap-4 rounded-[8px] border border-danger/25 bg-surface p-4 sm:flex-row sm:items-center"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    title="Pos RAB ambigu, perlu dipilih bendahara"
                    aria-label="Pos RAB ambigu"
                    className="inline-flex items-center text-danger"
                  >
                    <IconAlert className="h-4 w-4 shrink-0" />
                  </span>
                  <span className="text-xs font-bold text-ink tabular-nums">{tx.kode_bukti}</span>
                  <span className="text-ink-muted" aria-hidden="true">·</span>
                  <span className="text-xs font-bold text-ink tabular-nums">{formatRupiah(tx.total_nominal)}</span>
                </div>
                <p className="mt-1 text-sm font-semibold text-ink">{tx.uraian}</p>
                <p className="text-xs text-ink-secondary">{tx.alasan_cocok_rab}</p>
              </div>
              <div className="w-full sm:w-auto sm:shrink-0">
                <label htmlFor={`pos-${tx.id}`} className="sr-only">
                  Pilih Pos RAB untuk {tx.kode_bukti}
                </label>
                <select
                  id={`pos-${tx.id}`}
                  aria-label={`Pilih Pos RAB untuk ${tx.kode_bukti}`}
                  disabled={!isBendahara || isFinal}
                  defaultValue=""
                  onChange={(e) => {
                    if (e.target.value === '__outside__') {
                      overridePosRAB(tx.id, null);
                      toast.success(`${tx.kode_bukti} ditandai di luar Pos RAB.`);
                    } else if (e.target.value) {
                      const chosen = posRAB.find((r) => r.id === e.target.value);
                      overridePosRAB(tx.id, e.target.value);
                      toast.success(
                        chosen
                          ? `${tx.kode_bukti} dipetakan ke ${chosen.kode_pos} (${chosen.nama_pos}).`
                          : 'Pemetaan Pos RAB berhasil disimpan.',
                      );
                    }
                  }}
                  className="min-h-[44px] w-full max-w-full rounded-[6px] border border-border-control bg-surface px-3 text-sm font-semibold text-ink sm:w-auto"
                >
                  <option value="" disabled>
                    Pilih Pos RAB...
                  </option>
                  {posRAB.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.kode_pos}: {r.nama_pos} ({formatRupiah(r.harga_satuan)})
                    </option>
                  ))}
                  <option value="__outside__">Tandai di luar Pos RAB</option>
                </select>
              </div>
            </div>
          ))}
        </section>
      )}

      {/* Daftar Temuan Kepatuhan */}
      {(filter === 'semua' || filter === 'kritis' || filter === 'peringatan') && visibleTemuan.length > 0 && (
        <section className="mt-6 space-y-3">
          <h2 className="text-base font-bold text-ink">Daftar Temuan Kepatuhan</h2>
          {visibleTemuan.map((tm) => {
            const severityTitle =
              tm.keparahan === 'kritis' ? 'Kritis' : tm.keparahan === 'peringatan' ? 'Peringatan' : 'Informasi';
            const decisionTitle = decisionLabel(tm.status_gerbang_2);

            return (
              <div key={tm.id} className="rounded-[8px] border border-border-subtle bg-surface p-5">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <span
                      title={severityTitle}
                      aria-label={severityTitle}
                      className={`inline-flex items-center ${
                        tm.keparahan === 'info' ? 'text-info-text' : 'text-danger'
                      }`}
                    >
                      {tm.keparahan === 'info' ? (
                        <IconInfo className="h-4 w-4 shrink-0" />
                      ) : (
                        <IconAlert className="h-4 w-4 shrink-0" />
                      )}
                    </span>
                    <span className="text-xs font-semibold text-ink-secondary tabular-nums">
                      {tm.kode_bukti} · Aturan {tm.kode_aturan}
                    </span>
                  </div>

                  <span
                    title={decisionTitle}
                    aria-label={decisionTitle}
                    className={`inline-flex items-center ${
                      tm.status_gerbang_2 === 'diterima'
                        ? 'text-ok-text'
                        : tm.status_gerbang_2 === 'ditolak'
                          ? 'text-danger'
                          : tm.status_gerbang_2 === 'dikoreksi'
                            ? 'text-teal'
                            : 'text-ink-muted'
                    }`}
                  >
                    {tm.status_gerbang_2 === 'diterima' && <IconCheckCircle className="h-4 w-4 shrink-0" />}
                    {tm.status_gerbang_2 === 'ditolak' && <IconXCircle className="h-4 w-4 shrink-0" />}
                    {tm.status_gerbang_2 === 'dikoreksi' && <IconEdit className="h-4 w-4 shrink-0" />}
                    {tm.status_gerbang_2 === 'menunggu' && <IconClock className="h-4 w-4 shrink-0" />}
                  </span>
                </div>

                <p className="mt-3 text-sm font-semibold text-ink">{tm.penjelasan}</p>
                <p className="mt-1 text-xs text-ink-secondary">Saran: {tm.saran_tindak_lanjut}</p>
                {tm.alasan_keputusan && (
                  <p className="mt-2 rounded-[6px] bg-surface-subtle px-3 py-2 text-xs text-ink">
                    <strong>Alasan bendahara:</strong> {tm.alasan_keputusan}
                  </p>
                )}

                {isBendahara && !isFinal && (
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const err = decideTemuan(tm.id, 'diterima');
                        if (err) toast.error(err);
                        else toast.success(`Temuan ${tm.kode_aturan} (${tm.kode_bukti}) diterima.`);
                      }}
                      className="min-h-[44px] rounded-[6px] bg-teal px-4 text-xs font-bold text-white hover:bg-teal-deep"
                    >
                      Terima Temuan
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRejectModalId(tm.id);
                        setRejectReason('');
                        setRejectErr(null);
                      }}
                      className="min-h-[44px] rounded-[6px] border border-border-subtle px-4 text-xs font-bold text-ink hover:bg-surface-subtle"
                    >
                      Tolak (Wajib Alasan)
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate(`/kegiatan/${activeKegiatan.id}/gerbang-1?bukti=${tm.kode_bukti}`)}
                      className="min-h-[44px] rounded-[6px] border border-border-subtle px-4 text-xs font-semibold text-ink-secondary hover:bg-surface-subtle"
                    >
                      Koreksi Data
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </section>
      )}

      {/* Panel Draf Klarifikasi (Terkunci hingga Gerbang 2 disetujui: AUD-04 / SEC-08) */}
      {(filter === 'semua' || filter === 'klarifikasi') && klarifikasiList.length > 0 && (
        <section className="mt-6 space-y-3">
          <h2 className="text-base font-bold text-ink">Draf Pesan Klarifikasi ke Panitia</h2>
          {klarifikasiList.map((kl) => {
            const locked = kl.status === 'draft_terkunci';
            const isDemoContact = Boolean(kl.email_panitia?.endsWith('.local'));
            const waHref = buildWhatsAppLink(kl.kontak_wa, kl.draf_pesan);
            const mailHref = buildMailtoLink(kl.email_panitia, kl.subjek_email, kl.draf_pesan);

            return (
              <div key={kl.id} className="rounded-[8px] border border-border-subtle bg-surface p-5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-ink">{kl.subjek_email}</h3>
                    <p className="text-xs text-ink-muted">
                      Tujuan: {kl.nama_panitia || 'Panitia'} ({kl.kontak_wa || '-'})
                    </p>
                  </div>
                  <span
                    title={klarifikasiStatusLabel(kl.status)}
                    aria-label={klarifikasiStatusLabel(kl.status)}
                    className={`inline-flex items-center ${locked ? 'text-danger' : 'text-ok-text'}`}
                  >
                    {locked ? <IconLock className="h-4 w-4 shrink-0" /> : <IconCheckCircle className="h-4 w-4 shrink-0" />}
                  </span>
                </div>

                <p className="mt-3 whitespace-pre-line rounded-[6px] border border-border-subtle bg-canvas p-3.5 text-sm leading-relaxed text-ink">
                  {kl.draf_pesan}
                </p>

                <div className="mt-4 flex flex-wrap items-center gap-2">
                  {locked ? (
                    <span className="inline-flex min-h-[44px] items-center gap-2 rounded-[6px] bg-surface-subtle px-4 text-xs font-semibold text-ink-muted">
                      <IconLock className="h-3.5 w-3.5 shrink-0" />
                      Tombol Salin, WhatsApp, dan Email terbuka otomatis setelah Gerbang 2 disetujui.
                    </span>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => void handleCopyKlarifikasi(kl)}
                        className="min-h-[44px] rounded-[6px] bg-teal px-4 text-xs font-bold text-white hover:bg-teal-deep"
                      >
                        {copiedId === kl.id ? 'Pesan Disalin' : 'Salin Pesan'}
                      </button>

                      {waHref &&
                        (isDemoContact ? (
                          <button
                            type="button"
                            onClick={() => {
                              const err = updateKlarifikasiStatus(kl.id, 'terkirim', 'whatsapp', undefined, activeKegiatan?.id);
                              if (err) toast.error(err);
                              else toast.success('Simulasi pengiriman dicatat (kontak demo tidak dikirim keluar).');
                            }}
                            className="inline-flex min-h-[44px] items-center rounded-[6px] border border-teal px-4 text-xs font-bold text-teal hover:bg-teal-tint"
                          >
                            Kirim via WhatsApp
                          </button>
                        ) : (
                          <a
                            href={waHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => {
                              const err = updateKlarifikasiStatus(kl.id, 'terkirim', 'whatsapp', undefined, activeKegiatan?.id);
                              if (err) toast.error(err);
                              else toast.success('WhatsApp dibuka dan status pengiriman dicatat.');
                            }}
                            className="inline-flex min-h-[44px] items-center rounded-[6px] border border-teal px-4 text-xs font-bold text-teal hover:bg-teal-tint"
                          >
                            Kirim via WhatsApp
                          </a>
                        ))}

                      {mailHref &&
                        (isDemoContact ? (
                          <button
                            type="button"
                            onClick={() => {
                              const err = updateKlarifikasiStatus(kl.id, 'terkirim', 'email', undefined, activeKegiatan?.id);
                              if (err) toast.error(err);
                              else toast.success('Simulasi pengiriman dicatat (kontak demo tidak dikirim keluar).');
                            }}
                            className="inline-flex min-h-[44px] items-center rounded-[6px] border border-border-subtle px-4 text-xs font-bold text-ink hover:bg-surface-subtle"
                          >
                            Kirim via Email
                          </button>
                        ) : (
                          <a
                            href={mailHref}
                            onClick={() => {
                              const err = updateKlarifikasiStatus(kl.id, 'terkirim', 'email', undefined, activeKegiatan?.id);
                              if (err) toast.error(err);
                              else toast.success('Aplikasi email dibuka dan status pengiriman dicatat.');
                            }}
                            className="inline-flex min-h-[44px] items-center rounded-[6px] border border-border-subtle px-4 text-xs font-bold text-ink hover:bg-surface-subtle"
                          >
                            Kirim via Email
                          </a>
                        ))}
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </section>
      )}

      {gateErr && (
        <p role="alert" className="mt-4 rounded-[6px] border border-danger/25 bg-danger-bg px-4 py-2.5 text-sm font-semibold text-danger-text">
          {gateErr}
        </p>
      )}

      {/* Bilah Aksi Gerbang 2 */}
      <div className="lpj-sticky-bar mt-6 flex flex-col justify-between gap-3 rounded-[8px] border border-border-subtle bg-surface p-4 sm:flex-row sm:items-center md:sticky md:bottom-3 md:z-20">
        <div className="text-sm text-ink">
          {kritisPending > 0 || ambiguousTx.length > 0 ? (
            <span className="font-semibold text-danger-text">
              Gerbang 2 terkunci: {kritisPending} temuan kritis menunggu, {ambiguousTx.length} Pos RAB ambigu.
            </span>
          ) : (
            <span className="font-semibold text-ok-text">
              Semua temuan kritis dan pos ambigu sudah selesai. Siap menyusun buku kas (.xlsx) dan draf LPJ (.docx).
            </span>
          )}
        </div>
        <button
          type="button"
          disabled={!canCloseGate2}
          onClick={() => {
            const err = approveGate2AndBuildDocs(activeKegiatan?.id);
            if (err) {
              setGateErr(err);
              toast.error(err);
            } else {
              setGateErr(null);
              toast.success('Gerbang 2 disetujui. Buku kas dan draf LPJ berhasil disusun.');
              navigate(`/kegiatan/${activeKegiatan.id}/gerbang-3`);
            }
          }}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[6px] bg-teal px-5 text-sm font-bold text-white hover:bg-teal-deep disabled:cursor-not-allowed disabled:opacity-50"
        >
          {!canCloseGate2 && <IconLock className="h-4 w-4" />}
          <span>Setujui Gerbang 2 & Susun Dokumen</span>
        </button>
      </div>

      {/* Modal Tolak Temuan (Wajib alasan minimal 10 karakter) */}
      <Modal open={rejectModalId !== null} title="Alasan Penolakan Temuan" onClose={() => setRejectModalId(null)}>
        <p className="text-sm text-ink-secondary">
          Setiap penolakan temuan dicatat pada Jejak Audit. Tuliskan alasan minimal 10 karakter.
        </p>
        {rejectErr && (
          <p role="alert" className="mt-2 rounded-[6px] border border-danger/25 bg-danger-bg p-2.5 text-xs font-semibold text-danger-text">
            {rejectErr}
          </p>
        )}
        <label htmlFor="reject-reason-textarea" className="mt-3 block text-xs font-bold text-ink">
          Alasan penolakan
        </label>
        <textarea
          id="reject-reason-textarea"
          rows={3}
          value={rejectReason}
          onChange={(e) => setRejectReason(e.target.value)}
          placeholder="Contoh: Selisih Rp5.000/kotak telah disetujui ketua pelaksana karena kenaikan harga bahan."
          className="mt-1.5 w-full rounded-[6px] border border-border-control bg-surface p-3 text-sm"
        />
        <p className="mt-1.5 text-xs text-ink-muted tabular-nums">
          {rejectReason.trim().length}/10 karakter minimal
        </p>
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setRejectModalId(null)}
            className="min-h-[44px] rounded-[6px] border border-border-subtle px-4 text-sm font-semibold text-ink hover:bg-surface-subtle"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={() => {
              if (!rejectModalId) return;
              const err = decideTemuan(rejectModalId, 'ditolak', rejectReason);
              if (err) {
                setRejectErr(err);
                toast.error(err);
              } else {
                setRejectModalId(null);
                toast.success('Penolakan temuan dicatat pada Jejak Audit.');
              }
            }}
            className="min-h-[44px] rounded-[6px] bg-danger px-4 text-sm font-bold text-white"
          >
            Simpan Penolakan
          </button>
        </div>
      </Modal>
    </WorkspaceShell>
  );
};
