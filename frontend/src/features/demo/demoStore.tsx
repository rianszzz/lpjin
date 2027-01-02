import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type {
  AgentTimelineItem,
  AturanBukti,
  Bukti,
  Dokumen,
  JejakAudit,
  Kegiatan,
  Klarifikasi,
  Organisasi,
  PosRAB,
  Temuan,
  Transaksi,
  UserSession,
} from '../../lib/types';
import { formatRupiah } from '../../lib/format';
import { getSupabaseClient, isSupabaseConfigured } from '../../lib/supabase';

const DEFAULT_KEG_ID = 'keg-workshop-2026';

const DEMO_ORG: Organisasi = {
  id: 'org-hmif-demo',
  nama: 'Himpunan Mahasiswa Informatika (HMIF)',
  singkatan: 'HMIF',
  institusi: 'Universitas Gunadarma',
  peran: 'bendahara',
};

const INITIAL_KEGIATAN: Kegiatan[] = [
  {
    id: DEFAULT_KEG_ID,
    organisasi_id: DEMO_ORG.id,
    nama: 'Workshop Web & AI 2026',
    deskripsi: 'Pelatihan pengembangan aplikasi web modern dan AI kolaboratif untuk mahasiswa informatika.',
    tanggal_mulai: '2026-12-15',
    tanggal_selesai: '2026-12-17',
    pagu_dana: 5000000,
    nama_ketua: 'Bagas Pratama',
    nama_bendahara: 'Rania Putri',
    nama_pembina: 'Dr. Hendra Wijaya',
    kuota_bukti: 50,
    status: 'gate_1_pending',
  },
];

const INITIAL_ATURAN: AturanBukti = {
  kegiatan_id: DEFAULT_KEG_ID,
  toleransi_hari_pra: 7,
  toleransi_hari_pasca: 3,
  ambang_wajib_stempel_ttd: 100000,
  ambang_wajib_rincian_qris: 50000,
  toleransi_selisih_harga_persen: 0,
  maks_biaya_admin: 10000,
  perlu_periksa_ulang: false,
};

const INITIAL_RAB: PosRAB[] = [
  { id: 'pos-01', kegiatan_id: DEFAULT_KEG_ID, kode_pos: 'POS-01', nama_pos: 'Konsumsi Snack Peserta', kategori: 'konsumsi', qty: 40, satuan: 'kotak', harga_satuan: 15000, total_anggaran: 600000, total_realisasi: 585000, sisa_pagu_pos: 15000 },
  { id: 'pos-02', kegiatan_id: DEFAULT_KEG_ID, kode_pos: 'POS-02', nama_pos: 'Konsumsi Makan Siang', kategori: 'konsumsi', qty: 40, satuan: 'kotak', harga_satuan: 25000, total_anggaran: 1000000, total_realisasi: 300000, sisa_pagu_pos: 700000 },
  { id: 'pos-03', kegiatan_id: DEFAULT_KEG_ID, kode_pos: 'POS-03', nama_pos: 'Spanduk & Poster Acara', kategori: 'publikasi', qty: 4, satuan: 'lembar', harga_satuan: 125000, total_anggaran: 500000, total_realisasi: 480000, sisa_pagu_pos: 20000 },
  { id: 'pos-04', kegiatan_id: DEFAULT_KEG_ID, kode_pos: 'POS-04', nama_pos: 'ATK & Seminar Kit', kategori: 'perlengkapan', qty: 40, satuan: 'paket', harga_satuan: 20000, total_anggaran: 800000, total_realisasi: 165000, sisa_pagu_pos: 635000 },
  { id: 'pos-05', kegiatan_id: DEFAULT_KEG_ID, kode_pos: 'POS-05', nama_pos: 'Honor Pembicara Tamu', kategori: 'operasional', qty: 2, satuan: 'sesi', harga_satuan: 500000, total_anggaran: 1000000, total_realisasi: 1000000, sisa_pagu_pos: 0 },
  { id: 'pos-06', kegiatan_id: DEFAULT_KEG_ID, kode_pos: 'POS-06', nama_pos: 'Sewa Proyektor & Sound', kategori: 'perlengkapan', qty: 2, satuan: 'hari', harga_satuan: 250000, total_anggaran: 500000, total_realisasi: 500000, sisa_pagu_pos: 0 },
  { id: 'pos-07', kegiatan_id: DEFAULT_KEG_ID, kode_pos: 'POS-07', nama_pos: 'Transportasi Panitia', kategori: 'transportasi', qty: 4, satuan: 'trip', harga_satuan: 75000, total_anggaran: 300000, total_realisasi: 180000, sisa_pagu_pos: 120000 },
  { id: 'pos-08', kegiatan_id: DEFAULT_KEG_ID, kode_pos: 'POS-08', nama_pos: 'Dokumentasi & Sertifikat', kategori: 'publikasi', qty: 2, satuan: 'paket', harga_satuan: 150000, total_anggaran: 300000, total_realisasi: 0, sisa_pagu_pos: 300000 },
];

const INITIAL_BUKTI: Bukti[] = [
  { id: 'bkt-001', kegiatan_id: DEFAULT_KEG_ID, kode_bukti: 'BKT-001', nama_file_asli: 'nota-snack-sari-roti.jpg', mime_type: 'image/jpeg', ukuran_byte: 412000, nama_panitia: 'Dina Kusuma', kontak_wa: '6281200000001', email_panitia: 'dina.demo@lpjin.local', status_ekstraksi: 'extracted', is_duplikat_hash: false },
  { id: 'bkt-002', kegiatan_id: DEFAULT_KEG_ID, kode_bukti: 'BKT-002', nama_file_asli: 'transfer-honor-pemateri.png', mime_type: 'image/png', ukuran_byte: 285000, nama_panitia: 'Bagas Pratama', kontak_wa: '6281200000002', email_panitia: 'bagas.demo@lpjin.local', status_ekstraksi: 'extracted', is_duplikat_hash: false },
  { id: 'bkt-003', kegiatan_id: DEFAULT_KEG_ID, kode_bukti: 'BKT-003', nama_file_asli: 'qris-dapur-rasa.jpg', mime_type: 'image/jpeg', ukuran_byte: 318000, nama_panitia: 'Nadia Safitri', kontak_wa: '6281200000003', email_panitia: 'nadia.demo@lpjin.local', status_ekstraksi: 'extracted', is_duplikat_hash: false },
  { id: 'bkt-004', kegiatan_id: DEFAULT_KEG_ID, kode_bukti: 'BKT-004', nama_file_asli: 'nota-toko-maju-atk.jpg', mime_type: 'image/jpeg', ukuran_byte: 510000, nama_panitia: 'Fajar Nugroho', kontak_wa: '6281200000004', email_panitia: 'fajar.demo@lpjin.local', status_ekstraksi: 'extracted', kualitas_peringatan: 'Foto berpotensi buram, periksa ulang angka setelah ekstraksi', is_duplikat_hash: false },
  { id: 'bkt-005', kegiatan_id: DEFAULT_KEG_ID, kode_bukti: 'BKT-005', nama_file_asli: 'nota-spanduk-cetak.jpg', mime_type: 'image/jpeg', ukuran_byte: 389000, nama_panitia: 'Salsa Maharani', kontak_wa: '6281200000005', email_panitia: 'salsa.demo@lpjin.local', status_ekstraksi: 'extracted', is_duplikat_hash: false },
  { id: 'bkt-006', kegiatan_id: DEFAULT_KEG_ID, kode_bukti: 'BKT-006', nama_file_asli: 'kwitansi-transport-buram.jpg', mime_type: 'image/jpeg', ukuran_byte: 192000, nama_panitia: 'Arif Hidayat', kontak_wa: '6281200000006', email_panitia: 'arif.demo@lpjin.local', status_ekstraksi: 'failed', kualitas_peringatan: 'Resolusi foto rendah (< 600px)', is_duplikat_hash: false },
];

