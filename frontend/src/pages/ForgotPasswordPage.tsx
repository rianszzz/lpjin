import React, { useState } from 'react';
import { Link } from 'react-router';
import { usePageMeta } from '../lib/meta';
import { Breadcrumbs, PublicFooter, PublicHeader } from '../components/PublicLayout';
import { IconSpinner } from '../components/Icons';
import { authForgotPassword } from '../lib/authApi';
import { validateEmail } from '../lib/sanitize';

const INPUT_CLASS =
  'min-h-[44px] w-full rounded-[6px] border border-border-control bg-surface px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted focus:border-teal focus:outline-none disabled:cursor-not-allowed disabled:bg-surface-subtle disabled:opacity-70';

export const ForgotPasswordPage: React.FC = () => {
  usePageMeta(
    'Lupa Password | LPJin',
    'Minta tautan atur ulang password untuk akun LPJin Anda.',
  );

  const [email, setEmail] = useState('');
  const [captchaToken] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setError(null);
    setSuccess(null);

    const check = validateEmail(email);
    if (!check.ok) {
      setError(check.error);
      return;
    }

    setLoading(true);
    try {
      const res = await authForgotPassword({ email: check.value, captchaToken });
      setSuccess(
        res?.message ||
          'Jika email terdaftar di LPJin, tautan atur ulang password telah dikirim. Periksa kotak masuk atau folder spam Anda.',
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Gagal mengirim tautan atur ulang password. Silakan coba lagi.',
      );
    } finally {
      setLoading(false);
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
              { label: 'Lupa password' },
            ]}
          />

          <div className="rounded-[8px] border border-border-subtle bg-surface p-6 sm:p-8">
            <h1 className="text-[28px] leading-[1.15] font-extrabold tracking-[-0.02em] text-ink">
              Atur ulang password
            </h1>
            <p className="mt-2 text-base leading-relaxed text-ink-secondary">
              Masukkan alamat email akun LPJin Anda. Kami akan mengirimkan tautan untuk membuat
              password baru.
            </p>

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

            <form onSubmit={(e) => void handleSubmit(e)} noValidate className="mt-6 space-y-4">
              <div>
                <label htmlFor="forgot-email" className="mb-1.5 block text-sm font-semibold text-ink">
                  Email
                </label>
                <input
                  id="forgot-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  maxLength={254}
                  required
                  disabled={loading}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nama@organisasi.ac.id"
                  className={INPUT_CLASS}
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[6px] bg-teal px-4 text-base font-bold text-white transition-colors hover:bg-teal-deep disabled:cursor-not-allowed disabled:opacity-60"
              >
                {loading && <IconSpinner className="h-5 w-5 text-white" />}
                <span>{loading ? 'Mengirim tautan...' : 'Kirim tautan atur ulang'}</span>
              </button>
            </form>

            <p className="mt-6 border-t border-border-subtle pt-5 text-center text-sm text-ink-secondary">
              Ingat password Anda?{' '}
              <Link
                to="/login"
                className="inline-flex min-h-[44px] items-center font-bold text-teal underline"
              >
                Kembali ke halaman masuk
              </Link>
            </p>
          </div>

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
