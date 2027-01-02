package handler

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	chimw "github.com/go-chi/chi/v5/middleware"

	"lpjin/backend/internal/config"
	"lpjin/backend/internal/domain"
	"lpjin/backend/internal/middleware"
	"lpjin/backend/internal/orchestrator"
	"lpjin/backend/internal/rules"
	"lpjin/backend/internal/service"
)

type Handler struct {
	svc        *service.Service
	cfg        *config.Config
	logger     *slog.Logger
	generalRL  *middleware.RateLimiter
	agentRunRL *middleware.RateLimiter
}

func NewRouter(cfg *config.Config, svc *service.Service, logger *slog.Logger) http.Handler {
	h := &Handler{
		svc:        svc,
		cfg:        cfg,
		logger:     logger,
		generalRL:  middleware.NewRateLimiter(60, time.Minute), // 60 req/menit (SEC-12)
		agentRunRL: middleware.NewRateLimiter(5, time.Hour),    // 5 agent runs/jam/kegiatan (SEC-12)
	}

	r := chi.NewRouter()
	// Urutan middleware wajib sesuai TRD.md Bab 4.1
	r.Use(chimw.RequestID)
	r.Use(chimw.RealIP)
	r.Use(middleware.StructuredLogger(logger))
	r.Use(chimw.Recoverer)
	r.Use(middleware.SecurityHeaders)
	r.Use(middleware.CORS(cfg.AllowedOrigins))

	// Health & Readiness
	r.Get("/healthz", h.handleHealthz)
	r.Get("/readyz", h.handleReadyz)

	// Protected API v1
	r.Route("/api/v1", func(api chi.Router) {
		api.Use(middleware.SupabaseJWTAuth(cfg.SupabaseJWTSecret))
		api.Use(h.generalRL.Middleware(func(req *http.Request) string {
			if u, ok := middleware.UserFromContext(req.Context()); ok {
				return "u:" + u.UserID
			}
			return "ip:" + req.RemoteAddr
		}))

		api.Get("/me", h.handleGetMe)

		api.Post("/organisasi", h.handleCreateOrganisasi)
		api.Get("/organisasi/{orgId}", h.handleGetOrganisasi)

		api.Post("/kegiatan", h.handleCreateKegiatan)
		api.Get("/kegiatan", h.handleListKegiatan)
		api.Get("/kegiatan/{id}", h.handleGetKegiatan)
		api.Patch("/kegiatan/{id}", h.handleUpdateKegiatan)

		api.Get("/kegiatan/{id}/aturan-bukti", h.handleGetAturan)
		api.Put("/kegiatan/{id}/aturan-bukti", h.handleUpdateAturan)

		api.Get("/kegiatan/{id}/rab/template", h.handleRABTemplate)
		api.Post("/kegiatan/{id}/rab/import", h.handleImportRAB)
		api.Get("/kegiatan/{id}/rab", h.handleListRAB)
		api.Post("/kegiatan/{id}/rab", h.handleCreateRAB)
		api.Patch("/kegiatan/{id}/rab/{posId}", h.handleUpdateRAB)
		api.Delete("/kegiatan/{id}/rab/{posId}", h.handleDeleteRAB)

		api.Post("/kegiatan/{id}/bukti", h.handleUploadBukti)
		api.Get("/kegiatan/{id}/bukti", h.handleListBukti)
		api.Get("/kegiatan/{id}/bukti/{buktiId}/signed-url", h.handleBuktiSignedURL)
		api.Delete("/kegiatan/{id}/bukti/{buktiId}", h.handleDeleteBukti)
		api.Post("/kegiatan/{id}/bukti/{buktiId}/manual-transaksi", h.handleManualTransaksi)

		api.With(h.agentRunRL.Middleware(func(req *http.Request) string {
			return "agent:" + chi.URLParam(req, "id")
		})).Post("/kegiatan/{id}/agent/runs", h.handleStartAgentRun)
		api.Get("/agent/runs/{runId}", h.handleGetAgentRun)
		api.Get("/agent/runs/{runId}/events", h.handleAgentRunSSE)

		api.Get("/kegiatan/{id}/transaksi", h.handleListTransaksi)
		api.Patch("/kegiatan/{id}/transaksi/{txId}", h.handleUpdateTransaksi)
		api.Post("/kegiatan/{id}/transaksi/{txId}/split", h.handleSplitTransaksi)

		api.Post("/kegiatan/{id}/gates/1/decide", h.handleGate1Decide)

		api.Get("/kegiatan/{id}/temuan", h.handleListTemuan)
		api.Patch("/kegiatan/{id}/temuan/{temuanId}", h.handleDecideTemuan)
		api.Post("/kegiatan/{id}/gates/2/decide", h.handleGate2Decide)

		api.Get("/kegiatan/{id}/klarifikasi", h.handleListKlarifikasi)
		api.Patch("/kegiatan/{id}/klarifikasi/{kId}", h.handleUpdateKlarifikasi)

		api.Get("/kegiatan/{id}/dokumen", h.handleListDokumen)
		api.Get("/kegiatan/{id}/dokumen/{docId}/preview", h.handlePreviewDokumen)
		api.Get("/kegiatan/{id}/dokumen/{docId}/download", h.handleDownloadDokumen)
		api.Post("/kegiatan/{id}/gates/3/decide", h.handleGate3Decide)

		// Append-only audit logs: hanya GET (SEC-14)
		api.Get("/kegiatan/{id}/audit-logs", h.handleListAuditLogs)
	})

	return r
}

