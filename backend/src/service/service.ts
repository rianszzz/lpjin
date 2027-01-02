import { randomUUID } from "node:crypto";
import { buildHTMLPreview } from "../docgen/docx";
import {
  errActivityFinalized,
  errAmbiguousRAB,
  errBadRequest,
  errForbiddenRole,
  errGateLocked,
  errIdempotencyConflict,
  errInternal,
  errNotFound,
  errQuotaExceeded,
  errRateLimited,
  errReasonRequired,
  errUnresolvedCritical,
} from "../domain/errors";
import {
  COCOK_DI_LUAR_POS,
  COCOK_SESUAI,
  DOK_FINAL,
  EKSTRAKSI_EXTRACTED,
  EKSTRAKSI_UPLOADED,
  G1_DIKOREKSI,
  G1_DISETUJUI,
  G2_DIKOREKSI,
  G2_DITERIMA,
  G2_DITOLAK,
  PERAN_BENDAHARA,
  PERAN_PENINJAU,
  SESI_QUEUED,
  STATUS_ANALYZING,
  STATUS_DRAFT,
  STATUS_EXTRACTING,
  STATUS_FINALIZED,
  STATUS_GATE1_PENDING,
  STATUS_GATE2_PENDING,
  STATUS_GATE3_PENDING,
  STATUS_GENERATING_DOCS,
  VALID_KATEGORI,
  VALID_METODE_PEMBAYARAN,
  type AturanBukti,
  type Bukti,
  type Dokumen,
  type JejakAudit,
  type Kegiatan,
  type Klarifikasi,
  type Organisasi,
  type PosRAB,
  type SesiAgen,
  type Temuan,
  type Transaksi,
  type UserContext,
} from "../domain/models";
import type { Orchestrator } from "../orchestrator/orchestrator";
import { runWithAuthContext, type PostgresRepo } from "../repo/postgres";
import {
  BUCKET_BUKTI_TRANSAKSI,
  BUCKET_DOKUMEN_LPJ,
  SIGNED_URL_TTL_SECONDS,
  type StorageClient,
} from "../repo/storage";
import {
  checkReceiptArithmetic,
  eligibleForBatchCleanApproval,
  validateSplitInvariant,
} from "../rules/arithmetic";
import { normalizeWhatsApp, validateReceiptFile } from "../rules/fileValidator";
import { parseRABFile } from "../rules/rabParser";
import {
  assertUUID,
  formatRupiah,
  sanitizeOptionalPlainText,
  sanitizePlainText,
} from "../rules/sanitize";

export interface UploadBuktiMeta {
  namaPanitia: string;
  kontakWA: string;
  emailPanitia: string;
  catatanPengunggah: string;
  kualitasPeringatan: string;
}

export interface Gate2TemuanDecision {
  temuan_id: string;
  keputusan: string;
  alasan?: string;
}

const EMAIL_RE = /^[^\s@,;<>()[\]\\]+@[^\s@,;<>()[\]\\]+\.[^\s@,;<>()[\]\\]{2,}$/;
const VALID_G1_STATUS = new Set(["menunggu", "disetujui", "dikoreksi", "ditolak"]);
const VALID_KLARIFIKASI_STATUS = new Set([
  "draft_terkunci",
  "siap_kirim",
  "terkirim",
  "selesai_terklarifikasi",
  "dilewati",
]);
const VALID_KLARIFIKASI_CHANNEL = new Set(["copy", "whatsapp", "email"]);

function sanitizeLineItems(items: Transaksi["line_items"]): Transaksi["line_items"] {
  if (!Array.isArray(items)) {
    throw errBadRequest("Format line_items tidak valid.");
  }
  return items.map((it) => ({
    ...it,
    nama: sanitizePlainText(it.nama ?? "", "Nama item transaksi", 200),
    satuan: sanitizePlainText(it.satuan ?? "", "Satuan item transaksi", 50) || "pcs",
  }));
}

export class Service {
  constructor(
    private readonly repo: PostgresRepo,
    private readonly storage: StorageClient,
    private readonly orch: Orchestrator,
  ) {}

  private async assertValidPosRabIds(
    kegiatanId: string,
    posRabIds: Array<string | null | undefined>,
  ): Promise<void> {
    const ids = posRabIds.filter((id): id is string => Boolean(id && id.trim()));
    if (ids.length === 0) return;
    const valid = new Set((await this.repo.listPosRABWithRealisasi(kegiatanId)).map((p) => p.id));
    for (const id of ids) {
      if (!valid.has(id)) {
        throw errBadRequest("Pos RAB tidak valid untuk kegiatan ini.");
      }
    }
  }

  async ping(): Promise<void> {
    await this.repo.ping();
  }

  /** Anti-enumeration: non-anggota menerima 404 NOT_FOUND (SEC-02 / SEC-03). */
  async authorizeKegiatan(
    userId: string,
    kegiatanId: string,
    requireBendahara: boolean,
  ): Promise<{ kegiatan: Kegiatan; peran: string }> {
    return runWithAuthContext(userId, async () => {
      const { peran } = await this.repo.getUserRoleForKegiatan(kegiatanId, userId);
      if (!peran) {
        throw errNotFound("Kegiatan tidak ditemukan.");
      }
      if (requireBendahara && peran !== PERAN_BENDAHARA) {
        throw errForbiddenRole("Aksi ini hanya diperbolehkan untuk peran Bendahara.");
      }
      const keg = await this.repo.getKegiatan(kegiatanId);
      if (!keg) {
        throw errNotFound("Kegiatan tidak ditemukan.");
      }
      return { kegiatan: keg, peran };
    });
  }

  private ensureNotFinalized(keg: Kegiatan): void {
    if (keg.status === STATUS_FINALIZED) {
      throw errActivityFinalized();
    }
  }

  // ============================================================
  // PROFIL, ORGANISASI, KEGIATAN, ATURAN
  // ============================================================

  async getMe(u: UserContext) {
    return runWithAuthContext(u.userId, async () => {
      const orgs = await this.repo.listOrganisasiByUser(u.userId);
      return {
        user: { UserID: u.userId, Email: u.email, Nama: u.nama },
        organisasi: orgs,
      };
    });
  }

  async createOrganisasi(
    u: UserContext,
    nama: string,
    singkatan: string | null,
    institusi: string,
  ): Promise<Organisasi> {
    const cleanNama = sanitizePlainText(nama ?? "", "Nama organisasi", 200);
    if (!cleanNama) throw errBadRequest("Nama organisasi wajib diisi.");
    const cleanSingkatan = sanitizeOptionalPlainText(singkatan, "Singkatan", 50);
    const cleanInstitusi = sanitizePlainText(institusi ?? "", "Institusi", 200);
    return runWithAuthContext(u.userId, () =>
      this.repo.createOrganisasi(u, cleanNama, cleanSingkatan, cleanInstitusi),
    );
  }

  async getOrganisasi(userId: string, orgId: string): Promise<Organisasi> {
    return runWithAuthContext(userId, async () => {
      const peran = await this.repo.getUserRoleInOrg(orgId, userId);
      if (!peran) throw errNotFound("Organisasi tidak ditemukan.");
      const org = await this.repo.getOrganisasi(orgId);
      if (!org) throw errNotFound("Organisasi tidak ditemukan.");
      return { ...org, peran };
    });
  }

