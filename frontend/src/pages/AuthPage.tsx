import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { useAppStore } from '../features/demo/demoStore';
import { usePageMeta } from '../lib/meta';
import { Breadcrumbs, PublicFooter, PublicHeader } from '../components/PublicLayout';
import { IconEye, IconEyeOff, IconMail, IconSpinner } from '../components/Icons';
import {
  authLogin,
  authMagicLink,
  authRegister,
  extractSessionTokens,
} from '../lib/authApi';
import {
  getPasswordStrength,
  safeInternalPath,
  validateEmail,
  validateFullName,
  validatePassword,
} from '../lib/sanitize';
import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabase';

const OAUTH_NEXT_KEY = 'lpjin_oauth_next';

const GoogleMark: React.FC = () => (
  <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5 shrink-0">
    <path
      fill="#4285F4"
      d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47a5.53 5.53 0 0 1-2.4 3.63v3.01h3.88c2.27-2.09 3.54-5.17 3.54-8.88Z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.07 7.94-2.91l-3.88-3.01c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.71-4.94H1.28v3.11A11.99 11.99 0 0 0 12 24Z"
    />
    <path
      fill="#FBBC05"
      d="M5.29 14.29A7.18 7.18 0 0 1 4.91 12c0-.79.14-1.56.38-2.29V6.6H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.4l4.01-3.11Z"
    />
    <path
      fill="#EA4335"
      d="M12 4.77c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0 7.31 0 3.25 2.69 1.28 6.6l4.01 3.11c.94-2.83 3.59-4.94 6.71-4.94Z"
    />
  </svg>
);

const STRENGTH_COLORS: Record<1 | 2 | 3 | 4, string> = {
  1: 'bg-danger',
  2: 'bg-amber',
  3: 'bg-teal',
  4: 'bg-ok-text',
};

const INPUT_CLASS =
  'min-h-[44px] w-full rounded-[6px] border border-border-control bg-surface px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted focus:border-teal focus:outline-none disabled:cursor-not-allowed disabled:bg-surface-subtle disabled:opacity-70';

