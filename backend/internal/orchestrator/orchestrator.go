package orchestrator

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"log/slog"
	"math"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/google/uuid"

	"lpjin/backend/internal/ai"
	"lpjin/backend/internal/docgen"
	"lpjin/backend/internal/domain"
	"lpjin/backend/internal/repo"
	"lpjin/backend/internal/rules"
)

type Orchestrator struct {
	repo        *repo.PostgresRepo
	storage     repo.StorageClient
	aiProvider  ai.AIProvider
	broker      *SSEBroker
	logger      *slog.Logger
	concurrency int
	wg          sync.WaitGroup
}

func New(r *repo.PostgresRepo, st repo.StorageClient, provider ai.AIProvider, logger *slog.Logger, concurrency int) *Orchestrator {
	if concurrency < 1 {
		concurrency = 4
	}
	return &Orchestrator{
		repo:        r,
		storage:     st,
		aiProvider:  provider,
		broker:      NewSSEBroker(),
		logger:      logger,
		concurrency: concurrency,
	}
}

func (o *Orchestrator) Broker() *SSEBroker {
	return o.broker
}

func (o *Orchestrator) Wait() {
	o.wg.Wait()
}

// ResumeStuckJobs dijalankan saat startup container (ADR-004 / Architecture.md Bab 5).
func (o *Orchestrator) ResumeStuckJobs(ctx context.Context) {
	if o.repo == nil {
		return
	}
	stuck, err := o.repo.MarkStuckSessionsQueued(ctx, 3*time.Minute)
	if err != nil {
		o.logger.Warn("resume_stuck_jobs_failed", "error", err.Error())
		return
	}
	for _, s := range stuck {
		o.logger.Info("resuming_stuck_session", "run_id", s.ID, "kegiatan_id", s.KegiatanID)
		o.LaunchExtraction(s.ID, s.KegiatanID)
	}
}

// LaunchExtraction memproses seluruh bukti berstatus 'uploaded' dengan worker pool concurrency=4 lalu berhenti di Gerbang 1.
func (o *Orchestrator) LaunchExtraction(runID, kegiatanID string) {
	o.wg.Add(1)
	go func() {
		defer o.wg.Done()
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Minute)
		defer cancel()

		o.runExtraction(ctx, runID, kegiatanID)
	}()
}

func (o *Orchestrator) runExtraction(ctx context.Context, runID, kegiatanID string) {
	buktiList, err := o.repo.ListBukti(ctx, kegiatanID)
	if err != nil {
		msg := "Gagal membaca daftar bukti: " + err.Error()
		_ = o.repo.UpdateSesiAgenProgress(ctx, runID, domain.SesiFailed, domain.StatusExtracting, 0, 0, &msg)
		return
	}

	pending := make([]domain.Bukti, 0)
	for _, b := range buktiList {
		if b.StatusEkstraksi == domain.EkstraksiUploaded {
			pending = append(pending, b)
		}
	}

	total := len(pending)
	_ = o.repo.UpdateKegiatanStatus(ctx, kegiatanID, domain.StatusExtracting)
	_ = o.repo.UpdateSesiAgenProgress(ctx, runID, domain.SesiRunning, domain.StatusExtracting, 0, total, nil)
	o.broker.Publish(runID, "run.started", map[string]any{"run_id": runID, "tahap": domain.StatusExtracting, "total": total})

	var completed atomic.Int32
	jobs := make(chan domain.Bukti, len(pending))
	for _, b := range pending {
		jobs <- b
	}
	close(jobs)

	var poolWG sync.WaitGroup
	workers := o.concurrency
	if workers > len(pending) && len(pending) > 0 {
		workers = len(pending)
	}
	for i := 0; i < workers; i++ {
		poolWG.Add(1)
		go func() {
			defer poolWG.Done()
			for b := range jobs {
				o.processSingleReceipt(ctx, runID, kegiatanID, b, &completed, total)
			}
		}()
	}
	poolWG.Wait()

	_ = o.repo.UpdateKegiatanStatus(ctx, kegiatanID, domain.StatusGate1Pending)
	_ = o.repo.UpdateSesiAgenProgress(ctx, runID, domain.SesiWaitingGate, domain.StatusGate1Pending, int(completed.Load()), total, nil)
	_ = o.repo.AppendAuditLog(ctx, domain.JejakAudit{
		KegiatanID: kegiatanID,
		AktorTipe:  "agen",
		AktorLabel: "Orkestrator LPJin",
		Kategori:   "gerbang",
		Aksi:       "gate_1_waiting",
		Ringkasan:  fmt.Sprintf("Ekstraksi selesai (%d/%d bukti). Menunggu tinjauan Bendahara di Gerbang 1.", completed.Load(), total),
	})
	o.broker.Publish(runID, "gate.waiting", map[string]any{
		"gerbang":         1,
		"status_kegiatan": domain.StatusGate1Pending,
		"ringkasan":       fmt.Sprintf("%d bukti siap ditinjau di Gerbang 1", total),
	})
}