const INITIAL_TRANSAKSI: Transaksi[] = [
  {
    id: 'tx-001', kegiatan_id: DEFAULT_KEG_ID, bukti_id: 'bkt-001', kode_bukti: 'BKT-001',
    pos_rab_id: 'pos-01', kode_pos: 'POS-01', tanggal_transaksi: '2026-12-15', nama_merchant: 'Toko Kue Melati',
    uraian: 'Snack pagi peserta (39 kotak)', kategori: 'konsumsi', metode_pembayaran: 'tunai',
    qty: 39, satuan: 'kotak', harga_satuan: 15000, pajak: 0, biaya_admin: 0, diskon: 0, total_nominal: 585000,
    line_items: [{ nama: 'Snack kotak pagi', qty: 39, satuan: 'kotak', harga_satuan: 15000, subtotal: 585000 }],
    ada_stempel_atau_ttd: 'ya', kelengkapan_rincian_item: 'lengkap',
    confidence: { tanggal_transaksi: 0.97, nama_merchant: 0.95, total_nominal: 0.98, daftar_item: 0.94 },
    selisih_aritmetika: false, status_gerbang_1: 'menunggu', status_cocok_rab: 'sesuai', selisih_harga_satuan: 0, skor_cocok_rab: 0.96,
    alasan_cocok_rab: 'Cocok dengan POS-01 Konsumsi Snack Peserta.',
  },
  {
    id: 'tx-002', kegiatan_id: DEFAULT_KEG_ID, bukti_id: 'bkt-002', kode_bukti: 'BKT-002',
    pos_rab_id: 'pos-05', kode_pos: 'POS-05', tanggal_transaksi: '2026-12-16', nama_merchant: 'Transfer BCA Pemateri',
    uraian: 'Honor pembicara 2 sesi', kategori: 'operasional', metode_pembayaran: 'transfer',
    qty: 2, satuan: 'sesi', harga_satuan: 500000, pajak: 0, biaya_admin: 2500, diskon: 0, total_nominal: 1002500,
    line_items: [{ nama: 'Honor pembicara', qty: 2, satuan: 'sesi', harga_satuan: 500000, subtotal: 1000000 }],
    ada_stempel_atau_ttd: 'ya', kelengkapan_rincian_item: 'lengkap',
    confidence: { tanggal_transaksi: 0.98, nama_merchant: 0.95, total_nominal: 0.99, daftar_item: 0.93 },
    selisih_aritmetika: false, status_gerbang_1: 'menunggu', status_cocok_rab: 'sesuai', selisih_harga_satuan: 0, skor_cocok_rab: 0.95,
    alasan_cocok_rab: 'Cocok dengan POS-05 Honor Pembicara Tamu.',
  },
  {
    id: 'tx-003', kegiatan_id: DEFAULT_KEG_ID, bukti_id: 'bkt-003', kode_bukti: 'BKT-003',
    pos_rab_id: 'pos-02', kode_pos: 'POS-02', tanggal_transaksi: '2026-12-16', nama_merchant: 'Dapur Rasa Catering',
    uraian: 'Makan siang panitia (10 kotak)', kategori: 'konsumsi', metode_pembayaran: 'qris',
    qty: 10, satuan: 'kotak', harga_satuan: 30000, pajak: 0, biaya_admin: 0, diskon: 0, total_nominal: 300000,
    line_items: [{ nama: 'Nasi kotak makan siang', qty: 10, satuan: 'kotak', harga_satuan: 30000, subtotal: 300000 }],
    ada_stempel_atau_ttd: 'tidak_terlihat', kelengkapan_rincian_item: 'ringkas',
    confidence: { tanggal_transaksi: 0.94, nama_merchant: 0.91, total_nominal: 0.95, daftar_item: 0.85 },
    selisih_aritmetika: false, status_gerbang_1: 'disetujui', status_cocok_rab: 'selisih', selisih_harga_satuan: 5000, skor_cocok_rab: 0.91,
    alasan_cocok_rab: 'Harga satuan Rp30.000 melebihi RAB POS-02 Rp25.000 (+Rp5.000).',
  },
  {
    id: 'tx-004', kegiatan_id: DEFAULT_KEG_ID, bukti_id: 'bkt-004', kode_bukti: 'BKT-004',
    pos_rab_id: 'pos-04', kode_pos: 'POS-04', tanggal_transaksi: '2026-12-16', nama_merchant: 'Toko Maju',
    uraian: 'Kertas HVS, map seminar & spidol', kategori: 'perlengkapan', metode_pembayaran: 'tunai',
    qty: 3, satuan: 'paket', harga_satuan: 55000, pajak: 0, biaya_admin: 0, diskon: 0, total_nominal: 175000,
    line_items: [
      { nama: 'Kertas HVS A4 80gr', qty: 2, satuan: 'rim', harga_satuan: 55000, subtotal: 110000 },
      { nama: 'Map & spidol papan tulis', qty: 1, satuan: 'paket', harga_satuan: 55000, subtotal: 55000 },
    ],
    ada_stempel_atau_ttd: 'ya', kelengkapan_rincian_item: 'lengkap',
    confidence: { tanggal_transaksi: 0.96, nama_merchant: 0.89, total_nominal: 0.62, daftar_item: 0.88 },
    selisih_aritmetika: true, status_gerbang_1: 'menunggu', status_cocok_rab: 'belum', selisih_harga_satuan: 0, skor_cocok_rab: null,
    alasan_cocok_rab: null,
  },
  {
    id: 'tx-005', kegiatan_id: DEFAULT_KEG_ID, bukti_id: 'bkt-005', kode_bukti: 'BKT-005',
    pos_rab_id: null, kode_pos: null, tanggal_transaksi: '2026-12-14', nama_merchant: 'Percetakan Bintang',
    uraian: 'Cetak spanduk & banner aula (4 lembar)', kategori: 'publikasi', metode_pembayaran: 'qris',
    qty: 4, satuan: 'lembar', harga_satuan: 120000, pajak: 0, biaya_admin: 0, diskon: 0, total_nominal: 480000,
    line_items: [{ nama: 'Spanduk flexy 3x1m', qty: 4, satuan: 'lembar', harga_satuan: 120000, subtotal: 480000 }],
    ada_stempel_atau_ttd: 'ya', kelengkapan_rincian_item: 'lengkap',
    confidence: { tanggal_transaksi: 0.95, nama_merchant: 0.94, total_nominal: 0.97, daftar_item: 0.92 },
    selisih_aritmetika: false, status_gerbang_1: 'disetujui', status_cocok_rab: 'ambigu', selisih_harga_satuan: 0, skor_cocok_rab: 0.72,
    alasan_cocok_rab: 'Kandidat dekat: POS-03 (Spanduk & Poster) atau POS-08 (Dokumentasi & Sertifikat).',
  },
];

