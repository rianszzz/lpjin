import { createHash } from "node:crypto";
import ExcelJS from "exceljs";
import {
  EKSTRAKSI_REJECTED,
  G1_DIKOREKSI,
  G1_DISETUJUI,
  type Bukti,
  type JejakAudit,
  type Kegiatan,
  type Klarifikasi,
  type Organisasi,
  type PosRAB,
  type Temuan,
  type Transaksi,
} from "../domain/models";
import { sanitizeExcelCell } from "../rules/sanitize";

export interface XLSXInput {
  organisasi: Organisasi;
  kegiatan: Kegiatan;
  posRAB: PosRAB[];
  transaksi: Transaksi[];
  buktiMap: Map<string, Bukti>;
  temuan: Temuan[];
  klarifikasi: Map<string, Klarifikasi>;
  auditLogs: JejakAudit[];
}

export interface XLSXOutput {
  bytes: Uint8Array;
  sha256: string;
  totalPengeluaran: number;
  totalBarisTransaksi: number;
  checksumSeimbang: boolean;
}

function formatWIB(iso?: string): string {
  const d = iso ? new Date(iso) : new Date();
  const wib = new Date(d.getTime() + 7 * 3600 * 1000);
  return wib.toISOString().replace("T", " ").slice(0, 19);
}

function styleHeaderRow(ws: ExcelJS.Worksheet, headers: string[]) {
  const row = ws.getRow(1);
  headers.forEach((h, i) => {
    const cell = row.getCell(i + 1);
    cell.value = h;
    cell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 11 };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F5C4D" } };
    cell.alignment = { horizontal: "left", vertical: "middle", wrapText: true };
  });
}

/**
 * Menyusun Buku Kas Umum 4 sheet berumus deterministik dengan proteksi SEC-09 & checksum internal (TRD Bab 6.1).
 */