func (o *Orchestrator) processSingleReceipt(ctx context.Context, runID, kegiatanID string, b domain.Bukti, completed *atomic.Int32, total int) {
	start := time.Now()
	modelName := o.aiProvider.Name()
	_ = o.repo.UpdateBuktiExtraction(ctx, b.ID, domain.EkstraksiProcessing, nil)
	o.broker.Publish(runID, "tool.started", map[string]any{
		"tool":       "baca_bukti",
		"bukti_kode": b.KodeBukti,
		"provider":   modelName,
	})

	rawImg, err := o.storage.Download(ctx, repo.BucketBuktiTransaksi, b.StoragePath)
	if err != nil {
		o.recordReceiptFailure(ctx, runID, kegiatanID, b, modelName, int(time.Since(start).Milliseconds()), "STORAGE_READ_ERROR", err.Error())
		done := int(completed.Add(1))
		_ = o.repo.UpdateSesiAgenProgress(ctx, runID, domain.SesiRunning, domain.StatusExtracting, done, total, nil)
		return
	}

	req := ai.ChatRequest{
		SystemPrompt: ai.StaticSystemPrompt,
		UserPrompt:   "Ekstrak seluruh data nota/struk transaksi pada gambar terlampir sesuai skema JSON BacaBuktiOutput. Jangan menebak angka yang tidak terbaca; beri skor keyakinan rendah (< 0.80) jika ragu.",
		Images: []ai.ImageInput{{
			MimeType:   b.MimeType,
			Base64Data: base64.StdEncoding.EncodeToString(rawImg),
		}},
		Temperature: 0.0,
		SchemaName:  "BacaBuktiOutput",
		JSONSchema:  ai.SchemaBacaBukti,
	}

	parsed, resp, err := ai.CallAndDecodeStrict[ai.BacaBuktiOutput](ctx, o.aiProvider, req)
	dur := int(time.Since(start).Milliseconds())
	if err != nil {
		o.recordReceiptFailure(ctx, runID, kegiatanID, b, modelName, dur, "AI_EXTRACTION_FAILED", err.Error())
		done := int(completed.Add(1))
		_ = o.repo.UpdateSesiAgenProgress(ctx, runID, domain.SesiRunning, domain.StatusExtracting, done, total, nil)
		return
	}

	selisihAritmetika, _ := rules.CheckReceiptArithmetic(parsed.DaftarItem, parsed.Pajak, parsed.BiayaAdmin, parsed.Diskon, parsed.TotalNominal)
	qty := 1.0
	satuan := "paket"
	hargaSatuan := parsed.TotalNominal
	uraian := "Pembelian kegiatan"
	if len(parsed.DaftarItem) == 1 {
		it := parsed.DaftarItem[0]
		if it.Qty > 0 {
			qty = it.Qty
		}
		if strings.TrimSpace(it.Satuan) != "" {
			satuan = it.Satuan
		}
		hargaSatuan = it.HargaSatuan
		uraian = it.Nama
	} else if len(parsed.DaftarItem) > 1 {
		names := make([]string, 0, len(parsed.DaftarItem))
		for _, it := range parsed.DaftarItem {
			if strings.TrimSpace(it.Nama) != "" {
				names = append(names, it.Nama)
			}
		}
		if len(names) > 0 {
			uraian = strings.Join(names, ", ")
		}
	} else if parsed.NamaMerchant != nil && *parsed.NamaMerchant != "" {
		uraian = "Belanja di " + *parsed.NamaMerchant
	}

	rawOCR, _ := json.Marshal(parsed)
	_ = o.repo.UpdateBuktiExtraction(ctx, b.ID, domain.EkstraksiExtracted, rawOCR)

	txRec := domain.Transaksi{
		KegiatanID:             kegiatanID,
		BuktiID:                b.ID,
		TanggalTransaksi:       parsed.TanggalTransaksi,
		NamaMerchant:           parsed.NamaMerchant,
		Uraian:                 uraian,
		Kategori:               parsed.KategoriSaran,
		MetodePembayaran:       parsed.MetodePembayaran,
		Qty:                    qty,
		Satuan:                 satuan,
		HargaSatuan:            hargaSatuan,
		Pajak:                  parsed.Pajak,
		BiayaAdmin:             parsed.BiayaAdmin,
		Diskon:                 parsed.Diskon,
		TotalNominal:           parsed.TotalNominal,
		LineItems:              parsed.DaftarItem,
		AdaStempelAtauTTD:      parsed.AdaStempelAtauTTD,
		KelengkapanRincianItem: parsed.KelengkapanRincianItem,
		Confidence:             parsed.ConfidencePerField,
		SelisihAritmetika:      selisihAritmetika,
		StatusGerbang1:         domain.G1Menunggu,
		StatusCocokRAB:         domain.CocokBelum,
	}
	_, _ = o.repo.CreateTransaksi(ctx, txRec)

	inSum, _ := json.Marshal(map[string]any{"bukti_kode": b.KodeBukti})
	outSum, _ := json.Marshal(map[string]any{"total_nominal": parsed.TotalNominal, "selisih_aritmetika": selisihAritmetika, "tokens": resp.PromptTokens + resp.OutputTokens})
	_, _ = o.repo.CreateEksekusiTool(ctx, domain.EksekusiTool{
		SesiAgenID:    runID,
		KegiatanID:    kegiatanID,
		NamaTool:      "baca_bukti",
		ProviderModel: &modelName,
		Status:        "done",
		DurasiMs:      &dur,
		InputRingkas:  inSum,
		OutputRingkas: outSum,
	})
	_ = o.repo.AppendAuditLog(ctx, domain.JejakAudit{
		KegiatanID: kegiatanID,
		AktorTipe:  "agen",
		AktorLabel: modelName,
		Kategori:   "tool_call",
		Aksi:       "baca_bukti",
		Ringkasan:  fmt.Sprintf("Membaca %s: nominal %s (selisih aritmetika: %v).", b.KodeBukti, rules.FormatRupiah(parsed.TotalNominal), selisihAritmetika),
	})

	done := int(completed.Add(1))
	_ = o.repo.UpdateSesiAgenProgress(ctx, runID, domain.SesiRunning, domain.StatusExtracting, done, total, nil)
	o.broker.Publish(runID, "tool.completed", map[string]any{
		"tool":       "baca_bukti",
		"bukti_kode": b.KodeBukti,
		"durasi_ms":  dur,
		"progres":    fmt.Sprintf("%d/%d", done, total),
	})
}

