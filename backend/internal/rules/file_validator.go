package rules

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"image"
	_ "image/jpeg"
	_ "image/png"
	"strings"
	"unicode"

	"lpjin/backend/internal/domain"
)

const (
	MaxUploadFileBytes  = 5 * 1024 * 1024 // 5 MB (DR-FILE-02)
	MaxBatchUploadFiles = 20              // 20 file per request
	MaxImageDimension   = 8000            // 8000 x 8000 px anti decompression bomb (SEC-05)
)

type ValidatedFile struct {
	MimeType string
	Ext      string
	SHA256   string
	Width    int
	Height   int
}

// ValidateReceiptFile memvalidasi magic bytes, ukuran, dan dimensi gambar (SEC-05 / DR-FILE-01..02).
func ValidateReceiptFile(data []byte) (*ValidatedFile, *domain.AppError) {
	if len(data) == 0 {
		return nil, domain.ErrInvalidFileType("File kosong tidak dapat diunggah.")
	}
	if len(data) > MaxUploadFileBytes {
		return nil, domain.ErrFileTooLarge("Ukuran file melebihi batas maksimum 5 MB.")
	}

	mimeType, ext := detectMagicBytes(data)
	if mimeType == "" {
		return nil, domain.ErrInvalidFileType("Format file tidak valid. Gunakan JPEG, PNG, WebP, atau PDF.")
	}

	sum := sha256.Sum256(data)
	res := &ValidatedFile{
		MimeType: mimeType,
		Ext:      ext,
		SHA256:   hex.EncodeToString(sum[:]),
	}

	if mimeType == "image/jpeg" || mimeType == "image/png" {
		cfg, _, err := image.DecodeConfig(bytes.NewReader(data))
		if err != nil {
			return nil, domain.ErrInvalidFileType("Header gambar rusak atau tidak dapat dibaca.")
		}
		if cfg.Width <= 0 || cfg.Height <= 0 || cfg.Width > MaxImageDimension || cfg.Height > MaxImageDimension {
			return nil, domain.ErrInvalidFileType(fmt.Sprintf("Dimensi gambar melebihi batas maksimum %dx%d piksel.", MaxImageDimension, MaxImageDimension))
		}
		res.Width = cfg.Width
		res.Height = cfg.Height
	} else if mimeType == "image/webp" {
		w, h, ok := parseWebPDimensions(data)
		if ok && (w > MaxImageDimension || h > MaxImageDimension) {
			return nil, domain.ErrInvalidFileType(fmt.Sprintf("Dimensi gambar WebP melebihi batas maksimum %dx%d piksel.", MaxImageDimension, MaxImageDimension))
		}
		res.Width = w
		res.Height = h
	}

	return res, nil
}

func detectMagicBytes(data []byte) (string, string) {
	// JPEG: FF D8 FF
	if len(data) >= 3 && data[0] == 0xFF && data[1] == 0xD8 && data[2] == 0xFF {
		return "image/jpeg", ".jpg"
	}
	// PNG: 89 50 4E 47 0D 0A 1A 0A
	if len(data) >= 8 && bytes.Equal(data[:8], []byte{0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A}) {
		return "image/png", ".png"
	}
	// WebP: RIFF....WEBP
	if len(data) >= 12 && bytes.Equal(data[:4], []byte("RIFF")) && bytes.Equal(data[8:12], []byte("WEBP")) {
		return "image/webp", ".webp"
	}
	// PDF: %PDF
	if len(data) >= 4 && bytes.Equal(data[:4], []byte("%PDF")) {
		return "application/pdf", ".pdf"
	}
	return "", ""
}

func parseWebPDimensions(data []byte) (int, int, bool) {
	if len(data) < 30 {
		return 0, 0, false
	}
	chunk := string(data[12:16])
	switch chunk {
	case "VP8X":
		w := 1 + int(data[24]) + (int(data[25]) << 8) + (int(data[26]) << 16)
		h := 1 + int(data[27]) + (int(data[28]) << 8) + (int(data[29]) << 16)
		return w, h, true
	case "VP8 ":
		if len(data) >= 30 && data[23] == 0x9D && data[24] == 0x01 && data[25] == 0x2A {
			w := int(data[26]) | (int(data[27]&0x3F) << 8)
			h := int(data[28]) | (int(data[29]&0x3F) << 8)
			return w, h, true
		}
	case "VP8L":
		if len(data) >= 25 && data[20] == 0x2F {
			b0, b1, b2, b3 := uint32(data[21]), uint32(data[22]), uint32(data[23]), uint32(data[24])
			bits := b0 | (b1 << 8) | (b2 << 16) | (b3 << 24)
			w := int((bits & 0x3FFF) + 1)
			h := int(((bits >> 14) & 0x3FFF) + 1)
			return w, h, true
		}
	}
	return 0, 0, false
}

// NormalizeWhatsApp menormalisasi kontak WA ke format 628... dengan panjang 10-15 digit (DR-FILE-05 / SEC-13).
func NormalizeWhatsApp(raw string) (string, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return "", nil
	}
	var digits strings.Builder
	for _, r := range trimmed {
		if unicode.IsDigit(r) {
			digits.WriteRune(r)
		}
	}
	d := digits.String()
	if strings.HasPrefix(d, "08") {
		d = "62" + d[1:]
	}
	if !strings.HasPrefix(d, "628") || len(d) < 10 || len(d) > 15 {
		return "", fmt.Errorf("nomor WhatsApp tidak valid: gunakan format Indonesia 08... atau 628... (10-15 digit)")
	}
	return d, nil
}
