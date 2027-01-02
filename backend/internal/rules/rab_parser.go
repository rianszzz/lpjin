package rules

import (
	"bytes"
	"encoding/csv"
	"fmt"
	"io"
	"math"
	"strconv"
	"strings"

	"github.com/xuri/excelize/v2"

	"lpjin/backend/internal/domain"
)

const MaxRABRows = 200

type RABRowInput struct {
	KodePos     string
	NamaPos     string
	Kategori    string
	Qty         float64
	Satuan      string
	HargaSatuan int64
	Catatan     string
}

type RABRowError struct {
	Baris int    `json:"baris"`
	Kolom string `json:"kolom"`
	Pesan string `json:"pesan"`
}

type RABParseResult struct {
	Rows     []RABRowInput
	Warnings []string
}

var rabHeaderAliases = map[string]string{
	"kode_pos":     "kode_pos",
	"kode":         "kode_pos",
	"no pos":       "kode_pos",
	"no_pos":       "kode_pos",
	"nama_pos":     "nama_pos",
	"uraian":       "nama_pos",
	"item":         "nama_pos",
	"pos":          "nama_pos",
	"kategori":     "kategori",
	"qty":          "qty",
	"jumlah":       "qty",
	"volume":       "qty",
	"satuan":       "satuan",
	"unit":         "satuan",
	"harga_satuan": "harga_satuan",
	"harga":        "harga_satuan",
	"catatan":      "catatan",
	"keterangan":   "catatan",
	"total":        "total",
	"total_anggaran": "total",
}

// ParseRABFile mem-parsing file RAB .xlsx atau .csv secara fail-atomic sesuai DR-RAB-01..05.
func ParseRABFile(filename string, raw []byte) (*RABParseResult, *domain.AppError) {
	lower := strings.ToLower(strings.TrimSpace(filename))
	var records [][]string
	if strings.HasSuffix(lower, ".csv") {
		r := csv.NewReader(bytes.NewReader(raw))
		r.FieldsPerRecord = -1
		for {
			rec, err := r.Read()
			if err == io.EOF {
				break
			}
			if err != nil {
				return nil, domain.ErrRABValidation([]RABRowError{{Baris: len(records) + 1, Kolom: "file", Pesan: "Format CSV tidak valid: " + err.Error()}})
			}
			records = append(records, rec)
		}
	} else {
		f, err := excelize.OpenReader(bytes.NewReader(raw))
		if err != nil {
			return nil, domain.ErrRABValidation([]RABRowError{{Baris: 1, Kolom: "file", Pesan: "File XLSX tidak dapat dibuka."}})
		}
		defer f.Close()
		sheets := f.GetSheetList()
		if len(sheets) == 0 {
			return nil, domain.ErrRABValidation([]RABRowError{{Baris: 1, Kolom: "file", Pesan: "Workbook tidak memiliki sheet."}})
		}
		rows, err := f.GetRows(sheets[0])
		if err != nil {
			return nil, domain.ErrRABValidation([]RABRowError{{Baris: 1, Kolom: "file", Pesan: "Gagal membaca baris sheet pertama."}})
		}
		records = rows
	}

	return parseRABRecords(records)
}

