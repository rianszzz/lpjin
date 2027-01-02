package docgen

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"html"
	"os"
	"path/filepath"
	"strings"

	"github.com/gomutex/godocx"
	"github.com/gomutex/godocx/common/units"
	"github.com/gomutex/godocx/docx"

	"lpjin/backend/internal/domain"
	"lpjin/backend/internal/rules"
)

type AttachmentImage struct {
	KodeBukti string
	Uraian    string
	Tanggal   string
	Nominal   int64
	MimeType  string
	RawBytes  []byte
}

type DOCXInput struct {
	Organisasi    domain.Organisasi
	Kegiatan      domain.Kegiatan
	PosRAB        []domain.PosRAB
	Transaksi     []domain.Transaksi
	BuktiMap      map[string]domain.Bukti
	Temuan        []domain.Temuan
	Pendahuluan   string
	Penutup       string
	Versi         int
	CatatanRevisi string
	Lampiran      []AttachmentImage
}

type DOCXOutput struct {
	Bytes                  []byte
	SHA256                 string
	JumlahHalamanEstimasi  int
	JumlahLampiranFoto     int
}

// BuildDOCX menyusun dokumen LPJ .docx secara programmatic dari nol menggunakan godocx v0.1.5 (ADR-006 / TRD Bab 6.2).
// Menghindari cell merge, nested table, dan round-tripping templat Word kompleks.
func BuildDOCX(in DOCXInput) (*DOCXOutput, error) {
	doc, err := godocx.NewDocument()
	if err != nil {
		return nil, fmt.Errorf("gagal inisialisasi dokumen DOCX: %w", err)
	}
	defer doc.Close()

	// Filter transaksi disetujui
	approvedTx := make([]domain.Transaksi, 0, len(in.Transaksi))
	realisasiByPos := make(map[string]int64)
	var totalRealisasi int64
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
		totalRealisasi += tx.TotalNominal
		if tx.PosRABID != nil && *tx.PosRABID != "" {
			realisasiByPos[*tx.PosRABID] += tx.TotalNominal
		}
	}
	saldoAkhir := in.Kegiatan.PaguDana - totalRealisasi

	// ============================================================
	// HALAMAN SAMPUL
	// ============================================================
	_, _ = doc.AddHeading("LAPORAN PERTANGGUNGJAWABAN KEUANGAN", 1)
	_, _ = doc.AddHeading(in.Kegiatan.Nama, 2)
	doc.AddParagraph(fmt.Sprintf("Organisasi: %s (%s)", in.Organisasi.Nama, in.Organisasi.Institusi))
	doc.AddParagraph(fmt.Sprintf("Periode Kegiatan: %s s.d. %s", in.Kegiatan.TanggalMulai, in.Kegiatan.TanggalSelesai))
	doc.AddParagraph(fmt.Sprintf("Versi Dokumen: v%d", maxInt(in.Versi, 1)))
	if strings.TrimSpace(in.CatatanRevisi) != "" {
		doc.AddParagraph("Catatan Revisi: " + in.CatatanRevisi)
	}
	doc.AddPageBreak()

	// ============================================================
	// BAB I - PENDAHULUAN & RINGKASAN PELAKSANAAN
	// ============================================================
	_, _ = doc.AddHeading("BAB I — PENDAHULUAN DAN RINGKASAN PELAKSANAAN", 1)
	pendahuluan := strings.TrimSpace(in.Pendahuluan)
	if pendahuluan == "" {
		pendahuluan = fmt.Sprintf(
			"Laporan pertanggungjawaban keuangan ini disusun untuk kegiatan %s yang diselenggarakan oleh %s pada %s sampai dengan %s. Seluruh transaksi yang tercantum telah melalui verifikasi bukti transaksi, pencocokan terhadap RAB hingga tingkat harga satuan, serta persetujuan Bendahara melalui tiga gerbang pemeriksaan.",
			in.Kegiatan.Nama, in.Organisasi.Nama, in.Kegiatan.TanggalMulai, in.Kegiatan.TanggalSelesai,
		)
	}
	doc.AddParagraph(pendahuluan)
	doc.AddParagraph(fmt.Sprintf(
		"Ringkasan dana kegiatan: Pagu dana diterima sebesar %s, total realisasi pengeluaran sebesar %s dari %d transaksi disetujui, dengan saldo akhir sebesar %s.",
		rules.FormatRupiah(in.Kegiatan.PaguDana),
		rules.FormatRupiah(totalRealisasi),
		len(approvedTx),
		rules.FormatRupiah(saldoAkhir),
	))

	// ============================================================
	// BAB II - RINGKASAN REALISASI ANGGARAN
	// ============================================================
	_, _ = doc.AddHeading("BAB II — RINGKASAN REALISASI ANGGARAN", 1)
	tRab := doc.AddTable()
	addTableRow(tRab, []string{"Kode", "Nama Pos RAB", "Anggaran", "Realisasi", "Sisa/Defisit"})
	var totalAnggaran int64
	for _, r := range in.PosRAB {
		realPos := realisasiByPos[r.ID]
		sisa := r.TotalAnggaran - realPos
		totalAnggaran += r.TotalAnggaran
		addTableRow(tRab, []string{
			r.KodePos,
			r.NamaPos,
			rules.FormatRupiah(r.TotalAnggaran),
			rules.FormatRupiah(realPos),
			rules.FormatRupiah(sisa),
		})
	}
	addTableRow(tRab, []string{
		"TOTAL",
		"Total RAB vs Realisasi",
		rules.FormatRupiah(totalAnggaran),
		rules.FormatRupiah(totalRealisasi),
		rules.FormatRupiah(totalAnggaran - totalRealisasi),
	})
	doc.AddEmptyParagraph()

	// ============================================================
	// BAB III - RINCIAN PENGELUARAN & CATATAN KEPATUHAN
	// ============================================================
	_, _ = doc.AddHeading("BAB III — RINCIAN PENGELUARAN DAN CATATAN KEPATUHAN", 1)
	tTx := doc.AddTable()
	addTableRow(tTx, []string{"Kode Bukti", "Tanggal", "Merchant / Uraian", "Pos RAB", "Nominal"})
	for _, tx := range approvedTx {
		kodeBukti := tx.KodeBukti
		if kodeBukti == "" {
			if b, ok := in.BuktiMap[tx.BuktiID]; ok {
				kodeBukti = b.KodeBukti
			}
		}
		tgl := "-"
		if tx.TanggalTransaksi != nil && *tx.TanggalTransaksi != "" {
			tgl = *tx.TanggalTransaksi
		}
		merchant := tx.Uraian
		if tx.NamaMerchant != nil && *tx.NamaMerchant != "" {
			merchant = *tx.NamaMerchant + " — " + tx.Uraian
		}
		kodePos := "Di Luar Pos"
		if tx.PosRABID != nil {
			if r, ok := posByID[*tx.PosRABID]; ok {
				kodePos = r.KodePos
			}
		}
		addTableRow(tTx, []string{kodeBukti, tgl, merchant, kodePos, rules.FormatRupiah(tx.TotalNominal)})
	}
	doc.AddEmptyParagraph()

	if len(in.Temuan) > 0 {
		_, _ = doc.AddHeading("Ringkasan Catatan Kepatuhan", 2)
		tTem := doc.AddTable()
		addTableRow(tTem, []string{"Aturan", "Keparahan", "Ringkasan Temuan", "Keputusan Bendahara"})
		for _, tm := range in.Temuan {
			keputusan := tm.StatusGerbang2
			if tm.AlasanKeputusan != nil && *tm.AlasanKeputusan != "" {
				keputusan += " (" + *tm.AlasanKeputusan + ")"
			}
			addTableRow(tTem, []string{tm.KodeAturan, tm.Keparahan, tm.Penjelasan, keputusan})
		}
		doc.AddEmptyParagraph()
	}

	// ============================================================
	// BAB IV - PENUTUP & LEMBAR PENGESAHAN
	// ============================================================
	_, _ = doc.AddHeading("BAB IV — PENUTUP DAN LEMBAR PENGESAHAN", 1)
	penutup := strings.TrimSpace(in.Penutup)
	if penutup == "" {
		penutup = "Demikian laporan pertanggungjawaban keuangan ini disusun dengan sebenar-benarnya berdasarkan bukti transaksi yang telah diverifikasi dan disetujui. Semoga dapat dipergunakan sebagaimana mestinya."
	}
	doc.AddParagraph(penutup)
	doc.AddEmptyParagraph()

	tSign := doc.AddTable()
	addTableRow(tSign, []string{"Ketua Pelaksana", "Bendahara Kegiatan", "Pembina Organisasi"})
	addTableRow(tSign, []string{"\n\n", "\n\n", "\n\n"})
	addTableRow(tSign, []string{
		derefOr(in.Kegiatan.NamaKetua, "( .......................... )"),
		derefOr(in.Kegiatan.NamaBendahara, "( .......................... )"),
		derefOr(in.Kegiatan.NamaPembina, "( .......................... )"),
	})

	// ============================================================
	// LAMPIRAN - BUKTI TRANSAKSI
	// ============================================================
	attachedCount := 0
	if len(in.Lampiran) > 0 {
		doc.AddPageBreak()
		_, _ = doc.AddHeading("LAMPIRAN — BUKTI TRANSAKSI", 1)
		tmpDir, err := os.MkdirTemp("", "lpjin-docx-*")
		if err != nil {
			return nil, err
		}
		defer os.RemoveAll(tmpDir)

		for idx, item := range in.Lampiran {
			doc.AddParagraph(fmt.Sprintf("%s | %s | %s | %s",
				item.KodeBukti, item.Tanggal, item.Uraian, rules.FormatRupiah(item.Nominal)))

			if len(item.RawBytes) > 0 && (item.MimeType == "image/jpeg" || item.MimeType == "image/png") {
				wInch, hInch, dimErr := ResizeImageProportional(item.RawBytes)
				if dimErr == nil {
					ext := ".jpg"
					if item.MimeType == "image/png" {
						ext = ".png"
					}
					imgPath := filepath.Join(tmpDir, fmt.Sprintf("img_%d%s", idx, ext))
					if writeErr := os.WriteFile(imgPath, item.RawBytes, 0o600); writeErr == nil {
						if _, picErr := doc.AddPicture(imgPath, units.Inch(wInch), units.Inch(hInch)); picErr == nil {
							attachedCount++
						}
					}
				}
			} else if item.MimeType == "application/pdf" {
				doc.AddParagraph("[Lampiran berformat PDF tersimpan pada arsip bukti kegiatan.]")
			}
			doc.AddEmptyParagraph()
		}
	}

	var buf bytes.Buffer
	if _, err := doc.WriteTo(&buf); err != nil {
		return nil, fmt.Errorf("gagal menulis stream DOCX: %w", err)
	}
	rawBytes := buf.Bytes()
	sum := sha256.Sum256(rawBytes)
	estPages := 4 + (attachedCount+1)/2
	return &DOCXOutput{
		Bytes:                 rawBytes,
		SHA256:                hex.EncodeToString(sum[:]),
		JumlahHalamanEstimasi: estPages,
		JumlahLampiranFoto:    attachedCount,
	}, nil
}

