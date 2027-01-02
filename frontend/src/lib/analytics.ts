export type CookieConsentChoice = 'essential' | 'all';

const STORAGE_KEY = 'lpjin_cookie_consent';
const GA_ID = ((import.meta.env.VITE_GA_MEASUREMENT_ID as string | undefined) || '').trim();
const VALID_GA_ID = /^G-[A-Z0-9]{6,16}$/i.test(GA_ID) ? GA_ID : '';

let gaLoaded = false;

export const isAnalyticsConfigured = Boolean(VALID_GA_ID);

export function getSavedConsent(): CookieConsentChoice | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw === 'all' || raw === 'essential' ? raw : null;
  } catch {
    return null;
  }
}

export function saveConsent(choice: CookieConsentChoice) {
  try {
    window.localStorage.setItem(STORAGE_KEY, choice);
  } catch {
    // Abaikan jika penyimpanan lokal dibatasi browser
  }
  if (choice === 'all') {
    initOptInAnalytics();
  }
}

export function openCookiePreferences() {
  window.dispatchEvent(new CustomEvent('lpjin:open-cookie-consent'));
}

/**
 * Hanya memuat Google Analytics (GA4) jika:
 * 1. VITE_GA_MEASUREMENT_ID terpasang dengan format valid (G-XXXXXXXXXX), dan
 * 2. Pengguna sudah memilih persetujuan 'all' (opt-in sesuai UU PDP).
 */
export function initOptInAnalytics() {
  if (gaLoaded || !VALID_GA_ID) return;
  if (getSavedConsent() !== 'all') return;
  gaLoaded = true;

  const w = window as unknown as { dataLayer?: unknown[]; gtag?: (...args: unknown[]) => void };
  w.dataLayer = w.dataLayer || [];
  w.gtag = function gtag(...args: unknown[]) {
    w.dataLayer?.push(args);
  };
  w.gtag('js', new Date());
  w.gtag('config', VALID_GA_ID, { anonymize_ip: true });

  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(VALID_GA_ID)}`;
  document.head.appendChild(script);
}