  async createKegiatan(u: UserContext, k: Partial<Kegiatan>): Promise<Kegiatan> {
    if (!k.organisasi_id) throw errBadRequest("organisasi_id wajib diisi.");
    const orgId = assertUUID(k.organisasi_id, "organisasi_id");
    return runWithAuthContext(u.userId, async () => {
      const peran = await this.repo.getUserRoleInOrg(orgId, u.userId);
      if (!peran) throw errNotFound("Organisasi tidak ditemukan.");
      if (peran !== PERAN_BENDAHARA) {
        throw errForbiddenRole("Hanya Bendahara yang dapat membuat kegiatan.");
      }
      const cleanNama = sanitizePlainText(k.nama ?? "", "Nama kegiatan", 200);
      const cleanMulai = sanitizePlainText(k.tanggal_mulai ?? "", "Tanggal mulai", 30);
      const cleanSelesai = sanitizePlainText(k.tanggal_selesai ?? "", "Tanggal selesai", 30);
      if (!cleanNama || !cleanMulai || !cleanSelesai) {
        throw errBadRequest("Nama kegiatan, tanggal mulai, dan tanggal selesai wajib diisi.");
      }
      const cleanDeskripsi = sanitizeOptionalPlainText(k.deskripsi, "Deskripsi kegiatan", 2000);
      const cleanKetua = sanitizeOptionalPlainText(k.nama_ketua, "Nama ketua", 200);
      const cleanBendahara = sanitizeOptionalPlainText(k.nama_bendahara, "Nama bendahara", 200);
      const cleanPembina = sanitizeOptionalPlainText(k.nama_pembina, "Nama pembina", 200);
      const pagu = Math.trunc(k.pagu_dana ?? 0);
      if (!Number.isFinite(pagu) || pagu < 0) throw errBadRequest("Pagu dana tidak boleh negatif.");
      if (
        k.kuota_bukti !== undefined &&
        (!Number.isFinite(k.kuota_bukti) ||
          Math.trunc(k.kuota_bukti) < 1 ||
          Math.trunc(k.kuota_bukti) > 200)
      ) {
        throw errBadRequest("Kuota bukti harus di antara 1 sampai 200.");
      }

      const created = await this.repo.createKegiatan({
        ...k,
        organisasi_id: orgId,
        nama: cleanNama,
        deskripsi: cleanDeskripsi,
        tanggal_mulai: cleanMulai,
        tanggal_selesai: cleanSelesai,
        nama_ketua: cleanKetua,
        nama_bendahara: cleanBendahara,
        nama_pembina: cleanPembina,
        pagu_dana: pagu,
        created_by: u.userId,
      });
      await this.repo.appendAuditLog({
        kegiatan_id: created.id,
        aktor_tipe: PERAN_BENDAHARA,
        aktor_id: u.userId,
        aktor_label: u.nama,
        kategori: "aturan",
        aksi: "create_kegiatan",
        ringkasan: `Membuat kegiatan '${created.nama}' dengan pagu ${formatRupiah(created.pagu_dana)}.`,
      });
      return created;
    });
  }

  async listKegiatan(userId: string, orgId?: string): Promise<Kegiatan[]> {
    return runWithAuthContext(userId, () => this.repo.listKegiatanByUser(userId, orgId));
  }

  async getKegiatan(userId: string, kegiatanId: string) {
    return runWithAuthContext(userId, async () => {
      const { kegiatan, peran } = await this.authorizeKegiatan(userId, kegiatanId, false);
      const aturan = await this.repo.getAturanBukti(kegiatanId);
      return { kegiatan, peran, aturan_bukti: aturan };
    });
  }

  async updateKegiatan(
    u: UserContext,
    kegiatanId: string,
    patch: Partial<Kegiatan>,
  ): Promise<Kegiatan> {
    return runWithAuthContext(u.userId, async () => {
      const { kegiatan: keg } = await this.authorizeKegiatan(u.userId, kegiatanId, true);
      this.ensureNotFinalized(keg);
      const cleanNama =
        patch.nama !== undefined
          ? sanitizePlainText(patch.nama, "Nama kegiatan", 200) || keg.nama
          : keg.nama;
      const cleanDeskripsi =
        patch.deskripsi !== undefined
          ? sanitizeOptionalPlainText(patch.deskripsi, "Deskripsi kegiatan", 2000)
          : keg.deskripsi;
      const cleanMulai =
        patch.tanggal_mulai !== undefined
          ? sanitizePlainText(patch.tanggal_mulai, "Tanggal mulai", 30) || keg.tanggal_mulai
          : keg.tanggal_mulai;
      const cleanSelesai =
        patch.tanggal_selesai !== undefined
          ? sanitizePlainText(patch.tanggal_selesai, "Tanggal selesai", 30) || keg.tanggal_selesai
          : keg.tanggal_selesai;
      const cleanKetua =
        patch.nama_ketua !== undefined
          ? sanitizeOptionalPlainText(patch.nama_ketua, "Nama ketua", 200)
          : keg.nama_ketua;
      const cleanBendahara =
        patch.nama_bendahara !== undefined
          ? sanitizeOptionalPlainText(patch.nama_bendahara, "Nama bendahara", 200)
          : keg.nama_bendahara;
      const cleanPembina =
        patch.nama_pembina !== undefined
          ? sanitizeOptionalPlainText(patch.nama_pembina, "Nama pembina", 200)
          : keg.nama_pembina;

      if (
        patch.pagu_dana !== undefined &&
        (!Number.isFinite(patch.pagu_dana) || Math.trunc(patch.pagu_dana) < 0)
      ) {
        throw errBadRequest("Pagu dana tidak boleh negatif.");
      }
      if (
        patch.kuota_bukti !== undefined &&
        (!Number.isFinite(patch.kuota_bukti) ||
          Math.trunc(patch.kuota_bukti) < 1 ||
          Math.trunc(patch.kuota_bukti) > 200)
      ) {
        throw errBadRequest("Kuota bukti harus di antara 1 sampai 200.");
      }
      const merged: Kegiatan = {
        ...keg,
        nama: cleanNama,
        deskripsi: cleanDeskripsi,
        tanggal_mulai: cleanMulai,
        tanggal_selesai: cleanSelesai,
        pagu_dana: patch.pagu_dana !== undefined ? Math.trunc(patch.pagu_dana) : keg.pagu_dana,
        nama_ketua: cleanKetua,
        nama_bendahara: cleanBendahara,
        nama_pembina: cleanPembina,
        kuota_bukti:
          patch.kuota_bukti !== undefined ? Math.trunc(patch.kuota_bukti) : keg.kuota_bukti,
      };
      return this.repo.updateKegiatan(merged);
    });
  }

  async getAturanBukti(userId: string, kegiatanId: string): Promise<AturanBukti> {
    return runWithAuthContext(userId, async () => {
      await this.authorizeKegiatan(userId, kegiatanId, false);
      const a = await this.repo.getAturanBukti(kegiatanId);
      if (!a) throw errNotFound("Aturan bukti tidak ditemukan.");
      return a;
    });
  }