const INITIAL_TEMUAN: Temuan[] = [
  {
    id: 'tem-001', kegiatan_id: DEFAULT_KEG_ID, transaksi_id: 'tx-003', kode_bukti: 'BKT-003',
    kode_aturan: 'R-02', keparahan: 'peringatan',
    penjelasan: 'Harga satuan Rp30.000 melebihi RAB Rp25.000 pada POS-02 Konsumsi Makan Siang (+Rp5.000 per kotak).',
    saran_tindak_lanjut: 'Bandingkan harga dengan nota asli, koreksi jika salah baca, atau minta klarifikasi panitia.',
    perlu_klarifikasi: true, status_gerbang_2: 'menunggu',
  },
  {
    id: 'tem-002', kegiatan_id: DEFAULT_KEG_ID, transaksi_id: 'tx-003', kode_bukti: 'BKT-003',
    kode_aturan: 'R-06', keparahan: 'peringatan',
    penjelasan: 'Bukti QRIS senilai Rp300.000 (di atas ambang Rp50.000) hanya memuat ringkasan transfer tanpa rincian belanja kasir.',
    saran_tindak_lanjut: 'Minta panitia melampirkan foto struk kasir atau nota rincian pembelian.',
    perlu_klarifikasi: true, status_gerbang_2: 'menunggu',
  },
];

const INITIAL_KLARIFIKASI: Klarifikasi[] = [
  {
    id: 'kl-001', kegiatan_id: DEFAULT_KEG_ID, temuan_id: 'tem-001',
    subjek_email: 'Klarifikasi Harga Satuan BKT-003 (Workshop Web & AI 2026)',
    draf_pesan: 'Halo Nadia, terkait LPJ Workshop Web & AI 2026 pada bukti BKT-003 (Dapur Rasa Catering, Rp300.000 untuk 10 kotak), harga satuan tercatat Rp30.000 sedangkan RAB mencantumkan Rp25.000 (+Rp5.000/kotak) dan struk QRIS belum disertai rincian barang. Mohon kirimkan foto nota rincian serta alasan selisih harga tersebut. Terima kasih.',
    bukti_tambahan_diminta: ['Foto nota rincian pembelian 10 kotak', 'Penjelasan selisih harga satuan Rp5.000/kotak'],
    status: 'draft_terkunci',
    kontak_wa: '6281200000003',
    email_panitia: 'nadia.demo@lpjin.local',
    nama_panitia: 'Nadia Safitri',
  },
];

const INITIAL_TIMELINE: AgentTimelineItem[] = [
  { id: 'tl-1', tool: 'baca_bukti', provider: 'pembaca-nota', status: 'done', summary: 'BKT-001 s.d. BKT-005 diekstrak; BKT-004 ditandai selisih hitung Rp10.000.', durasi_ms: 2410, timestamp: new Date(Date.now() - 360000).toISOString() },
  { id: 'tl-2', tool: 'baca_bukti', provider: 'pembaca-nota', status: 'failed', summary: 'BKT-006 gagal dibaca (resolusi terlalu rendah). Pengisian manual diaktifkan.', durasi_ms: 1920, timestamp: new Date(Date.now() - 300000).toISOString() },
  { id: 'tl-3', tool: 'gerbang_1', provider: 'aturan-lpjin', status: 'waiting_gate', summary: 'Proses berhenti di Gerbang 1 menunggu persetujuan bendahara.', timestamp: new Date(Date.now() - 240000).toISOString() },
];

const INITIAL_AUDITS: JejakAudit[] = [
  { id: 'aud-1', kegiatan_id: DEFAULT_KEG_ID, aktor_tipe: 'bendahara', aktor_label: 'Rania Putri', kategori: 'aturan', aksi: 'create_kegiatan', ringkasan: 'Membuat kegiatan Workshop Web & AI 2026 dengan pagu Rp5.000.000 dan 8 Pos RAB.', created_at: new Date(Date.now() - 900000).toISOString() },
  { id: 'aud-2', kegiatan_id: DEFAULT_KEG_ID, aktor_tipe: 'agen', aktor_label: 'Pembaca nota', kategori: 'tool_call', aksi: 'baca_bukti', ringkasan: 'Membaca BKT-004 (Toko Maju): terbaca Rp175.000, total rincian Rp165.000 (selisih Rp10.000, keyakinan 62%).', created_at: new Date(Date.now() - 350000).toISOString() },
  { id: 'aud-3', kegiatan_id: DEFAULT_KEG_ID, aktor_tipe: 'agen', aktor_label: 'Orkestrator LPJin', kategori: 'gerbang', aksi: 'gate_1_waiting', ringkasan: 'Ekstraksi selesai (5/6 berhasil, 1 perlu isi manual). Berhenti di Gerbang 1.', created_at: new Date(Date.now() - 240000).toISOString() },
];

export interface AuthResult {
  mode: 'live';
  needsEmailConfirmation?: boolean;
}

const PUBLIC_UNAUTH_PATHS = new Set(['/', '/skenario', '/simulasi-rab']);

