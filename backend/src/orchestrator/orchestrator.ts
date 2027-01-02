import { randomUUID } from "node:crypto";
import {
  callAndDecodeStrict,
  SCHEMA_BACA_BUKTI,
  SCHEMA_COCOKKAN_RAB,
  SCHEMA_MINTA_KLARIFIKASI,
  SCHEMA_NARASI_LPJ,
  STATIC_SYSTEM_PROMPT,
  validateBacaBukti,
  validateCocokkanRAB,
  validateMintaKlarifikasi,
  validateNarasiLPJ,
  type AIProvider,
  type CocokkanRABOutput,
} from "../ai/deepseek";
import { buildDOCX, type AttachmentImage } from "../docgen/docx";
import { buildXLSX } from "../docgen/xlsx";
import {
  COCOK_AMBIGU,
  COCOK_BELUM,
  COCOK_DI_LUAR_POS,
  COCOK_SELISIH,
  COCOK_SESUAI,
  EKSTRAKSI_EXTRACTED,
  EKSTRAKSI_FAILED,
  EKSTRAKSI_PROCESSING,
  EKSTRAKSI_REJECTED,
  EKSTRAKSI_UPLOADED,
  G1_DIKOREKSI,
  G1_DISETUJUI,
  G1_MENUNGGU,
  G2_DIKOREKSI,
  SESI_FAILED,
  SESI_RUNNING,
  SESI_WAITING_GATE,
  STATUS_ANALYZING,
  STATUS_EXTRACTING,
  STATUS_GATE1_PENDING,
  STATUS_GATE2_PENDING,
  STATUS_GATE3_PENDING,
  STATUS_GENERATING_DOCS,
  type AturanBukti,
  type Bukti,
  type Kegiatan,
  type Klarifikasi,
  type Organisasi,
  type PosRAB,
  type Temuan,
  type Transaksi,
} from "../domain/models";
import type { PostgresRepo } from "../repo/postgres";
import {
  BUCKET_BUKTI_TRANSAKSI,
  BUCKET_DOKUMEN_LPJ,
  type StorageClient,
} from "../repo/storage";
import { checkReceiptArithmetic, maxAllowedUnitPrice } from "../rules/arithmetic";
import { evaluateCompliance, mergeFindings } from "../rules/engine";
import { formatRupiah, wrapUntrustedReceiptData } from "../rules/sanitize";

function tokenize(s: string): Set<string> {
  const out = new Set<string>();
  for (const raw of s.toLowerCase().split(/\s+/)) {
    const clean = raw.replace(/^[,.;:()/-]+|[,.;:()/-]+$/g, "");
    if (clean.length >= 3) out.add(clean);
  }
  return out;
}

function fallbackMatchRAB(tx: Transaksi, posList: PosRAB[]): CocokkanRABOutput {
  let bestScore = 0;
  let secondScore = 0;
  let bestId = "";
  const tokens = tokenize(tx.uraian);

  for (const r of posList) {
    let score = 0;
    if (r.kategori === tx.kategori) score += 0.45;
    const posTokens = tokenize(r.nama_pos);
    let overlap = 0;
    for (const tok of tokens) {
      if (posTokens.has(tok)) overlap++;
    }
    if (tokens.size > 0) score += 0.55 * (overlap / tokens.size);
    if (score > bestScore) {
      secondScore = bestScore;
      bestScore = score;
      bestId = r.id;
    } else if (score > secondScore) {
      secondScore = score;
    }
  }

  if (bestScore >= 0.8 && bestScore - secondScore >= 0.15) {
    return {
      pos_rab_id: bestId,
      status_cocok: COCOK_SESUAI,
      skor_keyakinan: bestScore,
      selisih_harga_satuan: 0,
      alasan: "Cocok berdasarkan kategori dan kemiripan uraian item.",
    };
  }
  if (bestScore >= 0.5) {
    return {
      pos_rab_id: null,
      status_cocok: COCOK_AMBIGU,
      skor_keyakinan: bestScore,
      selisih_harga_satuan: 0,
      alasan: "Terdapat beberapa kandidat Pos RAB; mohon tentukan di Gerbang 2.",
    };
  }
  return {
    pos_rab_id: null,
    status_cocok: COCOK_DI_LUAR_POS,
    skor_keyakinan: bestScore,
    selisih_harga_satuan: 0,
    alasan: "Item tidak cocok dengan Pos RAB mana pun.",
  };
}