  async updateAturanBukti(
    u: UserContext,
    kegiatanId: string,
    input: Partial<AturanBukti>,
  ): Promise<AturanBukti> {
    return runWithAuthContext(u.userId, async () => {
      const { kegiatan: keg } = await this.authorizeKegiatan(u.userId, kegiatanId, true);
      this.ensureNotFinalized(keg);
      const existing = await this.repo.getAturanBukti(kegiatanId);
      const perluUlang =
        keg.status === STATUS_GATE2_PENDING || keg.status === STATUS_GATE3_PENDING
          ? true
          : Boolean(input.perlu_periksa_ulang);

      const updated = await this.repo.upsertAturanBukti({
        kegiatan_id: kegiatanId,
        toleransi_hari_pra: input.toleransi_hari_pra ?? existing?.toleransi_hari_pra ?? 7,
        toleransi_hari_pasca: input.toleransi_hari_pasca ?? existing?.toleransi_hari_pasca ?? 3,
        ambang_wajib_stempel_ttd:
          input.ambang_wajib_stempel_ttd ?? existing?.ambang_wajib_stempel_ttd ?? 200000,
        ambang_wajib_rincian_qris:
          input.ambang_wajib_rincian_qris ?? existing?.ambang_wajib_rincian_qris ?? 50000,
        toleransi_selisih_harga_persen:
          input.toleransi_selisih_harga_persen ?? existing?.toleransi_selisih_harga_persen ?? 10,
        maks_biaya_admin: input.maks_biaya_admin ?? existing?.maks_biaya_admin ?? 10000,
        perlu_periksa_ulang: perluUlang,
        updated_at: new Date().toISOString(),
      });
      await this.repo.appendAuditLog({
        kegiatan_id: kegiatanId,
        aktor_tipe: PERAN_BENDAHARA,
        aktor_id: u.userId,
        aktor_label: u.nama,
        kategori: "aturan",
        aksi: "update_aturan_bukti",
        ringkasan: "Memperbarui konfigurasi aturan bukti kegiatan.",
        payload_diff: updated,
      });
      return updated;
    });
  }

  // ============================================================
  // POS RAB
  // ============================================================

  async listPosRAB(userId: string, kegiatanId: string): Promise<PosRAB[]> {
    return runWithAuthContext(userId, async () => {
      await this.authorizeKegiatan(userId, kegiatanId, false);
      return this.repo.listPosRABWithRealisasi(kegiatanId);
    });
  }

  async importRAB(u: UserContext, kegiatanId: string, filename: string, raw: Uint8Array) {
    return runWithAuthContext(u.userId, async () => {
      const { kegiatan: keg } = await this.authorizeKegiatan(u.userId, kegiatanId, true);
      this.ensureNotFinalized(keg);
      const cleanFilename = sanitizePlainText(filename, "Nama berkas", 255);
      const parsed = await parseRABFile(cleanFilename, raw);
      const saved = await this.repo.replacePosRABAtomic(
        kegiatanId,
        parsed.rows.map((r) => ({
          kegiatan_id: kegiatanId,
          kode_pos: sanitizePlainText(r.kode_pos, "Kode pos", 50),
          nama_pos: sanitizePlainText(r.nama_pos, "Nama pos", 200),
          kategori: r.kategori,
          qty: r.qty,
          satuan: sanitizePlainText(r.satuan, "Satuan", 50) || "pcs",
          harga_satuan: r.harga_satuan,
          catatan: sanitizeOptionalPlainText(r.catatan, "Catatan pos RAB", 2000),
        })),
      );
      await this.repo.appendAuditLog({
        kegiatan_id: kegiatanId,
        aktor_tipe: PERAN_BENDAHARA,
        aktor_id: u.userId,
        aktor_label: u.nama,
        kategori: "koreksi",
        aksi: "import_rab",
        ringkasan: `Mengimpor ${saved.length} pos RAB dari berkas ${cleanFilename}.`,
      });
      return { pos_rab: saved, warnings: parsed.warnings };
    });
  }

  async createPosRAB(u: UserContext, kegiatanId: string, item: Partial<PosRAB>): Promise<PosRAB> {
    return runWithAuthContext(u.userId, async () => {
      const { kegiatan: keg } = await this.authorizeKegiatan(u.userId, kegiatanId, true);
      this.ensureNotFinalized(keg);
      const cleanKode = sanitizeOptionalPlainText(item.kode_pos, "Kode pos", 50);
      const cleanNamaPos = sanitizePlainText(item.nama_pos ?? "", "Nama pos", 200);
      const cleanSatuan = sanitizeOptionalPlainText(item.satuan, "Satuan", 50) || "pcs";
      const cleanCatatan = sanitizeOptionalPlainText(item.catatan, "Catatan pos RAB", 2000);
      if (
        !cleanNamaPos ||
        !item.qty ||
        item.qty <= 0 ||
        !item.harga_satuan ||
        item.harga_satuan <= 0 ||
        !VALID_KATEGORI.has(item.kategori ?? "")
      ) {
        throw errBadRequest(
          "Data Pos RAB tidak valid (nama_pos, kategori, qty > 0, harga_satuan > 0 wajib diisi).",
        );
      }
      let kodePos = (cleanKode ?? "").toUpperCase();
      if (!kodePos) {
        const existing = await this.repo.listPosRABWithRealisasi(kegiatanId);
        kodePos = `POS-${String(existing.length + 1).padStart(2, "0")}`;
      }
      return this.repo.createPosRAB({
        kegiatan_id: kegiatanId,
        kode_pos: kodePos,
        nama_pos: cleanNamaPos,
        kategori: item.kategori!,
        qty: item.qty,
        satuan: cleanSatuan,
        harga_satuan: Math.trunc(item.harga_satuan),
        catatan: cleanCatatan,
      });
    });
  }

  async updatePosRAB(
    u: UserContext,
    kegiatanId: string,
    posId: string,
    item: Partial<PosRAB>,
  ): Promise<PosRAB> {
    return runWithAuthContext(u.userId, async () => {
      const { kegiatan: keg } = await this.authorizeKegiatan(u.userId, kegiatanId, true);
      this.ensureNotFinalized(keg);
      const cleanKode =
        item.kode_pos !== undefined
          ? sanitizeOptionalPlainText(item.kode_pos, "Kode pos", 50)
          : undefined;
      const cleanNamaPos =
        item.nama_pos !== undefined
          ? sanitizePlainText(item.nama_pos, "Nama pos", 200)
          : undefined;
      const cleanSatuan =
        item.satuan !== undefined
          ? sanitizeOptionalPlainText(item.satuan, "Satuan", 50)
          : undefined;
      const cleanCatatan =
        item.catatan !== undefined
          ? sanitizeOptionalPlainText(item.catatan, "Catatan pos RAB", 2000)
          : undefined;
      const list = await this.repo.listPosRABWithRealisasi(kegiatanId);
      const prev = list.find((p) => p.id === posId);
      if (!prev) throw errNotFound("Pos RAB tidak ditemukan.");

      const updated = await this.repo.updatePosRAB({
        ...prev,
        kode_pos: cleanKode || prev.kode_pos,
        nama_pos: cleanNamaPos || prev.nama_pos,
        kategori: VALID_KATEGORI.has(item.kategori ?? "") ? item.kategori! : prev.kategori,
        qty: item.qty && item.qty > 0 ? item.qty : prev.qty,
        satuan: cleanSatuan || prev.satuan,
        harga_satuan:
          item.harga_satuan && item.harga_satuan > 0
            ? Math.trunc(item.harga_satuan)
            : prev.harga_satuan,
        catatan: cleanCatatan !== undefined ? cleanCatatan : prev.catatan,
      });
      if (!updated) throw errNotFound("Pos RAB tidak ditemukan.");
      return updated;
    });
  }

  async deletePosRAB(u: UserContext, kegiatanId: string, posId: string): Promise<void> {
    return runWithAuthContext(u.userId, async () => {
      const { kegiatan: keg } = await this.authorizeKegiatan(u.userId, kegiatanId, true);
      this.ensureNotFinalized(keg);
      const ok = await this.repo.deletePosRAB(kegiatanId, posId);
      if (!ok) throw errNotFound("Pos RAB tidak ditemukan.");
    });
  }

