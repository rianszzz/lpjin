import React, { useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { WorkspaceShell } from '../app/WorkspaceShell';
import { useAppStore } from '../features/demo/demoStore';
import { buildMailtoLink, buildWhatsAppLink, formatRupiah } from '../lib/format';
import { Modal, StatusBadge } from '../components/Primitives';
import { IconCheck, IconLock } from '../components/Icons';

export const Gerbang2Page: React.FC = () => {
  const { id } = useParams();
  const navigate = useNavigate();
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

  const keg = kegiatanList.find((k) => k.id === id) || kegiatanList[0];
  const isBendahara = session?.peran === 'bendahara';
  const isFinal = keg?.status === 'finalized';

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

  return (
    <WorkspaceShell>
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-ink">Gerbang 2: Kepatuhan RAB & Draf Klarifikasi</h1>
        <p className="mt-1 text-sm text-ink-secondary">
          Tinjau temuan aturan R-01 s.d. R-09, petakan transaksi berstatus Pos Ambigu, dan putuskan draf klarifikasi sebelum menyusun buku kas serta LPJ.
        </p>
      </div>

      {/* Filter Ringkas (Design.md Bab 3.4) */}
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
            className={`min-h-[40px] rounded-[8px] border px-3.5 text-xs font-bold ${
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
      {temuanList.length === 0 && ambiguousTx.length === 0 && (
        <div className="mt-5 flex items-center gap-3 rounded-[8px] border border-ok-text/20 bg-ok-bg p-4 text-sm font-semibold text-ok-text">
          <IconCheck className="h-5 w-5 shrink-0" />
          <span>Semua bukti patuh terhadap RAB dan aturan ormawa. Anda dapat langsung menyusun buku kas dan draf LPJ.</span>
        </div>
      )}

      {/* Pemetaan Pos RAB Ambigu (AUD-02) */}
      {(filter === 'semua' || filter === 'ambigu') && ambiguousTx.length > 0 && (
        <section className="mt-6 space-y-3">
          <h2 className="text-sm font-bold uppercase tracking-wide text-amber-text">
            Pemetaan Pos RAB Ambigu ({ambiguousTx.length})
          </h2>
          {ambiguousTx.map((tx) => (
            <div key={tx.id} className="flex flex-col justify-between gap-4 rounded-[8px] border border-amber/30 bg-amber-tint/40 p-4 sm:flex-row sm:items-center">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-bold text-ink">{tx.kode_bukti}</span>
                  <StatusBadge tone="amber" label="Pos Ambigu" icon="alert" />
                  <span className="font-mono text-xs font-bold tabular-nums">{formatRupiah(tx.total_nominal)}</span>
                </div>
                <p className="mt-1 text-sm font-semibold text-ink">{tx.uraian}</p>
                <p className="text-xs text-ink-secondary">{tx.alasan_cocok_rab}</p>
              </div>
              <div className="flex items-center gap-2">
                <label htmlFor={`pos-${tx.id}`} className="sr-only">Pilih Pos RAB</label>
                <select
                  id={`pos-${tx.id}`}
                  disabled={!isBendahara || isFinal}
                  defaultValue=""
                  onChange={(e) => {
                    if (e.target.value === '__outside__') overridePosRAB(tx.id, null);
                    else if (e.target.value) overridePosRAB(tx.id, e.target.value);
                  }}
                  className="min-h-[44px] rounded-[6px] border border-border-control bg-surface px-3 text-sm font-semibold text-ink"
                >
                  <option value="" disabled>Pilih Pos RAB...</option>
                  {posRAB.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.kode_pos}: {r.nama_pos} ({formatRupiah(r.harga_satuan)})
                    </option>
                  ))}
                  <option value="__outside__">Tandai Di Luar Pos RAB</option>
                </select>
              </div>
            </div>
          ))}
        </section>
      )}

      {/* Daftar Temuan Kepatuhan */}
      {(filter === 'semua' || filter === 'kritis' || filter === 'peringatan') && visibleTemuan.length > 0 && (
        <section className="mt-6 space-y-3">
          <h2 className="text-sm font-bold uppercase tracking-wide text-ink-muted">Daftar Temuan Kepatuhan</h2>
          {visibleTemuan.map((tm) => (
            <div key={tm.id} className="rounded-[8px] border border-border-subtle bg-surface p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-bold text-ink">{tm.kode_bukti}</span>
                  <span className="rounded-[4px] bg-surface-subtle px-2 py-0.5 font-mono text-xs font-bold text-ink">
                    {tm.kode_aturan}
                  </span>
                  <StatusBadge
                    tone={tm.keparahan === 'kritis' ? 'danger' : tm.keparahan === 'peringatan' ? 'amber' : 'info'}
                    label={tm.keparahan === 'kritis' ? 'Kritis' : tm.keparahan === 'peringatan' ? 'Peringatan' : 'Info'}
                    icon="alert"
                  />
                </div>
                <StatusBadge
                  tone={tm.status_gerbang_2 === 'menunggu' ? 'neutral' : 'ok'}
                  label={`Keputusan: ${tm.status_gerbang_2}`}
                  icon={tm.status_gerbang_2 === 'menunggu' ? 'none' : 'ok'}
                />
              </div>

              <p className="mt-3 text-sm font-semibold text-ink">{tm.penjelasan}</p>
              <p className="mt-1 text-xs text-ink-secondary">Saran: {tm.saran_tindak_lanjut}</p>
              {tm.alasan_keputusan && (
                <p className="mt-2 rounded-[4px] bg-surface-subtle px-3 py-1.5 text-xs text-ink">
                  <strong>Alasan Bendahara:</strong> {tm.alasan_keputusan}
                </p>
              )}

              {isBendahara && !isFinal && (
                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => decideTemuan(tm.id, 'diterima')}
                    className="min-h-[40px] rounded-[8px] bg-teal px-4 text-xs font-bold text-white hover:bg-teal-deep"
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
                    className="min-h-[40px] rounded-[8px] border border-border-subtle px-4 text-xs font-bold text-ink hover:bg-surface-subtle"
                  >
                    Tolak (Wajib Alasan)
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate(`/kegiatan/${keg.id}/gerbang-1?bukti=${tm.kode_bukti}`)}
                    className="min-h-[40px] rounded-[8px] border border-border-subtle px-4 text-xs font-semibold text-ink-secondary hover:bg-surface-subtle"
                  >
                    Koreksi Data
                  </button>
                </div>
              )}
            </div>
          ))}
        </section>
      )}

      {/* Panel Draf Klarifikasi (Terkunci hingga Gerbang 2 disetujui — AUD-04 / SEC-08) */}
      {(filter === 'semua' || filter === 'klarifikasi') && klarifikasiList.length > 0 && (
        <section className="mt-6 space-y-3">
          <h2 className="text-sm font-bold uppercase tracking-wide text-ink-muted">Draf Pesan Klarifikasi ke Panitia</h2>
          {klarifikasiList.map((kl) => {
            const locked = kl.status === 'draft_terkunci';
            const waHref = buildWhatsAppLink(kl.kontak_wa, kl.draf_pesan);
            const mailHref = buildMailtoLink(kl.email_panitia, kl.subjek_email, kl.draf_pesan);
            return (
              <div key={kl.id} className="rounded-[8px] border border-border-subtle bg-surface p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-ink">{kl.subjek_email}</h3>
                    <p className="text-xs text-ink-muted">
                      Tujuan: {kl.nama_panitia || 'Panitia'} ({kl.kontak_wa || '-'})
                    </p>
                  </div>
                  <StatusBadge
                    tone={locked ? 'amber' : 'ok'}
                    label={locked ? 'Terkunci hingga Gerbang 2 disetujui' : `Status: ${kl.status}`}
                    icon={locked ? 'lock' : 'ok'}
                  />
                </div>

                <p className="mt-3 whitespace-pre-line rounded-[6px] border border-border-subtle bg-canvas p-3.5 text-sm leading-relaxed text-ink">
                  {kl.draf_pesan}
                </p>

                <div className="mt-4 flex flex-wrap items-center gap-2">
                  {locked ? (
                    <span className="inline-flex min-h-[40px] items-center gap-2 rounded-[8px] bg-surface-subtle px-4 text-xs font-semibold text-ink-muted">
                      <IconLock className="h-3.5 w-3.5" />
                      Tombol Salin, WhatsApp, dan Email terbuka otomatis setelah Gerbang 2 disetujui.
                    </span>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(kl.draf_pesan);
                          updateKlarifikasiStatus(kl.id, 'terkirim', 'copy');
                          setCopiedId(kl.id);
                        }}
                        className="min-h-[42px] rounded-[8px] bg-teal px-4 text-xs font-bold text-white hover:bg-teal-deep"
                      >
                        {copiedId === kl.id ? 'Pesan Disalin' : 'Salin Pesan'}
                      </button>
                      {waHref && (
                        <a
                          href={waHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => updateKlarifikasiStatus(kl.id, 'terkirim', 'whatsapp')}
                          className="inline-flex min-h-[42px] items-center rounded-[8px] border border-teal px-4 text-xs font-bold text-teal hover:bg-teal-tint"
                        >
                          Buka WhatsApp
                        </a>
                      )}
                      {mailHref && (
                        <a
                          href={mailHref}
                          onClick={() => updateKlarifikasiStatus(kl.id, 'terkirim', 'email')}
                          className="inline-flex min-h-[42px] items-center rounded-[8px] border border-border-subtle px-4 text-xs font-bold text-ink hover:bg-surface-subtle"
                        >
                          Buka Email
                        </a>
                      )}
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </section>
      )}

      {gateErr && <p role="alert" className="mt-4 rounded-[8px] bg-danger-bg px-4 py-2.5 text-sm font-semibold text-danger-text">{gateErr}</p>}

      {/* Sticky Action Bar Gerbang 2 */}
      <div className="sticky bottom-3 mt-6 flex flex-col justify-between gap-3 rounded-[10px] border border-border-subtle bg-surface p-4 shadow-md sm:flex-row sm:items-center">
        <div className="text-sm text-ink">
          {kritisPending > 0 || ambiguousTx.length > 0 ? (
            <span className="font-semibold text-amber-text">
              Gerbang 2 terkunci: {kritisPending} temuan kritis menunggu, {ambiguousTx.length} Pos RAB ambigu.
            </span>
          ) : (
            <span className="font-semibold text-ok-text">
              Prasyarat Gerbang 2 terpenuhi. Siap menyusun buku kas XLSX & draf LPJ DOCX.
            </span>
          )}
        </div>
        <button
          type="button"
          disabled={!canCloseGate2}
          onClick={() => {
            const err = approveGate2AndBuildDocs();
            if (err) {
              setGateErr(err);
            } else {
              navigate(`/kegiatan/${keg.id}/gerbang-3`);
            }
          }}
          className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-[8px] bg-teal px-5 text-sm font-bold text-white hover:bg-teal-deep disabled:cursor-not-allowed disabled:opacity-50"
        >
          {!canCloseGate2 && <IconLock className="h-4 w-4" />}
          <span>Setujui Gerbang 2 & Susun Dokumen</span>
        </button>
      </div>

      {/* Modal Tolak Temuan (Wajib alasan >= 10 karakter) */}
      <Modal open={rejectModalId !== null} title="Alasan Penolakan Temuan" onClose={() => setRejectModalId(null)}>
        <p className="text-sm text-ink-secondary">
          Setiap penolakan temuan dicatat pada Jejak Audit. Tuliskan alasan tertulis minimal 10 karakter.
        </p>
        {rejectErr && <p className="mt-2 rounded-[6px] bg-danger-bg p-2 text-xs font-semibold text-danger-text">{rejectErr}</p>}
        <textarea
          rows={3}
          value={rejectReason}
          onChange={(e) => setRejectReason(e.target.value)}
          placeholder="Contoh: Selisih Rp5.000/box telah disetujui Ketua Pelaksana karena kenaikan harga bahan."
          className="mt-3 w-full rounded-[4px] border border-border-control p-3 text-sm"
        />
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={() => setRejectModalId(null)} className="min-h-[42px] rounded-[8px] border border-border-subtle px-4 text-sm font-semibold">Batal</button>
          <button
            type="button"
            onClick={() => {
              if (!rejectModalId) return;
              const err = decideTemuan(rejectModalId, 'ditolak', rejectReason);
              if (err) {
                setRejectErr(err);
              } else {
                setRejectModalId(null);
              }
            }}
            className="min-h-[42px] rounded-[8px] bg-danger px-4 text-sm font-bold text-white"
          >
            Simpan Penolakan
          </button>
        </div>
      </Modal>
    </WorkspaceShell>
  );
};