/**
 * Orkestrator Serverless-Safe (Vercel Fluid Compute 300s):
 * Menjalankan setiap tahap secara bounded-parallel lalu menyimpan progres ke Supabase DB
 * sehingga 100% deterministik tanpa ketergantungan background goroutine/in-memory queue.
 */
export class Orchestrator {
  constructor(
    private readonly repo: PostgresRepo,
    private readonly storage: StorageClient,
    private readonly aiProvider: AIProvider,
    private readonly concurrency = 4,
  ) {}

  async runExtraction(runId: string, kegiatanId: string): Promise<void> {
    const buktiList = await this.repo.listBukti(kegiatanId);
    const pending = buktiList.filter((b) => b.status_ekstraksi === EKSTRAKSI_UPLOADED);
    const total = pending.length;

    await this.repo.updateKegiatanStatus(kegiatanId, STATUS_EXTRACTING);
    await this.repo.updateSesiAgenProgress(runId, SESI_RUNNING, STATUS_EXTRACTING, 0, total, null);

    let completed = 0;
    const queue = [...pending];
    const workerCount = Math.min(Math.max(this.concurrency, 1), Math.max(pending.length, 1));

    const runWorker = async () => {
      while (queue.length > 0) {
        const b = queue.shift();
        if (!b) break;
        await this.processSingleReceipt(runId, kegiatanId, b);
        completed++;
        await this.repo.updateSesiAgenProgress(
          runId,
          SESI_RUNNING,
          STATUS_EXTRACTING,
          completed,
          total,
          null,
        );
      }
    };

    await Promise.all(Array.from({ length: workerCount }, () => runWorker()));

    await this.repo.updateKegiatanStatus(kegiatanId, STATUS_GATE1_PENDING);
    await this.repo.updateSesiAgenProgress(
      runId,
      SESI_WAITING_GATE,
      STATUS_GATE1_PENDING,
      completed,
      total,
      null,
    );
    await this.repo.appendAuditLog({
      kegiatan_id: kegiatanId,
      aktor_tipe: "agen",
      aktor_label: "Orkestrator LPJin",
      kategori: "gerbang",
      aksi: "gate_1_waiting",
      ringkasan: `Ekstraksi selesai (${completed}/${total} bukti). Menunggu tinjauan Bendahara di Gerbang 1.`,
    });
  }