  // ============================================================
  // BUKTI TRANSAKSI
  // ============================================================

  async uploadBukti(
    u: UserContext,
    kegiatanId: string,
    origName: string,
    data: Uint8Array,
    meta: UploadBuktiMeta,
  ): Promise<Bukti> {
    return runWithAuthContext(u.userId, async () => {
      const { kegiatan: keg } = await this.authorizeKegiatan(u.userId, kegiatanId, true);
      this.ensureNotFinalized(keg);

      const activeCount = await this.repo.countActiveBukti(kegiatanId);
      if (activeCount >= keg.kuota_bukti) {
        throw errQuotaExceeded(
          `Kuota bukti tercapai (${activeCount}/${keg.kuota_bukti}). Hapus bukti yang tidak diperlukan terlebih dahulu.`,
        );
      }

      const validated = validateReceiptFile(data);

      const cleanOrigName = sanitizePlainText(origName, "Nama berkas", 255);
      const cleanNamaPanitia = sanitizeOptionalPlainText(meta.namaPanitia, "Nama panitia", 200);
      const cleanKontakWA = sanitizePlainText(meta.kontakWA ?? "", "Kontak WhatsApp", 40);
      const cleanEmailRaw = sanitizePlainText(meta.emailPanitia ?? "", "Email panitia", 200);
      const cleanCatatanPengunggah = sanitizeOptionalPlainText(
        meta.catatanPengunggah,
        "Catatan pengunggah",
        2000,
      );
      const cleanKualitasPeringatan = sanitizeOptionalPlainText(
        meta.kualitasPeringatan,
        "Peringatan kualitas",
        500,
      );

      let waPtr: string | null = null;
      if (cleanKontakWA) {
        try {
          waPtr = normalizeWhatsApp(cleanKontakWA);
        } catch (e) {
          throw errBadRequest(e instanceof Error ? e.message : "Nomor WhatsApp tidak valid.");
        }
      }

      let emailPtr: string | null = null;
      if (cleanEmailRaw) {
        if (!EMAIL_RE.test(cleanEmailRaw)) {
          throw errBadRequest("Format email panitia tidak valid.");
        }
        emailPtr = cleanEmailRaw;
      }

      const isDup = await this.repo.hasBuktiHash(kegiatanId, validated.sha256);
      const kodeBukti = await this.repo.nextKodeBukti(kegiatanId);
      const objectPath = `${keg.organisasi_id}/${keg.id}/${randomUUID()}${validated.ext}`;

      try {
        await this.storage.upload(BUCKET_BUKTI_TRANSAKSI, objectPath, validated.mimeType, data);
      } catch {
        throw errInternal("Gagal menyimpan berkas bukti ke private storage.");
      }

      return this.repo.createBukti({
        kegiatan_id: kegiatanId,
        kode_bukti: kodeBukti,
        storage_path: objectPath,
        nama_file_asli: cleanOrigName,
        mime_type: validated.mimeType,
        ukuran_byte: data.length,
        file_sha256: validated.sha256,
        nama_panitia: cleanNamaPanitia,
        kontak_wa: waPtr,
        email_panitia: emailPtr,
        catatan_pengunggah: cleanCatatanPengunggah,
        kualitas_peringatan: cleanKualitasPeringatan,
        is_duplikat_hash: isDup,
        uploaded_by: u.userId,
      });
    });
  }

  async listBukti(userId: string, kegiatanId: string): Promise<Bukti[]> {
    return runWithAuthContext(userId, async () => {
      await this.authorizeKegiatan(userId, kegiatanId, false);
      return this.repo.listBukti(kegiatanId);
    });
  }

  async getBuktiSignedUrl(userId: string, kegiatanId: string, buktiId: string): Promise<string> {
    return runWithAuthContext(userId, async () => {
      await this.authorizeKegiatan(userId, kegiatanId, false);
      const b = await this.repo.getBukti(kegiatanId, buktiId);
      if (!b) throw errNotFound("Bukti tidak ditemukan.");
      return this.storage.createSignedUrl(
        BUCKET_BUKTI_TRANSAKSI,
        b.storage_path,
        SIGNED_URL_TTL_SECONDS,
      );
    });
  }

  async deleteBukti(u: UserContext, kegiatanId: string, buktiId: string): Promise<void> {
    return runWithAuthContext(u.userId, async () => {
      const { kegiatan: keg } = await this.authorizeKegiatan(u.userId, kegiatanId, true);
      this.ensureNotFinalized(keg);
      const b = await this.repo.deleteBukti(kegiatanId, buktiId);
      if (!b) throw errNotFound("Bukti tidak ditemukan.");
      await this.storage.delete(BUCKET_BUKTI_TRANSAKSI, b.storage_path).catch(() => {});
    });
  }

  // ============================================================
  // AGEN ORKESTRATOR & 3 GERBANG HITL
  // ============================================================

  async startAgentRun(
    u: UserContext,
    kegiatanId: string,
    instruksi: string,
    mode: string,
    idempotencyKey: string,
  ): Promise<SesiAgen> {
    return runWithAuthContext(u.userId, async () => {
      const { kegiatan: keg } = await this.authorizeKegiatan(u.userId, kegiatanId, true);
      this.ensureNotFinalized(keg);
      const cleanIdem = sanitizePlainText(idempotencyKey ?? "", "Idempotency-Key", 200);
      if (!cleanIdem) {
        throw errBadRequest("Header Idempotency-Key wajib disertakan.");
      }
      const cleanInstruksi = sanitizePlainText(instruksi ?? "", "Instruksi agen", 2000);

      const existing = await this.repo.getSesiAgenByIdempotency(cleanIdem);
      if (existing) {
        if (existing.kegiatan_id !== kegiatanId) throw errIdempotencyConflict();
        return existing;
      }

      // Persistent rate limit (SEC-12): maks 5 agent runs / jam / kegiatan di Supabase
      const recentRuns = await this.repo.countRecentAgentRuns(kegiatanId, 60);
      if (recentRuns >= 5) throw errRateLimited();

      const m = mode || "susun_lpj";
      const prompt = cleanInstruksi || "Susun LPJ kegiatan ini";

      if (m === "susun_lpj") {
        const [posList, buktiList] = await Promise.all([
          this.repo.listPosRABWithRealisasi(kegiatanId),
          this.repo.listBukti(kegiatanId),
        ]);
        const uploaded = buktiList.filter((b) => b.status_ekstraksi === EKSTRAKSI_UPLOADED).length;
        if (posList.length === 0 || uploaded === 0) {
          throw errBadRequest(
            "Tambahkan minimal 1 Pos RAB dan 1 bukti berstatus uploaded sebelum menjalankan agen.",
          );
        }
        const sesi = await this.repo.createSesiAgen({
          kegiatan_id: kegiatanId,
          instruksi_pengguna: prompt,
          idempotency_key: cleanIdem,
          status: SESI_QUEUED,
          tahap_aktif: STATUS_EXTRACTING,
          progres_selesai: 0,
          progres_total: uploaded,
          started_by: u.userId,
        });
        await this.orch.runExtraction(sesi.id, kegiatanId);
        return (await this.repo.getSesiAgen(sesi.id)) ?? sesi;
      }

      if (m === "periksa_ulang") {
        const { unextracted, pendingTx } = await this.repo.countGate1Blockers(kegiatanId);
        if (unextracted > 0 || pendingTx > 0) {
          throw errGateLocked(
            "Selesaikan tinjauan Gerbang 1 terlebih dahulu sebelum pemeriksaan ulang.",
          );
        }
        const sesi = await this.repo.createSesiAgen({
          kegiatan_id: kegiatanId,
          instruksi_pengguna: prompt,
          idempotency_key: cleanIdem,
          status: SESI_QUEUED,
          tahap_aktif: STATUS_ANALYZING,
          progres_selesai: 0,
          progres_total: 0,
          started_by: u.userId,
        });
        await this.orch.runAnalysis(sesi.id, kegiatanId);
        return (await this.repo.getSesiAgen(sesi.id)) ?? sesi;
      }

      if (m === "revisi_dokumen") {
        if (keg.status !== STATUS_GATE3_PENDING && keg.status !== STATUS_GENERATING_DOCS) {
          throw errGateLocked("Penyusunan dokumen terkunci hingga Gerbang 2 disetujui.");
        }
        const sesi = await this.repo.createSesiAgen({
          kegiatan_id: kegiatanId,
          instruksi_pengguna: prompt,
          idempotency_key: cleanIdem,
          status: SESI_QUEUED,
          tahap_aktif: STATUS_GENERATING_DOCS,
          progres_selesai: 0,
          progres_total: 2,
          started_by: u.userId,
        });
        await this.orch.runDocGeneration(sesi.id, kegiatanId, prompt);
        return (await this.repo.getSesiAgen(sesi.id)) ?? sesi;
      }

      throw errBadRequest(
        "Mode agen tidak dikenal. Gunakan: susun_lpj, periksa_ulang, atau revisi_dokumen.",
      );
    });
  }

