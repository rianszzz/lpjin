import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { usePageMeta } from '../lib/meta';
import { StatePanel } from '../components/Primitives';
import { authSyncSession } from '../lib/authApi';
import { safeInternalPath } from '../lib/sanitize';
import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabase';

const OAUTH_NEXT_KEY = 'lpjin_oauth_next';

function consumeSafeNextPath(queryNext: string | null): string {
  let storedNext: string | null = null;
  try {
    storedNext = sessionStorage.getItem(OAUTH_NEXT_KEY);
    sessionStorage.removeItem(OAUTH_NEXT_KEY);
  } catch {
    storedNext = null;
  }
  if (queryNext) {
    return safeInternalPath(queryNext, '/kegiatan');
  }
  return safeInternalPath(storedNext, '/kegiatan');
}

export const AuthCallbackPage: React.FC = () => {
  usePageMeta('Menyelesaikan Masuk | LPJin', 'Memverifikasi sesi autentikasi Anda di LPJin.');

  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    const finishLogin = async () => {
      const hashStr = typeof window !== 'undefined' ? window.location.hash.replace(/^#/, '') : '';
      const hashParams = new URLSearchParams(hashStr);

      const authError =
        searchParams.get('error') ||
        searchParams.get('error_description') ||
        hashParams.get('error') ||
        hashParams.get('error_description');
      if (authError) {
        if (active) {
          setError('Proses autentikasi dibatalkan atau gagal. Silakan coba masuk kembali.');
        }
        return;
      }

      const authType = searchParams.get('type') || hashParams.get('type');
      if (authType === 'recovery') {
        if (active) {
          navigate(`/reset-password${window.location.search}${window.location.hash}`, {
            replace: true,
          });
        }
        return;
      }

      if (!isSupabaseConfigured) {
        if (active) {
          setError('Layanan autentikasi belum dikonfigurasi pada lingkungan ini.');
        }
        return;
      }

      try {
        const supabase = await getSupabaseClient();
        if (!active || !supabase) {
          if (active) setError('Gagal menginisialisasi layanan autentikasi.');
          return;
        }

        const completeWithSession = async (
          sessionObj: { access_token: string; refresh_token?: string } | null,
        ) => {
          if (!sessionObj?.access_token) return false;
          await authSyncSession({
            accessToken: sessionObj.access_token,
            refreshToken: sessionObj.refresh_token,
          }).catch(() => {});
          if (active) {
            navigate(consumeSafeNextPath(searchParams.get('next')), { replace: true });
          }
          return true;
        };

        const { data: initialData } = await supabase.auth.getSession();
        if (!active) return;
        if (await completeWithSession(initialData.session)) return;

        const code = searchParams.get('code');
        if (code) {
          const { data: exchanged, error: exchangeErr } =
            await supabase.auth.exchangeCodeForSession(code);
          if (!active) return;
          if (await completeWithSession(exchanged.session)) return;

          const { data: recheck } = await supabase.auth.getSession();
          if (!active) return;
          if (await completeWithSession(recheck.session)) return;

          if (exchangeErr) {
            setError(
              'Tautan autentikasi sudah tidak berlaku atau gagal diverifikasi. Silakan masuk ulang.',
            );
            return;
          }
        }

        const hashAccess = hashParams.get('access_token');
        const hashRefresh = hashParams.get('refresh_token');
        if (hashAccess && hashRefresh) {
          const { data: fromHash } = await supabase.auth.setSession({
            access_token: hashAccess,
            refresh_token: hashRefresh,
          });
          if (!active) return;
          if (await completeWithSession(fromHash.session)) return;
        }

        const { data: finalCheck } = await supabase.auth.getSession();
        if (!active) return;
        if (await completeWithSession(finalCheck.session)) return;

        setError('Sesi masuk tidak ditemukan. Silakan coba masuk kembali.');
      } catch {
        if (active) {
          setError('Terjadi kendala saat memverifikasi sesi Anda. Silakan coba lagi.');
        }
      }
    };

    void finishLogin();
    return () => {
      active = false;
    };
  }, [navigate, searchParams]);

  return (
    <div className="flex min-h-dvh items-center justify-center bg-canvas px-4">
      <div className="w-full max-w-md space-y-4">
        {error ? (
          <div className="rounded-[8px] border border-border-subtle bg-surface p-6 text-center">
            <h1 className="text-lg font-bold text-ink">Gagal menyelesaikan masuk</h1>
            <p role="alert" className="mt-2 text-sm text-danger-text">
              {error}
            </p>
            <Link
              to="/login"
              className="mt-5 inline-flex min-h-[44px] items-center justify-center rounded-[6px] bg-teal px-5 text-sm font-bold text-white hover:bg-teal-deep"
            >
              Kembali ke halaman masuk
            </Link>
          </div>
        ) : (
          <StatePanel
            kind="loading"
            title="Menyelesaikan proses masuk"
            description="Memverifikasi sesi Anda dan menyiapkan ruang kerja LPJin."
          />
        )}
      </div>
    </div>
  );
};
