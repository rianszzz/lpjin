import React, { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { AppStoreProvider, useAppStore } from './features/demo/demoStore';
import { LandingPage } from './pages/LandingPage';
import { AuthPage } from './pages/AuthPage';
import { SkenarioPage } from './pages/SkenarioPage';
import { SimulasiRABPage } from './pages/SimulasiRABPage';
import { KegiatanListPage } from './pages/KegiatanListPage';
import { PersiapanPage } from './pages/PersiapanPage';
import { Gerbang1Page } from './pages/Gerbang1Page';
import { Gerbang2Page } from './pages/Gerbang2Page';
import { Gerbang3Page } from './pages/Gerbang3Page';
import { AuditPage } from './pages/AuditPage';

const RequireSession: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { session, loginDemo } = useAppStore();
  useEffect(() => {
    // Jika membuka langsung deep-link demo dari beranda/bookmarks, aktifkan sesi demo dengan aman
    if (!session) {
      loginDemo('bendahara');
    }
  }, [session, loginDemo]);

  if (!session) return null;
  return <>{children}</>;
};

export const App: React.FC = () => (
  <AppStoreProvider>
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/login" element={<AuthPage mode="login" />} />
        <Route path="/register" element={<AuthPage mode="register" />} />
        <Route path="/skenario" element={<SkenarioPage />} />
        <Route path="/simulasi-rab" element={<SimulasiRABPage />} />

        <Route path="/kegiatan" element={<RequireSession><KegiatanListPage /></RequireSession>} />
        <Route path="/kegiatan/:id/persiapan" element={<RequireSession><PersiapanPage /></RequireSession>} />
        <Route path="/kegiatan/:id/gerbang-1" element={<RequireSession><Gerbang1Page /></RequireSession>} />
        <Route path="/kegiatan/:id/gerbang-2" element={<RequireSession><Gerbang2Page /></RequireSession>} />
        <Route path="/kegiatan/:id/gerbang-3" element={<RequireSession><Gerbang3Page /></RequireSession>} />
        <Route path="/kegiatan/:id/audit" element={<RequireSession><AuditPage /></RequireSession>} />

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  </AppStoreProvider>
);

export default App;