  private async processSingleReceipt(runId: string, kegiatanId: string, b: Bukti): Promise<void> {
    const start = Date.now();
    const modelName = this.aiProvider.name();
    await this.repo.updateBuktiExtraction(b.id, EKSTRAKSI_PROCESSING);

    let rawImg: Uint8Array;
    try {
      rawImg = await this.storage.download(BUCKET_BUKTI_TRANSAKSI, b.storage_path);
    } catch (err) {
      console.error(`[orchestrator] storage read failed for ${b.kode_bukti}:`, err);
      await this.recordReceiptFailure(
        runId,
        kegiatanId,
        b,
        modelName,
        Date.now() - start,
        "STORAGE_READ_ERROR",
        "Gagal membaca berkas bukti dari penyimpanan.",
      );
      return;
    }

    try {
      const { value: parsed, resp } = await callAndDecodeStrict(
        this.aiProvider,
        {
          systemPrompt: STATIC_SYSTEM_PROMPT,
          userPrompt:
            "Ekstrak seluruh data nota/struk transaksi pada gambar terlampir sesuai skema JSON BacaBuktiOutput. Jangan menebak angka yang tidak terbaca; beri skor keyakinan rendah (< 0.80) jika ragu.",
          images: [{ mimeType: b.mime_type, base64Data: Buffer.from(rawImg).toString("base64") }],
          temperature: 0,
          schemaName: "BacaBuktiOutput",
          jsonSchema: SCHEMA_BACA_BUKTI,
        },
        validateBacaBukti,
      );

      const { selisihAritmetika } = checkReceiptArithmetic(
        parsed.daftar_item,
        parsed.pajak,
        parsed.biaya_admin,
        parsed.diskon,
        parsed.total_nominal,
      );

      let qty = 1;
      let satuan = "paket";
      let hargaSatuan = parsed.total_nominal;
      let uraian = "Pembelian kegiatan";

      if (parsed.daftar_item.length === 1) {
        const it = parsed.daftar_item[0];
        if (it.qty > 0) qty = it.qty;
        if (it.satuan.trim()) satuan = it.satuan.trim();
        hargaSatuan = it.harga_satuan;
        uraian = it.nama;
      } else if (parsed.daftar_item.length > 1) {
        const names = parsed.daftar_item.map((it) => it.nama.trim()).filter(Boolean);
        if (names.length > 0) uraian = names.join(", ");
      } else if (parsed.nama_merchant) {
        uraian = `Belanja di ${parsed.nama_merchant}`;
      }

      await this.repo.updateBuktiExtraction(b.id, EKSTRAKSI_EXTRACTED, parsed);
      await this.repo.createTransaksi({
        kegiatan_id: kegiatanId,
        bukti_id: b.id,
        tanggal_transaksi: parsed.tanggal_transaksi,
        nama_merchant: parsed.nama_merchant,
        uraian,
        kategori: parsed.kategori_saran,
        metode_pembayaran: parsed.metode_pembayaran,
        qty,
        satuan,
        harga_satuan: hargaSatuan,
        pajak: parsed.pajak,
        biaya_admin: parsed.biaya_admin,
        diskon: parsed.diskon,
        total_nominal: parsed.total_nominal,
        line_items: parsed.daftar_item,
        ada_stempel_atau_ttd: parsed.ada_stempel_atau_ttd,
        kelengkapan_rincian_item: parsed.kelengkapan_rincian_item,
        confidence: parsed.confidence_per_field,
        selisih_aritmetika: selisihAritmetika,
        status_gerbang_1: G1_MENUNGGU,
        status_cocok_rab: COCOK_BELUM,
      });

      const dur = Date.now() - start;
      await this.repo.createEksekusiTool({
        sesi_agen_id: runId,
        kegiatan_id: kegiatanId,
        nama_tool: "baca_bukti",
        provider_model: modelName,
        status: "done",
        durasi_ms: dur,
        input_ringkas: { bukti_kode: b.kode_bukti },
        output_ringkas: {
          total_nominal: parsed.total_nominal,
          selisih_aritmetika: selisihAritmetika,
          tokens: resp.promptTokens + resp.outputTokens,
        },
      });
      await this.repo.appendAuditLog({
        kegiatan_id: kegiatanId,
        aktor_tipe: "agen",
        aktor_label: modelName,
        kategori: "tool_call",
        aksi: "baca_bukti",
        ringkasan: `Membaca ${b.kode_bukti}: nominal ${formatRupiah(parsed.total_nominal)} (selisih aritmetika: ${selisihAritmetika}).`,
      });
    } catch (err) {
      console.error(`[orchestrator] receipt extraction failed for ${b.kode_bukti}:`, err);
      await this.recordReceiptFailure(
        runId,
        kegiatanId,
        b,
        modelName,
        Date.now() - start,
        "AI_EXTRACTION_FAILED",
        "Gagal mengekstrak data bukti secara otomatis. Gunakan jalur Isi Manual.",
      );
    }
  }

