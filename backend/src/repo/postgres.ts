import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import postgres from "postgres";
import {
  COCOK_BELUM,
  G1_MENUNGGU,
  KLARIFIKASI_TERKIRIM,
  PERAN_BENDAHARA,
  VALID_KATEGORI,
  VALID_METODE_PEMBAYARAN,
  type AturanBukti,
  type Bukti,
  type ConfidencePerField,
  type Dokumen,
  type EksekusiTool,
  type JejakAudit,
  type Kegiatan,
  type Klarifikasi,
  type LineItem,
  type Organisasi,
  type PosRAB,
  type SesiAgen,
  type Temuan,
  type Transaksi,
  type UserContext,
} from "../domain/models";

export type SqlClient = postgres.Sql;

const authContextStorage = new AsyncLocalStorage<string>();

/**
 * Menjalankan callback dengan konteks identitas pengguna untuk RLS transaksi
 * (SET LOCAL app.current_user_id di setiap transaksi PostgresRepo).
 */
export function runWithAuthContext<T>(userId: string, fn: () => Promise<T>): Promise<T> {
  return authContextStorage.run(userId, fn);
}

export function getAuthContextUserId(): string | undefined {
  return authContextStorage.getStore();
}

export function createSqlClient(databaseUrl: string): SqlClient | null {
  if (!databaseUrl.trim()) return null;
  const isLocal =
    databaseUrl.includes("localhost") ||
    databaseUrl.includes("127.0.0.1") ||
    databaseUrl.includes("sslmode=disable");
  // Serverless-safe pooling untuk Vercel Fluid Compute + Supabase Pooler (IPv4 + TLS)
  return postgres(databaseUrl, {
    max: 3,
    idle_timeout: 20,
    connect_timeout: 15,
    prepare: false,
    ssl: isLocal ? false : "require",
  });
}

function toInt(v: unknown): number {
  if (typeof v === "number") return Math.trunc(v);
  if (typeof v === "bigint") return Number(v);
  if (typeof v === "string" && v.trim() !== "") return Number.parseInt(v, 10);
  return 0;
}

function toFloat(v: unknown): number {
  if (typeof v === "number") return v;
  if (typeof v === "string" && v.trim() !== "") return Number.parseFloat(v);
  return 0;
}

function toISO(v: unknown): string {
  if (v instanceof Date) return v.toISOString();
  if (typeof v === "string") return v;
  return new Date().toISOString();
}

function toNullableISO(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  return toISO(v);
}

function parseJson<T>(v: unknown, fallback: T): T {
  if (v === null || v === undefined) return fallback;
  if (typeof v === "string") {
    try {
      return JSON.parse(v) as T;
    } catch {
      return fallback;
    }
  }
  return v as T;
}

const DEFAULT_CONF: ConfidencePerField = {
  tanggal_transaksi: 0,
  nama_merchant: 0,
  total_nominal: 0,
  daftar_item: 0,
};

function mapKegiatan(r: Record<string, unknown>): Kegiatan {
  return {
    id: String(r.id),
    organisasi_id: String(r.organisasi_id),
    nama: String(r.nama),
    deskripsi: (r.deskripsi as string | null) ?? null,
    tanggal_mulai: String(r.tanggal_mulai),
    tanggal_selesai: String(r.tanggal_selesai),
    pagu_dana: toInt(r.pagu_dana),
    nama_ketua: (r.nama_ketua as string | null) ?? null,
    nama_bendahara: (r.nama_bendahara as string | null) ?? null,
    nama_pembina: (r.nama_pembina as string | null) ?? null,
    kuota_bukti: toInt(r.kuota_bukti),
    status: String(r.status),
    created_by: String(r.created_by),
    created_at: toISO(r.created_at),
    updated_at: toISO(r.updated_at),
  };
}

function mapAturan(r: Record<string, unknown>): AturanBukti {
  return {
    kegiatan_id: String(r.kegiatan_id),
    toleransi_hari_pra: toInt(r.toleransi_hari_pra),
    toleransi_hari_pasca: toInt(r.toleransi_hari_pasca),
    ambang_wajib_stempel_ttd: toInt(r.ambang_wajib_stempel_ttd),
    ambang_wajib_rincian_qris: toInt(r.ambang_wajib_rincian_qris),
    toleransi_selisih_harga_persen: toFloat(r.toleransi_selisih_harga_persen),
    maks_biaya_admin: toInt(r.maks_biaya_admin),
    perlu_periksa_ulang: Boolean(r.perlu_periksa_ulang),
    updated_at: toISO(r.updated_at),
  };
}

function mapPosRAB(r: Record<string, unknown>): PosRAB {
  const totalAnggaran = toInt(r.total_anggaran);
  return {
    id: String(r.id),
    kegiatan_id: String(r.kegiatan_id),
    kode_pos: String(r.kode_pos),
    nama_pos: String(r.nama_pos),
    kategori: String(r.kategori),
    qty: toFloat(r.qty),
    satuan: String(r.satuan),
    harga_satuan: toInt(r.harga_satuan),
    total_anggaran: totalAnggaran,
    total_realisasi: r.total_realisasi !== undefined ? toInt(r.total_realisasi) : 0,
    sisa_pagu_pos: r.sisa_pagu_pos !== undefined ? toInt(r.sisa_pagu_pos) : totalAnggaran,
    catatan: (r.catatan as string | null) ?? null,
    created_at: toISO(r.created_at),
  };
}

function mapBukti(r: Record<string, unknown>): Bukti {
  return {
    id: String(r.id),
    kegiatan_id: String(r.kegiatan_id),
    kode_bukti: String(r.kode_bukti),
    storage_path: String(r.storage_path),
    nama_file_asli: String(r.nama_file_asli),
    mime_type: String(r.mime_type),
    ukuran_byte: toInt(r.ukuran_byte),
    file_sha256: String(r.file_sha256),
    nama_panitia: (r.nama_panitia as string | null) ?? null,
    kontak_wa: (r.kontak_wa as string | null) ?? null,
    email_panitia: (r.email_panitia as string | null) ?? null,
    catatan_pengunggah: (r.catatan_pengunggah as string | null) ?? null,
    status_ekstraksi: String(r.status_ekstraksi),
    raw_ocr_json: r.raw_ocr_json ?? undefined,
    kualitas_peringatan: (r.kualitas_peringatan as string | null) ?? null,
    is_duplikat_hash: Boolean(r.is_duplikat_hash),
    uploaded_by: String(r.uploaded_by),
    created_at: toISO(r.created_at),
  };
}