export const AuthPage: React.FC<{ mode: 'login' | 'register' }> = ({ mode }) => {
  usePageMeta(
    mode === 'login' ? 'Masuk | LPJin' : 'Buat Akun | LPJin',
    mode === 'login'
      ? 'Masuk ke ruang kerja LPJin menggunakan Google, email & password, atau Magic Link.'
      : 'Buat akun LPJin untuk mengelola RAB, pemeriksaan nota, dan laporan kegiatan organisasi.',
  );

  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { session, authReady, ensureAuthReady } = useAppStore();

  const rawFromState = (location.state as { from?: unknown } | null)?.from;
  const rawNext =
    searchParams.get('next') ?? (typeof rawFromState === 'string' ? rawFromState : null);
  const safeNext = safeInternalPath(rawNext, '/kegiatan');
  const nextQuery =
    rawNext && safeNext !== '/kegiatan' ? `?next=${encodeURIComponent(safeNext)}` : '';

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [captchaToken] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState<'google' | 'submit' | 'magic' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const isBusy = busy !== null;
  const strength = mode === 'register' ? getPasswordStrength(password) : null;

  useEffect(() => {
    setError(null);
    setSuccess(null);
    setPassword('');
    setShowPassword(false);
    if (!authReady) ensureAuthReady();
  }, [mode, authReady, ensureAuthReady]);

  useEffect(() => {
    if (!authReady || !session) return;
    navigate(safeNext, { replace: true });
  }, [authReady, session, safeNext, navigate]);

  const handleGoogleSignIn = async () => {
    if (isBusy) return;
    setError(null);
    setSuccess(null);

    if (!isSupabaseConfigured) {
      setError('Layanan autentikasi belum dikonfigurasi pada lingkungan ini.');
      return;
    }

    setBusy('google');
    try {
      const supabase = await getSupabaseClient();
      if (!supabase) {
        setError('Gagal memuat layanan autentikasi. Coba muat ulang halaman.');
        setBusy(null);
        return;
      }

      try {
        sessionStorage.setItem(OAUTH_NEXT_KEY, safeNext);
      } catch {
        // Abaikan jika sessionStorage tidak tersedia
      }

      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/auth/callback`,
        },
      });

      if (oauthError) {
        setError('Gagal memulai masuk dengan Google. Silakan coba beberapa saat lagi.');
        setBusy(null);
      }
    } catch {
      setError('Terjadi kendala saat menghubungkan ke Google. Silakan coba lagi.');
      setBusy(null);
    }
  };

  const applySessionAndRedirect = async (tokens: { access_token: string; refresh_token: string }) => {
    const supabase = await getSupabaseClient();
    if (!supabase) {
      setError('Layanan autentikasi belum siap. Coba muat ulang halaman.');
      return;
    }
    const { error: setErr } = await supabase.auth.setSession(tokens);
    if (setErr) {
      setError('Gagal mengaktifkan sesi masuk Anda. Silakan coba lagi.');
      return;
    }
    navigate(safeNext, { replace: true });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isBusy) return;
    setError(null);
    setSuccess(null);

    if (mode === 'register') {
      const nameCheck = validateFullName(fullName);
      if (!nameCheck.ok) {
        setError(nameCheck.error);
        return;
      }
      const emailCheck = validateEmail(email);
      if (!emailCheck.ok) {
        setError(emailCheck.error);
        return;
      }
      const pwCheck = validatePassword(password);
      if (!pwCheck.ok) {
        setError(pwCheck.error);
        return;
      }

      setBusy('submit');
      try {
        const res = await authRegister({
          fullName: nameCheck.value,
          email: emailCheck.value,
          password: pwCheck.value,
          captchaToken,
          next: safeNext,
        });
        const tokens = extractSessionTokens(res);
        if (res?.requires_email_verification || !tokens) {
          setPassword('');
          setSuccess(
            res?.message ||
              'Akun berhasil dibuat. Cek kotak masuk atau folder spam Anda untuk verifikasi email sebelum masuk.',
          );
          return;
        }
        await applySessionAndRedirect(tokens);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Gagal membuat akun. Silakan coba lagi.');
      } finally {
        setBusy(null);
      }
      return;
    }

    const emailCheck = validateEmail(email);
    if (!emailCheck.ok) {
      setError(emailCheck.error);
      return;
    }
    if (!password) {
      setError('Password wajib diisi.');
      return;
    }
    if (password.length > 72) {
      setError('Password maksimal 72 karakter.');
      return;
    }

    setBusy('submit');
    try {
      const res = await authLogin({
        email: emailCheck.value,
        password,
        captchaToken,
        next: safeNext,
      });
      const tokens = extractSessionTokens(res);
      if (!tokens) {
        setError('Sesi masuk tidak diterima dari server. Silakan coba lagi.');
        return;
      }
      await applySessionAndRedirect(tokens);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Email atau password tidak valid.');
    } finally {
      setBusy(null);
    }
  };

  const handleMagicLink = async () => {
    if (isBusy) return;
    setError(null);
    setSuccess(null);

    const emailCheck = validateEmail(email);
    if (!emailCheck.ok) {
      setError(emailCheck.error);
      return;
    }

    setBusy('magic');
    try {
      const res = await authMagicLink({
        email: emailCheck.value,
        captchaToken,
        next: safeNext,
      });
      setSuccess(
        res?.message ||
          'Tautan masuk (Magic Link) telah dikirim. Periksa kotak masuk atau folder spam email Anda.',
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal mengirim Magic Link. Silakan coba lagi.',
      );
    } finally {
      setBusy(null);
    }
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

          <div className="rounded-[8px] border border-border-subtle bg-surface p-6 sm:p-8">
            <h1 className="text-[28px] leading-[1.15] font-extrabold tracking-[-0.02em] text-ink">
              {mode === 'login' ? 'Masuk ke LPJin' : 'Buat akun LPJin'}
            </h1>
            <p className="mt-2 text-base leading-relaxed text-ink-secondary">
              {mode === 'login'
                ? 'Masuk untuk mengakses ruang kerja RAB dan LPJ kegiatan Anda.'
                : 'Buat akun untuk mulai menyusun RAB, memeriksa nota, dan membuat LPJ.'}
            </p>

            {!isSupabaseConfigured && (
              <div
                role="status"
                className="mt-4 rounded-[8px] bg-amber-tint p-4 text-sm leading-relaxed text-amber-text"
              >
                Layanan autentikasi belum dikonfigurasi pada lingkungan ini. Hubungi administrator
                untuk mengatur variabel lingkungan Supabase.
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="mt-4 rounded-[8px] border border-danger/25 bg-danger-bg p-3.5 text-sm font-medium text-danger-text"
              >
                {error}
              </div>
            )}

            {success && (
              <div
                role="status"
                className="mt-4 rounded-[8px] border border-ok-text/20 bg-ok-bg p-3.5 text-sm font-medium text-ok-text"
              >
                {success}
              </div>
            )}

            <button
              type="button"
              onClick={() => void handleGoogleSignIn()}
              disabled={isBusy || !isSupabaseConfigured}
              className="mt-6 inline-flex min-h-[48px] w-full items-center justify-center gap-3 rounded-[6px] border border-border-control bg-surface px-4 text-base font-bold text-ink transition-colors hover:bg-surface-subtle disabled:cursor-not-allowed disabled:opacity-60"
            >
              {busy === 'google' ? <IconSpinner className="h-5 w-5 text-teal" /> : <GoogleMark />}
              <span>
                {busy === 'google' ? 'Mengalihkan ke Google...' : 'Lanjutkan dengan Google'}
              </span>
            </button>

            <div className="my-5 flex items-center gap-3" aria-hidden="true">
              <span className="h-px flex-1 bg-border-subtle" />
              <span className="text-xs font-medium text-ink-muted">atau lanjutkan dengan email</span>
              <span className="h-px flex-1 bg-border-subtle" />
            </div>

            <form onSubmit={(e) => void handleSubmit(e)} noValidate className="space-y-4">
              {mode === 'register' && (
                <div>
                  <label
                    htmlFor="auth-fullname"
                    className="mb-1.5 block text-sm font-semibold text-ink"
                  >
                    Nama Lengkap
                  </label>
                  <input
                    id="auth-fullname"
                    name="fullName"
                    type="text"
                    autoComplete="name"
                    maxLength={100}
                    required
                    disabled={isBusy}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Contoh: Nadia Kusuma"
                    className={INPUT_CLASS}
                  />
                </div>
              )}

              <div>
                <label htmlFor="auth-email" className="mb-1.5 block text-sm font-semibold text-ink">
                  Email
                </label>
                <input
                  id="auth-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  maxLength={254}
                  required
                  disabled={isBusy}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nama@organisasi.ac.id"
                  className={INPUT_CLASS}
                />
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label htmlFor="auth-password" className="block text-sm font-semibold text-ink">
                    Password
                  </label>
                  {mode === 'login' && (
                    <Link
                      to="/forgot-password"
                      className="inline-flex min-h-[28px] items-center text-xs font-semibold text-teal underline hover:text-teal-deep"
                    >
                      Lupa password?
                    </Link>
                  )}
                </div>
                <div className="relative">
                  <input
                    id="auth-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    maxLength={72}
                    required
                    disabled={isBusy}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={
                      mode === 'login' ? 'Masukkan password Anda' : 'Minimal 8 karakter'
                    }
                    aria-describedby={mode === 'register' ? 'auth-password-hint' : undefined}
                    className={`${INPUT_CLASS} pr-12`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    disabled={isBusy}
                    aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                    aria-pressed={showPassword}
                    className="absolute top-1/2 right-0.5 inline-flex min-h-[44px] min-w-[44px] -translate-y-1/2 items-center justify-center rounded-[6px] text-ink-secondary hover:text-ink disabled:opacity-50"
                  >
                    {showPassword ? <IconEyeOff className="h-4 w-4" /> : <IconEye className="h-4 w-4" />}
                  </button>
                </div>

                {mode === 'register' && (
                  <div id="auth-password-hint" className="mt-2 space-y-1.5">
                    {strength && strength.score > 0 && (
                      <div className="space-y-1" aria-live="polite">
                        <div className="grid grid-cols-4 gap-1.5" aria-hidden="true">
                          {[1, 2, 3, 4].map((seg) => (
                            <span
                              key={seg}
                              className={`h-1.5 rounded-full transition-colors ${
                                seg <= strength.score
                                  ? STRENGTH_COLORS[strength.score as 1 | 2 | 3 | 4]
                                  : 'bg-border-subtle'
                              }`}
                            />
                          ))}
                        </div>
                        <p className="text-xs font-medium text-ink-secondary">
                          Kekuatan password: <span className="font-semibold text-ink">{strength.label}</span>
                        </p>
                      </div>
                    )}
                    <p className="text-xs text-ink-muted">
                      Min. 8 karakter, kombinasi huruf &amp; angka.
                    </p>
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={isBusy || !isSupabaseConfigured}
                className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[6px] bg-teal px-4 text-base font-bold text-white transition-colors hover:bg-teal-deep disabled:cursor-not-allowed disabled:opacity-60"
              >
                {busy === 'submit' && <IconSpinner className="h-5 w-5 text-white" />}
                <span>
                  {mode === 'login'
                    ? busy === 'submit'
                      ? 'Memproses masuk...'
                      : 'Masuk'
                    : busy === 'submit'
                      ? 'Membuat akun...'
                      : 'Buat Akun'}
                </span>
              </button>

              {mode === 'login' && (
                <button
                  type="button"
                  onClick={() => void handleMagicLink()}
                  disabled={isBusy || !isSupabaseConfigured}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[6px] border border-border-control bg-surface px-4 text-sm font-bold text-ink transition-colors hover:bg-surface-subtle disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {busy === 'magic' ? (
                    <IconSpinner className="h-4 w-4 text-teal" />
                  ) : (
                    <IconMail className="h-4 w-4 text-teal" />
                  )}
                  <span>{busy === 'magic' ? 'Mengirim tautan...' : 'Kirim Magic Link'}</span>
                </button>
              )}
            </form>

            <p className="mt-4 text-xs leading-relaxed text-ink-secondary">
              Dengan melanjutkan, Anda menyetujui{' '}
              <Link to="/syarat-ketentuan" className="font-semibold text-teal underline">
                Syarat &amp; Ketentuan
              </Link>{' '}
              serta{' '}
              <Link to="/privasi" className="font-semibold text-teal underline">
                Kebijakan Privasi
              </Link>{' '}
              LPJin.
            </p>

            <p className="mt-6 border-t border-border-subtle pt-5 text-center text-sm text-ink-secondary">
              {mode === 'login' ? (
                <>
                  Belum punya akun?{' '}
                  <Link
                    to={`/register${nextQuery}`}
                    className="inline-flex min-h-[44px] items-center font-bold text-teal underline"
                  >
                    Buat akun
                  </Link>
                </>
              ) : (
                <>
                  Sudah punya akun?{' '}
                  <Link
                    to={`/login${nextQuery}`}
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
              href="mailto:ryandraa27@gmail.com"
              className="inline-flex min-h-[44px] items-center font-semibold text-teal underline hover:text-teal-deep"
            >
              ryandraa27@gmail.com
            </a>{' '}
            (balasan maks. 1x24 jam hari kerja).
          </p>
        </div>
      </main>

      <PublicFooter />
    </div>
  );
};