func (o *Orchestrator) recordReceiptFailure(ctx context.Context, runID, kegiatanID string, b domain.Bukti, model string, dur int, code, detail string) {
	_ = o.repo.UpdateBuktiExtraction(ctx, b.ID, domain.EkstraksiFailed, nil)
	inSum, _ := json.Marshal(map[string]any{"bukti_kode": b.KodeBukti})
	_, _ = o.repo.CreateEksekusiTool(ctx, domain.EksekusiTool{
		SesiAgenID:   runID,
		KegiatanID:   kegiatanID,
		NamaTool:     "baca_bukti",
		ProviderModel: &model,
		Status:       "failed",
		DurasiMs:     &dur,
		InputRingkas: inSum,
		ErrorDetail:  &detail,
	})
	_ = o.repo.AppendAuditLog(ctx, domain.JejakAudit{
		KegiatanID: kegiatanID,
		AktorTipe:  "agen",
		AktorLabel: model,
		Kategori:   "tool_call",
		Aksi:       "baca_bukti_failed",
		Ringkasan:  fmt.Sprintf("Ekstraksi %s gagal (%s). Jalur Isi Manual tersedia di Gerbang 1.", b.KodeBukti, code),
	})
	o.broker.Publish(runID, "tool.failed", map[string]any{
		"tool":       "baca_bukti",
		"bukti_kode": b.KodeBukti,
		"error":      code,
		"fallback":   "manual",
	})
}

// LaunchAnalysis menjalankan cocokkan_rab -> periksa_bukti -> cabang kondisional minta_klarifikasi -> berhenti di Gerbang 2 (AUD-02, AUD-03).
func (o *Orchestrator) LaunchAnalysis(runID, kegiatanID string) {
	o.wg.Add(1)
	go func() {
		defer o.wg.Done()
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Minute)
		defer cancel()

		o.runAnalysis(ctx, runID, kegiatanID)
	}()
}