function mapTransaksi(r: Record<string, unknown>): Transaksi {
  return {
    id: String(r.id),
    kegiatan_id: String(r.kegiatan_id),
    bukti_id: String(r.bukti_id),
    kode_bukti: r.kode_bukti ? String(r.kode_bukti) : undefined,
    pos_rab_id: (r.pos_rab_id as string | null) ?? null,
    kode_pos: (r.kode_pos as string | null) ?? null,
    tanggal_transaksi: (r.tanggal_transaksi as string | null) ?? null,
    nama_merchant: (r.nama_merchant as string | null) ?? null,
    uraian: String(r.uraian),
    kategori: String(r.kategori),
    metode_pembayaran: String(r.metode_pembayaran),
    qty: toFloat(r.qty),
    satuan: String(r.satuan),
    harga_satuan: toInt(r.harga_satuan),
    pajak: toInt(r.pajak),
    biaya_admin: toInt(r.biaya_admin),
    diskon: toInt(r.diskon),
    total_nominal: toInt(r.total_nominal),
    line_items: parseJson<LineItem[]>(r.line_items_json, []),
    ada_stempel_atau_ttd: String(r.ada_stempel_atau_ttd),
    kelengkapan_rincian_item: String(r.kelengkapan_rincian_item),
    confidence: parseJson<ConfidencePerField>(r.confidence_json, DEFAULT_CONF),
    selisih_aritmetika: Boolean(r.selisih_aritmetika),
    is_duplikat_hash: r.is_duplikat_hash !== undefined ? Boolean(r.is_duplikat_hash) : false,
    status_gerbang_1: String(r.status_gerbang_1),
    status_cocok_rab: String(r.status_cocok_rab),
    selisih_harga_satuan: toInt(r.selisih_harga_satuan),
    skor_cocok_rab:
      r.skor_cocok_rab !== null && r.skor_cocok_rab !== undefined
        ? toFloat(r.skor_cocok_rab)
        : null,
    alasan_cocok_rab: (r.alasan_cocok_rab as string | null) ?? null,
    catatan_bendahara: (r.catatan_bendahara as string | null) ?? null,
    created_at: toISO(r.created_at),
    updated_at: toISO(r.updated_at),
  };
}

function mapTemuan(r: Record<string, unknown>): Temuan {
  return {
    id: String(r.id),
    kegiatan_id: String(r.kegiatan_id),
    transaksi_id: String(r.transaksi_id),
    kode_bukti: r.kode_bukti ? String(r.kode_bukti) : undefined,
    kode_aturan: String(r.kode_aturan),
    keparahan: String(r.keparahan),
    penjelasan: String(r.penjelasan),
    saran_tindak_lanjut: String(r.saran_tindak_lanjut),
    perlu_klarifikasi: Boolean(r.perlu_klarifikasi),
    status_gerbang_2: String(r.status_gerbang_2),
    alasan_keputusan: (r.alasan_keputusan as string | null) ?? null,
    decided_by: (r.decided_by as string | null) ?? null,
    decided_at: toNullableISO(r.decided_at),
    created_at: toISO(r.created_at),
  };
}

function mapKlarifikasi(r: Record<string, unknown>): Klarifikasi {
  return {
    id: String(r.id),
    kegiatan_id: String(r.kegiatan_id),
    temuan_id: String(r.temuan_id),
    subjek_email: String(r.subjek_email),
    draf_pesan: String(r.draf_pesan),
    bukti_tambahan_diminta: parseJson<string[]>(r.bukti_tambahan_diminta, []),
    status: String(r.status),
    sent_channel: (r.sent_channel as string | null) ?? null,
    sent_at: toNullableISO(r.sent_at),
    catatan_balasan: (r.catatan_balasan as string | null) ?? null,
    kontak_wa: (r.kontak_wa as string | null) ?? null,
    email_panitia: (r.email_panitia as string | null) ?? null,
    nama_panitia: (r.nama_panitia as string | null) ?? null,
    created_at: toISO(r.created_at),
    updated_at: toISO(r.updated_at),
  };
}

function mapSesiAgen(r: Record<string, unknown>): SesiAgen {
  return {
    id: String(r.id),
    kegiatan_id: String(r.kegiatan_id),
    instruksi_pengguna: String(r.instruksi_pengguna),
    idempotency_key: (r.idempotency_key as string | null) ?? null,
    status: String(r.status),
    tahap_aktif: (r.tahap_aktif as string | null) ?? null,
    progres_selesai: toInt(r.progres_selesai),
    progres_total: toInt(r.progres_total),
    error_message: (r.error_message as string | null) ?? null,
    started_by: String(r.started_by),
    created_at: toISO(r.created_at),
    updated_at: toISO(r.updated_at),
  };
}

function mapEksekusiTool(r: Record<string, unknown>): EksekusiTool {
  return {
    id: String(r.id),
    sesi_agen_id: String(r.sesi_agen_id),
    kegiatan_id: String(r.kegiatan_id),
    nama_tool: String(r.nama_tool),
    provider_model: (r.provider_model as string | null) ?? null,
    status: String(r.status),
    durasi_ms: r.durasi_ms !== null && r.durasi_ms !== undefined ? toInt(r.durasi_ms) : null,
    input_ringkas: r.input_ringkas ?? undefined,
    output_ringkas: r.output_ringkas ?? undefined,
    error_detail: (r.error_detail as string | null) ?? null,
    created_at: toISO(r.created_at),
  };
}

function mapDokumen(r: Record<string, unknown>): Dokumen {
  return {
    id: String(r.id),
    kegiatan_id: String(r.kegiatan_id),
    jenis: String(r.jenis),
    versi: toInt(r.versi),
    status: String(r.status),
    storage_path: String(r.storage_path),
    ukuran_byte: toInt(r.ukuran_byte),
    catatan_revisi: (r.catatan_revisi as string | null) ?? null,
    checksum_sha256: String(r.checksum_sha256),
    approved_by: (r.approved_by as string | null) ?? null,
    approved_at: toNullableISO(r.approved_at),
    created_at: toISO(r.created_at),
  };
}

function mapAudit(r: Record<string, unknown>): JejakAudit {
  return {
    id: String(r.id),
    kegiatan_id: String(r.kegiatan_id),
    aktor_tipe: String(r.aktor_tipe),
    aktor_id: (r.aktor_id as string | null) ?? null,
    aktor_label: String(r.aktor_label),
    kategori: String(r.kategori),
    aksi: String(r.aksi),
    ringkasan: String(r.ringkasan),
    payload_diff: r.payload_diff ?? undefined,
    created_at: toISO(r.created_at),
  };
}

export class PostgresRepo {
  constructor(private readonly sql: SqlClient | null) {}

  private db(): SqlClient {
    if (!this.sql) throw new Error("database belum dikonfigurasi");
    return this.sql;
  }

  withAuthContext<T>(userId: string, fn: () => Promise<T>): Promise<T> {
    return runWithAuthContext(userId, fn);
  }

  private async inTx<T>(fn: (tx: SqlClient) => Promise<T>): Promise<T> {
    const uid = authContextStorage.getStore();
    return (await this.db().begin(async (tx) => {
      const q = tx as unknown as SqlClient;
      if (uid) {
        await q`SELECT set_config('app.current_user_id', ${uid}, true)`;
      }
      return await fn(q);
    })) as T;
  }

  private async exec<T>(fn: (q: SqlClient) => Promise<T>): Promise<T> {
    const uid = authContextStorage.getStore();
    if (!uid) return fn(this.db());
    return this.inTx(fn);
  }

  async ping(): Promise<void> {
    await this.db()`SELECT 1`;
  }

  // ============================================================
  // ORGANISASI & RBAC
  // ============================================================