  private async recordReceiptFailure(
    runId: string,
    kegiatanId: string,
    b: Bukti,
    model: string,
    dur: number,
    code: string,
    detail: string,
  ): Promise<void> {
    await this.repo.updateBuktiExtraction(b.id, EKSTRAKSI_FAILED);
    await this.repo.createEksekusiTool({
      sesi_agen_id: runId,
      kegiatan_id: kegiatanId,
      nama_tool: "baca_bukti",
      provider_model: model,
      status: "failed",
      durasi_ms: dur,
      input_ringkas: { bukti_kode: b.kode_bukti },
      error_detail: detail,
    });
    await this.repo.appendAuditLog({
      kegiatan_id: kegiatanId,
      aktor_tipe: "agen",
      aktor_label: model,
      kategori: "tool_call",
      aksi: "baca_bukti_failed",
      ringkasan: `Ekstraksi ${b.kode_bukti} gagal (${code}). Jalur Isi Manual tersedia di Gerbang 1.`,
    });
  }

  async runAnalysis(runId: string, kegiatanId: string): Promise<void> {
    const keg = await this.repo.getKegiatan(kegiatanId);
    const aturan = await this.repo.getAturanBukti(kegiatanId);
    if (!keg || !aturan) return;

    const posList = await this.repo.listPosRABWithRealisasi(kegiatanId);
    let txList = await this.repo.listTransaksi(kegiatanId);

    await this.repo.updateKegiatanStatus(kegiatanId, STATUS_ANALYZING);
    await this.repo.updateSesiAgenProgress(
      runId,
      SESI_RUNNING,
      STATUS_ANALYZING,
      0,
      txList.length,
      null,
    );

    const posMap = new Map<string, PosRAB>(posList.map((r) => [r.id, r]));

    // Tahap 3A: cocokkan_rab
    for (const tx of txList) {
      if (tx.status_gerbang_1 !== G1_DISETUJUI && tx.status_gerbang_1 !== G1_DIKOREKSI) continue;
      if (tx.pos_rab_id && (tx.skor_cocok_rab ?? 0) >= 0.999) {
        const rab = posMap.get(tx.pos_rab_id);
        if (rab) {
          tx.selisih_harga_satuan = tx.harga_satuan - rab.harga_satuan;
          const maxUnit = maxAllowedUnitPrice(rab.harga_satuan, aturan.toleransi_selisih_harga_persen);
          tx.status_cocok_rab = tx.harga_satuan > maxUnit ? COCOK_SELISIH : COCOK_SESUAI;
          await this.repo.updateTransaksi(tx);
        }
        continue;
      }
      await this.matchSingleTransaction(runId, kegiatanId, tx, posList, posMap, aturan);
    }

    // Rule engine deterministik R-01..R-08
    txList = await this.repo.listTransaksi(kegiatanId);
    const startRule = Date.now();
    const freshFindings = evaluateCompliance(keg, aturan, posMap, txList);
    const existingFindings = await this.repo.listTemuan(kegiatanId);
    const mergePlan = mergeFindings(existingFindings, freshFindings);

    await this.repo.markTemuanResolved(mergePlan.toMarkResolved);
    let insertedCount = 0;
    for (const cf of mergePlan.toInsert) {
      await this.repo.createTemuan({
        kegiatan_id: kegiatanId,
        transaksi_id: cf.transaksi_id,
        kode_aturan: cf.kode_aturan,
        keparahan: cf.keparahan,
        penjelasan: cf.penjelasan,
        saran_tindak_lanjut: cf.saran_tindak_lanjut,
        perlu_klarifikasi: cf.perlu_klarifikasi,
      });
      insertedCount++;
    }
    await this.repo.clearPerluPeriksaUlang(kegiatanId);

    await this.repo.createEksekusiTool({
      sesi_agen_id: runId,
      kegiatan_id: kegiatanId,
      nama_tool: "periksa_bukti",
      provider_model: "ts-deterministic",
      status: "done",
      durasi_ms: Date.now() - startRule,
      output_ringkas: {
        temuan_baru: insertedCount,
        temuan_terselesaikan: mergePlan.toMarkResolved.length,
      },
    });

    // Tahap 3B: Cabang kondisional minta_klarifikasi
    const allFindings = await this.repo.listTemuan(kegiatanId);
    const existingKlar = await this.repo.listKlarifikasi(kegiatanId);
    const klarByTemuan = new Set(existingKlar.map((k) => k.temuan_id));
    const txById = new Map<string, Transaksi>(txList.map((tx) => [tx.id, tx]));

    let draftCount = 0;
    for (const tm of allFindings) {
      if (!tm.perlu_klarifikasi || tm.status_gerbang_2 === G2_DIKOREKSI || klarByTemuan.has(tm.id)) {
        continue;
      }
      const tx = txById.get(tm.transaksi_id);
      if (tx) {
        await this.generateClarificationDraft(runId, keg, tm, tx);
        draftCount++;
      }
    }

    await this.repo.updateKegiatanStatus(kegiatanId, STATUS_GATE2_PENDING);
    await this.repo.updateSesiAgenProgress(
      runId,
      SESI_WAITING_GATE,
      STATUS_GATE2_PENDING,
      txList.length,
      txList.length,
      null,
    );
    await this.repo.appendAuditLog({
      kegiatan_id: kegiatanId,
      aktor_tipe: "agen",
      aktor_label: "Orkestrator LPJin",
      kategori: "gerbang",
      aksi: "gate_2_waiting",
      ringkasan: `Pemeriksaan kepatuhan selesai: ${allFindings.length} temuan aktif, ${draftCount} draf klarifikasi terkunci. Menunggu Gerbang 2.`,
    });
  }