const toUserSession = (sbSession: {
  access_token: string;
  user: { id: string; email?: string; user_metadata?: Record<string, unknown> };
}): UserSession => ({
  mode: 'live',
  userId: sbSession.user.id,
  email: sbSession.user.email || '',
  nama: (sbSession.user.user_metadata?.full_name as string) || sbSession.user.email || 'Pengguna',
  peran: 'bendahara',
  accessToken: sbSession.access_token,
});

interface AppStoreValue {
  session: UserSession | null;
  authReady: boolean;
  ensureAuthReady: () => void;
  drawerOpen: boolean;
  setDrawerOpen: (v: boolean) => void;
  sseFallbackPolling: boolean;
  organisasi: Organisasi[];
  activeOrg: Organisasi;
  kegiatanList: Kegiatan[];
  aturan: AturanBukti;
  posRAB: PosRAB[];
  buktiList: Bukti[];
  transaksiList: Transaksi[];
  temuanList: Temuan[];
  klarifikasiList: Klarifikasi[];
  dokumenList: Dokumen[];
  auditLogs: JejakAudit[];
  timeline: AgentTimelineItem[];
  loginLive: (email: string, password: string) => Promise<AuthResult>;
  registerLive: (email: string, password: string, nama: string) => Promise<AuthResult>;
  logout: () => void;
  createKegiatan: (k: Omit<Kegiatan, 'id' | 'organisasi_id' | 'status'>) => Kegiatan;
  addPosRAB: (p: Omit<PosRAB, 'id' | 'kegiatan_id' | 'total_anggaran' | 'total_realisasi' | 'sisa_pagu_pos'>, kegiatanId?: string) => void;
  addPosRABBatch: (items: Omit<PosRAB, 'id' | 'kegiatan_id' | 'total_anggaran' | 'total_realisasi' | 'sisa_pagu_pos'>[], kegiatanId?: string) => number;
  deletePosRAB: (id: string) => void;
  updateAturan: (a: AturanBukti, kegiatanId?: string) => void;
  addBukti: (b: Omit<Bukti, 'id' | 'kegiatan_id' | 'kode_bukti' | 'status_ekstraksi' | 'is_duplikat_hash'>, kegiatanId?: string) => void;
  deleteBukti: (id: string) => void;
  runAgentExtraction: (instruksi: string, kegiatanId?: string) => number;
  updateTransaksi: (id: string, patch: Partial<Transaksi>) => void;
  splitTransaksi: (id: string, parts: { uraian: string; total_nominal: number; kategori: Transaksi['kategori'] }[]) => { error: string | null; firstNewId?: string };
  createManualTransaksi: (buktiId: string, data: { tanggal_transaksi: string; nama_merchant: string; uraian: string; total_nominal: number; kategori: Transaksi['kategori'] }) => string | null;
  approveCleanBatchGate1: () => number;
  approveGate1AndAnalyze: (kegiatanId?: string) => string | null;
  overridePosRAB: (txId: string, posId: string | null) => void;
  decideTemuan: (temuanId: string, keputusan: 'diterima' | 'ditolak' | 'dikoreksi', alasan?: string) => string | null;
  approveGate2AndBuildDocs: (kegiatanId?: string) => string | null;
  updateKlarifikasiStatus: (id: string, status: Klarifikasi['status'], channel?: 'copy' | 'whatsapp' | 'email', catatan?: string, kegiatanId?: string) => string | null;
  decideGate3: (aksi: 'setuju' | 'revisi', catatan?: string, kegiatanId?: string) => string | null;
}

const AppStoreContext = createContext<AppStoreValue | null>(null);

