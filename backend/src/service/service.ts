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
import type { PostgresRepo } from "../repo/postgres";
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
import { formatRupiah } from "../rules/sanitize";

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

function optStr(s?: string | null): string | null {
  const t = (s ?? "").trim();
  return t ? t : null;
}

function enforceMaxLen(val: string | null | undefined, max: number, label: string): void {
  if (val && val.length > max) {
    throw errBadRequest(`${label} maksimal ${max} karakter.`);
  }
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
    const orgs = await this.repo.listOrganisasiByUser(u.userId);
    return {
      user: { UserID: u.userId, Email: u.email, Nama: u.nama },
      organisasi: orgs,
    };
  }

  async createOrganisasi(
    u: UserContext,
    nama: string,
    singkatan: string | null,
    institusi: string,
  ): Promise<Organisasi> {
    if (!nama?.trim()) throw errBadRequest("Nama organisasi wajib diisi.");
    enforceMaxLen(nama, 200, "Nama organisasi");
    enforceMaxLen(singkatan, 50, "Singkatan");
    enforceMaxLen(institusi, 200, "Institusi");
    return this.repo.createOrganisasi(u, nama.trim(), optStr(singkatan), (institusi ?? "").trim());
  }

  async getOrganisasi(userId: string, orgId: string): Promise<Organisasi> {
    const peran = await this.repo.getUserRoleInOrg(orgId, userId);
    if (!peran) throw errNotFound("Organisasi tidak ditemukan.");
    const org = await this.repo.getOrganisasi(orgId);
    if (!org) throw errNotFound("Organisasi tidak ditemukan.");
    return { ...org, peran };
  }

  async createKegiatan(u: UserContext, k: Partial<Kegiatan>): Promise<Kegiatan> {
    if (!k.organisasi_id) throw errBadRequest("organisasi_id wajib diisi.");
    const peran = await this.repo.getUserRoleInOrg(k.organisasi_id, u.userId);
    if (!peran) throw errNotFound("Organisasi tidak ditemukan.");
    if (peran !== PERAN_BENDAHARA) {
      throw errForbiddenRole("Hanya Bendahara yang dapat membuat kegiatan.");
    }
    if (!k.nama?.trim() || !k.tanggal_mulai || !k.tanggal_selesai) {
      throw errBadRequest("Nama kegiatan, tanggal mulai, dan tanggal selesai wajib diisi.");
    }
    enforceMaxLen(k.nama, 200, "Nama kegiatan");
    enforceMaxLen(k.deskripsi, 2000, "Deskripsi kegiatan");
    enforceMaxLen(k.nama_ketua, 200, "Nama ketua");
    enforceMaxLen(k.nama_bendahara, 200, "Nama bendahara");
    enforceMaxLen(k.nama_pembina, 200, "Nama pembina");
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
      organisasi_id: k.organisasi_id,
      nama: k.nama.trim(),
      tanggal_mulai: k.tanggal_mulai,
      tanggal_selesai: k.tanggal_selesai,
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
  }

  async listKegiatan(userId: string, orgId?: string): Promise<Kegiatan[]> {
    return this.repo.listKegiatanByUser(userId, orgId);
  }

  async getKegiatan(userId: string, kegiatanId: string) {
    const { kegiatan, peran } = await this.authorizeKegiatan(userId, kegiatanId, false);
    const aturan = await this.repo.getAturanBukti(kegiatanId);
    return { kegiatan, peran, aturan_bukti: aturan };
  }

  async updateKegiatan(
    u: UserContext,
    kegiatanId: string,
    patch: Partial<Kegiatan>,
  ): Promise<Kegiatan> {
    const { kegiatan: keg } = await this.authorizeKegiatan(u.userId, kegiatanId, true);
    this.ensureNotFinalized(keg);
    enforceMaxLen(patch.nama, 200, "Nama kegiatan");
    enforceMaxLen(patch.deskripsi, 2000, "Deskripsi kegiatan");
    enforceMaxLen(patch.nama_ketua, 200, "Nama ketua");
    enforceMaxLen(patch.nama_bendahara, 200, "Nama bendahara");
    enforceMaxLen(patch.nama_pembina, 200, "Nama pembina");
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
      nama: patch.nama?.trim() || keg.nama,
      deskripsi: patch.deskripsi !== undefined ? patch.deskripsi : keg.deskripsi,
      tanggal_mulai: patch.tanggal_mulai || keg.tanggal_mulai,
      tanggal_selesai: patch.tanggal_selesai || keg.tanggal_selesai,
      pagu_dana: patch.pagu_dana !== undefined ? Math.trunc(patch.pagu_dana) : keg.pagu_dana,
      nama_ketua: patch.nama_ketua !== undefined ? patch.nama_ketua : keg.nama_ketua,
      nama_bendahara:
        patch.nama_bendahara !== undefined ? patch.nama_bendahara : keg.nama_bendahara,
      nama_pembina: patch.nama_pembina !== undefined ? patch.nama_pembina : keg.nama_pembina,
      kuota_bukti:
        patch.kuota_bukti !== undefined ? Math.trunc(patch.kuota_bukti) : keg.kuota_bukti,
    };
    return this.repo.updateKegiatan(merged);
  }

  async getAturanBukti(userId: string, kegiatanId: string): Promise<AturanBukti> {
    await this.authorizeKegiatan(userId, kegiatanId, false);
    const a = await this.repo.getAturanBukti(kegiatanId);
    if (!a) throw errNotFound("Aturan bukti tidak ditemukan.");
    return a;
  }

  async updateAturanBukti(
    u: UserContext,
    kegiatanId: string,
    input: Partial<AturanBukti>,
  ): Promise<AturanBukti> {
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
  }

  // ============================================================
  // POS RAB
  // ============================================================

  async listPosRAB(userId: string, kegiatanId: string): Promise<PosRAB[]> {
    await this.authorizeKegiatan(userId, kegiatanId, false);
    return this.repo.listPosRABWithRealisasi(kegiatanId);
  }

  async importRAB(u: UserContext, kegiatanId: string, filename: string, raw: Uint8Array) {
    const { kegiatan: keg } = await this.authorizeKegiatan(u.userId, kegiatanId, true);
    this.ensureNotFinalized(keg);
    const parsed = await parseRABFile(filename, raw);
    const saved = await this.repo.replacePosRABAtomic(
      kegiatanId,
      parsed.rows.map((r) => ({
        kegiatan_id: kegiatanId,
        kode_pos: r.kode_pos,
        nama_pos: r.nama_pos,
        kategori: r.kategori,
        qty: r.qty,
        satuan: r.satuan,
        harga_satuan: r.harga_satuan,
        catatan: optStr(r.catatan),
      })),
    );
    await this.repo.appendAuditLog({
      kegiatan_id: kegiatanId,
      aktor_tipe: PERAN_BENDAHARA,
      aktor_id: u.userId,
      aktor_label: u.nama,
      kategori: "koreksi",
      aksi: "import_rab",
      ringkasan: `Mengimpor ${saved.length} pos RAB dari berkas ${filename}.`,
    });
    return { pos_rab: saved, warnings: parsed.warnings };
  }

  async createPosRAB(u: UserContext, kegiatanId: string, item: Partial<PosRAB>): Promise<PosRAB> {
    const { kegiatan: keg } = await this.authorizeKegiatan(u.userId, kegiatanId, true);
    this.ensureNotFinalized(keg);
    enforceMaxLen(item.kode_pos, 50, "Kode pos");
    enforceMaxLen(item.nama_pos, 200, "Nama pos");
    enforceMaxLen(item.satuan, 50, "Satuan");
    enforceMaxLen(item.catatan, 2000, "Catatan pos RAB");
    if (
      !item.nama_pos?.trim() ||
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
    let kodePos = (item.kode_pos ?? "").trim().toUpperCase();
    if (!kodePos) {
      const existing = await this.repo.listPosRABWithRealisasi(kegiatanId);
      kodePos = `POS-${String(existing.length + 1).padStart(2, "0")}`;
    }
    return this.repo.createPosRAB({
      kegiatan_id: kegiatanId,
      kode_pos: kodePos,
      nama_pos: item.nama_pos.trim(),
      kategori: item.kategori!,
      qty: item.qty,
      satuan: item.satuan?.trim() || "pcs",
      harga_satuan: Math.trunc(item.harga_satuan),
      catatan: optStr(item.catatan),
    });
  }

  async updatePosRAB(
    u: UserContext,
    kegiatanId: string,
    posId: string,
    item: Partial<PosRAB>,
  ): Promise<PosRAB> {
    const { kegiatan: keg } = await this.authorizeKegiatan(u.userId, kegiatanId, true);
    this.ensureNotFinalized(keg);
    enforceMaxLen(item.kode_pos, 50, "Kode pos");
    enforceMaxLen(item.nama_pos, 200, "Nama pos");
    enforceMaxLen(item.satuan, 50, "Satuan");
    enforceMaxLen(item.catatan, 2000, "Catatan pos RAB");
    const list = await this.repo.listPosRABWithRealisasi(kegiatanId);
    const prev = list.find((p) => p.id === posId);
    if (!prev) throw errNotFound("Pos RAB tidak ditemukan.");

    const updated = await this.repo.updatePosRAB({
      ...prev,
      kode_pos: item.kode_pos?.trim() || prev.kode_pos,
      nama_pos: item.nama_pos?.trim() || prev.nama_pos,
      kategori: VALID_KATEGORI.has(item.kategori ?? "") ? item.kategori! : prev.kategori,
      qty: item.qty && item.qty > 0 ? item.qty : prev.qty,
      satuan: item.satuan?.trim() || prev.satuan,
      harga_satuan:
        item.harga_satuan && item.harga_satuan > 0
          ? Math.trunc(item.harga_satuan)
          : prev.harga_satuan,
      catatan: item.catatan !== undefined ? optStr(item.catatan) : prev.catatan,
    });
    if (!updated) throw errNotFound("Pos RAB tidak ditemukan.");
    return updated;
  }

  async deletePosRAB(u: UserContext, kegiatanId: string, posId: string): Promise<void> {
    const { kegiatan: keg } = await this.authorizeKegiatan(u.userId, kegiatanId, true);
    this.ensureNotFinalized(keg);
    const ok = await this.repo.deletePosRAB(kegiatanId, posId);
    if (!ok) throw errNotFound("Pos RAB tidak ditemukan.");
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
    const { kegiatan: keg } = await this.authorizeKegiatan(u.userId, kegiatanId, true);
    this.ensureNotFinalized(keg);

    const activeCount = await this.repo.countActiveBukti(kegiatanId);
    if (activeCount >= keg.kuota_bukti) {
      throw errQuotaExceeded(
        `Kuota bukti tercapai (${activeCount}/${keg.kuota_bukti}). Hapus bukti yang tidak diperlukan terlebih dahulu.`,
      );
    }

    const validated = validateReceiptFile(data);

    enforceMaxLen(origName, 255, "Nama berkas");
    enforceMaxLen(meta.namaPanitia, 200, "Nama panitia");
    enforceMaxLen(meta.emailPanitia, 200, "Email panitia");
    enforceMaxLen(meta.catatanPengunggah, 2000, "Catatan pengunggah");
    enforceMaxLen(meta.kualitasPeringatan, 500, "Peringatan kualitas");

    let waPtr: string | null = null;
    if (meta.kontakWA.trim()) {
      try {
        waPtr = normalizeWhatsApp(meta.kontakWA);
      } catch (e) {
        throw errBadRequest(e instanceof Error ? e.message : "Nomor WhatsApp tidak valid.");
      }
    }

    let emailPtr: string | null = null;
    if (meta.emailPanitia.trim()) {
      const cleanedEmail = meta.emailPanitia.trim();
      if (!EMAIL_RE.test(cleanedEmail)) {
        throw errBadRequest("Format email panitia tidak valid.");
      }
      emailPtr = cleanedEmail;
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
      nama_file_asli: origName,
      mime_type: validated.mimeType,
      ukuran_byte: data.length,
      file_sha256: validated.sha256,
      nama_panitia: optStr(meta.namaPanitia),
      kontak_wa: waPtr,
      email_panitia: emailPtr,
      catatan_pengunggah: optStr(meta.catatanPengunggah),
      kualitas_peringatan: optStr(meta.kualitasPeringatan),
      is_duplikat_hash: isDup,
      uploaded_by: u.userId,
    });
  }

  async listBukti(userId: string, kegiatanId: string): Promise<Bukti[]> {
    await this.authorizeKegiatan(userId, kegiatanId, false);
    return this.repo.listBukti(kegiatanId);
  }

  async getBuktiSignedUrl(userId: string, kegiatanId: string, buktiId: string): Promise<string> {
    await this.authorizeKegiatan(userId, kegiatanId, false);
    const b = await this.repo.getBukti(kegiatanId, buktiId);
    if (!b) throw errNotFound("Bukti tidak ditemukan.");
    return this.storage.createSignedUrl(BUCKET_BUKTI_TRANSAKSI, b.storage_path, SIGNED_URL_TTL_SECONDS);
  }

  async deleteBukti(u: UserContext, kegiatanId: string, buktiId: string): Promise<void> {
    const { kegiatan: keg } = await this.authorizeKegiatan(u.userId, kegiatanId, true);
    this.ensureNotFinalized(keg);
    const b = await this.repo.deleteBukti(kegiatanId, buktiId);
    if (!b) throw errNotFound("Bukti tidak ditemukan.");
    await this.storage.delete(BUCKET_BUKTI_TRANSAKSI, b.storage_path).catch(() => {});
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
    const { kegiatan: keg } = await this.authorizeKegiatan(u.userId, kegiatanId, true);
    this.ensureNotFinalized(keg);
    if (!idempotencyKey.trim()) {
      throw errBadRequest("Header Idempotency-Key wajib disertakan.");
    }
    enforceMaxLen(idempotencyKey, 200, "Idempotency-Key");
    enforceMaxLen(instruksi, 2000, "Instruksi agen");

    const existing = await this.repo.getSesiAgenByIdempotency(idempotencyKey.trim());
    if (existing) {
      if (existing.kegiatan_id !== kegiatanId) throw errIdempotencyConflict();
      return existing;
    }

    // Persistent rate limit (SEC-12): maks 5 agent runs / jam / kegiatan di Supabase
    const recentRuns = await this.repo.countRecentAgentRuns(kegiatanId, 60);
    if (recentRuns >= 5) throw errRateLimited();

    const m = mode || "susun_lpj";
    const prompt = instruksi || "Susun LPJ kegiatan ini";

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
        idempotency_key: idempotencyKey.trim(),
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
        idempotency_key: idempotencyKey.trim(),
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
        idempotency_key: idempotencyKey.trim(),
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
  }

  async getAgentRun(userId: string, runId: string) {
    const sesi = await this.repo.getSesiAgen(runId);
    if (!sesi) throw errNotFound("Sesi agen tidak ditemukan.");
    await this.authorizeKegiatan(userId, sesi.kegiatan_id, false);
    const tools = await this.repo.listEksekusiToolBySesi(runId);
    return { sesi, eksekusi_tool: tools };
  }

  // ============================================================
  // TRANSAKSI, SPLIT, MANUAL FALLBACK, GERBANG 1
  // ============================================================

  async listTransaksi(userId: string, kegiatanId: string): Promise<Transaksi[]> {
    await this.authorizeKegiatan(userId, kegiatanId, false);
    return this.repo.listTransaksi(kegiatanId);
  }

  async updateTransaksi(
    u: UserContext,
    kegiatanId: string,
    txId: string,
    patch: Partial<Transaksi>,
  ): Promise<Transaksi> {
    const { kegiatan: keg } = await this.authorizeKegiatan(u.userId, kegiatanId, true);
    this.ensureNotFinalized(keg);
    const existing = await this.repo.getTransaksi(kegiatanId, txId);
    if (!existing) throw errNotFound("Transaksi tidak ditemukan.");
    enforceMaxLen(patch.nama_merchant, 200, "Nama merchant");
    enforceMaxLen(patch.uraian, 500, "Uraian");
    enforceMaxLen(patch.satuan, 50, "Satuan");
    enforceMaxLen(patch.catatan_bendahara, 2000, "Catatan bendahara");
    if (patch.pos_rab_id) {
      await this.assertValidPosRabIds(kegiatanId, [patch.pos_rab_id]);
    }

    const next: Transaksi = { ...existing };
    if (patch.tanggal_transaksi !== undefined) next.tanggal_transaksi = patch.tanggal_transaksi;
    if (patch.nama_merchant !== undefined) next.nama_merchant = patch.nama_merchant;
    if (patch.uraian?.trim()) next.uraian = patch.uraian.trim();
    if (VALID_KATEGORI.has(patch.kategori ?? "")) next.kategori = patch.kategori!;
    if (VALID_METODE_PEMBAYARAN.has(patch.metode_pembayaran ?? "")) {
      next.metode_pembayaran = patch.metode_pembayaran!;
    }
    if (patch.qty && patch.qty > 0) next.qty = patch.qty;
    if (patch.satuan?.trim()) next.satuan = patch.satuan.trim();
    if (patch.harga_satuan !== undefined && patch.harga_satuan >= 0) {
      next.harga_satuan = Math.trunc(patch.harga_satuan);
    }
    if (patch.total_nominal && patch.total_nominal > 0) {
      next.total_nominal = Math.trunc(patch.total_nominal);
    }
    if (patch.line_items !== undefined) next.line_items = patch.line_items;
    if (patch.catatan_bendahara !== undefined) next.catatan_bendahara = patch.catatan_bendahara;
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
  }

  async splitTransaksi(
    u: UserContext,
    kegiatanId: string,
    txId: string,
    parts: Array<Partial<Transaksi>>,
  ): Promise<Transaksi[]> {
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
    for (const pt of parts) {
      enforceMaxLen(pt.nama_merchant, 200, "Nama merchant");
      enforceMaxLen(pt.uraian, 500, "Uraian");
      enforceMaxLen(pt.satuan, 50, "Satuan");
      enforceMaxLen(pt.catatan_bendahara, 2000, "Catatan bendahara");
    }
    await this.assertValidPosRabIds(
      kegiatanId,
      parts.map((p) => p.pos_rab_id),
    );

    const created: Transaksi[] = [];
    for (const pt of parts) {
      const rec = await this.repo.createTransaksi({
        ...pt,
        kegiatan_id: kegiatanId,
        bukti_id: orig.bukti_id,
        tanggal_transaksi: pt.tanggal_transaksi ?? orig.tanggal_transaksi,
        nama_merchant: pt.nama_merchant ?? orig.nama_merchant,
        uraian: pt.uraian || orig.uraian,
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
  }

  async createManualTransaksi(
    u: UserContext,
    kegiatanId: string,
    buktiId: string,
    input: Partial<Transaksi>,
  ): Promise<Transaksi> {
    const { kegiatan: keg } = await this.authorizeKegiatan(u.userId, kegiatanId, true);
    this.ensureNotFinalized(keg);
    const b = await this.repo.getBukti(kegiatanId, buktiId);
    if (!b) throw errNotFound("Bukti tidak ditemukan.");
    if (!input.total_nominal || input.total_nominal <= 0 || !input.uraian?.trim()) {
      throw errBadRequest("Uraian dan nominal total (> 0) wajib diisi pada input manual.");
    }
    enforceMaxLen(input.nama_merchant, 200, "Nama merchant");
    enforceMaxLen(input.uraian, 500, "Uraian");
    enforceMaxLen(input.satuan, 50, "Satuan");
    enforceMaxLen(input.catatan_bendahara, 2000, "Catatan bendahara");
    if (input.pos_rab_id) {
      await this.assertValidPosRabIds(kegiatanId, [input.pos_rab_id]);
    }
    const created = await this.repo.createTransaksi({
      ...input,
      kegiatan_id: kegiatanId,
      bukti_id: buktiId,
      uraian: input.uraian.trim(),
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
  }

  async decideGate1(
    u: UserContext,
    kegiatanId: string,
    idempotencyKey: string,
    approveCleanBatch: boolean,
    catatan: string,
  ) {
    const { kegiatan: keg } = await this.authorizeKegiatan(u.userId, kegiatanId, true);
    this.ensureNotFinalized(keg);
    enforceMaxLen(catatan, 2000, "Catatan Gerbang 1");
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
      idempotency_key: optStr(idempotencyKey),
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
      ringkasan: `Menyetujui Gerbang 1 dan melanjutkan ke pencocokan RAB serta pemeriksaan kepatuhan. ${catatan}`.trim(),
    });
    await this.orch.runAnalysis(sesi.id, kegiatanId);
    return {
      run_id: sesi.id,
      status: STATUS_GATE2_PENDING,
      events_url: `/api/v1/agent/runs/${sesi.id}/events`,
    };
  }

  // ============================================================
  // TEMUAN, KLARIFIKASI, & GERBANG 2
  // ============================================================

  async listTemuan(userId: string, kegiatanId: string): Promise<Temuan[]> {
    await this.authorizeKegiatan(userId, kegiatanId, false);
    return this.repo.listTemuan(kegiatanId);
  }

  async decideTemuan(
    u: UserContext,
    kegiatanId: string,
    temuanId: string,
    keputusan: string,
    alasan: string,
  ): Promise<Temuan> {
    const { kegiatan: keg } = await this.authorizeKegiatan(u.userId, kegiatanId, true);
    this.ensureNotFinalized(keg);
    enforceMaxLen(alasan, 2000, "Alasan keputusan");

    let dbStatus = "";
    if (keputusan === "terima" || keputusan === "diterima") {
      dbStatus = G2_DITERIMA;
    } else if (keputusan === "tolak" || keputusan === "ditolak") {
      if ((alasan ?? "").trim().length < 10) {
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
      optStr(alasan),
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
  }

  async decideGate2(
    u: UserContext,
    kegiatanId: string,
    idempotencyKey: string,
    decisions: Gate2TemuanDecision[],
  ) {
    const { kegiatan: keg } = await this.authorizeKegiatan(u.userId, kegiatanId, true);
    this.ensureNotFinalized(keg);
    if (keg.status !== STATUS_GATE2_PENDING && keg.status !== STATUS_GATE3_PENDING) {
      throw errGateLocked(
        "Gerbang 2 belum aktif; selesaikan Gerbang 1 dan tahap analisis terlebih dahulu.",
      );
    }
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
      idempotency_key: optStr(idempotencyKey),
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
  }

  async listKlarifikasi(userId: string, kegiatanId: string): Promise<Klarifikasi[]> {
    await this.authorizeKegiatan(userId, kegiatanId, false);
    return this.repo.listKlarifikasi(kegiatanId);
  }

  async updateKlarifikasi(
    u: UserContext,
    kegiatanId: string,
    klarifikasiId: string,
    status: string,
    channel: string,
    catatan: string,
  ): Promise<Klarifikasi> {
    const { kegiatan: keg } = await this.authorizeKegiatan(u.userId, kegiatanId, true);
    this.ensureNotFinalized(keg);
    enforceMaxLen(catatan, 2000, "Catatan balasan");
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
      optStr(channel),
      optStr(catatan),
    );
    if (!updated) throw errNotFound("Klarifikasi tidak ditemukan.");
    await this.repo.appendAuditLog({
      kegiatan_id: kegiatanId,
      aktor_tipe: PERAN_BENDAHARA,
      aktor_id: u.userId,
      aktor_label: u.nama,
      kategori: "klarifikasi",
      aksi: `klarifikasi_${status}`,
      ringkasan: `Status klarifikasi diubah menjadi '${status}' (kanal: ${channel}).`,
    });
    return updated;
  }

  // ============================================================
  // DOKUMEN, GERBANG 3, & JEJAK AUDIT
  // ============================================================

  async listDokumen(userId: string, kegiatanId: string): Promise<Dokumen[]> {
    const { peran } = await this.authorizeKegiatan(userId, kegiatanId, false);
    const list = await this.repo.listDokumen(kegiatanId);
    return peran === PERAN_PENINJAU ? list.filter((d) => d.status === DOK_FINAL) : list;
  }

  async previewDokumen(userId: string, kegiatanId: string, docId: string) {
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
  }

  async downloadDokumenSignedUrl(userId: string, kegiatanId: string, docId: string) {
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
  }

  async decideGate3(
    u: UserContext,
    kegiatanId: string,
    idempotencyKey: string,
    aksi: string,
    catatan: string,
  ) {
    const { kegiatan: keg } = await this.authorizeKegiatan(u.userId, kegiatanId, true);
    this.ensureNotFinalized(keg);
    if (keg.status !== STATUS_GATE3_PENDING) {
      throw errGateLocked(
        "Gerbang 3 belum siap. Selesaikan penyusunan draf dokumen terlebih dahulu.",
      );
    }
    enforceMaxLen(catatan, 2000, "Catatan Gerbang 3");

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
        ringkasan: `Menyetujui Gerbang 3 dan mengunci dokumen LPJ sebagai FINAL. ${catatan}`.trim(),
      });
      return { status: STATUS_FINALIZED, dokumen_final: count };
    }

    if (aksi === "revisi") {
      if ((catatan ?? "").trim().length < 10) {
        throw errReasonRequired(
          "Permintaan revisi dokumen wajib menyertakan catatan minimal 10 karakter.",
        );
      }
      const recent = await this.repo.countRecentAgentRuns(kegiatanId, 60);
      if (recent >= 5) throw errRateLimited();
      const sesi = await this.repo.createSesiAgen({
        kegiatan_id: kegiatanId,
        instruksi_pengguna: `Revisi Gerbang 3: ${catatan}`,
        idempotency_key: optStr(idempotencyKey),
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
        ringkasan: `Meminta revisi dokumen LPJ: ${catatan}`,
      });
      await this.orch.runDocGeneration(sesi.id, kegiatanId, catatan);
      return {
        run_id: sesi.id,
        status: STATUS_GATE3_PENDING,
        events_url: `/api/v1/agent/runs/${sesi.id}/events`,
      };
    }

    throw errBadRequest("Aksi Gerbang 3 harus 'setuju' atau 'revisi'.");
  }

  async listAuditLogs(
    userId: string,
    kegiatanId: string,
    aktorTipe = "",
    kategori = "",
    search = "",
  ): Promise<JejakAudit[]> {
    await this.authorizeKegiatan(userId, kegiatanId, false);
    enforceMaxLen(search, 200, "Kata kunci pencarian");
    return this.repo.listAuditLogs(kegiatanId, aktorTipe, kategori, search);
  }
}