func (o *Orchestrator) runAnalysis(ctx context.Context, runID, kegiatanID string) {
	keg, err := o.repo.GetKegiatan(ctx, kegiatanID)
	if err != nil || keg == nil {
		return
	}
	aturan, err := o.repo.GetAturanBukti(ctx, kegiatanID)
	if err != nil || aturan == nil {
		return
	}
	posList, err := o.repo.ListPosRABWithRealisasi(ctx, kegiatanID)
	if err != nil {
		return
	}
	txList, err := o.repo.ListTransaksi(ctx, kegiatanID)
	if err != nil {
		return
	}

	_ = o.repo.UpdateKegiatanStatus(ctx, kegiatanID, domain.StatusAnalyzing)
	_ = o.repo.UpdateSesiAgenProgress(ctx, runID, domain.SesiRunning, domain.StatusAnalyzing, 0, len(txList), nil)
	o.broker.Publish(runID, "run.started", map[string]any{"run_id": runID, "tahap": domain.StatusAnalyzing, "total": len(txList)})

	posMap := make(map[string]domain.PosRAB, len(posList))
	for _, r := range posList {
		posMap[r.ID] = r
	}

	// Tahap 3A: cocokkan_rab untuk transaksi yang belum dipetakan manual
	for i := range txList {
		tx := &txList[i]
		if tx.StatusGerbang1 != domain.G1Disetujui && tx.StatusGerbang1 != domain.G1Dikoreksi {
			continue
		}
		if tx.PosRABID != nil && *tx.PosRABID != "" && tx.SkorCocokRAB != nil && *tx.SkorCocokRAB >= 0.999 {
			// Sudah dipetakan manual oleh bendahara (DR-MATCH-04), hitung ulang selisih harga saja
			if rab, ok := posMap[*tx.PosRABID]; ok {
				tx.SelisihHargaSatuan = tx.HargaSatuan - rab.HargaSatuan
				maxUnit := rules.MaxAllowedUnitPrice(rab.HargaSatuan, aturan.ToleransiSelisihHargaPersen)
				if tx.HargaSatuan > maxUnit {
					tx.StatusCocokRAB = domain.CocokSelisih
				} else {
					tx.StatusCocokRAB = domain.CocokSesuai
				}
				_, _ = o.repo.UpdateTransaksi(ctx, *tx)
			}
			continue
		}
		o.matchSingleTransaction(ctx, runID, kegiatanID, tx, posList, posMap, *aturan)
	}

	// Muat ulang transaksi terbaru lalu jalankan rule engine deterministik Go (R-01..R-08)
	txList, _ = o.repo.ListTransaksi(ctx, kegiatanID)
	startRule := time.Now()
	freshFindings := rules.EvaluateCompliance(*keg, *aturan, posMap, txList)
	existingFindings, _ := o.repo.ListTemuan(ctx, kegiatanID)
	mergePlan := rules.MergeFindings(existingFindings, freshFindings)

	_ = o.repo.MarkTemuanResolved(ctx, mergePlan.ToMarkResolved)
	insertedFindings := make([]domain.Temuan, 0, len(mergePlan.ToInsert))
	for _, cf := range mergePlan.ToInsert {
		created, err := o.repo.CreateTemuan(ctx, domain.Temuan{
			KegiatanID:        kegiatanID,
			TransaksiID:       cf.TransaksiID,
			KodeAturan:        cf.KodeAturan,
			Keparahan:         cf.Keparahan,
			Penjelasan:        cf.Penjelasan,
			SaranTindakLanjut: cf.SaranTindakLanjut,
			PerluKlarifikasi:  cf.PerluKlarifikasi,
		})
		if err == nil && created != nil {
			insertedFindings = append(insertedFindings, *created)
		}
	}
	_ = o.repo.ClearPerluPeriksaUlang(ctx, kegiatanID)

	goModel := "go-deterministic"
	durRule := int(time.Since(startRule).Milliseconds())
	outRule, _ := json.Marshal(map[string]any{"temuan_baru": len(insertedFindings), "temuan_terselesaikan": len(mergePlan.ToMarkResolved)})
	_, _ = o.repo.CreateEksekusiTool(ctx, domain.EksekusiTool{
		SesiAgenID:    runID,
		KegiatanID:    kegiatanID,
		NamaTool:      "periksa_bukti",
		ProviderModel: &goModel,
		Status:        "done",
		DurasiMs:      &durRule,
		OutputRingkas: outRule,
	})
	o.broker.Publish(runID, "tool.completed", map[string]any{"tool": "periksa_bukti", "durasi_ms": durRule, "temuan_baru": len(insertedFindings)})

	// Tahap 3B: Cabang kondisional minta_klarifikasi (AUD-03: lompati bila 0 temuan perlu klarifikasi)
	allFindings, _ := o.repo.ListTemuan(ctx, kegiatanID)
	existingKlar, _ := o.repo.ListKlarifikasi(ctx, kegiatanID)
	klarByTemuan := make(map[string]bool, len(existingKlar))
	for _, kl := range existingKlar {
		klarByTemuan[kl.TemuanID] = true
	}

	txByID := make(map[string]domain.Transaksi, len(txList))
	for _, tx := range txList {
		txByID[tx.ID] = tx
	}

	draftCount := 0
	for _, tm := range allFindings {
		if !tm.PerluKlarifikasi || tm.StatusGerbang2 == domain.G2Dikoreksi || klarByTemuan[tm.ID] {
			continue
		}
		o.generateClarificationDraft(ctx, runID, *keg, tm, txByID[tm.TransaksiID])
		draftCount++
	}

	_ = o.repo.UpdateKegiatanStatus(ctx, kegiatanID, domain.StatusGate2Pending)
	_ = o.repo.UpdateSesiAgenProgress(ctx, runID, domain.SesiWaitingGate, domain.StatusGate2Pending, len(txList), len(txList), nil)
	_ = o.repo.AppendAuditLog(ctx, domain.JejakAudit{
		KegiatanID: kegiatanID,
		AktorTipe:  "agen",
		AktorLabel: "Orkestrator LPJin",
		Kategori:   "gerbang",
		Aksi:       "gate_2_waiting",
		Ringkasan:  fmt.Sprintf("Pemeriksaan kepatuhan selesai: %d temuan aktif, %d draf klarifikasi terkunci. Menunggu Gerbang 2.", len(allFindings), draftCount),
	})
	o.broker.Publish(runID, "gate.waiting", map[string]any{
		"gerbang":         2,
		"status_kegiatan": domain.StatusGate2Pending,
		"ringkasan":       fmt.Sprintf("%d temuan siap ditinjau di Gerbang 2", len(allFindings)),
	})
}