  async getAgentRun(userId: string, runId: string) {
    return runWithAuthContext(userId, async () => {
      const sesi = await this.repo.getSesiAgen(runId);
      if (!sesi) throw errNotFound("Sesi agen tidak ditemukan.");
      await this.authorizeKegiatan(userId, sesi.kegiatan_id, false);
      const tools = await this.repo.listEksekusiToolBySesi(runId);
      return { sesi, eksekusi_tool: tools };
    });
  }

  // ============================================================
  // TRANSAKSI, SPLIT, MANUAL FALLBACK, GERBANG 1
  // ============================================================

  async listTransaksi(userId: string, kegiatanId: string): Promise<Transaksi[]> {
    return runWithAuthContext(userId, async () => {
      await this.authorizeKegiatan(userId, kegiatanId, false);
      return this.repo.listTransaksi(kegiatanId);
    });
  }

  async updateTransaksi(
    u: UserContext,
    kegiatanId: string,
    txId: string,
    patch: Partial<Transaksi>,
  ): Promise<Transaksi> {
    return runWithAuthContext(u.userId, async () => {
      const { kegiatan: keg } = await this.authorizeKegiatan(u.userId, kegiatanId, true);
      this.ensureNotFinalized(keg);
      const existing = await this.repo.getTransaksi(kegiatanId, txId);
      if (!existing) throw errNotFound("Transaksi tidak ditemukan.");

      const cleanMerchant =
        patch.nama_merchant !== undefined
          ? sanitizeOptionalPlainText(patch.nama_merchant, "Nama merchant", 200)
          : undefined;
      const cleanUraian =
        patch.uraian !== undefined ? sanitizePlainText(patch.uraian, "Uraian", 500) : undefined;
      const cleanSatuan =
        patch.satuan !== undefined ? sanitizePlainText(patch.satuan, "Satuan", 50) : undefined;
      const cleanCatatan =
        patch.catatan_bendahara !== undefined
          ? sanitizeOptionalPlainText(patch.catatan_bendahara, "Catatan bendahara", 2000)
          : undefined;
      const cleanAlasan =
        patch.alasan_cocok_rab !== undefined
          ? sanitizeOptionalPlainText(patch.alasan_cocok_rab, "Alasan cocok RAB", 500)
          : undefined;
      const cleanTanggal =
        patch.tanggal_transaksi !== undefined
          ? sanitizeOptionalPlainText(patch.tanggal_transaksi, "Tanggal transaksi", 30)
          : undefined;
      const cleanLineItems =
        patch.line_items !== undefined ? sanitizeLineItems(patch.line_items) : undefined;

      if (patch.status_gerbang_1 !== undefined && !VALID_G1_STATUS.has(patch.status_gerbang_1)) {
        throw errBadRequest("Status Gerbang 1 tidak valid.");
      }

      if (patch.pos_rab_id) {
        await this.assertValidPosRabIds(kegiatanId, [patch.pos_rab_id]);
      }

      const next: Transaksi = { ...existing };
      if (cleanTanggal !== undefined) next.tanggal_transaksi = cleanTanggal;
      if (cleanMerchant !== undefined) next.nama_merchant = cleanMerchant;
      if (cleanUraian) next.uraian = cleanUraian;
      if (VALID_KATEGORI.has(patch.kategori ?? "")) next.kategori = patch.kategori!;
      if (VALID_METODE_PEMBAYARAN.has(patch.metode_pembayaran ?? "")) {
        next.metode_pembayaran = patch.metode_pembayaran!;
      }
      if (patch.qty && patch.qty > 0) next.qty = patch.qty;
      if (cleanSatuan) next.satuan = cleanSatuan;
      if (patch.harga_satuan !== undefined && patch.harga_satuan >= 0) {
        next.harga_satuan = Math.trunc(patch.harga_satuan);
      }
      if (patch.total_nominal && patch.total_nominal > 0) {
        next.total_nominal = Math.trunc(patch.total_nominal);
      }
      if (cleanLineItems !== undefined) next.line_items = cleanLineItems;
      if (cleanCatatan !== undefined) next.catatan_bendahara = cleanCatatan;
      if (cleanAlasan !== undefined) next.alasan_cocok_rab = cleanAlasan;
      next.status_gerbang_1 = patch.status_gerbang_1 || G1_DIKOREKSI;

      if (patch.pos_rab_id !== undefined) {
        if (!patch.pos_rab_id) {
          next.pos_rab_id = null;
          next.status_cocok_rab = COCOK_DI_LUAR_POS;
        } else {
          next.pos_rab_id = patch.pos_rab_id;
          next.skor_cocok_rab = 1.0;
          next.alasan_cocok_rab = "Dipetakan manual oleh bendahara";
          next.status_cocok_rab = COCOK_SESUAI;
        }
      }

      const { selisihAritmetika } = checkReceiptArithmetic(
        next.line_items,
        next.pajak,
        next.biaya_admin,
        next.diskon,
        next.total_nominal,
      );
      next.selisih_aritmetika = selisihAritmetika;

      const updated = await this.repo.updateTransaksi(next);
      if (!updated) throw errInternal("Gagal menyimpan koreksi transaksi.");
      await this.repo.appendAuditLog({
        kegiatan_id: kegiatanId,
        aktor_tipe: PERAN_BENDAHARA,
        aktor_id: u.userId,
        aktor_label: u.nama,
        kategori: "koreksi",
        aksi: "update_transaksi",
        ringkasan: `Memperbarui transaksi ${updated.kode_bukti ?? ""} (${updated.uraian}: ${formatRupiah(updated.total_nominal)}).`,
        payload_diff: { sebelum: existing, sesudah: updated },
      });
      return updated;
    });
  }

