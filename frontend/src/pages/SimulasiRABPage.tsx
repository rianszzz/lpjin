import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { usePageMeta } from '../lib/meta';
import { Breadcrumbs, PublicFooter, PublicHeader } from '../components/PublicLayout';
import { useToast } from '../components/Toast';
import { IconArrowLeft, IconCheck, IconCopy, IconLock } from '../components/Icons';
import { StatusBadge } from '../components/Primitives';

type Stage = 'unit' | 'cap' | 'edit' | 'ask' | 'move' | 'fixed' | 'accepted' | 'moved' | 'done' | 'draft';

const CLARIFICATION_DRAFT =
  'Halo, harga konsumsi di nota Rp30.000 per kotak, sedangkan RAB mencantumkan Rp25.000. Bisa kirim rincian pembelian 10 kotak dan alasan selisihnya?';

const STAGE_ANNOUNCEMENTS: Record<Stage, string> = {
  unit: 'Menampilkan skenario peringatan harga satuan R-02 pada nota BKT-018.',
  cap: 'Menampilkan skenario pagu pos terlampaui R-03. Gerbang 2 terkunci.',
  edit: 'Membuka pratinjau koreksi harga nota BKT-018 Dapur Rasa.',
  ask: 'Membuka langkah permintaan klarifikasi selisih harga ke panitia.',
  move: 'Membuka tinjauan transaksi BKT-019 Cetak modul untuk pemindahan pos.',
  fixed: 'Nominal dikoreksi ke Rp25.000 per kotak. Siap menyetujui Gerbang 2.',
  accepted: 'Temuan diterima dengan klarifikasi. Setujui Gerbang 2 untuk membuka draf pesan.',
  moved: 'Biaya cetak dipindahkan ke perlengkapan. Pagu konsumsi kini sesuai.',
  done: 'Pemeriksaan anggaran selesai dan Gerbang 2 disetujui.',
  draft: 'Gerbang 2 disetujui. Draf pesan klarifikasi kini terbuka dan dapat disalin.',
};

