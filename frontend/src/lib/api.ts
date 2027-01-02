import { getSupabaseClient } from './supabase';
import type {
  AturanBukti,
  Bukti,
  Dokumen,
  JejakAudit,
  Kegiatan,
  Klarifikasi,
  Organisasi,
  Peran,
  PosRAB,
  Temuan,
  Transaksi,
} from './types';

export const API_ORIGIN = (
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim() ||
  'https://lpjin-api.vercel.app'
)
  .replace(/\/+$/, '')
  .replace(/\/api(?:\/(?:v1|auth))?$/i, '');

const API_BASE = `${API_ORIGIN}/api/v1`;

export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

function defaultStatusMessage(status: number): string {
  if (status === 401) return 'Sesi masuk Anda telah berakhir. Silakan masuk kembali.';
  if (status === 403) return 'Anda tidak memiliki izin untuk melakukan tindakan ini.';
  if (status === 404) return 'Data yang diminta tidak ditemukan.';
  if (status === 413) return 'Ukuran berkas melebihi batas yang diizinkan (maks. 5 MB).';
  if (status === 429) return 'Terlalu banyak permintaan. Tunggu sebentar lalu coba lagi.';
  if (status >= 500) return 'Layanan sedang mengalami kendala. Silakan coba beberapa saat lagi.';
  return 'Permintaan tidak dapat diproses. Periksa kembali data yang Anda masukkan.';
}

function safeServerMessage(raw: unknown, status: number): string {
  if (typeof raw !== 'string') return defaultStatusMessage(status);
  const msg = raw.trim();
  if (!msg || msg.length > 300 || /stack|trace|select\s+|insert\s+|postgres|bearer\s+/i.test(msg)) {
    return defaultStatusMessage(status);
  }
  return msg;
}

async function getAccessToken(): Promise<string> {
  const supabase = await getSupabaseClient();
  if (!supabase) {
    throw new ApiError(503, 'Layanan autentikasi belum dikonfigurasi.');
  }
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) {
    throw new ApiError(401, 'Sesi masuk tidak ditemukan. Silakan masuk kembali.');
  }
  return token;
}

async function apiRequest<T>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    idempotencyKey?: string;
  } = {},
): Promise<T> {
  const token = await getAccessToken();
  const headers = new Headers({ Authorization: `Bearer ${token}` });
  let fetchBody: BodyInit | undefined;

  if (options.idempotencyKey) {
    headers.set('Idempotency-Key', options.idempotencyKey);
  }
  if (options.body instanceof FormData) {
    fetchBody = options.body;
  } else if (options.body !== undefined) {
    headers.set('Content-Type', 'application/json');
    fetchBody = JSON.stringify(options.body);
  }

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method: options.method || 'GET',
      credentials: 'include',
      headers,
      body: fetchBody,
    });
  } catch {
    throw new ApiError(0, 'Gagal terhubung ke server LPJin. Periksa koneksi internet Anda.');
  }

  const json = (await res.json().catch(() => null)) as
    | { data?: T; error?: { code?: string; message?: string } }
    | null;

  if (!res.ok) {
    const code = typeof json?.error?.code === 'string' ? json.error.code : undefined;
    const message = safeServerMessage(json?.error?.message, res.status);
    throw new ApiError(res.status, message, code);
  }

  return (json && 'data' in json ? json.data : undefined) as T;
}

