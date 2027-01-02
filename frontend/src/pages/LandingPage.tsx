import React, { Suspense, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { usePageMeta } from '../lib/meta';
import { PublicFooter, PublicHeader } from '../components/PublicLayout';
import { IconAlert, IconArrowRight, IconCheck, IconClose } from '../components/Icons';

const LandingBelowFold = React.lazy(() => import('./LandingBelowFold'));

export const LandingPage: React.FC = () => {
  usePageMeta(
    'LPJin: Dari nota panitia ke laporan akhir',
    'Cocokkan bukti belanja dengan RAB hingga harga satuan. Periksa buku kas dan LPJ sebelum diserahkan.',
  );

  const heroRef = useRef<HTMLElement>(null);
  const [heroCorrected, setHeroCorrected] = useState(false);
  const [heroVisible, setHeroVisible] = useState(true);
  const [footerVisible, setFooterVisible] = useState(false);
  const [ctaDismissed, setCtaDismissed] = useState(false);

  useEffect(() => {
    const heroEl = heroRef.current;
    if (!heroEl || typeof IntersectionObserver === 'undefined') return;

    const footerEl = document.getElementById('public-footer') ?? document.querySelector('footer');
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.target === heroEl) {
            setHeroVisible(entry.isIntersecting);
          } else if (footerEl && entry.target === footerEl) {
            setFooterVisible(entry.isIntersecting);
          }
        });
      },
      { threshold: 0 },
    );

    observer.observe(heroEl);
    if (footerEl) observer.observe(footerEl);

    return () => {
      observer.disconnect();
    };
  }, []);

  useEffect(() => {
    const root = heroRef.current;
    if (!root) return;

    const heroReveals = Array.from(root.querySelectorAll<HTMLElement>('.lpj-reveal'));
    const heroMediaEls = Array.from(root.querySelectorAll<HTMLElement>('.lpj-hero-media'));
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (reducedMotion) {
      heroReveals.forEach((el) => el.classList.add('lpj-visible'));
      heroMediaEls.forEach((el) => el.classList.add('lpj-visible'));
      return;
    }

    let raf2 = 0;
    const raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        heroMediaEls.forEach((el) => el.classList.add('lpj-visible'));
        heroReveals.forEach((el) => el.classList.add('lpj-visible'));
      });
    });

    return () => {
      window.cancelAnimationFrame(raf1);
      window.cancelAnimationFrame(raf2);
    };
  }, []);

  return (
    <div className="flex min-h-dvh flex-col bg-canvas text-ink">
      {/* Section 1: Hero dengan foto kampus dan fragmen produk BKT-004 */}
      <section
        ref={heroRef}
        className="relative flex min-h-[540px] flex-col overflow-hidden bg-[#101413] text-white sm:min-h-[600px] lg:min-h-[660px]"
      >
        <picture className="pointer-events-none absolute inset-0 block h-full w-full">
          <source srcSet="/hero-campus-sm.webp 800w, /hero-campus.webp 1600w" sizes="100vw" type="image/webp" />
          <img
            src="/hero-campus.jpg"
            alt="Mahasiswa panitia kegiatan kampus memeriksa nota belanja dan anggaran kegiatan"
            width={1600}
            height={728}
            fetchPriority="high"
            decoding="async"
            className="lpj-hero-media h-full w-full object-cover object-center md:object-[64%_center]"
          />
        </picture>

        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'linear-gradient(90deg, rgba(16,20,19,0.88) 0%, rgba(16,20,19,0.68) 54%, rgba(16,20,19,0.34) 100%)',
          }}
          aria-hidden="true"
        />

        <PublicHeader overlay />

        <div className="relative z-10 mx-auto flex w-full max-w-[1200px] flex-1 items-center px-5 pt-8 pb-12 sm:px-8 sm:pt-12 sm:pb-16">
          <div className="grid w-full grid-cols-1 items-end gap-8 lg:grid-cols-12 lg:gap-10">
            <div className="lg:col-span-7">
              <h1 className="max-w-[16ch] text-[32px] leading-[1.08] font-extrabold tracking-[-0.025em] text-white sm:text-[44px] lg:text-[56px]">
                Dari nota panitia ke laporan akhir.
              </h1>
              <p className="mt-5 max-w-[46ch] text-base leading-relaxed text-white/90 sm:text-xl sm:leading-relaxed">
                Cocokkan bukti belanja dengan RAB hingga harga satuan. Periksa buku kas dan LPJ sebelum diserahkan.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link
                  to="/simulasi-rab"
                  className="focus-on-dark inline-flex min-h-[48px] items-center justify-center gap-2 rounded-[6px] bg-white px-5 text-base font-bold text-ink transition-colors hover:bg-surface-subtle"
                >
                  <span>Coba simulasi RAB</span>
                  <IconArrowRight className="h-4 w-4 shrink-0" />
                </Link>
                <Link
                  to="/register"
                  className="focus-on-dark inline-flex min-h-[48px] items-center justify-center rounded-[6px] border border-white/60 bg-[#101413]/70 px-5 text-base font-semibold text-white transition-colors hover:bg-[#101413]/90"
                >
                  Buat akun
                </Link>
              </div>
            </div>

            <div
              data-reveal="hero"
              style={{ transitionDelay: '220ms' }}
              className="lpj-reveal lg:col-span-5"
            >
              <div
                data-ui="true"
                className="w-full overflow-hidden rounded-[8px] border border-border-subtle bg-surface text-ink"
              >
                <div className="p-5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-xl font-bold text-ink">Toko Maju</p>
                    <span className="text-sm font-semibold text-ink-muted tabular-nums">
                      BKT-004 (Contoh nota)
                    </span>
                  </div>

                  <div className="mt-4 space-y-2.5 text-base">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-ink-secondary">Nominal terbaca</span>
                      <span className="font-bold text-ink tabular-nums">
                        {heroCorrected ? 'Rp165.000' : 'Rp175.000'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-ink-secondary">Total rincian nota</span>
                      <span className="font-bold text-ink tabular-nums">Rp165.000</span>
                    </div>
                  </div>
                </div>

                <div
                  aria-live="polite"
                  className={`flex items-center justify-between gap-3 px-5 py-3 text-sm font-bold ${
                    heroCorrected ? 'bg-ok-bg text-ok-text' : 'bg-amber-tint text-amber-text'
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    {heroCorrected ? (
                      <IconCheck className="h-4 w-4 shrink-0" />
                    ) : (
                      <IconAlert className="h-4 w-4 shrink-0" />
                    )}
                    <span>
                      {heroCorrected ? 'Cocok dengan rincian nota' : 'Selisih hitung Rp10.000'}
                    </span>
                  </span>
                  <span className="tabular-nums">{heroCorrected ? 'Rp0' : '+Rp10.000'}</span>
                </div>

                <div className="grid grid-cols-1 gap-2 bg-surface-subtle p-3 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setHeroCorrected((prev) => !prev)}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-[6px] bg-teal px-3 text-sm font-bold text-white transition-colors hover:bg-teal-deep"
                  >
                    {heroCorrected ? 'Kembalikan Rp175.000' : 'Koreksi ke Rp165.000'}
                  </button>
                  <Link
                    to="/login"
                    className="inline-flex min-h-[44px] items-center justify-center rounded-[6px] border border-border-control bg-surface px-3 text-sm font-semibold text-ink transition-colors hover:bg-canvas"
                  >
                    Masuk untuk memeriksa
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <Suspense fallback={<main id="konten-utama" className="min-h-[400px] flex-1 bg-canvas" />}>
        <LandingBelowFold />
      </Suspense>

      <PublicFooter />

      {!heroVisible && !footerVisible && !ctaDismissed && (
        <aside
          aria-label="Aksi cepat"
          className="lpj-sticky-cta fixed inset-x-0 bottom-0 z-30 border-t border-border-subtle bg-surface/95 px-4 pt-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] md:hidden"
        >
          <div className="mx-auto flex max-w-[1200px] items-center gap-2">
            <Link
              to="/simulasi-rab"
              className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-[6px] bg-teal px-3 text-center text-sm font-bold text-white transition-colors hover:bg-teal-deep"
            >
              Coba simulasi RAB
            </Link>
            <Link
              to="/register"
              className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-[6px] border border-border-control bg-surface px-3.5 text-sm font-semibold text-ink transition-colors hover:bg-surface-subtle"
            >
              Buat akun
            </Link>
            <button
              type="button"
              onClick={() => setCtaDismissed(true)}
              aria-label="Tutup bilah aksi"
              className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-[6px] text-ink-secondary transition-colors hover:bg-surface-subtle hover:text-ink"
            >
              <IconClose className="h-5 w-5" />
            </button>
          </div>
        </aside>
      )}
    </div>
  );
};
