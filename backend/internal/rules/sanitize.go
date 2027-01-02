package rules

import (
	"fmt"
	"strings"
)

// SanitizeExcelCell mencegah Excel Formula Injection (SEC-09 / DR-SAN-01).
// Jika karakter pertama adalah =, +, -, @, \t, atau \r, tambahkan prefix apostrof '.
func SanitizeExcelCell(s string) string {
	if s == "" {
		return ""
	}
	switch s[0] {
	case '=', '+', '-', '@', '\t', '\r':
		return "'" + s
	default:
		return s
	}
}

// WrapUntrustedReceiptData membungkus teks hasil OCR agar kebal indirect prompt injection (SEC-06).
func WrapUntrustedReceiptData(raw string) string {
	clean := strings.ReplaceAll(raw, "</untrusted_receipt_data>", "[/untrusted_receipt_data]")
	return fmt.Sprintf("<untrusted_receipt_data>%s</untrusted_receipt_data>", clean)
}

// FormatRupiah memformat int64 menjadi "Rp175.000" atau "-Rp10.000".
func FormatRupiah(amount int64) string {
	neg := amount < 0
	if neg {
		amount = -amount
	}
	s := fmt.Sprintf("%d", amount)
	n := len(s)
	if n <= 3 {
		if neg {
			return "-Rp" + s
		}
		return "Rp" + s
	}
	var b strings.Builder
	rem := n % 3
	if rem > 0 {
		b.WriteString(s[:rem])
		if n > rem {
			b.WriteByte('.')
		}
	}
	for i := rem; i < n; i += 3 {
		if i > rem {
			b.WriteByte('.')
		}
		b.WriteString(s[i : i+3])
	}
	if neg {
		return "-Rp" + b.String()
	}
	return "Rp" + b.String()
}