func (h *Handler) writeJSON(w http.ResponseWriter, r *http.Request, status int, data any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(map[string]any{
		"data": data,
		"meta": map[string]any{"request_id": chimw.GetReqID(r.Context())},
	})
}

func (h *Handler) handleHealthz(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write([]byte(`{"status":"ok"}`))
}

func (h *Handler) handleReadyz(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
	defer cancel()
	if err := h.svc.Ping(ctx); err != nil {
		middleware.WriteAppError(w, domain.NewError(http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Basis data tidak dapat dijangkau."))
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write([]byte(`{"status":"ready"}`))
}

func (h *Handler) handleGetMe(w http.ResponseWriter, r *http.Request) {
	u, _ := middleware.UserFromContext(r.Context())
	res, appErr := h.svc.GetMe(r.Context(), u)
	if appErr != nil {
		middleware.WriteAppError(w, appErr)
		return
	}
	h.writeJSON(w, r, http.StatusOK, res)
}

func (h *Handler) handleCreateOrganisasi(w http.ResponseWriter, r *http.Request) {
	u, _ := middleware.UserFromContext(r.Context())
	var body struct {
		Nama      string  `json:"nama"`
		Singkatan *string `json:"singkatan"`
		Institusi string  `json:"institusi"`
	}
	if err := json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(&body); err != nil {
		middleware.WriteAppError(w, domain.ErrBadRequest("Format JSON tidak valid."))
		return
	}
	org, appErr := h.svc.CreateOrganisasi(r.Context(), u, body.Nama, body.Singkatan, body.Institusi)
	if appErr != nil {
		middleware.WriteAppError(w, appErr)
		return
	}
	h.writeJSON(w, r, http.StatusCreated, org)
}

func (h *Handler) handleGetOrganisasi(w http.ResponseWriter, r *http.Request) {
	u, _ := middleware.UserFromContext(r.Context())
	org, appErr := h.svc.GetOrganisasi(r.Context(), u.UserID, chi.URLParam(r, "orgId"))
	if appErr != nil {
		middleware.WriteAppError(w, appErr)
		return
	}
	h.writeJSON(w, r, http.StatusOK, org)
}

func (h *Handler) handleCreateKegiatan(w http.ResponseWriter, r *http.Request) {
	u, _ := middleware.UserFromContext(r.Context())
	var body domain.Kegiatan
	if err := json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(&body); err != nil {
		middleware.WriteAppError(w, domain.ErrBadRequest("Format JSON kegiatan tidak valid."))
		return
	}
	res, appErr := h.svc.CreateKegiatan(r.Context(), u, body)
	if appErr != nil {
		middleware.WriteAppError(w, appErr)
		return
	}
	h.writeJSON(w, r, http.StatusCreated, res)
}

func (h *Handler) handleListKegiatan(w http.ResponseWriter, r *http.Request) {
	u, _ := middleware.UserFromContext(r.Context())
	list, appErr := h.svc.ListKegiatan(r.Context(), u.UserID, r.URL.Query().Get("organisasi_id"))
	if appErr != nil {
		middleware.WriteAppError(w, appErr)
		return
	}
	h.writeJSON(w, r, http.StatusOK, list)
}

func (h *Handler) handleGetKegiatan(w http.ResponseWriter, r *http.Request) {
	u, _ := middleware.UserFromContext(r.Context())
	res, appErr := h.svc.GetKegiatan(r.Context(), u.UserID, chi.URLParam(r, "id"))
	if appErr != nil {
		middleware.WriteAppError(w, appErr)
		return
	}
	h.writeJSON(w, r, http.StatusOK, res)
}

func (h *Handler) handleUpdateKegiatan(w http.ResponseWriter, r *http.Request) {
	u, _ := middleware.UserFromContext(r.Context())
	var body domain.Kegiatan
	if err := json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(&body); err != nil {
		middleware.WriteAppError(w, domain.ErrBadRequest("Format JSON tidak valid."))
		return
	}
	res, appErr := h.svc.UpdateKegiatan(r.Context(), u, chi.URLParam(r, "id"), body)
	if appErr != nil {
		middleware.WriteAppError(w, appErr)
		return
	}
	h.writeJSON(w, r, http.StatusOK, res)
}

func (h *Handler) handleGetAturan(w http.ResponseWriter, r *http.Request) {
	u, _ := middleware.UserFromContext(r.Context())
	res, appErr := h.svc.GetAturanBukti(r.Context(), u.UserID, chi.URLParam(r, "id"))
	if appErr != nil {
		middleware.WriteAppError(w, appErr)
		return
	}
	h.writeJSON(w, r, http.StatusOK, res)
}

func (h *Handler) handleUpdateAturan(w http.ResponseWriter, r *http.Request) {
	u, _ := middleware.UserFromContext(r.Context())
	var body domain.AturanBukti
	if err := json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(&body); err != nil {
		middleware.WriteAppError(w, domain.ErrBadRequest("Format JSON aturan bukti tidak valid."))
		return
	}
	res, appErr := h.svc.UpdateAturanBukti(r.Context(), u, chi.URLParam(r, "id"), body)
	if appErr != nil {
		middleware.WriteAppError(w, appErr)
		return
	}
	h.writeJSON(w, r, http.StatusOK, res)
}

func (h *Handler) handleRABTemplate(w http.ResponseWriter, r *http.Request) {
	u, _ := middleware.UserFromContext(r.Context())
	if _, _, appErr := h.svc.AuthorizeKegiatan(r.Context(), u.UserID, chi.URLParam(r, "id"), false); appErr != nil {
		middleware.WriteAppError(w, appErr)
		return
	}
	raw, err := rules.GenerateRABTemplateXLSX()
	if err != nil {
		middleware.WriteAppError(w, domain.ErrInternal("Gagal membuat templat RAB."))
		return
	}
	w.Header().Set("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
	w.Header().Set("Content-Disposition", `attachment; filename="templat-rab-lpjin.xlsx"`)
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(raw)
}

func (h *Handler) handleImportRAB(w http.ResponseWriter, r *http.Request) {
	u, _ := middleware.UserFromContext(r.Context())
	if err := r.ParseMultipartForm(6 << 20); err != nil {
		middleware.WriteAppError(w, domain.ErrBadRequest("Unggah file RAB menggunakan multipart/form-data (field: file)."))
		return
	}
	file, hdr, err := r.FormFile("file")
	if err != nil {
		middleware.WriteAppError(w, domain.ErrBadRequest("Field 'file' wajib disertakan."))
		return
	}
	defer file.Close()
	raw, err := io.ReadAll(io.LimitReader(file, rules.MaxUploadFileBytes+1))
	if err != nil || len(raw) > rules.MaxUploadFileBytes {
		middleware.WriteAppError(w, domain.ErrFileTooLarge("File RAB melebihi batas 5 MB."))
		return
	}
	res, appErr := h.svc.ImportRAB(r.Context(), u, chi.URLParam(r, "id"), hdr.Filename, raw)
	if appErr != nil {
		middleware.WriteAppError(w, appErr)
		return
	}
	h.writeJSON(w, r, http.StatusOK, res)
}

func (h *Handler) handleListRAB(w http.ResponseWriter, r *http.Request) {
	u, _ := middleware.UserFromContext(r.Context())
	list, appErr := h.svc.ListPosRAB(r.Context(), u.UserID, chi.URLParam(r, "id"))
	if appErr != nil {
		middleware.WriteAppError(w, appErr)
		return
	}
	h.writeJSON(w, r, http.StatusOK, list)
}

func (h *Handler) handleCreateRAB(w http.ResponseWriter, r *http.Request) {
	u, _ := middleware.UserFromContext(r.Context())
	var body domain.PosRAB
	if err := json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(&body); err != nil {
		middleware.WriteAppError(w, domain.ErrBadRequest("Format JSON Pos RAB tidak valid."))
		return
	}
	res, appErr := h.svc.CreatePosRAB(r.Context(), u, chi.URLParam(r, "id"), body)
	if appErr != nil {
		middleware.WriteAppError(w, appErr)
		return
	}
	h.writeJSON(w, r, http.StatusCreated, res)
}

func (h *Handler) handleUpdateRAB(w http.ResponseWriter, r *http.Request) {
	u, _ := middleware.UserFromContext(r.Context())
	var body domain.PosRAB
	if err := json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(&body); err != nil {
		middleware.WriteAppError(w, domain.ErrBadRequest("Format JSON tidak valid."))
		return
	}
	res, appErr := h.svc.UpdatePosRAB(r.Context(), u, chi.URLParam(r, "id"), chi.URLParam(r, "posId"), body)
	if appErr != nil {
		middleware.WriteAppError(w, appErr)
		return
	}
	h.writeJSON(w, r, http.StatusOK, res)
}

func (h *Handler) handleDeleteRAB(w http.ResponseWriter, r *http.Request) {
	u, _ := middleware.UserFromContext(r.Context())
	if appErr := h.svc.DeletePosRAB(r.Context(), u, chi.URLParam(r, "id"), chi.URLParam(r, "posId")); appErr != nil {
		middleware.WriteAppError(w, appErr)
		return
	}
	h.writeJSON(w, r, http.StatusOK, map[string]bool{"deleted": true})
}

func (h *Handler) handleUploadBukti(w http.ResponseWriter, r *http.Request) {
	u, _ := middleware.UserFromContext(r.Context())
	if err := r.ParseMultipartForm(32 << 20); err != nil {
		middleware.WriteAppError(w, domain.ErrBadRequest("Format unggah bukti harus multipart/form-data."))
		return
	}
	files := r.MultipartForm.File["files"]
	if len(files) == 0 {
		files = r.MultipartForm.File["file"]
	}
	if len(files) == 0 {
		middleware.WriteAppError(w, domain.ErrBadRequest("Minimal 1 file bukti wajib disertakan."))
		return
	}
	if len(files) > rules.MaxBatchUploadFiles {
		middleware.WriteAppError(w, domain.ErrBadRequest(fmt.Sprintf("Maksimum %d file per permintaan unggah.", rules.MaxBatchUploadFiles)))
		return
	}

	meta := service.UploadBuktiMeta{
		NamaPanitia:        r.FormValue("nama_panitia"),
		KontakWA:           r.FormValue("kontak_wa"),
		EmailPanitia:       r.FormValue("email_panitia"),
		CatatanPengunggah:  r.FormValue("catatan_pengunggah"),
		KualitasPeringatan: r.FormValue("kualitas_peringatan"),
	}

	uploaded := make([]*domain.Bukti, 0, len(files))
	for _, fh := range files {
		f, err := fh.Open()
		if err != nil {
			middleware.WriteAppError(w, domain.ErrBadRequest("Gagal membuka berkas unggahan."))
			return
		}
		raw, readErr := io.ReadAll(io.LimitReader(f, rules.MaxUploadFileBytes+1))
		f.Close()
		if readErr != nil {
			middleware.WriteAppError(w, domain.ErrBadRequest("Gagal membaca berkas unggahan."))
			return
		}
		created, appErr := h.svc.UploadBukti(r.Context(), u, chi.URLParam(r, "id"), fh.Filename, raw, meta)
		if appErr != nil {
			middleware.WriteAppError(w, appErr)
			return
		}
		uploaded = append(uploaded, created)
	}
	h.writeJSON(w, r, http.StatusCreated, uploaded)
}

func (h *Handler) handleListBukti(w http.ResponseWriter, r *http.Request) {
	u, _ := middleware.UserFromContext(r.Context())
	list, appErr := h.svc.ListBukti(r.Context(), u.UserID, chi.URLParam(r, "id"))
	if appErr != nil {
		middleware.WriteAppError(w, appErr)
		return
	}
	h.writeJSON(w, r, http.StatusOK, list)
}

func (h *Handler) handleBuktiSignedURL(w http.ResponseWriter, r *http.Request) {
	u, _ := middleware.UserFromContext(r.Context())
	url, appErr := h.svc.GetBuktiSignedURL(r.Context(), u.UserID, chi.URLParam(r, "id"), chi.URLParam(r, "buktiId"))
	if appErr != nil {
		middleware.WriteAppError(w, appErr)
		return
	}
	h.writeJSON(w, r, http.StatusOK, map[string]any{"signed_url": url, "expires_in_sec": 900})
}

func (h *Handler) handleDeleteBukti(w http.ResponseWriter, r *http.Request) {
	u, _ := middleware.UserFromContext(r.Context())
	if appErr := h.svc.DeleteBukti(r.Context(), u, chi.URLParam(r, "id"), chi.URLParam(r, "buktiId")); appErr != nil {
		middleware.WriteAppError(w, appErr)
		return
	}
	h.writeJSON(w, r, http.StatusOK, map[string]bool{"deleted": true})
}

func (h *Handler) handleStartAgentRun(w http.ResponseWriter, r *http.Request) {
	u, _ := middleware.UserFromContext(r.Context())
	var body struct {
		Instruksi string `json:"instruksi"`
		Mode      string `json:"mode"`
	}
	_ = json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(&body)
	sesi, appErr := h.svc.StartAgentRun(r.Context(), u, chi.URLParam(r, "id"), body.Instruksi, body.Mode, r.Header.Get("Idempotency-Key"))
	if appErr != nil {
		middleware.WriteAppError(w, appErr)
		return
	}
	h.writeJSON(w, r, http.StatusAccepted, map[string]any{
		"run_id":     sesi.ID,
		"status":     sesi.Status,
		"events_url": "/api/v1/agent/runs/" + sesi.ID + "/events",
	})
}

func (h *Handler) handleGetAgentRun(w http.ResponseWriter, r *http.Request) {
	u, _ := middleware.UserFromContext(r.Context())
	res, appErr := h.svc.GetAgentRun(r.Context(), u.UserID, chi.URLParam(r, "runId"))
	if appErr != nil {
		middleware.WriteAppError(w, appErr)
		return
	}
	h.writeJSON(w, r, http.StatusOK, res)
}

func (h *Handler) handleAgentRunSSE(w http.ResponseWriter, r *http.Request) {
	u, _ := middleware.UserFromContext(r.Context())
	runID := chi.URLParam(r, "runId")
	if _, appErr := h.svc.GetAgentRun(r.Context(), u.UserID, runID); appErr != nil {
		middleware.WriteAppError(w, appErr)
		return
	}
	flusher, ok := w.(http.Flusher)
	if !ok {
		middleware.WriteAppError(w, domain.ErrInternal("Streaming SSE tidak didukung."))
		return
	}
	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("Connection", "keep-alive")
	w.Header().Set("X-Accel-Buffering", "no")

	ch, unsub := h.svc.Broker().Subscribe(runID)
	defer unsub()

	heartbeat := time.NewTicker(15 * time.Second)
	defer heartbeat.Stop()

	fmt.Fprintf(w, "event: heartbeat\ndata: %s\n\n", orchestrator.MarshalSSEData(map[string]string{"ts": time.Now().UTC().Format(time.RFC3339)}))
	flusher.Flush()

	for {
		select {
		case <-r.Context().Done():
			return
		case ev, open := <-ch:
			if !open {
				return
			}
			fmt.Fprintf(w, "event: %s\ndata: %s\n\n", ev.Event, orchestrator.MarshalSSEData(ev.Data))
			flusher.Flush()
		case <-heartbeat.C:
			fmt.Fprintf(w, "event: heartbeat\ndata: %s\n\n", orchestrator.MarshalSSEData(map[string]string{"ts": time.Now().UTC().Format(time.RFC3339)}))
			flusher.Flush()
		}
	}
}

func (h *Handler) handleListTransaksi(w http.ResponseWriter, r *http.Request) {
	u, _ := middleware.UserFromContext(r.Context())
	list, appErr := h.svc.ListTransaksi(r.Context(), u.UserID, chi.URLParam(r, "id"))
	if appErr != nil {
		middleware.WriteAppError(w, appErr)
		return
	}
	h.writeJSON(w, r, http.StatusOK, list)
}

func (h *Handler) handleUpdateTransaksi(w http.ResponseWriter, r *http.Request) {
	u, _ := middleware.UserFromContext(r.Context())
	var body domain.Transaksi
	if err := json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(&body); err != nil {
		middleware.WriteAppError(w, domain.ErrBadRequest("Format JSON transaksi tidak valid."))
		return
	}
	res, appErr := h.svc.UpdateTransaksi(r.Context(), u, chi.URLParam(r, "id"), chi.URLParam(r, "txId"), body)
	if appErr != nil {
		middleware.WriteAppError(w, appErr)
		return
	}
	h.writeJSON(w, r, http.StatusOK, res)
}

func (h *Handler) handleSplitTransaksi(w http.ResponseWriter, r *http.Request) {
	u, _ := middleware.UserFromContext(r.Context())
	var body struct {
		Parts []domain.Transaksi `json:"parts"`
	}
	if err := json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(&body); err != nil {
		middleware.WriteAppError(w, domain.ErrBadRequest("Format JSON pecahan tidak valid."))
		return
	}
	res, appErr := h.svc.SplitTransaksi(r.Context(), u, chi.URLParam(r, "id"), chi.URLParam(r, "txId"), body.Parts)
	if appErr != nil {
		middleware.WriteAppError(w, appErr)
		return
	}
	h.writeJSON(w, r, http.StatusOK, res)
}

func (h *Handler) handleManualTransaksi(w http.ResponseWriter, r *http.Request) {
	u, _ := middleware.UserFromContext(r.Context())
	var body domain.Transaksi
	if err := json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(&body); err != nil {
		middleware.WriteAppError(w, domain.ErrBadRequest("Format JSON transaksi manual tidak valid."))
		return
	}
	res, appErr := h.svc.CreateManualTransaksi(r.Context(), u, chi.URLParam(r, "id"), chi.URLParam(r, "buktiId"), body)
	if appErr != nil {
		middleware.WriteAppError(w, appErr)
		return
	}
	h.writeJSON(w, r, http.StatusCreated, res)
}

func (h *Handler) handleGate1Decide(w http.ResponseWriter, r *http.Request) {
	u, _ := middleware.UserFromContext(r.Context())
	var body struct {
		Aksi                            string `json:"aksi"`
		SetujuiOtomatisKeyakinanTinggi  bool   `json:"setujui_otomatis_keyakinan_tinggi"`
		Catatan                         string `json:"catatan"`
	}
	_ = json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(&body)
	res, appErr := h.svc.DecideGate1(r.Context(), u, chi.URLParam(r, "id"), r.Header.Get("Idempotency-Key"), body.SetujuiOtomatisKeyakinanTinggi, body.Catatan)
	if appErr != nil {
		middleware.WriteAppError(w, appErr)
		return
	}
	h.writeJSON(w, r, http.StatusAccepted, res)
}

func (h *Handler) handleListTemuan(w http.ResponseWriter, r *http.Request) {
	u, _ := middleware.UserFromContext(r.Context())
	list, appErr := h.svc.ListTemuan(r.Context(), u.UserID, chi.URLParam(r, "id"))
	if appErr != nil {
		middleware.WriteAppError(w, appErr)
		return
	}
	h.writeJSON(w, r, http.StatusOK, list)
}

func (h *Handler) handleDecideTemuan(w http.ResponseWriter, r *http.Request) {
	u, _ := middleware.UserFromContext(r.Context())
	var body struct {
		Keputusan string `json:"keputusan"`
		Alasan    string `json:"alasan"`
	}
	if err := json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(&body); err != nil {
		middleware.WriteAppError(w, domain.ErrBadRequest("Format JSON keputusan temuan tidak valid."))
		return
	}
	res, appErr := h.svc.DecideTemuan(r.Context(), u, chi.URLParam(r, "id"), chi.URLParam(r, "temuanId"), body.Keputusan, body.Alasan)
	if appErr != nil {
		middleware.WriteAppError(w, appErr)
		return
	}
	h.writeJSON(w, r, http.StatusOK, res)
}

func (h *Handler) handleGate2Decide(w http.ResponseWriter, r *http.Request) {
	u, _ := middleware.UserFromContext(r.Context())
	var body struct {
		Aksi            string                        `json:"aksi"`
		KeputusanTemuan []service.Gate2TemuanDecision `json:"keputusan_temuan"`
	}
	_ = json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(&body)
	res, appErr := h.svc.DecideGate2(r.Context(), u, chi.URLParam(r, "id"), r.Header.Get("Idempotency-Key"), body.KeputusanTemuan)
	if appErr != nil {
		middleware.WriteAppError(w, appErr)
		return
	}
	h.writeJSON(w, r, http.StatusAccepted, res)
}

func (h *Handler) handleListKlarifikasi(w http.ResponseWriter, r *http.Request) {
	u, _ := middleware.UserFromContext(r.Context())
	list, appErr := h.svc.ListKlarifikasi(r.Context(), u.UserID, chi.URLParam(r, "id"))
	if appErr != nil {
		middleware.WriteAppError(w, appErr)
		return
	}
	h.writeJSON(w, r, http.StatusOK, list)
}

func (h *Handler) handleUpdateKlarifikasi(w http.ResponseWriter, r *http.Request) {
	u, _ := middleware.UserFromContext(r.Context())
	var body struct {
		Status         string `json:"status"`
		SentChannel    string `json:"sent_channel"`
		CatatanBalasan string `json:"catatan_balasan"`
	}
	if err := json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(&body); err != nil {
		middleware.WriteAppError(w, domain.ErrBadRequest("Format JSON klarifikasi tidak valid."))
		return
	}
	res, appErr := h.svc.UpdateKlarifikasi(r.Context(), u, chi.URLParam(r, "id"), chi.URLParam(r, "kId"), body.Status, body.SentChannel, body.CatatanBalasan)
	if appErr != nil {
		middleware.WriteAppError(w, appErr)
		return
	}
	h.writeJSON(w, r, http.StatusOK, res)
}

func (h *Handler) handleListDokumen(w http.ResponseWriter, r *http.Request) {
	u, _ := middleware.UserFromContext(r.Context())
	list, appErr := h.svc.ListDokumen(r.Context(), u.UserID, chi.URLParam(r, "id"))
	if appErr != nil {
		middleware.WriteAppError(w, appErr)
		return
	}
	h.writeJSON(w, r, http.StatusOK, list)
}

func (h *Handler) handlePreviewDokumen(w http.ResponseWriter, r *http.Request) {
	u, _ := middleware.UserFromContext(r.Context())
	res, appErr := h.svc.PreviewDokumen(r.Context(), u.UserID, chi.URLParam(r, "id"), chi.URLParam(r, "docId"))
	if appErr != nil {
		middleware.WriteAppError(w, appErr)
		return
	}
	h.writeJSON(w, r, http.StatusOK, res)
}

func (h *Handler) handleDownloadDokumen(w http.ResponseWriter, r *http.Request) {
	u, _ := middleware.UserFromContext(r.Context())
	res, appErr := h.svc.DownloadDokumenSignedURL(r.Context(), u.UserID, chi.URLParam(r, "id"), chi.URLParam(r, "docId"))
	if appErr != nil {
		middleware.WriteAppError(w, appErr)
		return
	}
	h.writeJSON(w, r, http.StatusOK, res)
}

func (h *Handler) handleGate3Decide(w http.ResponseWriter, r *http.Request) {
	u, _ := middleware.UserFromContext(r.Context())
	var body struct {
		Aksi    string `json:"aksi"`
		Catatan string `json:"catatan"`
	}
	if err := json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(&body); err != nil {
		middleware.WriteAppError(w, domain.ErrBadRequest("Format JSON Gerbang 3 tidak valid."))
		return
	}
	res, appErr := h.svc.DecideGate3(r.Context(), u, chi.URLParam(r, "id"), r.Header.Get("Idempotency-Key"), body.Aksi, body.Catatan)
	if appErr != nil {
		middleware.WriteAppError(w, appErr)
		return
	}
	status := http.StatusOK
	if body.Aksi == "revisi" {
		status = http.StatusAccepted
	}
	h.writeJSON(w, r, status, res)
}

func (h *Handler) handleListAuditLogs(w http.ResponseWriter, r *http.Request) {
	u, _ := middleware.UserFromContext(r.Context())
	q := r.URL.Query()
	list, appErr := h.svc.ListAuditLogs(r.Context(), u.UserID, chi.URLParam(r, "id"), q.Get("aktor_tipe"), q.Get("kategori"), q.Get("q"))
	if appErr != nil {
		middleware.WriteAppError(w, appErr)
		return
	}
	h.writeJSON(w, r, http.StatusOK, list)
}
