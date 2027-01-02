export const PERAN_BENDAHARA = "bendahara" as const;
export const PERAN_PENINJAU = "peninjau" as const;

export const STATUS_DRAFT = "draft";
export const STATUS_EXTRACTING = "extracting";
export const STATUS_GATE1_PENDING = "gate_1_pending";
export const STATUS_ANALYZING = "analyzing";
export const STATUS_GATE2_PENDING = "gate_2_pending";
export const STATUS_GENERATING_DOCS = "generating_docs";
export const STATUS_GATE3_PENDING = "gate_3_pending";
export const STATUS_FINALIZED = "finalized";

export const VALID_KATEGORI = new Set([
  "konsumsi",
  "perlengkapan",
  "transportasi",
  "publikasi",
  "operasional",
  "lainnya",
]);

export const VALID_METODE_PEMBAYARAN = new Set(["transfer", "qris", "tunai", "lainnya"]);

export const EKSTRAKSI_UPLOADED = "uploaded";
export const EKSTRAKSI_PROCESSING = "processing";
export const EKSTRAKSI_EXTRACTED = "extracted";
export const EKSTRAKSI_FAILED = "failed";
export const EKSTRAKSI_REJECTED = "rejected";

export const G1_MENUNGGU = "menunggu";
export const G1_DISETUJUI = "disetujui";
export const G1_DIKOREKSI = "dikoreksi";
export const G1_DITOLAK = "ditolak";

export const COCOK_BELUM = "belum";
export const COCOK_SESUAI = "sesuai";
export const COCOK_SELISIH = "selisih";
export const COCOK_DI_LUAR_POS = "di_luar_pos";
export const COCOK_AMBIGU = "ambigu";

export const KEPARAHAN_KRITIS = "kritis";
export const KEPARAHAN_PERINGATAN = "peringatan";
export const KEPARAHAN_INFO = "info";

export const G2_MENUNGGU = "menunggu";
export const G2_DITERIMA = "diterima";
export const G2_DITOLAK = "ditolak";
export const G2_DIKOREKSI = "dikoreksi";

export const KLARIFIKASI_TERKUNCI = "draft_terkunci";
export const KLARIFIKASI_SIAP_KIRIM = "siap_kirim";
export const KLARIFIKASI_TERKIRIM = "terkirim";
export const KLARIFIKASI_SELESAI = "selesai_terklarifikasi";
export const KLARIFIKASI_DILEWATI = "dilewati";

export const DOK_DRAFT = "draft";
export const DOK_FINAL = "final";
export const DOK_SUPERSEDED = "superseded";

export const SESI_QUEUED = "queued";
export const SESI_RUNNING = "running";
export const SESI_WAITING_GATE = "waiting_gate";
export const SESI_COMPLETED = "completed";
export const SESI_FAILED = "failed";

export interface UserContext {
  userId: string;
  email: string;
  nama: string;
}

export interface Organisasi {
  id: string;
  nama: string;
  singkatan?: string | null;
  institusi: string;
  peran?: string;
  created_at: string;
}

