import { createHash } from "node:crypto";
import {
  Document,
  HeadingLevel,
  ImageRun,
  Packer,
  PageBreak,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from "docx";
import {
  EKSTRAKSI_REJECTED,
  G1_DIKOREKSI,
  G1_DISETUJUI,
  type Bukti,
  type Kegiatan,
  type Organisasi,
  type PosRAB,
  type Temuan,
  type Transaksi,
} from "../domain/models";
import { formatRupiah } from "../rules/sanitize";
import { resizeImageProportional } from "./image";

export interface AttachmentImage {
  kodeBukti: string;
  uraian: string;
  tanggal: string;
  nominal: number;
  mimeType: string;
  rawBytes: Uint8Array;
}

export interface DOCXInput {
  organisasi: Organisasi;
  kegiatan: Kegiatan;
  posRAB: PosRAB[];
  transaksi: Transaksi[];
  buktiMap: Map<string, Bukti>;
  temuan: Temuan[];
  pendahuluan?: string;
  penutup?: string;
  versi: number;
  catatanRevisi?: string;
  lampiran?: AttachmentImage[];
}

export interface DOCXOutput {
  bytes: Uint8Array;
  sha256: string;
  jumlahHalamanEstimasi: number;
  jumlahLampiranFoto: number;
}

function escapeHTML(str: string): string {
  return str
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function makeTable(headers: string[], rows: string[][]): Table {
  const headerRow = new TableRow({
    tableHeader: true,
    children: headers.map(
      (h) =>
        new TableCell({
          shading: { fill: "0F5C4D" },
          children: [
            new Paragraph({
              children: [new TextRun({ text: h, bold: true, color: "FFFFFF" })],
            }),
          ],
        }),
    ),
  });
  const dataRows = rows.map(
    (r) =>
      new TableRow({
        children: r.map(
          (val) =>
            new TableCell({
              children: [new Paragraph(val)],
            }),
        ),
      }),
  );
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [headerRow, ...dataRows],
  });
}

