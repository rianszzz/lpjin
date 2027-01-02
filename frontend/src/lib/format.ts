export function formatRupiah(amount: number): string {
  const neg = amount < 0;
  const abs = Math.round(Math.abs(amount));
  const formatted = abs.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return neg ? `-Rp${formatted}` : `Rp${formatted}`;
}

export function formatTimeWIB(iso: string): string {
  try {
    return new Intl.DateTimeFormat('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Asia/Jakarta',
    }).format(new Date(iso)) + ' WIB';
  } catch {
    return iso;
  }
}

/**
 * SEC-13: Validasi nomor WA hanya digit 628... dan full encodeURIComponent.
 */
export function buildWhatsAppLink(kontakWA: string | null | undefined, pesan: string): string | null {
  if (!kontakWA) return null;
  const digits = kontakWA.replace(/\D/g, '');
  const normalized = digits.startsWith('08') ? `62${digits.slice(1)}` : digits;
  if (!/^628\d{7,12}$/.test(normalized)) return null;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(pesan)}`;
}

const EMAIL_RE = /^[^\s@,;<>()[\]\\]+@[^\s@,;<>()[\]\\]+\.[^\s@,;<>()[\]\\]{2,}$/;

/**
 * SEC-13: Full encodeURIComponent pada parameter subjek & isi email.
 */
export function buildMailtoLink(email: string | null | undefined, subjek: string, pesan: string): string | null {
  const trimmed = email?.trim();
  if (!trimmed || !EMAIL_RE.test(trimmed)) return null;
  return `mailto:${encodeURIComponent(trimmed)}?subject=${encodeURIComponent(subjek)}&body=${encodeURIComponent(pesan)}`;
}

export function statusKegiatanLabel(status: string): string {
  const map: Record<string, string> = {
    draft: 'Tahap 1: Persiapan & Bukti',
    extracting: 'Agen membaca bukti',
    gate_1_pending: 'Gerbang 1: Tinjau ekstraksi',
    analyzing: 'Mencocokkan RAB & aturan',
    gate_2_pending: 'Gerbang 2: Kepatuhan & klarifikasi',
    generating_docs: 'Menyusun buku kas & LPJ',
    gate_3_pending: 'Gerbang 3: Pratinjau dokumen',
    finalized: 'Final (Terkunci)',
  };
  return map[status] ?? status;
}
