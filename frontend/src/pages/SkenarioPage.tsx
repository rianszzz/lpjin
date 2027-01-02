import React from 'react';
import { Link, useNavigate } from 'react-router';
import { useAppStore } from '../features/demo/demoStore';
import { BrandLogo, IconAlert, IconArrowLeft, IconArrowRight, IconCamera, IconActivity } from '../components/Icons';
import { StatusBadge } from '../components/Primitives';

export const SkenarioPage: React.FC = () => {
  const navigate = useNavigate();
  const { loginDemo } = useAppStore();

  const enterDemo = (path: string, role: 'bendahara' | 'peninjau' = 'bendahara') => {
    loginDemo(role);
    navigate(path);
  };

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <header className="border-b border-border-subtle bg-surface">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4 sm:px-8">
          <Link to="/" className="rounded-[6px] py-1">
            <BrandLogo />
          </Link>
          <Link
            to="/"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-[8px] border border-border-subtle bg-surface px-4 text-sm font-semibold text-ink hover:bg-surface-subtle"
          >
            <IconArrowLeft className="h-4 w-4" />
            <span>Kembali ke beranda</span>
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-5 py-10 sm:px-8">
        <h1 className="text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">
          Skenario Demo & Uji Kendala
        </h1>
        <p className="mt-2 max-w-2xl text-base text-ink-secondary">
          Pilih jalur uji langsung untuk memeriksa bagaimana LPJin menangani ekstraksi nota buram, aturan anggaran R-02/R-03, tiga gerbang persetujuan, dan akses peninjau.
        </p>

        {/* Jalur Utama */}
        <div className="mt-8 grid gap-5 md:grid-cols-2">
          <div className="rounded-[12px] border border-border-subtle bg-surface p-6">
            <StatusBadge tone="teal" label="Alur Lengkap HMIF" />
            <h2 className="mt-3 text-xl font-bold text-ink">Workshop Web & AI 2026 (5 Tahap)</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-ink-secondary">
              Coba dari unggah RAB & bukti, koreksi selisih BKT-004 (Rp175.000 vs Rp165.000), isi manual BKT-006, putuskan temuan Gerbang 2, hingga finalisasi buku kas dan LPJ.
            </p>
            <div className="mt-5 flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={() => enterDemo('/kegiatan/keg-workshop-2026/gerbang-1?bukti=BKT-004')}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-[8px] bg-teal px-4 text-sm font-bold text-white hover:bg-teal-deep"
              >
                <span>Periksa BKT-004 (Gerbang 1)</span>
                <IconArrowRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => enterDemo('/kegiatan/keg-workshop-2026/persiapan')}
                className="inline-flex min-h-[44px] items-center rounded-[8px] border border-border-subtle px-4 text-sm font-semibold text-ink hover:bg-surface-subtle"
              >
                Buka Persiapan & RAB
              </button>
            </div>
          </div>

          <div className="rounded-[12px] border border-border-subtle bg-surface p-6">
            <StatusBadge tone="amber" label="Simulasi Kepatuhan RAB" icon="alert" />
            <h2 className="mt-3 text-xl font-bold text-ink">Uji Aturan R-02 & R-03</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-ink-secondary">
              Data contoh terpisah untuk menguji peringatan harga satuan di atas RAB (R-02) dan penguncian keras Gerbang 2 saat pagu pos terlampaui (R-03).
            </p>
            <div className="mt-5 flex flex-wrap gap-2.5">
              <Link
                to="/simulasi-rab?tab=unit"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-[8px] bg-teal px-4 text-sm font-bold text-white hover:bg-teal-deep"
              >
                <span>R-02 / Harga satuan</span>
                <IconArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/simulasi-rab?tab=cap"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-[8px] border border-border-subtle px-4 text-sm font-semibold text-ink hover:bg-surface-subtle"
              >
                <span>R-03 / Pagu terlampaui</span>
              </Link>
            </div>
          </div>
        </div>

        {/* Dokumentasi Edge Cases dari halaman 04 Components & States FigCraft */}
        <section className="mt-12">
          <h2 className="text-2xl font-extrabold tracking-tight text-ink">
            Dari foto nota ke pos RAB (Skenario Kendala Nyata)
          </h2>
          <p className="mt-1 text-sm text-ink-secondary">
            Kualitas foto diperiksa saat unggah. LPJin mencocokkan transaksi dengan RAB setelah bendahara menyetujui nominal di Gerbang 1.
          </p>

          <div className="mt-5 grid gap-5 md:grid-cols-3">
            <div className="rounded-[12px] border border-amber/20 bg-amber-tint/70 p-5">
              <IconCamera className="h-6 w-6 text-amber-text" />
              <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-amber-text">Kualitas foto</p>
              <h3 className="mt-1 text-lg font-bold text-amber-text">Foto mungkin buram</h3>
              <p className="mt-2 text-sm leading-relaxed text-ink">
                Angka pada nota BKT-004 tampak samar. Anda tetap bisa mengunggah foto ini lalu memeriksanya di Gerbang 1.
              </p>
              <button
                type="button"
                onClick={() => enterDemo('/kegiatan/keg-workshop-2026/persiapan?tab=bukti')}
                className="mt-4 min-h-[44px] w-full rounded-[8px] bg-white px-4 text-sm font-bold text-ink hover:bg-surface-subtle"
              >
                Uji unggah & cek blur
              </button>
            </div>

            <div className="rounded-[12px] border border-danger/20 bg-danger-bg/70 p-5">
              <IconAlert className="h-6 w-6 text-danger-text" />
              <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-danger-text">Pembacaan gagal</p>
              <h3 className="mt-1 text-lg font-bold text-danger-text">Nota belum terbaca</h3>
              <p className="mt-2 text-sm leading-relaxed text-ink">
                Nominal tidak terbaca otomatis (BKT-006). Ambil foto yang lebih jelas atau isi datanya secara manual.
              </p>
              <button
                type="button"
                onClick={() => enterDemo('/kegiatan/keg-workshop-2026/gerbang-1?manual=BKT-006')}
                className="mt-4 min-h-[44px] w-full rounded-[8px] bg-white px-4 text-sm font-bold text-ink hover:bg-surface-subtle"
              >
                Buka jalur Isi Manual
              </button>
            </div>

            <div className="rounded-[12px] border border-info-text/15 bg-info-bg/70 p-5">
              <IconActivity className="h-6 w-6 text-info-text" />
              <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-info-text">Pencocokan RAB</p>
              <h3 className="mt-1 text-lg font-bold text-info-text">Memeriksa aturan</h3>
              <p className="mt-2 text-sm leading-relaxed text-ink">
                LPJin mencocokkan transaksi yang disetujui dengan pos RAB dan memeriksa 9 aturan kepatuhan (R-01 s.d. R-09).
              </p>
              <button
                type="button"
                onClick={() => enterDemo('/kegiatan/keg-workshop-2026/gerbang-2')}
                className="mt-4 min-h-[44px] w-full rounded-[8px] bg-white px-4 text-sm font-bold text-ink hover:bg-surface-subtle"
              >
                Lihat Gerbang 2
              </button>
            </div>
          </div>
        </section>

        <section className="mt-10 rounded-[12px] border border-border-subtle bg-surface p-6">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-lg font-bold text-ink">Akses Peninjau (Read-Only)</h2>
              <p className="mt-1 text-sm text-ink-secondary">
                Uji peran Ketua Pelaksana / Pembina: dapat melihat progres, temuan, dan jejak audit tanpa izin mengubah data atau mengunduh draf sebelum final.
              </p>
            </div>
            <button
              type="button"
              onClick={() => enterDemo('/kegiatan/keg-workshop-2026/gerbang-3', 'peninjau')}
              className="min-h-[44px] shrink-0 rounded-[8px] border border-border-subtle px-5 text-sm font-bold text-ink hover:bg-surface-subtle"
            >
              Masuk sebagai Peninjau
            </button>
          </div>
        </section>
      </main>
    </div>
  );
};
