import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useAppStore } from '../features/demo/demoStore';
import { BrandLogo, IconArrowLeft } from '../components/Icons';
import { isSupabaseConfigured } from '../lib/supabase';

export const AuthPage: React.FC<{ mode: 'login' | 'register' }> = ({ mode }) => {
  const navigate = useNavigate();
  const { loginDemo, loginLive, registerLive } = useAppStore();
  const [nama, setNama] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!email.trim() || password.length < 6) {
      setError('Masukkan email yang valid dan kata sandi minimal 6 karakter.');
      return;
    }
    setLoading(true);
    try {
      if (mode === 'login') {
        await loginLive(email.trim(), password);
      } else {
        await registerLive(email.trim(), password, nama.trim() || 'Bendahara');
      }
      navigate('/kegiatan');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Autentikasi gagal.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-canvas px-4 py-8 sm:px-6">
      <div className="mx-auto max-w-md">
        <div className="mb-8 flex items-center justify-between">
          <Link to="/" className="rounded-[6px] py-1">
            <BrandLogo />
          </Link>
          <Link
            to="/"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[8px] border border-border-subtle bg-surface px-3.5 text-sm font-semibold text-ink hover:bg-surface-subtle"
          >
            <IconArrowLeft className="h-4 w-4" />
            <span>Beranda</span>
          </Link>
        </div>

        <div className="rounded-[12px] border border-border-subtle bg-surface p-6 sm:p-8">
          <h1 className="text-2xl font-extrabold tracking-tight text-ink">
            {mode === 'login' ? 'Masuk ke LPJin' : 'Buat akun LPJin'}
          </h1>
          <p className="mt-1.5 text-sm text-ink-secondary">
            {mode === 'login'
              ? 'Lanjutkan pemeriksaan bukti dan penyusunan LPJ kegiatan organisasi Anda.'
              : 'Daftar untuk mengelola RAB, pemeriksaan bukti, dan dokumen LPJ kegiatan.'}
          </p>

          {!isSupabaseConfigured && (
            <div className="mt-4 rounded-[8px] border border-teal/25 bg-teal-tint p-3.5 text-xs leading-relaxed text-teal-deep">
              Konfigurasi Supabase produksi belum dipasang di lingkungan ini. Anda tetap dapat mencoba seluruh alur melalui <strong>Mode Demo HMIF</strong> di bawah.
            </div>
          )}

          {error && (
            <div role="alert" className="mt-4 rounded-[8px] border border-danger/30 bg-danger-bg p-3 text-sm font-medium text-danger-text">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {mode === 'register' && (
              <div>
                <label htmlFor="nama" className="block text-sm font-semibold text-ink">
                  Nama lengkap
                </label>
                <input
                  id="nama"
                  type="text"
                  value={nama}
                  onChange={(e) => setNama(e.target.value)}
                  placeholder="Rania Putri"
                  className="mt-1.5 min-h-[44px] w-full rounded-[4px] border border-border-control bg-surface px-3 text-sm text-ink"
                />
              </div>
            )}

            <div>
              <label htmlFor="email" className="block text-sm font-semibold text-ink">
                Email organisasi / kampus
              </label>
              <input
                id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="bendahara@ormawa.ac.id"
                className="mt-1.5 min-h-[44px] w-full rounded-[4px] border border-border-control bg-surface px-3 text-sm text-ink"
              />
            </div>

            <div>
              <label htmlFor="password" className="block text-sm font-semibold text-ink">
                Kata sandi
              </label>
              <input
                id="password"
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimal 6 karakter"
                className="mt-1.5 min-h-[44px] w-full rounded-[4px] border border-border-control bg-surface px-3 text-sm text-ink"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="min-h-[48px] w-full rounded-[8px] bg-teal px-4 text-sm font-bold text-white transition-colors hover:bg-teal-deep disabled:opacity-60"
            >
              {loading ? 'Memproses...' : mode === 'login' ? 'Masuk ke Ruang Kerja' : 'Daftar dan Mulai'}
            </button>
          </form>

          <div className="my-6 border-t border-border-subtle pt-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
              Coba langsung dengan data sintetis
            </p>
            <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => {
                  loginDemo('bendahara');
                  navigate('/kegiatan');
                }}
                className="min-h-[44px] rounded-[8px] border border-teal bg-teal-tint px-3 text-xs font-bold text-teal-deep hover:bg-teal hover:text-white"
              >
                Demo Bendahara (Write)
              </button>
              <button
                type="button"
                onClick={() => {
                  loginDemo('peninjau');
                  navigate('/kegiatan');
                }}
                className="min-h-[44px] rounded-[8px] border border-border-subtle bg-surface px-3 text-xs font-bold text-ink hover:bg-surface-subtle"
              >
                Demo Peninjau (Read-Only)
              </button>
            </div>
          </div>

          <p className="text-center text-sm text-ink-secondary">
            {mode === 'login' ? (
              <>
                Belum punya akun?{' '}
                <Link to="/register" className="font-bold text-teal underline">
                  Buat akun
                </Link>
              </>
            ) : (
              <>
                Sudah punya akun?{' '}
                <Link to="/login" className="font-bold text-teal underline">
                  Masuk
                </Link>
              </>
            )}
          </p>
        </div>
      </div>
    </div>
  );
};