/** Menyusun dokumen LPJ .docx secara programmatic menggunakan `docx` (tanpa round-tripping templat kompleks). */
export async function buildDOCX(input: DOCXInput): Promise<DOCXOutput> {
  const approvedTx: Transaksi[] = [];
  const realisasiByPos = new Map<string, number>();
  let totalRealisasi = 0;
  const posById = new Map<string, PosRAB>(input.posRAB.map((r) => [r.id, r]));

  for (const tx of input.transaksi) {
    if (tx.status_gerbang_1 !== G1_DISETUJUI && tx.status_gerbang_1 !== G1_DIKOREKSI) continue;
    const b = input.buktiMap.get(tx.bukti_id);
    if (b && b.status_ekstraksi === EKSTRAKSI_REJECTED) continue;
    approvedTx.push(tx);
    totalRealisasi += tx.total_nominal;
    if (tx.pos_rab_id) {
      realisasiByPos.set(tx.pos_rab_id, (realisasiByPos.get(tx.pos_rab_id) ?? 0) + tx.total_nominal);
    }
  }
  const saldoAkhir = input.kegiatan.pagu_dana - totalRealisasi;
  const versi = Math.max(input.versi || 1, 1);

  const children: Array<Paragraph | Table> = [
    // Halaman Sampul
    new Paragraph({
      text: "LAPORAN PERTANGGUNGJAWABAN KEUANGAN",
      heading: HeadingLevel.HEADING_1,
    }),
    new Paragraph({
      text: input.kegiatan.nama,
      heading: HeadingLevel.HEADING_2,
    }),
    new Paragraph(`Organisasi: ${input.organisasi.nama} (${input.organisasi.institusi})`),
    new Paragraph(
      `Periode Kegiatan: ${input.kegiatan.tanggal_mulai} s.d. ${input.kegiatan.tanggal_selesai}`,
    ),
    new Paragraph(`Versi Dokumen: v${versi}`),
  ];

  if (input.catatanRevisi?.trim()) {
    children.push(new Paragraph(`Catatan Revisi: ${input.catatanRevisi.trim()}`));
  }

  children.push(new Paragraph({ children: [new PageBreak()] }));

  // BAB I
  const pendahuluan =
    input.pendahuluan?.trim() ||
    `Laporan pertanggungjawaban keuangan ini disusun untuk kegiatan ${input.kegiatan.nama} yang diselenggarakan oleh ${input.organisasi.nama} pada ${input.kegiatan.tanggal_mulai} sampai dengan ${input.kegiatan.tanggal_selesai}. Seluruh transaksi yang tercantum telah melalui verifikasi bukti transaksi, pencocokan terhadap RAB hingga tingkat harga satuan, serta persetujuan Bendahara melalui tiga gerbang pemeriksaan.`;

  children.push(
    new Paragraph({
      text: "BAB I — PENDAHULUAN DAN RINGKASAN PELAKSANAAN",
      heading: HeadingLevel.HEADING_1,
    }),
    new Paragraph(pendahuluan),
    new Paragraph(
      `Ringkasan dana kegiatan: Pagu dana diterima sebesar ${formatRupiah(input.kegiatan.pagu_dana)}, total realisasi pengeluaran sebesar ${formatRupiah(totalRealisasi)} dari ${approvedTx.length} transaksi disetujui, dengan saldo akhir sebesar ${formatRupiah(saldoAkhir)}.`,
    ),
  );

  // BAB II
  let totalAnggaran = 0;
  const rabRows = input.posRAB.map((r) => {
    const realPos = realisasiByPos.get(r.id) ?? 0;
    const sisa = r.total_anggaran - realPos;
    totalAnggaran += r.total_anggaran;
    return [
      r.kode_pos,
      r.nama_pos,
      formatRupiah(r.total_anggaran),
      formatRupiah(realPos),
      formatRupiah(sisa),
    ];
  });
  rabRows.push([
    "TOTAL",
    "Total RAB vs Realisasi",
    formatRupiah(totalAnggaran),
    formatRupiah(totalRealisasi),
    formatRupiah(totalAnggaran - totalRealisasi),
  ]);

  children.push(
    new Paragraph({
      text: "BAB II — RINGKASAN REALISASI ANGGARAN",
      heading: HeadingLevel.HEADING_1,
    }),
    makeTable(["Kode", "Nama Pos RAB", "Anggaran", "Realisasi", "Sisa/Defisit"], rabRows),
    new Paragraph(""),
  );

  // BAB III
  const txRows = approvedTx.map((tx) => {
    const kodeBukti = tx.kode_bukti || input.buktiMap.get(tx.bukti_id)?.kode_bukti || "-";
    const tgl = tx.tanggal_transaksi || "-";
    const merchant = tx.nama_merchant ? `${tx.nama_merchant} — ${tx.uraian}` : tx.uraian;
    const kodePos = tx.pos_rab_id ? (posById.get(tx.pos_rab_id)?.kode_pos ?? "Di Luar Pos") : "Di Luar Pos";
    return [kodeBukti, tgl, merchant, kodePos, formatRupiah(tx.total_nominal)];
  });

  children.push(
    new Paragraph({
      text: "BAB III — RINCIAN PENGELUARAN DAN CATATAN KEPATUHAN",
      heading: HeadingLevel.HEADING_1,
    }),
    makeTable(["Kode Bukti", "Tanggal", "Merchant / Uraian", "Pos RAB", "Nominal"], txRows),
    new Paragraph(""),
  );

  if (input.temuan.length > 0) {
    const temRows = input.temuan.map((tm) => {
      const kep = tm.alasan_keputusan
        ? `${tm.status_gerbang_2} (${tm.alasan_keputusan})`
        : tm.status_gerbang_2;
      return [tm.kode_aturan, tm.keparahan, tm.penjelasan, kep];
    });
    children.push(
      new Paragraph({ text: "Ringkasan Catatan Kepatuhan", heading: HeadingLevel.HEADING_2 }),
      makeTable(["Aturan", "Keparahan", "Ringkasan Temuan", "Keputusan Bendahara"], temRows),
      new Paragraph(""),
    );
  }

  // BAB IV
  const penutup =
    input.penutup?.trim() ||
    "Demikian laporan pertanggungjawaban keuangan ini disusun dengan sebenar-benarnya berdasarkan bukti transaksi yang telah diverifikasi dan disetujui. Semoga dapat dipergunakan sebagaimana mestinya.";

  children.push(
    new Paragraph({
      text: "BAB IV — PENUTUP DAN LEMBAR PENGESAHAN",
      heading: HeadingLevel.HEADING_1,
    }),
    new Paragraph(penutup),
    new Paragraph(""),
    makeTable(
      ["Ketua Pelaksana", "Bendahara Kegiatan", "Pembina Organisasi"],
      [
        ["\n\n", "\n\n", "\n\n"],
        [
          input.kegiatan.nama_ketua?.trim() || "( .......................... )",
          input.kegiatan.nama_bendahara?.trim() || "( .......................... )",
          input.kegiatan.nama_pembina?.trim() || "( .......................... )",
        ],
      ],
    ),
  );

  // LAMPIRAN
  let attachedCount = 0;
  if (input.lampiran && input.lampiran.length > 0) {
    children.push(
      new Paragraph({ children: [new PageBreak()] }),
      new Paragraph({ text: "LAMPIRAN — BUKTI TRANSAKSI", heading: HeadingLevel.HEADING_1 }),
    );
    for (const item of input.lampiran) {
      children.push(
        new Paragraph(
          `${item.kodeBukti} | ${item.tanggal} | ${item.uraian} | ${formatRupiah(item.nominal)}`,
        ),
      );
      if (
        item.rawBytes.length > 0 &&
        (item.mimeType === "image/jpeg" || item.mimeType === "image/png")
      ) {
        try {
          const { widthInch, heightInch } = resizeImageProportional(item.rawBytes);
          const type = item.mimeType === "image/png" ? "png" : "jpg";
          children.push(
            new Paragraph({
              children: [
                new ImageRun({
                  type,
                  data: item.rawBytes,
                  transformation: {
                    width: Math.round(widthInch * 96),
                    height: Math.round(heightInch * 96),
                  },
                }),
              ],
            }),
          );
          attachedCount++;
        } catch {
          children.push(new Paragraph("[Gambar bukti tidak dapat disisipkan secara otomatis.]"));
        }
      } else if (item.mimeType === "application/pdf") {
        children.push(
          new Paragraph("[Lampiran berformat PDF tersimpan pada arsip bukti kegiatan.]"),
        );
      }
      children.push(new Paragraph(""));
    }
  }

  const doc = new Document({ sections: [{ children }] });
  const buf = await Packer.toBuffer(doc);
  const bytes = new Uint8Array(buf);
  const sha256 = createHash("sha256").update(bytes).digest("hex");

  return {
    bytes,
    sha256,
    jumlahHalamanEstimasi: 4 + Math.ceil(attachedCount / 2),
    jumlahLampiranFoto: attachedCount,
  };
}