  async listOrganisasiByUser(userId: string): Promise<Organisasi[]> {
    const rows = await this.exec(
      (q) => q`
      SELECT o.id, o.nama, o.singkatan, o.institusi, ao.peran, o.created_at
      FROM organisasi o
      JOIN anggota_organisasi ao ON ao.organisasi_id = o.id
      WHERE ao.user_id = ${userId}
      ORDER BY o.created_at DESC
    `,
    );
    return rows.map((r) => ({
      id: String(r.id),
      nama: String(r.nama),
      singkatan: (r.singkatan as string | null) ?? null,
      institusi: String(r.institusi),
      peran: String(r.peran),
      created_at: toISO(r.created_at),
    }));
  }

  async createOrganisasi(
    u: UserContext,
    nama: string,
    singkatan: string | null,
    institusi: string,
  ): Promise<Organisasi> {
    const inst = institusi || "Universitas Gunadarma";
    const orgId = randomUUID();
    return await this.inTx(async (tx) => {
      // Insert tanpa RETURNING dulu agar org_select RLS lolos setelah anggota_organisasi dibuat
      await tx`
        INSERT INTO organisasi (id, nama, singkatan, institusi)
        VALUES (${orgId}, ${nama}, ${singkatan}, ${inst})
      `;
      await tx`
        INSERT INTO anggota_organisasi (organisasi_id, user_id, nama_lengkap, email, peran)
        VALUES (${orgId}, ${u.userId}, ${u.nama}, ${u.email}, 'bendahara')
      `;
      const [o] = await tx`
        SELECT id, nama, singkatan, institusi, created_at
        FROM organisasi WHERE id = ${orgId}
      `;
      return {
        id: String(o.id),
        nama: String(o.nama),
        singkatan: (o.singkatan as string | null) ?? null,
        institusi: String(o.institusi),
        peran: PERAN_BENDAHARA,
        created_at: toISO(o.created_at),
      };
    });
  }

  async getOrganisasi(orgId: string): Promise<Organisasi | null> {
    const rows = await this.exec(
      (q) => q`
      SELECT id, nama, singkatan, institusi, created_at
      FROM organisasi WHERE id = ${orgId}
    `,
    );
    if (rows.length === 0) return null;
    const o = rows[0];
    return {
      id: String(o.id),
      nama: String(o.nama),
      singkatan: (o.singkatan as string | null) ?? null,
      institusi: String(o.institusi),
      created_at: toISO(o.created_at),
    };
  }

  async getUserRoleInOrg(orgId: string, userId: string): Promise<string> {
    const rows = await this.exec(
      (q) => q`
      SELECT peran FROM anggota_organisasi
      WHERE organisasi_id = ${orgId} AND user_id = ${userId}
    `,
    );
    return rows.length > 0 ? String(rows[0].peran) : "";
  }

  async getUserRoleForKegiatan(
    kegiatanId: string,
    userId: string,
  ): Promise<{ peran: string; orgId: string }> {
    const rows = await this.exec(
      (q) => q`
      SELECT ao.peran, k.organisasi_id
      FROM kegiatan k
      JOIN anggota_organisasi ao ON ao.organisasi_id = k.organisasi_id
      WHERE k.id = ${kegiatanId} AND ao.user_id = ${userId}
    `,
    );
    if (rows.length === 0) return { peran: "", orgId: "" };
    return { peran: String(rows[0].peran), orgId: String(rows[0].organisasi_id) };
  }

  // ============================================================
  // KEGIATAN & ATURAN BUKTI
  // ============================================================

  async createKegiatan(k: Partial<Kegiatan> & { organisasi_id: string; nama: string; tanggal_mulai: string; tanggal_selesai: string; pagu_dana: number; created_by: string }): Promise<Kegiatan> {
    const kuota = k.kuota_bukti && k.kuota_bukti > 0 ? k.kuota_bukti : 50;
    return await this.inTx(async (tx) => {
      const [row] = await tx`
        INSERT INTO kegiatan (
          organisasi_id, nama, deskripsi, tanggal_mulai, tanggal_selesai,
          pagu_dana, nama_ketua, nama_bendahara, nama_pembina, kuota_bukti, status, created_by
        )
        VALUES (
          ${k.organisasi_id}, ${k.nama}, ${k.deskripsi ?? null}, ${k.tanggal_mulai}, ${k.tanggal_selesai},
          ${Math.trunc(k.pagu_dana)}, ${k.nama_ketua ?? null}, ${k.nama_bendahara ?? null},
          ${k.nama_pembina ?? null}, ${kuota}, 'draft', ${k.created_by}
        )
        RETURNING id, organisasi_id, nama, deskripsi, tanggal_mulai::text, tanggal_selesai::text,
                  pagu_dana, nama_ketua, nama_bendahara, nama_pembina, kuota_bukti, status, created_by, created_at, updated_at
      `;
      await tx`INSERT INTO aturan_bukti (kegiatan_id) VALUES (${String(row.id)}) ON CONFLICT DO NOTHING`;
      return mapKegiatan(row);
    });
  }

  async listKegiatanByUser(userId: string, orgId?: string): Promise<Kegiatan[]> {
    const rows = await this.exec((q) =>
      orgId
        ? q`
          SELECT k.id, k.organisasi_id, k.nama, k.deskripsi, k.tanggal_mulai::text, k.tanggal_selesai::text,
                 k.pagu_dana, k.nama_ketua, k.nama_bendahara, k.nama_pembina, k.kuota_bukti, k.status, k.created_by, k.created_at, k.updated_at
          FROM kegiatan k
          JOIN anggota_organisasi ao ON ao.organisasi_id = k.organisasi_id
          WHERE ao.user_id = ${userId} AND k.organisasi_id = ${orgId}
          ORDER BY k.created_at DESC
        `
        : q`
          SELECT k.id, k.organisasi_id, k.nama, k.deskripsi, k.tanggal_mulai::text, k.tanggal_selesai::text,
                 k.pagu_dana, k.nama_ketua, k.nama_bendahara, k.nama_pembina, k.kuota_bukti, k.status, k.created_by, k.created_at, k.updated_at
          FROM kegiatan k
          JOIN anggota_organisasi ao ON ao.organisasi_id = k.organisasi_id
          WHERE ao.user_id = ${userId}
          ORDER BY k.created_at DESC
        `,
    );
    return rows.map(mapKegiatan);
  }

  async getKegiatan(kegiatanId: string): Promise<Kegiatan | null> {
    const rows = await this.exec(
      (q) => q`
      SELECT id, organisasi_id, nama, deskripsi, tanggal_mulai::text, tanggal_selesai::text,
             pagu_dana, nama_ketua, nama_bendahara, nama_pembina, kuota_bukti, status, created_by, created_at, updated_at
      FROM kegiatan WHERE id = ${kegiatanId}
    `,
    );
    return rows.length > 0 ? mapKegiatan(rows[0]) : null;
  }

  async updateKegiatanStatus(kegiatanId: string, status: string): Promise<void> {
    await this.exec((q) => q`UPDATE kegiatan SET status = ${status} WHERE id = ${kegiatanId}`);
  }

