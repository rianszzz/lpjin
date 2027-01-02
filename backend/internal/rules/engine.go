package rules

import (
	"fmt"
	"strings"
	"time"

	"lpjin/backend/internal/domain"
)

// CandidateFinding merupakan hasil evaluasi rule engine sebelum merge ke DB.
type CandidateFinding struct {
	TransaksiID       string
	KodeAturan        string
	Keparahan         string
	Penjelasan        string
	SaranTindakLanjut string
	PerluKlarifikasi  bool
}

type tripletKey struct {
	Tanggal  string
	Nominal  int64
	Merchant string
}

// EvaluateCompliance menjalankan rule engine deterministik R-01 s.d. R-08 sesuai urutan Data-Rules.md Bab 6:
// R-08 -> R-07 -> R-01 -> R-04 -> R-02 -> R-03 -> R-05 -> R-06.
func EvaluateCompliance(
	keg domain.Kegiatan,
	aturan domain.AturanBukti,
	posRABMap map[string]domain.PosRAB,
	txList []domain.Transaksi,
) []CandidateFinding {
	findings := make([]CandidateFinding, 0)

	// Hitung serapan deterministik per Pos RAB dari transaksi aktif yang disetujui/dikoreksi di Gerbang 1.
	serapanPerPos := make(map[string]int64)
	for _, tx := range txList {
		if tx.StatusGerbang1 != domain.G1Disetujui && tx.StatusGerbang1 != domain.G1Dikoreksi {
			continue
		}
		if tx.PosRABID != nil && *tx.PosRABID != "" {
			serapanPerPos[*tx.PosRABID] += tx.TotalNominal
		}
	}

	mulai, errMulai := time.Parse("2006-01-02", keg.TanggalMulai)
	selesai, errSelesai := time.Parse("2006-01-02", keg.TanggalSelesai)
	minDate := mulai.AddDate(0, 0, -aturan.ToleransiHariPra)
	maxDate := selesai.AddDate(0, 0, aturan.ToleransiHariPasca)

	seenTriplet := make(map[tripletKey]string)

	for _, tx := range txList {
		if tx.StatusGerbang1 != domain.G1Disetujui && tx.StatusGerbang1 != domain.G1Dikoreksi {
			continue
		}

		merchant := ""
		if tx.NamaMerchant != nil {
			merchant = strings.TrimSpace(*tx.NamaMerchant)
		}
		tanggal := ""
		if tx.TanggalTransaksi != nil {
			tanggal = strings.TrimSpace(*tx.TanggalTransaksi)
		}

		// 1. R-08: Validitas data & aritmetika
		r08Reasons := make([]string, 0, 4)
		if tx.SelisihAritmetika {
			r08Reasons = append(r08Reasons, "total rincian item tidak sama dengan nominal total nota (> Rp100)")
		}
		if tx.TotalNominal <= 0 {
			r08Reasons = append(r08Reasons, "nominal total harus lebih dari Rp0")
		}
		if tanggal == "" {
			r08Reasons = append(r08Reasons, "tanggal transaksi kosong")
		}
		if merchant == "" {
			r08Reasons = append(r08Reasons, "nama merchant/toko kosong")
		}
		if len(r08Reasons) > 0 {
			findings = append(findings, CandidateFinding{
				TransaksiID:       tx.ID,
				KodeAturan:        "R-08",
				Keparahan:         domain.KeparahanKritis,
				Penjelasan:        "Data bukti tidak valid atau terdapat selisih aritmetika: " + strings.Join(r08Reasons, "; ") + ".",
				SaranTindakLanjut: "Bandingkan rincian item dengan foto nota asli lalu perbaiki nominal/tanggal atau minta bukti yang lebih jelas.",
				PerluKlarifikasi:  true,
			})
		}
		if tx.BiayaAdmin > aturan.MaksBiayaAdmin {
			findings = append(findings, CandidateFinding{
				TransaksiID:       tx.ID,
				KodeAturan:        "R-08",
				Keparahan:         domain.KeparahanPeringatan,
				Penjelasan:        fmt.Sprintf("Biaya admin %s melebihi batas wajar %s.", FormatRupiah(tx.BiayaAdmin), FormatRupiah(aturan.MaksBiayaAdmin)),
				SaranTindakLanjut: "Periksa kembali biaya admin/transfer pada bukti pembayaran.",
				PerluKlarifikasi:  true,
			})
		}

		// 2. R-07: Duplikasi file hash & triplet (tanggal, nominal, merchant)
		if tx.IsDuplikatHash {
			findings = append(findings, CandidateFinding{
				TransaksiID:       tx.ID,
				KodeAturan:        "R-07",
				Keparahan:         domain.KeparahanKritis,
				Penjelasan:        "File bukti identik (SHA-256 sama) dengan bukti lain yang sudah diunggah pada kegiatan ini.",
				SaranTindakLanjut: "Tolak salah satu bukti duplikat agar pengeluaran tidak dihitung dua kali.",
				PerluKlarifikasi:  true,
			})
		} else if tanggal != "" && merchant != "" && tx.TotalNominal > 0 {
			key := tripletKey{
				Tanggal:  tanggal,
				Nominal:  tx.TotalNominal,
				Merchant: strings.ToLower(merchant),
			}
			if prevBuktiID, exists := seenTriplet[key]; exists && prevBuktiID != tx.BuktiID {
				findings = append(findings, CandidateFinding{
					TransaksiID:       tx.ID,
					KodeAturan:        "R-07",
					Keparahan:         domain.KeparahanKritis,
					Penjelasan:        fmt.Sprintf("Terdeteksi potensi duplikat transaksi pada %s di %s sebesar %s.", tanggal, merchant, FormatRupiah(tx.TotalNominal)),
					SaranTindakLanjut: "Konfirmasi ke panitia apakah ini dua pembelian terpisah atau unggahan ganda.",
					PerluKlarifikasi:  true,
				})
			} else {
				seenTriplet[key] = tx.BuktiID
			}
		}

		// 3. R-01: Tanggal di luar periode kegiatan + toleransi pra/pasca
		if tanggal != "" && errMulai == nil && errSelesai == nil {
			if txDate, err := time.Parse("2006-01-02", tanggal); err == nil {
				if txDate.Before(minDate) || txDate.After(maxDate) {
					findings = append(findings, CandidateFinding{
						TransaksiID:       tx.ID,
						KodeAturan:        "R-01",
						Keparahan:         domain.KeparahanKritis,
						Penjelasan:        fmt.Sprintf("Tanggal transaksi %s berada di luar rentang toleransi kegiatan (%s s.d. %s).", tanggal, minDate.Format("2006-01-02"), maxDate.Format("2006-01-02")),
						SaranTindakLanjut: "Pastikan pembelian memang terkait kegiatan ini atau sesuaikan toleransi pra/pasca kegiatan jika sah.",
						PerluKlarifikasi:  true,
					})
				}
			}
		}

		// 4. R-04 / R-02 / R-03: Kepatuhan terhadap RAB
		if tx.StatusCocokRAB == domain.CocokDiLuarPos || tx.PosRABID == nil || *tx.PosRABID == "" {
			if tx.StatusCocokRAB != domain.CocokAmbigu {
				findings = append(findings, CandidateFinding{
					TransaksiID:       tx.ID,
					KodeAturan:        "R-04",
					Keparahan:         domain.KeparahanKritis,
					Penjelasan:        fmt.Sprintf("Transaksi %s sebesar %s tidak tercantum dalam Pos RAB kegiatan.", tx.Uraian, FormatRupiah(tx.TotalNominal)),
					SaranTindakLanjut: "Petakan ke Pos RAB yang tepat jika masih sesuai, atau minta klarifikasi dan keluarkan dari realisasi LPJ.",
					PerluKlarifikasi:  true,
				})
			}
		} else if rab, ok := posRABMap[*tx.PosRABID]; ok {
			// R-02: Harga satuan melebihi batas toleransi RAB
			maxUnit := MaxAllowedUnitPrice(rab.HargaSatuan, aturan.ToleransiSelisihHargaPersen)
			if tx.HargaSatuan > maxUnit {
				selisih := tx.HargaSatuan - rab.HargaSatuan
				findings = append(findings, CandidateFinding{
					TransaksiID:       tx.ID,
					KodeAturan:        "R-02",
					Keparahan:         domain.KeparahanPeringatan,
					Penjelasan:        fmt.Sprintf("Harga satuan %s melebihi RAB %s pada pos %s (%s, selisih +%s).", FormatRupiah(tx.HargaSatuan), FormatRupiah(rab.HargaSatuan), rab.KodePos, rab.NamaPos, FormatRupiah(selisih)),
					SaranTindakLanjut: "Bandingkan harga dengan nota asli, koreksi jika salah baca, atau minta klarifikasi alasan kenaikan harga.",
					PerluKlarifikasi:  true,
				})
			}

			// R-03: Total serapan pos melebihi pagu pos (keputusan Bendahara, perlu_klarifikasi=false)
			if serapan := serapanPerPos[rab.ID]; serapan > rab.TotalAnggaran {
				lebih := serapan - rab.TotalAnggaran
				findings = append(findings, CandidateFinding{
					TransaksiID:       tx.ID,
					KodeAturan:        "R-03",
					Keparahan:         domain.KeparahanKritis,
					Penjelasan:        fmt.Sprintf("Total realisasi pos %s (%s) mencapai %s, melebihi pagu %s sebesar +%s.", rab.KodePos, rab.NamaPos, FormatRupiah(serapan), FormatRupiah(rab.TotalAnggaran), FormatRupiah(lebih)),
					SaranTindakLanjut: "Tinjau transaksi pada pos ini, pindahkan transaksi yang salah pos, atau lakukan koreksi sebelum menyetujui Gerbang 2.",
					PerluKlarifikasi:  false,
				})
			}
		}

		// 5. R-05: Syarat stempel/tanda tangan
		if tx.TotalNominal >= aturan.AmbangWajibStempelTTD && tx.AdaStempelAtauTTD != "ya" {
			findings = append(findings, CandidateFinding{
				TransaksiID:       tx.ID,
				KodeAturan:        "R-05",
				Keparahan:         domain.KeparahanPeringatan,
				Penjelasan:        fmt.Sprintf("Transaksi %s mencapai ambang wajib stempel/tanda tangan (%s), namun tidak terlihat stempel atau tanda tangan.", FormatRupiah(tx.TotalNominal), FormatRupiah(aturan.AmbangWajibStempelTTD)),
				SaranTindakLanjut: "Minta panitia melampirkan foto nota bertanda tangan/stempel penjual.",
				PerluKlarifikasi:  true,
			})
		}

		// 6. R-06: Struk QRIS/transfer tanpa rincian item
		if (tx.MetodePembayaran == "qris" || tx.MetodePembayaran == "transfer") &&
			tx.TotalNominal >= aturan.AmbangWajibRincianQRIS &&
			tx.KelengkapanRincianItem != "lengkap" {
			findings = append(findings, CandidateFinding{
				TransaksiID:       tx.ID,
				KodeAturan:        "R-06",
				Keparahan:         domain.KeparahanPeringatan,
				Penjelasan:        fmt.Sprintf("Bukti %s senilai %s (ambang %s) belum dilengkapi rincian item belanja.", strings.ToUpper(tx.MetodePembayaran), FormatRupiah(tx.TotalNominal), FormatRupiah(aturan.AmbangWajibRincianQRIS)),
				SaranTindakLanjut: "Minta panitia melampirkan struk kasir atau nota rincian pembelian.",
				PerluKlarifikasi:  true,
			})
		}
	}

	return findings
}

