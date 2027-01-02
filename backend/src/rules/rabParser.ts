import ExcelJS from "exceljs";
import { errRABValidation } from "../domain/errors";
import { VALID_KATEGORI } from "../domain/models";
import { roundHalfUp } from "./arithmetic";
import { formatRupiah } from "./sanitize";

export const MAX_RAB_ROWS = 200;

export interface RABRowInput {
  kode_pos: string;
  nama_pos: string;
  kategori: string;
  qty: number;
  satuan: string;
  harga_satuan: number;
  catatan: string;
}

export interface RABRowError {
  baris: number;
  kolom: string;
  pesan: string;
}

export interface RABParseResult {
  rows: RABRowInput[];
  warnings: string[];
}

const RAB_HEADER_ALIASES: Record<string, string> = {
  kode_pos: "kode_pos",
  kode: "kode_pos",
  "no pos": "kode_pos",
  no_pos: "kode_pos",
  nama_pos: "nama_pos",
  uraian: "nama_pos",
  item: "nama_pos",
  pos: "nama_pos",
  kategori: "kategori",
  qty: "qty",
  jumlah: "qty",
  volume: "qty",
  satuan: "satuan",
  unit: "satuan",
  harga_satuan: "harga_satuan",
  harga: "harga_satuan",
  catatan: "catatan",
  keterangan: "catatan",
  total: "total",
  total_anggaran: "total",
};

/** Parse string Rupiah ("Rp 25.000", "25000", "25.000,00") ke integer Rupiah (DR-RAB-05). */
export function parseRupiahInt(raw: string): number {
  let s = raw.trim();
  if (!s) throw new Error("kosong");
  s = s.replace(/rp/gi, "").replace(/\s+/g, "");
  const commaIdx = s.indexOf(",");
  if (commaIdx !== -1) s = s.slice(0, commaIdx);
  s = s.replaceAll(".", "");
  if (!/^-?\d+$/.test(s)) throw new Error("bukan bilangan bulat");
  const val = Number.parseInt(s, 10);
  if (!Number.isSafeInteger(val)) throw new Error("di luar batas integer aman");
  return val;
}

/** Parse angka qty dengan dukungan koma desimal Indonesia ("1,5" atau "1.5"). */
export function parseDecimalID(raw: string): number {
  let s = raw.trim().replace(/\s+/g, "");
  if (!s) throw new Error("kosong");
  if (s.includes(",") && !s.includes(".")) {
    s = s.replaceAll(",", ".");
  } else if (s.includes(",") && s.includes(".")) {
    s = s.replaceAll(".", "").replaceAll(",", ".");
  }
  const v = Number(s);
  if (!Number.isFinite(v)) throw new Error("bukan angka");
  return v;
}