  async updateKegiatan(k: Kegiatan): Promise<Kegiatan> {
    const [row] = await this.exec(
      (q) => q`
      UPDATE kegiatan
      SET nama = ${k.nama}, deskripsi = ${k.deskripsi ?? null},
          tanggal_mulai = ${k.tanggal_mulai}, tanggal_selesai = ${k.tanggal_selesai},
          pagu_dana = ${Math.trunc(k.pagu_dana)}, nama_ketua = ${k.nama_ketua ?? null},
          nama_bendahara = ${k.nama_bendahara ?? null}, nama_pembina = ${k.nama_pembina ?? null},
          kuota_bukti = ${k.kuota_bukti}
      WHERE id = ${k.id}
      RETURNING id, organisasi_id, nama, deskripsi, tanggal_mulai::text, tanggal_selesai::text,
                pagu_dana, nama_ketua, nama_bendahara, nama_pembina, kuota_bukti, status, created_by, created_at, updated_at
    `,
    );
    return mapKegiatan(row);
  }

  async getAturanBukti(kegiatanId: string): Promise<AturanBukti | null> {
    const rows = await this.exec(
      (q) => q`
      SELECT kegiatan_id, toleransi_hari_pra, toleransi_hari_pasca,
             ambang_wajib_stempel_ttd, ambang_wajib_rincian_qris,
             toleransi_selisih_harga_persen::float8, maks_biaya_admin, perlu_periksa_ulang, updated_at
      FROM aturan_bukti WHERE kegiatan_id = ${kegiatanId}
    `,
    );
    return rows.length > 0 ? mapAturan(rows[0]) : null;
  }

  async upsertAturanBukti(a: AturanBukti): Promise<AturanBukti> {
    const [row] = await this.exec(
      (q) => q`
      INSERT INTO aturan_bukti (
        kegiatan_id, toleransi_hari_pra, toleransi_hari_pasca,
        ambang_wajib_stempel_ttd, ambang_wajib_rincian_qris,
        toleransi_selisih_harga_persen, maks_biaya_admin, perlu_periksa_ulang
      )
      VALUES (
        ${a.kegiatan_id}, ${Math.trunc(a.toleransi_hari_pra)}, ${Math.trunc(a.toleransi_hari_pasca)},
        ${Math.trunc(a.ambang_wajib_stempel_ttd)}, ${Math.trunc(a.ambang_wajib_rincian_qris)},
        ${a.toleransi_selisih_harga_persen}, ${Math.trunc(a.maks_biaya_admin)}, ${a.perlu_periksa_ulang}
      )
      ON CONFLICT (kegiatan_id) DO UPDATE SET
        toleransi_hari_pra = EXCLUDED.toleransi_hari_pra,
        toleransi_hari_pasca = EXCLUDED.toleransi_hari_pasca,
        ambang_wajib_stempel_ttd = EXCLUDED.ambang_wajib_stempel_ttd,
        ambang_wajib_rincian_qris = EXCLUDED.ambang_wajib_rincian_qris,
        toleransi_selisih_harga_persen = EXCLUDED.toleransi_selisih_harga_persen,
        maks_biaya_admin = EXCLUDED.maks_biaya_admin,
        perlu_periksa_ulang = EXCLUDED.perlu_periksa_ulang
      RETURNING kegiatan_id, toleransi_hari_pra, toleransi_hari_pasca,
                ambang_wajib_stempel_ttd, ambang_wajib_rincian_qris,
                toleransi_selisih_harga_persen::float8, maks_biaya_admin, perlu_periksa_ulang, updated_at
    `,
    );
    return mapAturan(row);
  }

  async clearPerluPeriksaUlang(kegiatanId: string): Promise<void> {
    await this.exec(
      (q) => q`UPDATE aturan_bukti SET perlu_periksa_ulang = false WHERE kegiatan_id = ${kegiatanId}`,
    );
  }

  // ============================================================
  // POS RAB
  // ============================================================

  async listPosRABWithRealisasi(kegiatanId: string): Promise<PosRAB[]> {
    const rows = await this.exec(
      (q) => q`
      SELECT
        r.id, r.kegiatan_id, r.kode_pos, r.nama_pos, r.kategori,
        r.qty::float8, r.satuan, r.harga_satuan, r.total_anggaran,
        COALESCE(SUM(t.total_nominal) FILTER (WHERE t.status_gerbang_1 IN ('disetujui', 'dikoreksi')), 0)::BIGINT AS total_realisasi,
        (r.total_anggaran - COALESCE(SUM(t.total_nominal) FILTER (WHERE t.status_gerbang_1 IN ('disetujui', 'dikoreksi')), 0))::BIGINT AS sisa_pagu_pos,
        r.catatan, r.created_at
      FROM pos_rab r
      LEFT JOIN transaksi t ON t.pos_rab_id = r.id
      WHERE r.kegiatan_id = ${kegiatanId}
      GROUP BY r.id
      ORDER BY r.kode_pos
    `,
    );
    return rows.map(mapPosRAB);
  }

  async replacePosRABAtomic(
    kegiatanId: string,
    items: Array<Omit<PosRAB, "id" | "total_anggaran" | "created_at">>,
  ): Promise<PosRAB[]> {
    return await this.inTx(async (tx) => {
      await tx`DELETE FROM pos_rab WHERE kegiatan_id = ${kegiatanId}`;
      const out: PosRAB[] = [];
      for (const it of items) {
        const [row] = await tx`
          INSERT INTO pos_rab (kegiatan_id, kode_pos, nama_pos, kategori, qty, satuan, harga_satuan, catatan)
          VALUES (${kegiatanId}, ${it.kode_pos}, ${it.nama_pos}, ${it.kategori}, ${it.qty}, ${it.satuan}, ${Math.trunc(it.harga_satuan)}, ${it.catatan ?? null})
          RETURNING id, kegiatan_id, kode_pos, nama_pos, kategori, qty::float8, satuan, harga_satuan, total_anggaran, catatan, created_at
        `;
        out.push(mapPosRAB(row));
      }
      return out;
    });
  }

  async createPosRAB(it: Omit<PosRAB, "id" | "total_anggaran" | "created_at">): Promise<PosRAB> {
    const [row] = await this.exec(
      (q) => q`
      INSERT INTO pos_rab (kegiatan_id, kode_pos, nama_pos, kategori, qty, satuan, harga_satuan, catatan)
      VALUES (${it.kegiatan_id}, ${it.kode_pos}, ${it.nama_pos}, ${it.kategori}, ${it.qty}, ${it.satuan}, ${Math.trunc(it.harga_satuan)}, ${it.catatan ?? null})
      RETURNING id, kegiatan_id, kode_pos, nama_pos, kategori, qty::float8, satuan, harga_satuan, total_anggaran, catatan, created_at
    `,
    );
    return mapPosRAB(row);
  }

  async updatePosRAB(it: PosRAB): Promise<PosRAB | null> {
    const rows = await this.exec(
      (q) => q`
      UPDATE pos_rab
      SET kode_pos = ${it.kode_pos}, nama_pos = ${it.nama_pos}, kategori = ${it.kategori},
          qty = ${it.qty}, satuan = ${it.satuan}, harga_satuan = ${Math.trunc(it.harga_satuan)}, catatan = ${it.catatan ?? null}
      WHERE id = ${it.id} AND kegiatan_id = ${it.kegiatan_id}
      RETURNING id, kegiatan_id, kode_pos, nama_pos, kategori, qty::float8, satuan, harga_satuan, total_anggaran, catatan, created_at
    `,
    );
    return rows.length > 0 ? mapPosRAB(rows[0]) : null;
  }