// BuildHTMLPreview menghasilkan HTML pratinjau aman (ter-escape penuh) untuk ditampilkan di Gerbang 3.
func BuildHTMLPreview(in DOCXInput) string {
	var totalRealisasi int64
	realisasiByPos := make(map[string]int64)
	for _, tx := range in.Transaksi {
		if tx.StatusGerbang1 != domain.G1Disetujui && tx.StatusGerbang1 != domain.G1Dikoreksi {
			continue
		}
		totalRealisasi += tx.TotalNominal
		if tx.PosRABID != nil && *tx.PosRABID != "" {
			realisasiByPos[*tx.PosRABID] += tx.TotalNominal
		}
	}

	var b strings.Builder
	b.WriteString(`<article class="lpj-preview">`)
	b.WriteString(fmt.Sprintf(`<h1>Laporan Pertanggungjawaban: %s</h1>`, html.EscapeString(in.Kegiatan.Nama)))
	b.WriteString(fmt.Sprintf(`<p><strong>%s</strong> (%s) &middot; %s s.d. %s &middot; Versi v%d</p>`,
		html.EscapeString(in.Organisasi.Nama), html.EscapeString(in.Organisasi.Institusi),
		html.EscapeString(in.Kegiatan.TanggalMulai), html.EscapeString(in.Kegiatan.TanggalSelesai), maxInt(in.Versi, 1)))
	b.WriteString(`<h2>BAB I: Ringkasan Pelaksanaan</h2>`)
	b.WriteString(fmt.Sprintf(`<p>Pagu dana: <strong>%s</strong> | Realisasi: <strong>%s</strong> | Saldo akhir: <strong>%s</strong></p>`,
		rules.FormatRupiah(in.Kegiatan.PaguDana), rules.FormatRupiah(totalRealisasi), rules.FormatRupiah(in.Kegiatan.PaguDana-totalRealisasi)))
	b.WriteString(`<h2>BAB II: Ringkasan RAB vs Realisasi</h2><table><thead><tr><th>Kode</th><th>Pos RAB</th><th>Anggaran</th><th>Realisasi</th><th>Sisa</th></tr></thead><tbody>`)
	for _, r := range in.PosRAB {
		realPos := realisasiByPos[r.ID]
		b.WriteString(fmt.Sprintf(`<tr><td>%s</td><td>%s</td><td>%s</td><td>%s</td><td>%s</td></tr>`,
			html.EscapeString(r.KodePos), html.EscapeString(r.NamaPos),
			rules.FormatRupiah(r.TotalAnggaran), rules.FormatRupiah(realPos), rules.FormatRupiah(r.TotalAnggaran-realPos)))
	}
	b.WriteString(`</tbody></table></article>`)
	return b.String()
}

func addTableRow(t *docx.Table, values []string) {
	row := t.AddRow()
	for _, v := range values {
		cell := row.AddCell()
		cell.AddParagraph(v)
	}
}

func derefOr(s *string, fallback string) string {
	if s == nil || strings.TrimSpace(*s) == "" {
		return fallback
	}
	return *s
}

func maxInt(a, b int) int {
	if a > b {
		return a
	}
	return b
}