  private async matchSingleTransaction(
    runId: string,
    kegiatanId: string,
    tx: Transaksi,
    posList: PosRAB[],
    posMap: Map<string, PosRAB>,
    aturan: AturanBukti,
  ): Promise<void> {
    const start = Date.now();
    const kandidat = posList.map((r) => ({
      pos_rab_id: r.id,
      kode_pos: r.kode_pos,
      nama_pos: r.nama_pos,
      kategori: r.kategori,
      harga_satuan_rab: r.harga_satuan,
      sisa_pagu_pos: r.sisa_pagu_pos ?? r.total_anggaran,
    }));
    const untrusted = wrapUntrustedReceiptData(
      `merchant=${tx.nama_merchant ?? ""} | uraian=${tx.uraian} | kategori=${tx.kategori} | qty=${tx.qty.toFixed(2)} | harga_satuan=${tx.harga_satuan} | total=${tx.total_nominal}`,
    );

    let out: CocokkanRABOutput;
    let providerUsed = this.aiProvider.name();
    try {
      const { value } = await callAndDecodeStrict(
        this.aiProvider,
        {
          systemPrompt: STATIC_SYSTEM_PROMPT,
          userPrompt: `Cocokkan transaksi berikut ke daftar kandidat Pos RAB.\nTransaksi:\n${untrusted}\n\nKandidat Pos RAB:\n${JSON.stringify(kandidat)}\n\nKembalikan JSON sesuai skema CocokkanRABOutput.`,
          temperature: 0,
          schemaName: "CocokkanRABOutput",
          jsonSchema: SCHEMA_COCOKKAN_RAB,
        },
        validateCocokkanRAB,
      );
      out = value;
    } catch {
      providerUsed = "ts-deterministic-fallback";
      out = fallbackMatchRAB(tx, posList);
    }

    const score = Math.round(out.skor_keyakinan * 1000) / 1000;
    tx.skor_cocok_rab = score;
    tx.alasan_cocok_rab = out.alasan;

    if (out.pos_rab_id && posMap.has(out.pos_rab_id) && score >= 0.8) {
      const rab = posMap.get(out.pos_rab_id)!;
      tx.pos_rab_id = rab.id;
      tx.selisih_harga_satuan = tx.harga_satuan - rab.harga_satuan;
      const maxUnit = maxAllowedUnitPrice(rab.harga_satuan, aturan.toleransi_selisih_harga_persen);
      tx.status_cocok_rab = tx.harga_satuan > maxUnit ? COCOK_SELISIH : COCOK_SESUAI;
    } else if (score >= 0.5) {
      tx.pos_rab_id = null;
      tx.status_cocok_rab = COCOK_AMBIGU;
    } else {
      tx.pos_rab_id = null;
      tx.status_cocok_rab = COCOK_DI_LUAR_POS;
    }

    await this.repo.updateTransaksi(tx);
    await this.repo.createEksekusiTool({
      sesi_agen_id: runId,
      kegiatan_id: kegiatanId,
      nama_tool: "cocokkan_rab",
      provider_model: providerUsed,
      status: "done",
      durasi_ms: Date.now() - start,
      output_ringkas: { transaksi_id: tx.id, status_cocok: tx.status_cocok_rab, skor: score },
    });
  }

