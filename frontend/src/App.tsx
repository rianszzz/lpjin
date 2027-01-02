import React, { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router';
import { AppStoreProvider, useAppStore } from './features/demo/demoStore';
import { ToastProvider } from './components/Toast';
import { CookieConsent } from './components/CookieConsent';
import { StatePanel } from './components/Primitives';
import { ScrollToTop } from './lib/meta';
import { LandingPage } from './pages/LandingPage';

const AuthPage = lazy(() => import('./pages/AuthPage').then((m) => ({ default: m.AuthPage })));
const AuthCallbackPage = lazy(() =>
  import('./pages/AuthCallbackPage').then((m) => ({ default: m.AuthCallbackPage })),
);
const SkenarioPage = lazy(() => import('./pages/SkenarioPage').then((m) => ({ default: m.SkenarioPage })));
const SimulasiRABPage = lazy(() => import('./pages/SimulasiRABPage').then((m) => ({ default: m.SimulasiRABPage })));
const LegalPage = lazy(() => import('./pages/LegalPage').then((m) => ({ default: m.LegalPage })));
const ThankYouPage = lazy(() => import('./pages/ThankYouPage').then((m) => ({ default: m.ThankYouPage })));
const NotFoundPage = lazy(() => import('./pages/NotFoundPage').then((m) => ({ default: m.NotFoundPage })));
const KegiatanListPage = lazy(() => import('./pages/KegiatanListPage').then((m) => ({ default: m.KegiatanListPage })));
const PersiapanPage = lazy(() => import('./pages/PersiapanPage').then((m) => ({ default: m.PersiapanPage })));
const Gerbang1Page = lazy(() => import('./pages/Gerbang1Page').then((m) => ({ default: m.Gerbang1Page })));
const Gerbang2Page = lazy(() => import('./pages/Gerbang2Page').then((m) => ({ default: m.Gerbang2Page })));
const Gerbang3Page = lazy(() => import('./pages/Gerbang3Page').then((m) => ({ default: m.Gerbang3Page })));
const AuditPage = lazy(() => import('./pages/AuditPage').then((m) => ({ default: m.AuditPage })));

const RequireSession: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { session, authReady, ensureAuthReady } = useAppStore();
  const location = useLocation();

  useEffect(() => {
    if (!authReady) {
      ensureAuthReady();
    }
  }, [authReady, ensureAuthReady]);

  if (!authReady) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-canvas px-4">
        <div className="w-full max-w-md">
          <StatePanel
            kind="loading"
            title="Memeriksa sesi"
            description="Memverifikasi status masuk Anda di LPJin."
          />
        </div>
      </div>
    );
  }

  if (!session) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  return <>{children}</>;
};

export const App: React.FC = () => (
  <AppStoreProvider>
    <ToastProvider>
      <BrowserRouter>
        <ScrollToTop />
        <Suspense
          fallback={
            <div className="flex min-h-dvh items-center justify-center bg-canvas px-4">
              <StatePanel kind="loading" title="Memuat halaman" description="Menyiapkan tampilan LPJin." />
            </div>
          }
        >
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/login" element={<AuthPage key="login" mode="login" />} />
            <Route path="/register" element={<AuthPage key="register" mode="register" />} />
            <Route path="/auth/callback" element={<AuthCallbackPage />} />
            <Route path="/skenario" element={<SkenarioPage />} />
            <Route path="/simulasi-rab" element={<SimulasiRABPage />} />
            <Route path="/privasi" element={<LegalPage kind="privacy" />} />
            <Route path="/syarat-ketentuan" element={<LegalPage kind="terms" />} />
            <Route path="/cookie" element={<LegalPage kind="cookies" />} />
            <Route path="/pengembalian-dana" element={<LegalPage kind="refund" />} />
            <Route path="/terima-kasih" element={<ThankYouPage />} />

            <Route path="/kegiatan" element={<RequireSession><KegiatanListPage /></RequireSession>} />
            <Route path="/kegiatan/:id/persiapan" element={<RequireSession><PersiapanPage /></RequireSession>} />
            <Route path="/kegiatan/:id/gerbang-1" element={<RequireSession><Gerbang1Page /></RequireSession>} />
            <Route path="/kegiatan/:id/gerbang-2" element={<RequireSession><Gerbang2Page /></RequireSession>} />
            <Route path="/kegiatan/:id/gerbang-3" element={<RequireSession><Gerbang3Page /></RequireSession>} />
            <Route path="/kegiatan/:id/audit" element={<RequireSession><AuditPage /></RequireSession>} />

            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </Suspense>
        <CookieConsent />
      </BrowserRouter>
    </ToastProvider>
  </AppStoreProvider>
);

export default App;