func parseRABRecords(records [][]string) (*RABParseResult, *domain.AppError) {
	if len(records) < 2 {
		return nil, domain.ErrRABValidation([]RABRowError{{Baris: 1, Kolom: "file", Pesan: "File RAB harus memiliki baris header dan minimal 1 baris data."}})
	}

	colIdx := make(map[string]int)
	for i, h := range records[0] {
		norm := strings.ToLower(strings.TrimSpace(strings.TrimPrefix(h, "\ufeff")))
		if canonical, ok := rabHeaderAliases[norm]; ok {
			colIdx[canonical] = i
		}
	}

	requiredCols := []string{"nama_pos", "kategori", "qty", "harga_satuan"}
	var headerErrs []RABRowError
	for _, rc := range requiredCols {
		if _, ok := colIdx[rc]; !ok {
			headerErrs = append(headerErrs, RABRowError{Baris: 1, Kolom: rc, Pesan: fmt.Sprintf("Kolom wajib '%s' tidak ditemukan di header.", rc)})
		}
	}
	if len(headerErrs) > 0 {
		return nil, domain.ErrRABValidation(headerErrs)
	}

	getCell := func(rec []string, col string) string {
		idx, ok := colIdx[col]
		if !ok || idx >= len(rec) {
			return ""
		}
		return strings.TrimSpace(rec[idx])
	}

	var result RABParseResult
	var errs []RABRowError
	seenKode := make(map[string]int)
	autoSeq := 1

	for i := 1; i < len(records); i++ {
		rec := records[i]
		if isBlankRow(rec) {
			continue
		}
		rowNum := i + 1
		if len(result.Rows) >= MaxRABRows {
			errs = append(errs, RABRowError{Baris: rowNum, Kolom: "file", Pesan: fmt.Sprintf("Jumlah baris melebihi batas maksimum %d pos RAB.", MaxRABRows)})
			break
		}

		namaPos := getCell(rec, "nama_pos")
		if namaPos == "" {
			errs = append(errs, RABRowError{Baris: rowNum, Kolom: "nama_pos", Pesan: "Nama pos wajib diisi."})
		}

		kategori := strings.ToLower(getCell(rec, "kategori"))
		if !domain.ValidKategori[kategori] {
			errs = append(errs, RABRowError{Baris: rowNum, Kolom: "kategori", Pesan: "Kategori tidak dikenal. Gunakan: konsumsi, perlengkapan, transportasi, publikasi, operasional, lainnya."})
		}

		qty, errQty := ParseDecimalID(getCell(rec, "qty"))
		if errQty != nil || qty <= 0 {
			errs = append(errs, RABRowError{Baris: rowNum, Kolom: "qty", Pesan: "Qty harus berupa angka lebih dari 0."})
		}

		harga, errHarga := ParseRupiahInt64(getCell(rec, "harga_satuan"))
		if errHarga != nil || harga <= 0 {
			errs = append(errs, RABRowError{Baris: rowNum, Kolom: "harga_satuan", Pesan: "Harga satuan harus berupa bilangan bulat Rupiah lebih dari 0."})
		}

		satuan := getCell(rec, "satuan")
		if satuan == "" {
			satuan = "pcs"
		}

		kodePos := strings.ToUpper(getCell(rec, "kode_pos"))
		if kodePos == "" {
			for {
				candidate := fmt.Sprintf("POS-%02d", autoSeq)
				autoSeq++
				if _, used := seenKode[candidate]; !used {
					kodePos = candidate
					break
				}
			}
		} else if prevRow, dup := seenKode[kodePos]; dup {
			errs = append(errs, RABRowError{Baris: rowNum, Kolom: "kode_pos", Pesan: fmt.Sprintf("Kode pos '%s' duplikat dengan baris %d.", kodePos, prevRow)})
		}
		seenKode[kodePos] = rowNum

		if rawTotal := getCell(rec, "total"); rawTotal != "" && errQty == nil && errHarga == nil && qty > 0 && harga > 0 {
			if fileTotal, err := ParseRupiahInt64(rawTotal); err == nil {
				expected := RoundHalfUp(qty, harga)
				if fileTotal != expected {
					result.Warnings = append(result.Warnings, fmt.Sprintf("Baris %d (%s): kolom total file (%s) diabaikan; sistem memakai hasil hitung ulang %s.", rowNum, kodePos, FormatRupiah(fileTotal), FormatRupiah(expected)))
				}
			}
		}

		result.Rows = append(result.Rows, RABRowInput{
			KodePos:     kodePos,
			NamaPos:     namaPos,
			Kategori:    kategori,
			Qty:         qty,
			Satuan:      satuan,
			HargaSatuan: harga,
			Catatan:     getCell(rec, "catatan"),
		})
	}

	if len(errs) > 0 {
		return nil, domain.ErrRABValidation(errs)
	}
	if len(result.Rows) == 0 {
		return nil, domain.ErrRABValidation([]RABRowError{{Baris: 2, Kolom: "file", Pesan: "Tidak ada baris data RAB yang ditemukan."}})
	}
	return &result, nil
}

