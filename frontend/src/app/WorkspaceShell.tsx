import React from 'react';
import { Link, NavLink, useNavigate, useParams } from 'react-router';
import { useAppStore } from '../features/demo/demoStore';
import { BrandLogo, IconActivity } from '../components/Icons';
import { AgentDrawer } from '../features/agent/AgentDrawer';
import { statusKegiatanLabel } from '../lib/format';
import { StatusBadge } from '../components/Primitives';

export const WorkspaceShell: React.FC<{ children: React.ReactNode; showStepper?: boolean }> = ({
  children,
  showStepper = true,
}) => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { session, activeOrg, kegiatanList, setDrawerOpen, switchDemoRole, logout } = useAppStore();
  const activeKegiatan = kegiatanList.find((k) => k.id === id) || kegiatanList[0];
  const kegId = activeKegiatan?.id || 'keg-workshop-2026';

  const steps = [
    { num: '1', label: 'Persiapan & Bukti', to: `/kegiatan/${kegId}/persiapan` },
    { num: '2', label: 'Gerbang 1: Ekstraksi', to: `/kegiatan/${kegId}/gerbang-1` },
    { num: '3', label: 'Gerbang 2: Kepatuhan', to: `/kegiatan/${kegId}/gerbang-2` },
    { num: '4', label: 'Gerbang 3: Dokumen', to: `/kegiatan/${kegId}/gerbang-3` },
    { num: '5', label: 'Jejak Audit', to: `/kegiatan/${kegId}/audit` },
  ];

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <header className="sticky top-0 z-30 border-b border-border-subtle bg-surface">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex flex-wrap items-center gap-3">
            <Link to="/" className="rounded-[6px] py-1">
              <BrandLogo />
            </Link>
            <span className="hidden text-border-subtle sm:inline">/</span>
            <Link
              to="/kegiatan"
              className="rounded-[6px] border border-border-subtle bg-surface-subtle px-2.5 py-1 text-xs font-semibold text-ink hover:bg-teal-tint hover:text-teal-deep"
            >
              {activeOrg.singkatan || activeOrg.nama}
            </Link>
            {showStepper && activeKegiatan && (
              <span className="hidden max-w-xs truncate text-sm font-semibold text-ink md:inline">
                {activeKegiatan.nama}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {session?.mode === 'demo' && (
              <div className="inline-flex items-center rounded-[8px] border border-border-subtle bg-surface-subtle p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => switchDemoRole('bendahara')}
                  className={`min-h-[36px] rounded-[6px] px-2.5 font-semibold ${
                    session.peran === 'bendahara' ? 'bg-teal text-white' : 'text-ink-secondary'
                  }`}
                >
                  Bendahara
                </button>
                <button
                  type="button"
                  onClick={() => switchDemoRole('peninjau')}
                  className={`min-h-[36px] rounded-[6px] px-2.5 font-semibold ${
                    session.peran === 'peninjau' ? 'bg-teal text-white' : 'text-ink-secondary'
                  }`}
                >
                  Peninjau
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-[8px] border border-border-subtle bg-surface px-3 text-sm font-semibold text-ink hover:bg-surface-subtle"
            >
              <IconActivity className="h-4 w-4 text-teal" />
              <span>Panel Agen</span>
            </button>

            <button
              type="button"
              onClick={() => {
                logout();
                navigate('/');
              }}
              className="min-h-[44px] rounded-[8px] border border-border-subtle px-3 text-sm font-semibold text-ink-secondary hover:bg-surface-subtle"
            >
              Keluar
            </button>
          </div>
        </div>

        {showStepper && activeKegiatan && (
          <nav aria-label="Tahapan penyusunan LPJ" className="border-t border-border-subtle bg-surface-subtle/60">
            <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 overflow-x-auto px-4 py-2 sm:px-6">
              <ol className="flex items-center gap-1.5 whitespace-nowrap">
                {steps.map((s) => (
                  <li key={s.to}>
                    <NavLink
                      to={s.to}
                      className={({ isActive }) =>
                        `inline-flex min-h-[40px] items-center gap-2 rounded-[8px] px-3 text-xs font-semibold transition-colors sm:text-sm ${
                          isActive
                            ? 'bg-teal text-white'
                            : 'text-ink-secondary hover:bg-surface hover:text-ink'
                        }`
                      }
                    >
                      <span className="font-mono text-xs opacity-80">{s.num}</span>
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
