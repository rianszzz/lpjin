package rules

import (
	"math"

	"lpjin/backend/internal/domain"
)

const (
	// ArithmeticToleranceRupiah batas toleransi pembulatan kasir (DR-FIN-04)
	ArithmeticToleranceRupiah int64 = 100
	// ConfidenceReviewThreshold batas wajib tinjau (DR-CONF)
	ConfidenceReviewThreshold = 0.80
	// ConfidenceHighThreshold batas batch approval (DR-CONF)
	ConfidenceHighThreshold = 0.90
)

// RoundHalfUp mengalikan qty * hargaSatuan lalu membulatkan half-up ke int64 Rupiah (DR-FIN-03).
func RoundHalfUp(qty float64, hargaSatuan int64) int64 {
	return int64(math.Round(qty * float64(hargaSatuan)))
}

// CheckReceiptArithmetic memverifikasi sum(item.subtotal) + pajak + biaya_admin - diskon vs total_nominal (DR-FIN-04).
// Mengembalikan (selisihAritmetika, expectedTotal).
func CheckReceiptArithmetic(items []domain.LineItem, pajak, biayaAdmin, diskon, totalNominal int64) (bool, int64) {
	if len(items) == 0 {
		return false, totalNominal
	}
	var sum int64
	for _, it := range items {
		sum += it.Subtotal
	}
	expected := sum + pajak + biayaAdmin - diskon
	diff := expected - totalNominal
	if diff < 0 {
		diff = -diff
	}
	return diff > ArithmeticToleranceRupiah, expected
}

// ValidateSplitInvariant memastikan jumlah pecahan <= total asli + Rp100 (DR-FIN-05).
func ValidateSplitInvariant(originalTotal int64, splitTotals []int64) bool {
	if len(splitTotals) < 2 {
		return false
	}
	var sum int64
	for _, v := range splitTotals {
		if v <= 0 {
			return false
		}
		sum += v
	}
	return sum <= originalTotal+ArithmeticToleranceRupiah
}

// MinCoreConfidence mengembalikan skor keyakinan terendah dari 4 field inti (DR-CONF).
func MinCoreConfidence(c domain.ConfidencePerField) float64 {
	m := c.TanggalTransaksi
	if c.NamaMerchant < m {
		m = c.NamaMerchant
	}
	if c.TotalNominal < m {
		m = c.TotalNominal
	}
	if c.DaftarItem < m {
		m = c.DaftarItem
	}
	return m
}

// EligibleForBatchCleanApproval menentukan apakah transaksi boleh masuk batch "Setujui Semua Transaksi Bersih" (DR-CONF).
func EligibleForBatchCleanApproval(tx domain.Transaksi) bool {
	if tx.StatusGerbang1 != domain.G1Menunggu {
		return false
	}
	if MinCoreConfidence(tx.Confidence) < ConfidenceHighThreshold {
		return false
	}
	if tx.SelisihAritmetika || tx.IsDuplikatHash {
		return false
	}
	if tx.TotalNominal <= 0 {
		return false
	}
	if tx.TanggalTransaksi == nil || *tx.TanggalTransaksi == "" {
		return false
	}
	return true
}

// MaxAllowedUnitPrice menghitung harga satuan maksimum yang diperbolehkan dengan toleransi persen (R-02).
func MaxAllowedUnitPrice(rabHargaSatuan int64, toleransiPersen float64) int64 {
	return int64(math.Round(float64(rabHargaSatuan) * (100.0 + toleransiPersen) / 100.0))
}
