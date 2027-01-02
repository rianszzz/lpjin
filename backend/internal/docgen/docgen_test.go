package docgen

import (
	"bytes"
	"image"
	"image/png"
	"strings"
	"testing"
	"time"

	"github.com/xuri/excelize/v2"

	"lpjin/backend/internal/domain"
)

func TestComputeProportionalInches(t *testing.T) {
	// Landscape 1600x800 -> width=5.5, height=2.75
	w, h, err := ComputeProportionalInches(1600, 800)
	if err != nil || w != 5.5 || h != 2.75 {
		t.Fatalf("landscape got (%.2f, %.2f, %v)", w, h, err)
	}
	// Tall portrait 600x2400 -> clamped to height=6.5, width=1.625
	w2, h2, err2 := ComputeProportionalInches(600, 2400)
	if err2 != nil || h2 != 6.5 || w2 <= 1.6 || w2 >= 1.65 {
		t.Fatalf("portrait got (%.3f, %.3f, %v)", w2, h2, err2)
	}
}

func TestBuildXLSXAndDOCX(t *testing.T) {
	posID := "pos-1"
	tgl := "2026-12-16"
	maliciousMerchant := "=SUM(A1)"
	org := domain.Organisasi{ID: "org-1", Nama: "HMIF Demo", Institusi: "Universitas Gunadarma"}
	keg := domain.Kegiatan{
		ID: "keg-1", OrganisasiID: "org-1", Nama: "Workshop Web & AI",
		TanggalMulai: "2026-12-15", TanggalSelesai: "2026-12-17", PaguDana: 5000000,
	}
	posRAB := []domain.PosRAB{
		{ID: posID, KegiatanID: keg.ID, KodePos: "POS-01", NamaPos: "Konsumsi", Kategori: "konsumsi", Qty: 10, Satuan: "box", HargaSatuan: 25000, TotalAnggaran: 250000},
	}
	buktiMap := map[string]domain.Bukti{
		"bkt-1": {ID: "bkt-1", KodeBukti: "BKT-001", StatusEkstraksi: domain.EkstraksiExtracted},
	}
	txList := []domain.Transaksi{
		{
			ID: "tx-1", KegiatanID: keg.ID, BuktiID: "bkt-1", KodeBukti: "BKT-001",
			PosRABID: &posID, TanggalTransaksi: &tgl, NamaMerchant: &maliciousMerchant,
			Uraian: "Konsumsi peserta", Kategori: "konsumsi", MetodePembayaran: "qris",
			Qty: 10, Satuan: "box", HargaSatuan: 25000, TotalNominal: 250000,
			StatusGerbang1: domain.G1Disetujui, StatusCocokRAB: domain.CocokSesuai,
		},
	}
	audits := []domain.JejakAudit{
		{ID: "a-1", KegiatanID: keg.ID, AktorLabel: "Rania", Aksi: "gate_2_approved", Kategori: "gerbang", Ringkasan: "Disetujui", CreatedAt: time.Now()},
	}

	xlsxOut, err := BuildXLSX(XLSXInput{
		Organisasi: org, Kegiatan: keg, PosRAB: posRAB, Transaksi: txList,
		BuktiMap: buktiMap, AuditLogs: audits,
	})
	if err != nil {
		t.Fatalf("BuildXLSX failed: %v", err)
	}
	if !xlsxOut.ChecksumSeimbang || xlsxOut.TotalPengeluaran != 250000 {
		t.Fatalf("unexpected xlsx summary: %+v", xlsxOut)
	}

	// Buka ulang XLSX untuk memastikan 4 sheet, formula, dan sanitasi SEC-09
	wb, err := excelize.OpenReader(bytes.NewReader(xlsxOut.Bytes))
	if err != nil {
		t.Fatalf("reopen xlsx failed: %v", err)
	}
	defer wb.Close()
	if len(wb.GetSheetList()) != 4 {
		t.Fatalf("expected 4 sheets, got %v", wb.GetSheetList())
	}
	merchantCell, _ := wb.GetCellValue("Buku Kas Umum", "G3")
	if merchantCell != "'=SUM(A1)" {
		t.Fatalf("SEC-09 failed: expected escaped merchant '=SUM(A1), got %q", merchantCell)
	}
	formulaG2, _ := wb.GetCellFormula("Ringkasan RAB vs Realisasi", "G2")
	if !strings.Contains(formulaG2, "D2*F2") {
		t.Fatalf("expected Excel formula D2*F2, got %q", formulaG2)
	}

	// Uji DOCX termasuk lampiran gambar PNG
	var imgBuf bytes.Buffer
	_ = png.Encode(&imgBuf, image.NewRGBA(image.Rect(0, 0, 400, 300)))
	docxOut, err := BuildDOCX(DOCXInput{
		Organisasi: org, Kegiatan: keg, PosRAB: posRAB, Transaksi: txList,
		BuktiMap: buktiMap, Versi: 1,
		Lampiran: []AttachmentImage{{
			KodeBukti: "BKT-001", Uraian: "Konsumsi peserta", Tanggal: tgl, Nominal: 250000,
			MimeType: "image/png", RawBytes: imgBuf.Bytes(),
		}},
	})
	if err != nil {
		t.Fatalf("BuildDOCX failed: %v", err)
	}
	if len(docxOut.Bytes) < 1000 || docxOut.Bytes[0] != 'P' || docxOut.Bytes[1] != 'K' || docxOut.JumlahLampiranFoto != 1 {
		t.Fatalf("invalid DOCX output: size=%d photos=%d", len(docxOut.Bytes), docxOut.JumlahLampiranFoto)
	}
}
