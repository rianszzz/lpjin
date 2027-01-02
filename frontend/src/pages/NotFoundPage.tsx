import React from 'react';
import { Link } from 'react-router';
import { usePageMeta } from '../lib/meta';
import { Breadcrumbs, PublicFooter, PublicHeader } from '../components/PublicLayout';
import { IconArrowRight } from '../components/Icons';

export const NotFoundPage: React.FC = () => {
  usePageMeta(
    'Halaman tidak ditemukan | LPJin',
    'Halaman yang Anda cari tidak tersedia di LPJin.',
  );

  return (
    <div className="flex min-h-dvh flex-col bg-canvas text-ink">
      <PublicHeader />

      <main
        id="konten-utama"
        className="mx-auto flex w-full max-w-[1200px] flex-1 items-center justify-center px-5 py-16 sm:px-8"
      >
        <div className="w-full max-w-xl">
          <Breadcrumbs
            items={[
              { label: 'Beranda', to: '/' },
              { label: 'Halaman tidak ditemukan' },
            ]}
          />

          <div className="rounded-[8px] bg-surface p-6 sm:p-10">
            <p className="text-[48px] leading-none font-extrabold tracking-[-0.03em] text-teal tabular-nums sm:text-[56px]">
              404
            </p>
            <h1 className="mt-4 text-[28px] leading-[1.15] font-extrabold tracking-[-0.02em] text-ink sm:text-[32px]">
              Halaman tidak ditemukan
            </h1>
            <p className="mt-3 text-base leading-relaxed text-ink-secondary">
              Tautan yang Anda buka mungkin sudah dipindahkan atau tidak tersedia.
            </p>

            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                to="/"
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[6px] bg-teal px-5 text-sm font-bold text-white transition-colors hover:bg-teal-deep"
              >
                <span>Kembali ke beranda</span>
                <IconArrowRight className="h-4 w-4 shrink-0" />
              </Link>
              <Link
                to="/simulasi-rab"
                className="inline-flex min-h-[44px] items-center justify-center rounded-[6px] border border-border-control bg-surface px-5 text-sm font-semibold text-ink transition-colors hover:bg-surface-subtle"
              >
                Coba simulasi RAB
              </Link>
              <Link
                to="/skenario"
                className="inline-flex min-h-[44px] items-center justify-center rounded-[6px] border border-border-control bg-surface px-5 text-sm font-semibold text-ink transition-colors hover:bg-surface-subtle"
              >
                Skenario
              </Link>
            </div>
          </div>
        </div>
      </main>

      <PublicFooter />
    </div>
  );
};
