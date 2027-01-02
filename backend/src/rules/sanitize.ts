/**
 * Mencegah Excel Formula Injection (SEC-09 / DR-SAN-01).
 * Jika karakter pertama adalah =, +, -, @, \t, atau \r, tambahkan prefix apostrof '.
 */
export function sanitizeExcelCell(s: string): string {
  if (!s) return "";
  const c = s[0];
  if (c === "=" || c === "+" || c === "-" || c === "@" || c === "\t" || c === "\r") {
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
