import {
  COCOK_AMBIGU,
  COCOK_DI_LUAR_POS,
  G1_DIKOREKSI,
  G1_DISETUJUI,
  G2_DIKOREKSI,
  KEPARAHAN_KRITIS,
  KEPARAHAN_PERINGATAN,
  type AturanBukti,
  type Kegiatan,
  type PosRAB,
  type Temuan,
  type Transaksi,
} from "../domain/models";
import { maxAllowedUnitPrice } from "./arithmetic";
import { formatRupiah } from "./sanitize";

export interface CandidateFinding {
  transaksi_id: string;
  kode_aturan: string;
  keparahan: string;
  penjelasan: string;
  saran_tindak_lanjut: string;
  perlu_klarifikasi: boolean;
}

export interface MergePlan {
  toInsert: CandidateFinding[];
  toMarkResolved: string[];
}

function parseISODateUTC(dateStr: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return Number.isNaN(d.getTime()) ? null : d;
}

function addDaysUTC(d: Date, days: number): Date {
  const out = new Date(d.getTime());
  out.setUTCDate(out.getUTCDate() + days);
  return out;
}

function formatISODateUTC(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/**
 * Rule engine deterministik R-01 s.d. R-08 sesuai urutan Data-Rules.md Bab 6:
 * R-08 -> R-07 -> R-01 -> R-04 -> R-02 -> R-03 -> R-05 -> R-06.
 */
export function evaluateCompliance(
  keg: Kegiatan,
  aturan: AturanBukti,
  posRABMap: Map<string, PosRAB>,
  txList: Transaksi[],
): CandidateFinding[] {
  const findings: CandidateFinding[] = [];

  const serapanPerPos = new Map<string, number>();
  for (const tx of txList) {
    if (tx.status_gerbang_1 !== G1_DISETUJUI && tx.status_gerbang_1 !== G1_DIKOREKSI) continue;
    if (tx.pos_rab_id) {
      serapanPerPos.set(tx.pos_rab_id, (serapanPerPos.get(tx.pos_rab_id) ?? 0) + tx.total_nominal);
    }
  }

  const mulai = parseISODateUTC(keg.tanggal_mulai);
  const selesai = parseISODateUTC(keg.tanggal_selesai);
  const minDate = mulai ? addDaysUTC(mulai, -aturan.toleransi_hari_pra) : null;
  const maxDate = selesai ? addDaysUTC(selesai, aturan.toleransi_hari_pasca) : null;

  const seenTriplet = new Map<string, string>();

  for (const tx of txList) {
    if (tx.status_gerbang_1 !== G1_DISETUJUI && tx.status_gerbang_1 !== G1_DIKOREKSI) continue;

    const merchant = (tx.nama_merchant ?? "").trim();
    const tanggal = (tx.tanggal_transaksi ?? "").trim();

    // 1. R-08: Validitas data & aritmetika
    const r08Reasons: string[] = [];
    if (tx.selisih_aritmetika) {
      r08Reasons.push("total rincian item tidak sama dengan nominal total nota (> Rp100)");
    }
    if (tx.total_nominal <= 0) r08Reasons.push("nominal total harus lebih dari Rp0");
    if (!tanggal) r08Reasons.push("tanggal transaksi kosong");
    if (!merchant) r08Reasons.push("nama merchant/toko kosong");

    if (r08Reasons.length > 0) {
      findings.push({
        transaksi_id: tx.id,
        kode_aturan: "R-08",
        keparahan: KEPARAHAN_KRITIS,
        penjelasan: `Data bukti tidak valid atau terdapat selisih aritmetika: ${r08Reasons.join("; ")}.`,
        saran_tindak_lanjut:
          "Bandingkan rincian item dengan foto nota asli lalu perbaiki nominal/tanggal atau minta bukti yang lebih jelas.",
        perlu_klarifikasi: true,
      });
    }

    if (tx.biaya_admin > aturan.maks_biaya_admin) {
      findings.push({
        transaksi_id: tx.id,
        kode_aturan: "R-08",
        keparahan: KEPARAHAN_PERINGATAN,
        penjelasan: `Biaya admin ${formatRupiah(tx.biaya_admin)} melebihi batas wajar ${formatRupiah(aturan.maks_biaya_admin)}.`,
        saran_tindak_lanjut: "Periksa kembali biaya admin/transfer pada bukti pembayaran.",
        perlu_klarifikasi: true,
      });
    }

    // 2. R-07: Duplikasi file hash & triplet (tanggal, nominal, merchant)
    if (tx.is_duplikat_hash) {
      findings.push({
        transaksi_id: tx.id,
        kode_aturan: "R-07",
        keparahan: KEPARAHAN_KRITIS,
        penjelasan:
          "File bukti identik (SHA-256 sama) dengan bukti lain yang sudah diunggah pada kegiatan ini.",
        saran_tindak_lanjut:
          "Tolak salah satu bukti duplikat agar pengeluaran tidak dihitung dua kali.",
        perlu_klarifikasi: true,
      });
    } else if (tanggal && merchant && tx.total_nominal > 0) {
      const tripletKey = `${tanggal}|${tx.total_nominal}|${merchant.toLowerCase()}`;
      const prevBuktiId = seenTriplet.get(tripletKey);
      if (prevBuktiId && prevBuktiId !== tx.bukti_id) {
        findings.push({
          transaksi_id: tx.id,
          kode_aturan: "R-07",
          keparahan: KEPARAHAN_KRITIS,
          penjelasan: `Terdeteksi potensi duplikat transaksi pada ${tanggal} di ${merchant} sebesar ${formatRupiah(tx.total_nominal)}.`,
          saran_tindak_lanjut:
            "Konfirmasi ke panitia apakah ini dua pembelian terpisah atau unggahan ganda.",
          perlu_klarifikasi: true,
        });
      } else {
        seenTriplet.set(tripletKey, tx.bukti_id);
      }
    }

    // 3. R-01: Tanggal di luar periode kegiatan + toleransi pra/pasca
    if (tanggal && minDate && maxDate) {
      const txDate = parseISODateUTC(tanggal);
      if (txDate && (txDate < minDate || txDate > maxDate)) {
        findings.push({
          transaksi_id: tx.id,
          kode_aturan: "R-01",
          keparahan: KEPARAHAN_KRITIS,
          penjelasan: `Tanggal transaksi ${tanggal} berada di luar rentang toleransi kegiatan (${formatISODateUTC(minDate)} s.d. ${formatISODateUTC(maxDate)}).`,
          saran_tindak_lanjut:
            "Pastikan pembelian memang terkait kegiatan ini atau sesuaikan toleransi pra/pasca kegiatan jika sah.",
          perlu_klarifikasi: true,
        });
      }
    }

    // 4. R-04 / R-02 / R-03: Kepatuhan terhadap RAB
    if (tx.status_cocok_rab === COCOK_DI_LUAR_POS || !tx.pos_rab_id) {
      if (tx.status_cocok_rab !== COCOK_AMBIGU) {
        findings.push({
          transaksi_id: tx.id,
          kode_aturan: "R-04",
          keparahan: KEPARAHAN_KRITIS,
          penjelasan: `Transaksi ${tx.uraian} sebesar ${formatRupiah(tx.total_nominal)} tidak tercantum dalam Pos RAB kegiatan.`,
          saran_tindak_lanjut:
            "Petakan ke Pos RAB yang tepat jika masih sesuai, atau minta klarifikasi dan keluarkan dari realisasi LPJ.",
          perlu_klarifikasi: true,
        });
      }
    } else {
      const rab = posRABMap.get(tx.pos_rab_id);
      if (rab) {
        const maxUnit = maxAllowedUnitPrice(rab.harga_satuan, aturan.toleransi_selisih_harga_persen);
        if (tx.harga_satuan > maxUnit) {
          const selisih = tx.harga_satuan - rab.harga_satuan;
          findings.push({
            transaksi_id: tx.id,
            kode_aturan: "R-02",
            keparahan: KEPARAHAN_PERINGATAN,
            penjelasan: `Harga satuan ${formatRupiah(tx.harga_satuan)} melebihi RAB ${formatRupiah(rab.harga_satuan)} pada pos ${rab.kode_pos} (${rab.nama_pos}, selisih +${formatRupiah(selisih)}).`,
            saran_tindak_lanjut:
              "Bandingkan harga dengan nota asli, koreksi jika salah baca, atau minta klarifikasi alasan kenaikan harga.",
            perlu_klarifikasi: true,
          });
        }

        const serapan = serapanPerPos.get(rab.id) ?? 0;
        if (serapan > rab.total_anggaran) {
          const lebih = serapan - rab.total_anggaran;
          findings.push({
            transaksi_id: tx.id,
            kode_aturan: "R-03",
            keparahan: KEPARAHAN_KRITIS,
            penjelasan: `Total realisasi pos ${rab.kode_pos} (${rab.nama_pos}) mencapai ${formatRupiah(serapan)}, melebihi pagu ${formatRupiah(rab.total_anggaran)} sebesar +${formatRupiah(lebih)}.`,
            saran_tindak_lanjut:
              "Tinjau transaksi pada pos ini, pindahkan transaksi yang salah pos, atau lakukan koreksi sebelum menyetujui Gerbang 2.",
            perlu_klarifikasi: false,
          });
        }
      }
    }

    // 5. R-05: Syarat stempel/tanda tangan
    if (tx.total_nominal >= aturan.ambang_wajib_stempel_ttd && tx.ada_stempel_atau_ttd !== "ya") {
      findings.push({
        transaksi_id: tx.id,
        kode_aturan: "R-05",
        keparahan: KEPARAHAN_PERINGATAN,
        penjelasan: `Transaksi ${formatRupiah(tx.total_nominal)} mencapai ambang wajib stempel/tanda tangan (${formatRupiah(aturan.ambang_wajib_stempel_ttd)}), namun tidak terlihat stempel atau tanda tangan.`,
        saran_tindak_lanjut: "Minta panitia melampirkan foto nota bertanda tangan/stempel penjual.",
        perlu_klarifikasi: true,
      });
    }

    // 6. R-06: Struk QRIS/transfer tanpa rincian item
    if (
      (tx.metode_pembayaran === "qris" || tx.metode_pembayaran === "transfer") &&
      tx.total_nominal >= aturan.ambang_wajib_rincian_qris &&
      tx.kelengkapan_rincian_item !== "lengkap"
    ) {
      findings.push({
        transaksi_id: tx.id,
        kode_aturan: "R-06",
        keparahan: KEPARAHAN_PERINGATAN,
        penjelasan: `Bukti ${tx.metode_pembayaran.toUpperCase()} senilai ${formatRupiah(tx.total_nominal)} (ambang ${formatRupiah(aturan.ambang_wajib_rincian_qris)}) belum dilengkapi rincian item belanja.`,
        saran_tindak_lanjut: "Minta panitia melampirkan struk kasir atau nota rincian pembelian.",
        perlu_klarifikasi: true,
      });
    }
  }

  return findings;
}

/** Menggabungkan temuan baru dengan temuan lama saat re-check (T-029). */
export function mergeFindings(existing: Temuan[], fresh: CandidateFinding[]): MergePlan {
  const keyOf = (txId: string, rule: string, sev: string) => `${txId}|${rule}|${sev}`;
  const freshMap = new Map<string, CandidateFinding>();
  for (const f of fresh) {
    freshMap.set(keyOf(f.transaksi_id, f.kode_aturan, f.keparahan), f);
  }

  const existingMap = new Map<string, Temuan>();
  const toMarkResolved: string[] = [];
  for (const e of existing) {
    const k = keyOf(e.transaksi_id, e.kode_aturan, e.keparahan);
    existingMap.set(k, e);
    if (!freshMap.has(k) && e.status_gerbang_2 !== G2_DIKOREKSI) {
      toMarkResolved.push(e.id);
    }
  }

  const toInsert: CandidateFinding[] = [];
  for (const [k, f] of freshMap.entries()) {
    const prev = existingMap.get(k);
    if (!prev || prev.status_gerbang_2 === G2_DIKOREKSI) {
      toInsert.push(f);
    }
  }

  return { toInsert, toMarkResolved };
}
