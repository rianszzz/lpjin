import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { usePageMeta } from '../lib/meta';
import { Breadcrumbs, PublicFooter, PublicHeader } from '../components/PublicLayout';
import { IconEye, IconEyeOff, IconSpinner } from '../components/Icons';
import { StatePanel } from '../components/Primitives';
import { authLogout, authResetPassword } from '../lib/authApi';
import { getPasswordStrength, validatePassword } from '../lib/sanitize';
import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabase';

const STRENGTH_COLORS: Record<1 | 2 | 3 | 4, string> = {
  1: 'bg-danger',
  2: 'bg-amber',
  3: 'bg-teal',
  4: 'bg-ok-text',
};

const INPUT_CLASS =
  'min-h-[44px] w-full rounded-[6px] border border-border-control bg-surface px-3.5 py-2.5 pr-12 text-sm text-ink placeholder:text-ink-muted focus:border-teal focus:outline-none disabled:cursor-not-allowed disabled:bg-surface-subtle disabled:opacity-70';

export const ResetPasswordPage: React.FC = () => {
  usePageMeta('Atur Ulang Password | LPJin', 'Buat password baru untuk akun LPJin Anda.');

  const [searchParams] = useSearchParams();

  const [stage, setStage] = useState<'checking' | 'ready' | 'invalid' | 'done'>('checking');
  const [recoveryToken, setRecoveryToken] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const strength = getPasswordStrength(password);

  useEffect(() => {
    let active = true;

    const resolveRecoverySession = async () => {
      const hashStr = typeof window !== 'undefined' ? window.location.hash.replace(/^#/, '') : '';
      const hashParams = new URLSearchParams(hashStr);

      if (
        searchParams.get('error') ||
        searchParams.get('error_description') ||
        hashParams.get('error') ||
        hashParams.get('error_description')
      ) {
        if (active) {
          setError('Tautan atur ulang password tidak valid atau sudah kedaluwarsa.');
          setStage('invalid');
        }
        return;
      }

      if (!isSupabaseConfigured) {
        if (active) {
          setError('Layanan autentikasi belum dikonfigurasi pada lingkungan ini.');
          setStage('invalid');
        }
        return;
      }

      try {
        const supabase = await getSupabaseClient();
        if (!active || !supabase) {
          if (active) {
            setError('Gagal menginisialisasi layanan autentikasi.');
            setStage('invalid');
          }
          return;
        }

        let token: string | null = null;

        const code = searchParams.get('code');
        if (code) {
          const { data: exchanged } = await supabase.auth.exchangeCodeForSession(code);
          token = exchanged.session?.access_token ?? null;
        }

        if (!token) {
          const { data: existing } = await supabase.auth.getSession();
          token = existing.session?.access_token ?? null;
        }

        if (!token) {
          const hashAccess = hashParams.get('access_token');
          const hashRefresh = hashParams.get('refresh_token');
          if (hashAccess && hashRefresh) {
            const { data: fromHash } = await supabase.auth.setSession({
              access_token: hashAccess,
              refresh_token: hashRefresh,
            });
            token = fromHash.session?.access_token ?? hashAccess;
          } else if (hashAccess) {
            token = hashAccess;
          }
        }

        if (!active) return;

        if (token) {
          setRecoveryToken(token);
          setStage('ready');
          try {
            window.history.replaceState(null, '', '/reset-password');
          } catch {
            // Abaikan jika history API dibatasi
          }
          return;
        }

        setError('Tautan atur ulang password tidak ditemukan atau sudah kedaluwarsa.');
        setStage('invalid');
      } catch {
        if (active) {
          setError('Tautan atur ulang password gagal diverifikasi. Silakan minta tautan baru.');
          setStage('invalid');
        }
      }
    };

    void resolveRecoverySession();
    return () => {
      active = false;
    };
  }, [searchParams]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || !recoveryToken) return;
    setError(null);

    const pwCheck = validatePassword(password);
    if (!pwCheck.ok) {
      setError(pwCheck.error);
      return;
    }
    if (pwCheck.value !== confirmPassword) {
      setError('Konfirmasi password baru tidak cocok.');
      return;
    }

    setSubmitting(true);
    try {
      await authResetPassword({ accessToken: recoveryToken, password: pwCheck.value });
      const supabase = await getSupabaseClient();
      await Promise.all([
        authLogout(recoveryToken).catch(() => {}),
        supabase ? supabase.auth.signOut().catch(() => {}) : Promise.resolve(),
      ]);
      setPassword('');
      setConfirmPassword('');
      setRecoveryToken(null);
      setStage('done');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Gagal menyimpan password baru. Minta tautan atur ulang baru jika sesi telah habis.',
      );
    } finally {
      setSubmitting(false);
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
              { label: 'Masuk', to: '/login' },
              { label: 'Atur ulang password' },
            ]}
          />

          {stage === 'checking' ? (
            <StatePanel
              kind="loading"
              title="Memverifikasi tautan pemulihan"
              description="Memeriksa keabsahan tautan atur ulang password Anda."
            />
          ) : (
            <div className="rounded-[8px] border border-border-subtle bg-surface p-6 sm:p-8">
              <h1 className="text-[28px] leading-[1.15] font-extrabold tracking-[-0.02em] text-ink">
                Buat password baru
              </h1>

              {stage === 'invalid' && (
                <div className="mt-4 space-y-4">
                  <div
                    role="alert"
                    className="rounded-[8px] border border-danger/25 bg-danger-bg p-3.5 text-sm font-medium text-danger-text"
                  >
                    {error || 'Tautan atur ulang password tidak valid atau sudah kedaluwarsa.'}
                  </div>
                  <Link
                    to="/forgot-password"
                    className="inline-flex min-h-[48px] w-full items-center justify-center rounded-[6px] bg-teal px-4 text-base font-bold text-white transition-colors hover:bg-teal-deep"
                  >
                    Minta tautan baru
                  </Link>
                  <p className="text-center text-sm text-ink-secondary">
                    <Link
                      to="/login"
                      className="inline-flex min-h-[44px] items-center font-bold text-teal underline"
                    >
                      Kembali ke halaman masuk
                    </Link>
                  </p>
                </div>
              )}

              {stage === 'done' && (
                <div className="mt-4 space-y-4">
                  <div
                    role="status"
                    className="rounded-[8px] border border-ok-text/20 bg-ok-bg p-3.5 text-sm font-medium text-ok-text"
                  >
                    Password Anda berhasil diperbarui. Silakan masuk menggunakan password baru Anda.
                  </div>
                  <Link
                    to="/login"
                    className="inline-flex min-h-[48px] w-full items-center justify-center rounded-[6px] bg-teal px-4 text-base font-bold text-white transition-colors hover:bg-teal-deep"
                  >
                    Masuk ke LPJin
                  </Link>
                </div>
              )}

              {stage === 'ready' && (
                <>
                  <p className="mt-2 text-base leading-relaxed text-ink-secondary">
                    Masukkan password baru yang kuat untuk mengamankan akun LPJin Anda.
                  </p>

                  {error && (
                    <div
                      role="alert"
                      className="mt-4 rounded-[8px] border border-danger/25 bg-danger-bg p-3.5 text-sm font-medium text-danger-text"
                    >
                      {error}
                    </div>
                  )}

                  <form onSubmit={(e) => void handleSubmit(e)} noValidate className="mt-6 space-y-4">
                    <div>
                      <label
                        htmlFor="reset-password"
                        className="mb-1.5 block text-sm font-semibold text-ink"
                      >
                        Password Baru
                      </label>
                      <div className="relative">
                        <input
                          id="reset-password"
                          name="password"
                          type={showPassword ? 'text' : 'password'}
                          autoComplete="new-password"
                          maxLength={72}
                          required
                          disabled={submitting}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="Minimal 8 karakter"
                          aria-describedby="reset-password-hint"
                          className={INPUT_CLASS}
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          disabled={submitting}
                          aria-label={showPassword ? 'Sembunyikan password baru' : 'Tampilkan password baru'}
                          aria-pressed={showPassword}
                          className="absolute top-1/2 right-0.5 inline-flex min-h-[44px] min-w-[44px] -translate-y-1/2 items-center justify-center rounded-[6px] text-ink-secondary hover:text-ink disabled:opacity-50"
                        >
                          {showPassword ? <IconEyeOff className="h-4 w-4" /> : <IconEye className="h-4 w-4" />}
                        </button>
                      </div>

                      <div id="reset-password-hint" className="mt-2 space-y-1.5">
                        {strength.score > 0 && (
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
                              Kekuatan password:{' '}
                              <span className="font-semibold text-ink">{strength.label}</span>
                            </p>
                          </div>
                        )}
                        <p className="text-xs text-ink-muted">
                          Min. 8 karakter, kombinasi huruf &amp; angka.
                        </p>
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="reset-password-confirm"
                        className="mb-1.5 block text-sm font-semibold text-ink"
                      >
                        Konfirmasi Password Baru
                      </label>
                      <div className="relative">
                        <input
                          id="reset-password-confirm"
                          name="confirmPassword"
                          type={showConfirm ? 'text' : 'password'}
                          autoComplete="new-password"
                          maxLength={72}
                          required
                          disabled={submitting}
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="Ulangi password baru"
                          className={INPUT_CLASS}
                        />
                        <button
                          type="button"
                          onClick={() => setShowConfirm((prev) => !prev)}
                          disabled={submitting}
                          aria-label={
                            showConfirm
                              ? 'Sembunyikan konfirmasi password'
                              : 'Tampilkan konfirmasi password'
                          }
                          aria-pressed={showConfirm}
                          className="absolute top-1/2 right-0.5 inline-flex min-h-[44px] min-w-[44px] -translate-y-1/2 items-center justify-center rounded-[6px] text-ink-secondary hover:text-ink disabled:opacity-50"
                        >
                          {showConfirm ? <IconEyeOff className="h-4 w-4" /> : <IconEye className="h-4 w-4" />}
                        </button>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={submitting}
                      className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[6px] bg-teal px-4 text-base font-bold text-white transition-colors hover:bg-teal-deep disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {submitting && <IconSpinner className="h-5 w-5 text-white" />}
                      <span>{submitting ? 'Menyimpan password...' : 'Simpan password baru'}</span>
                    </button>
                  </form>
                </>
              )}
            </div>
          )}

          <p className="mt-4 text-center text-sm leading-relaxed text-ink-secondary">
            Kendala pemulihan akun? Hubungi{' '}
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