  async deletePosRAB(kegiatanId: string, posId: string): Promise<boolean> {
    const res = await this.exec(
      (q) => q`DELETE FROM pos_rab WHERE id = ${posId} AND kegiatan_id = ${kegiatanId}`,
    );
    return res.count > 0;
  }

  // ============================================================
  // BUKTI
  // ============================================================

  async countActiveBukti(kegiatanId: string): Promise<number> {
    const [row] = await this.exec(
      (q) => q`
      SELECT COUNT(*)::int AS n FROM bukti
      WHERE kegiatan_id = ${kegiatanId} AND status_ekstraksi != 'rejected'
    `,
    );
    return toInt(row.n);
  }

  async hasBuktiHash(kegiatanId: string, sha256Hex: string): Promise<boolean> {
    const [row] = await this.exec(
      (q) => q`
      SELECT EXISTS(
        SELECT 1 FROM bukti
        WHERE kegiatan_id = ${kegiatanId} AND file_sha256 = ${sha256Hex} AND status_ekstraksi != 'rejected'
      ) AS ok
    `,
    );
    return Boolean(row.ok);
  }

  async nextKodeBukti(kegiatanId: string): Promise<string> {
    const [row] = await this.exec(
      (q) => q`SELECT COUNT(*)::int AS n FROM bukti WHERE kegiatan_id = ${kegiatanId}`,
    );
    return `BKT-${String(toInt(row.n) + 1).padStart(3, "0")}`;
  }

  async createBukti(b: Omit<Bukti, "id" | "status_ekstraksi" | "created_at">): Promise<Bukti> {
    const [row] = await this.exec(
      (q) => q`
      INSERT INTO bukti (
        kegiatan_id, kode_bukti, storage_path, nama_file_asli, mime_type, ukuran_byte,
        file_sha256, nama_panitia, kontak_wa, email_panitia, catatan_pengunggah,
        status_ekstraksi, kualitas_peringatan, is_duplikat_hash, uploaded_by
      )
      VALUES (
        ${b.kegiatan_id}, ${b.kode_bukti}, ${b.storage_path}, ${b.nama_file_asli}, ${b.mime_type}, ${Math.trunc(b.ukuran_byte)},
        ${b.file_sha256}, ${b.nama_panitia ?? null}, ${b.kontak_wa ?? null}, ${b.email_panitia ?? null},
        ${b.catatan_pengunggah ?? null}, 'uploaded', ${b.kualitas_peringatan ?? null}, ${b.is_duplikat_hash}, ${b.uploaded_by}
      )
      RETURNING id, kegiatan_id, kode_bukti, storage_path, nama_file_asli, mime_type, ukuran_byte,
                file_sha256, nama_panitia, kontak_wa, email_panitia, catatan_pengunggah,
                status_ekstraksi, raw_ocr_json, kualitas_peringatan, is_duplikat_hash, uploaded_by, created_at
    `,
    );
    return mapBukti(row);
  }

  async listBukti(kegiatanId: string): Promise<Bukti[]> {
    const rows = await this.exec(
      (q) => q`
      SELECT id, kegiatan_id, kode_bukti, storage_path, nama_file_asli, mime_type, ukuran_byte,
             file_sha256, nama_panitia, kontak_wa, email_panitia, catatan_pengunggah,
             status_ekstraksi, raw_ocr_json, kualitas_peringatan, is_duplikat_hash, uploaded_by, created_at
      FROM bukti WHERE kegiatan_id = ${kegiatanId} ORDER BY kode_bukti ASC
    `,
    );
    return rows.map(mapBukti);
  }

  async getBukti(kegiatanId: string, buktiId: string): Promise<Bukti | null> {
    const rows = await this.exec(
      (q) => q`
      SELECT id, kegiatan_id, kode_bukti, storage_path, nama_file_asli, mime_type, ukuran_byte,
             file_sha256, nama_panitia, kontak_wa, email_panitia, catatan_pengunggah,
             status_ekstraksi, raw_ocr_json, kualitas_peringatan, is_duplikat_hash, uploaded_by, created_at
      FROM bukti WHERE id = ${buktiId} AND kegiatan_id = ${kegiatanId}
    `,
    );
    return rows.length > 0 ? mapBukti(rows[0]) : null;
  }

  async updateBuktiExtraction(buktiId: string, status: string, rawOCR?: unknown): Promise<void> {
    const rawStr = rawOCR !== undefined ? JSON.stringify(rawOCR) : null;
    await this.exec(
      (q) => q`
      UPDATE bukti
      SET status_ekstraksi = ${status}, raw_ocr_json = COALESCE(${rawStr}::jsonb, raw_ocr_json)
      WHERE id = ${buktiId}
    `,
    );
  }

  async deleteBukti(kegiatanId: string, buktiId: string): Promise<Bukti | null> {
    return await this.inTx(async (q) => {
      const rows = await q`
        SELECT id, kegiatan_id, kode_bukti, storage_path, nama_file_asli, mime_type, ukuran_byte,
               file_sha256, nama_panitia, kontak_wa, email_panitia, catatan_pengunggah,
               status_ekstraksi, raw_ocr_json, kualitas_peringatan, is_duplikat_hash, uploaded_by, created_at
        FROM bukti WHERE id = ${buktiId} AND kegiatan_id = ${kegiatanId}
      `;
      if (rows.length === 0) return null;
      await q`DELETE FROM bukti WHERE id = ${buktiId} AND kegiatan_id = ${kegiatanId}`;
      return mapBukti(rows[0]);
    });
  }

  // ============================================================
  // TRANSAKSI
  // ============================================================

  async createTransaksi(t: Partial<Transaksi> & { kegiatan_id: string; bukti_id: string; uraian: string; total_nominal: number }): Promise<Transaksi> {
    const kategori = VALID_KATEGORI.has(t.kategori ?? "") ? t.kategori! : "lainnya";
    const metode = VALID_METODE_PEMBAYARAN.has(t.metode_pembayaran ?? "")
      ? t.metode_pembayaran!
      : "lainnya";
    const qty = t.qty && t.qty > 0 ? t.qty : 1;
    const satuan = t.satuan || "paket";
    const itemsStr = JSON.stringify(t.line_items ?? []);
    const confStr = JSON.stringify(t.confidence ?? DEFAULT_CONF);

    const [row] = await this.exec(
      (q) => q`
      INSERT INTO transaksi (
        kegiatan_id, bukti_id, pos_rab_id, tanggal_transaksi, nama_merchant, uraian,
        kategori, metode_pembayaran, qty, satuan, harga_satuan, pajak, biaya_admin, diskon,
        total_nominal, line_items_json, ada_stempel_atau_ttd, kelengkapan_rincian_item,
        confidence_json, selisih_aritmetika, status_gerbang_1, status_cocok_rab,
        selisih_harga_satuan, skor_cocok_rab, alasan_cocok_rab, catatan_bendahara
      )
      VALUES (
        ${t.kegiatan_id}, ${t.bukti_id}, ${t.pos_rab_id ?? null}, ${t.tanggal_transaksi ?? null},
        ${t.nama_merchant ?? null}, ${t.uraian}, ${kategori}, ${metode}, ${qty}, ${satuan},
        ${Math.trunc(t.harga_satuan ?? t.total_nominal)}, ${Math.trunc(t.pajak ?? 0)},
        ${Math.trunc(t.biaya_admin ?? 0)}, ${Math.trunc(t.diskon ?? 0)}, ${Math.trunc(t.total_nominal)},
        ${itemsStr}::jsonb, ${t.ada_stempel_atau_ttd || "tidak_terlihat"},
        ${t.kelengkapan_rincian_item || "tidak_ada"}, ${confStr}::jsonb,
        ${Boolean(t.selisih_aritmetika)}, ${t.status_gerbang_1 || G1_MENUNGGU},
        ${t.status_cocok_rab || COCOK_BELUM}, ${Math.trunc(t.selisih_harga_satuan ?? 0)},
        ${t.skor_cocok_rab ?? null}, ${t.alasan_cocok_rab ?? null}, ${t.catatan_bendahara ?? null}
      )
      RETURNING id, kegiatan_id, bukti_id, pos_rab_id, tanggal_transaksi::text, nama_merchant, uraian,
                kategori, metode_pembayaran, qty::float8, satuan, harga_satuan, pajak, biaya_admin, diskon,
                total_nominal, line_items_json, ada_stempel_atau_ttd, kelengkapan_rincian_item,
                confidence_json, selisih_aritmetika, status_gerbang_1, status_cocok_rab,
                selisih_harga_satuan, skor_cocok_rab::float8, alasan_cocok_rab, catatan_bendahara, created_at, updated_at
    `,
    );
    return mapTransaksi(row);
  }