// MergeFindings menduplikasi/menggabungkan temuan baru dengan temuan lama saat re-check (T-029).
// - Mempertahankan keputusan lama bila (transaksi_id, kode_aturan, keparahan) masih sama.
// - Menandai temuan lama menjadi 'dikoreksi' bila tidak lagi terpicu.
type MergePlan struct {
	ToInsert       []CandidateFinding
	ToMarkResolved []string
}

func MergeFindings(existing []domain.Temuan, fresh []CandidateFinding) MergePlan {
	type key struct {
		TxID      string
		Rule      string
		Keparahan string
	}
	freshMap := make(map[key]CandidateFinding, len(fresh))
	for _, f := range fresh {
		freshMap[key{f.TransaksiID, f.KodeAturan, f.Keparahan}] = f
	}
	existingMap := make(map[key]domain.Temuan, len(existing))
	var plan MergePlan
	for _, e := range existing {
		k := key{e.TransaksiID, e.KodeAturan, e.Keparahan}
		existingMap[k] = e
		if _, stillPresent := freshMap[k]; !stillPresent {
			if e.StatusGerbang2 != domain.G2Dikoreksi {
				plan.ToMarkResolved = append(plan.ToMarkResolved, e.ID)
			}
		}
	}
	for k, f := range freshMap {
		if prev, exists := existingMap[k]; !exists || prev.StatusGerbang2 == domain.G2Dikoreksi {
			plan.ToInsert = append(plan.ToInsert, f)
		}
	}
	return plan
}
