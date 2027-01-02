package docgen

import (
	"bytes"
	"fmt"
	"image"
	_ "image/jpeg"
	_ "image/png"
)

const (
	MaxDocxImageWidthInch  = 5.5
	MaxDocxImageHeightInch = 6.5
)

// ResizeImageProportional menghitung dimensi (inci) proporsional untuk lampiran DOCX agar tidak terdistorsi (TRD.md Bab 6.2 & T-040).
func ResizeImageProportional(raw []byte) (float64, float64, error) {
	cfg, _, err := image.DecodeConfig(bytes.NewReader(raw))
	if err != nil {
		return 0, 0, fmt.Errorf("gagal membaca dimensi gambar: %w", err)
	}
	return ComputeProportionalInches(cfg.Width, cfg.Height)
}

func ComputeProportionalInches(pxWidth, pxHeight int) (float64, float64, error) {
	if pxWidth <= 0 || pxHeight <= 0 {
		return 0, 0, fmt.Errorf("dimensi gambar tidak valid: %dx%d", pxWidth, pxHeight)
	}
	wInch := MaxDocxImageWidthInch
	hInch := wInch * (float64(pxHeight) / float64(pxWidth))
	if hInch > MaxDocxImageHeightInch {
		scale := MaxDocxImageHeightInch / hInch
		wInch *= scale
		hInch = MaxDocxImageHeightInch
	}
	return wInch, hInch, nil
}