  async listTransaksi(kegiatanId: string): Promise<Transaksi[]> {
    const rows = await this.exec(
      (q) => q`
      SELECT t.id, t.kegiatan_id, t.bukti_id, b.kode_bukti, t.pos_rab_id, pr.kode_pos,
             t.tanggal_transaksi::text, t.nama_merchant, t.uraian,
             t.kategori, t.metode_pembayaran, t.qty::float8, t.satuan, t.harga_satuan,
             t.pajak, t.biaya_admin, t.diskon, t.total_nominal, t.line_items_json,
             t.ada_stempel_atau_ttd, t.kelengkapan_rincian_item, t.confidence_json,
             t.selisih_aritmetika, b.is_duplikat_hash, t.status_gerbang_1, t.status_cocok_rab,
             t.selisih_harga_satuan, t.skor_cocok_rab::float8, t.alasan_cocok_rab, t.catatan_bendahara,
             t.created_at, t.updated_at
      FROM transaksi t
      JOIN bukti b ON b.id = t.bukti_id
      LEFT JOIN pos_rab pr ON pr.id = t.pos_rab_id
      WHERE t.kegiatan_id = ${kegiatanId}
      ORDER BY b.kode_bukti ASC, t.created_at ASC
    `,
    );
    return rows.map(mapTransaksi);
  }

  async getTransaksi(kegiatanId: string, txId: string): Promise<Transaksi | null> {
    const list = await this.listTransaksi(kegiatanId);
    return list.find((t) => t.id === txId) ?? null;
  }

  async updateTransaksi(t: Transaksi): Promise<Transaksi | null> {
    const itemsStr = JSON.stringify(t.line_items ?? []);
    await this.exec(
      (q) => q`
      UPDATE transaksi
      SET pos_rab_id = ${t.pos_rab_id ?? null}, tanggal_transaksi = ${t.tanggal_transaksi ?? null},
          nama_merchant = ${t.nama_merchant ?? null}, uraian = ${t.uraian},
          kategori = ${t.kategori}, metode_pembayaran = ${t.metode_pembayaran},
          qty = ${t.qty}, satuan = ${t.satuan}, harga_satuan = ${Math.trunc(t.harga_satuan)},
          pajak = ${Math.trunc(t.pajak)}, biaya_admin = ${Math.trunc(t.biaya_admin)},
          diskon = ${Math.trunc(t.diskon)}, total_nominal = ${Math.trunc(t.total_nominal)},
          line_items_json = ${itemsStr}::jsonb, ada_stempel_atau_ttd = ${t.ada_stempel_atau_ttd},
          kelengkapan_rincian_item = ${t.kelengkapan_rincian_item}, selisih_aritmetika = ${t.selisih_aritmetika},
          status_gerbang_1 = ${t.status_gerbang_1}, status_cocok_rab = ${t.status_cocok_rab},
          selisih_harga_satuan = ${Math.trunc(t.selisih_harga_satuan)},
          skor_cocok_rab = ${t.skor_cocok_rab ?? null}, alasan_cocok_rab = ${t.alasan_cocok_rab ?? null},
          catatan_bendahara = ${t.catatan_bendahara ?? null}
      WHERE id = ${t.id} AND kegiatan_id = ${t.kegiatan_id}
    `,
    );
    return this.getTransaksi(t.kegiatan_id, t.id);
  }

  async deleteTransaksi(kegiatanId: string, txId: string): Promise<void> {
    await this.exec(
      (q) => q`DELETE FROM transaksi WHERE id = ${txId} AND kegiatan_id = ${kegiatanId}`,
    );
  }

  async countGate1Blockers(kegiatanId: string): Promise<{ unextracted: number; pendingTx: number }> {
    const [row] = await this.exec(
      (q) => q`
      SELECT
        (SELECT COUNT(*)::int FROM bukti b
         WHERE b.kegiatan_id = ${kegiatanId}
           AND b.status_ekstraksi IN ('uploaded', 'processing', 'failed')
           AND NOT EXISTS (SELECT 1 FROM transaksi t WHERE t.bukti_id = b.id)) AS unextracted,
        (SELECT COUNT(*)::int FROM transaksi t
         WHERE t.kegiatan_id = ${kegiatanId} AND t.status_gerbang_1 = 'menunggu') AS pending_tx
    `,
    );
    return { unextracted: toInt(row.unextracted), pendingTx: toInt(row.pending_tx) };
  }

  async countGate2Blockers(
    kegiatanId: string,
  ): Promise<{ kritisMenunggu: number; rabAmbigu: number }> {
    const [row] = await this.exec(
      (q) => q`
      SELECT
        (SELECT COUNT(*)::int FROM temuan
         WHERE kegiatan_id = ${kegiatanId} AND keparahan = 'kritis' AND status_gerbang_2 = 'menunggu') AS kritis_menunggu,
        (SELECT COUNT(*)::int FROM transaksi
         WHERE kegiatan_id = ${kegiatanId} AND status_gerbang_1 IN ('disetujui','dikoreksi') AND status_cocok_rab = 'ambigu') AS rab_ambigu
    `,
    );
    return { kritisMenunggu: toInt(row.kritis_menunggu), rabAmbigu: toInt(row.rab_ambigu) };
  }

  // ============================================================
  // TEMUAN & KLARIFIKASI
  // ============================================================

  async listTemuan(kegiatanId: string): Promise<Temuan[]> {
    const rows = await this.exec(
      (q) => q`
      SELECT tm.id, tm.kegiatan_id, tm.transaksi_id, b.kode_bukti, tm.kode_aturan, tm.keparahan,
             tm.penjelasan, tm.saran_tindak_lanjut, tm.perlu_klarifikasi, tm.status_gerbang_2,
             tm.alasan_keputusan, tm.decided_by, tm.decided_at, tm.created_at
      FROM temuan tm
      JOIN transaksi tx ON tx.id = tm.transaksi_id
      JOIN bukti b ON b.id = tx.bukti_id
      WHERE tm.kegiatan_id = ${kegiatanId}
      ORDER BY CASE tm.keparahan WHEN 'kritis' THEN 1 WHEN 'peringatan' THEN 2 ELSE 3 END, tm.created_at ASC
    `,
    );
    return rows.map(mapTemuan);
  }

