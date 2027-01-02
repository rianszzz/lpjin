import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { openCookiePreferences } from '../lib/analytics';
import { BrandLogo, IconClose, IconInstagram, IconMail, IconMenu } from './Icons';

export interface BreadcrumbItem {
  label: string;
  to?: string;
}

export const Breadcrumbs: React.FC<{ items: BreadcrumbItem[] }> = ({ items }) => (
  <nav aria-label="Breadcrumb" className="mb-5 text-sm text-ink-secondary">
    <ol className="flex flex-wrap items-center gap-2">
      {items.map((item, idx) => {
        const isLast = idx === items.length - 1;
        return (
          <li key={`${item.label}-${idx}`} className="inline-flex items-center gap-2">
            {idx > 0 && (
              <span aria-hidden="true" className="text-ink-secondary/60">
                /
              </span>
            )}
            {item.to && !isLast ? (
              <Link
                to={item.to}
                className="inline-flex min-h-[44px] items-center hover:text-ink hover:underline"
              >
                {item.label}
              </Link>
            ) : (
              <span
                aria-current={isLast ? 'page' : undefined}
                className="font-semibold text-ink"
              >
                {item.label}
              </span>
            )}
          </li>
        );
      })}
    </ol>
  </nav>
);

interface PublicHeaderProps {
  overlay?: boolean;
}

const NAV_ITEMS = [
  { label: 'Cara kerja', to: '/#cara-kerja', isHash: true },
  { label: 'Simulasi RAB', to: '/simulasi-rab', isHash: false },
  { label: 'Skenario', to: '/skenario', isHash: false },
];