function parseCSV(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (ch !== "\r") {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

function cellToString(val: ExcelJS.CellValue): string {
  if (val === null || val === undefined) return "";
  if (typeof val === "object") {
    if ("result" in val && val.result !== undefined && val.result !== null) {
      return String(val.result);
    }
    if ("richText" in val && Array.isArray(val.richText)) {
      return val.richText.map((r) => r.text).join("");
    }
    if ("text" in val && typeof val.text === "string") {
      return val.text;
    }
  }
  return String(val);
}

/** Parsing file RAB .xlsx atau .csv secara fail-atomic sesuai DR-RAB-01..05. */
export async function parseRABFile(filename: string, raw: Uint8Array): Promise<RABParseResult> {
  const lower = filename.trim().toLowerCase();
  let records: string[][] = [];

  if (lower.endsWith(".csv")) {
    const text = new TextDecoder("utf-8").decode(raw);
    records = parseCSV(text);
  } else {
    const wb = new ExcelJS.Workbook();
    try {
      await wb.xlsx.load(Buffer.from(raw) as unknown as ExcelJS.Buffer);
    } catch {
      throw errRABValidation([{ baris: 1, kolom: "file", pesan: "File XLSX tidak dapat dibuka." }]);
    }
    const ws = wb.worksheets[0];
    if (!ws) {
      throw errRABValidation([{ baris: 1, kolom: "file", pesan: "Workbook tidak memiliki sheet." }]);
    }
    ws.eachRow({ includeEmpty: false }, (row) => {
      const vals: string[] = [];
      const colCount = row.cellCount;
      for (let c = 1; c <= colCount; c++) {
        vals.push(cellToString(row.getCell(c).value));
      }
      records.push(vals);
    });
  }

  return parseRABRecords(records);
}

export function parseRABRecords(records: string[][]): RABParseResult {
  if (records.length < 2) {
    throw errRABValidation([
      { baris: 1, kolom: "file", pesan: "File RAB harus memiliki baris header dan minimal 1 baris data." },
    ]);
  }

  const colIdx: Record<string, number> = {};
  records[0].forEach((h, i) => {
    const norm = h.replace(/^\ufeff/, "").trim().toLowerCase();
    const canonical = RAB_HEADER_ALIASES[norm];
    if (canonical) colIdx[canonical] = i;
  });

  const requiredCols = ["nama_pos", "kategori", "qty", "harga_satuan"];
  const headerErrs: RABRowError[] = [];
  for (const rc of requiredCols) {
    if (colIdx[rc] === undefined) {
      headerErrs.push({
        baris: 1,
        kolom: rc,
        pesan: `Kolom wajib '${rc}' tidak ditemukan di header.`,
      });
    }
  }
  if (headerErrs.length > 0) throw errRABValidation(headerErrs);

  const getCell = (rec: string[], col: string): string => {
    const idx = colIdx[col];
    if (idx === undefined || idx >= rec.length) return "";
    return (rec[idx] ?? "").trim();
  };

  const rows: RABRowInput[] = [];
  const warnings: string[] = [];
  const errs: RABRowError[] = [];
  const seenKode = new Map<string, number>();
  let autoSeq = 1;

  for (let i = 1; i < records.length; i++) {
    const rec = records[i];
    if (rec.every((c) => !c || !c.trim())) continue;

    const rowNum = i + 1;
    if (rows.length >= MAX_RAB_ROWS) {
      errs.push({
        baris: rowNum,
        kolom: "file",
        pesan: `Jumlah baris melebihi batas maksimum ${MAX_RAB_ROWS} pos RAB.`,
      });
      break;
    }

    const namaPos = getCell(rec, "nama_pos");
    if (!namaPos) {
      errs.push({ baris: rowNum, kolom: "nama_pos", pesan: "Nama pos wajib diisi." });
    }

    const kategori = getCell(rec, "kategori").toLowerCase();
    if (!VALID_KATEGORI.has(kategori)) {
      errs.push({
        baris: rowNum,
        kolom: "kategori",
        pesan:
          "Kategori tidak dikenal. Gunakan: konsumsi, perlengkapan, transportasi, publikasi, operasional, lainnya.",
      });
    }

    let qty = 0;
    let qtyValid = false;
    try {
      qty = parseDecimalID(getCell(rec, "qty"));
      qtyValid = qty > 0;
    } catch {
      qtyValid = false;
    }
    if (!qtyValid) {
      errs.push({ baris: rowNum, kolom: "qty", pesan: "Qty harus berupa angka lebih dari 0." });
    }

    let harga = 0;
    let hargaValid = false;
    try {
      harga = parseRupiahInt(getCell(rec, "harga_satuan"));
      hargaValid = harga > 0;
    } catch {
      hargaValid = false;
    }
    if (!hargaValid) {
      errs.push({
        baris: rowNum,
        kolom: "harga_satuan",
        pesan: "Harga satuan harus berupa bilangan bulat Rupiah lebih dari 0.",
      });
    }

    const satuan = getCell(rec, "satuan") || "pcs";
    let kodePos = getCell(rec, "kode_pos").toUpperCase();
    if (!kodePos) {
      while (true) {
        const candidate = `POS-${String(autoSeq).padStart(2, "0")}`;
        autoSeq++;
        if (!seenKode.has(candidate)) {
          kodePos = candidate;
          break;
        }
      }
    } else if (seenKode.has(kodePos)) {
      errs.push({
        baris: rowNum,
        kolom: "kode_pos",
        pesan: `Kode pos '${kodePos}' duplikat dengan baris ${seenKode.get(kodePos)}.`,
      });
    }
    seenKode.set(kodePos, rowNum);

    const rawTotal = getCell(rec, "total");
    if (rawTotal && qtyValid && hargaValid) {
      try {
        const fileTotal = parseRupiahInt(rawTotal);
        const expected = roundHalfUp(qty, harga);
        if (fileTotal !== expected) {
          warnings.push(
            `Baris ${rowNum} (${kodePos}): kolom total file (${formatRupiah(fileTotal)}) diabaikan; sistem memakai hasil hitung ulang ${formatRupiah(expected)}.`,
          );
        }
      } catch {
        // ignore unparseable total column
      }
    }

    rows.push({
      kode_pos: kodePos,
      nama_pos: namaPos,
      kategori,
      qty,
      satuan,
      harga_satuan: harga,
      catatan: getCell(rec, "catatan"),
    });
  }

  if (errs.length > 0) throw errRABValidation(errs);
  if (rows.length === 0) {
    throw errRABValidation([
      { baris: 2, kolom: "file", pesan: "Tidak ada baris data RAB yang ditemukan." },
    ]);
  }
  return { rows, warnings };
}

/** Menghasilkan templat RAB .xlsx siap pakai bagi Bendahara. */
export async function generateRABTemplateXLSX(): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Templat RAB", {
    views: [{ state: "frozen", ySplit: 1 }],
  });

  ws.columns = [
    { header: "kode_pos", key: "kode_pos", width: 12 },
    { header: "nama_pos", key: "nama_pos", width: 30 },
    { header: "kategori", key: "kategori", width: 16 },
    { header: "qty", key: "qty", width: 10 },
    { header: "satuan", key: "satuan", width: 12 },
    { header: "harga_satuan", key: "harga_satuan", width: 16 },
    { header: "catatan", key: "catatan", width: 32 },
  ];

  const headerRow = ws.getRow(1);
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F5C4D" } };
    cell.alignment = { horizontal: "left", vertical: "middle" };
  });

  ws.addRows([
    {
      kode_pos: "POS-01",
      nama_pos: "Konsumsi Snack Peserta",
      kategori: "konsumsi",
      qty: 40,
      satuan: "box",
      harga_satuan: 15000,
      catatan: "Snack pagi hari 1 & 2",
    },
    {
      kode_pos: "POS-02",
      nama_pos: "Konsumsi Makan Siang",
      kategori: "konsumsi",
      qty: 40,
      satuan: "box",
      harga_satuan: 25000,
      catatan: "Makan siang peserta & panitia",
    },
    {
      kode_pos: "POS-03",
      nama_pos: "Spanduk & Poster Acara",
      kategori: "publikasi",
      qty: 4,
      satuan: "lembar",
      harga_satuan: 125000,
      catatan: "Banner backdrop aula",
    },
  ]);

  const buf = await wb.xlsx.writeBuffer();
  return new Uint8Array(buf);
}