export interface Kegiatan {
  id: string;
  organisasi_id: string;
  nama: string;
  deskripsi?: string | null;
  tanggal_mulai: string;
  tanggal_selesai: string;
  pagu_dana: number;
  nama_ketua?: string | null;
  nama_bendahara?: string | null;
  nama_pembina?: string | null;
  kuota_bukti: number;
  status: string;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface AturanBukti {
  kegiatan_id: string;
  toleransi_hari_pra: number;
  toleransi_hari_pasca: number;
  ambang_wajib_stempel_ttd: number;
  ambang_wajib_rincian_qris: number;
  toleransi_selisih_harga_persen: number;
  maks_biaya_admin: number;
  perlu_periksa_ulang: boolean;
  updated_at: string;
}

export interface PosRAB {
  id: string;
  kegiatan_id: string;
  kode_pos: string;
  nama_pos: string;
  kategori: string;
  qty: number;
  satuan: string;
  harga_satuan: number;
  total_anggaran: number;
  total_realisasi?: number;
  sisa_pagu_pos?: number;
  catatan?: string | null;
  created_at: string;
}

export interface Bukti {
  id: string;
  kegiatan_id: string;
  kode_bukti: string;
  storage_path: string;
  nama_file_asli: string;
  mime_type: string;
  ukuran_byte: number;
  file_sha256: string;
  nama_panitia?: string | null;
  kontak_wa?: string | null;
  email_panitia?: string | null;
  catatan_pengunggah?: string | null;
  status_ekstraksi: string;
  raw_ocr_json?: unknown;
  kualitas_peringatan?: string | null;
  is_duplikat_hash: boolean;
  uploaded_by: string;
  created_at: string;
}

export interface LineItem {
  nama: string;
  qty: number;
  satuan: string;
  harga_satuan: number;
  subtotal: number;
}

export interface ConfidencePerField {
  tanggal_transaksi: number;
  nama_merchant: number;
  total_nominal: number;
  daftar_item: number;
}

export interface Transaksi {
  id: string;
  kegiatan_id: string;
  bukti_id: string;
  kode_bukti?: string;
  pos_rab_id?: string | null;
  kode_pos?: string | null;
  tanggal_transaksi?: string | null;
  nama_merchant?: string | null;
  uraian: string;
  kategori: string;
  metode_pembayaran: string;
  qty: number;
  satuan: string;
  harga_satuan: number;
  pajak: number;
  biaya_admin: number;
  diskon: number;
  total_nominal: number;
  line_items: LineItem[];
  ada_stempel_atau_ttd: string;
  kelengkapan_rincian_item: string;
  confidence: ConfidencePerField;
  selisih_aritmetika: boolean;
  is_duplikat_hash?: boolean;
  status_gerbang_1: string;
  status_cocok_rab: string;
  selisih_harga_satuan: number;
  skor_cocok_rab?: number | null;
  alasan_cocok_rab?: string | null;
  catatan_bendahara?: string | null;
  created_at: string;
  updated_at: string;
}

export interface Temuan {
  id: string;
  kegiatan_id: string;
  transaksi_id: string;
  kode_bukti?: string;
  kode_aturan: string;
  keparahan: string;
  penjelasan: string;
  saran_tindak_lanjut: string;
  perlu_klarifikasi: boolean;
  status_gerbang_2: string;
  alasan_keputusan?: string | null;
  decided_by?: string | null;
  decided_at?: string | null;
  created_at: string;
}

export interface Klarifikasi {
  id: string;
  kegiatan_id: string;
  temuan_id: string;
  subjek_email: string;
  draf_pesan: string;
  bukti_tambahan_diminta: string[];
  status: string;
  sent_channel?: string | null;
  sent_at?: string | null;
  catatan_balasan?: string | null;
  kontak_wa?: string | null;
  email_panitia?: string | null;
  nama_panitia?: string | null;
  created_at: string;
  updated_at: string;
}

export interface SesiAgen {
  id: string;
  kegiatan_id: string;
  instruksi_pengguna: string;
  idempotency_key?: string | null;
  status: string;
  tahap_aktif?: string | null;
  progres_selesai: number;
  progres_total: number;
  error_message?: string | null;
  started_by: string;
  created_at: string;
  updated_at: string;
}

export interface EksekusiTool {
  id: string;
  sesi_agen_id: string;
  kegiatan_id: string;
  nama_tool: string;
  provider_model?: string | null;
  status: string;
  durasi_ms?: number | null;
  input_ringkas?: unknown;
  output_ringkas?: unknown;
  error_detail?: string | null;
  created_at: string;
}

export interface Dokumen {
  id: string;
  kegiatan_id: string;
  jenis: string;
  versi: number;
  status: string;
  storage_path: string;
  ukuran_byte: number;
  catatan_revisi?: string | null;
  checksum_sha256: string;
  approved_by?: string | null;
  approved_at?: string | null;
  created_at: string;
}

export interface JejakAudit {
  id?: string;
  kegiatan_id: string;
  aktor_tipe: string;
  aktor_id?: string | null;
  aktor_label: string;
  kategori: string;
  aksi: string;
  ringkasan: string;
  payload_diff?: unknown;
  created_at?: string;
}