export const PublicHeader: React.FC<PublicHeaderProps> = ({ overlay = false }) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const { pathname } = useLocation();

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  const handleHashClick = (e: React.MouseEvent<HTMLAnchorElement>, to: string) => {
    setMenuOpen(false);
    if (pathname === '/' && to.startsWith('/#')) {
      const target = document.getElementById(to.slice(2));
      if (target) {
        e.preventDefault();
        target.scrollIntoView();
      }
    }
  };

  return (
    <header className={overlay ? 'relative z-20 w-full' : 'w-full bg-surface'}>
      <a
        href="#konten-utama"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-[6px] focus:bg-teal focus:px-4 focus:py-2.5 focus:text-sm focus:font-semibold focus:text-white"
      >
        Lewati ke konten utama
      </a>
      <div className="mx-auto flex w-full max-w-[1200px] items-center justify-between gap-4 px-5 py-4 sm:px-8">
        <Link
          to="/"
          aria-label="Beranda LPJin"
          className={`inline-flex min-h-[44px] items-center rounded-[6px] ${overlay ? 'focus-on-dark' : ''}`}
        >
          <BrandLogo light={overlay} />
        </Link>

        <nav aria-label="Navigasi utama" className="hidden items-center gap-7 md:flex">
          {NAV_ITEMS.map((item) => {
            const active = !item.isHash && pathname === item.to;
            return (
              <Link
                key={item.to}
                to={item.to}
                onClick={(e) => item.isHash && handleHashClick(e, item.to)}
                className={`inline-flex min-h-[44px] items-center text-sm font-semibold transition-colors ${
                  overlay
                    ? `focus-on-dark ${active ? 'text-white underline underline-offset-8' : 'text-white/90 hover:text-white'}`
                    : active
                      ? 'text-teal underline underline-offset-8'
                      : 'text-ink-secondary hover:text-ink'
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="hidden items-center gap-3 md:flex">
          <Link
            to="/login"
            className={`inline-flex min-h-[44px] items-center justify-center rounded-[6px] px-4 text-sm font-semibold transition-colors ${
              overlay
                ? 'focus-on-dark bg-white text-ink hover:bg-surface-subtle'
                : 'bg-teal text-white hover:bg-teal-deep'
            }`}
          >
            Masuk
          </Link>
        </div>

        <button
          type="button"
          onClick={() => setMenuOpen((prev) => !prev)}
          aria-expanded={menuOpen}
          aria-controls="mobile-public-nav"
          aria-label={menuOpen ? 'Tutup menu navigasi' : 'Buka menu navigasi'}
          className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[6px] md:hidden ${
            overlay
              ? 'focus-on-dark border border-white/25 bg-ink/75 text-white hover:bg-ink/90'
              : 'bg-surface-subtle text-ink hover:bg-border-subtle/50'
          }`}
        >
          {menuOpen ? <IconClose className="h-5 w-5" /> : <IconMenu className="h-5 w-5" />}
        </button>
      </div>

      {menuOpen && (
        <nav
          id="mobile-public-nav"
          aria-label="Navigasi seluler"
          className="border-t border-border-subtle bg-surface px-5 py-4 shadow-lg md:hidden" /* taste-skill-ignore */
        >
          <div className="mx-auto flex max-w-[1200px] flex-col gap-1">
            {NAV_ITEMS.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                onClick={(e) => (item.isHash ? handleHashClick(e, item.to) : setMenuOpen(false))}
                className="flex min-h-[44px] items-center rounded-[6px] px-3 text-base font-semibold text-ink hover:bg-surface-subtle"
              >
                {item.label}
              </Link>
            ))}
            <div className="mt-3 grid grid-cols-2 gap-2 pt-2">
              <Link
                to="/login"
                onClick={() => setMenuOpen(false)}
                className="inline-flex min-h-[44px] items-center justify-center rounded-[6px] bg-teal px-4 text-sm font-semibold text-white hover:bg-teal-deep"
              >
                Masuk
              </Link>
              <Link
                to="/register"
                onClick={() => setMenuOpen(false)}
                className="inline-flex min-h-[44px] items-center justify-center rounded-[6px] border border-border-control px-4 text-sm font-semibold text-ink hover:bg-surface-subtle"
              >
                Buat akun
              </Link>
            </div>
          </div>
        </nav>
      )}
    </header>
  );
};

export const PublicFooter: React.FC = () => {
  const year = new Date().getFullYear();

  return (
    <footer id="public-footer" className="bg-[#111917] text-white">
      <div className="mx-auto w-full max-w-[1200px] px-5 py-14 sm:px-8 sm:py-16">
        <div className="grid gap-10 md:grid-cols-12">
          <div className="md:col-span-4">
            <Link to="/" aria-label="Beranda LPJin" className="focus-on-dark inline-flex min-h-[44px] items-center rounded-[6px]">
              <BrandLogo light />
            </Link>
            <p className="mt-4 max-w-sm text-base leading-relaxed text-white/80">
              Alat pemeriksa nota, kepatuhan RAB, dan penyusun buku kas serta LPJ untuk bendahara organisasi kampus.
            </p>
          </div>

          <div className="md:col-span-2">
            <h2 className="text-base font-bold text-white">Navigasi</h2>
            <ul className="mt-4 space-y-1 text-base text-white/80">
              <li>
                <Link to="/" className="focus-on-dark inline-flex min-h-[44px] items-center hover:text-white">
                  Beranda
                </Link>
              </li>
              <li>
                <Link to="/simulasi-rab" className="focus-on-dark inline-flex min-h-[44px] items-center hover:text-white">
                  Simulasi RAB
                </Link>
              </li>
              <li>
                <Link to="/skenario" className="focus-on-dark inline-flex min-h-[44px] items-center hover:text-white">
                  Skenario demo
                </Link>
              </li>
              <li>
                <Link to="/login" className="focus-on-dark inline-flex min-h-[44px] items-center hover:text-white">
                  Masuk akun
                </Link>
              </li>
              <li>
                <Link to="/register" className="focus-on-dark inline-flex min-h-[44px] items-center hover:text-white">
                  Buat akun
                </Link>
              </li>
            </ul>
          </div>

          <div className="md:col-span-3">
            <h2 className="text-base font-bold text-white">Legal</h2>
            <ul className="mt-4 space-y-1 text-base text-white/80">
              <li>
                <Link to="/privasi" className="focus-on-dark inline-flex min-h-[44px] items-center hover:text-white">
                  Kebijakan Privasi
                </Link>
              </li>
              <li>
                <Link to="/syarat-ketentuan" className="focus-on-dark inline-flex min-h-[44px] items-center hover:text-white">
                  Syarat &amp; Ketentuan
                </Link>
              </li>
              <li>
                <Link to="/cookie" className="focus-on-dark inline-flex min-h-[44px] items-center hover:text-white">
                  Kebijakan Cookie
                </Link>
              </li>
              <li>
                <Link to="/pengembalian-dana" className="focus-on-dark inline-flex min-h-[44px] items-center hover:text-white">
                  Pengembalian Dana
                </Link>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => openCookiePreferences()}
                  className="focus-on-dark inline-flex min-h-[44px] items-center text-left hover:text-white"
                >
                  Preferensi cookie
                </button>
              </li>
            </ul>
          </div>

          <div className="md:col-span-3">
            <h2 className="text-base font-bold text-white">Kontak tim</h2>
            <ul className="mt-4 space-y-1 text-base text-white/80">
              <li>
                <a
                  href="mailto:ryandraa27@gmail.com"
                  className="focus-on-dark inline-flex min-h-[44px] items-center gap-2.5 hover:text-white"
                >
                  <IconMail className="h-4 w-4 shrink-0 text-[#8EE3C8]" />
                  <span>ryandraa27@gmail.com</span>
                </a>
              </li>
              <li>
                <a
                  href="https://www.instagram.com/lpj1in"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="focus-on-dark inline-flex min-h-[44px] items-center gap-2.5 hover:text-white"
                >
                  <IconInstagram className="h-4 w-4 shrink-0 text-[#8EE3C8]" />
                  <span>@lpj1in</span>
                </a>
              </li>
            </ul>
            <p className="mt-3 text-sm leading-relaxed text-white/80">
              Universitas Gunadarma, Jl. Margonda Raya No. 100, Depok, Jawa Barat
            </p>
            <p className="mt-2 text-sm leading-relaxed text-white/75">
              Respons tim dukungan maksimal 1x24 jam pada hari kerja.
            </p>
          </div>
        </div>

        <div className="mt-12 flex flex-col gap-2 bg-white/5 px-5 py-4 text-sm text-white/80 sm:flex-row sm:items-center sm:justify-between">
          <p>&copy; {year} LPJin. Seluruh hak cipta dilindungi.</p>
          <p>Foto sampul kampus digunakan untuk ilustrasi LPJin. Seluruh simulasi publik memakai data contoh.</p>
        </div>
      </div>
    </footer>
  );
};
