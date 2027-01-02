import React, { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { BrandLogo, IconArrowLeft, IconCheck, IconLock } from '../components/Icons';
import { StatusBadge } from '../components/Primitives';

type Stage = 'unit' | 'cap' | 'edit' | 'ask' | 'move' | 'fixed' | 'accepted' | 'moved' | 'done' | 'draft';

export const SimulasiRABPage: React.FC = () => {
  const [params] = useSearchParams();
  const initial: Stage = params.get('tab') === 'cap' ? 'cap' : 'unit';
  const [stage, setStage] = useState<Stage>(initial);

  const isUnit = ['unit', 'edit', 'ask', 'fixed', 'accepted', 'draft'].includes(stage);
  const isFirst = stage === 'unit' || stage === 'cap';
  const isReview = stage === 'fixed' || stage === 'accepted' || stage === 'moved';
  const isEnd = stage === 'done' || stage === 'draft';
  const isOk = stage === 'fixed' || stage === 'moved';

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <header className="border-b border-border-subtle bg-surface">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-5 py-4 sm:px-8">
          <Link to="/" className="rounded-[6px] py-1">
            <BrandLogo />
          </Link>
          <div className="flex items-center gap-2">
            <Link
              to="/skenario"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[8px] border border-border-subtle bg-surface px-4 text-sm font-semibold text-ink hover:bg-surface-subtle"
            >
              <IconArrowLeft className="h-4 w-4" />
              <span>Uji kendala</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-5 py-10 sm:px-8">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <h1 className="text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">Simulasi RAB</h1>
            {!isEnd && (
              <p className="mt-1 font-mono text-sm text-ink-muted">Gerbang 2 / Pos konsumsi</p>
            )}
          </div>

          {isFirst && (
            <div className="inline-flex rounded-[12px] bg-[#E6EBEA] p-1">
              <button
                type="button"
                onClick={() => setStage('unit')}
                className={`min-h-[44px] rounded-[9px] px-5 text-sm font-bold transition-colors ${
                  stage === 'unit' ? 'bg-teal text-white' : 'text-ink hover:bg-white/60'
                }`}
              >
                Harga satuan
              </button>
              <button
                type="button"
                onClick={() => setStage('cap')}
                className={`min-h-[44px] rounded-[9px] px-5 text-sm font-bold transition-colors ${
                  stage === 'cap' ? 'bg-teal text-white' : 'text-ink hover:bg-white/60'
                }`}
              >
                Pagu pos
              </button>
            </div>
          )}
        </div>

        {isEnd ? (
          <div className="mx-auto mt-8 max-w-3xl rounded-[16px] border border-border-subtle bg-surface p-6 sm:p-10">
            <StatusBadge tone="ok" label="Gerbang 2 disetujui" icon="ok" />
            <h2 className="mt-4 text-2xl font-extrabold text-ink sm:text-3xl">
              {stage === 'draft' ? 'Draf klarifikasi' : 'Pemeriksaan selesai'}
            </h2>
            <p className="mt-1 font-mono text-sm text-ink-muted">
              {stage === 'draft' ? 'BKT-018 / Dapur Rasa' : 'Tidak ada temuan kritis yang tertunda.'}
            </p>

            <div className="mt-5 rounded-[12px] bg-teal-tint p-5 text-base leading-relaxed text-teal-deep">
              {stage === 'draft'
                ? 'Halo, harga konsumsi di nota Rp30.000 per kotak, sedangkan RAB mencantumkan Rp25.000. Bisa kirim rincian pembelian 10 kotak dan alasan selisihnya?'
                : 'Bendahara sudah menyetujui hasil pemeriksaan anggaran. Transaksi yang disetujui kini dapat masuk ke buku kas dan LPJ.'}
            </div>

            <p className="mt-3 text-xs text-ink-muted">
              {stage === 'draft' ? 'Simulasi ini tidak mengirim pesan.' : 'Simulasi ini menggunakan data contoh terpisah.'}
            </p>

            <div className="mt-6 flex flex-wrap gap-3">
              <Link
                to="/skenario"
                className="inline-flex min-h-[46px] items-center justify-center rounded-[8px] bg-teal px-6 text-sm font-bold text-white hover:bg-teal-deep"
              >
                Pilih skenario
              </Link>
              <button
                type="button"
                onClick={() => setStage(stage === 'draft' ? 'cap' : 'unit')}
                className="inline-flex min-h-[46px] items-center justify-center rounded-[8px] border border-border-subtle px-6 text-sm font-bold text-ink hover:bg-surface-subtle"
              >
                {stage === 'draft' ? 'Uji pagu pos (R-03)' : 'Uji harga satuan (R-02)'}
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-8 grid gap-6 lg:grid-cols-12">
            {/* Panel Kiri: Rincian Temuan */}
            <div className="rounded-[16px] border border-border-subtle bg-surface p-6 sm:p-8 lg:col-span-7">
              <div className="flex items-center justify-between gap-2">
                <StatusBadge
                  tone={isReview ? 'ok' : isUnit ? 'amber' : 'danger'}
                  label={isReview ? (stage === 'accepted' ? 'Ditinjau' : 'Sesuai') : isUnit ? 'Peringatan' : 'Kritis'}
                  icon={isReview ? 'ok' : 'alert'}
                />
                <span className="font-mono text-xs font-semibold text-ink-muted">
                  {isUnit ? 'R-02 / BKT-018' : 'R-03 / P-01'}
                </span>
              </div>

              <h2 className="mt-4 text-2xl font-extrabold text-ink sm:text-3xl">
                {isUnit
                  ? stage === 'fixed'
                    ? 'Nominal dikoreksi'
                    : 'Harga satuan di atas RAB'
                  : stage === 'moved'
                    ? 'Pagu sudah sesuai'
                    : 'Belanja melebihi pagu'}
              </h2>

              <div className="mt-6 space-y-3 text-base">
                <div className="flex items-center justify-between border-b border-border-subtle/60 pb-3">
                  <span className="text-ink-secondary">{isUnit ? 'Harga dalam RAB' : 'Pagu konsumsi'}</span>
                  <span className="font-mono text-lg font-bold tabular-nums text-ink">
                    {isUnit ? 'Rp25.000' : 'Rp1.000.000'}
                  </span>
                </div>
                <div className="flex items-center justify-between pb-1">
                  <span className="text-ink-secondary">
                    {isUnit
                      ? stage === 'fixed'
                        ? 'Harga terkoreksi'
                        : 'Harga tercatat'
                      : stage === 'moved'
                        ? 'Realisasi baru'
                        : 'Total realisasi'}
                  </span>
                  <span className="font-mono text-lg font-bold tabular-nums text-ink">
                    {isUnit
                      ? stage === 'fixed'
                        ? 'Rp25.000'
                        : 'Rp30.000'
                      : stage === 'moved'
                        ? 'Rp1.000.000'
                        : 'Rp1.250.000'}
                  </span>
                </div>
              </div>

              <div
                className={`mt-6 flex items-center justify-between rounded-[12px] px-5 py-4 font-bold ${
                  isOk
                    ? 'bg-teal-tint text-teal-deep'
                    : isUnit
                      ? 'bg-amber-tint text-amber-text'
                      : 'bg-danger-bg text-danger-text'
                }`}
              >
                <span className="inline-flex items-center gap-2 text-sm sm:text-base">
                  {isOk && <IconCheck className="h-4 w-4" />}
                  {isUnit ? 'Selisih per kotak' : isOk ? 'Sisa pagu' : 'Di atas pagu'}
                </span>
                <span className="font-mono text-xl tabular-nums">
                  {isOk ? 'Rp0' : isUnit ? '+Rp5.000' : '+Rp250.000'}
                </span>
              </div>
            </div>

            {/* Panel Kanan: Keputusan Bendahara */}
            <div className="flex flex-col justify-between rounded-[16px] border border-border-subtle bg-surface p-6 sm:p-8 lg:col-span-5">
              <div>
                <h3 className="text-xl font-bold text-ink">
                  {stage === 'unit' && 'Harga perlu diperiksa'}
                  {stage === 'cap' && 'Gerbang 2 terkunci'}
                  {stage === 'edit' && 'Nota BKT-018 / Dapur Rasa'}
                  {stage === 'ask' && 'Minta rincian pembelian'}
                  {stage === 'move' && 'BKT-019 / Cetak modul'}
                  {stage === 'fixed' && 'Harga sesuai nota'}
                  {stage === 'accepted' && 'Klarifikasi menunggu persetujuan'}
                  {stage === 'moved' && 'Pos sudah diperbaiki'}
                </h3>
                <p className="mt-3 text-sm leading-relaxed text-ink-secondary sm:text-base">
                  {stage === 'unit' && 'Harga 10 kotak tercatat Rp300.000. Bandingkan dengan nota atau minta rincian dari panitia.'}
                  {stage === 'cap' && 'Cek transaksi di pos konsumsi. Selesaikan temuan kritis ini sebelum menyetujui Gerbang 2.'}
                  {stage === 'edit' && 'Di nota asli tertulis 10 kotak x Rp25.000. Total yang benar Rp250.000. Simpan harga pada nota lalu periksa ulang.'}
                  {stage === 'ask' && 'Panitia perlu menjelaskan selisih Rp5.000 per kotak. Draf pesan dapat dibuka setelah Gerbang 2 disetujui.'}
                  {stage === 'move' && 'Biaya cetak Rp250.000 masuk ke konsumsi. Sisa anggaran perlengkapan Rp400.000.'}
                  {stage === 'fixed' && 'Total 10 kotak berubah dari Rp300.000 menjadi Rp250.000. Tidak ada lagi selisih harga.'}
                  {stage === 'accepted' && 'Selisih harga tetap tercatat. Setujui Gerbang 2 untuk meninjau draf pesan kepada panitia.'}
                  {stage === 'moved' && 'Biaya cetak dipindah ke perlengkapan. Sisa pagu perlengkapan Rp150.000. Tidak ada temuan kritis yang tertunda.'}
                </p>
              </div>

              <div className="mt-8 space-y-2.5">
                {stage === 'unit' && (
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={() => setStage('edit')}
                      className="min-h-[48px] rounded-[8px] bg-teal px-4 text-sm font-bold text-white hover:bg-teal-deep"
                    >
                      Koreksi harga
                    </button>
                    <button
                      type="button"
                      onClick={() => setStage('ask')}
                      className="min-h-[48px] rounded-[8px] border border-border-subtle px-4 text-sm font-bold text-ink hover:bg-surface-subtle"
                    >
                      Minta klarifikasi
                    </button>
                  </div>
                )}

                {stage === 'cap' && (
                  <>
                    <button
                      type="button"
                      onClick={() => setStage('move')}
                      className="min-h-[48px] w-full rounded-[8px] bg-teal px-4 text-sm font-bold text-white hover:bg-teal-deep"
                    >
                      Tinjau transaksi
                    </button>
                    <button
                      type="button"
                      disabled
                      className="inline-flex min-h-[48px] w-full cursor-not-allowed items-center justify-center gap-2 rounded-[8px] bg-surface-subtle px-4 text-sm font-bold text-ink-muted"
                    >
                      <IconLock className="h-4 w-4" />
                      <span>Setujui Gerbang 2</span>
                    </button>
                  </>
                )}

                {stage === 'edit' && (
                  <>
                    <button type="button" onClick={() => setStage('fixed')} className="min-h-[48px] w-full rounded-[8px] bg-teal px-4 text-sm font-bold text-white hover:bg-teal-deep">
                      Gunakan Rp25.000
                    </button>
                    <button type="button" onClick={() => setStage('unit')} className="min-h-[48px] w-full rounded-[8px] border border-border-subtle px-4 text-sm font-semibold text-ink hover:bg-surface-subtle">
                      Kembali
                    </button>
                  </>
                )}

                {stage === 'ask' && (
                  <>
                    <button type="button" onClick={() => setStage('accepted')} className="min-h-[48px] w-full rounded-[8px] bg-teal px-4 text-sm font-bold text-white hover:bg-teal-deep">
                      Terima temuan
                    </button>
                    <button type="button" onClick={() => setStage('unit')} className="min-h-[48px] w-full rounded-[8px] border border-border-subtle px-4 text-sm font-semibold text-ink hover:bg-surface-subtle">
                      Kembali
                    </button>
                  </>
                )}

                {stage === 'move' && (
                  <>
                    <button type="button" onClick={() => setStage('moved')} className="min-h-[48px] w-full rounded-[8px] bg-teal px-4 text-sm font-bold text-white hover:bg-teal-deep">
                      Pindah ke perlengkapan
                    </button>
                    <button type="button" onClick={() => setStage('cap')} className="min-h-[48px] w-full rounded-[8px] border border-border-subtle px-4 text-sm font-semibold text-ink hover:bg-surface-subtle">
                      Kembali
                    </button>
                  </>
                )}

                {(stage === 'fixed' || stage === 'accepted' || stage === 'moved') && (
                  <>
                    <button
                      type="button"
                      onClick={() => setStage(stage === 'accepted' ? 'draft' : 'done')}
                      className="min-h-[48px] w-full rounded-[8px] bg-teal px-4 text-sm font-bold text-white hover:bg-teal-deep"
                    >
                      Setujui Gerbang 2
                    </button>
                    <button
                      type="button"
                      onClick={() => setStage(stage === 'moved' ? 'cap' : 'unit')}
                      className="min-h-[48px] w-full rounded-[8px] border border-border-subtle px-4 text-sm font-semibold text-ink hover:bg-surface-subtle"
                    >
                      Ulangi simulasi
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        <p className="mt-6 text-xs text-ink-muted">
          Data contoh untuk simulasi. Perubahan di sini tidak memengaruhi buku kas kegiatan utama.
        </p>
      </main>
    </div>
  );
};
