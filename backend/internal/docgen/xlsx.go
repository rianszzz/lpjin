package docgen

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"time"

	"github.com/xuri/excelize/v2"

	"lpjin/backend/internal/domain"
	"lpjin/backend/internal/rules"
)

type XLSXInput struct {
	Organisasi  domain.Organisasi
	Kegiatan    domain.Kegiatan
	PosRAB      []domain.PosRAB
	Transaksi   []domain.Transaksi
	BuktiMap    map[string]domain.Bukti
	Temuan      []domain.Temuan
	Klarifikasi map[string]domain.Klarifikasi // key: temuan_id
	AuditLogs   []domain.JejakAudit
}

type XLSXOutput struct {
	Bytes               []byte
	SHA256              string
	TotalPengeluaran    int64
	TotalBarisTransaksi int
	ChecksumSeimbang    bool
}

// BuildXLSX menyusun Buku Kas Umum 4 sheet berumus deterministik dengan proteksi SEC-09 & checksum internal (TRD Bab 6.1).
func BuildXLSX(in XLSXInput) (*XLSXOutput, error) {
	// Filter hanya transaksi layak masuk buku kas sesuai DR-FIN-06.
	approvedTx := make([]domain.Transaksi, 0, len(in.Transaksi))
	var sumPengeluaran int64
	realisasiByPos := make(map[string]int64)
	posByID := make(map[string]domain.PosRAB, len(in.PosRAB))
	for _, r := range in.PosRAB {
		posByID[r.ID] = r
	}

	for _, tx := range in.Transaksi {
		if tx.StatusGerbang1 != domain.G1Disetujui && tx.StatusGerbang1 != domain.G1Dikoreksi {
			continue
		}
		if b, ok := in.BuktiMap[tx.BuktiID]; ok && b.StatusEkstraksi == domain.EkstraksiRejected {
			continue
		}
		approvedTx = append(approvedTx, tx)
		sumPengeluaran += tx.TotalNominal
		if tx.PosRABID != nil && *tx.PosRABID != "" {
			realisasiByPos[*tx.PosRABID] += tx.TotalNominal
		}
	}

	// Validasi checksum internal: total realisasi pada pos + di luar pos harus identik dengan sumPengeluaran.
	var sumMapped, sumUnmapped int64
	for _, r := range in.PosRAB {
		sumMapped += realisasiByPos[r.ID]
	}
	for _, tx := range approvedTx {
		if tx.PosRABID == nil || *tx.PosRABID == "" {
			sumUnmapped += tx.TotalNominal
		}
	}
	if sumMapped+sumUnmapped != sumPengeluaran {
		return nil, fmt.Errorf("checksum buku kas tidak seimbang: mapped+unmapped=%d != pengeluaran=%d", sumMapped+sumUnmapped, sumPengeluaran)
	}

	f := excelize.NewFile()
	defer f.Close()

	headerStyle, _ := f.NewStyle(&excelize.Style{
		Font:      &excelize.Font{Bold: true, Color: "#FFFFFF", Size: 11},
		Fill:      excelize.Fill{Type: "pattern", Color: []string{"#0F5C4D"}, Pattern: 1},
		Alignment: &excelize.Alignment{Horizontal: "left", Vertical: "center", WrapText: true},
	})
	totalStyle, _ := f.NewStyle(&excelize.Style{
		Font: &excelize.Font{Bold: true, Color: "#18181B", Size: 11},
		Fill: excelize.Fill{Type: "pattern", Color: []string{"#E6F4F1"}, Pattern: 1},
	})
	rupiahFmt := `"Rp" #,##0`
	moneyStyle, _ := f.NewStyle(&excelize.Style{CustomNumFmt: &rupiahFmt})
	percentFmt := `0.0%`
	pctStyle, _ := f.NewStyle(&excelize.Style{CustomNumFmt: &percentFmt})
	wrapStyle, _ := f.NewStyle(&excelize.Style{Alignment: &excelize.Alignment{WrapText: true, Vertical: "top"}})

	// ============================================================
	// SHEET 1: Ringkasan RAB vs Realisasi
	// ============================================================
	s1 := "Ringkasan RAB vs Realisasi"
	f.SetSheetName("Sheet1", s1)
	s1Headers := []string{"Kode Pos", "Nama Pos", "Kategori", "Qty RAB", "Satuan", "Harga Satuan", "Total Anggaran", "Total Realisasi", "Sisa/Defisit", "Serapan %", "Status"}
	writeHeaderRow(f, s1, s1Headers, headerStyle)

	txEndRow := 2 + len(approvedTx) // baris 2 = Pagu Masuk, baris 3.. = transaksi
	if txEndRow < 3 {
		txEndRow = 3
	}
	for i, r := range in.PosRAB {
		row := i + 2
		_ = f.SetCellValue(s1, fmt.Sprintf("A%d", row), rules.SanitizeExcelCell(r.KodePos))
		_ = f.SetCellValue(s1, fmt.Sprintf("B%d", row), rules.SanitizeExcelCell(r.NamaPos))
		_ = f.SetCellValue(s1, fmt.Sprintf("C%d", row), rules.SanitizeExcelCell(r.Kategori))
		_ = f.SetCellValue(s1, fmt.Sprintf("D%d", row), r.Qty)
		_ = f.SetCellValue(s1, fmt.Sprintf("E%d", row), rules.SanitizeExcelCell(r.Satuan))
		_ = f.SetCellValue(s1, fmt.Sprintf("F%d", row), r.HargaSatuan)
		_ = f.SetCellFormula(s1, fmt.Sprintf("G%d", row), fmt.Sprintf("D%d*F%d", row, row))
		_ = f.SetCellFormula(s1, fmt.Sprintf("H%d", row), fmt.Sprintf("SUMIF('Buku Kas Umum'!$D$3:$D$%d,A%d,'Buku Kas Umum'!$J$3:$J$%d)", txEndRow, row, txEndRow))
		_ = f.SetCellFormula(s1, fmt.Sprintf("I%d", row), fmt.Sprintf("G%d-H%d", row, row))
		_ = f.SetCellFormula(s1, fmt.Sprintf("J%d", row), fmt.Sprintf("IF(G%d>0,H%d/G%d,0)", row, row, row))

		realisasi := realisasiByPos[r.ID]
		statusPos := "Sesuai"
		if realisasi > r.TotalAnggaran {
			statusPos = "Melebihi Pagu"
		} else if realisasi == 0 {
			statusPos = "Belum Terserap"
		}
		_ = f.SetCellValue(s1, fmt.Sprintf("K%d", row), statusPos)
		_ = f.SetCellStyle(s1, fmt.Sprintf("F%d", row), fmt.Sprintf("I%d", row), moneyStyle)
		_ = f.SetCellStyle(s1, fmt.Sprintf("J%d", row), fmt.Sprintf("J%d", row), pctStyle)
	}

	totRow := len(in.PosRAB) + 2
	_ = f.SetCellValue(s1, fmt.Sprintf("A%d", totRow), "TOTAL")
	_ = f.SetCellValue(s1, fmt.Sprintf("B%d", totRow), "Total RAB & Realisasi")
	if len(in.PosRAB) > 0 {
		_ = f.SetCellFormula(s1, fmt.Sprintf("G%d", totRow), fmt.Sprintf("SUM(G2:G%d)", totRow-1))
		_ = f.SetCellFormula(s1, fmt.Sprintf("H%d", totRow), fmt.Sprintf("SUM(H2:H%d)", totRow-1))
		_ = f.SetCellFormula(s1, fmt.Sprintf("I%d", totRow), fmt.Sprintf("G%d-H%d", totRow, totRow))
		_ = f.SetCellFormula(s1, fmt.Sprintf("J%d", totRow), fmt.Sprintf("IF(G%d>0,H%d/G%d,0)", totRow, totRow, totRow))
	}
	_ = f.SetCellStyle(s1, fmt.Sprintf("A%d", totRow), fmt.Sprintf("K%d", totRow), totalStyle)
	_ = f.SetCellStyle(s1, fmt.Sprintf("G%d", totRow), fmt.Sprintf("I%d", totRow), moneyStyle)
	_ = f.SetCellStyle(s1, fmt.Sprintf("J%d", totRow), fmt.Sprintf("J%d", totRow), pctStyle)

	// Blok ringkasan dana kegiatan
	sumStart := totRow + 2
	_ = f.SetCellValue(s1, fmt.Sprintf("A%d", sumStart), "Ringkasan Kas")
	_ = f.SetCellValue(s1, fmt.Sprintf("B%d", sumStart), "Pagu Dana Diterima")
	_ = f.SetCellValue(s1, fmt.Sprintf("C%d", sumStart), in.Kegiatan.PaguDana)
	_ = f.SetCellStyle(s1, fmt.Sprintf("C%d", sumStart), fmt.Sprintf("C%d", sumStart), moneyStyle)

	_ = f.SetCellValue(s1, fmt.Sprintf("B%d", sumStart+1), "Total Realisasi Pengeluaran")
	_ = f.SetCellFormula(s1, fmt.Sprintf("C%d", sumStart+1), fmt.Sprintf("SUM('Buku Kas Umum'!J3:J%d)", txEndRow))
	_ = f.SetCellStyle(s1, fmt.Sprintf("C%d", sumStart+1), fmt.Sprintf("C%d", sumStart+1), moneyStyle)

	_ = f.SetCellValue(s1, fmt.Sprintf("B%d", sumStart+2), "Saldo Akhir")
	_ = f.SetCellFormula(s1, fmt.Sprintf("C%d", sumStart+2), fmt.Sprintf("C%d-C%d", sumStart, sumStart+1))
	_ = f.SetCellStyle(s1, fmt.Sprintf("C%d", sumStart+2), fmt.Sprintf("C%d", sumStart+2), moneyStyle)

	freezeAndCols(f, s1, map[string]float64{"A": 12, "B": 32, "C": 16, "D": 10, "E": 12, "F": 16, "G": 18, "H": 18, "I": 18, "J": 12, "K": 16})

	// ============================================================
	// SHEET 2: Buku Kas Umum
	// ============================================================
	s2 := "Buku Kas Umum"
	_, _ = f.NewSheet(s2)
	s2Headers := []string{"No", "Tanggal", "Kode Bukti", "Kode Pos", "Kategori", "Uraian", "Merchant", "Metode", "Penerimaan", "Pengeluaran", "Saldo Berjalan", "Status Kepatuhan", "Panitia", "Catatan"}
	writeHeaderRow(f, s2, s2Headers, headerStyle)

	// Baris 2: Pagu Masuk
	_ = f.SetCellValue(s2, "A2", 1)
	_ = f.SetCellValue(s2, "B2", in.Kegiatan.TanggalMulai)
	_ = f.SetCellValue(s2, "C2", "PAGU-001")
	_ = f.SetCellValue(s2, "D2", "-")
	_ = f.SetCellValue(s2, "E2", "penerimaan")
	_ = f.SetCellValue(s2, "F2", rules.SanitizeExcelCell("Penerimaan Pagu Dana: "+in.Kegiatan.Nama))
	_ = f.SetCellValue(s2, "G2", rules.SanitizeExcelCell(in.Organisasi.Nama))
	_ = f.SetCellValue(s2, "H2", "transfer")
	_ = f.SetCellValue(s2, "I2", in.Kegiatan.PaguDana)
	_ = f.SetCellValue(s2, "J2", int64(0))
	_ = f.SetCellFormula(s2, "K2", "I2-J2")
	_ = f.SetCellValue(s2, "L2", "Disetujui")
	_ = f.SetCellStyle(s2, "I2", "K2", moneyStyle)

	for idx, tx := range approvedTx {
		row := idx + 3
		bukti := in.BuktiMap[tx.BuktiID]
		kodePos := "DI-LUAR-POS"
		if tx.PosRABID != nil {
			if r, ok := posByID[*tx.PosRABID]; ok {
				kodePos = r.KodePos
			}
		}
		tgl := ""
		if tx.TanggalTransaksi != nil {
			tgl = *tx.TanggalTransaksi
		}
		merchant := ""
		if tx.NamaMerchant != nil {
			merchant = *tx.NamaMerchant
		}
		panitia := ""
		if bukti.NamaPanitia != nil {
			panitia = *bukti.NamaPanitia
		}
		catatan := ""
		if tx.CatatanBendahara != nil {
			catatan = *tx.CatatanBendahara
		}

		_ = f.SetCellValue(s2, fmt.Sprintf("A%d", row), idx+2)
		_ = f.SetCellValue(s2, fmt.Sprintf("B%d", row), rules.SanitizeExcelCell(tgl))
		_ = f.SetCellValue(s2, fmt.Sprintf("C%d", row), rules.SanitizeExcelCell(bukti.KodeBukti))
		_ = f.SetCellValue(s2, fmt.Sprintf("D%d", row), rules.SanitizeExcelCell(kodePos))
		_ = f.SetCellValue(s2, fmt.Sprintf("E%d", row), rules.SanitizeExcelCell(tx.Kategori))
		_ = f.SetCellValue(s2, fmt.Sprintf("F%d", row), rules.SanitizeExcelCell(tx.Uraian))
		_ = f.SetCellValue(s2, fmt.Sprintf("G%d", row), rules.SanitizeExcelCell(merchant))
		_ = f.SetCellValue(s2, fmt.Sprintf("H%d", row), rules.SanitizeExcelCell(tx.MetodePembayaran))
		_ = f.SetCellValue(s2, fmt.Sprintf("I%d", row), int64(0))
		_ = f.SetCellValue(s2, fmt.Sprintf("J%d", row), tx.TotalNominal)
		_ = f.SetCellFormula(s2, fmt.Sprintf("K%d", row), fmt.Sprintf("K%d+I%d-J%d", row-1, row, row))
		_ = f.SetCellValue(s2, fmt.Sprintf("L%d", row), rules.SanitizeExcelCell(tx.StatusCocokRAB))
		_ = f.SetCellValue(s2, fmt.Sprintf("M%d", row), rules.SanitizeExcelCell(panitia))
		_ = f.SetCellValue(s2, fmt.Sprintf("N%d", row), rules.SanitizeExcelCell(catatan))
		_ = f.SetCellStyle(s2, fmt.Sprintf("I%d", row), fmt.Sprintf("K%d", row), moneyStyle)
	}
	freezeAndCols(f, s2, map[string]float64{"A": 6, "B": 13, "C": 12, "D": 12, "E": 14, "F": 32, "G": 22, "H": 12, "I": 16, "J": 16, "K": 18, "L": 15, "M": 18, "N": 28})

	// ============================================================
	// SHEET 3: Temuan & Klarifikasi
	// ============================================================
	s3 := "Temuan & Klarifikasi"
	_, _ = f.NewSheet(s3)
	s3Headers := []string{"Kode Bukti", "Kode Aturan", "Keparahan", "Penjelasan", "Keputusan", "Alasan Keputusan", "Status Klarifikasi", "Draf Pesan"}
	writeHeaderRow(f, s3, s3Headers, headerStyle)

	txByID := make(map[string]domain.Transaksi, len(in.Transaksi))
	for _, tx := range in.Transaksi {
		txByID[tx.ID] = tx
	}
	for i, tm := range in.Temuan {
		row := i + 2
		kodeBukti := tm.KodeBukti
		if kodeBukti == "" {
			if tx, ok := txByID[tm.TransaksiID]; ok {
				if b, okB := in.BuktiMap[tx.BuktiID]; okB {
					kodeBukti = b.KodeBukti
				}
			}
		}
		alasan := ""
		if tm.AlasanKeputusan != nil {
			alasan = *tm.AlasanKeputusan
		}
		klStatus := "-"
		klDraft := ""
		if kl, ok := in.Klarifikasi[tm.ID]; ok {
			klStatus = kl.Status
			klDraft = kl.DrafPesan
		}

		_ = f.SetCellValue(s3, fmt.Sprintf("A%d", row), rules.SanitizeExcelCell(kodeBukti))
		_ = f.SetCellValue(s3, fmt.Sprintf("B%d", row), rules.SanitizeExcelCell(tm.KodeAturan))
		_ = f.SetCellValue(s3, fmt.Sprintf("C%d", row), rules.SanitizeExcelCell(tm.Keparahan))
		_ = f.SetCellValue(s3, fmt.Sprintf("D%d", row), rules.SanitizeExcelCell(tm.Penjelasan))
		_ = f.SetCellValue(s3, fmt.Sprintf("E%d", row), rules.SanitizeExcelCell(tm.StatusGerbang2))
		_ = f.SetCellValue(s3, fmt.Sprintf("F%d", row), rules.SanitizeExcelCell(alasan))
		_ = f.SetCellValue(s3, fmt.Sprintf("G%d", row), rules.SanitizeExcelCell(klStatus))
		_ = f.SetCellValue(s3, fmt.Sprintf("H%d", row), rules.SanitizeExcelCell(klDraft))
		_ = f.SetCellStyle(s3, fmt.Sprintf("D%d", row), fmt.Sprintf("D%d", row), wrapStyle)
		_ = f.SetCellStyle(s3, fmt.Sprintf("F%d", row), fmt.Sprintf("F%d", row), wrapStyle)
		_ = f.SetCellStyle(s3, fmt.Sprintf("H%d", row), fmt.Sprintf("H%d", row), wrapStyle)
	}
	freezeAndCols(f, s3, map[string]float64{"A": 12, "B": 12, "C": 14, "D": 42, "E": 14, "F": 34, "G": 18, "H": 45})

	// ============================================================
	// SHEET 4: Jejak Audit
	// ============================================================
	s4 := "Jejak Audit"
	_, _ = f.NewSheet(s4)
	s4Headers := []string{"Waktu (WIB)", "Aktor", "Tipe Aksi", "Kategori", "Ringkasan"}
	writeHeaderRow(f, s4, s4Headers, headerStyle)

	wib := time.FixedZone("WIB", 7*3600)
	for i, a := range in.AuditLogs {
		row := i + 2
		_ = f.SetCellValue(s4, fmt.Sprintf("A%d", row), a.CreatedAt.In(wib).Format("2006-01-02 15:04:05"))
		_ = f.SetCellValue(s4, fmt.Sprintf("B%d", row), rules.SanitizeExcelCell(a.AktorLabel))
		_ = f.SetCellValue(s4, fmt.Sprintf("C%d", row), rules.SanitizeExcelCell(a.Aksi))
		_ = f.SetCellValue(s4, fmt.Sprintf("D%d", row), rules.SanitizeExcelCell(a.Kategori))
		_ = f.SetCellValue(s4, fmt.Sprintf("E%d", row), rules.SanitizeExcelCell(a.Ringkasan))
		_ = f.SetCellStyle(s4, fmt.Sprintf("E%d", row), fmt.Sprintf("E%d", row), wrapStyle)
	}
	freezeAndCols(f, s4, map[string]float64{"A": 22, "B": 22, "C": 22, "D": 16, "E": 45})

	buf, err := f.WriteToBuffer()
	if err != nil {
		return nil, err
	}
	rawBytes := buf.Bytes()
	sum := sha256.Sum256(rawBytes)
	return &XLSXOutput{
		Bytes:               rawBytes,
		SHA256:              hex.EncodeToString(sum[:]),
		TotalPengeluaran:    sumPengeluaran,
		TotalBarisTransaksi: len(approvedTx),
		ChecksumSeimbang:    true,
	}, nil
}

func writeHeaderRow(f *excelize.File, sheet string, headers []string, style int) {
	for i, h := range headers {
		cell, _ := excelize.CoordinatesToCellName(i+1, 1)
		_ = f.SetCellValue(sheet, cell, h)
		_ = f.SetCellStyle(sheet, cell, cell, style)
	}
}

func freezeAndCols(f *excelize.File, sheet string, widths map[string]float64) {
	for col, w := range widths {
		_ = f.SetColWidth(sheet, col, col, w)
	}
	_ = f.SetPanes(sheet, &excelize.Panes{
		Freeze: true, Split: false, XSplit: 0, YSplit: 1, TopLeftCell: "A2", ActivePane: "bottomLeft",
	})
}