  private async generateClarificationDraft(
    runId: string,
    keg: Kegiatan,
    tm: Temuan,
    tx: Transaksi,
  ): Promise<void> {
    const start = Date.now();
    const untrusted = wrapUntrustedReceiptData(
      `uraian=${tx.uraian} | nominal=${formatRupiah(tx.total_nominal)} | penjelasan=${tm.penjelasan}`,
    );

    let subjek = `Klarifikasi Bukti ${tx.kode_bukti ?? ""} — ${keg.nama}`;
    let draf = `Halo, terkait LPJ kegiatan ${keg.nama} untuk bukti ${tx.kode_bukti ?? ""} (${tx.uraian} sebesar ${formatRupiah(tx.total_nominal)}), sistem pemeriksaan menemukan catatan (${tm.kode_aturan}): ${tm.penjelasan} Mohon bantuannya untuk mengirimkan rincian atau bukti tambahan agar dapat segera kami selesaikan. Terima kasih.`;
    let buktiDiminta = ["Foto nota rincian yang jelas", "Penjelasan singkat terkait temuan"];
    let providerUsed = this.aiProvider.name();

    try {
      const { value } = await callAndDecodeStrict(
        this.aiProvider,
        {
          systemPrompt: STATIC_SYSTEM_PROMPT,
          userPrompt: `Susun draf pesan klarifikasi singkat, sopan, dalam Bahasa Indonesia untuk panitia kegiatan '${keg.nama}'.\nTemuan (${tm.kode_aturan}):\n${untrusted}\nKembalikan JSON sesuai skema MintaKlarifikasiOutput dengan temuan_id='${tm.id}'.`,
          temperature: 0.3,
          schemaName: "MintaKlarifikasiOutput",
          jsonSchema: SCHEMA_MINTA_KLARIFIKASI,
        },
        validateMintaKlarifikasi,
      );
      subjek = value.subjek_email;
      draf = value.draf_pesan;
      buktiDiminta = value.bukti_tambahan_diminta;
    } catch {
      providerUsed = "ts-deterministic-fallback";
    }

    await this.repo.upsertKlarifikasi({
      kegiatan_id: keg.id,
      temuan_id: tm.id,
      subjek_email: subjek,
      draf_pesan: draf,
      bukti_tambahan_diminta: buktiDiminta,
    });
    await this.repo.createEksekusiTool({
      sesi_agen_id: runId,
      kegiatan_id: keg.id,
      nama_tool: "minta_klarifikasi",
      provider_model: providerUsed,
      status: "done",
      durasi_ms: Date.now() - start,
    });
  }