  async splitTransaksi(
    u: UserContext,
    kegiatanId: string,
    txId: string,
    parts: Array<Partial<Transaksi>>,
  ): Promise<Transaksi[]> {
    return runWithAuthContext(u.userId, async () => {
      const { kegiatan: keg } = await this.authorizeKegiatan(u.userId, kegiatanId, true);
      this.ensureNotFinalized(keg);
      const orig = await this.repo.getTransaksi(kegiatanId, txId);
      if (!orig) throw errNotFound("Transaksi tidak ditemukan.");

      const totals = parts.map((p) => Math.trunc(p.total_nominal ?? 0));
      if (!validateSplitInvariant(orig.total_nominal, totals)) {
        throw errBadRequest(
          "Jumlah nominal pecahan melebihi total nota asli (+Rp100) atau kurang dari 2 pecahan.",
        );
      }
      const sanitizedParts = parts.map((pt) => ({
        ...pt,
        tanggal_transaksi:
          pt.tanggal_transaksi !== undefined
            ? sanitizeOptionalPlainText(pt.tanggal_transaksi, "Tanggal transaksi", 30)
            : orig.tanggal_transaksi,
        nama_merchant:
          pt.nama_merchant !== undefined
            ? sanitizeOptionalPlainText(pt.nama_merchant, "Nama merchant", 200)
            : orig.nama_merchant,
        uraian:
          pt.uraian !== undefined
            ? sanitizePlainText(pt.uraian, "Uraian", 500) || orig.uraian
            : orig.uraian,
        satuan:
          pt.satuan !== undefined
            ? sanitizePlainText(pt.satuan, "Satuan", 50) || orig.satuan
            : orig.satuan,
        catatan_bendahara:
          pt.catatan_bendahara !== undefined
            ? sanitizeOptionalPlainText(pt.catatan_bendahara, "Catatan bendahara", 2000)
            : undefined,
        alasan_cocok_rab:
          pt.alasan_cocok_rab !== undefined
            ? sanitizeOptionalPlainText(pt.alasan_cocok_rab, "Alasan cocok RAB", 500)
            : undefined,
      }));
      await this.assertValidPosRabIds(
        kegiatanId,
        sanitizedParts.map((p) => p.pos_rab_id),
      );

      const created: Transaksi[] = [];
      for (const pt of sanitizedParts) {
        const rec = await this.repo.createTransaksi({
          ...pt,
          kegiatan_id: kegiatanId,
          bukti_id: orig.bukti_id,
          tanggal_transaksi: pt.tanggal_transaksi,
          nama_merchant: pt.nama_merchant,
          uraian: pt.uraian,
          metode_pembayaran: pt.metode_pembayaran || orig.metode_pembayaran,
          total_nominal: Math.trunc(pt.total_nominal ?? 0),
          ada_stempel_atau_ttd: orig.ada_stempel_atau_ttd,
          kelengkapan_rincian_item: orig.kelengkapan_rincian_item,
          status_gerbang_1: G1_DIKOREKSI,
        });
        created.push(rec);
      }
      await this.repo.deleteTransaksi(kegiatanId, orig.id);
      await this.repo.appendAuditLog({
        kegiatan_id: kegiatanId,
        aktor_tipe: PERAN_BENDAHARA,
        aktor_id: u.userId,
        aktor_label: u.nama,
        kategori: "koreksi",
        aksi: "split_transaksi",
        ringkasan: `Memecah bukti ${orig.kode_bukti ?? ""} menjadi ${created.length} baris transaksi.`,
      });
      return created;
    });
  }

  async createManualTransaksi(
    u: UserContext,
    kegiatanId: string,
    buktiId: string,
    input: Partial<Transaksi>,
  ): Promise<Transaksi> {
    return runWithAuthContext(u.userId, async () => {
      const { kegiatan: keg } = await this.authorizeKegiatan(u.userId, kegiatanId, true);
      this.ensureNotFinalized(keg);
      const b = await this.repo.getBukti(kegiatanId, buktiId);
      if (!b) throw errNotFound("Bukti tidak ditemukan.");
      const cleanUraian = sanitizePlainText(input.uraian ?? "", "Uraian", 500);
      if (!input.total_nominal || input.total_nominal <= 0 || !cleanUraian) {
        throw errBadRequest("Uraian dan nominal total (> 0) wajib diisi pada input manual.");
      }
      const cleanMerchant = sanitizeOptionalPlainText(input.nama_merchant, "Nama merchant", 200);
      const cleanSatuan =
        input.satuan !== undefined ? sanitizePlainText(input.satuan, "Satuan", 50) : undefined;
      const cleanCatatan = sanitizeOptionalPlainText(
        input.catatan_bendahara,
        "Catatan bendahara",
        2000,
      );
      const cleanAlasan = sanitizeOptionalPlainText(
        input.alasan_cocok_rab,
        "Alasan cocok RAB",
        500,
      );
      const cleanTanggal = sanitizeOptionalPlainText(
        input.tanggal_transaksi,
        "Tanggal transaksi",
        30,
      );
      const cleanLineItems =
        input.line_items !== undefined ? sanitizeLineItems(input.line_items) : undefined;
      if (input.pos_rab_id) {
        await this.assertValidPosRabIds(kegiatanId, [input.pos_rab_id]);
      }
      const created = await this.repo.createTransaksi({
        ...input,
        kegiatan_id: kegiatanId,
        bukti_id: buktiId,
        tanggal_transaksi: cleanTanggal,
        nama_merchant: cleanMerchant,
        uraian: cleanUraian,
        satuan: cleanSatuan || "paket",
        catatan_bendahara: cleanCatatan,
        alasan_cocok_rab: cleanAlasan,
        line_items: cleanLineItems,
        total_nominal: Math.trunc(input.total_nominal),
        status_gerbang_1: G1_DIKOREKSI,
        confidence: { tanggal_transaksi: 1, nama_merchant: 1, total_nominal: 1, daftar_item: 1 },
      });
      await this.repo.updateBuktiExtraction(buktiId, EKSTRAKSI_EXTRACTED);
      await this.repo.appendAuditLog({
        kegiatan_id: kegiatanId,
        aktor_tipe: PERAN_BENDAHARA,
        aktor_id: u.userId,
        aktor_label: u.nama,
        kategori: "koreksi",
        aksi: "manual_transaksi",
        ringkasan: `Mengisi data manual untuk ${b.kode_bukti} sebesar ${formatRupiah(created.total_nominal)}.`,
      });
      return created;
    });
  }

  async decideGate1(
    u: UserContext,
    kegiatanId: string,
    idempotencyKey: string,
    approveCleanBatch: boolean,
    catatan: string,
  ) {
    return runWithAuthContext(u.userId, async () => {
      const { kegiatan: keg } = await this.authorizeKegiatan(u.userId, kegiatanId, true);
      this.ensureNotFinalized(keg);
      const cleanIdem = sanitizeOptionalPlainText(idempotencyKey, "Idempotency-Key", 200);
      const cleanCatatan = sanitizePlainText(catatan ?? "", "Catatan Gerbang 1", 2000);
      const recent = await this.repo.countRecentAgentRuns(kegiatanId, 60);
      if (recent >= 5) throw errRateLimited();

      if (approveCleanBatch) {
        const txList = await this.repo.listTransaksi(kegiatanId);
        for (const tx of txList) {
          if (eligibleForBatchCleanApproval(tx)) {
            tx.status_gerbang_1 = G1_DISETUJUI;
            await this.repo.updateTransaksi(tx);
          }
        }
      }

      const { unextracted, pendingTx } = await this.repo.countGate1Blockers(kegiatanId);
      if (unextracted > 0 || pendingTx > 0) {
        throw errGateLocked(
          `Gerbang 1 belum dapat ditutup: ${unextracted} bukti belum terekstrak, ${pendingTx} transaksi menunggu keputusan.`,
          { bukti_menunggu: unextracted, transaksi_menunggu: pendingTx },
        );
      }

      const sesi = await this.repo.createSesiAgen({
        kegiatan_id: kegiatanId,
        instruksi_pengguna: "Gerbang 1 disetujui: lanjut pencocokan RAB & pemeriksaan kepatuhan",
        idempotency_key: cleanIdem,
        status: SESI_QUEUED,
        tahap_aktif: STATUS_ANALYZING,
        progres_selesai: 0,
        progres_total: 0,
        started_by: u.userId,
      });
      await this.repo.appendAuditLog({
        kegiatan_id: kegiatanId,
        aktor_tipe: PERAN_BENDAHARA,
        aktor_id: u.userId,
        aktor_label: u.nama,
        kategori: "gerbang",
        aksi: "gate_1_approved",
        ringkasan:
          `Menyetujui Gerbang 1 dan melanjutkan ke pencocokan RAB serta pemeriksaan kepatuhan. ${cleanCatatan}`.trim(),
      });
      await this.orch.runAnalysis(sesi.id, kegiatanId);
      return {
        run_id: sesi.id,
        status: STATUS_GATE2_PENDING,
        events_url: `/api/v1/agent/runs/${sesi.id}/events`,
      };
    });
  }