export const SimulasiRABPage: React.FC = () => {
  usePageMeta(
    'Simulasi Kepatuhan RAB | LPJin',
    'Simulasi interaktif pemeriksaan harga satuan (R-02) dan batas pagu pos RAB (R-03) di Gerbang 2 LPJin.',
  );

  const [searchParams, setSearchParams] = useSearchParams();
  const toast = useToast();
  const tabParam: 'unit' | 'cap' = searchParams.get('tab') === 'cap' ? 'cap' : 'unit';
  const [stage, setStage] = useState<Stage>(tabParam);

  useEffect(() => {
    setStage(tabParam);
  }, [tabParam]);

  const switchTab = (next: 'unit' | 'cap') => {
    setSearchParams({ tab: next }, { replace: true });
    setStage(next);
  };

  const handleCopyDraft = async () => {
    try {
      await navigator.clipboard.writeText(CLARIFICATION_DRAFT);
      toast.success('Draf pesan klarifikasi disalin.');
    } catch {
      toast.error('Gagal menyalin draf. Silakan salin teks secara manual.');
    }
  };

  const isUnit = ['unit', 'edit', 'ask', 'fixed', 'accepted', 'draft'].includes(stage);
  const isFirst = stage === 'unit' || stage === 'cap';
  const isReview = stage === 'fixed' || stage === 'accepted' || stage === 'moved';
  const isEnd = stage === 'done' || stage === 'draft';
  const isOk = stage === 'fixed' || stage === 'moved';

  return (
    <div className="flex min-h-dvh flex-col bg-canvas text-ink">
      <PublicHeader />

      <main id="konten-utama" className="mx-auto w-full max-w-[1200px] flex-1 px-5 py-10 sm:px-8 sm:py-14">
        <Breadcrumbs
          items={[
            { label: 'Beranda', to: '/' },
            { label: 'Skenario', to: '/skenario' },
            { label: 'Simulasi RAB' },
          ]}
        />

        <div className="mb-6">
          <Link
            to="/skenario"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-[6px] border border-border-control bg-surface px-4 text-sm font-semibold text-ink transition-colors hover:bg-surface-subtle"
          >
            <IconArrowLeft className="h-4 w-4 shrink-0" />
            <span>Kembali ke skenario</span>
          </Link>
        </div>

        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <h1 className="text-[32px] leading-[1.12] font-extrabold tracking-[-0.025em] text-ink sm:text-[40px]">
              Simulasi Kepatuhan RAB
            </h1>
            {!isEnd && (
              <p className="mt-1.5 text-base text-ink-secondary">
                Gerbang 2 / Pos konsumsi
              </p>
            )}
          </div>

          {isFirst && (
            <div
              role="tablist"
              aria-label="Pilih skenario aturan RAB"
              className="inline-flex rounded-[8px] bg-surface-subtle p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={stage === 'unit'}
                onClick={() => switchTab('unit')}
                className={`min-h-[44px] rounded-[6px] px-4 text-sm font-bold transition-colors sm:px-5 ${
                  stage === 'unit' ? 'bg-teal text-white' : 'text-ink hover:bg-surface'
                }`}
              >
                Harga satuan (R-02)
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={stage === 'cap'}
                onClick={() => switchTab('cap')}
                className={`min-h-[44px] rounded-[6px] px-4 text-sm font-bold transition-colors sm:px-5 ${
                  stage === 'cap' ? 'bg-teal text-white' : 'text-ink hover:bg-surface'
                }`}
              >
                Pagu pos (R-03)
              </button>
            </div>
          )}
        </div>

        <p className="sr-only" aria-live="polite">
          {STAGE_ANNOUNCEMENTS[stage]}
        </p>

        {isEnd ? (
          <div className="mx-auto mt-8 max-w-3xl rounded-[8px] bg-surface p-5 sm:p-8">
            <StatusBadge tone="ok" label="Gerbang 2 disetujui" icon="ok" />
            <h2 className="mt-4 text-2xl font-extrabold text-ink sm:text-[28px]">
              {stage === 'draft' ? 'Draf klarifikasi' : 'Pemeriksaan selesai'}
            </h2>
            <p className="mt-1 text-sm font-semibold text-ink-secondary tabular-nums">
              {stage === 'draft' ? 'BKT-018 / Dapur Rasa' : 'Tidak ada temuan kritis yang tertunda.'}
            </p>

            <div className="mt-5 rounded-[8px] bg-teal-tint p-5 text-base leading-relaxed text-teal-deep">
              {stage === 'draft'
                ? CLARIFICATION_DRAFT
                : 'Bendahara sudah menyetujui hasil pemeriksaan anggaran. Transaksi yang disetujui kini dapat masuk ke buku kas dan LPJ.'}
            </div>

            <p className="mt-3 text-sm text-ink-secondary">
              {stage === 'draft'
                ? 'Simulasi ini tidak mengirim pesan secara otomatis.'
                : 'Simulasi ini menggunakan data contoh terpisah.'}
            </p>

            <div className="mt-6 flex flex-wrap gap-3">
              {stage === 'draft' && (
                <button
                  type="button"
                  onClick={handleCopyDraft}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[6px] bg-teal px-5 text-sm font-bold text-white transition-colors hover:bg-teal-deep"
                >
                  <IconCopy className="h-4 w-4 shrink-0" />
                  <span>Salin draf</span>
                </button>
              )}
              <Link
                to="/skenario"
                className={`inline-flex min-h-[44px] items-center justify-center rounded-[6px] px-5 text-sm font-bold transition-colors ${
                  stage === 'draft'
                    ? 'border border-border-control bg-surface text-ink hover:bg-surface-subtle'
                    : 'bg-teal text-white hover:bg-teal-deep'
                }`}
              >
                Pilih skenario
              </Link>
              <button
                type="button"
                onClick={() => switchTab(stage === 'draft' ? 'cap' : 'unit')}
                className="inline-flex min-h-[44px] items-center justify-center rounded-[6px] border border-border-control bg-surface px-5 text-sm font-semibold text-ink transition-colors hover:bg-surface-subtle"
              >
                {stage === 'draft' ? 'Uji pagu pos (R-03)' : 'Uji harga satuan (R-02)'}
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Panel Kiri: Rincian Temuan */}
            <div data-ui="true" className="rounded-[8px] border border-border-subtle bg-surface p-5 sm:p-8 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <StatusBadge
                  tone={isReview ? 'ok' : isUnit ? 'amber' : 'danger'}
                  label={isReview ? (stage === 'accepted' ? 'Ditinjau' : 'Sesuai') : isUnit ? 'Peringatan' : 'Kritis'}
                  icon={isReview ? 'ok' : 'alert'}
                />
                <span className="text-sm font-semibold text-ink-secondary tabular-nums">
                  {isUnit ? 'R-02 / BKT-018' : 'R-03 / P-01'}
                </span>
              </div>

              <h2 className="mt-4 text-2xl leading-snug font-extrabold text-ink sm:text-[28px]">
                {isUnit
                  ? stage === 'fixed'
                    ? 'Nominal dikoreksi'
                    : 'Harga satuan di atas RAB'
                  : stage === 'moved'
                    ? 'Pagu sudah sesuai'
                    : 'Belanja melebihi pagu'}
              </h2>

              <div className="mt-6 space-y-2.5 text-base">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-[6px] bg-canvas px-4 py-3">
                  <span className="text-ink-secondary">{isUnit ? 'Harga dalam RAB' : 'Pagu konsumsi'}</span>
                  <span className="text-lg font-bold text-ink tabular-nums">
                    {isUnit ? 'Rp25.000' : 'Rp1.000.000'}
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-[6px] bg-canvas px-4 py-3">
                  <span className="text-ink-secondary">
                    {isUnit
                      ? stage === 'fixed'
                        ? 'Harga terkoreksi'
                        : 'Harga tercatat'
                      : stage === 'moved'
                        ? 'Realisasi baru'
                        : 'Total realisasi'}
                  </span>
                  <span className="text-lg font-bold text-ink tabular-nums">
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
                className={`mt-5 flex flex-wrap items-center justify-between gap-2 rounded-[8px] px-4 py-3.5 font-bold sm:px-5 sm:py-4 ${
                  isOk
                    ? 'bg-teal-tint text-teal-deep'
                    : isUnit
                      ? 'bg-amber-tint text-amber-text'
                      : 'bg-danger-bg text-danger-text'
                }`}
              >
                <span className="inline-flex items-center gap-2 text-sm sm:text-base">
                  {isOk && <IconCheck className="h-4 w-4 shrink-0" />}
                  {isUnit ? 'Selisih per kotak' : isOk ? 'Sisa pagu' : 'Di atas pagu'}
                </span>
                <span className="text-lg tabular-nums sm:text-xl">
                  {isOk ? 'Rp0' : isUnit ? '+Rp5.000' : '+Rp250.000'}
                </span>
              </div>
            </div>

            {/* Panel Kanan: Keputusan Bendahara */}
            <div data-ui="true" className="flex flex-col justify-between rounded-[8px] border border-border-subtle bg-surface p-5 sm:p-8 lg:col-span-5">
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
                <p id="simulasi-lock-desc" className="mt-3 text-base leading-relaxed text-ink-secondary">
                  {stage === 'unit' &&
                    'Harga 10 kotak tercatat Rp300.000. Bandingkan dengan nota atau minta rincian dari panitia.'}
                  {stage === 'cap' &&
                    'Periksa transaksi di pos konsumsi. Selesaikan temuan kritis ini sebelum menyetujui Gerbang 2.'}
                  {stage === 'edit' &&
                    'Di nota asli tertulis 10 kotak x Rp25.000. Total yang benar Rp250.000. Simpan harga pada nota lalu periksa ulang.'}
                  {stage === 'ask' &&
                    'Panitia perlu menjelaskan selisih Rp5.000 per kotak. Draf pesan dapat dibuka setelah Gerbang 2 disetujui.'}
                  {stage === 'move' &&
                    'Biaya cetak Rp250.000 masuk ke konsumsi. Sisa anggaran perlengkapan Rp400.000.'}
                  {stage === 'fixed' &&
                    'Total 10 kotak berubah dari Rp300.000 menjadi Rp250.000. Tidak ada lagi selisih harga.'}
                  {stage === 'accepted' &&
                    'Selisih harga tetap tercatat. Setujui Gerbang 2 untuk meninjau draf pesan kepada panitia.'}
                  {stage === 'moved' &&
                    'Biaya cetak dipindah ke perlengkapan. Sisa pagu perlengkapan Rp150.000. Tidak ada temuan kritis yang tertunda.'}
                </p>
              </div>

              <div className="mt-8 space-y-2.5">
                {stage === 'unit' && (
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={() => setStage('edit')}
                      className="min-h-[48px] rounded-[6px] bg-teal px-4 text-sm font-bold text-white transition-colors hover:bg-teal-deep"
                    >
                      Koreksi harga
                    </button>
                    <button
                      type="button"
                      onClick={() => setStage('ask')}
                      className="min-h-[48px] rounded-[6px] border border-border-control bg-surface px-4 text-sm font-bold text-ink transition-colors hover:bg-surface-subtle"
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
                      className="min-h-[48px] w-full rounded-[6px] bg-teal px-4 text-sm font-bold text-white transition-colors hover:bg-teal-deep"
                    >
                      Tinjau transaksi
                    </button>
                    <button
                      type="button"
                      disabled
                      aria-describedby="simulasi-lock-desc"
                      className="inline-flex min-h-[48px] w-full cursor-not-allowed items-center justify-center gap-2 rounded-[6px] bg-surface-subtle px-4 text-sm font-bold text-ink-muted"
                    >
                      <IconLock className="h-4 w-4 shrink-0" />
                      <span>Setujui Gerbang 2</span>
                    </button>
                  </>
                )}

                {stage === 'edit' && (
                  <>
                    <button
                      type="button"
                      onClick={() => setStage('fixed')}
                      className="min-h-[48px] w-full rounded-[6px] bg-teal px-4 text-sm font-bold text-white transition-colors hover:bg-teal-deep"
                    >
                      Gunakan Rp25.000
                    </button>
                    <button
                      type="button"
                      onClick={() => setStage('unit')}
                      className="min-h-[48px] w-full rounded-[6px] border border-border-control bg-surface px-4 text-sm font-semibold text-ink transition-colors hover:bg-surface-subtle"
                    >
                      Kembali
                    </button>
                  </>
                )}

                {stage === 'ask' && (
                  <>
                    <button
                      type="button"
                      onClick={() => setStage('accepted')}
                      className="min-h-[48px] w-full rounded-[6px] bg-teal px-4 text-sm font-bold text-white transition-colors hover:bg-teal-deep"
                    >
                      Terima temuan
                    </button>
                    <button
                      type="button"
                      onClick={() => setStage('unit')}
                      className="min-h-[48px] w-full rounded-[6px] border border-border-control bg-surface px-4 text-sm font-semibold text-ink transition-colors hover:bg-surface-subtle"
                    >
                      Kembali
                    </button>
                  </>
                )}

                {stage === 'move' && (
                  <>
                    <button
                      type="button"
                      onClick={() => setStage('moved')}
                      className="min-h-[48px] w-full rounded-[6px] bg-teal px-4 text-sm font-bold text-white transition-colors hover:bg-teal-deep"
                    >
                      Pindah ke perlengkapan
                    </button>
                    <button
                      type="button"
                      onClick={() => setStage('cap')}
                      className="min-h-[48px] w-full rounded-[6px] border border-border-control bg-surface px-4 text-sm font-semibold text-ink transition-colors hover:bg-surface-subtle"
                    >
                      Kembali
                    </button>
                  </>
                )}

                {(stage === 'fixed' || stage === 'accepted' || stage === 'moved') && (
                  <>
                    <button
                      type="button"
                      onClick={() => setStage(stage === 'accepted' ? 'draft' : 'done')}
                      className="min-h-[48px] w-full rounded-[6px] bg-teal px-4 text-sm font-bold text-white transition-colors hover:bg-teal-deep"
                    >
                      Setujui Gerbang 2
                    </button>
                    <button
                      type="button"
                      onClick={() => switchTab(stage === 'moved' ? 'cap' : 'unit')}
                      className="min-h-[48px] w-full rounded-[6px] border border-border-control bg-surface px-4 text-sm font-semibold text-ink transition-colors hover:bg-surface-subtle"
                    >
                      Ulangi simulasi
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        <p className="mt-6 text-sm text-ink-secondary">
          Data contoh untuk simulasi. Perubahan di sini tidak memengaruhi buku kas kegiatan utama.
        </p>

        <section
          aria-label="Langkah selanjutnya"
          className="mt-8 flex flex-col justify-between gap-4 rounded-[8px] border border-border-subtle bg-surface p-5 sm:flex-row sm:items-center sm:px-6"
        >
          <p className="text-base font-semibold text-ink">
            Siap menerapkan pemeriksaan RAB pada kegiatan organisasi Anda?
          </p>
          <div className="flex flex-wrap gap-3">
            <Link
              to="/register"
              className="inline-flex min-h-[44px] items-center justify-center rounded-[6px] bg-teal px-5 text-sm font-bold text-white transition-colors hover:bg-teal-deep"
            >
              Buat akun untuk mulai menyusun LPJ
            </Link>
            <Link
              to="/skenario"
              className="inline-flex min-h-[44px] items-center justify-center rounded-[6px] border border-border-control bg-surface px-5 text-sm font-semibold text-ink transition-colors hover:bg-surface-subtle"
            >
              Lihat skenario lainnya
            </Link>
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
};