  async runDocGeneration(
    runId: string,
    kegiatanId: string,
    catatanRevisi = "",
  ): Promise<void> {
    const keg = await this.repo.getKegiatan(kegiatanId);
    if (!keg) return;
    const org = await this.repo.getOrganisasi(keg.organisasi_id);
    if (!org) return;

    const [posList, txList, buktiList, temuanList, klarList, auditList] = await Promise.all([
      this.repo.listPosRABWithRealisasi(kegiatanId),
      this.repo.listTransaksi(kegiatanId),
      this.repo.listBukti(kegiatanId),
      this.repo.listTemuan(kegiatanId),
      this.repo.listKlarifikasi(kegiatanId),
      this.repo.listAuditLogs(kegiatanId),
    ]);

    const buktiMap = new Map<string, Bukti>(buktiList.map((b) => [b.id, b]));
    const klarMap = new Map<string, Klarifikasi>(klarList.map((kl) => [kl.temuan_id, kl]));

    await this.repo.updateKegiatanStatus(kegiatanId, STATUS_GENERATING_DOCS);
    await this.repo.updateSesiAgenProgress(
      runId,
      SESI_RUNNING,
      STATUS_GENERATING_DOCS,
      0,
      2,
      null,
    );

    const catPtr = catatanRevisi.trim() ? catatanRevisi.trim() : null;

    // 1. buat_xlsx
    const startX = Date.now();
    const versiX = await this.repo.nextDokumenVersi(kegiatanId, "xlsx");
    let xlsxRes;
    try {
      xlsxRes = await buildXLSX({
        organisasi: org,
        kegiatan: keg,
        posRAB: posList,
        transaksi: txList,
        buktiMap,
        temuan: temuanList,
        klarifikasi: klarMap,
        auditLogs: auditList,
      });
      const pathX = `${keg.organisasi_id}/${keg.id}/${randomUUID()}.xlsx`;
      await this.storage.upload(
        BUCKET_DOKUMEN_LPJ,
        pathX,
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        xlsxRes.bytes,
      );
      await this.repo.supersedeDraftDokumen(kegiatanId, "xlsx");
      await this.repo.createDokumen({
        kegiatan_id: kegiatanId,
        jenis: "xlsx",
        versi: versiX,
        storage_path: pathX,
        ukuran_byte: xlsxRes.bytes.length,
        catatan_revisi: catPtr,
        checksum_sha256: xlsxRes.sha256,
      });
      await this.repo.createEksekusiTool({
        sesi_agen_id: runId,
        kegiatan_id: kegiatanId,
        nama_tool: "buat_xlsx",
        provider_model: "ts-deterministic",
        status: "done",
        durasi_ms: Date.now() - startX,
      });
    } catch (err) {
      console.error(`[orchestrator] buildXLSX failed for kegiatan ${kegiatanId}:`, err);
      await this.repo.updateSesiAgenProgress(
        runId,
        SESI_FAILED,
        STATUS_GENERATING_DOCS,
        0,
        2,
        "Gagal menyusun dokumen buku kas (XLSX).",
      );
      return;
    }

    // 2. buat_docx
    const startD = Date.now();
    const versiD = await this.repo.nextDokumenVersi(kegiatanId, "docx");
    const lampiran: AttachmentImage[] = [];
    for (const tx of txList) {
      if (tx.status_gerbang_1 !== G1_DISETUJUI && tx.status_gerbang_1 !== G1_DIKOREKSI) continue;
      const b = buktiMap.get(tx.bukti_id);
      if (!b || b.status_ekstraksi === EKSTRAKSI_REJECTED) continue;
      let rawBytes: Uint8Array = new Uint8Array();
      try {
        rawBytes = await this.storage.download(BUCKET_BUKTI_TRANSAKSI, b.storage_path);
      } catch {
        // tetap lanjut tanpa gambar jika storage download gagal
      }
      lampiran.push({
        kodeBukti: b.kode_bukti,
        uraian: tx.uraian,
        tanggal: tx.tanggal_transaksi || "-",
        nominal: tx.total_nominal,
        mimeType: b.mime_type,
        rawBytes,
      });
    }

    const { pendahuluan, penutup } = await this.generateGroundedNarrative(
      org,
      keg,
      lampiran.length,
      xlsxRes.totalPengeluaran,
      catatanRevisi,
    );

    try {
      const docxRes = await buildDOCX({
        organisasi: org,
        kegiatan: keg,
        posRAB: posList,
        transaksi: txList,
        buktiMap,
        temuan: temuanList,
        pendahuluan,
        penutup,
        versi: versiD,
        catatanRevisi,
        lampiran,
      });
      const pathD = `${keg.organisasi_id}/${keg.id}/${randomUUID()}.docx`;
      await this.storage.upload(
        BUCKET_DOKUMEN_LPJ,
        pathD,
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        docxRes.bytes,
      );
      await this.repo.supersedeDraftDokumen(kegiatanId, "docx");
      await this.repo.createDokumen({
        kegiatan_id: kegiatanId,
        jenis: "docx",
        versi: versiD,
        storage_path: pathD,
        ukuran_byte: docxRes.bytes.length,
        catatan_revisi: catPtr,
        checksum_sha256: docxRes.sha256,
      });
      await this.repo.createEksekusiTool({
        sesi_agen_id: runId,
        kegiatan_id: kegiatanId,
        nama_tool: "buat_docx",
        provider_model: "ts-deterministic",
        status: "done",
        durasi_ms: Date.now() - startD,
      });
    } catch (err) {
      console.error(`[orchestrator] buildDOCX failed for kegiatan ${kegiatanId}:`, err);
      await this.repo.updateSesiAgenProgress(
        runId,
        SESI_FAILED,
        STATUS_GENERATING_DOCS,
        1,
        2,
        "Gagal menyusun draf dokumen LPJ (DOCX).",
      );
      return;
    }

    await this.repo.updateKegiatanStatus(kegiatanId, STATUS_GATE3_PENDING);
    await this.repo.updateSesiAgenProgress(
      runId,
      SESI_WAITING_GATE,
      STATUS_GATE3_PENDING,
      2,
      2,
      null,
    );
    await this.repo.appendAuditLog({
      kegiatan_id: kegiatanId,
      aktor_tipe: "agen",
      aktor_label: "Orkestrator LPJin",
      kategori: "dokumen",
      aksi: "generate_docs",
      ringkasan: `Buku kas XLSX v${versiX} dan draf LPJ DOCX v${versiD} selesai disusun. Menunggu persetujuan Gerbang 3.`,
    });
  }

