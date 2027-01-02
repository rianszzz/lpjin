const CONTROL_CHARS_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const EMAIL_RE = /^[^\s@,;<>()[\]\\]+@[^\s@,;<>()[\]\\]+\.[^\s@,;<>()[\]\\]{2,}$/;

const UNSAFE_SCRIPT_PATTERNS: RegExp[] = [
  /<\s*\/?\s*script\b/i,
  /(?:javascript|vbscript)\s*:/i,
  /data\s*:\s*text\/html/i,
  /\bon[a-z]+\s*=/i,
  /<[a-z!/][^>]*>/i,
];

export function stripControlChars(s: string): string {
  return s.replace(CONTROL_CHARS_RE, '');
}

export function hasUnsafeScriptInput(s: string): boolean {
  const cleaned = stripControlChars(s);
  return UNSAFE_SCRIPT_PATTERNS.some((re) => re.test(cleaned));
}

export function validateSafeText(
  input: string,
  label: string,
  opts?: { required?: boolean; maxLen?: number },
): { ok: true; value: string } | { ok: false; error: string } {
  const value = stripControlChars(input).trim();
  if (opts?.required && !value) {
    return { ok: false, error: `${label} wajib diisi.` };
  }
  if (opts?.maxLen && value.length > opts.maxLen) {
    return { ok: false, error: `${label} maksimal ${opts.maxLen} karakter.` };
  }
  if (value && hasUnsafeScriptInput(value)) {
    return {
      ok: false,
      error: `${label} mengandung tag HTML atau pola skrip yang tidak diizinkan.`,
    };
  }
  return { ok: true, value };
}

export function safeImageUrl(url: string | null | undefined): string | undefined {
  if (!url) return undefined;
  const cleaned = stripControlChars(url).trim();
  if (!cleaned) return undefined;

  if (cleaned.startsWith('/')) {
    if (cleaned.startsWith('//') || cleaned.includes('\\')) return undefined;
    return cleaned;
  }

  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol === 'https:' || parsed.protocol === 'blob:') {
      return cleaned;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

export function safeWhatsAppHref(phone: string | null | undefined, text: string): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, '');
  const normalized = digits.startsWith('08') ? `62${digits.slice(1)}` : digits;
  if (!/^628\d{7,12}$/.test(normalized)) return null;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(stripControlChars(text))}`;
}

export function safeMailtoHref(
  email: string | null | undefined,
  subject: string,
  body: string,
): string | null {
  const trimmed = email ? stripControlChars(email).trim() : '';
  if (!trimmed || !EMAIL_RE.test(trimmed)) return null;
  return `mailto:${encodeURIComponent(trimmed)}?subject=${encodeURIComponent(
    stripControlChars(subject),
  )}&body=${encodeURIComponent(stripControlChars(body))}`;
}

export function safeInternalPath(
  path: string | null | undefined,
  fallback = '/kegiatan',
): string {
  if (!path) return fallback;
  const cleaned = stripControlChars(path).trim();
  if (
    !cleaned.startsWith('/') ||
    cleaned.startsWith('//') ||
    cleaned.startsWith('/\\') ||
    cleaned.includes('\\') ||
    cleaned.includes('://') ||
    /[\r\n]/.test(cleaned)
  ) {
    return fallback;
  }
  if (/^\/(?:login|register|forgot-password|reset-password|auth\/callback)(?:[/?#]|$)/.test(cleaned)) {
    return fallback;
  }
  return cleaned;
}

export function validateEmail(
  raw: string,
): { ok: true; value: string } | { ok: false; error: string } {
  const value = stripControlChars(raw).trim().toLowerCase();
  if (!value) {
    return { ok: false, error: 'Email wajib diisi.' };
  }
  const [local] = value.split('@');
  if (
    value.length > 254 ||
    !EMAIL_RE.test(value) ||
    !local ||
    local.startsWith('.') ||
    local.endsWith('.') ||
    local.includes('..')
  ) {
    return { ok: false, error: 'Format email tidak valid.' };
  }
  return { ok: true, value };
}

export function validatePassword(
  raw: string,
): { ok: true; value: string } | { ok: false; error: string } {
  if (!raw) {
    return { ok: false, error: 'Password wajib diisi.' };
  }
  if (raw.length < 8) {
    return { ok: false, error: 'Password minimal 8 karakter.' };
  }
  if (raw.length > 72) {
    return { ok: false, error: 'Password maksimal 72 karakter.' };
  }
  if (!/[A-Za-z]/.test(raw) || !/[0-9]/.test(raw)) {
    return { ok: false, error: 'Password wajib mengandung minimal 1 huruf dan 1 angka.' };
  }
  return { ok: true, value: raw };
}

export function getPasswordStrength(pw: string): { score: 0 | 1 | 2 | 3 | 4; label: string } {
  if (!pw) return { score: 0, label: '' };
  if (pw.length < 8) return { score: 1, label: 'Terlalu pendek' };

  let score = 0;
  if (pw.length >= 8) score += 1;
  if (pw.length >= 12) score += 1;
  if (/[A-Za-z]/.test(pw) && /[0-9]/.test(pw)) score += 1;
  if (/[A-Z]/.test(pw) || /[^A-Za-z0-9]/.test(pw)) score += 1;

  const clamped = Math.min(4, Math.max(1, score)) as 1 | 2 | 3 | 4;
  const labels: Record<1 | 2 | 3 | 4, string> = {
    1: 'Lemah',
    2: 'Cukup',
    3: 'Baik',
    4: 'Kuat',
  };
  return { score: clamped, label: labels[clamped] };
}

export function validateFullName(
  raw: string,
): { ok: true; value: string } | { ok: false; error: string } {
  const checked = validateSafeText(raw, 'Nama lengkap', { required: true, maxLen: 100 });
  if (!checked.ok) return checked;
  if (checked.value.length < 2) {
    return { ok: false, error: 'Nama lengkap minimal 2 karakter.' };
  }
  return checked;
}
