export type Peran = 'bendahara' | 'peninjau';

export type KegiatanStatus =
  | 'draft'
  | 'extracting'
  | 'gate_1_pending'
  | 'analyzing'
  | 'gate_2_pending'
  | 'generating_docs'
  | 'gate_3_pending'
  | 'finalized';

export type KategoriBelanja =
  | 'konsumsi'
  | 'perlengkapan'
  | 'transportasi'
  | 'publikasi'
  | 'operasional'
  | 'lainnya';

export type MetodePembayaran = 'transfer' | 'qris' | 'tunai' | 'lainnya';

export interface Organisasi {
  id: string;
  nama: string;
  singkatan?: string;
  institusi: string;
  peran: Peran;
}

export interface Kegiatan {
  id: string;
  organisasi_id: string;
  nama: string;
  deskripsi?: string;
  tanggal_mulai: string;
  tanggal_selesai: string;
  pagu_dana: number;
  nama_ketua?: string;
  nama_bendahara?: string;
  nama_pembina?: string;
  kuota_bukti: number;
  status: KegiatanStatus;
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
}

export interface PosRAB {
  id: string;
  kegiatan_id: string;
  kode_pos: string;
  nama_pos: string;
  kategori: KategoriBelanja;
  qty: number;
  satuan: string;
  harga_satuan: number;
  total_anggaran: number;
  total_realisasi: number;
  sisa_pagu_pos: number;
  catatan?: string;
}

export interface Bukti {
  id: string;
  kegiatan_id: string;
  kode_bukti: string;
  nama_file_asli: string;
  mime_type: string;
  ukuran_byte: number;
  nama_panitia?: string;
  kontak_wa?: string;
  email_panitia?: string;
  status_ekstraksi: 'uploaded' | 'processing' | 'extracted' | 'failed' | 'rejected';
  kualitas_peringatan?: string;
  is_duplikat_hash: boolean;
  preview_url?: string;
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
  kode_bukti: string;
  pos_rab_id?: string | null;
  kode_pos?: string | null;
  tanggal_transaksi?: string | null;
  nama_merchant?: string | null;
  uraian: string;
  kategori: KategoriBelanja;
  metode_pembayaran: MetodePembayaran;
  qty: number;
  satuan: string;
  harga_satuan: number;
  pajak: number;
  biaya_admin: number;
  diskon: number;
  total_nominal: number;
  line_items: LineItem[];
  ada_stempel_atau_ttd: 'ya' | 'tidak' | 'tidak_terlihat';
  kelengkapan_rincian_item: 'lengkap' | 'ringkas' | 'tidak_ada';
  confidence: ConfidencePerField;
  selisih_aritmetika: boolean;
  is_duplikat_hash?: boolean;
  status_gerbang_1: 'menunggu' | 'disetujui' | 'dikoreksi' | 'ditolak';
  status_cocok_rab: 'belum' | 'sesuai' | 'selisih' | 'di_luar_pos' | 'ambigu';
  selisih_harga_satuan: number;
  skor_cocok_rab?: number | null;
  alasan_cocok_rab?: string | null;
  catatan_bendahara?: string | null;
}

export interface Temuan {
  id: string;
  kegiatan_id: string;
  transaksi_id: string;
  kode_bukti: string;
  kode_aturan: 'R-01' | 'R-02' | 'R-03' | 'R-04' | 'R-05' | 'R-06' | 'R-07' | 'R-08' | 'R-09';
  keparahan: 'kritis' | 'peringatan' | 'info';
  penjelasan: string;
  saran_tindak_lanjut: string;
  perlu_klarifikasi: boolean;
  status_gerbang_2: 'menunggu' | 'diterima' | 'ditolak' | 'dikoreksi';
  alasan_keputusan?: string | null;
}

export interface Klarifikasi {
  id: string;
  kegiatan_id: string;
  temuan_id: string;
  subjek_email: string;
  draf_pesan: string;
  bukti_tambahan_diminta: string[];
  status: 'draft_terkunci' | 'siap_kirim' | 'terkirim' | 'selesai_terklarifikasi' | 'dilewati';
  sent_channel?: 'copy' | 'whatsapp' | 'email' | null;
  catatan_balasan?: string | null;
  kontak_wa?: string | null;
  email_panitia?: string | null;
  nama_panitia?: string | null;
}

export interface Dokumen {
  id: string;
  kegiatan_id: string;
  jenis: 'xlsx' | 'docx';
  versi: number;
  status: 'draft' | 'final' | 'superseded';
  ukuran_byte: number;
  catatan_revisi?: string | null;
  created_at: string;
}

export interface JejakAudit {
  id: string;
  kegiatan_id: string;
  aktor_tipe: 'agen' | 'bendahara' | 'peninjau' | 'sistem';
  aktor_label: string;
  kategori: 'tool_call' | 'gerbang' | 'koreksi' | 'klarifikasi' | 'dokumen' | 'aturan';
  aksi: string;
  ringkasan: string;
  payload_diff?: Record<string, unknown> | null;
  created_at: string;
}

export interface AgentTimelineItem {
  id: string;
  tool: string;
  provider: string;
  status: 'running' | 'waiting_gate' | 'done' | 'failed';
  summary: string;
  durasi_ms?: number;
  timestamp: string;
}

export interface UserSession {
  mode: 'demo' | 'live';
  userId: string;
  email: string;
  nama: string;
  peran: Peran;
  accessToken?: string;
}