  private async generateGroundedNarrative(
    org: Organisasi,
    keg: Kegiatan,
    txCount: number,
    totalRealisasi: number,
    catatanRevisi: string,
  ): Promise<{ pendahuluan: string; penutup: string }> {
    let facts = `Organisasi: ${org.nama} (${org.institusi}). Kegiatan: ${keg.nama}. Periode: ${keg.tanggal_mulai} s.d. ${keg.tanggal_selesai}. Pagu: ${formatRupiah(keg.pagu_dana)}. Realisasi: ${formatRupiah(totalRealisasi)} (${txCount} transaksi disetujui). Saldo akhir: ${formatRupiah(keg.pagu_dana - totalRealisasi)}.`;
    if (catatanRevisi.trim()) {
      facts += ` Catatan revisi Bendahara: ${catatanRevisi.trim()}`;
    }
    const wrappedFacts = wrapUntrustedReceiptData(facts);
    try {
      const { value } = await callAndDecodeStrict(
        this.aiProvider,
        {
          systemPrompt: STATIC_SYSTEM_PROMPT,
          userPrompt: `Susun narasi ringkas formal Bahasa Indonesia untuk Bab I Pendahuluan dan Bab IV Penutup LPJ HANYA berdasarkan fakta berikut tanpa menambahkan angka baru:\n${wrappedFacts}\nKembalikan JSON sesuai skema NarasiLPJOutput.`,
          temperature: 0.3,
          schemaName: "NarasiLPJOutput",
          jsonSchema: SCHEMA_NARASI_LPJ,
        },
        validateNarasiLPJ,
      );
      return { pendahuluan: value.pendahuluan, penutup: value.penutup };
    } catch {
      return { pendahuluan: "", penutup: "" };
    }
  }
}