export async function buildXLSX(input: XLSXInput): Promise<XLSXOutput> {
  const approvedTx: Transaksi[] = [];
  let sumPengeluaran = 0;
  const realisasiByPos = new Map<string, number>();
  const posById = new Map<string, PosRAB>(input.posRAB.map((r) => [r.id, r]));

  for (const tx of input.transaksi) {
    if (tx.status_gerbang_1 !== G1_DISETUJUI && tx.status_gerbang_1 !== G1_DIKOREKSI) continue;
    const b = input.buktiMap.get(tx.bukti_id);
    if (b && b.status_ekstraksi === EKSTRAKSI_REJECTED) continue;
    approvedTx.push(tx);
    sumPengeluaran += tx.total_nominal;
    if (tx.pos_rab_id) {
      realisasiByPos.set(tx.pos_rab_id, (realisasiByPos.get(tx.pos_rab_id) ?? 0) + tx.total_nominal);
    }
  }

  let sumMapped = 0;
  for (const r of input.posRAB) {
    sumMapped += realisasiByPos.get(r.id) ?? 0;
  }
  let sumUnmapped = 0;
  for (const tx of approvedTx) {
    if (!tx.pos_rab_id) sumUnmapped += tx.total_nominal;
  }
  if (sumMapped + sumUnmapped !== sumPengeluaran) {
    throw new Error(
      `checksum buku kas tidak seimbang: mapped+unmapped=${sumMapped + sumUnmapped} != pengeluaran=${sumPengeluaran}`,
    );
  }

  const wb = new ExcelJS.Workbook();
  const rupiahFmt = '"Rp" #,##0';
  const pctFmt = "0.0%";

  // ============================================================
  // SHEET 1: Ringkasan RAB vs Realisasi
  // ============================================================
  const s1 = wb.addWorksheet("Ringkasan RAB vs Realisasi", {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  styleHeaderRow(s1, [
    "Kode Pos",
    "Nama Pos",
    "Kategori",
    "Qty RAB",
    "Satuan",
    "Harga Satuan",
    "Total Anggaran",
    "Total Realisasi",
    "Sisa/Defisit",
    "Serapan %",
    "Status",
  ]);

  const txEndRow = Math.max(3, 2 + approvedTx.length);
  input.posRAB.forEach((r, idx) => {
    const rowNum = idx + 2;
    const realisasi = realisasiByPos.get(r.id) ?? 0;
    const statusPos =
      realisasi > r.total_anggaran
        ? "Melebihi Pagu"
        : realisasi === 0
          ? "Belum Terserap"
          : "Sesuai";

    const row = s1.getRow(rowNum);
    row.getCell(1).value = sanitizeExcelCell(r.kode_pos);
    row.getCell(2).value = sanitizeExcelCell(r.nama_pos);
    row.getCell(3).value = sanitizeExcelCell(r.kategori);
    row.getCell(4).value = r.qty;
    row.getCell(5).value = sanitizeExcelCell(r.satuan);
    row.getCell(6).value = r.harga_satuan;
    row.getCell(7).value = { formula: `D${rowNum}*F${rowNum}` };
    row.getCell(8).value = {
      formula: `SUMIF('Buku Kas Umum'!$D$3:$D$${txEndRow},A${rowNum},'Buku Kas Umum'!$J$3:$J$${txEndRow})`,
    };
    row.getCell(9).value = { formula: `G${rowNum}-H${rowNum}` };
    row.getCell(10).value = { formula: `IF(G${rowNum}>0,H${rowNum}/G${rowNum},0)` };
    row.getCell(11).value = statusPos;

    for (let c = 6; c <= 9; c++) row.getCell(c).numFmt = rupiahFmt;
    row.getCell(10).numFmt = pctFmt;
  });

  const totRowNum = input.posRAB.length + 2;
  const totRow = s1.getRow(totRowNum);
  totRow.getCell(1).value = "TOTAL";
  totRow.getCell(2).value = "Total RAB & Realisasi";
  if (input.posRAB.length > 0) {
    totRow.getCell(7).value = { formula: `SUM(G2:G${totRowNum - 1})` };
    totRow.getCell(8).value = { formula: `SUM(H2:H${totRowNum - 1})` };
    totRow.getCell(9).value = { formula: `G${totRowNum}-H${totRowNum}` };
    totRow.getCell(10).value = { formula: `IF(G${totRowNum}>0,H${totRowNum}/G${totRowNum},0)` };
  }
  for (let c = 1; c <= 11; c++) {
    totRow.getCell(c).font = { bold: true, color: { argb: "FF18181B" }, size: 11 };
    totRow.getCell(c).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE6F4F1" } };
  }
  for (let c = 7; c <= 9; c++) totRow.getCell(c).numFmt = rupiahFmt;
  totRow.getCell(10).numFmt = pctFmt;

  const sumStart = totRowNum + 2;
  s1.getCell(`A${sumStart}`).value = "Ringkasan Kas";
  s1.getCell(`B${sumStart}`).value = "Pagu Dana Diterima";
  s1.getCell(`C${sumStart}`).value = input.kegiatan.pagu_dana;
  s1.getCell(`C${sumStart}`).numFmt = rupiahFmt;

  s1.getCell(`B${sumStart + 1}`).value = "Total Realisasi Pengeluaran";
  s1.getCell(`C${sumStart + 1}`).value = { formula: `SUM('Buku Kas Umum'!J3:J${txEndRow})` };
  s1.getCell(`C${sumStart + 1}`).numFmt = rupiahFmt;

  s1.getCell(`B${sumStart + 2}`).value = "Saldo Akhir";
  s1.getCell(`C${sumStart + 2}`).value = { formula: `C${sumStart}-C${sumStart + 1}` };
  s1.getCell(`C${sumStart + 2}`).numFmt = rupiahFmt;

  [12, 32, 16, 10, 12, 16, 18, 18, 18, 12, 16].forEach((w, i) => {
    s1.getColumn(i + 1).width = w;
  });

  // ============================================================
  // SHEET 2: Buku Kas Umum
  // ============================================================
  const s2 = wb.addWorksheet("Buku Kas Umum", {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  styleHeaderRow(s2, [
    "No",
    "Tanggal",
    "Kode Bukti",
    "Kode Pos",
    "Kategori",
    "Uraian",
    "Merchant",
    "Metode",
    "Penerimaan",
    "Pengeluaran",
    "Saldo Berjalan",
    "Status Kepatuhan",
    "Panitia",
    "Catatan",
  ]);

  const paguRow = s2.getRow(2);
  paguRow.values = [
    1,
    sanitizeExcelCell(input.kegiatan.tanggal_mulai),
    "PAGU-001",
    "-",
    "penerimaan",
    sanitizeExcelCell(`Penerimaan Pagu Dana: ${input.kegiatan.nama}`),
    sanitizeExcelCell(input.organisasi.nama),
    "transfer",
    input.kegiatan.pagu_dana,
    0,
    { formula: "I2-J2" },
    "Disetujui",
  ];
  for (let c = 9; c <= 11; c++) paguRow.getCell(c).numFmt = rupiahFmt;

  approvedTx.forEach((tx, idx) => {
    const rowNum = idx + 3;
    const bukti = input.buktiMap.get(tx.bukti_id);
    const kodePos = tx.pos_rab_id ? (posById.get(tx.pos_rab_id)?.kode_pos ?? "DI-LUAR-POS") : "DI-LUAR-POS";
    const row = s2.getRow(rowNum);
    row.values = [
      idx + 2,
      sanitizeExcelCell(tx.tanggal_transaksi ?? ""),
      sanitizeExcelCell(bukti?.kode_bukti ?? tx.kode_bukti ?? ""),
      sanitizeExcelCell(kodePos),
      sanitizeExcelCell(tx.kategori),
      sanitizeExcelCell(tx.uraian),
      sanitizeExcelCell(tx.nama_merchant ?? ""),
      sanitizeExcelCell(tx.metode_pembayaran),
      0,
      tx.total_nominal,
      { formula: `K${rowNum - 1}+I${rowNum}-J${rowNum}` },
      sanitizeExcelCell(tx.status_cocok_rab),
      sanitizeExcelCell(bukti?.nama_panitia ?? ""),
      sanitizeExcelCell(tx.catatan_bendahara ?? ""),
    ];
    for (let c = 9; c <= 11; c++) row.getCell(c).numFmt = rupiahFmt;
  });

  [6, 13, 12, 12, 14, 32, 22, 12, 16, 16, 18, 15, 18, 28].forEach((w, i) => {
    s2.getColumn(i + 1).width = w;
  });

  // ============================================================
  // SHEET 3: Temuan & Klarifikasi
  // ============================================================
  const s3 = wb.addWorksheet("Temuan & Klarifikasi", {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  styleHeaderRow(s3, [
    "Kode Bukti",
    "Kode Aturan",
    "Keparahan",
    "Penjelasan",
    "Keputusan",
    "Alasan Keputusan",
    "Status Klarifikasi",
    "Draf Pesan",
  ]);
  const txById = new Map<string, Transaksi>(input.transaksi.map((tx) => [tx.id, tx]));
  input.temuan.forEach((tm, idx) => {
    const rowNum = idx + 2;
    let kodeBukti = tm.kode_bukti ?? "";
    if (!kodeBukti) {
      const tx = txById.get(tm.transaksi_id);
      if (tx) kodeBukti = input.buktiMap.get(tx.bukti_id)?.kode_bukti ?? "";
    }
    const kl = input.klarifikasi.get(tm.id);
    const row = s3.getRow(rowNum);
    row.values = [
      sanitizeExcelCell(kodeBukti),
      sanitizeExcelCell(tm.kode_aturan),
      sanitizeExcelCell(tm.keparahan),
      sanitizeExcelCell(tm.penjelasan),
      sanitizeExcelCell(tm.status_gerbang_2),
      sanitizeExcelCell(tm.alasan_keputusan ?? ""),
      sanitizeExcelCell(kl?.status ?? "-"),
      sanitizeExcelCell(kl?.draf_pesan ?? ""),
    ];
    [4, 6, 8].forEach((c) => {
      row.getCell(c).alignment = { wrapText: true, vertical: "top" };
    });
  });
  [12, 12, 14, 42, 14, 34, 18, 45].forEach((w, i) => {
    s3.getColumn(i + 1).width = w;
  });

  // ============================================================
  // SHEET 4: Jejak Audit
  // ============================================================
  const s4 = wb.addWorksheet("Jejak Audit", {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  styleHeaderRow(s4, ["Waktu (WIB)", "Aktor", "Tipe Aksi", "Kategori", "Ringkasan"]);
  input.auditLogs.forEach((a, idx) => {
    const row = s4.getRow(idx + 2);
    row.values = [
      formatWIB(a.created_at),
      sanitizeExcelCell(a.aktor_label),
      sanitizeExcelCell(a.aksi),
      sanitizeExcelCell(a.kategori),
      sanitizeExcelCell(a.ringkasan),
    ];
    row.getCell(5).alignment = { wrapText: true, vertical: "top" };
  });
  [22, 22, 22, 16, 45].forEach((w, i) => {
    s4.getColumn(i + 1).width = w;
  });

  const buf = await wb.xlsx.writeBuffer();
  const bytes = new Uint8Array(buf);
  const sha256 = createHash("sha256").update(bytes).digest("hex");

  return {
    bytes,
    sha256,
    totalPengeluaran: sumPengeluaran,
    totalBarisTransaksi: approvedTx.length,
    checksumSeimbang: true,
  };
}