func (o *Orchestrator) matchSingleTransaction(
	ctx context.Context,
	runID, kegiatanID string,
	tx *domain.Transaksi,
	posList []domain.PosRAB,
	posMap map[string]domain.PosRAB,
	aturan domain.AturanBukti,
) {
	start := time.Now()
	// Coba pencocokan semantik AI (terbungkus <untrusted_receipt_data> per SEC-06); fallback ke pencocokan deterministik berbasis kata/kategori jika AI unavailable.
	kandidat := make([]map[string]any, 0, len(posList))
	for _, r := range posList {
		kandidat = append(kandidat, map[string]any{
			"pos_rab_id":       r.ID,
			"kode_pos":         r.KodePos,
			"nama_pos":         r.NamaPos,
			"kategori":         r.Kategori,
			"harga_satuan_rab": r.HargaSatuan,
			"sisa_pagu_pos":    r.SisaPaguPos,
		})
	}
	merchant := ""
	if tx.NamaMerchant != nil {
		merchant = *tx.NamaMerchant
	}
	untrusted := rules.WrapUntrustedReceiptData(fmt.Sprintf("merchant=%s | uraian=%s | kategori=%s | qty=%.2f | harga_satuan=%d | total=%d",
		merchant, tx.Uraian, tx.Kategori, tx.Qty, tx.HargaSatuan, tx.TotalNominal))
	kandJSON, _ := json.Marshal(kandidat)

	req := ai.ChatRequest{
		SystemPrompt: ai.StaticSystemPrompt,
		UserPrompt:   fmt.Sprintf("Cocokkan transaksi berikut ke daftar kandidat Pos RAB.\nTransaksi:\n%s\n\nKandidat Pos RAB:\n%s\n\nKembalikan JSON sesuai skema CocokkanRABOutput.", untrusted, string(kandJSON)),
		Temperature:  0.0,
		SchemaName:   "CocokkanRABOutput",
		JSONSchema:   ai.SchemaCocokkanRAB,
	}

	out, _, err := ai.CallAndDecodeStrict[ai.CocokkanRABOutput](ctx, o.aiProvider, req)
	providerUsed := o.aiProvider.Name()
	if err != nil {
		providerUsed = "go-deterministic-fallback"
		out = fallbackMatchRAB(*tx, posList)
	}

	// Terapkan threshold deterministik DR-MATCH-01..03 di Go
	score := math.Round(out.SkorKeyakinan*1000) / 1000
	alasan := out.Alasan
	tx.SkorCocokRAB = &score
	tx.AlasanCocokRAB = &alasan

	if out.PosRABID != nil && *out.PosRABID != "" {
		if rab, ok := posMap[*out.PosRABID]; ok && score >= 0.80 {
			tx.PosRABID = &rab.ID
			tx.SelisihHargaSatuan = tx.HargaSatuan - rab.HargaSatuan
			maxUnit := rules.MaxAllowedUnitPrice(rab.HargaSatuan, aturan.ToleransiSelisihHargaPersen)
			if tx.HargaSatuan > maxUnit {
				tx.StatusCocokRAB = domain.CocokSelisih
			} else {
				tx.StatusCocokRAB = domain.CocokSesuai
			}
		} else if score >= 0.50 {
			tx.PosRABID = nil
			tx.StatusCocokRAB = domain.CocokAmbigu
		} else {
			tx.PosRABID = nil
			tx.StatusCocokRAB = domain.CocokDiLuarPos
		}
	} else {
		tx.PosRABID = nil
		if score >= 0.50 {
			tx.StatusCocokRAB = domain.CocokAmbigu
		} else {
			tx.StatusCocokRAB = domain.CocokDiLuarPos
		}
	}

	_, _ = o.repo.UpdateTransaksi(ctx, *tx)
	dur := int(time.Since(start).Milliseconds())
	outSum, _ := json.Marshal(map[string]any{"transaksi_id": tx.ID, "status_cocok": tx.StatusCocokRAB, "skor": score})
	_, _ = o.repo.CreateEksekusiTool(ctx, domain.EksekusiTool{
		SesiAgenID:    runID,
		KegiatanID:    kegiatanID,
		NamaTool:      "cocokkan_rab",
		ProviderModel: &providerUsed,
		Status:        "done",
		DurasiMs:      &dur,
		OutputRingkas: outSum,
	})
}