/** Menghasilkan HTML pratinjau aman (ter-escape penuh) untuk ditampilkan di Gerbang 3. */
export function buildHTMLPreview(input: DOCXInput): string {
  let totalRealisasi = 0;
  const realisasiByPos = new Map<string, number>();
  for (const tx of input.transaksi) {
    if (tx.status_gerbang_1 !== G1_DISETUJUI && tx.status_gerbang_1 !== G1_DIKOREKSI) continue;
    totalRealisasi += tx.total_nominal;
    if (tx.pos_rab_id) {
      realisasiByPos.set(tx.pos_rab_id, (realisasiByPos.get(tx.pos_rab_id) ?? 0) + tx.total_nominal);
    }
  }

  const versi = Math.max(input.versi || 1, 1);
  const rows = input.posRAB
    .map((r) => {
      const realPos = realisasiByPos.get(r.id) ?? 0;
      return `<tr><td>${escapeHTML(r.kode_pos)}</td><td>${escapeHTML(r.nama_pos)}</td><td>${formatRupiah(r.total_anggaran)}</td><td>${formatRupiah(realPos)}</td><td>${formatRupiah(r.total_anggaran - realPos)}</td></tr>`;
    })
    .join("");

  return `<article class="lpj-preview"><h1>Laporan Pertanggungjawaban: ${escapeHTML(input.kegiatan.nama)}</h1><p><strong>${escapeHTML(input.organisasi.nama)}</strong> (${escapeHTML(input.organisasi.institusi)}) &middot; ${escapeHTML(input.kegiatan.tanggal_mulai)} s.d. ${escapeHTML(input.kegiatan.tanggal_selesai)} &middot; Versi v${versi}</p><h2>BAB I: Ringkasan Pelaksanaan</h2><p>Pagu dana: <strong>${formatRupiah(input.kegiatan.pagu_dana)}</strong> | Realisasi: <strong>${formatRupiah(totalRealisasi)}</strong> | Saldo akhir: <strong>${formatRupiah(input.kegiatan.pagu_dana - totalRealisasi)}</strong></p><h2>BAB II: Ringkasan RAB vs Realisasi</h2><table><thead><tr><th>Kode</th><th>Pos RAB</th><th>Anggaran</th><th>Realisasi</th><th>Sisa</th></tr></thead><tbody>${rows}</tbody></table></article>`;
}
