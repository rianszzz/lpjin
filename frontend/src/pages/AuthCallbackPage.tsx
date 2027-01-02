import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { usePageMeta } from '../lib/meta';
import { StatePanel } from '../components/Primitives';
import { safeInternalPath } from '../lib/sanitize';
import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabase';

const OAUTH_NEXT_KEY = 'lpjin_oauth_next';

function consumeSafeNextPath(): string {
  try {
    const raw = sessionStorage.getItem(OAUTH_NEXT_KEY);
    sessionStorage.removeItem(OAUTH_NEXT_KEY);
    return safeInternalPath(raw, '/kegiatan');
  } catch {
    return '/kegiatan';
  }
}

export const AuthCallbackPage: React.FC = () => {
  usePageMeta('Menyelesaikan Masuk | LPJin', 'Memverifikasi sesi autentikasi Google Anda di LPJin.');

  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    const finishLogin = async () => {
      const oauthError = searchParams.get('error') || searchParams.get('error_description');
      if (oauthError) {
        if (active) {
          setError('Autentikasi Google dibatalkan atau gagal. Silakan coba masuk kembali.');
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

        const { data: initialData } = await supabase.auth.getSession();
        if (initialData.session) {
          if (active) navigate(consumeSafeNextPath(), { replace: true });
          return;
        }

        const code = searchParams.get('code');
        if (code) {
          const { data: exchanged, error: exchangeErr } =
            await supabase.auth.exchangeCodeForSession(code);
          if (!active) return;
          if (exchanged.session) {
            navigate(consumeSafeNextPath(), { replace: true });
            return;
          }
          // Jika detectSessionInUrl sudah menukar kode secara paralel, cek ulang sesi aktif
          const { data: recheck } = await supabase.auth.getSession();
          if (!active) return;
          if (recheck.session) {
            navigate(consumeSafeNextPath(), { replace: true });
            return;
          }
          if (exchangeErr) {
            setError('Tautan autentikasi sudah tidak berlaku atau gagal diverifikasi. Silakan masuk ulang.');
            return;
          }
        }

        const { data: finalCheck } = await supabase.auth.getSession();
        if (!active) return;
        if (finalCheck.session) {
          navigate(consumeSafeNextPath(), { replace: true });
          return;
        }

        setError('Sesi masuk tidak ditemukan. Silakan lanjutkan kembali dengan Google.');
      } catch {
        if (active) {
          setError('Terjadi kendala saat memverifikasi sesi Google Anda. Silakan coba lagi.');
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
            title="Menyelesaikan masuk dengan Google"
            description="Memverifikasi sesi Anda dan menyiapkan ruang kerja LPJin."
          />
        )}
      </div>
    </div>
  );
};