func fallbackMatchRAB(tx domain.Transaksi, posList []domain.PosRAB) ai.CocokkanRABOutput {
	bestScore := 0.0
	secondScore := 0.0
	var bestID string
	tokens := tokenize(tx.Uraian)
	for _, r := range posList {
		score := 0.0
		if r.Kategori == tx.Kategori {
			score += 0.45
		}
		posTokens := tokenize(r.NamaPos)
		overlap := 0
		for tok := range tokens {
			if posTokens[tok] {
				overlap++
			}
		}
		if len(tokens) > 0 {
			score += 0.55 * (float64(overlap) / float64(len(tokens)))
		}
		if score > bestScore {
			secondScore = bestScore
			bestScore = score
			bestID = r.ID
		} else if score > secondScore {
			secondScore = score
		}
	}
	if bestScore >= 0.80 && (bestScore-secondScore) >= 0.15 {
		id := bestID
		return ai.CocokkanRABOutput{PosRABID: &id, StatusCocok: domain.CocokSesuai, SkorKeyakinan: bestScore, Alasan: "Cocok berdasarkan kategori dan kemiripan uraian item."}
	}
	if bestScore >= 0.50 {
		return ai.CocokkanRABOutput{StatusCocok: domain.CocokAmbigu, SkorKeyakinan: bestScore, Alasan: "Terdapat beberapa kandidat Pos RAB; mohon tentukan di Gerbang 2."}
	}
	return ai.CocokkanRABOutput{StatusCocok: domain.CocokDiLuarPos, SkorKeyakinan: bestScore, Alasan: "Item tidak cocok dengan Pos RAB mana pun."}
}

func tokenize(s string) map[string]bool {
	out := make(map[string]bool)
	for _, f := range strings.Fields(strings.ToLower(s)) {
		clean := strings.Trim(f, ",.;:()/-")
		if len(clean) >= 3 {
			out[clean] = true
		}
	}
	return out
}

func (o *Orchestrator) generateClarificationDraft(ctx context.Context, runID string, keg domain.Kegiatan, tm domain.Temuan, tx domain.Transaksi) {
	start := time.Now()
	untrusted := rules.WrapUntrustedReceiptData(fmt.Sprintf("uraian=%s | nominal=%s | penjelasan=%s", tx.Uraian, rules.FormatRupiah(tx.TotalNominal), tm.Penjelasan))
	req := ai.ChatRequest{
		SystemPrompt: ai.StaticSystemPrompt,
		UserPrompt:   fmt.Sprintf("Susun draf pesan klarifikasi singkat, sopan, dalam Bahasa Indonesia untuk panitia kegiatan '%s'.\nTemuan (%s):\n%s\nKembalikan JSON sesuai skema MintaKlarifikasiOutput dengan temuan_id='%s'.", keg.Nama, tm.KodeAturan, untrusted, tm.ID),
		Temperature:  0.3,
		SchemaName:   "MintaKlarifikasiOutput",
		JSONSchema:   ai.SchemaMintaKlarifikasi,
	}

	out, _, err := ai.CallAndDecodeStrict[ai.MintaKlarifikasiOutput](ctx, o.aiProvider, req)
	providerUsed := o.aiProvider.Name()
	if err != nil {
		providerUsed = "go-deterministic-fallback"
		out = ai.MintaKlarifikasiOutput{
			TemuanID:    tm.ID,
			SubjekEmail: fmt.Sprintf("Klarifikasi Bukti %s — %s", tx.KodeBukti, keg.Nama),
			DrafPesan: fmt.Sprintf(
				"Halo, terkait LPJ kegiatan %s untuk bukti %s (%s sebesar %s), sistem pemeriksaan menemukan catatan (%s): %s Mohon bantuannya untuk mengirimkan rincian atau bukti tambahan agar dapat segera kami selesaikan. Terima kasih.",
				keg.Nama, tx.KodeBukti, tx.Uraian, rules.FormatRupiah(tx.TotalNominal), tm.KodeAturan, tm.Penjelasan,
			),
			BuktiTambahanDiminta: []string{"Foto nota rincian yang jelas", "Penjelasan singkat terkait temuan"},
		}
	}

	_, _ = o.repo.UpsertKlarifikasi(ctx, domain.Klarifikasi{
		KegiatanID:           keg.ID,
		TemuanID:             tm.ID,
		SubjekEmail:          out.SubjekEmail,
		DrafPesan:            out.DrafPesan,
		BuktiTambahanDiminta: out.BuktiTambahanDiminta,
	})
	dur := int(time.Since(start).Milliseconds())
	_, _ = o.repo.CreateEksekusiTool(ctx, domain.EksekusiTool{
		SesiAgenID:    runID,
		KegiatanID:    keg.ID,
		NamaTool:      "minta_klarifikasi",
		ProviderModel: &providerUsed,
		Status:        "done",
		DurasiMs:      &dur,
	})
}

// LaunchDocGeneration menyusun XLSX (excelize) + DOCX (godocx) lalu berhenti di Gerbang 3.
func (o *Orchestrator) LaunchDocGeneration(runID, kegiatanID, catatanRevisi string) {
	o.wg.Add(1)
	go func() {
		defer o.wg.Done()
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Minute)
		defer cancel()

		o.runDocGeneration(ctx, runID, kegiatanID, catatanRevisi)
	}()
}

