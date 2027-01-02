import React from 'react';
import { Link, useNavigate } from 'react-router';
import { useAppStore } from '../features/demo/demoStore';
import {
  BrandLogo,
  IconAlert,
  IconArrowRight,
  IconDocument,
  IconPie,
  IconSearch,
} from '../components/Icons';

export const LandingPage: React.FC = () => {
  const navigate = useNavigate();
  const { loginDemo } = useAppStore();

  const openDemoPath = (path: string) => {
    loginDemo('bendahara');
    navigate(path);
  };

  return (
    <div className="min-h-screen bg-surface text-ink">
      {/* ============================================================
          SECTION 01 — HERO DENGAN BUKTI PRODUK BKT-004 (APPROVED FIGCRAFT)
         ============================================================ */}
      <section className="relative overflow-hidden bg-[#18457A] text-white">
        {/* Foto hero kampus asli dari LPJin.figcraft */}
        <div
          className="absolute inset-0 bg-cover bg-center md:bg-[position:65%_center]"
          style={{ backgroundImage: 'url(/hero-campus.jpg)' }}
          aria-hidden="true"
        />
        <div
          className="absolute inset-0 bg-gradient-to-r from-[#133A6A]/95 via-[#17467B]/78 to-[#17467B]/25 md:via-[#17467B]/70 md:to-transparent"
          aria-hidden="true"
        />
        <div
          className="absolute inset-0 bg-gradient-to-b from-[#133A6A]/85 via-transparent to-[#133A6A]/65 md:hidden"
          aria-hidden="true"
        />

        <div className="relative mx-auto max-w-[1440px] px-5 pt-6 pb-8 sm:px-10 md:px-24 md:pt-8 md:pb-14">
          {/* Top Navigation Bar */}
          <header className="flex items-center justify-between gap-4">
            <a href="#beranda" id="beranda" className="focus-on-dark rounded-[8px] py-1">
              <BrandLogo light />
            </a>

            <nav aria-label="Navigasi beranda" className="hidden items-center gap-2 md:flex">
              <a
                href="#beranda"
                className="focus-on-dark inline-flex min-h-[44px] items-center rounded-full bg-white px-5 text-sm font-semibold text-ink transition-colors hover:bg-surface-subtle"
              >
                Beranda
              </a>
              <a
                href="#cara-kerja"
                className="focus-on-dark inline-flex min-h-[44px] items-center rounded-full bg-[#163A5F]/75 px-5 text-sm font-semibold text-white transition-colors hover:bg-[#163A5F]"
              >
                Cara kerja
              </a>
              <Link
                to="/skenario"
                className="focus-on-dark inline-flex min-h-[44px] items-center rounded-full bg-[#163A5F]/75 px-5 text-sm font-semibold text-white transition-colors hover:bg-[#163A5F]"
              >
                Skenario
              </Link>
            </nav>

            <Link
              to="/login"
              className="focus-on-dark inline-flex min-h-[44px] items-center rounded-full bg-white px-6 text-sm font-bold text-ink transition-colors hover:bg-surface-subtle"
            >
              Masuk
            </Link>
          </header>

          {/* Hero Main Composition */}
          <div className="mt-10 grid items-end gap-8 md:mt-16 md:grid-cols-12 md:gap-6">
            <div className="md:col-span-7 md:pb-10">
              <h1 className="max-w-xl text-4xl font-extrabold leading-[1.08] tracking-tight text-white sm:text-5xl lg:text-[62px]">
                Dari nota panitia ke laporan akhir.
              </h1>
              <p className="mt-5 max-w-lg text-base leading-relaxed text-white/90 sm:text-lg">
                Cocokkan bukti belanja dengan anggaran kegiatan. Periksa buku kas dan LPJ sebelum diserahkan.
              </p>

              {/* CTA Row: Desktop = Coba demo LPJin + Buat akun; Mobile = Mulai demo + Pilih skenario */}
              <div className="mt-8 flex flex-wrap items-center gap-3.5">
                <button
                  type="button"
                  onClick={() => openDemoPath('/kegiatan')}
                  className="focus-on-dark inline-flex min-h-[54px] items-center gap-3 rounded-full bg-white pl-6 pr-2.5 text-sm font-bold text-ink shadow-sm transition-colors hover:bg-surface-subtle sm:text-base"
                >
                  <span className="hidden sm:inline">Coba demo LPJin</span>
                  <span className="sm:hidden">Mulai demo</span>
                  <span className="flex h-10 w-10 items-center justify-center rounded-full bg-ink text-white">
                    <IconArrowRight className="h-4 w-4" />
                  </span>
                </button>

                <Link
                  to="/register"
                  className="focus-on-dark hidden min-h-[54px] items-center justify-center rounded-full border-[1.5px] border-white/60 bg-[#163A5F]/80 px-7 text-base font-semibold text-white transition-colors hover:bg-[#163A5F] active:bg-[#0B2948] sm:inline-flex"
                >
                  Buat akun
                </Link>

                <Link
                  to="/skenario"
                  className="focus-on-dark inline-flex min-h-[54px] items-center justify-center rounded-full border-[1.5px] border-white/60 bg-[#163A5F]/80 px-6 text-sm font-semibold text-white transition-colors hover:bg-[#163A5F] active:bg-[#0B2948] sm:hidden"
                >
                  Pilih skenario
                </Link>
              </div>
            </div>

            {/* Concrete Product Proof Mini-UI Card: Toko Maju BKT-004 */}
            <div className="md:col-span-5 md:flex md:justify-end">
              <button
                type="button"
                onClick={() => openDemoPath('/kegiatan/keg-workshop-2026/gerbang-1?bukti=BKT-004')}
                className="group w-full max-w-[364px] overflow-hidden rounded-[18px] bg-white text-left text-ink shadow-lg transition-transform duration-150 hover:-translate-y-0.5 focus-visible:outline-3 focus-visible:outline-[#FBC44D]"
              >
                <div className="px-5 pt-4 pb-3.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-lg font-bold text-ink">Toko Maju</span>
                    <span className="font-mono text-xs font-semibold text-ink-muted">BKT-004</span>
                  </div>
                  <div className="mt-2.5 space-y-1.5 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-ink-secondary">Nominal terbaca</span>
                      <span className="font-mono font-bold tabular-nums text-ink">Rp175.000</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-ink-secondary">Total rincian nota</span>
                      <span className="font-mono font-bold tabular-nums text-ink">Rp165.000</span>
                    </div>
                  </div>
                </div>
                <div className="flex items-center justify-between bg-amber-tint px-5 py-3 text-sm font-bold text-amber-text">
                  <span className="inline-flex items-center gap-2">
                    <IconAlert className="h-4 w-4 shrink-0" />
                    <span>Selisih Rp10.000</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 transition-transform group-hover:translate-x-0.5">
                    <span>Periksa nota</span>
                    <IconArrowRight className="h-4 w-4" />
                  </span>
                </div>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* ============================================================
          SECTION 02 — BUKTI PERMASALAHAN DARI SURVEI TIM (10 DARI 11)
         ============================================================ */}
      <section className="bg-paper py-16 sm:py-20">
        <div className="mx-auto grid max-w-[1248px] gap-8 px-5 sm:px-10 md:grid-cols-12 md:items-start">
          <div className="md:col-span-6">
            <p className="text-6xl font-extrabold leading-none tracking-tight text-teal sm:text-7xl lg:text-[84px]">
              10 dari 11
            </p>
            <h2 className="mt-3 text-2xl font-bold tracking-tight text-ink sm:text-[31px]">
              responden pernah merevisi LPJ.
            </h2>
          </div>

          <div className="md:col-span-6 md:pt-2">
            <p className="text-lg leading-relaxed text-ink sm:text-[22px] sm:leading-[1.42]">
              LPJin menandai selisih nominal, bukti yang belum lengkap, dan belanja di luar anggaran sebelum laporan disusun.
            </p>
            <p className="mt-4 text-sm leading-relaxed text-ink-muted">
              Survei tim LPJin terhadap 11 bendahara dan mantan bendahara dari 7 kampus, Desember 2026.
            </p>
          </div>
        </div>
      </section>

      {/* ============================================================
          SECTION 03 — TIGA TAHAP PEMERIKSAAN (SEIMBANG + INTERACTIVE STATES)
         ============================================================ */}
      <section id="cara-kerja" className="bg-surface py-16 sm:py-24">
        <div className="mx-auto max-w-[1248px] px-5 sm:px-10">
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <h2 className="text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">
              Tiga tahap pemeriksaan
            </h2>
            <p className="max-w-sm text-sm leading-relaxed text-ink-secondary">
              Bendahara menyetujui setiap tahap sebelum LPJin melanjutkan penyusunan laporan.
            </p>
          </div>

          <div className="mt-10 grid gap-5 md:grid-cols-3">
            {/* 01 Periksa nota */}
            <button
              type="button"
              onClick={() => openDemoPath('/kegiatan/keg-workshop-2026/gerbang-1')}
              className="group flex min-h-[212px] flex-col justify-between rounded-[18px] bg-step-blue p-6 text-left text-[#1D4E89] transition-colors duration-150 hover:bg-step-blue-hover hover:text-white active:bg-step-blue-press"
            >
              <div className="flex items-center justify-between">
                <span className="font-mono text-sm font-bold">01</span>
                <IconSearch className="h-5 w-5" />
              </div>
              <div className="mt-6">
                <h3 className="text-2xl font-bold tracking-tight">Periksa nota</h3>
                <p className="mt-2 text-sm leading-relaxed opacity-90 sm:text-base">
                  Bandingkan tanggal dan nominal dengan foto nota asli.
                </p>
              </div>
            </button>

            {/* 02 Cek anggaran */}
            <button
              type="button"
              onClick={() => navigate('/simulasi-rab')}
              className="group flex min-h-[212px] flex-col justify-between rounded-[18px] bg-step-mint p-6 text-left text-teal transition-colors duration-150 hover:bg-step-mint-hover hover:text-white active:bg-step-mint-press"
            >
              <div className="flex items-center justify-between">
                <span className="font-mono text-sm font-bold">02</span>
                <IconPie className="h-5 w-5" />
              </div>
              <div className="mt-6">
                <h3 className="text-2xl font-bold tracking-tight">Cek anggaran</h3>
                <p className="mt-2 text-sm leading-relaxed opacity-90 sm:text-base">
                  Bandingkan harga dan total belanja dengan batas di RAB.
                </p>
              </div>
            </button>

            {/* 03 Tinjau laporan */}
            <button
              type="button"
              onClick={() => openDemoPath('/kegiatan/keg-workshop-2026/gerbang-3')}
              className="group flex min-h-[212px] flex-col justify-between rounded-[18px] bg-step-slate p-6 text-left text-[#344D6A] transition-colors duration-150 hover:bg-step-slate-hover hover:text-white active:bg-step-slate-press"
            >
              <div className="flex items-center justify-between">
                <span className="font-mono text-sm font-bold">03</span>
                <IconDocument className="h-5 w-5" />
              </div>
              <div className="mt-6">
                <h3 className="text-2xl font-bold tracking-tight">Tinjau laporan</h3>
                <p className="mt-2 text-sm leading-relaxed opacity-90 sm:text-base">
                  Periksa buku kas dan LPJ sebelum mengunduh file Excel dan Word.
                </p>
              </div>
            </button>
          </div>
        </div>
      </section>

      {/* ============================================================
          SECTION 04 — FOOTER & CTA
         ============================================================ */}
      <footer className="bg-[#111921] py-12 text-white">
        <div className="mx-auto flex max-w-[1248px] flex-col items-start justify-between gap-6 px-5 sm:flex-row sm:items-center sm:px-10">
          <div>
            <a href="#beranda" className="focus-on-dark rounded-[8px] py-1">
              <BrandLogo light />
            </a>
            <p className="mt-2 text-xs text-white/70">
              Tim Kami Ke Sini Naik Onta, Universitas Gunadarma. Seluruh data demo bersifat sintetis.
            </p>
          </div>

          <Link
            to="/register"
            className="focus-on-dark inline-flex min-h-[54px] items-center gap-3 rounded-full bg-white pl-6 pr-2.5 text-sm font-bold text-ink transition-colors hover:bg-surface-subtle"
          >
            <span>Buat akun</span>
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-ink text-white">
              <IconArrowRight className="h-4 w-4" />
            </span>
          </Link>
        </div>
      </footer>
    </div>
  );
};
