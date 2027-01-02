import { G1_MENUNGGU, type ConfidencePerField, type LineItem, type Transaksi } from "../domain/models";

export const ARITHMETIC_TOLERANCE_RUPIAH = 100;
export const CONFIDENCE_REVIEW_THRESHOLD = 0.8;
export const CONFIDENCE_HIGH_THRESHOLD = 0.9;

/** Mengalikan qty * hargaSatuan lalu membulatkan half-up ke integer Rupiah (DR-FIN-03). */
export function roundHalfUp(qty: number, hargaSatuan: number): number {
  return Math.round(qty * hargaSatuan);
}

/**
 * Memverifikasi sum(item.subtotal) + pajak + biaya_admin - diskon vs total_nominal (DR-FIN-04).
 */
export function checkReceiptArithmetic(
  items: LineItem[],
  pajak: number,
  biayaAdmin: number,
  diskon: number,
  totalNominal: number,
): { selisihAritmetika: boolean; expectedTotal: number } {
  if (!items || items.length === 0) {
    return { selisihAritmetika: false, expectedTotal: totalNominal };
  }
  const sum = items.reduce((acc, it) => acc + Math.trunc(it.subtotal), 0);
  const expectedTotal = sum + Math.trunc(pajak) + Math.trunc(biayaAdmin) - Math.trunc(diskon);
  const diff = Math.abs(expectedTotal - Math.trunc(totalNominal));
  return { selisihAritmetika: diff > ARITHMETIC_TOLERANCE_RUPIAH, expectedTotal };
}

/** Memastikan jumlah pecahan <= total asli + Rp100 dan minimal 2 pecahan (DR-FIN-05). */
export function validateSplitInvariant(originalTotal: number, splitTotals: number[]): boolean {
  if (splitTotals.length < 2) return false;
  let sum = 0;
  for (const v of splitTotals) {
    if (!Number.isFinite(v) || v <= 0) return false;
    sum += Math.trunc(v);
  }
  return sum <= Math.trunc(originalTotal) + ARITHMETIC_TOLERANCE_RUPIAH;
}

export function minCoreConfidence(c: ConfidencePerField): number {
  return Math.min(c.tanggal_transaksi, c.nama_merchant, c.total_nominal, c.daftar_item);
}

export function eligibleForBatchCleanApproval(tx: Transaksi): boolean {
  if (tx.status_gerbang_1 !== G1_MENUNGGU) return false;
  if (minCoreConfidence(tx.confidence) < CONFIDENCE_HIGH_THRESHOLD) return false;
  if (tx.selisih_aritmetika || tx.is_duplikat_hash) return false;
  if (tx.total_nominal <= 0) return false;
  if (!tx.tanggal_transaksi) return false;
  return true;
}

export function maxAllowedUnitPrice(rabHargaSatuan: number, toleransiPersen: number): number {
  return Math.round((rabHargaSatuan * (100 + toleransiPersen)) / 100);
}