export function newIdempotencyKey(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}-${rand}`;
}

export interface MeResponse {
  user: { UserID: string; Email: string; Nama: string };
  organisasi: Organisasi[];
}

export interface KegiatanDetailResponse {
  kegiatan: Kegiatan;
  peran: Peran;
  aturan_bukti: AturanBukti | null;
}

export interface AgentRunStartResponse {
  run_id: string;
  status: string;
  events_url: string;
}

export interface AgentRunDetailResponse {
  sesi: {
    id: string;
    kegiatan_id: string;
    instruksi_pengguna: string;
    status: string;
    tahap_aktif?: string | null;
    progres_selesai: number;
    progres_total: number;
    error_message?: string | null;
    created_at: string;
    updated_at: string;
  };
  eksekusi_tool: Array<{
    id: string;
    nama_tool: string;
    provider_model?: string | null;
    status: string;
    durasi_ms?: number | null;
    error_detail?: string | null;
    created_at: string;
  }>;
}

export const api = {
  getMe: () => apiRequest<MeResponse>('/me'),

  createOrganisasi: (body: { nama: string; singkatan?: string | null; institusi: string }) =>
    apiRequest<Organisasi>('/organisasi', { method: 'POST', body }),

  listKegiatan: (organisasiId?: string) => {
    const q = organisasiId ? `?organisasi_id=${encodeURIComponent(organisasiId)}` : '';
    return apiRequest<Kegiatan[]>(`/kegiatan${q}`);
  },

  createKegiatan: (body: Omit<Kegiatan, 'id' | 'status'>) =>
    apiRequest<Kegiatan>('/kegiatan', { method: 'POST', body }),

  getKegiatan: (kegiatanId: string) =>
    apiRequest<KegiatanDetailResponse>(`/kegiatan/${encodeURIComponent(kegiatanId)}`),

  updateAturanBukti: (kegiatanId: string, body: Partial<AturanBukti>) =>
    apiRequest<AturanBukti>(`/kegiatan/${encodeURIComponent(kegiatanId)}/aturan-bukti`, {
      method: 'PUT',
      body,
    }),

  listPosRAB: (kegiatanId: string) =>
    apiRequest<PosRAB[]>(`/kegiatan/${encodeURIComponent(kegiatanId)}/rab`),

  createPosRAB: (
    kegiatanId: string,
    body: Omit<PosRAB, 'id' | 'kegiatan_id' | 'total_anggaran' | 'total_realisasi' | 'sisa_pagu_pos'>,
  ) =>
    apiRequest<PosRAB>(`/kegiatan/${encodeURIComponent(kegiatanId)}/rab`, {
      method: 'POST',
      body,
    }),

  updatePosRAB: (kegiatanId: string, posId: string, body: Partial<PosRAB>) =>
    apiRequest<PosRAB>(
      `/kegiatan/${encodeURIComponent(kegiatanId)}/rab/${encodeURIComponent(posId)}`,
      { method: 'PATCH', body },
    ),

  deletePosRAB: (kegiatanId: string, posId: string) =>
    apiRequest<{ deleted: boolean }>(
      `/kegiatan/${encodeURIComponent(kegiatanId)}/rab/${encodeURIComponent(posId)}`,
      { method: 'DELETE' },
    ),

  importRAB: (kegiatanId: string, file: File) => {
    const form = new FormData();
    form.append('file', file);
    return apiRequest<{ pos_rab: PosRAB[]; warnings: string[] }>(
      `/kegiatan/${encodeURIComponent(kegiatanId)}/rab/import`,
      { method: 'POST', body: form },
    );
  },

  listBukti: (kegiatanId: string) =>
    apiRequest<Bukti[]>(`/kegiatan/${encodeURIComponent(kegiatanId)}/bukti`),

  uploadBukti: (
    kegiatanId: string,
    file: File,
    meta?: {
      nama_panitia?: string;
      kontak_wa?: string;
      email_panitia?: string;
      catatan_pengunggah?: string;
      kualitas_peringatan?: string;
    },
  ) => {
    const form = new FormData();
    form.append('files', file);
    if (meta?.nama_panitia) form.append('nama_panitia', meta.nama_panitia);
    if (meta?.kontak_wa) form.append('kontak_wa', meta.kontak_wa);
    if (meta?.email_panitia) form.append('email_panitia', meta.email_panitia);
    if (meta?.catatan_pengunggah) form.append('catatan_pengunggah', meta.catatan_pengunggah);
    if (meta?.kualitas_peringatan) form.append('kualitas_peringatan', meta.kualitas_peringatan);
    return apiRequest<Bukti[]>(`/kegiatan/${encodeURIComponent(kegiatanId)}/bukti`, {
      method: 'POST',
      body: form,
    });
  },

  getBuktiSignedUrl: (kegiatanId: string, buktiId: string) =>
    apiRequest<{ signed_url: string; expires_in_sec: number }>(
      `/kegiatan/${encodeURIComponent(kegiatanId)}/bukti/${encodeURIComponent(buktiId)}/signed-url`,
    ),

  deleteBukti: (kegiatanId: string, buktiId: string) =>
    apiRequest<{ deleted: boolean }>(
      `/kegiatan/${encodeURIComponent(kegiatanId)}/bukti/${encodeURIComponent(buktiId)}`,
      { method: 'DELETE' },
    ),

  createManualTransaksi: (
    kegiatanId: string,
    buktiId: string,
    body: {
      tanggal_transaksi: string;
      nama_merchant: string;
      uraian: string;
      total_nominal: number;
      kategori: Transaksi['kategori'];
    },
  ) =>
    apiRequest<Transaksi>(
      `/kegiatan/${encodeURIComponent(kegiatanId)}/bukti/${encodeURIComponent(buktiId)}/manual-transaksi`,
      { method: 'POST', body },
    ),

  startAgentRun: (kegiatanId: string, instruksi: string, mode = 'susun_lpj') =>
    apiRequest<AgentRunStartResponse>(
      `/kegiatan/${encodeURIComponent(kegiatanId)}/agent/runs`,
      {
        method: 'POST',
        body: { instruksi, mode },
        idempotencyKey: newIdempotencyKey(`run-${mode}`),
      },
    ),

  getAgentRun: (runId: string) =>
    apiRequest<AgentRunDetailResponse>(`/agent/runs/${encodeURIComponent(runId)}`),

  listTransaksi: (kegiatanId: string) =>
    apiRequest<Transaksi[]>(`/kegiatan/${encodeURIComponent(kegiatanId)}/transaksi`),

  updateTransaksi: (kegiatanId: string, txId: string, patch: Partial<Transaksi>) =>
    apiRequest<Transaksi>(
      `/kegiatan/${encodeURIComponent(kegiatanId)}/transaksi/${encodeURIComponent(txId)}`,
      { method: 'PATCH', body: patch },
    ),

  splitTransaksi: (
    kegiatanId: string,
    txId: string,
    parts: Array<{ uraian: string; total_nominal: number; kategori: Transaksi['kategori'] }>,
  ) =>
    apiRequest<Transaksi[]>(
      `/kegiatan/${encodeURIComponent(kegiatanId)}/transaksi/${encodeURIComponent(txId)}/split`,
      { method: 'POST', body: { parts } },
    ),

  decideGate1: (
    kegiatanId: string,
    body: { setujui_otomatis_keyakinan_tinggi?: boolean; catatan?: string } = {},
  ) =>
    apiRequest<AgentRunStartResponse>(
      `/kegiatan/${encodeURIComponent(kegiatanId)}/gates/1/decide`,
      {
        method: 'POST',
        body,
        idempotencyKey: newIdempotencyKey('gate1'),
      },
    ),

  listTemuan: (kegiatanId: string) =>
    apiRequest<Temuan[]>(`/kegiatan/${encodeURIComponent(kegiatanId)}/temuan`),

  decideTemuan: (
    kegiatanId: string,
    temuanId: string,
    keputusan: 'diterima' | 'ditolak' | 'dikoreksi',
    alasan?: string,
  ) =>
    apiRequest<Temuan>(
      `/kegiatan/${encodeURIComponent(kegiatanId)}/temuan/${encodeURIComponent(temuanId)}`,
      { method: 'PATCH', body: { keputusan, alasan: alasan ?? '' } },
    ),

  decideGate2: (
    kegiatanId: string,
    keputusanTemuan: Array<{ temuan_id: string; keputusan: string; alasan?: string }> = [],
  ) =>
    apiRequest<AgentRunStartResponse>(
      `/kegiatan/${encodeURIComponent(kegiatanId)}/gates/2/decide`,
      {
        method: 'POST',
        body: { keputusan_temuan: keputusanTemuan },
        idempotencyKey: newIdempotencyKey('gate2'),
      },
    ),

  listKlarifikasi: (kegiatanId: string) =>
    apiRequest<Klarifikasi[]>(`/kegiatan/${encodeURIComponent(kegiatanId)}/klarifikasi`),

  updateKlarifikasi: (
    kegiatanId: string,
    klarifikasiId: string,
    body: { status: Klarifikasi['status']; sent_channel?: string; catatan_balasan?: string },
  ) =>
    apiRequest<Klarifikasi>(
      `/kegiatan/${encodeURIComponent(kegiatanId)}/klarifikasi/${encodeURIComponent(klarifikasiId)}`,
      { method: 'PATCH', body },
    ),

  listDokumen: (kegiatanId: string) =>
    apiRequest<Dokumen[]>(`/kegiatan/${encodeURIComponent(kegiatanId)}/dokumen`),

  downloadDokumenSignedUrl: (kegiatanId: string, docId: string) =>
    apiRequest<{
      signed_url: string;
      expires_in_sec: number;
      jenis: string;
      versi: number;
      status: string;
    }>(
      `/kegiatan/${encodeURIComponent(kegiatanId)}/dokumen/${encodeURIComponent(docId)}/download`,
    ),

  decideGate3: (kegiatanId: string, aksi: 'setuju' | 'revisi', catatan?: string) =>
    apiRequest<{ status: string; run_id?: string; dokumen_final?: number }>(
      `/kegiatan/${encodeURIComponent(kegiatanId)}/gates/3/decide`,
      {
        method: 'POST',
        body: { aksi, catatan: catatan ?? '' },
        idempotencyKey: newIdempotencyKey(`gate3-${aksi}`),
      },
    ),

  listAuditLogs: (kegiatanId: string) =>
    apiRequest<JejakAudit[]>(`/kegiatan/${encodeURIComponent(kegiatanId)}/audit-logs`),
};