func (o *Orchestrator) runDocGeneration(ctx context.Context, runID, kegiatanID, catatanRevisi string) {
	keg, err := o.repo.GetKegiatan(ctx, kegiatanID)
	if err != nil || keg == nil {
		return
	}
	org, err := o.repo.GetOrganisasi(ctx, keg.OrganisasiID)
	if err != nil || org == nil {
		return
	}
	posList, _ := o.repo.ListPosRABWithRealisasi(ctx, kegiatanID)
	txList, _ := o.repo.ListTransaksi(ctx, kegiatanID)
	buktiList, _ := o.repo.ListBukti(ctx, kegiatanID)
	temuanList, _ := o.repo.ListTemuan(ctx, kegiatanID)
	klarList, _ := o.repo.ListKlarifikasi(ctx, kegiatanID)
	auditList, _ := o.repo.ListAuditLogs(ctx, kegiatanID, "", "", "")

	buktiMap := make(map[string]domain.Bukti, len(buktiList))
	for _, b := range buktiList {
		buktiMap[b.ID] = b
	}
	klarMap := make(map[string]domain.Klarifikasi, len(klarList))
	for _, kl := range klarList {
		klarMap[kl.TemuanID] = kl
	}

	_ = o.repo.UpdateKegiatanStatus(ctx, kegiatanID, domain.StatusGeneratingDocs)
	_ = o.repo.UpdateSesiAgenProgress(ctx, runID, domain.SesiRunning, domain.StatusGeneratingDocs, 0, 2, nil)

	// 1. buat_xlsx (100% deterministik Go)
	startX := time.Now()
	versiX, _ := o.repo.NextDokumenVersi(ctx, kegiatanID, "xlsx")
	xlsxRes, err := docgen.BuildXLSX(docgen.XLSXInput{
		Organisasi:  *org,
		Kegiatan:    *keg,
		PosRAB:      posList,
		Transaksi:   txList,
		BuktiMap:    buktiMap,
		Temuan:      temuanList,
		Klarifikasi: klarMap,
		AuditLogs:   auditList,
	})
	if err != nil {
		msg := "Gagal menyusun XLSX: " + err.Error()
		_ = o.repo.UpdateSesiAgenProgress(ctx, runID, domain.SesiFailed, domain.StatusGeneratingDocs, 0, 2, &msg)
		return
	}
	pathX := fmt.Sprintf("%s/%s/%s.xlsx", keg.OrganisasiID, keg.ID, uuid.NewString())
	if err := o.storage.Upload(ctx, repo.BucketDokumenLPJ, pathX, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", xlsxRes.Bytes); err != nil {
		msg := "Gagal mengunggah XLSX: " + err.Error()
		_ = o.repo.UpdateSesiAgenProgress(ctx, runID, domain.SesiFailed, domain.StatusGeneratingDocs, 0, 2, &msg)
		return
	}
	_ = o.repo.SupersedeDraftDokumen(ctx, kegiatanID, "xlsx")
	var catPtr *string
	if strings.TrimSpace(catatanRevisi) != "" {
		catPtr = &catatanRevisi
	}
	_, _ = o.repo.CreateDokumen(ctx, domain.Dokumen{
		KegiatanID:     kegiatanID,
		Jenis:          "xlsx",
		Versi:          versiX,
		StoragePath:    pathX,
		UkuranByte:     len(xlsxRes.Bytes),
		CatatanRevisi:  catPtr,
		ChecksumSHA256: xlsxRes.SHA256,
	})
	goModel := "go-deterministic"
	durX := int(time.Since(startX).Milliseconds())
	_, _ = o.repo.CreateEksekusiTool(ctx, domain.EksekusiTool{
		SesiAgenID:    runID,
		KegiatanID:    kegiatanID,
		NamaTool:      "buat_xlsx",
		ProviderModel: &goModel,
		Status:        "done",
		DurasiMs:      &durX,
	})
	o.broker.Publish(runID, "tool.completed", map[string]any{"tool": "buat_xlsx", "durasi_ms": durX, "versi": versiX})

	// 2. buat_docx (narasi grounded AI + tabel & gambar deterministik Go)
	startD := time.Now()
	versiD, _ := o.repo.NextDokumenVersi(ctx, kegiatanID, "docx")
	lampiran := make([]docgen.AttachmentImage, 0)
	for _, tx := range txList {
		if tx.StatusGerbang1 != domain.G1Disetujui && tx.StatusGerbang1 != domain.G1Dikoreksi {
			continue
		}
		b, ok := buktiMap[tx.BuktiID]
		if !ok || b.StatusEkstraksi == domain.EkstraksiRejected {
			continue
		}
		rawBytes, _ := o.storage.Download(ctx, repo.BucketBuktiTransaksi, b.StoragePath)
		tgl := "-"
		if tx.TanggalTransaksi != nil {
			tgl = *tx.TanggalTransaksi
		}
		lampiran = append(lampiran, docgen.AttachmentImage{
			KodeBukti: b.KodeBukti,
			Uraian:    tx.Uraian,
			Tanggal:   tgl,
			Nominal:   tx.TotalNominal,
			MimeType:  b.MimeType,
			RawBytes:  rawBytes,
		})
	}

	pendahuluan, penutup := o.generateGroundedNarrative(ctx, *org, *keg, len(lampiran), xlsxRes.TotalPengeluaran, catatanRevisi)
	docxRes, err := docgen.BuildDOCX(docgen.DOCXInput{
		Organisasi:    *org,
		Kegiatan:      *keg,
		PosRAB:        posList,
		Transaksi:     txList,
		BuktiMap:      buktiMap,
		Temuan:        temuanList,
		Pendahuluan:   pendahuluan,
		Penutup:       penutup,
		Versi:         versiD,
		CatatanRevisi: catatanRevisi,
		Lampiran:      lampiran,
	})
	if err != nil {
		msg := "Gagal menyusun DOCX: " + err.Error()
		_ = o.repo.UpdateSesiAgenProgress(ctx, runID, domain.SesiFailed, domain.StatusGeneratingDocs, 1, 2, &msg)
		return
	}
	pathD := fmt.Sprintf("%s/%s/%s.docx", keg.OrganisasiID, keg.ID, uuid.NewString())
	if err := o.storage.Upload(ctx, repo.BucketDokumenLPJ, pathD, "application/vnd.openxmlformats-officedocument.wordprocessingml.document", docxRes.Bytes); err != nil {
		msg := "Gagal mengunggah DOCX: " + err.Error()
		_ = o.repo.UpdateSesiAgenProgress(ctx, runID, domain.SesiFailed, domain.StatusGeneratingDocs, 1, 2, &msg)
		return
	}
	_ = o.repo.SupersedeDraftDokumen(ctx, kegiatanID, "docx")
	_, _ = o.repo.CreateDokumen(ctx, domain.Dokumen{
		KegiatanID:     kegiatanID,
		Jenis:          "docx",
		Versi:          versiD,
		StoragePath:    pathD,
		UkuranByte:     len(docxRes.Bytes),
		CatatanRevisi:  catPtr,
		ChecksumSHA256: docxRes.SHA256,
	})
	durD := int(time.Since(startD).Milliseconds())
	_, _ = o.repo.CreateEksekusiTool(ctx, domain.EksekusiTool{
		SesiAgenID:    runID,
		KegiatanID:    kegiatanID,
		NamaTool:      "buat_docx",
		ProviderModel: &goModel,
		Status:        "done",
		DurasiMs:      &durD,
	})
	o.broker.Publish(runID, "tool.completed", map[string]any{"tool": "buat_docx", "durasi_ms": durD, "versi": versiD})

	_ = o.repo.UpdateKegiatanStatus(ctx, kegiatanID, domain.StatusGate3Pending)
	_ = o.repo.UpdateSesiAgenProgress(ctx, runID, domain.SesiWaitingGate, domain.StatusGate3Pending, 2, 2, nil)
	_ = o.repo.AppendAuditLog(ctx, domain.JejakAudit{
		KegiatanID: kegiatanID,
		AktorTipe:  "agen",
		AktorLabel: "Orkestrator LPJin",
		Kategori:   "dokumen",
		Aksi:       "generate_docs",
		Ringkasan:  fmt.Sprintf("Buku kas XLSX v%d dan draf LPJ DOCX v%d selesai disusun. Menunggu persetujuan Gerbang 3.", versiX, versiD),
	})
	o.broker.Publish(runID, "gate.waiting", map[string]any{
		"gerbang":         3,
		"status_kegiatan": domain.StatusGate3Pending,
		"ringkasan":       fmt.Sprintf("Draf v%d siap ditinjau dan difinalisasi di Gerbang 3", versiD),
	})
}