  // ============================================================
  // TEMUAN, KLARIFIKASI, & GERBANG 2
  // ============================================================

  async listTemuan(userId: string, kegiatanId: string): Promise<Temuan[]> {
    return runWithAuthContext(userId, async () => {
      await this.authorizeKegiatan(userId, kegiatanId, false);
      return this.repo.listTemuan(kegiatanId);
    });
  }

  async decideTemuan(
    u: UserContext,
    kegiatanId: string,
    temuanId: string,
    keputusan: string,
    alasan: string,
  ): Promise<Temuan> {
    return runWithAuthContext(u.userId, async () => {
      const { kegiatan: keg } = await this.authorizeKegiatan(u.userId, kegiatanId, true);
      this.ensureNotFinalized(keg);
      const cleanAlasan = sanitizePlainText(alasan ?? "", "Alasan keputusan", 2000);

      let dbStatus = "";
      if (keputusan === "terima" || keputusan === "diterima") {
        dbStatus = G2_DITERIMA;
      } else if (keputusan === "tolak" || keputusan === "ditolak") {
        if (cleanAlasan.length < 10) {
          throw errReasonRequired(
            "Menolak temuan wajib menyertakan alasan tertulis minimal 10 karakter.",
          );
        }
        dbStatus = G2_DITOLAK;
      } else if (keputusan === "koreksi" || keputusan === "dikoreksi") {
        dbStatus = G2_DIKOREKSI;
      } else {
        throw errBadRequest("Keputusan temuan harus terima, tolak, atau koreksi.");
      }

      const updated = await this.repo.decideTemuan(
        kegiatanId,
        temuanId,
        dbStatus,
        cleanAlasan || null,
        u.userId,
      );
      if (!updated) throw errNotFound("Temuan tidak ditemukan.");
      await this.repo.appendAuditLog({
        kegiatan_id: kegiatanId,
        aktor_tipe: PERAN_BENDAHARA,
        aktor_id: u.userId,
        aktor_label: u.nama,
        kategori: "gerbang",
        aksi: `decide_temuan_${dbStatus}`,
        ringkasan: `Memutuskan temuan ${updated.kode_aturan} (${updated.keparahan}): ${dbStatus}.`,
      });
      return updated;
    });
  }

  async decideGate2(
    u: UserContext,
    kegiatanId: string,
    idempotencyKey: string,
    decisions: Gate2TemuanDecision[],
  ) {
    return runWithAuthContext(u.userId, async () => {
      const { kegiatan: keg } = await this.authorizeKegiatan(u.userId, kegiatanId, true);
      this.ensureNotFinalized(keg);
      if (keg.status !== STATUS_GATE2_PENDING && keg.status !== STATUS_GATE3_PENDING) {
        throw errGateLocked(
          "Gerbang 2 belum aktif; selesaikan Gerbang 1 dan tahap analisis terlebih dahulu.",
        );
      }
      const cleanIdem = sanitizeOptionalPlainText(idempotencyKey, "Idempotency-Key", 200);
      const recent = await this.repo.countRecentAgentRuns(kegiatanId, 60);
      if (recent >= 5) throw errRateLimited();

      for (const d of decisions) {
        await this.decideTemuan(u, kegiatanId, d.temuan_id, d.keputusan, d.alasan ?? "");
      }

      const aturan = await this.repo.getAturanBukti(kegiatanId);
      if (aturan?.perlu_periksa_ulang) {
        throw errGateLocked(
          "Aturan bukti telah diubah; jalankan pemeriksaan ulang sebelum menutup Gerbang 2.",
        );
      }

      const { kritisMenunggu, rabAmbigu } = await this.repo.countGate2Blockers(kegiatanId);
      if (kritisMenunggu > 0) throw errUnresolvedCritical(kritisMenunggu);
      if (rabAmbigu > 0) throw errAmbiguousRAB(rabAmbigu);

      await this.repo.unlockKlarifikasiForKegiatan(kegiatanId);

      const sesi = await this.repo.createSesiAgen({
        kegiatan_id: kegiatanId,
        instruksi_pengguna: "Gerbang 2 disetujui: susun buku kas XLSX dan draf LPJ DOCX",
        idempotency_key: cleanIdem,
        status: SESI_QUEUED,
        tahap_aktif: STATUS_GENERATING_DOCS,
        progres_selesai: 0,
        progres_total: 2,
        started_by: u.userId,
      });
      await this.repo.appendAuditLog({
        kegiatan_id: kegiatanId,
        aktor_tipe: PERAN_BENDAHARA,
        aktor_id: u.userId,
        aktor_label: u.nama,
        kategori: "gerbang",
        aksi: "gate_2_approved",
        ringkasan:
          "Menyetujui Gerbang 2, membuka draf klarifikasi, dan memulai penyusunan XLSX serta DOCX.",
      });
      await this.orch.runDocGeneration(sesi.id, kegiatanId, "");
      return {
        run_id: sesi.id,
        status: STATUS_GATE3_PENDING,
        events_url: `/api/v1/agent/runs/${sesi.id}/events`,
      };
    });
  }

  async listKlarifikasi(userId: string, kegiatanId: string): Promise<Klarifikasi[]> {
    return runWithAuthContext(userId, async () => {
      await this.authorizeKegiatan(userId, kegiatanId, false);
      return this.repo.listKlarifikasi(kegiatanId);
    });
  }

  async updateKlarifikasi(
    u: UserContext,
    kegiatanId: string,
    klarifikasiId: string,
    status: string,
    channel: string,
    catatan: string,
  ): Promise<Klarifikasi> {
    return runWithAuthContext(u.userId, async () => {
      const { kegiatan: keg } = await this.authorizeKegiatan(u.userId, kegiatanId, true);
      this.ensureNotFinalized(keg);
      if (!VALID_KLARIFIKASI_STATUS.has(status)) {
        throw errBadRequest("Status klarifikasi tidak valid.");
      }
      const cleanChannel = channel.trim();
      if (cleanChannel && !VALID_KLARIFIKASI_CHANNEL.has(cleanChannel)) {
        throw errBadRequest("Kanal pengiriman klarifikasi tidak valid.");
      }
      const cleanCatatan = sanitizeOptionalPlainText(catatan, "Catatan balasan", 2000);
      if (
        keg.status === STATUS_DRAFT ||
        keg.status === STATUS_EXTRACTING ||
        keg.status === STATUS_GATE1_PENDING ||
        keg.status === STATUS_ANALYZING ||
        keg.status === STATUS_GATE2_PENDING
      ) {
        throw errGateLocked("Draf klarifikasi masih terkunci hingga Gerbang 2 disetujui.");
      }
      const updated = await this.repo.updateKlarifikasiStatus(
        kegiatanId,
        klarifikasiId,
        status,
        cleanChannel || null,
        cleanCatatan,
      );
      if (!updated) throw errNotFound("Klarifikasi tidak ditemukan.");
      await this.repo.appendAuditLog({
        kegiatan_id: kegiatanId,
        aktor_tipe: PERAN_BENDAHARA,
        aktor_id: u.userId,
        aktor_label: u.nama,
        kategori: "klarifikasi",
        aksi: `klarifikasi_${status}`,
        ringkasan: `Status klarifikasi diubah menjadi '${status}' (kanal: ${cleanChannel}).`,
      });
      return updated;
    });
  }