export const AppStoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<UserSession | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(!isSupabaseConfigured);
  const [shouldHydrateAuth, setShouldHydrateAuth] = useState<boolean>(
    () =>
      isSupabaseConfigured &&
      typeof window !== 'undefined' &&
      !PUBLIC_UNAUTH_PATHS.has(window.location.pathname),
  );
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [sseFallbackPolling] = useState(false);
  const [organisasi] = useState<Organisasi[]>([DEMO_ORG]);
  const [kegiatanList, setKegiatanList] = useState<Kegiatan[]>(INITIAL_KEGIATAN);
  const [aturan, setAturan] = useState<AturanBukti>(INITIAL_ATURAN);
  const [posRAB, setPosRAB] = useState<PosRAB[]>(INITIAL_RAB);
  const [buktiList, setBuktiList] = useState<Bukti[]>(INITIAL_BUKTI);
  const [transaksiList, setTransaksiList] = useState<Transaksi[]>(INITIAL_TRANSAKSI);
  const [temuanList, setTemuanList] = useState<Temuan[]>(INITIAL_TEMUAN);
  const [klarifikasiList, setKlarifikasiList] = useState<Klarifikasi[]>(INITIAL_KLARIFIKASI);
  const [dokumenList, setDokumenList] = useState<Dokumen[]>([]);
  const [auditLogs, setAuditLogs] = useState<JejakAudit[]>(INITIAL_AUDITS);
  const [timeline, setTimeline] = useState<AgentTimelineItem[]>(INITIAL_TIMELINE);

  const resolveKegId = (kegiatanId?: string) => kegiatanId || DEFAULT_KEG_ID;

  const updateKegiatanStatus = (kegiatanId: string, status: Kegiatan['status']) => {
    setKegiatanList((prev) => prev.map((k) => (k.id === kegiatanId ? { ...k, status } : k)));
  };

  const appendAudit = (
    aktorTipe: JejakAudit['aktor_tipe'],
    aktorLabel: string,
    kategori: JejakAudit['kategori'],
    aksi: string,
    ringkasan: string,
    payloadDiff?: Record<string, unknown>,
    kegiatanId: string = DEFAULT_KEG_ID,
  ) => {
    setAuditLogs((prev) => [
      {
        id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        kegiatan_id: kegiatanId,
        aktor_tipe: aktorTipe,
        aktor_label: aktorLabel,
        kategori,
        aksi,
        ringkasan,
        payload_diff: payloadDiff || null,
        created_at: new Date().toISOString(),
      },
      ...prev,
    ]);
  };

  const pushTimeline = (item: Omit<AgentTimelineItem, 'id' | 'timestamp'>) => {
    setTimeline((prev) => [
      ...prev,
      { ...item, id: `tl-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`, timestamp: new Date().toISOString() },
    ]);
  };

  const ensureAuthReady = useCallback(() => {
    if (isSupabaseConfigured) {
      setShouldHydrateAuth(true);
    }
  }, []);

  useEffect(() => {
    if (!shouldHydrateAuth || !isSupabaseConfigured) return;

    let active = true;
    let unsubscribe: (() => void) | null = null;

    void (async () => {
      try {
        const supabase = await getSupabaseClient();
        if (!active || !supabase) return;

        const { data } = await supabase.auth.getSession();
        if (!active) return;
        setSession(data.session ? toUserSession(data.session) : null);

        const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
          if (!active) return;
          setSession(nextSession ? toUserSession(nextSession) : null);
        });
        unsubscribe = () => listener.subscription.unsubscribe();
      } finally {
        if (active) setAuthReady(true);
      }
    })();

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [shouldHydrateAuth]);

  const loginLive = async (email: string, password: string): Promise<AuthResult> => {
    const supabase = await getSupabaseClient();
    if (!supabase) {
      throw new Error('Layanan autentikasi belum dikonfigurasi. Hubungi administrator.');
    }
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error || !data.session) {
      if (error?.message?.toLowerCase().includes('email not confirmed')) {
        throw new Error('Email belum terverifikasi. Periksa kotak masuk Anda untuk tautan konfirmasi.');
      }
      throw new Error('Email atau kata sandi tidak valid. Periksa kembali kredensial Anda.');
    }
    setSession(toUserSession(data.session));
    setAuthReady(true);
    setShouldHydrateAuth(true);
    return { mode: 'live' };
  };

  const registerLive = async (email: string, password: string, nama: string): Promise<AuthResult> => {
    const supabase = await getSupabaseClient();
    if (!supabase) {
      throw new Error('Layanan autentikasi belum dikonfigurasi. Hubungi administrator.');
    }
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { full_name: nama } },
    });
    if (error) {
      throw new Error(error.message || 'Gagal membuat akun. Coba beberapa saat lagi.');
    }
    if (data.session && data.user) {
      setSession({
        mode: 'live',
        userId: data.user.id,
        email: data.user.email || email,
        nama,
        peran: 'bendahara',
        accessToken: data.session.access_token,
      });
      setAuthReady(true);
      setShouldHydrateAuth(true);
      return { mode: 'live', needsEmailConfirmation: false };
    }
    return { mode: 'live', needsEmailConfirmation: true };
  };

  const logout = () => {
    void getSupabaseClient().then((sb) => sb?.auth.signOut());
    setSession(null);
  };

  const createKegiatan: AppStoreValue['createKegiatan'] = (input) => {
    const created: Kegiatan = {
      ...input,
      id: `keg-${Date.now()}`,
      organisasi_id: DEMO_ORG.id,
      status: 'draft',
    };
    setKegiatanList((prev) => [created, ...prev]);
    appendAudit(
      'bendahara',
      session?.nama || 'Bendahara',
      'aturan',
      'create_kegiatan',
      `Membuat kegiatan '${created.nama}' dengan pagu ${formatRupiah(created.pagu_dana)}.`,
      undefined,
      created.id,
    );
    return created;
  };

  const addPosRAB: AppStoreValue['addPosRAB'] = (p, kegiatanId) => {
    const targetId = resolveKegId(kegiatanId);
    const total = Math.round(p.qty * p.harga_satuan);
    const nextIdx = posRAB.length + 1;
    const created: PosRAB = {
      ...p,
      id: `pos-${Date.now()}-${nextIdx}`,
      kegiatan_id: targetId,
      kode_pos: p.kode_pos || `POS-${String(nextIdx).padStart(2, '0')}`,
      total_anggaran: total,
      total_realisasi: 0,
      sisa_pagu_pos: total,
    };
    setPosRAB((prev) => [...prev, created]);
    appendAudit(
      'bendahara',
      session?.nama || 'Bendahara',
      'koreksi',
      'create_pos_rab',
      `Menambahkan pos RAB ${created.kode_pos} (${created.nama_pos}: ${formatRupiah(total)}).`,
      undefined,
      targetId,
    );
  };

  const addPosRABBatch: AppStoreValue['addPosRABBatch'] = (items, kegiatanId) => {
    if (items.length === 0) return 0;
    const targetId = resolveKegId(kegiatanId);
    const baseCount = posRAB.length;
    const created: PosRAB[] = items.map((p, idx) => {
      const total = Math.round(p.qty * p.harga_satuan);
      return {
        ...p,
        id: `pos-${Date.now()}-${idx}`,
        kegiatan_id: targetId,
        kode_pos: p.kode_pos || `POS-${String(baseCount + idx + 1).padStart(2, '0')}`,
        total_anggaran: total,
        total_realisasi: 0,
        sisa_pagu_pos: total,
      };
    });
    setPosRAB((prev) => [...prev, ...created]);
    appendAudit(
      'bendahara',
      session?.nama || 'Bendahara',
      'koreksi',
      'import_pos_rab',
      `Mengimpor ${created.length} pos RAB dari file CSV.`,
      undefined,
      targetId,
    );
    return created.length;
  };

  const deletePosRAB = (id: string) => {
    const target = posRAB.find((r) => r.id === id);
    setPosRAB((prev) => prev.filter((r) => r.id !== id));
    if (target) {
      appendAudit(
        'bendahara',
        session?.nama || 'Bendahara',
        'koreksi',
        'delete_pos_rab',
        `Menghapus pos RAB ${target.kode_pos} (${target.nama_pos}).`,
        undefined,
        target.kegiatan_id,
      );
    }
  };

  const updateAturan = (next: AturanBukti, kegiatanId?: string) => {
    const targetId = resolveKegId(kegiatanId);
    const keg = kegiatanList.find((k) => k.id === targetId);
    const needsRecheck = keg?.status === 'gate_2_pending' || keg?.status === 'gate_3_pending';
    setAturan({ ...next, kegiatan_id: targetId, perlu_periksa_ulang: needsRecheck });
    appendAudit('bendahara', session?.nama || 'Bendahara', 'aturan', 'update_aturan_bukti', 'Memperbarui aturan syarat bukti ormawa.', undefined, targetId);
  };

  const addBukti: AppStoreValue['addBukti'] = (b, kegiatanId) => {
    const targetId = resolveKegId(kegiatanId);
    const nextIdx = buktiList.length + 1;
    const kode = `BKT-${String(nextIdx).padStart(3, '0')}`;
    const isDup = buktiList.some((x) => x.nama_file_asli === b.nama_file_asli && x.ukuran_byte === b.ukuran_byte);
    setBuktiList((prev) => [
      ...prev,
      {
        ...b,
        id: `bkt-${Date.now()}-${nextIdx}`,
        kegiatan_id: targetId,
        kode_bukti: kode,
        status_ekstraksi: 'uploaded',
        is_duplikat_hash: isDup,
      },
    ]);
  };

  const deleteBukti = (id: string) => {
    const target = buktiList.find((b) => b.id === id);
    setBuktiList((prev) => prev.filter((b) => b.id !== id));
    setTransaksiList((prev) => prev.filter((t) => t.bukti_id !== id));
    if (target) {
      appendAudit(
        'bendahara',
        session?.nama || 'Bendahara',
        'koreksi',
        'delete_bukti',
        `Menghapus bukti belanja ${target.kode_bukti} (${target.nama_file_asli}).`,
        undefined,
        target.kegiatan_id,
      );
    }
  };

  const runAgentExtraction = (instruksi: string, kegiatanId?: string): number => {
    const targetId = resolveKegId(kegiatanId);
    const uploaded = buktiList.filter((b) => b.status_ekstraksi === 'uploaded');
    setDrawerOpen(true);

    if (uploaded.length === 0) {
      pushTimeline({
        tool: 'baca_bukti',
        provider: 'pembaca-nota',
        status: 'done',
        summary: `Instruksi "${instruksi}": seluruh bukti sudah terbaca sebelumnya. Membuka Gerbang 1.`,
        durasi_ms: 420,
      });
      return 0;
    }

    pushTimeline({
      tool: 'baca_bukti',
      provider: 'pembaca-nota',
      status: 'done',
      summary: `Instruksi "${instruksi}": membaca ${uploaded.length} bukti baru.`,
      durasi_ms: 1850,
    });
    setBuktiList((prev) => prev.map((b) => (b.status_ekstraksi === 'uploaded' ? { ...b, status_ekstraksi: 'extracted' } : b)));
    const newTx: Transaksi[] = uploaded.map((b) => ({
      id: `tx-${Date.now()}-${b.kode_bukti}`,
      kegiatan_id: b.kegiatan_id,
      bukti_id: b.id,
      kode_bukti: b.kode_bukti,
      tanggal_transaksi: '2026-12-16',
      nama_merchant: 'Toko (perlu diperiksa)',
      uraian: b.nama_file_asli.replace(/\.[^.]+$/, ''),
      kategori: 'perlengkapan',
      metode_pembayaran: 'qris',
      qty: 1,
      satuan: 'paket',
      harga_satuan: 75000,
      pajak: 0,
      biaya_admin: 0,
      diskon: 0,
      total_nominal: 75000,
      line_items: [{ nama: 'Rincian dari foto nota', qty: 1, satuan: 'paket', harga_satuan: 75000, subtotal: 75000 }],
      ada_stempel_atau_ttd: 'ya',
      kelengkapan_rincian_item: 'lengkap',
      confidence: { tanggal_transaksi: 0.92, nama_merchant: 0.78, total_nominal: 0.91, daftar_item: 0.88 },
      selisih_aritmetika: false,
      is_duplikat_hash: b.is_duplikat_hash,
      status_gerbang_1: 'menunggu',
      status_cocok_rab: 'belum',
      selisih_harga_satuan: 0,
    }));
    setTransaksiList((prev) => [...prev, ...newTx]);
    updateKegiatanStatus(targetId, 'gate_1_pending');
    pushTimeline({ tool: 'gerbang_1', provider: 'aturan-lpjin', status: 'waiting_gate', summary: 'Menunggu persetujuan bendahara di Gerbang 1.' });
    appendAudit('agen', 'Orkestrator LPJin', 'tool_call', 'baca_bukti', `Menjalankan ekstraksi ${uploaded.length} bukti baru atas instruksi "${instruksi}".`, undefined, targetId);
    return uploaded.length;
  };

  const updateTransaksi = (id: string, patch: Partial<Transaksi>) => {
    const before = transaksiList.find((t) => t.id === id);
    setTransaksiList((prev) =>
      prev.map((t) => {
        if (t.id !== id) return t;
        const merged = { ...t, ...patch };
        const sumItems = merged.line_items.reduce((acc, it) => acc + it.subtotal, 0);
        const expected = sumItems + merged.pajak + merged.biaya_admin - merged.diskon;
        merged.selisih_aritmetika = merged.line_items.length > 0 && Math.abs(expected - merged.total_nominal) > 100;
        return merged;
      }),
    );
    if (before) {
      appendAudit(
        'bendahara',
        session?.nama || 'Bendahara',
        'koreksi',
        'update_transaksi',
        `Memperbarui ${before.kode_bukti} (${before.nama_merchant || before.uraian}): ${formatRupiah(before.total_nominal)} menjadi ${formatRupiah(patch.total_nominal ?? before.total_nominal)}.`,
        { sebelum: { total_nominal: before.total_nominal, status: before.status_gerbang_1 }, sesudah: patch },
        before.kegiatan_id,
      );
    }
  };

  const splitTransaksi: AppStoreValue['splitTransaksi'] = (id, parts) => {
    const orig = transaksiList.find((t) => t.id === id);
    if (!orig) return { error: 'Transaksi tidak ditemukan.' };
    if (parts.some((pt) => !pt.uraian.trim() || pt.total_nominal <= 0)) {
      return { error: 'Setiap pecahan wajib memiliki uraian dan nominal lebih dari Rp0.' };
    }
    const sum = parts.reduce((acc, pt) => acc + pt.total_nominal, 0);
    if (parts.length < 2 || sum > orig.total_nominal + 100) {
      return {
        error: `Jumlah nominal pecahan (${formatRupiah(sum)}) tidak boleh melebihi total nota asli (${formatRupiah(orig.total_nominal)}).`,
      };
    }
    const created: Transaksi[] = parts.map((pt, idx) => ({
      ...orig,
      id: `${orig.id}-split-${Date.now()}-${idx + 1}`,
      uraian: pt.uraian.trim(),
      kategori: pt.kategori,
      harga_satuan: pt.total_nominal,
      qty: 1,
      total_nominal: pt.total_nominal,
      line_items: [{ nama: pt.uraian.trim(), qty: 1, satuan: 'paket', harga_satuan: pt.total_nominal, subtotal: pt.total_nominal }],
      selisih_aritmetika: false,
      status_gerbang_1: 'dikoreksi',
    }));
    setTransaksiList((prev) => [...prev.filter((t) => t.id !== id), ...created]);
    appendAudit('bendahara', session?.nama || 'Bendahara', 'koreksi', 'split_transaksi', `Memecah ${orig.kode_bukti} menjadi ${parts.length} transaksi.`, undefined, orig.kegiatan_id);
    return { error: null, firstNewId: created[0]?.id };
  };

  const createManualTransaksi: AppStoreValue['createManualTransaksi'] = (buktiId, data) => {
    const b = buktiList.find((x) => x.id === buktiId);
    if (!b) return null;
    const newId = `tx-manual-${Date.now()}`;
    setBuktiList((prev) => prev.map((x) => (x.id === buktiId ? { ...x, status_ekstraksi: 'extracted' } : x)));
    setTransaksiList((prev) => [
      ...prev,
      {
        id: newId,
        kegiatan_id: b.kegiatan_id,
        bukti_id: b.id,
        kode_bukti: b.kode_bukti,
        tanggal_transaksi: data.tanggal_transaksi,
        nama_merchant: data.nama_merchant.trim(),
        uraian: data.uraian.trim(),
        kategori: data.kategori,
        metode_pembayaran: 'tunai',
        qty: 1,
        satuan: 'trip',
        harga_satuan: data.total_nominal,
        pajak: 0,
        biaya_admin: 0,
        diskon: 0,
        total_nominal: data.total_nominal,
        line_items: [{ nama: data.uraian.trim(), qty: 1, satuan: 'trip', harga_satuan: data.total_nominal, subtotal: data.total_nominal }],
        ada_stempel_atau_ttd: 'ya',
        kelengkapan_rincian_item: 'lengkap',
        confidence: { tanggal_transaksi: 1, nama_merchant: 1, total_nominal: 1, daftar_item: 1 },
        selisih_aritmetika: false,
        status_gerbang_1: 'dikoreksi',
        status_cocok_rab: 'belum',
        selisih_harga_satuan: 0,
      },
    ]);
    appendAudit('bendahara', session?.nama || 'Bendahara', 'koreksi', 'manual_transaksi', `Mengisi data manual untuk ${b.kode_bukti} sebesar ${formatRupiah(data.total_nominal)}.`, undefined, b.kegiatan_id);
    return newId;
  };

  const approveCleanBatchGate1 = () => {
    let count = 0;
    setTransaksiList((prev) =>
      prev.map((t) => {
        const minC = Math.min(t.confidence.tanggal_transaksi, t.confidence.nama_merchant, t.confidence.total_nominal, t.confidence.daftar_item);
        if (t.status_gerbang_1 === 'menunggu' && minC >= 0.9 && !t.selisih_aritmetika && !t.is_duplikat_hash && t.total_nominal > 0 && t.tanggal_transaksi) {
          count++;
          return { ...t, status_gerbang_1: 'disetujui' };
        }
        return t;
      }),
    );
    if (count > 0) {
      appendAudit('bendahara', session?.nama || 'Bendahara', 'gerbang', 'gate_1_batch_clean', `Menyetujui massal ${count} transaksi bersih (keyakinan minimal 90%).`);
    }
    return count;
  };

  const approveGate1AndAnalyze = (kegiatanId?: string) => {
    const targetId = resolveKegId(kegiatanId);
    const failedUnfilled = buktiList.filter(
      (b) => (b.status_ekstraksi === 'failed' || b.status_ekstraksi === 'uploaded') && !transaksiList.some((t) => t.bukti_id === b.id),
    );
    const pendingTx = transaksiList.filter((t) => t.status_gerbang_1 === 'menunggu');
    if (failedUnfilled.length > 0 || pendingTx.length > 0) {
      return `Gerbang 1 belum dapat ditutup: masih ada ${failedUnfilled.length} bukti perlu isi manual dan ${pendingTx.length} transaksi menunggu persetujuan.`;
    }
    updateKegiatanStatus(targetId, 'gate_2_pending');
    pushTimeline({ tool: 'cocokkan_rab', provider: 'pembaca-nota', status: 'done', summary: `Mencocokkan ${transaksiList.length} transaksi dengan ${posRAB.length} pos RAB.`, durasi_ms: 1420 });
    pushTimeline({ tool: 'periksa_bukti', provider: 'aturan-lpjin', status: 'done', summary: `Evaluasi R-01 s.d. R-08 selesai: ${temuanList.length} temuan aktif.`, durasi_ms: 18 });
    pushTimeline({ tool: 'minta_klarifikasi', provider: 'pembaca-nota', status: 'waiting_gate', summary: 'Draf klarifikasi disusun dan dikunci hingga Gerbang 2 disetujui.' });
    appendAudit('bendahara', session?.nama || 'Bendahara', 'gerbang', 'gate_1_approved', 'Menyetujui Gerbang 1 dan melanjutkan ke pencocokan RAB serta pemeriksaan kepatuhan.', undefined, targetId);
    return null;
  };

  const overridePosRAB = (txId: string, posId: string | null) => {
    const pos = posRAB.find((p) => p.id === posId) || null;
    const target = transaksiList.find((t) => t.id === txId);
    setTransaksiList((prev) =>
      prev.map((t) =>
        t.id === txId
          ? {
              ...t,
              pos_rab_id: pos ? pos.id : null,
              kode_pos: pos ? pos.kode_pos : null,
              status_cocok_rab: pos ? (t.harga_satuan > pos.harga_satuan ? 'selisih' : 'sesuai') : 'di_luar_pos',
              skor_cocok_rab: 1,
              alasan_cocok_rab: pos ? 'Dipetakan manual oleh bendahara' : 'Ditandai di luar pos oleh bendahara',
            }
          : t,
      ),
    );
    appendAudit(
      'bendahara',
      session?.nama || 'Bendahara',
      'koreksi',
      'override_pos_rab',
      `Memetakan transaksi ${target?.kode_bukti || ''} ke ${pos ? `${pos.kode_pos} (${pos.nama_pos})` : 'Di Luar Pos'}.`,
      undefined,
      target?.kegiatan_id,
    );
  };

  const decideTemuan: AppStoreValue['decideTemuan'] = (temuanId, keputusan, alasan) => {
    if (keputusan === 'ditolak' && (!alasan || alasan.trim().length < 10)) {
      return 'Menolak temuan wajib menyertakan alasan minimal 10 karakter.';
    }
    const target = temuanList.find((tm) => tm.id === temuanId);
    setTemuanList((prev) =>
      prev.map((tm) => (tm.id === temuanId ? { ...tm, status_gerbang_2: keputusan, alasan_keputusan: alasan || null } : tm)),
    );
    appendAudit(
      'bendahara',
      session?.nama || 'Bendahara',
      'gerbang',
      `decide_temuan_${keputusan}`,
      `Memutuskan temuan ${target?.kode_aturan || temuanId}: ${keputusan}.${alasan ? ` Alasan: ${alasan}` : ''}`,
      undefined,
      target?.kegiatan_id,
    );
    return null;
  };

  const approveGate2AndBuildDocs = (kegiatanId?: string) => {
    const targetId = resolveKegId(kegiatanId);
    const kritisMenunggu = temuanList.filter((t) => t.keparahan === 'kritis' && t.status_gerbang_2 === 'menunggu').length;
    const rabAmbigu = transaksiList.filter((t) => (t.status_gerbang_1 === 'disetujui' || t.status_gerbang_1 === 'dikoreksi') && t.status_cocok_rab === 'ambigu').length;
    if (kritisMenunggu > 0) {
      return `Masih ada ${kritisMenunggu} temuan kritis yang menunggu keputusan bendahara di Gerbang 2.`;
    }
    if (rabAmbigu > 0) {
      return `Masih ada ${rabAmbigu} transaksi berstatus Pos Ambigu. Tentukan Pos RAB terlebih dahulu.`;
    }
    setKlarifikasiList((prev) =>
      prev.map((kl) => {
        const tm = temuanList.find((x) => x.id === kl.temuan_id);
        if (kl.status === 'draft_terkunci' && (!tm || tm.status_gerbang_2 !== 'ditolak')) {
          return { ...kl, status: 'siap_kirim' };
        }
        return kl;
      }),
    );
    const nextV = Math.max(0, ...dokumenList.map((d) => d.versi)) + 1;
    const now = new Date().toISOString();
    setDokumenList((prev) => [
      ...prev.map((d) => (d.status === 'draft' ? { ...d, status: 'superseded' as const } : d)),
      { id: `doc-xlsx-v${nextV}`, kegiatan_id: targetId, jenis: 'xlsx', versi: nextV, status: 'draft', ukuran_byte: 48210, created_at: now },
      { id: `doc-docx-v${nextV}`, kegiatan_id: targetId, jenis: 'docx', versi: nextV, status: 'draft', ukuran_byte: 284500, created_at: now },
    ]);
    updateKegiatanStatus(targetId, 'gate_3_pending');
    pushTimeline({ tool: 'buat_xlsx', provider: 'aturan-lpjin', status: 'done', summary: `Buku Kas Umum 4 lembar v${nextV} selesai disusun (saldo seimbang).`, durasi_ms: 42 });
    pushTimeline({ tool: 'buat_docx', provider: 'aturan-lpjin', status: 'waiting_gate', summary: `Draf LPJ v${nextV} siap ditinjau di Gerbang 3.`, durasi_ms: 195 });
    appendAudit('bendahara', session?.nama || 'Bendahara', 'gerbang', 'gate_2_approved', `Menyetujui Gerbang 2, membuka draf klarifikasi, dan menyusun draf dokumen v${nextV}.`, undefined, targetId);
    return null;
  };

  const updateKlarifikasiStatus: AppStoreValue['updateKlarifikasiStatus'] = (id, status, channel, catatan, kegiatanId) => {
    const targetId = resolveKegId(kegiatanId);
    const keg = kegiatanList.find((k) => k.id === targetId);
    if (keg && ['draft', 'extracting', 'gate_1_pending', 'analyzing', 'gate_2_pending'].includes(keg.status)) {
      return 'Draf klarifikasi masih terkunci hingga Gerbang 2 disetujui.';
    }
    setKlarifikasiList((prev) =>
      prev.map((kl) => (kl.id === id ? { ...kl, status, sent_channel: channel ?? kl.sent_channel, catatan_balasan: catatan ?? kl.catatan_balasan } : kl)),
    );
    appendAudit('bendahara', session?.nama || 'Bendahara', 'klarifikasi', `klarifikasi_${status}`, `Klarifikasi ${id} diperbarui menjadi '${status}'${channel ? ` via ${channel}` : ''}.`, undefined, targetId);
    return null;
  };

  const decideGate3: AppStoreValue['decideGate3'] = (aksi, catatan, kegiatanId) => {
    const targetId = resolveKegId(kegiatanId);
    if (aksi === 'revisi') {
      if (!catatan || catatan.trim().length < 10) {
        return 'Catatan revisi minimal 10 karakter.';
      }
      const nextV = Math.max(0, ...dokumenList.map((d) => d.versi)) + 1;
      const now = new Date().toISOString();
      setDokumenList((prev) => [
        ...prev.map((d) => (d.status === 'draft' ? { ...d, status: 'superseded' as const } : d)),
        { id: `doc-xlsx-v${nextV}`, kegiatan_id: targetId, jenis: 'xlsx', versi: nextV, status: 'draft', ukuran_byte: 48620, catatan_revisi: catatan, created_at: now },
        { id: `doc-docx-v${nextV}`, kegiatan_id: targetId, jenis: 'docx', versi: nextV, status: 'draft', ukuran_byte: 289400, catatan_revisi: catatan, created_at: now },
      ]);
      appendAudit('bendahara', session?.nama || 'Bendahara', 'dokumen', 'gate_3_revision', `Meminta revisi dokumen menjadi v${nextV}: ${catatan}`, undefined, targetId);
      return null;
    }
    setDokumenList((prev) => prev.map((d) => (d.status === 'draft' ? { ...d, status: 'final' } : d)));
    updateKegiatanStatus(targetId, 'finalized');
    appendAudit('bendahara', session?.nama || 'Bendahara', 'gerbang', 'gate_3_finalized', 'Menyetujui Gerbang 3 dan mengunci dokumen LPJ sebagai final.', undefined, targetId);
    return null;
  };

  return (
    <AppStoreContext.Provider
      value={{
        session,
        authReady,
        ensureAuthReady,
        drawerOpen,
        setDrawerOpen,
        sseFallbackPolling,
        organisasi,
        activeOrg: DEMO_ORG,
        kegiatanList,
        aturan,
        posRAB,
        buktiList,
        transaksiList,
        temuanList,
        klarifikasiList,
        dokumenList,
        auditLogs,
        timeline,
        loginLive,
        registerLive,
        logout,
        createKegiatan,
        addPosRAB,
        addPosRABBatch,
        deletePosRAB,
        updateAturan,
        addBukti,
        deleteBukti,
        runAgentExtraction,
        updateTransaksi,
        splitTransaksi,
        createManualTransaksi,
        approveCleanBatchGate1,
        approveGate1AndAnalyze,
        overridePosRAB,
        decideTemuan,
        approveGate2AndBuildDocs,
        updateKlarifikasiStatus,
        decideGate3,
      }}
    >
      {children}
    </AppStoreContext.Provider>
  );
};

export function useAppStore(): AppStoreValue {
  const ctx = useContext(AppStoreContext);
  if (!ctx) throw new Error('useAppStore harus dipakai di dalam AppStoreProvider');
  return ctx;
}
