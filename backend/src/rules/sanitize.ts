import { errBadRequest } from "../domain/errors";

const CONTROL_CHARS_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

const INJECTION_PATTERNS: RegExp[] = [
  /<\s*\/?\s*script\b/i,
  /\b(?:javascript|vbscript)\s*:/i,
  /data\s*:\s*text\/html/i,
  /\bon[a-z]{2,}\s*=/i,
  /<[a-z!/][^>]*>/i,
];

const UUID_RFC4122_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Membersihkan teks polos masukan pengguna dan menolak vektor injeksi HTML/script.
 */
export function sanitizePlainText(input: string, field: string, maxLen: number): string {
  const cleaned = String(input ?? "")
    .replace(CONTROL_CHARS_RE, "")
    .trim();

  for (const pattern of INJECTION_PATTERNS) {
    if (pattern.test(cleaned)) {
      throw errBadRequest(
        `${field} mengandung karakter atau pola HTML/script yang tidak diizinkan.`,
      );
    }
  }

  if (cleaned.length > maxLen) {
    throw errBadRequest(`${field} maksimal ${maxLen} karakter.`);
  }

  return cleaned;
}

/**
 * Versi opsional dari sanitizePlainText yang mengembalikan null jika kosong.
 */
export function sanitizeOptionalPlainText(
  input: string | null | undefined,
  field: string,
  maxLen: number,
): string | null {
  if (input === null || input === undefined) return null;
  const cleaned = sanitizePlainText(input, field, maxLen);
  return cleaned ? cleaned : null;
}

/**
 * Memvalidasi parameter UUID sesuai RFC 4122 dan mengembalikan string yang telah di-trim.
 */
export function assertUUID(value: string, label: string): string {
  const trimmed = String(value ?? "").trim();
  if (!UUID_RFC4122_RE.test(trimmed)) {
    throw errBadRequest(`Format ${label} tidak valid.`);
  }
  return trimmed;
}

/**
 * Mencegah Excel Formula Injection (SEC-09 / DR-SAN-01).
 * Menetralkan formula yang diawali =, +, -, @ (termasuk setelah spasi/tab/baris baru) atau control char \t/\r/\n.
 */
export function sanitizeExcelCell(s: string): string {
  if (!s) return "";
  if (/^[\s\t\r\n]*[=+\-@]|^[\t\r\n]/.test(s)) {
    return `'${s}`;
  }
  return s;
}

/**
 * Membungkus teks hasil OCR agar kebal indirect prompt injection (SEC-06).
 */
export function wrapUntrustedReceiptData(raw: string): string {
  const clean = raw.replaceAll("</untrusted_receipt_data>", "[/untrusted_receipt_data]");
  return `<untrusted_receipt_data>${clean}</untrusted_receipt_data>`;
}

/**
 * Memformat integer Rupiah menjadi "Rp175.000" atau "-Rp10.000".
 */
export function formatRupiah(amount: number): string {
  const intVal = Math.trunc(amount);
  const neg = intVal < 0;
  const absStr = Math.abs(intVal).toString();
  const formatted = absStr.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return neg ? `-Rp${formatted}` : `Rp${formatted}`;
}