// ParseRupiahInt64 mem-parsing string Rupiah (mis. "Rp 25.000", "25000", "25.000,00") ke int64 (DR-RAB-05).
func ParseRupiahInt64(raw string) (int64, error) {
	s := strings.TrimSpace(raw)
	if s == "" {
		return 0, fmt.Errorf("kosong")
	}
	s = strings.ReplaceAll(s, "Rp", "")
	s = strings.ReplaceAll(s, "rp", "")
	s = strings.ReplaceAll(s, "RP", "")
	s = strings.ReplaceAll(s, " ", "")
	if idx := strings.Index(s, ","); idx != -1 {
		s = s[:idx]
	}
	s = strings.ReplaceAll(s, ".", "")
	return strconv.ParseInt(s, 10, 64)
}

// ParseDecimalID mem-parsing angka qty dengan dukungan koma desimal Indonesia (mis. "1,5" atau "1.5").
func ParseDecimalID(raw string) (float64, error) {
	s := strings.TrimSpace(raw)
	if s == "" {
		return 0, fmt.Errorf("kosong")
	}
	s = strings.ReplaceAll(s, " ", "")
	if strings.Contains(s, ",") && !strings.Contains(s, ".") {
		s = strings.ReplaceAll(s, ",", ".")
	} else if strings.Contains(s, ",") && strings.Contains(s, ".") {
		s = strings.ReplaceAll(s, ".", "")
		s = strings.ReplaceAll(s, ",", ".")
	}
	v, err := strconv.ParseFloat(s, 64)
	if err != nil || math.IsNaN(v) || math.IsInf(v, 0) {
		return 0, fmt.Errorf("bukan angka")
	}
	return v, nil
}

func isBlankRow(rec []string) bool {
	for _, cell := range rec {
		if strings.TrimSpace(cell) != "" {
			return false
		}
	}
	return true
}

// GenerateRABTemplateXLSX menghasilkan templat RAB .xlsx siap pakai bagi Bendahara.
func GenerateRABTemplateXLSX() ([]byte, error) {
	f := excelize.NewFile()
	defer f.Close()
	sheet := "Templat RAB"
	f.SetSheetName("Sheet1", sheet)

	headers := []string{"kode_pos", "nama_pos", "kategori", "qty", "satuan", "harga_satuan", "catatan"}
	headerStyle, _ := f.NewStyle(&excelize.Style{
		Font:      &excelize.Font{Bold: true, Color: "#FFFFFF"},
		Fill:      excelize.Fill{Type: "pattern", Color: []string{"#0F5C4D"}, Pattern: 1},
		Alignment: &excelize.Alignment{Horizontal: "left", Vertical: "center"},
	})

	for i, h := range headers {
		cell, _ := excelize.CoordinatesToCellName(i+1, 1)
		_ = f.SetCellValue(sheet, cell, h)
		_ = f.SetCellStyle(sheet, cell, cell, headerStyle)
	}

	samples := [][]any{
		{"POS-01", "Konsumsi Snack Peserta", "konsumsi", 40, "box", 15000, "Snack pagi hari 1 & 2"},
		{"POS-02", "Konsumsi Makan Siang", "konsumsi", 40, "box", 25000, "Makan siang peserta & panitia"},
		{"POS-03", "Spanduk & Poster Acara", "publikasi", 4, "lembar", 125000, "Banner backdrop aula"},
	}
	for rIdx, row := range samples {
		for cIdx, val := range row {
			cell, _ := excelize.CoordinatesToCellName(cIdx+1, rIdx+2)
			_ = f.SetCellValue(sheet, cell, val)
		}
	}

	widths := map[string]float64{"A": 12, "B": 30, "C": 16, "D": 10, "E": 12, "F": 16, "G": 32}
	for col, w := range widths {
		_ = f.SetColWidth(sheet, col, col, w)
	}
	_ = f.SetPanes(sheet, &excelize.Panes{Freeze: true, Split: false, XSplit: 0, YSplit: 1, TopLeftCell: "A2", ActivePane: "bottomLeft"})

	buf, err := f.WriteToBuffer()
	if err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}
