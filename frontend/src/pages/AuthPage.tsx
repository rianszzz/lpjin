import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useAppStore } from '../features/demo/demoStore';
import { usePageMeta } from '../lib/meta';
import { PublicFooter, PublicHeader } from '../components/PublicLayout';
import { useToast } from '../components/Toast';
import { IconEye, IconEyeOff } from '../components/Icons';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

export const AuthPage: React.FC<{ mode: 'login' | 'register' }> = ({ mode }) => {
  usePageMeta(
    mode === 'login' ? 'Masuk | LPJin' : 'Buat Akun | LPJin',
    mode === 'login'
      ? 'Masuk ke ruang kerja LPJin untuk memeriksa bukti belanja dan menyusun LPJ kegiatan.'
      : 'Buat akun LPJin untuk mengelola RAB, pemeriksaan nota, dan laporan kegiatan organisasi.',
  );

  const navigate = useNavigate();
  const toast = useToast();
  const { loginDemo, loginLive, registerLive } = useAppStore();

  const [nama, setNama] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const [resetOpen, setResetOpen] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetLoading, setResetLoading] = useState(false);
  const [resetNotice, setResetNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  useEffect(() => {
    setError(null);
    setSuccessMsg(null);
    setPassword('');
    setShowPassword(false);
    setResetOpen(false);
    setResetNotice(null);
  }, [mode]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    if (mode === 'register' && !nama.trim()) {
      setError('Masukkan nama lengkap Anda.');
      return;
    }
    if (!email.trim() || password.length < 6) {
      setError('Masukkan email yang valid dan kata sandi minimal 6 karakter.');
      return;
    }

    setLoading(true);
    try {
      const result =
        mode === 'login'
          ? await loginLive(email.trim(), password)
          : await registerLive(email.trim(), password, nama.trim());

      if (mode === 'register' && result.needsEmailConfirmation) {
        const msg =
          'Akun berhasil dibuat. Periksa kotak masuk email Anda untuk tautan verifikasi sebelum masuk.';
        setSuccessMsg(msg);
        toast.success(msg);
        return;
      }

      if (result.mode === 'demo') {
        toast.info('Mode pratinjau aktif. Anda masuk ke ruang kerja demo HMIF.');
      } else {
        toast.success(
          mode === 'login'
            ? 'Berhasil masuk ke ruang kerja LPJin.'
            : 'Akun berhasil dibuat. Selamat datang di LPJin.',
        );
      }
      navigate('/kegiatan');
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : 'Gagal masuk atau mendaftar. Periksa kembali email dan kata sandi Anda.',
      );
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetEmail = (resetEmail || email).trim();
    if (!targetEmail || !targetEmail.includes('@')) {
      setResetNotice({ kind: 'error', text: 'Masukkan alamat email yang valid terlebih dahulu.' });
      return;
    }

    if (!isSupabaseConfigured || !supabase) {
      const msg =
        'Layanan atur ulang kata sandi belum aktif di pratinjau ini. Anda dapat langsung menggunakan Mode Demo HMIF di bawah.';
      setResetNotice({ kind: 'ok', text: msg });
      toast.info(msg);
      return;
    }

    setResetLoading(true);
    setResetNotice(null);
    try {
      const { error: resetErr } = await supabase.auth.resetPasswordForEmail(targetEmail, {
        redirectTo: `${window.location.origin}/login`,
      });
      if (resetErr) {
        throw new Error(resetErr.message);
      }
      const msg = `Tautan atur ulang kata sandi telah dikirim ke ${targetEmail}. Periksa kotak masuk Anda.`;
      setResetNotice({ kind: 'ok', text: msg });
      toast.success(msg);
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Gagal mengirim tautan atur ulang kata sandi. Coba beberapa saat lagi.';
      setResetNotice({ kind: 'error', text: msg });
      toast.error(msg);
    } finally {
      setResetLoading(false);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col bg-canvas text-ink">
      <PublicHeader />

      <main
        id="konten-utama"
        className="mx-auto flex w-full max-w-[1200px] flex-1 items-start justify-center px-5 py-10 sm:px-8 sm:py-14"
      >
        <div className="w-full max-w-md rounded-[8px] bg-surface p-6 sm:p-8">
          <h1 className="text-[28px] leading-[1.15] font-extrabold tracking-[-0.02em] text-ink">
            {mode === 'login' ? 'Masuk ke LPJin' : 'Buat akun LPJin'}
          </h1>
          <p className="mt-2 text-base leading-relaxed text-ink-secondary">
            {mode === 'login'
              ? 'Lanjutkan pemeriksaan bukti dan penyusunan LPJ kegiatan organisasi Anda.'
              : 'Daftar untuk mengelola RAB, pemeriksaan bukti, dan dokumen LPJ kegiatan.'}
          </p>

          {!isSupabaseConfigured && (
            <div className="mt-4 rounded-[8px] bg-teal-tint p-4 text-sm leading-relaxed text-teal-deep">
              Layanan akun belum aktif di pratinjau ini. Anda tetap dapat mencoba seluruh alur melalui{' '}
              <strong>Mode Demo HMIF</strong> di bawah.
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="mt-4 rounded-[8px] bg-danger-bg p-3.5 text-sm font-medium text-danger-text"
            >
              {error}
            </div>
          )}

          {successMsg && (
            <div
              role="status"
              className="mt-4 rounded-[8px] bg-ok-bg p-3.5 text-sm font-medium text-ok-text"
            >
              {successMsg}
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
                  required
                  autoComplete="name"
                  value={nama}
                  onChange={(e) => setNama(e.target.value)}
                  placeholder="Masukkan nama lengkap"
                  className="mt-1.5 min-h-[44px] w-full rounded-[6px] border border-border-control bg-surface px-3.5 text-base text-ink"
                />
              </div>
            )}

            <div>
              <label htmlFor="email" className="block text-sm font-semibold text-ink">
                Email organisasi atau kampus
              </label>
              <input
                id="email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Contoh: bendahara@ormawa.ac.id"
                className="mt-1.5 min-h-[44px] w-full rounded-[6px] border border-border-control bg-surface px-3.5 text-base text-ink"
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="password" className="block text-sm font-semibold text-ink">
                  Kata sandi
                </label>
                {mode === 'login' && (
                  <button
                    type="button"
                    onClick={() => {
                      setResetOpen((prev) => !prev);
                      setResetEmail((prev) => prev || email);
                      setResetNotice(null);
                    }}
                    className="inline-flex min-h-[44px] items-center rounded-[6px] px-1 text-sm font-semibold text-teal hover:underline"
                  >
                    Lupa kata sandi?
                  </button>
                )}
              </div>
              <div className="relative mt-1">
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimal 6 karakter"
                  className="min-h-[44px] w-full rounded-[6px] border border-border-control bg-surface py-2 pr-12 pl-3.5 text-base text-ink"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                  aria-pressed={showPassword}
                  className="absolute top-0 right-0 inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[6px] text-ink-secondary hover:text-ink"
                >
                  {showPassword ? <IconEyeOff className="h-4 w-4" /> : <IconEye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="min-h-[48px] w-full rounded-[6px] bg-teal px-4 text-base font-bold text-white transition-colors hover:bg-teal-deep disabled:opacity-60"
            >
              {loading ? 'Memproses...' : mode === 'login' ? 'Masuk ke ruang kerja' : 'Buat akun'}
            </button>
          </form>

          {mode === 'login' && resetOpen && (
            <form
              onSubmit={handleResetPassword}
              className="mt-4 rounded-[8px] bg-canvas p-4"
              aria-label="Atur ulang kata sandi"
            >
              <p className="text-sm font-bold text-ink">Atur ulang kata sandi</p>
              <p className="mt-1 text-sm text-ink-secondary">
                Masukkan email akun Anda untuk menerima tautan pemulihan.
              </p>
              <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={resetEmail}
                  onChange={(e) => setResetEmail(e.target.value)}
                  placeholder="Contoh: bendahara@ormawa.ac.id"
                  aria-label="Email untuk atur ulang kata sandi"
                  className="min-h-[44px] flex-1 rounded-[6px] border border-border-control bg-surface px-3 text-sm text-ink"
                />
                <button
                  type="submit"
                  disabled={resetLoading}
                  className="min-h-[44px] shrink-0 rounded-[6px] bg-teal px-4 text-sm font-bold text-white transition-colors hover:bg-teal-deep disabled:opacity-60"
                >
                  {resetLoading ? 'Mengirim...' : 'Kirim tautan'}
                </button>
              </div>
              {resetNotice && (
                <p
                  role={resetNotice.kind === 'error' ? 'alert' : 'status'}
                  className={`mt-2.5 text-sm font-medium ${
                    resetNotice.kind === 'error' ? 'text-danger-text' : 'text-teal-deep'
                  }`}
                >
                  {resetNotice.text}
                </p>
              )}
            </form>
          )}

          <div className="mt-6 rounded-[8px] bg-surface-subtle p-4">
            <p className="text-sm font-semibold text-ink">
              Coba langsung dengan data contoh
            </p>
            <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => {
                  loginDemo('bendahara');
                  toast.info('Masuk sebagai Demo Bendahara (Akses Penuh).');
                  navigate('/kegiatan');
                }}
                className="min-h-[44px] rounded-[6px] bg-teal-tint px-3 text-sm font-bold text-teal-deep transition-colors hover:bg-teal hover:text-white"
              >
                Demo Bendahara (Akses Penuh)
              </button>
              <button
                type="button"
                onClick={() => {
                  loginDemo('peninjau');
                  toast.info('Masuk sebagai Demo Peninjau (Hanya Baca).');
                  navigate('/kegiatan');
                }}
                className="min-h-[44px] rounded-[6px] border border-border-control bg-surface px-3 text-sm font-bold text-ink transition-colors hover:bg-canvas"
              >
                Demo Peninjau (Hanya Baca)
              </button>
            </div>
          </div>

          <p className="mt-6 text-center text-base text-ink-secondary">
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
      </main>

      <PublicFooter />
    </div>
  );
};
