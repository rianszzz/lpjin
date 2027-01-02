package main

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"flag"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"

	"lpjin/backend/internal/ai"
	"lpjin/backend/internal/domain"
	"lpjin/backend/internal/rules"
)

type GroundTruthEntry struct {
	File              string   `json:"file"`
	KondisiFoto       string   `json:"kondisi_foto"`
	MetodePembayaran  string   `json:"metode_pembayaran"`
	TanggalTransaksi  string   `json:"tanggal_transaksi"`
	TotalNominal      int64    `json:"total_nominal"`
	PosRABKode        string   `json:"pos_rab_kode"`
	AnomaliDiharapkan []string `json:"anomali_diharapkan"`
}

func main() {
	datasetDir := flag.String("dataset", "../tests/dataset", "Direktori dataset 50 bukti sintetis + ground_truth.json")
	flag.Parse()

	gtPath := filepath.Join(*datasetDir, "ground_truth.json")
	rawGT, err := os.ReadFile(gtPath)
	if err != nil {
		fmt.Fprintf(os.Stderr, "Gagal membaca %s: %v\n", gtPath, err)
		os.Exit(1)
	}
	var entries []GroundTruthEntry
	if err := json.Unmarshal(rawGT, &entries); err != nil {
		fmt.Fprintf(os.Stderr, "Format ground_truth.json tidak valid: %v\n", err)
		os.Exit(1)
	}

	apiKey := strings.TrimSpace(os.Getenv("DEEPSEEK_API_KEY"))
	client := ai.NewDeepSeekClient(apiKey, os.Getenv("DEEPSEEK_BASE_URL"))

	start := time.Now()
	exactNominal := 0
	exactTanggal := 0
	processed := 0
	failed := 0

	for _, e := range entries {
		imgPath := filepath.Join(*datasetDir, e.File)
		imgBytes, err := os.ReadFile(imgPath)
		if err != nil {
			failed++
			continue
		}
		validated, appErr := rules.ValidateReceiptFile(imgBytes)
		if appErr != nil {
			failed++
			continue
		}
		processed++
		if apiKey == "" {
			continue
		}
		ctx, cancel := context.WithTimeout(context.Background(), 40*time.Second)
		out, _, err := ai.CallAndDecodeStrict[ai.BacaBuktiOutput](ctx, client, ai.ChatRequest{
			SystemPrompt: ai.StaticSystemPrompt,
			UserPrompt:   "Ekstrak data nota berikut ke format JSON BacaBuktiOutput.",
			Images: []ai.ImageInput{{
				MimeType:   validated.MimeType,
				Base64Data: base64.StdEncoding.EncodeToString(imgBytes),
			}},
			Temperature: 0.0,
			SchemaName:  "BacaBuktiOutput",
			JSONSchema:  ai.SchemaBacaBukti,
		})
		cancel()
		if err != nil {
			failed++
			continue
		}
		if out.TotalNominal == e.TotalNominal {
			exactNominal++
		}
		if out.TanggalTransaksi != nil && *out.TanggalTransaksi == e.TanggalTransaksi {
			exactTanggal++
		}
	}

	report := map[string]any{
		"total_dataset":      len(entries),
		"terbaca_file":       processed,
		"gagal":              failed,
		"exact_nominal":      exactNominal,
		"exact_tanggal":      exactTanggal,
		"durasi_total_detik": time.Since(start).Seconds(),
		"model":              ai.ModelDeepSeekFlash,
		"mode":               map[bool]string{true: "dry-run-no-api-key", false: "live-deepseek"}[apiKey == ""],
		"status_target":      domain.StatusFinalized,
	}
	enc, _ := json.MarshalIndent(report, "", "  ")
	fmt.Println(string(enc))
}
