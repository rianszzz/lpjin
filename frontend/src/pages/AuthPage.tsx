import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { useAppStore } from '../features/demo/demoStore';
import { usePageMeta } from '../lib/meta';
import { Breadcrumbs, PublicFooter, PublicHeader } from '../components/PublicLayout';
import { useToast } from '../components/Toast';
import { IconEye, IconEyeOff } from '../components/Icons';
import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabase';

const EMAIL_RE = /^[^\s@,;<>()[\]\\]+@[^\s@,;<>()[\]\\]+\.[^\s@,;<>()[\]\\]{2,}$/;
const stripControlChars = (value: string) => value.replace(/[\u0000-\u001F\u007F]/g, '').trim();

const GENERIC_RESET_MSG =
  'Jika email terdaftar, tautan atur ulang kata sandi telah dikirim ke kotak masuk Anda.';

export const AuthPage: React.FC<{ mode: 'login' | 'register' }> = ({ mode }) => {
  usePageMeta(
    mode === 'login' ? 'Masuk | LPJin' : 'Buat Akun | LPJin',
    mode === 'login'
      ? 'Masuk ke ruang kerja LPJin untuk memeriksa bukti belanja dan menyusun LPJ kegiatan.'
      : 'Buat akun LPJin untuk mengelola RAB, pemeriksaan nota, dan laporan kegiatan organisasi.',
  );

  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const { loginLive, registerLive } = useAppStore();

  const [nama, setNama] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const [resetOpen, setResetOpen] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetLoading, setResetLoading] = useState(false);
  const [resetNotice, setResetNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  useEffect(() => {
    setError(null);
    setPassword('');
    setShowPassword(false);
    setConsentAccepted(false);
    setResetOpen(false);
    setResetNotice(null);
  }, [mode]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanNama = stripControlChars(nama);
    const cleanEmail = stripControlChars(email);

    if (mode === 'register' && !cleanNama) {
      setError('Masukkan nama lengkap Anda.');
      return;
    }
    if (!cleanEmail || !EMAIL_RE.test(cleanEmail)) {
      setError('Masukkan alamat email yang valid.');
      return;
    }
    if (mode === 'register' && password.trim().length < 8) {
      setError('Kata sandi minimal 8 karakter.');
      return;
    }
    if (mode === 'login' && password.length < 6) {
      setError('Masukkan kata sandi Anda (minimal 6 karakter).');
      return;
    }
    if (mode === 'register' && !consentAccepted) {
      setError('Centang persetujuan Syarat & Ketentuan serta Kebijakan Privasi sebelum membuat akun.');
      return;
    }

    setLoading(true);
    try {
      const result =
        mode === 'login'
          ? await loginLive(cleanEmail, password)
          : await registerLive(cleanEmail, password, cleanNama);

      if (mode === 'register' && result.needsEmailConfirmation) {
        toast.success(
          'Akun berhasil dibuat. Periksa kotak masuk email Anda untuk tautan verifikasi sebelum masuk.',
        );
        navigate('/terima-kasih?jenis=daftar', { replace: true });
        return;
      }

      toast.success(
        mode === 'login'
          ? 'Berhasil masuk ke ruang kerja LPJin.'
          : 'Akun berhasil dibuat. Selamat datang di LPJin.',
      );

      const from = (location.state as { from?: unknown } | null)?.from;
      const target =
        typeof from === 'string' && from.startsWith('/') && !from.startsWith('//')
          ? from
          : '/kegiatan';
      navigate(target, { replace: true });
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
    const targetEmail = stripControlChars(resetEmail || email);
    if (!targetEmail || !EMAIL_RE.test(targetEmail)) {
      setResetNotice({ kind: 'error', text: 'Masukkan alamat email yang valid terlebih dahulu.' });
      return;
    }

    setResetLoading(true);
    setResetNotice(null);
    try {
      const supabase = await getSupabaseClient();
      if (!supabase) {
        setResetNotice({
          kind: 'error',
          text: 'Layanan autentikasi belum dikonfigurasi. Hubungi administrator.',
        });
        return;
      }

      await supabase.auth.resetPasswordForEmail(targetEmail, {
        redirectTo: `${window.location.origin}/login`,
      });
    } catch {
      // Jangan membocorkan status pendaftaran email atau galat internal penyedia autentikasi
    } finally {
      setResetLoading(false);
    }

    setResetNotice({ kind: 'ok', text: GENERIC_RESET_MSG });
    toast.success(GENERIC_RESET_MSG);
  };

  return (
    <div className="flex min-h-dvh flex-col bg-canvas text-ink">
      <PublicHeader />

      <main
        id="konten-utama"
        className="mx-auto flex w-full max-w-[1200px] flex-1 items-start justify-center px-5 py-10 sm:px-8 sm:py-14"
      >
        <div className="w-full max-w-md">
          <Breadcrumbs
            items={[
              { label: 'Beranda', to: '/' },
              { label: mode === 'login' ? 'Masuk' : 'Buat akun' },
            ]}
          />

          <div className="rounded-[8px] bg-surface p-6 sm:p-8">
          <h1 className="text-[28px] leading-[1.15] font-extrabold tracking-[-0.02em] text-ink">
            {mode === 'login' ? 'Masuk ke LPJin' : 'Buat akun LPJin'}
          </h1>
          <p className="mt-2 text-base leading-relaxed text-ink-secondary">
            {mode === 'login'
              ? 'Lanjutkan pemeriksaan bukti dan penyusunan LPJ kegiatan organisasi Anda.'
              : 'Daftar untuk mengelola RAB, pemeriksaan bukti, dan dokumen LPJ kegiatan.'}
          </p>

          {!isSupabaseConfigured && (
            <div
              role="status"
              className="mt-4 rounded-[8px] bg-amber-tint p-4 text-sm leading-relaxed text-amber-text"
            >
              Layanan autentikasi belum dikonfigurasi pada lingkungan ini. Hubungi administrator
              untuk mengatur variabel lingkungan Supabase (<code>VITE_SUPABASE_URL</code> dan{' '}
              <code>VITE_SUPABASE_ANON_KEY</code>).
            </div>
          )}

          {error && (
            <div
              id="auth-form-error"
              role="alert"
              className="mt-4 rounded-[8px] bg-danger-bg p-3.5 text-sm font-medium text-danger-text"
            >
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
                  required
                  autoComplete="name"
                  value={nama}
                  onChange={(e) => setNama(e.target.value)}
                  aria-describedby={error ? 'auth-form-error' : undefined}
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
                aria-describedby={error ? 'auth-form-error' : undefined}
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
                  minLength={mode === 'register' ? 8 : 6}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  aria-describedby={error ? 'auth-form-error' : undefined}
                  placeholder={mode === 'register' ? 'Minimal 8 karakter' : 'Masukkan kata sandi'}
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

            {mode === 'register' && (
              <div>
                <label
                  htmlFor="auth-consent"
                  className="flex min-h-[44px] cursor-pointer items-start gap-3 rounded-[6px] py-1.5 text-sm leading-relaxed text-ink-secondary"
                >
                  <input
                    id="auth-consent"
                    type="checkbox"
                    required
                    checked={consentAccepted}
                    onChange={(e) => setConsentAccepted(e.target.checked)}
                    aria-describedby={error ? 'auth-form-error' : undefined}
                    className="mt-0.5 h-5 w-5 shrink-0 rounded border-border-control accent-teal"
                  />
                  <span>
                    Saya menyetujui{' '}
                    <Link to="/syarat-ketentuan" className="font-semibold text-teal underline">
                      Syarat &amp; Ketentuan
                    </Link>{' '}
                    dan{' '}
                    <Link to="/privasi" className="font-semibold text-teal underline">
                      Kebijakan Privasi
                    </Link>{' '}
                    LPJin (hanya data akun dan kegiatan yang diperlukan yang diproses).
                  </span>
                </label>
              </div>
            )}

            <button
              type="submit"
              disabled={loading || !isSupabaseConfigured}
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
              <div className="mt-3 space-y-2">
                <label htmlFor="reset-email" className="block text-sm font-semibold text-ink">
                  Email untuk atur ulang kata sandi
                </label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    id="reset-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={resetEmail}
                    onChange={(e) => setResetEmail(e.target.value)}
                    aria-describedby={resetNotice ? 'reset-notice' : undefined}
                    placeholder="Contoh: bendahara@ormawa.ac.id"
                    className="min-h-[44px] flex-1 rounded-[6px] border border-border-control bg-surface px-3 text-sm text-ink"
                  />
                  <button
                    type="submit"
                    disabled={resetLoading || !isSupabaseConfigured}
                    className="min-h-[44px] shrink-0 rounded-[6px] bg-teal px-4 text-sm font-bold text-white transition-colors hover:bg-teal-deep disabled:opacity-60"
                  >
                    {resetLoading ? 'Mengirim...' : 'Kirim tautan atur ulang'}
                  </button>
                </div>
              </div>
              {resetNotice && (
                <p
                  id="reset-notice"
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

          <p className="mt-6 text-center text-base text-ink-secondary">
            {mode === 'login' ? (
              <>
                Belum punya akun?{' '}
                <Link
                  to="/register"
                  className="inline-flex min-h-[44px] items-center font-bold text-teal underline"
                >
                  Buat akun
                </Link>
              </>
            ) : (
              <>
                Sudah punya akun?{' '}
                <Link
                  to="/login"
                  className="inline-flex min-h-[44px] items-center font-bold text-teal underline"
                >
                  Masuk
                </Link>
              </>
            )}
          </p>
          </div>

          <p className="mt-4 text-center text-sm leading-relaxed text-ink-secondary">
            Kendala masuk atau pendaftaran? Hubungi{' '}
            <a
              href="mailto:halo@lpjin.id"
              className="inline-flex min-h-[44px] items-center font-semibold text-teal underline hover:text-teal-deep"
            >
              halo@lpjin.id
            </a>{' '}
            (balasan maks. 1x24 jam hari kerja).
          </p>
        </div>
      </main>

      <PublicFooter />
    </div>
  );
};
