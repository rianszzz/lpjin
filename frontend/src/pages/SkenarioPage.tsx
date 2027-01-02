import React from 'react';
import { Link } from 'react-router';
import { usePageMeta } from '../lib/meta';
import { Breadcrumbs, PublicFooter, PublicHeader } from '../components/PublicLayout';
import { IconActivity, IconAlert, IconArrowRight, IconCamera } from '../components/Icons';

export const SkenarioPage: React.FC = () => {
  usePageMeta(
    'Skenario Verifikasi | LPJin',
    'Pelajari cara LPJin menangani nota buram, batas harga dan pagu RAB, tiga gerbang persetujuan, serta peran peninjau.',
  );

  return (
    <div className="flex min-h-dvh flex-col bg-canvas text-ink">
      <PublicHeader />

      <main id="konten-utama" className="mx-auto w-full max-w-[1200px] flex-1 px-5 py-10 sm:px-8 sm:py-14">
        <Breadcrumbs
          items={[
            { label: 'Beranda', to: '/' },
            { label: 'Skenario' },
          ]}
        />

        <div className="max-w-2xl">
          <h1 className="text-[32px] leading-[1.12] font-extrabold tracking-[-0.025em] text-ink sm:text-[40px]">
            Skenario Verifikasi dan Uji Kendala
          </h1>
          <p className="mt-3 text-base leading-relaxed text-ink-secondary">
            Pelajari alur pemeriksaan nota buram, validasi batas harga dan pagu RAB, tiga gerbang persetujuan, serta akses peninjau di LPJin.
          </p>
        </div>

        {/* Jalur Utama */}
        <section className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2" aria-label="Skenario utama">
          <article className="flex flex-col justify-between rounded-[8px] bg-surface p-6 sm:p-8">
            <div>
              <p className="text-sm font-semibold text-teal">Alur lengkap ruang kerja</p>
              <h2 className="mt-2 text-2xl leading-snug font-bold text-ink">
                Tiga Gerbang Pemeriksaan LPJ
              </h2>
              <p className="mt-3 text-base leading-relaxed text-ink-secondary">
                Jalankan alur penuh mulai dari impor RAB dan unggah bukti belanja, koreksi selisih hitung di Gerbang 1, verifikasi kepatuhan dan klarifikasi di Gerbang 2, hingga finalisasi buku kas serta LPJ di Gerbang 3.
              </p>
            </div>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link
                to="/login"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-[6px] bg-teal px-4 text-sm font-bold text-white transition-colors hover:bg-teal-deep"
              >
                <span>Masuk untuk mencoba di ruang kerja</span>
                <IconArrowRight className="h-4 w-4 shrink-0" />
              </Link>
              <Link
                to="/register"
                className="inline-flex min-h-[44px] items-center rounded-[6px] border border-border-control bg-surface px-4 text-sm font-semibold text-ink transition-colors hover:bg-surface-subtle"
              >
                Buat akun baru
              </Link>
            </div>
          </article>

          <article className="flex flex-col justify-between rounded-[8px] bg-surface p-6 sm:p-8">
            <div>
              <p className="text-sm font-semibold text-amber-text">Simulasi kepatuhan RAB (Publik)</p>
              <h2 className="mt-2 text-2xl leading-snug font-bold text-ink">
                Uji Batas Harga dan Pagu RAB
              </h2>
              <p className="mt-3 text-base leading-relaxed text-ink-secondary">
                Coba langsung simulasi interaktif untuk melihat peringatan harga satuan di atas RAB (R-02) dan penguncian keras Gerbang 2 saat pagu pos terlampaui (R-03).
              </p>
            </div>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link
                to="/simulasi-rab?tab=r02"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-[6px] bg-teal px-4 text-sm font-bold text-white transition-colors hover:bg-teal-deep"
              >
                <span>Uji harga satuan (R-02)</span>
                <IconArrowRight className="h-4 w-4 shrink-0" />
              </Link>
              <Link
                to="/simulasi-rab?tab=r03"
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
                    Ketika angka pada nota tampak samar atau skor keyakinan pembacaan rendah, transaksi ditandai untuk diperiksa dan dikoreksi bendahara di Gerbang 1.
                  </p>
                </div>
              </div>
              <Link
                to="/login"
                className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-[6px] border border-border-control bg-surface px-4 text-sm font-bold text-ink transition-colors hover:bg-surface-subtle"
              >
                Masuk ke ruang kerja
              </Link>
            </div>

            <div className="flex flex-col justify-between gap-4 rounded-[8px] bg-surface p-5 sm:flex-row sm:items-center sm:px-6">
              <div className="flex items-start gap-4">
                <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-[6px] bg-danger-bg text-danger-text">
                  <IconAlert className="h-5 w-5" />
                </span>
                <div>
                  <h3 className="text-lg font-bold text-ink">Nota belum terbaca</h3>
                  <p className="mt-1 max-w-2xl text-base leading-relaxed text-ink-secondary">
                    Saat foto terlalu gelap atau beresolusi rendah sehingga nominal gagal terbaca otomatis, bendahara dapat mengunggah ulang foto atau mengisi datanya secara manual.
                  </p>
                </div>
              </div>
              <Link
                to="/login"
                className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-[6px] border border-border-control bg-surface px-4 text-sm font-bold text-ink transition-colors hover:bg-surface-subtle"
              >
                Masuk ke ruang kerja
              </Link>
            </div>

            <div className="flex flex-col justify-between gap-4 rounded-[8px] bg-surface p-5 sm:flex-row sm:items-center sm:px-6">
              <div className="flex items-start gap-4">
                <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-[6px] bg-info-bg text-info-text">
                  <IconActivity className="h-5 w-5" />
                </span>
                <div>
                  <h3 className="text-lg font-bold text-ink">Periksa aturan RAB</h3>
                  <p className="mt-1 max-w-2xl text-base leading-relaxed text-ink-secondary">
                    LPJin mencocokkan transaksi yang disetujui dengan pos RAB dan memeriksa sembilan aturan kepatuhan (R-01 hingga R-09) sebelum dokumen disusun.
                  </p>
                </div>
              </div>
              <Link
                to="/simulasi-rab?tab=r02"
                className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-[6px] border border-border-control bg-surface px-4 text-sm font-bold text-ink transition-colors hover:bg-surface-subtle"
              >
                Coba simulasi RAB
              </Link>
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
                Ketua pelaksana atau pembina yang terdaftar dengan peran peninjau dapat memantau progres, temuan, dan jejak audit secara transparan tanpa izin mengubah transaksi atau mengunduh draf sebelum final.
              </p>
            </div>
            <Link
              to="/login"
              className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-[6px] bg-teal px-5 text-sm font-bold text-white transition-colors hover:bg-teal-deep"
            >
              Masuk ke ruang kerja
            </Link>
          </div>
        </section>

        <nav
          aria-label="Tautan terkait"
          className="mt-8 flex flex-wrap items-center gap-3 border-t border-border-subtle pt-6"
        >
          <Link
            to="/simulasi-rab"
            className="inline-flex min-h-[44px] items-center justify-center rounded-[6px] border border-border-control bg-surface px-4 text-sm font-semibold text-ink transition-colors hover:bg-surface-subtle"
          >
            Simulasi RAB
          </Link>
          <Link
            to="/login"
            className="inline-flex min-h-[44px] items-center justify-center rounded-[6px] border border-border-control bg-surface px-4 text-sm font-semibold text-ink transition-colors hover:bg-surface-subtle"
          >
            Masuk
          </Link>
          <Link
            to="/register"
            className="inline-flex min-h-[44px] items-center justify-center rounded-[6px] bg-teal px-4 text-sm font-bold text-white transition-colors hover:bg-teal-deep"
          >
            Buat akun
          </Link>
        </nav>
      </main>

      <PublicFooter />
    </div>
  );
};