  async createTemuan(tm: Omit<Temuan, "id" | "status_gerbang_2" | "created_at">): Promise<Temuan> {
    const [row] = await this.exec(
      (q) => q`
      INSERT INTO temuan (kegiatan_id, transaksi_id, kode_aturan, keparahan, penjelasan, saran_tindak_lanjut, perlu_klarifikasi, status_gerbang_2)
      VALUES (${tm.kegiatan_id}, ${tm.transaksi_id}, ${tm.kode_aturan}, ${tm.keparahan}, ${tm.penjelasan}, ${tm.saran_tindak_lanjut}, ${tm.perlu_klarifikasi}, 'menunggu')
      RETURNING id, kegiatan_id, transaksi_id, kode_aturan, keparahan, penjelasan, saran_tindak_lanjut,
                perlu_klarifikasi, status_gerbang_2, alasan_keputusan, decided_by, decided_at, created_at
    `,
    );
    return mapTemuan(row);
  }

  async decideTemuan(
    kegiatanId: string,
    temuanId: string,
    status: string,
    alasan: string | null,
    userId: string,
  ): Promise<Temuan | null> {
    const rows = await this.exec(
      (q) => q`
      UPDATE temuan
      SET status_gerbang_2 = ${status}, alasan_keputusan = ${alasan}, decided_by = ${userId}, decided_at = now()
      WHERE id = ${temuanId} AND kegiatan_id = ${kegiatanId}
      RETURNING id, kegiatan_id, transaksi_id, kode_aturan, keparahan, penjelasan, saran_tindak_lanjut,
                perlu_klarifikasi, status_gerbang_2, alasan_keputusan, decided_by, decided_at, created_at
    `,
    );
    return rows.length > 0 ? mapTemuan(rows[0]) : null;
  }

  async markTemuanResolved(temuanIds: string[]): Promise<void> {
    if (temuanIds.length === 0) return;
    await this.inTx(async (q) => {
      for (const id of temuanIds) {
        await q`UPDATE temuan SET status_gerbang_2 = 'dikoreksi' WHERE id = ${id}`;
      }
    });
  }

  async upsertKlarifikasi(kl: {
    kegiatan_id: string;
    temuan_id: string;
    subjek_email: string;
    draf_pesan: string;
    bukti_tambahan_diminta: string[];
  }): Promise<Klarifikasi> {
    const buktiStr = JSON.stringify(kl.bukti_tambahan_diminta ?? []);
    const [row] = await this.exec(
      (q) => q`
      INSERT INTO klarifikasi (kegiatan_id, temuan_id, subjek_email, draf_pesan, bukti_tambahan_diminta, status)
      VALUES (${kl.kegiatan_id}, ${kl.temuan_id}, ${kl.subjek_email}, ${kl.draf_pesan}, ${buktiStr}::jsonb, 'draft_terkunci')
      RETURNING id, kegiatan_id, temuan_id, subjek_email, draf_pesan, bukti_tambahan_diminta,
                status, sent_channel, sent_at, catatan_balasan, created_at, updated_at
    `,
    );
    return mapKlarifikasi(row);
  }

  async listKlarifikasi(kegiatanId: string): Promise<Klarifikasi[]> {
    const rows = await this.exec(
      (q) => q`
      SELECT kl.id, kl.kegiatan_id, kl.temuan_id, kl.subjek_email, kl.draf_pesan, kl.bukti_tambahan_diminta,
             kl.status, kl.sent_channel, kl.sent_at, kl.catatan_balasan,
             b.kontak_wa, b.email_panitia, b.nama_panitia, kl.created_at, kl.updated_at
      FROM klarifikasi kl
      JOIN temuan tm ON tm.id = kl.temuan_id
      JOIN transaksi tx ON tx.id = tm.transaksi_id
      JOIN bukti b ON b.id = tx.bukti_id
      WHERE kl.kegiatan_id = ${kegiatanId}
      ORDER BY kl.created_at ASC
    `,
    );
    return rows.map(mapKlarifikasi);
  }

  async unlockKlarifikasiForKegiatan(kegiatanId: string): Promise<void> {
    await this.exec(
      (q) => q`
      UPDATE klarifikasi kl
      SET status = 'siap_kirim'
      FROM temuan tm
      WHERE kl.temuan_id = tm.id
        AND kl.kegiatan_id = ${kegiatanId}
        AND kl.status = 'draft_terkunci'
        AND tm.status_gerbang_2 = 'diterima'
    `,
    );
  }

  async updateKlarifikasiStatus(
    kegiatanId: string,
    klarifikasiId: string,
    status: string,
    channel: string | null,
    catatan: string | null,
  ): Promise<Klarifikasi | null> {
    const sentAt = status === KLARIFIKASI_TERKIRIM ? new Date() : null;
    const rows = await this.exec(
      (q) => q`
      UPDATE klarifikasi
      SET status = ${status},
          sent_channel = COALESCE(${channel}, sent_channel),
          sent_at = COALESCE(${sentAt}, sent_at),
          catatan_balasan = COALESCE(${catatan}, catatan_balasan)
      WHERE id = ${klarifikasiId} AND kegiatan_id = ${kegiatanId}
      RETURNING id, kegiatan_id, temuan_id, subjek_email, draf_pesan, bukti_tambahan_diminta,
                status, sent_channel, sent_at, catatan_balasan, created_at, updated_at
    `,
    );
    return rows.length > 0 ? mapKlarifikasi(rows[0]) : null;
  }

  // ============================================================
  // SESI AGEN, EKSEKUSI TOOL, DOKUMEN, JEJAK AUDIT
  // ============================================================

  async countRecentAgentRuns(kegiatanId: string, withinMinutes = 60): Promise<number> {
    const cutoff = new Date(Date.now() - withinMinutes * 60 * 1000);
    const [row] = await this.exec(
      (q) => q`
      SELECT COUNT(*)::int AS n FROM sesi_agen
      WHERE kegiatan_id = ${kegiatanId} AND created_at >= ${cutoff}
    `,
    );
    return toInt(row.n);
  }

  async createSesiAgen(s: Omit<SesiAgen, "id" | "created_at" | "updated_at">): Promise<SesiAgen> {
    const [row] = await this.exec(
      (q) => q`
      INSERT INTO sesi_agen (kegiatan_id, instruksi_pengguna, idempotency_key, status, tahap_aktif, progres_selesai, progres_total, started_by)
      VALUES (${s.kegiatan_id}, ${s.instruksi_pengguna}, ${s.idempotency_key ?? null}, ${s.status}, ${s.tahap_aktif ?? null}, ${s.progres_selesai}, ${s.progres_total}, ${s.started_by})
      RETURNING id, kegiatan_id, instruksi_pengguna, idempotency_key, status, tahap_aktif,
                progres_selesai, progres_total, error_message, started_by, created_at, updated_at
    `,
    );
    return mapSesiAgen(row);
  }