func (o *Orchestrator) generateGroundedNarrative(ctx context.Context, org domain.Organisasi, keg domain.Kegiatan, txCount int, totalRealisasi int64, catatanRevisi string) (string, string) {
	facts := fmt.Sprintf("Organisasi: %s (%s). Kegiatan: %s. Periode: %s s.d. %s. Pagu: %s. Realisasi: %s (%d transaksi disetujui). Saldo akhir: %s.",
		org.Nama, org.Institusi, keg.Nama, keg.TanggalMulai, keg.TanggalSelesai,
		rules.FormatRupiah(keg.PaguDana), rules.FormatRupiah(totalRealisasi), txCount, rules.FormatRupiah(keg.PaguDana-totalRealisasi))
	if catatanRevisi != "" {
		facts += " Catatan revisi Bendahara: " + catatanRevisi
	}
	req := ai.ChatRequest{
		SystemPrompt: ai.StaticSystemPrompt,
		UserPrompt:   "Susun narasi ringkas formal Bahasa Indonesia untuk Bab I Pendahuluan dan Bab IV Penutup LPJ HANYA berdasarkan fakta berikut tanpa menambahkan angka baru:\n" + facts + "\nKembalikan JSON sesuai skema NarasiLPJOutput.",
		Temperature:  0.3,
		SchemaName:   "NarasiLPJOutput",
		JSONSchema:   ai.SchemaNarasiLPJ,
	}
	out, _, err := ai.CallAndDecodeStrict[ai.NarasiLPJOutput](ctx, o.aiProvider, req)
	if err != nil {
		return "", ""
	}
	return out.Pendahuluan, out.Penutup
}