  // ============================================================
  // DOKUMEN, GERBANG 3, & JEJAK AUDIT
  // ============================================================

  async listDokumen(userId: string, kegiatanId: string): Promise<Dokumen[]> {
    return runWithAuthContext(userId, async () => {
      const { peran } = await this.authorizeKegiatan(userId, kegiatanId, false);
      const list = await this.repo.listDokumen(kegiatanId);
      return peran === PERAN_PENINJAU ? list.filter((d) => d.status === DOK_FINAL) : list;
    });
  }

  async previewDokumen(userId: string, kegiatanId: string, docId: string) {
    return runWithAuthContext(userId, async () => {
      const { kegiatan: keg, peran } = await this.authorizeKegiatan(userId, kegiatanId, false);
      const doc = await this.repo.getDokumen(kegiatanId, docId);
      if (!doc) throw errNotFound("Dokumen tidak ditemukan.");
      if (peran === PERAN_PENINJAU && doc.status !== DOK_FINAL) {
        throw errGateLocked("Peninjau hanya dapat melihat dokumen setelah Gerbang 3 difinalisasi.");
      }
      const [org, posList, txList] = await Promise.all([
        this.repo.getOrganisasi(keg.organisasi_id),
        this.repo.listPosRABWithRealisasi(kegiatanId),
        this.repo.listTransaksi(kegiatanId),
      ]);
      const html = buildHTMLPreview({
        organisasi: org!,
        kegiatan: keg,
        posRAB: posList,
        transaksi: txList,
        buktiMap: new Map(),
        temuan: [],
        versi: doc.versi,
      });
      return { dokumen: doc, html, pos_rab: posList };
    });
  }

  async downloadDokumenSignedUrl(userId: string, kegiatanId: string, docId: string) {
    return runWithAuthContext(userId, async () => {
      const { peran } = await this.authorizeKegiatan(userId, kegiatanId, false);
      const doc = await this.repo.getDokumen(kegiatanId, docId);
      if (!doc) throw errNotFound("Dokumen tidak ditemukan.");
      if (peran === PERAN_PENINJAU && doc.status !== DOK_FINAL) {
        throw errGateLocked("Dokumen belum difinalisasi di Gerbang 3.");
      }
      const signedUrl = await this.storage.createSignedUrl(
        BUCKET_DOKUMEN_LPJ,
        doc.storage_path,
        SIGNED_URL_TTL_SECONDS,
      );
      return {
        signed_url: signedUrl,
        expires_in_sec: SIGNED_URL_TTL_SECONDS,
        jenis: doc.jenis,
        versi: doc.versi,
        status: doc.status,
      };
    });
  }

  async decideGate3(
    u: UserContext,
    kegiatanId: string,
    idempotencyKey: string,
    aksi: string,
    catatan: string,
  ) {
    return runWithAuthContext(u.userId, async () => {
      const { kegiatan: keg } = await this.authorizeKegiatan(u.userId, kegiatanId, true);
      this.ensureNotFinalized(keg);
      if (keg.status !== STATUS_GATE3_PENDING) {
        throw errGateLocked(
          "Gerbang 3 belum siap. Selesaikan penyusunan draf dokumen terlebih dahulu.",
        );
      }
      const cleanIdem = sanitizeOptionalPlainText(idempotencyKey, "Idempotency-Key", 200);
      const cleanCatatan = sanitizePlainText(catatan ?? "", "Catatan Gerbang 3", 2000);

      if (aksi === "setuju") {
        const count = await this.repo.finalizeDokumen(kegiatanId, u.userId);
        if (count === 0) {
          throw errGateLocked(
            "Tidak ditemukan pasangan draf dokumen XLSX dan DOCX untuk difinalisasi.",
          );
        }
        await this.repo.updateKegiatanStatus(kegiatanId, STATUS_FINALIZED);
        await this.repo.appendAuditLog({
          kegiatan_id: kegiatanId,
          aktor_tipe: PERAN_BENDAHARA,
          aktor_id: u.userId,
          aktor_label: u.nama,
          kategori: "gerbang",
          aksi: "gate_3_finalized",
          ringkasan:
            `Menyetujui Gerbang 3 dan mengunci dokumen LPJ sebagai FINAL. ${cleanCatatan}`.trim(),
        });
        return { status: STATUS_FINALIZED, dokumen_final: count };
      }

      if (aksi === "revisi") {
        if (cleanCatatan.length < 10) {
          throw errReasonRequired(
            "Permintaan revisi dokumen wajib menyertakan catatan minimal 10 karakter.",
          );
        }
        const recent = await this.repo.countRecentAgentRuns(kegiatanId, 60);
        if (recent >= 5) throw errRateLimited();
        const sesi = await this.repo.createSesiAgen({
          kegiatan_id: kegiatanId,
          instruksi_pengguna: `Revisi Gerbang 3: ${cleanCatatan}`,
          idempotency_key: cleanIdem,
          status: SESI_QUEUED,
          tahap_aktif: STATUS_GENERATING_DOCS,
          progres_selesai: 0,
          progres_total: 2,
          started_by: u.userId,
        });
        await this.repo.appendAuditLog({
          kegiatan_id: kegiatanId,
          aktor_tipe: PERAN_BENDAHARA,
          aktor_id: u.userId,
          aktor_label: u.nama,
          kategori: "dokumen",
          aksi: "gate_3_revision_requested",
          ringkasan: `Meminta revisi dokumen LPJ: ${cleanCatatan}`,
        });
        await this.orch.runDocGeneration(sesi.id, kegiatanId, cleanCatatan);
        return {
          run_id: sesi.id,
          status: STATUS_GATE3_PENDING,
          events_url: `/api/v1/agent/runs/${sesi.id}/events`,
        };
      }

      throw errBadRequest("Aksi Gerbang 3 harus 'setuju' atau 'revisi'.");
    });
  }

  async listAuditLogs(
    userId: string,
    kegiatanId: string,
    aktorTipe = "",
    kategori = "",
    search = "",
  ): Promise<JejakAudit[]> {
    return runWithAuthContext(userId, async () => {
      await this.authorizeKegiatan(userId, kegiatanId, false);
      const cleanAktor = sanitizePlainText(aktorTipe ?? "", "Filter aktor", 50);
      const cleanKategori = sanitizePlainText(kategori ?? "", "Filter kategori", 50);
      const cleanSearch = sanitizePlainText(search ?? "", "Kata kunci pencarian", 200);
      return this.repo.listAuditLogs(kegiatanId, cleanAktor, cleanKategori, cleanSearch);
    });
  }
}