  async getSesiAgenByIdempotency(key: string): Promise<SesiAgen | null> {
    const rows = await this.exec(
      (q) => q`
      SELECT id, kegiatan_id, instruksi_pengguna, idempotency_key, status, tahap_aktif,
             progres_selesai, progres_total, error_message, started_by, created_at, updated_at
      FROM sesi_agen WHERE idempotency_key = ${key}
    `,
    );
    return rows.length > 0 ? mapSesiAgen(rows[0]) : null;
  }

  async getSesiAgen(runId: string): Promise<SesiAgen | null> {
    const rows = await this.exec(
      (q) => q`
      SELECT id, kegiatan_id, instruksi_pengguna, idempotency_key, status, tahap_aktif,
             progres_selesai, progres_total, error_message, started_by, created_at, updated_at
      FROM sesi_agen WHERE id = ${runId}
    `,
    );
    return rows.length > 0 ? mapSesiAgen(rows[0]) : null;
  }

  async updateSesiAgenProgress(
    runId: string,
    status: string,
    tahap: string,
    selesai: number,
    total: number,
    errMsg: string | null,
  ): Promise<void> {
    await this.exec(
      (q) => q`
      UPDATE sesi_agen
      SET status = ${status}, tahap_aktif = ${tahap}, progres_selesai = ${selesai},
          progres_total = ${total}, error_message = ${errMsg}
      WHERE id = ${runId}
    `,
    );
  }

  async createEksekusiTool(e: Omit<EksekusiTool, "id" | "created_at">): Promise<EksekusiTool> {
    const inStr = e.input_ringkas !== undefined ? JSON.stringify(e.input_ringkas) : null;
    const outStr = e.output_ringkas !== undefined ? JSON.stringify(e.output_ringkas) : null;
    const [row] = await this.exec(
      (q) => q`
      INSERT INTO eksekusi_tool (sesi_agen_id, kegiatan_id, nama_tool, provider_model, status, durasi_ms, input_ringkas, output_ringkas, error_detail)
      VALUES (${e.sesi_agen_id}, ${e.kegiatan_id}, ${e.nama_tool}, ${e.provider_model ?? null}, ${e.status}, ${e.durasi_ms ?? null}, ${inStr}::jsonb, ${outStr}::jsonb, ${e.error_detail ?? null})
      RETURNING id, sesi_agen_id, kegiatan_id, nama_tool, provider_model, status, durasi_ms, input_ringkas, output_ringkas, error_detail, created_at
    `,
    );
    return mapEksekusiTool(row);
  }

  async listEksekusiToolBySesi(runId: string): Promise<EksekusiTool[]> {
    const rows = await this.exec(
      (q) => q`
      SELECT id, sesi_agen_id, kegiatan_id, nama_tool, provider_model, status, durasi_ms, input_ringkas, output_ringkas, error_detail, created_at
      FROM eksekusi_tool WHERE sesi_agen_id = ${runId} ORDER BY created_at ASC
    `,
    );
    return rows.map(mapEksekusiTool);
  }

  async nextDokumenVersi(kegiatanId: string, jenis: string): Promise<number> {
    const [row] = await this.exec(
      (q) => q`
      SELECT COALESCE(MAX(versi), 0)::int AS max_v FROM dokumen
      WHERE kegiatan_id = ${kegiatanId} AND jenis = ${jenis}
    `,
    );
    return toInt(row.max_v) + 1;
  }

  async supersedeDraftDokumen(kegiatanId: string, jenis: string): Promise<void> {
    await this.exec(
      (q) => q`
      UPDATE dokumen SET status = 'superseded'
      WHERE kegiatan_id = ${kegiatanId} AND jenis = ${jenis} AND status = 'draft'
    `,
    );
  }

  async createDokumen(d: Omit<Dokumen, "id" | "status" | "created_at">): Promise<Dokumen> {
    const [row] = await this.exec(
      (q) => q`
      INSERT INTO dokumen (kegiatan_id, jenis, versi, status, storage_path, ukuran_byte, catatan_revisi, checksum_sha256)
      VALUES (${d.kegiatan_id}, ${d.jenis}, ${d.versi}, 'draft', ${d.storage_path}, ${Math.trunc(d.ukuran_byte)}, ${d.catatan_revisi ?? null}, ${d.checksum_sha256})
      RETURNING id, kegiatan_id, jenis, versi, status, storage_path, ukuran_byte, catatan_revisi, checksum_sha256, approved_by, approved_at, created_at
    `,
    );
    return mapDokumen(row);
  }

  async listDokumen(kegiatanId: string): Promise<Dokumen[]> {
    const rows = await this.exec(
      (q) => q`
      SELECT id, kegiatan_id, jenis, versi, status, storage_path, ukuran_byte, catatan_revisi, checksum_sha256, approved_by, approved_at, created_at
      FROM dokumen WHERE kegiatan_id = ${kegiatanId} ORDER BY versi DESC, jenis ASC
    `,
    );
    return rows.map(mapDokumen);
  }

  async getDokumen(kegiatanId: string, docId: string): Promise<Dokumen | null> {
    const rows = await this.exec(
      (q) => q`
      SELECT id, kegiatan_id, jenis, versi, status, storage_path, ukuran_byte, catatan_revisi, checksum_sha256, approved_by, approved_at, created_at
      FROM dokumen WHERE id = ${docId} AND kegiatan_id = ${kegiatanId}
    `,
    );
    return rows.length > 0 ? mapDokumen(rows[0]) : null;
  }

  async finalizeDokumen(kegiatanId: string, userId: string): Promise<number> {
    const res = await this.exec(
      (q) => q`
      UPDATE dokumen
      SET status = 'final', approved_by = ${userId}, approved_at = now()
      WHERE kegiatan_id = ${kegiatanId} AND status = 'draft'
    `,
    );
    return res.count;
  }

  /** Append-only (SEC-14): tidak ada fungsi UPDATE/DELETE untuk jejak_audit. */
  async appendAuditLog(a: JejakAudit): Promise<void> {
    const diffStr = a.payload_diff !== undefined ? JSON.stringify(a.payload_diff) : null;
    await this.exec(
      (q) => q`
      INSERT INTO jejak_audit (kegiatan_id, aktor_tipe, aktor_id, aktor_label, kategori, aksi, ringkasan, payload_diff)
      VALUES (${a.kegiatan_id}, ${a.aktor_tipe}, ${a.aktor_id ?? null}, ${a.aktor_label}, ${a.kategori}, ${a.aksi}, ${a.ringkasan}, ${diffStr}::jsonb)
    `,
    );
  }

  async listAuditLogs(
    kegiatanId: string,
    aktorTipe = "",
    kategori = "",
    search = "",
  ): Promise<JejakAudit[]> {
    const rows = await this.exec(
      (q) => q`
      SELECT id, kegiatan_id, aktor_tipe, aktor_id, aktor_label, kategori, aksi, ringkasan, payload_diff, created_at
      FROM jejak_audit
      WHERE kegiatan_id = ${kegiatanId}
        AND (${aktorTipe} = '' OR aktor_tipe = ${aktorTipe})
        AND (${kategori} = '' OR kategori = ${kategori})
        AND (${search} = '' OR ringkasan ILIKE '%' || ${search} || '%' OR aksi ILIKE '%' || ${search} || '%')
      ORDER BY created_at DESC
    `,
    );
    return rows.map(mapAudit);
  }
}
