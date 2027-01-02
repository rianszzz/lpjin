import { describe, expect, test } from "bun:test";
import ExcelJS from "exceljs";
import { buildDOCX, buildHTMLPreview } from "../src/docgen/docx";
import { computeProportionalInches } from "../src/docgen/image";
import { buildXLSX } from "../src/docgen/xlsx";
import {
  COCOK_SESUAI,
  G1_DISETUJUI,
  type Bukti,
  type Kegiatan,
  type Organisasi,
  type PosRAB,
  type Transaksi,
} from "../src/domain/models";

const org: Organisasi = {
  id: "o1",
  nama: "HMIF Gunadarma",
  institusi: "Universitas Gunadarma",
  created_at: new Date().toISOString(),
};

const keg: Kegiatan = {
  id: "k1",
  organisasi_id: "o1",
  nama: "Workshop AI Kampus",
  tanggal_mulai: "2026-10-10",
  tanggal_selesai: "2026-10-12",
  pagu_dana: 1500000,
  nama_ketua: "Raka",
  nama_bendahara: "Sinta",
  nama_pembina: "Dr. Budi",
  kuota_bukti: 50,
  status: "gate_3_pending",
  created_by: "u1",
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
};

const pos: PosRAB = {
  id: "p1",
  kegiatan_id: "k1",
  kode_pos: "POS-01",
  nama_pos: "Konsumsi Peserta",
  kategori: "konsumsi",
  qty: 40,
  satuan: "box",
  harga_satuan: 25000,
  total_anggaran: 1000000,
  created_at: new Date().toISOString(),
};

const bukti: Bukti = {
  id: "b1",
  kegiatan_id: "k1",
  kode_bukti: "BKT-001",
  storage_path: "o1/k1/b1.png",
  nama_file_asli: "nota.png",
  mime_type: "image/png",
  ukuran_byte: 100,
  file_sha256: "abc",
  status_ekstraksi: "extracted",
  is_duplikat_hash: false,
  uploaded_by: "u1",
  created_at: new Date().toISOString(),
};

const tx: Transaksi = {
  id: "t1",
  kegiatan_id: "k1",
  bukti_id: "b1",
  kode_bukti: "BKT-001",
  pos_rab_id: "p1",
  tanggal_transaksi: "2026-10-10",
  nama_merchant: "=EVIL_FORMULA()",
  uraian: "Konsumsi Snack",
  kategori: "konsumsi",
  metode_pembayaran: "transfer",
  qty: 10,
  satuan: "box",
  harga_satuan: 25000,
  pajak: 0,
  biaya_admin: 0,
  diskon: 0,
  total_nominal: 250000,
  line_items: [],
  ada_stempel_atau_ttd: "ya",
  kelengkapan_rincian_item: "lengkap",
  confidence: { tanggal_transaksi: 0.99, nama_merchant: 0.99, total_nominal: 0.99, daftar_item: 0.99 },
  selisih_aritmetika: false,
  status_gerbang_1: G1_DISETUJUI,
  status_cocok_rab: COCOK_SESUAI,
  selisih_harga_satuan: 0,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
};

describe("Document Generators (XLSX 4-sheet & DOCX + Image Resize)", () => {
  test("computeProportionalInches keeps aspect ratio within bounds", () => {
    const { widthInch, heightInch } = computeProportionalInches(800, 2000);
    expect(heightInch).toBeLessThanOrEqual(6.5);
    expect(widthInch).toBeLessThanOrEqual(5.5);
    expect(Math.abs(widthInch / heightInch - 800 / 2000)).toBeLessThan(0.001);
  });

  test("buildXLSX generates 4 sheets with formulas and formula-injection sanitization", async () => {
    const out = await buildXLSX({
      organisasi: org,
      kegiatan: keg,
      posRAB: [pos],
      transaksi: [tx],
      buktiMap: new Map([[bukti.id, bukti]]),
      temuan: [],
      klarifikasi: new Map(),
      auditLogs: [],
    });
    expect(out.checksumSeimbang).toBe(true);
    expect(out.totalPengeluaran).toBe(250000);
    expect(out.bytes.length).toBeGreaterThan(2000);

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(Buffer.from(out.bytes) as unknown as ExcelJS.Buffer);
    expect(wb.worksheets.map((w) => w.name)).toEqual([
      "Ringkasan RAB vs Realisasi",
      "Buku Kas Umum",
      "Temuan & Klarifikasi",
      "Jejak Audit",
    ]);
    const merchantCell = wb.getWorksheet("Buku Kas Umum")!.getCell("G3").value;
    expect(merchantCell).toBe("'=EVIL_FORMULA()");
  });

  test("buildDOCX creates valid ZIP DOCX & buildHTMLPreview escapes XSS", async () => {
    const out = await buildDOCX({
      organisasi: org,
      kegiatan: keg,
      posRAB: [pos],
      transaksi: [tx],
      buktiMap: new Map([[bukti.id, bukti]]),
      temuan: [],
      versi: 1,
    });
    // DOCX is a ZIP file (PK\x03\x04)
    expect(out.bytes[0]).toBe(0x50);
    expect(out.bytes[1]).toBe(0x4b);

    const html = buildHTMLPreview({
      organisasi: org,
      kegiatan: { ...keg, nama: "<script>alert(1)</script>" },
      posRAB: [pos],
      transaksi: [tx],
      buktiMap: new Map(),
      temuan: [],
      versi: 1,
    });
    expect(html.includes("<script>")).toBe(false);
    expect(html.includes("&lt;script&gt;")).toBe(true);
  });
});
