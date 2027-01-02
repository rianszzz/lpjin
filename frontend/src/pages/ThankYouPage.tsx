import React from 'react';
import { Link, useSearchParams } from 'react-router';
import { usePageMeta } from '../lib/meta';
import { Breadcrumbs, PublicFooter, PublicHeader } from '../components/PublicLayout';
import { IconArrowRight, IconCheckCircle } from '../components/Icons';

export const ThankYouPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const isRegister = searchParams.get('jenis') === 'daftar';

  usePageMeta(
    'Terima Kasih | LPJin',
    'Konfirmasi pendaftaran akun atau pengiriman pesan di LPJin beserta langkah selanjutnya.',
  );

  return (
    <div className="flex min-h-dvh flex-col bg-canvas text-ink">
      <PublicHeader />

      <main
        id="konten-utama"
        className="mx-auto w-full max-w-[1200px] flex-1 px-5 py-10 sm:px-8 sm:py-16"
      >
        <Breadcrumbs
          items={[
            { label: 'Beranda', to: '/' },
            { label: 'Terima kasih' },
          ]}
        />

        <div className="mx-auto max-w-2xl rounded-[8px] border border-border-subtle bg-surface p-6 sm:p-10">
          <div className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-teal/10 text-teal">
            <IconCheckCircle className="h-7 w-7" />
          </div>

          <h1 className="mt-5 text-[28px] leading-[1.15] font-extrabold tracking-[-0.02em] text-ink sm:text-[34px]">
            {isRegister ? 'Terima kasih, akun Anda terdaftar' : 'Terima kasih telah menghubungi LPJin'}
          </h1>

          <p className="mt-3 text-base leading-relaxed text-ink-secondary">
            {isRegister
              ? 'Pendaftaran akun LPJin Anda telah kami terima. Ikuti langkah singkat di bawah ini agar Anda bisa segera membuka ruang kerja kegiatan.'
              : 'Permintaan Anda telah kami catat. Jika Anda baru saja membuat akun, pastikan email Anda sudah diverifikasi sebelum masuk ke ruang kerja.'}
          </p>

          <div className="mt-6 rounded-[6px] border border-border-subtle bg-surface-subtle p-4 sm:p-5">
            <h2 className="text-sm font-bold text-ink">Langkah selanjutnya</h2>
            <ol className="mt-2.5 list-decimal space-y-2 pl-5 text-sm leading-relaxed text-ink-secondary">
              <li>Buka kotak masuk atau folder spam pada email yang Anda daftarkan untuk menemukan tautan verifikasi.</li>
              <li>Klik tautan verifikasi email tersebut untuk mengaktifkan akun LPJin Anda.</li>
              <li>Masuk ke ruang kerja LPJin, lalu buat kegiatan baru atau coba simulasi RAB terlebih dahulu.</li>
            </ol>
          </div>

          <p className="mt-5 text-sm leading-relaxed text-ink-secondary">
            Jika mengalami kendala verifikasi, hubungi{' '}
            <a href="mailto:ryandraa27@gmail.com" className="font-semibold text-teal underline">
              ryandraa27@gmail.com
            </a>{' '}
            (balasan maks. 1x24 jam hari kerja).
          </p>

          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              to="/login"
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[6px] bg-teal px-5 text-sm font-bold text-white transition-colors hover:bg-teal-deep"
            >
              <span>Masuk ke akun</span>
              <IconArrowRight className="h-4 w-4 shrink-0" />
            </Link>
            <Link
              to="/simulasi-rab"
              className="inline-flex min-h-[44px] items-center justify-center rounded-[6px] border border-border-control bg-surface px-5 text-sm font-semibold text-ink transition-colors hover:bg-surface-subtle"
            >
              Coba simulasi RAB
            </Link>
            <Link
              to="/"
              className="inline-flex min-h-[44px] items-center justify-center rounded-[6px] px-4 text-sm font-semibold text-ink-secondary transition-colors hover:bg-surface-subtle hover:text-ink"
            >
              Kembali ke beranda
            </Link>
          </div>
        </div>
      </main>

      <PublicFooter />
    </div>
  );
};
