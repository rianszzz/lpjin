import React from 'react';
import { Link, useNavigate } from 'react-router';
import { useAppStore } from '../features/demo/demoStore';
import { usePageMeta } from '../lib/meta';
import { PublicFooter, PublicHeader } from '../components/PublicLayout';
import { IconActivity, IconAlert, IconArrowRight, IconCamera } from '../components/Icons';

export const SkenarioPage: React.FC = () => {
  usePageMeta(
    'Skenario Demo | LPJin',
    'Pilih skenario untuk menguji pembacaan nota buram, pemeriksaan batas RAB, tiga gerbang persetujuan, dan akses peninjau.',
  );

  const navigate = useNavigate();
  const { loginDemo } = useAppStore();

  const enterDemo = (path: string, role: 'bendahara' | 'peninjau' = 'bendahara') => {
    loginDemo(role);
    navigate(path);
  };

  return (
    <div className="flex min-h-dvh flex-col bg-canvas text-ink">
      <PublicHeader />

      <main id="konten-utama" className="mx-auto w-full max-w-[1200px] flex-1 px-5 py-10 sm:px-8 sm:py-14">
        <div className="max-w-2xl">
          <h1 className="text-[32px] leading-[1.12] font-extrabold tracking-[-0.025em] text-ink sm:text-[40px]">
            Skenario Demo dan Uji Kendala
          </h1>
          <p className="mt-3 text-base leading-relaxed text-ink-secondary">
            Pilih skenario untuk menguji pembacaan nota buram, pemeriksaan batas RAB, tiga gerbang persetujuan, dan akses peninjau.
          </p>
        </div>

        {/* Jalur Utama */}
        <section className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2" aria-label="Skenario utama">
          <article className="flex flex-col justify-between rounded-[8px] bg-surface p-6 sm:p-8">
            <div>
              <p className="text-sm font-semibold text-teal">Alur lengkap HMIF</p>
              <h2 className="mt-2 text-2xl leading-snug font-bold text-ink">
                Workshop Web & AI 2026
              </h2>
              <p className="mt-3 text-base leading-relaxed text-ink-secondary">
                Uji alur lengkap mulai dari unggah RAB dan bukti belanja, koreksi selisih hitung BKT-004 (Rp175.000 dibanding Rp165.000), pengisian manual BKT-006, pemeriksaan Gerbang 2, hingga penyusunan buku kas dan LPJ.
              </p>
            </div>
            <div className="mt-6 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => enterDemo('/kegiatan/keg-workshop-2026/gerbang-1?bukti=BKT-004')}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-[6px] bg-teal px-4 text-sm font-bold text-white transition-colors hover:bg-teal-deep"
              >
                <span>Periksa BKT-004 (Gerbang 1)</span>
                <IconArrowRight className="h-4 w-4 shrink-0" />
              </button>
              <button
                type="button"
                onClick={() => enterDemo('/kegiatan/keg-workshop-2026/persiapan')}
                className="inline-flex min-h-[44px] items-center rounded-[6px] border border-border-control bg-surface px-4 text-sm font-semibold text-ink transition-colors hover:bg-surface-subtle"
              >
                Buka Persiapan dan RAB
              </button>
            </div>
          </article>

          <article className="flex flex-col justify-between rounded-[8px] bg-surface p-6 sm:p-8">
            <div>
              <p className="text-sm font-semibold text-amber-text">Simulasi kepatuhan RAB</p>
              <h2 className="mt-2 text-2xl leading-snug font-bold text-ink">
                Uji Batas Harga dan Pagu RAB
              </h2>
              <p className="mt-3 text-base leading-relaxed text-ink-secondary">
                Data contoh terpisah untuk menguji peringatan harga satuan di atas RAB (R-02) dan penguncian keras Gerbang 2 saat pagu pos terlampaui (R-03).
              </p>
            </div>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link
                to="/simulasi-rab?tab=unit"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-[6px] bg-teal px-4 text-sm font-bold text-white transition-colors hover:bg-teal-deep"
              >
                <span>Uji harga satuan (R-02)</span>
                <IconArrowRight className="h-4 w-4 shrink-0" />
              </Link>
              <Link
                to="/simulasi-rab?tab=cap"
                className="inline-flex min-h-[44px] items-center rounded-[6px] border border-border-control bg-surface px-4 text-sm font-semibold text-ink transition-colors hover:bg-surface-subtle"
              >
                Uji pagu pos (R-03)
              </Link>
            </div>
          </article>
        </section>

        {/* Kendala saat memproses nota (vertical ledger list) */}
        <section className="mt-14" aria-labelledby="heading-kendala">
          <div className="max-w-2xl">
            <h2 id="heading-kendala" className="text-2xl leading-snug font-extrabold tracking-[-0.02em] text-ink sm:text-[28px]">
              Kendala saat memproses nota
            </h2>
            <p className="mt-2 text-base leading-relaxed text-ink-secondary">
              Kualitas foto diperiksa saat unggah. LPJin mencocokkan transaksi dengan RAB setelah bendahara menyetujui nominal di Gerbang 1.
            </p>
          </div>

          <div className="mt-6 space-y-3">
            <div className="flex flex-col justify-between gap-4 rounded-[8px] bg-surface p-5 sm:flex-row sm:items-center sm:px-6">
              <div className="flex items-start gap-4">
                <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-[6px] bg-amber-tint text-amber-text">
                  <IconCamera className="h-5 w-5" />
                </span>
                <div>
                  <h3 className="text-lg font-bold text-ink">Foto mungkin buram</h3>
                  <p className="mt-1 max-w-2xl text-base leading-relaxed text-ink-secondary">
                    Angka pada nota BKT-004 tampak samar. Anda tetap bisa mengunggah foto ini lalu memeriksanya di Gerbang 1.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => enterDemo('/kegiatan/keg-workshop-2026/persiapan?tab=bukti')}
                className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-[6px] border border-border-control bg-surface px-4 text-sm font-bold text-ink transition-colors hover:bg-surface-subtle"
              >
                Uji unggah nota buram
              </button>
            </div>

            <div className="flex flex-col justify-between gap-4 rounded-[8px] bg-surface p-5 sm:flex-row sm:items-center sm:px-6">
              <div className="flex items-start gap-4">
                <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-[6px] bg-danger-bg text-danger-text">
                  <IconAlert className="h-5 w-5" />
                </span>
                <div>
                  <h3 className="text-lg font-bold text-ink">Nota belum terbaca</h3>
                  <p className="mt-1 max-w-2xl text-base leading-relaxed text-ink-secondary">
                    Nominal tidak terbaca otomatis pada BKT-006. Ambil foto yang lebih jelas atau isi datanya secara manual.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => enterDemo('/kegiatan/keg-workshop-2026/gerbang-1?manual=BKT-006')}
                className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-[6px] border border-border-control bg-surface px-4 text-sm font-bold text-ink transition-colors hover:bg-surface-subtle"
              >
                Coba isi manual BKT-006
              </button>
            </div>

            <div className="flex flex-col justify-between gap-4 rounded-[8px] bg-surface p-5 sm:flex-row sm:items-center sm:px-6">
              <div className="flex items-start gap-4">
                <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-[6px] bg-info-bg text-info-text">
                  <IconActivity className="h-5 w-5" />
                </span>
                <div>
                  <h3 className="text-lg font-bold text-ink">Periksa aturan RAB</h3>
                  <p className="mt-1 max-w-2xl text-base leading-relaxed text-ink-secondary">
                    LPJin mencocokkan transaksi yang disetujui dengan pos RAB dan memeriksa sembilan aturan kepatuhan (R-01 hingga R-09).
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => enterDemo('/kegiatan/keg-workshop-2026/gerbang-2')}
                className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-[6px] border border-border-control bg-surface px-4 text-sm font-bold text-ink transition-colors hover:bg-surface-subtle"
              >
                Buka Gerbang 2
              </button>
            </div>
          </div>
        </section>

        {/* Akses Peninjau */}
        <section className="mt-12 rounded-[8px] bg-paper p-6 sm:p-8" aria-labelledby="heading-peninjau">
          <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
            <div className="max-w-2xl">
              <h2 id="heading-peninjau" className="text-xl font-bold text-ink">
                Akses Peninjau (Hanya Baca)
              </h2>
              <p className="mt-2 text-base leading-relaxed text-ink-secondary">
                Uji peran ketua pelaksana atau pembina: dapat melihat progres, temuan, dan jejak audit tanpa izin mengubah data atau mengunduh draf sebelum final.
              </p>
            </div>
            <button
              type="button"
              onClick={() => enterDemo('/kegiatan/keg-workshop-2026/gerbang-3', 'peninjau')}
              className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-[6px] bg-teal px-5 text-sm font-bold text-white transition-colors hover:bg-teal-deep"
            >
              Masuk sebagai peninjau
            </button>
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
};
