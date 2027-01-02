import React, { useEffect, useState } from 'react';
import { Link } from 'react-router';
import {
  getSavedConsent,
  initOptInAnalytics,
  isAnalyticsConfigured,
  saveConsent,
  type CookieConsentChoice,
} from '../lib/analytics';

export const CookieConsent: React.FC = () => {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const saved = getSavedConsent();
    if (saved === 'all') {
      initOptInAnalytics();
    } else if (!saved) {
      setVisible(true);
    }

    const onOpen = () => setVisible(true);
    window.addEventListener('lpjin:open-cookie-consent', onOpen);
    return () => window.removeEventListener('lpjin:open-cookie-consent', onOpen);
  }, []);

  if (!visible) return null;

  const choose = (choice: CookieConsentChoice) => {
    saveConsent(choice);
    setVisible(false);
  };

  return (
    <aside
      aria-label="Persetujuan cookie"
      className="fixed inset-x-4 bottom-[calc(env(safe-area-inset-bottom)+0.75rem)] z-50 mx-auto max-w-2xl rounded-[8px] border border-border-subtle bg-surface p-4 shadow-lg sm:left-6 sm:right-auto sm:mx-0 sm:max-w-md" /* taste-skill-ignore */
    >
      <p className="text-sm font-bold text-ink">Pengaturan cookie dan privasi</p>
      <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
        LPJin memakai penyimpanan esensial untuk menjaga sesi masuk Anda.{' '}
        {isAnalyticsConfigured
          ? 'Analitik kunjungan (Google Analytics) hanya aktif jika Anda menyetujuinya.'
          : 'Saat ini tidak ada pelacakan pihak ketiga aktif di situs ini.'}{' '}
        Baca selengkapnya di{' '}
        <Link to="/cookie" className="font-semibold text-teal underline">
          Kebijakan Cookie
        </Link>{' '}
        dan{' '}
        <Link to="/privasi" className="font-semibold text-teal underline">
          Kebijakan Privasi
        </Link>
        .
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => choose('essential')}
          className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-[6px] border border-border-control bg-surface px-3 text-xs font-semibold text-ink hover:bg-surface-subtle"
        >
          Hanya esensial
        </button>
        <button
          type="button"
          onClick={() => choose('all')}
          className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-[6px] bg-teal px-3 text-xs font-bold text-white hover:bg-teal-deep"
        >
          Terima semua
        </button>
      </div>
    </aside>
  );
};
