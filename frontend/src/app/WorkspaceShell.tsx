import React, { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate, useParams } from 'react-router';
import { useAppStore } from '../features/demo/demoStore';
import {
  BrandLogo,
  IconActivity,
  IconChevronDown,
  IconClose,
  IconMenu,
} from '../components/Icons';
import { AgentDrawer } from '../features/agent/AgentDrawer';
import { statusKegiatanLabel } from '../lib/format';
import { StatusBadge } from '../components/Primitives';
import { useToast } from '../components/Toast';
import { usePageMeta } from '../lib/meta';

interface WorkspaceShellProps {
  children: React.ReactNode;
  showStepper?: boolean;
  pageTitle?: string;
  pageDescription?: string;
}

export const WorkspaceShell: React.FC<WorkspaceShellProps> = ({
  children,
  showStepper = true,
  pageTitle,
  pageDescription,
}) => {
  const { id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const toast = useToast();
  const { session, activeOrg, kegiatanList, setDrawerOpen, switchDemoRole, logout } = useAppStore();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileStepsOpen, setMobileStepsOpen] = useState(false);

  usePageMeta(pageTitle ? `${pageTitle} | LPJin` : 'Ruang Kerja | LPJin', pageDescription);

  useEffect(() => {
    setMobileMenuOpen(false);
    setMobileStepsOpen(false);
  }, [location.pathname]);

  const activeKegiatan = kegiatanList.find((k) => k.id === id) || kegiatanList[0];
  const kegId = activeKegiatan?.id || 'keg-workshop-2026';

  const steps = [
    { num: '1', label: 'Persiapan & Bukti', to: `/kegiatan/${kegId}/persiapan` },
    { num: '2', label: 'Gerbang 1: Ekstraksi', to: `/kegiatan/${kegId}/gerbang-1` },
    { num: '3', label: 'Gerbang 2: Kepatuhan', to: `/kegiatan/${kegId}/gerbang-2` },
    { num: '4', label: 'Gerbang 3: Dokumen', to: `/kegiatan/${kegId}/gerbang-3` },
    { num: '5', label: 'Jejak Audit', to: `/kegiatan/${kegId}/audit` },
  ];

  const activeStepIndex = Math.max(
    0,
    steps.findIndex((s) => location.pathname === s.to || location.pathname.startsWith(`${s.to}/`)),
  );
  const activeStep = steps[activeStepIndex] || steps[0];

  const handleSwitchRole = (role: 'bendahara' | 'peninjau') => {
    if (session?.peran === role) return;
    switchDemoRole(role);
    toast.info(
      role === 'bendahara'
        ? 'Beralih ke peran Bendahara (akses penuh).'
        : 'Beralih ke peran Peninjau (hanya baca).',
    );
  };

  const handleLogout = () => {
    setMobileMenuOpen(false);
    logout();
    navigate('/');
  };

  return (
    <div data-ui="true" className="min-h-dvh bg-canvas text-ink">
      <header className="sticky top-0 z-30 border-b border-border-subtle bg-surface">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-4 py-2.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <Link to="/" aria-label="Beranda LPJin" className="inline-flex min-h-[44px] shrink-0 items-center rounded-[6px]">
              <BrandLogo />
            </Link>
            <span className="hidden text-border-subtle sm:inline" aria-hidden="true">
              /
            </span>
            <Link
              to="/kegiatan"
              className="inline-flex min-h-[44px] max-w-[140px] items-center truncate rounded-[6px] border border-border-subtle bg-surface-subtle px-2.5 text-xs font-semibold text-ink hover:bg-teal-tint hover:text-teal-deep sm:max-w-none"
            >
              <span className="truncate">{activeOrg.singkatan || activeOrg.nama}</span>
            </Link>
            {session?.mode === 'demo' && (
              <span className="hidden shrink-0 items-center rounded-[6px] bg-amber-tint px-2 py-1 text-xs font-semibold text-amber-text sm:inline-flex">
                Mode Demo
              </span>
            )}
            {showStepper && activeKegiatan && (
              <span className="hidden max-w-xs truncate text-sm font-semibold text-ink lg:inline">
                {activeKegiatan.nama}
              </span>
            )}
          </div>

          {/* Desktop header actions */}
          <div className="hidden items-center gap-2 md:flex">
            {session?.mode === 'demo' && (
              <div
                role="group"
                aria-label="Pilih peran demo"
                className="inline-flex items-center rounded-[6px] border border-border-subtle bg-surface-subtle p-0.5 text-xs"
              >
                <button
                  type="button"
                  aria-pressed={session.peran === 'bendahara'}
                  onClick={() => handleSwitchRole('bendahara')}
                  className={`min-h-[44px] rounded-[6px] px-3 font-semibold transition-colors ${
                    session.peran === 'bendahara'
                      ? 'bg-teal text-white'
                      : 'text-ink-secondary hover:text-ink'
                  }`}
                >
                  Bendahara
                </button>
                <button
                  type="button"
                  aria-pressed={session.peran === 'peninjau'}
                  onClick={() => handleSwitchRole('peninjau')}
                  className={`min-h-[44px] rounded-[6px] px-3 font-semibold transition-colors ${
                    session.peran === 'peninjau'
                      ? 'bg-teal text-white'
                      : 'text-ink-secondary hover:text-ink'
                  }`}
                >
                  Peninjau
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-[6px] border border-border-subtle bg-surface px-3 text-sm font-semibold text-ink hover:bg-surface-subtle"
            >
              <IconActivity className="h-4 w-4 text-teal" />
              <span>Aktivitas Agen</span>
            </button>

            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex min-h-[44px] items-center rounded-[6px] border border-border-subtle px-3 text-sm font-semibold text-ink-secondary hover:bg-surface-subtle"
            >
              Keluar
            </button>
          </div>

          {/* Mobile menu toggle */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-expanded={mobileMenuOpen}
            aria-controls="workspace-mobile-menu"
            aria-label={mobileMenuOpen ? 'Tutup menu navigasi' : 'Buka menu navigasi'}
            className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-[6px] border border-border-subtle bg-surface text-ink hover:bg-surface-subtle md:hidden"
          >
            {mobileMenuOpen ? <IconClose className="h-5 w-5" /> : <IconMenu className="h-5 w-5" />}
          </button>
        </div>

        {/* Mobile menu panel */}
        {mobileMenuOpen && (
          <div
            id="workspace-mobile-menu"
            className="border-t border-border-subtle bg-surface px-4 py-3 md:hidden"
          >
            <div className="space-y-3">
              {showStepper && activeKegiatan && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-[8px] bg-surface-subtle px-3 py-2">
                  <span className="truncate text-sm font-semibold text-ink">{activeKegiatan.nama}</span>
                  {session?.mode === 'demo' && (
                    <span className="inline-flex shrink-0 items-center rounded-[6px] bg-amber-tint px-2 py-0.5 text-xs font-semibold text-amber-text">
                      Mode Demo
                    </span>
                  )}
                </div>
              )}

              {!showStepper && session?.mode === 'demo' && (
                <div className="flex items-center justify-between rounded-[8px] bg-surface-subtle px-3 py-2">
                  <span className="text-xs font-semibold text-ink-secondary">Lingkungan simulasi</span>
                  <span className="inline-flex items-center rounded-[6px] bg-amber-tint px-2 py-0.5 text-xs font-semibold text-amber-text">
                    Mode Demo
                  </span>
                </div>
              )}

              {session?.mode === 'demo' && (
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-ink-secondary">Peran aktif</p>
                  <div
                    role="group"
                    aria-label="Pilih peran demo"
                    className="grid grid-cols-2 gap-1.5 rounded-[6px] border border-border-subtle bg-surface-subtle p-1"
                  >
                    <button
                      type="button"
                      aria-pressed={session.peran === 'bendahara'}
                      onClick={() => handleSwitchRole('bendahara')}
                      className={`min-h-[44px] rounded-[6px] px-3 text-sm font-semibold transition-colors ${
                        session.peran === 'bendahara'
                          ? 'bg-teal text-white'
                          : 'text-ink-secondary hover:text-ink'
                      }`}
                    >
                      Bendahara
                    </button>
                    <button
                      type="button"
                      aria-pressed={session.peran === 'peninjau'}
                      onClick={() => handleSwitchRole('peninjau')}
                      className={`min-h-[44px] rounded-[6px] px-3 text-sm font-semibold transition-colors ${
                        session.peran === 'peninjau'
                          ? 'bg-teal text-white'
                          : 'text-ink-secondary hover:text-ink'
                      }`}
                    >
                      Peninjau
                    </button>
                  </div>
                </div>
              )}

              <div className="grid gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setDrawerOpen(true);
                  }}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[6px] border border-border-subtle bg-surface px-3 text-sm font-semibold text-ink hover:bg-surface-subtle"
                >
                  <IconActivity className="h-4 w-4 text-teal" />
                  <span>Aktivitas Agen</span>
                </button>

                <Link
                  to="/kegiatan"
                  onClick={() => setMobileMenuOpen(false)}
                  className="inline-flex min-h-[44px] w-full items-center justify-center rounded-[6px] border border-border-subtle bg-surface px-3 text-sm font-semibold text-ink hover:bg-surface-subtle"
                >
                  Daftar Kegiatan
                </Link>

                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex min-h-[44px] w-full items-center justify-center rounded-[6px] border border-border-subtle bg-surface-subtle px-3 text-sm font-semibold text-ink-secondary hover:text-ink"
                >
                  Keluar
                </button>
              </div>
            </div>
          </div>
        )}

        {showStepper && activeKegiatan && (
          <nav aria-label="Tahapan penyusunan LPJ" className="border-t border-border-subtle bg-surface-subtle/60">
            {/* Compact mobile step switcher */}
            <div className="px-4 py-2 md:hidden">
              <button
                type="button"
                onClick={() => setMobileStepsOpen((prev) => !prev)}
                aria-expanded={mobileStepsOpen}
                aria-controls="mobile-stepper-list"
                className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-[6px] border border-border-subtle bg-surface px-3 text-left text-sm font-semibold text-ink"
              >
                <span className="truncate tabular-nums">
                  Tahap {activeStepIndex + 1} dari 5: {activeStep.label}
                </span>
                <IconChevronDown
                  className={`h-4 w-4 shrink-0 text-ink-secondary transition-transform ${
                    mobileStepsOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {mobileStepsOpen && (
                <div id="mobile-stepper-list" className="mt-2 space-y-1 rounded-[8px] border border-border-subtle bg-surface p-2">
                  <div className="px-2 py-1">
                    <StatusBadge
                      tone={activeKegiatan.status === 'finalized' ? 'ok' : 'teal'}
                      label={statusKegiatanLabel(activeKegiatan.status)}
                    />
                  </div>
                  <ol className="space-y-1">
                    {steps.map((s) => (
                      <li key={s.to}>
                        <NavLink
                          to={s.to}
                          onClick={() => setMobileStepsOpen(false)}
                          className={({ isActive }) =>
                            `flex min-h-[44px] w-full items-center gap-2.5 rounded-[6px] px-3 text-sm font-semibold transition-colors ${
                              isActive
                                ? 'bg-teal text-white'
                                : 'text-ink-secondary hover:bg-surface-subtle hover:text-ink'
                            }`
                          }
                        >
                          <span className="text-xs font-bold tabular-nums opacity-85">{s.num}</span>
                          <span>{s.label}</span>
                        </NavLink>
                      </li>
                    ))}
                  </ol>
                </div>
              )}
            </div>

            {/* Desktop horizontal stepper */}
            <div className="mx-auto hidden max-w-7xl items-center justify-between gap-3 px-4 py-2 sm:px-6 md:flex">
              <ol className="flex flex-wrap items-center gap-1.5">
                {steps.map((s) => (
                  <li key={s.to}>
                    <NavLink
                      to={s.to}
                      className={({ isActive }) =>
                        `inline-flex min-h-[44px] items-center gap-2 rounded-[6px] px-3 text-sm font-semibold transition-colors ${
                          isActive
                            ? 'bg-teal text-white'
                            : 'text-ink-secondary hover:bg-surface hover:text-ink'
                        }`
                      }
                    >
                      <span className="text-xs font-bold tabular-nums opacity-85">{s.num}</span>
                      <span>{s.label}</span>
                    </NavLink>
                  </li>
                ))}
              </ol>
              <div className="hidden shrink-0 lg:block">
                <StatusBadge
                  tone={activeKegiatan.status === 'finalized' ? 'ok' : 'teal'}
                  label={statusKegiatanLabel(activeKegiatan.status)}
                />
              </div>
            </div>
          </nav>
        )}
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8">{children}</main>
      <AgentDrawer />
    </div>
  );
};
