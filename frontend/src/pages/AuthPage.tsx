import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { useAppStore } from '../features/demo/demoStore';
import { usePageMeta } from '../lib/meta';
import { Breadcrumbs, PublicFooter, PublicHeader } from '../components/PublicLayout';
import { IconSpinner } from '../components/Icons';
import { safeInternalPath } from '../lib/sanitize';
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

export const AuthPage: React.FC<{ mode: 'login' | 'register' }> = ({ mode }) => {
  usePageMeta(
    mode === 'login' ? 'Masuk | LPJin' : 'Buat Akun | LPJin',
    mode === 'login'
      ? 'Masuk ke ruang kerja LPJin menggunakan akun Google Anda untuk memeriksa bukti belanja dan menyusun LPJ kegiatan.'
      : 'Buat akun LPJin menggunakan akun Google Anda untuk mengelola RAB, pemeriksaan nota, dan laporan kegiatan organisasi.',
  );

  const navigate = useNavigate();
  const location = useLocation();
  const { session, authReady, ensureAuthReady } = useAppStore();

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
    if (!authReady) ensureAuthReady();
  }, [mode, authReady, ensureAuthReady]);

  useEffect(() => {
    if (!authReady || !session) return;
    const rawFrom = (location.state as { from?: unknown } | null)?.from;
    const target = safeInternalPath(typeof rawFrom === 'string' ? rawFrom : null, '/kegiatan');
    navigate(target, { replace: true });
  }, [authReady, session, location.state, navigate]);

  const handleGoogleSignIn = async () => {
    if (loading) return;
    setError(null);

    if (!isSupabaseConfigured) {
      setError('Layanan autentikasi belum dikonfigurasi pada lingkungan ini.');
      return;
    }

    setLoading(true);
    try {
      const supabase = await getSupabaseClient();
      if (!supabase) {
        setError('Gagal memuat layanan autentikasi. Coba muat ulang halaman.');
        setLoading(false);
        return;
      }

      const rawFrom = (location.state as { from?: unknown } | null)?.from;
      const safeNext = safeInternalPath(typeof rawFrom === 'string' ? rawFrom : null, '/kegiatan');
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
        setLoading(false);
      }
    } catch {
      setError('Terjadi kendala saat menghubungkan ke Google. Silakan coba lagi.');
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
              { label: mode === 'login' ? 'Masuk' : 'Buat akun' },
            ]}
          />

          <div className="rounded-[8px] border border-border-subtle bg-surface p-6 sm:p-8">
            <h1 className="text-[28px] leading-[1.15] font-extrabold tracking-[-0.02em] text-ink">
              {mode === 'login' ? 'Masuk ke LPJin' : 'Buat akun LPJin'}
            </h1>
            <p className="mt-2 text-base leading-relaxed text-ink-secondary">
              {mode === 'login'
                ? 'Masuk dengan akun Google untuk mengakses ruang kerja LPJ pribadi Anda.'
                : 'Gunakan akun Google untuk membuat ruang kerja RAB dan LPJ kegiatan Anda.'}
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

            <button
              type="button"
              onClick={() => void handleGoogleSignIn()}
              disabled={loading || !isSupabaseConfigured}
              className="mt-6 inline-flex min-h-[48px] w-full items-center justify-center gap-3 rounded-[6px] border border-border-control bg-surface px-4 text-base font-bold text-ink transition-colors hover:bg-surface-subtle disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? <IconSpinner className="h-5 w-5 text-teal" /> : <GoogleMark />}
              <span>{loading ? 'Mengalihkan ke Google...' : 'Lanjutkan dengan Google'}</span>
            </button>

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
                  Baru pertama kali di LPJin?{' '}
                  <Link
                    to="/register"
                    className="inline-flex min-h-[44px] items-center font-bold text-teal underline"
                  >
                    Buat akun
                  </Link>
                </>
              ) : (
                <>
                  Sudah pernah masuk sebelumnya?{' '}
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
