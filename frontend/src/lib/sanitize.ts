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
    /[\r\n]/.test(cleaned)
  ) {
    return fallback;
  }
  if (cleaned === '/login' || cleaned === '/register' || cleaned.startsWith('/auth/callback')) {
    return fallback;
  }
  return cleaned;
}
