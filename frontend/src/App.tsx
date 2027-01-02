import React, { useEffect } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router';
import { AppStoreProvider, useAppStore } from './features/demo/demoStore';
import { ToastProvider } from './components/Toast';
import { StatePanel } from './components/Primitives';
import { ScrollToTop } from './lib/meta';
import { LandingPage } from './pages/LandingPage';
import { AuthPage } from './pages/AuthPage';
import { SkenarioPage } from './pages/SkenarioPage';
import { SimulasiRABPage } from './pages/SimulasiRABPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { KegiatanListPage } from './pages/KegiatanListPage';
import { PersiapanPage } from './pages/PersiapanPage';
import { Gerbang1Page } from './pages/Gerbang1Page';
import { Gerbang2Page } from './pages/Gerbang2Page';
import { Gerbang3Page } from './pages/Gerbang3Page';
import { AuditPage } from './pages/AuditPage';

const RequireSession: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { session, loginDemo } = useAppStore();

  useEffect(() => {
    // Jika membuka langsung deep-link demo dari beranda atau bookmark, aktifkan sesi demo secara otomatis
    if (!session) {
      loginDemo('bendahara');
    }
  }, [session, loginDemo]);

  if (!session) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-canvas px-5">
        <div className="w-full max-w-md">
          <StatePanel
            kind="loading"
            title="Menyiapkan ruang kerja demo"
            description="Mengaktifkan sesi contoh HMIF agar Anda dapat langsung memeriksa halaman ini."
          />
        </div>
      </div>
    );
  }

  return <>{children}</>;
};

export const App: React.FC = () => (
  <AppStoreProvider>
    <ToastProvider>
      <BrowserRouter>
        <ScrollToTop />
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<AuthPage key="login" mode="login" />} />
          <Route path="/register" element={<AuthPage key="register" mode="register" />} />
          <Route path="/skenario" element={<SkenarioPage />} />
          <Route path="/simulasi-rab" element={<SimulasiRABPage />} />

          <Route path="/kegiatan" element={<RequireSession><KegiatanListPage /></RequireSession>} />
          <Route path="/kegiatan/:id/persiapan" element={<RequireSession><PersiapanPage /></RequireSession>} />
          <Route path="/kegiatan/:id/gerbang-1" element={<RequireSession><Gerbang1Page /></RequireSession>} />
          <Route path="/kegiatan/:id/gerbang-2" element={<RequireSession><Gerbang2Page /></RequireSession>} />
          <Route path="/kegiatan/:id/gerbang-3" element={<RequireSession><Gerbang3Page /></RequireSession>} />
          <Route path="/kegiatan/:id/audit" element={<RequireSession><AuditPage /></RequireSession>} />

          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </BrowserRouter>
    </ToastProvider>
  </AppStoreProvider>
);

export default App;
