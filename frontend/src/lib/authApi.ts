import { ApiError } from './api';

const AUTH_API_BASE =
  ((import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim() ||
    'https://lpjin-api.vercel.app').replace(/\/+$/, '') + '/api/auth';

export interface AuthSessionTokens {
  access_token: string;
  refresh_token: string;
}

export interface AuthSessionResult {
  access_token?: string;
  refresh_token?: string;
  session?: { access_token?: string; refresh_token?: string } | null;
  requires_email_verification?: boolean;
  message?: string;
  next?: string;
}

export function extractSessionTokens(
  res: AuthSessionResult | null | undefined,
): AuthSessionTokens | null {
  if (!res) return null;
  const accessToken = res.access_token || res.session?.access_token;
  const refreshToken = res.refresh_token || res.session?.refresh_token;
  if (
    typeof accessToken === 'string' &&
    accessToken &&
    typeof refreshToken === 'string' &&
    refreshToken
  ) {
    return { access_token: accessToken, refresh_token: refreshToken };
  }
  return null;
}

function defaultAuthErrorMessage(status: number): string {
  if (status === 400 || status === 422) {
    return 'Data yang Anda masukkan tidak valid. Periksa kembali formulir.';
  }
  if (status === 401) return 'Email atau password salah, atau sesi telah berakhir.';
  if (status === 403) return 'Akses ditolak. Pastikan verifikasi email atau keamanan telah selesai.';
  if (status === 409) return 'Email sudah terdaftar. Silakan masuk atau gunakan tautan lupa password.';
  if (status === 429) return 'Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi.';
  if (status >= 500) {
    return 'Layanan autentikasi sedang mengalami kendala. Silakan coba beberapa saat lagi.';
  }
  return 'Permintaan autentikasi tidak dapat diproses.';
}

function safeAuthMessage(raw: unknown, status: number): string {
  if (typeof raw !== 'string') return defaultAuthErrorMessage(status);
  const msg = raw.trim();
  if (!msg || msg.length > 300 || /stack|trace|select\s+|insert\s+|postgres|bearer\s+/i.test(msg)) {
    return defaultAuthErrorMessage(status);
  }
  return msg;
}

async function authRequest<T>(
  path: string,
  body?: Record<string, unknown>,
  accessToken?: string,
): Promise<T> {
  const headers = new Headers({ 'Content-Type': 'application/json' });
  if (accessToken) {
    headers.set('Authorization', `Bearer ${accessToken}`);
  }

  let res: Response;
  try {
    res = await fetch(`${AUTH_API_BASE}${path}`, {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify(body ?? {}),
    });
  } catch {
    throw new ApiError(0, 'Gagal terhubung ke server LPJin. Periksa koneksi internet Anda.');
  }

  const json = (await res.json().catch(() => null)) as
    | { data?: T; error?: { code?: string; message?: string } }
    | null;

  if (!res.ok) {
    const code = typeof json?.error?.code === 'string' ? json.error.code : undefined;
    throw new ApiError(res.status, safeAuthMessage(json?.error?.message, res.status), code);
  }

  return (json && 'data' in json ? json.data : undefined) as T;
}

export function authLogin(input: {
  email: string;
  password: string;
  captchaToken?: string;
  next?: string;
}): Promise<AuthSessionResult> {
  return authRequest<AuthSessionResult>('/login', {
    email: input.email,
    password: input.password,
    ...(input.captchaToken ? { captchaToken: input.captchaToken } : {}),
    ...(input.next ? { next: input.next } : {}),
  });
}

export function authRegister(input: {
  fullName: string;
  email: string;
  password: string;
  captchaToken?: string;
  next?: string;
}): Promise<AuthSessionResult> {
  return authRequest<AuthSessionResult>('/register', {
    fullName: input.fullName,
    email: input.email,
    password: input.password,
    ...(input.captchaToken ? { captchaToken: input.captchaToken } : {}),
    ...(input.next ? { next: input.next } : {}),
  });
}

export function authMagicLink(input: {
  email: string;
  captchaToken?: string;
  next?: string;
}): Promise<{ message?: string }> {
  return authRequest<{ message?: string }>('/magic-link', {
    email: input.email,
    ...(input.captchaToken ? { captchaToken: input.captchaToken } : {}),
    ...(input.next ? { next: input.next } : {}),
  });
}

export function authForgotPassword(input: {
  email: string;
  captchaToken?: string;
}): Promise<{ message?: string }> {
  return authRequest<{ message?: string }>('/forgot-password', {
    email: input.email,
    ...(input.captchaToken ? { captchaToken: input.captchaToken } : {}),
  });
}

export function authResetPassword(input: {
  accessToken: string;
  password: string;
}): Promise<{ message?: string }> {
  return authRequest<{ message?: string }>(
    '/reset-password',
    { accessToken: input.accessToken, password: input.password },
    input.accessToken,
  );
}

export function authSyncSession(input: {
  accessToken: string;
  refreshToken?: string;
}): Promise<{ user?: { id: string; email: string; full_name: string } }> {
  return authRequest<{ user?: { id: string; email: string; full_name: string } }>(
    '/session',
    {
      accessToken: input.accessToken,
      ...(input.refreshToken ? { refreshToken: input.refreshToken } : {}),
    },
    input.accessToken,
  );
}

export function authLogout(accessToken?: string): Promise<{ logged_out?: boolean }> {
  return authRequest<{ logged_out?: boolean }>(
    '/logout',
    accessToken ? { accessToken } : {},
    accessToken,
  );
}
