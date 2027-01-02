package service

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"

	"github.com/google/uuid"

	"lpjin/backend/internal/docgen"
	"lpjin/backend/internal/domain"
	"lpjin/backend/internal/orchestrator"
	"lpjin/backend/internal/repo"
	"lpjin/backend/internal/rules"
)

type Service struct {
	repo    *repo.PostgresRepo
	storage repo.StorageClient
	orch    *orchestrator.Orchestrator
}

func New(r *repo.PostgresRepo, st repo.StorageClient, orch *orchestrator.Orchestrator) *Service {
	return &Service{repo: r, storage: st, orch: orch}
}

func (s *Service) Ping(ctx context.Context) error {
	return s.repo.Ping(ctx)
}

func (s *Service) Broker() *orchestrator.SSEBroker {
	return s.orch.Broker()
}

// AuthorizeKegiatan memastikan user adalah anggota organisasi pemilik kegiatan dan memenuhi peran wajib (SEC-02 / SEC-03).
func (s *Service) AuthorizeKegiatan(ctx context.Context, userID, kegiatanID string, requireBendahara bool) (*domain.Kegiatan, string, *domain.AppError) {
	peran, _, err := s.repo.GetUserRoleForKegiatan(ctx, kegiatanID, userID)
	if err != nil {
		return nil, "", domain.ErrInternal("Gagal memeriksa hak akses kegiatan.")
	}
	if peran == "" {
		// Anti-enumeration: non-anggota menerima 404 NOT_FOUND (TRD Bab 7.2 / SEC-02)
		return nil, "", domain.ErrNotFound("Kegiatan tidak ditemukan.")
	}
	if requireBendahara && peran != domain.PeranBendahara {
		return nil, "", domain.ErrForbiddenRole("Aksi ini hanya diperbolehkan untuk peran Bendahara.")
	}
	keg, err := s.repo.GetKegiatan(ctx, kegiatanID)
	if err != nil || keg == nil {
		return nil, "", domain.ErrNotFound("Kegiatan tidak ditemukan.")
	}
	return keg, peran, nil
}

func ensureNotFinalized(keg *domain.Kegiatan) *domain.AppError {
	if keg.Status == domain.StatusFinalized {
		return domain.ErrActivityFinalized()
	}
	return nil
}

// ============================================================
// PROFIL, ORGANISASI, KEGIATAN, ATURAN
// ============================================================

func (s *Service) GetMe(ctx context.Context, u domain.UserContext) (map[string]any, *domain.AppError) {
	orgs, err := s.repo.ListOrganisasiByUser(ctx, u.UserID)
	if err != nil {
		return nil, domain.ErrInternal("Gagal memuat daftar organisasi.")
	}
	return map[string]any{
		"user":       u,
		"organisasi": orgs,
	}, nil
}

func (s *Service) CreateOrganisasi(ctx context.Context, u domain.UserContext, nama string, singkatan *string, institusi string) (*domain.Organisasi, *domain.AppError) {
	if strings.TrimSpace(nama) == "" {
		return nil, domain.ErrBadRequest("Nama organisasi wajib diisi.")
	}
	org, err := s.repo.CreateOrganisasi(ctx, u, strings.TrimSpace(nama), singkatan, strings.TrimSpace(institusi))
	if err != nil {
		return nil, domain.ErrInternal("Gagal membuat organisasi.")
	}
	return org, nil
}

func (s *Service) GetOrganisasi(ctx context.Context, userID, orgID string) (*domain.Organisasi, *domain.AppError) {
	peran, err := s.repo.GetUserRoleInOrg(ctx, orgID, userID)
	if err != nil {
		return nil, domain.ErrInternal("Gagal memeriksa keanggotaan organisasi.")
	}
	if peran == "" {
		return nil, domain.ErrNotFound("Organisasi tidak ditemukan.")
	}
	org, err := s.repo.GetOrganisasi(ctx, orgID)
	if err != nil || org == nil {
		return nil, domain.ErrNotFound("Organisasi tidak ditemukan.")
	}
	org.Peran = peran
	return org, nil
}

func (s *Service) CreateKegiatan(ctx context.Context, u domain.UserContext, k domain.Kegiatan) (*domain.Kegiatan, *domain.AppError) {
	peran, err := s.repo.GetUserRoleInOrg(ctx, k.OrganisasiID, u.UserID)
	if err != nil {
		return nil, domain.ErrInternal("Gagal memeriksa keanggotaan organisasi.")
	}
	if peran == "" {
		return nil, domain.ErrNotFound("Organisasi tidak ditemukan.")
	}
	if peran != domain.PeranBendahara {
		return nil, domain.ErrForbiddenRole("Hanya Bendahara yang dapat membuat kegiatan.")
	}
	if strings.TrimSpace(k.Nama) == "" || k.TanggalMulai == "" || k.TanggalSelesai == "" {
		return nil, domain.ErrBadRequest("Nama kegiatan, tanggal mulai, dan tanggal selesai wajib diisi.")
	}
	if k.PaguDana < 0 {
		return nil, domain.ErrBadRequest("Pagu dana tidak boleh negatif.")
	}
	k.CreatedBy = u.UserID
	created, err := s.repo.CreateKegiatan(ctx, k)
	if err != nil {
		return nil, domain.ErrInternal("Gagal membuat kegiatan: " + err.Error())
	}
	_ = s.repo.AppendAuditLog(ctx, domain.JejakAudit{
		KegiatanID: created.ID,
		AktorTipe:  domain.PeranBendahara,
		AktorID:    &u.UserID,
		AktorLabel: u.Nama,
		Kategori:   "aturan",
		Aksi:       "create_kegiatan",
		Ringkasan:  fmt.Sprintf("Membuat kegiatan '%s' dengan pagu %s.", created.Nama, rules.FormatRupiah(created.PaguDana)),
	})
	return created, nil
}

func (s *Service) ListKegiatan(ctx context.Context, userID, orgID string) ([]domain.Kegiatan, *domain.AppError) {
	list, err := s.repo.ListKegiatanByUser(ctx, userID, orgID)
	if err != nil {
		return nil, domain.ErrInternal("Gagal memuat daftar kegiatan.")
	}
	return list, nil
}

func (s *Service) GetKegiatan(ctx context.Context, userID, kegiatanID string) (map[string]any, *domain.AppError) {
	keg, peran, appErr := s.AuthorizeKegiatan(ctx, userID, kegiatanID, false)
	if appErr != nil {
		return nil, appErr
	}
	aturan, _ := s.repo.GetAturanBukti(ctx, kegiatanID)
	return map[string]any{
		"kegiatan":     keg,
		"peran":        peran,
		"aturan_bukti": aturan,
	}, nil
}

func (s *Service) UpdateKegiatan(ctx context.Context, u domain.UserContext, kegiatanID string, patch domain.Kegiatan) (*domain.Kegiatan, *domain.AppError) {
	keg, _, appErr := s.AuthorizeKegiatan(ctx, u.UserID, kegiatanID, true)
	if appErr != nil {
		return nil, appErr
	}
	if err := ensureNotFinalized(keg); err != nil {
		return nil, err
	}
	patch.ID = kegiatanID
	if patch.Nama == "" {
		patch.Nama = keg.Nama
	}
	if patch.TanggalMulai == "" {
		patch.TanggalMulai = keg.TanggalMulai
	}
	if patch.TanggalSelesai == "" {
		patch.TanggalSelesai = keg.TanggalSelesai
	}
	if patch.KuotaBukti <= 0 {
		patch.KuotaBukti = keg.KuotaBukti
	}
	updated, err := s.repo.UpdateKegiatan(ctx, patch)
	if err != nil {
		return nil, domain.ErrInternal("Gagal memperbarui kegiatan.")
	}
	return updated, nil
}

func (s *Service) GetAturanBukti(ctx context.Context, userID, kegiatanID string) (*domain.AturanBukti, *domain.AppError) {
	if _, _, appErr := s.AuthorizeKegiatan(ctx, userID, kegiatanID, false); appErr != nil {
		return nil, appErr
	}
	a, err := s.repo.GetAturanBukti(ctx, kegiatanID)
	if err != nil || a == nil {
		return nil, domain.ErrNotFound("Aturan bukti tidak ditemukan.")
	}
	return a, nil
}

func (s *Service) UpdateAturanBukti(ctx context.Context, u domain.UserContext, kegiatanID string, input domain.AturanBukti) (*domain.AturanBukti, *domain.AppError) {
	keg, _, appErr := s.AuthorizeKegiatan(ctx, u.UserID, kegiatanID, true)
	if appErr != nil {
		return nil, appErr
	}
	if err := ensureNotFinalized(keg); err != nil {
		return nil, err
	}
	input.KegiatanID = kegiatanID
	// Jika aturan diubah setelah tahap analisis, tandai perlu_periksa_ulang = true (FR-01 / T-016)
	if keg.Status == domain.StatusGate2Pending || keg.Status == domain.StatusGate3Pending {
		input.PerluPeriksaUlang = true
	}
	updated, err := s.repo.UpsertAturanBukti(ctx, input)
	if err != nil {
		return nil, domain.ErrInternal("Gagal menyimpan aturan bukti.")
	}
	diff, _ := json.Marshal(updated)
	_ = s.repo.AppendAuditLog(ctx, domain.JejakAudit{
		KegiatanID:  kegiatanID,
		AktorTipe:   domain.PeranBendahara,
		AktorID:     &u.UserID,
		AktorLabel:  u.Nama,
		Kategori:    "aturan",
		Aksi:        "update_aturan_bukti",
		Ringkasan:   "Memperbarui konfigurasi aturan bukti kegiatan.",
		PayloadDiff: diff,
	})
	return updated, nil
}

// ============================================================
// POS RAB
// ============================================================

func (s *Service) ListPosRAB(ctx context.Context, userID, kegiatanID string) ([]domain.PosRAB, *domain.AppError) {
	if _, _, appErr := s.AuthorizeKegiatan(ctx, userID, kegiatanID, false); appErr != nil {
		return nil, appErr
	}
	list, err := s.repo.ListPosRABWithRealisasi(ctx, kegiatanID)
	if err != nil {
		return nil, domain.ErrInternal("Gagal memuat RAB.")
	}
	return list, nil
}

func (s *Service) ImportRAB(ctx context.Context, u domain.UserContext, kegiatanID, filename string, raw []byte) (map[string]any, *domain.AppError) {
	keg, _, appErr := s.AuthorizeKegiatan(ctx, u.UserID, kegiatanID, true)
	if appErr != nil {
		return nil, appErr
	}
	if err := ensureNotFinalized(keg); err != nil {
		return nil, err
	}
	parsed, parseErr := rules.ParseRABFile(filename, raw)
	if parseErr != nil {
		return nil, parseErr
	}
	items := make([]domain.PosRAB, 0, len(parsed.Rows))
	for _, r := range parsed.Rows {
		var cat *string
		if r.Catatan != "" {
			c := r.Catatan
			cat = &c
		}
		items = append(items, domain.PosRAB{
			KegiatanID:  kegiatanID,
			KodePos:     r.KodePos,
			NamaPos:     r.NamaPos,
			Kategori:    r.Kategori,
			Qty:         r.Qty,
			Satuan:      r.Satuan,
			HargaSatuan: r.HargaSatuan,
			Catatan:     cat,
		})
	}
	saved, err := s.repo.ReplacePosRABAtomic(ctx, kegiatanID, items)
	if err != nil {
		return nil, domain.ErrInternal("Gagal menyimpan impor RAB.")
	}
	_ = s.repo.AppendAuditLog(ctx, domain.JejakAudit{
		KegiatanID: kegiatanID,
		AktorTipe:  domain.PeranBendahara,
		AktorID:    &u.UserID,
		AktorLabel: u.Nama,
		Kategori:   "koreksi",
		Aksi:       "import_rab",
		Ringkasan:  fmt.Sprintf("Mengimpor %d pos RAB dari berkas %s.", len(saved), filename),
	})
	return map[string]any{
		"pos_rab":  saved,
		"warnings": parsed.Warnings,
	}, nil
}

func (s *Service) CreatePosRAB(ctx context.Context, u domain.UserContext, kegiatanID string, item domain.PosRAB) (*domain.PosRAB, *domain.AppError) {
	keg, _, appErr := s.AuthorizeKegiatan(ctx, u.UserID, kegiatanID, true)
	if appErr != nil {
		return nil, appErr
	}
	if err := ensureNotFinalized(keg); err != nil {
		return nil, err
	}
	if strings.TrimSpace(item.NamaPos) == "" || item.Qty <= 0 || item.HargaSatuan <= 0 || !domain.ValidKategori[item.Kategori] {
		return nil, domain.ErrBadRequest("Data Pos RAB tidak valid (nama_pos, kategori, qty > 0, harga_satuan > 0 wajib diisi).")
	}
	if strings.TrimSpace(item.KodePos) == "" {
		existing, _ := s.repo.ListPosRABWithRealisasi(ctx, kegiatanID)
		item.KodePos = fmt.Sprintf("POS-%02d", len(existing)+1)
	}
	if strings.TrimSpace(item.Satuan) == "" {
		item.Satuan = "pcs"
	}
	item.KegiatanID = kegiatanID
	created, err := s.repo.CreatePosRAB(ctx, item)
	if err != nil {
		return nil, domain.ErrInternal("Gagal menambahkan Pos RAB: " + err.Error())
	}
	return created, nil
}

func (s *Service) UpdatePosRAB(ctx context.Context, u domain.UserContext, kegiatanID, posID string, item domain.PosRAB) (*domain.PosRAB, *domain.AppError) {
	keg, _, appErr := s.AuthorizeKegiatan(ctx, u.UserID, kegiatanID, true)
	if appErr != nil {
		return nil, appErr
	}
	if err := ensureNotFinalized(keg); err != nil {
		return nil, err
	}
	item.ID = posID
	item.KegiatanID = kegiatanID
	updated, err := s.repo.UpdatePosRAB(ctx, item)
	if err != nil {
		return nil, domain.ErrInternal("Gagal mengubah Pos RAB.")
	}
	if updated == nil {
		return nil, domain.ErrNotFound("Pos RAB tidak ditemukan.")
	}
	return updated, nil
}

func (s *Service) DeletePosRAB(ctx context.Context, u domain.UserContext, kegiatanID, posID string) *domain.AppError {
	keg, _, appErr := s.AuthorizeKegiatan(ctx, u.UserID, kegiatanID, true)
	if appErr != nil {
		return appErr
	}
	if err := ensureNotFinalized(keg); err != nil {
		return err
	}
	ok, err := s.repo.DeletePosRAB(ctx, kegiatanID, posID)
	if err != nil {
		return domain.ErrInternal("Gagal menghapus Pos RAB.")
	}
	if !ok {
		return domain.ErrNotFound("Pos RAB tidak ditemukan.")
	}
	return nil
}

// ============================================================
// BUKTI TRANSAKSI
// ============================================================

type UploadBuktiMeta struct {
	NamaPanitia        string
	KontakWA           string
	EmailPanitia       string
	CatatanPengunggah  string
	KualitasPeringatan string
}

func (s *Service) UploadBukti(ctx context.Context, u domain.UserContext, kegiatanID, origName string, data []byte, meta UploadBuktiMeta) (*domain.Bukti, *domain.AppError) {
	keg, _, appErr := s.AuthorizeKegiatan(ctx, u.UserID, kegiatanID, true)
	if appErr != nil {
		return nil, appErr
	}
	if err := ensureNotFinalized(keg); err != nil {
		return nil, err
	}

	activeCount, err := s.repo.CountActiveBukti(ctx, kegiatanID)
	if err != nil {
		return nil, domain.ErrInternal("Gagal memeriksa kuota bukti.")
	}
	if activeCount >= keg.KuotaBukti {
		return nil, domain.ErrQuotaExceeded(fmt.Sprintf("Kuota bukti tercapai (%d/%d). Hapus bukti yang tidak diperlukan terlebih dahulu.", activeCount, keg.KuotaBukti))
	}

	validated, fileErr := rules.ValidateReceiptFile(data)
	if fileErr != nil {
		return nil, fileErr
	}

	var waPtr *string
	if strings.TrimSpace(meta.KontakWA) != "" {
		normWA, waErr := rules.NormalizeWhatsApp(meta.KontakWA)
		if waErr != nil {
			return nil, domain.ErrBadRequest(waErr.Error())
		}
		waPtr = &normWA
	}

	isDup, _ := s.repo.HasBuktiHash(ctx, kegiatanID, validated.SHA256)
	kodeBukti, err := s.repo.NextKodeBukti(ctx, kegiatanID)
	if err != nil {
		return nil, domain.ErrInternal("Gagal membuat kode bukti.")
	}

	// Nama objek privat UUID acak (SEC-04 / DR-PRIV-02)
	objectPath := fmt.Sprintf("%s/%s/%s%s", keg.OrganisasiID, keg.ID, uuid.NewString(), validated.Ext)
	if err := s.storage.Upload(ctx, repo.BucketBuktiTransaksi, objectPath, validated.MimeType, data); err != nil {
		return nil, domain.ErrInternal("Gagal menyimpan berkas bukti ke private storage.")
	}

	created, err := s.repo.CreateBukti(ctx, domain.Bukti{
		KegiatanID:         kegiatanID,
		KodeBukti:          kodeBukti,
		StoragePath:        objectPath,
		NamaFileAsli:       origName,
		MimeType:           validated.MimeType,
		UkuranByte:         len(data),
		FileSHA256:         validated.SHA256,
		NamaPanitia:        optStr(meta.NamaPanitia),
		KontakWA:           waPtr,
		EmailPanitia:       optStr(meta.EmailPanitia),
		CatatanPengunggah:  optStr(meta.CatatanPengunggah),
		KualitasPeringatan: optStr(meta.KualitasPeringatan),
		IsDuplikatHash:     isDup,
		UploadedBy:         u.UserID,
	})
	if err != nil {
		return nil, domain.ErrInternal("Gagal mencatat metadata bukti.")
	}
	return created, nil
}

func (s *Service) ListBukti(ctx context.Context, userID, kegiatanID string) ([]domain.Bukti, *domain.AppError) {
	if _, _, appErr := s.AuthorizeKegiatan(ctx, userID, kegiatanID, false); appErr != nil {
		return nil, appErr
	}
	list, err := s.repo.ListBukti(ctx, kegiatanID)
	if err != nil {
		return nil, domain.ErrInternal("Gagal memuat daftar bukti.")
	}
	return list, nil
}

func (s *Service) GetBuktiSignedURL(ctx context.Context, userID, kegiatanID, buktiID string) (string, *domain.AppError) {
	if _, _, appErr := s.AuthorizeKegiatan(ctx, userID, kegiatanID, false); appErr != nil {
		return "", appErr
	}
	b, err := s.repo.GetBukti(ctx, kegiatanID, buktiID)
	if err != nil || b == nil {
		return "", domain.ErrNotFound("Bukti tidak ditemukan.")
	}
	url, err := s.storage.CreateSignedURL(ctx, repo.BucketBuktiTransaksi, b.StoragePath, repo.SignedURLTTLSeconds)
	if err != nil {
		return "", domain.ErrInternal("Gagal membuat tautan sementara bukti.")
	}
	return url, nil
}

func (s *Service) DeleteBukti(ctx context.Context, u domain.UserContext, kegiatanID, buktiID string) *domain.AppError {
	keg, _, appErr := s.AuthorizeKegiatan(ctx, u.UserID, kegiatanID, true)
	if appErr != nil {
		return appErr
	}
	if err := ensureNotFinalized(keg); err != nil {
		return err
	}
	b, err := s.repo.DeleteBukti(ctx, kegiatanID, buktiID)
	if err != nil {
		return domain.ErrInternal("Gagal menghapus bukti.")
	}
	if b == nil {
		return domain.ErrNotFound("Bukti tidak ditemukan.")
	}
	_ = s.storage.Delete(ctx, repo.BucketBuktiTransaksi, b.StoragePath)
	return nil
}

// ============================================================
// AGEN ORKESTRATOR & 3 GERBANG HITL
// ============================================================

func (s *Service) StartAgentRun(ctx context.Context, u domain.UserContext, kegiatanID, instruksi, mode, idempotencyKey string) (*domain.SesiAgen, *domain.AppError) {
	keg, _, appErr := s.AuthorizeKegiatan(ctx, u.UserID, kegiatanID, true)
	if appErr != nil {
		return nil, appErr
	}
	if err := ensureNotFinalized(keg); err != nil {
		return nil, err
	}
	if strings.TrimSpace(idempotencyKey) == "" {
		return nil, domain.ErrBadRequest("Header Idempotency-Key wajib disertakan.")
	}

	if existing, _ := s.repo.GetSesiAgenByIdempotency(ctx, idempotencyKey); existing != nil {
		if existing.KegiatanID != kegiatanID {
			return nil, domain.ErrIdempotencyConflict()
		}
		return existing, nil
	}

	if mode == "" {
		mode = "susun_lpj"
	}
	if instruksi == "" {
		instruksi = "Susun LPJ kegiatan ini"
	}

	switch mode {
	case "susun_lpj":
		posList, _ := s.repo.ListPosRABWithRealisasi(ctx, kegiatanID)
		buktiList, _ := s.repo.ListBukti(ctx, kegiatanID)
		uploaded := 0
		for _, b := range buktiList {
			if b.StatusEkstraksi == domain.EkstraksiUploaded {
				uploaded++
			}
		}
		if len(posList) == 0 || uploaded == 0 {
			return nil, domain.ErrBadRequest("Tambahkan minimal 1 Pos RAB dan 1 bukti berstatus uploaded sebelum menjalankan agen.")
		}
		tahap := domain.StatusExtracting
		sesi, err := s.repo.CreateSesiAgen(ctx, domain.SesiAgen{
			KegiatanID:        kegiatanID,
			InstruksiPengguna: instruksi,
			IdempotencyKey:    &idempotencyKey,
			Status:            domain.SesiQueued,
			TahapAktif:        &tahap,
			ProgresTotal:      uploaded,
			StartedBy:         u.UserID,
		})
		if err != nil {
			return nil, domain.ErrInternal("Gagal membuat sesi agen.")
		}
		s.orch.LaunchExtraction(sesi.ID, kegiatanID)
		return sesi, nil

	case "periksa_ulang":
		// Hard gate: hanya boleh re-check setelah Gerbang 1 disetujui
		unextracted, pendingG1, _ := s.repo.CountGate1Blockers(ctx, kegiatanID)
		if unextracted > 0 || pendingG1 > 0 {
			return nil, domain.ErrGateLocked("Selesaikan tinjauan Gerbang 1 terlebih dahulu sebelum pemeriksaan ulang.")
		}
		tahap := domain.StatusAnalyzing
		sesi, err := s.repo.CreateSesiAgen(ctx, domain.SesiAgen{
			KegiatanID:        kegiatanID,
			InstruksiPengguna: instruksi,
			IdempotencyKey:    &idempotencyKey,
			Status:            domain.SesiQueued,
			TahapAktif:        &tahap,
			StartedBy:         u.UserID,
		})
		if err != nil {
			return nil, domain.ErrInternal("Gagal membuat sesi pemeriksaan ulang.")
		}
		s.orch.LaunchAnalysis(sesi.ID, kegiatanID)
		return sesi, nil

	case "revisi_dokumen":
		// Hard gate SEC-08: buat_xlsx / buat_docx dilarang sebelum Gerbang 2 disetujui!
		if keg.Status != domain.StatusGate3Pending && keg.Status != domain.StatusGeneratingDocs {
			return nil, domain.ErrGateLocked("Penyusunan dokumen terkunci hingga Gerbang 2 disetujui.")
		}
		tahap := domain.StatusGeneratingDocs
		sesi, err := s.repo.CreateSesiAgen(ctx, domain.SesiAgen{
			KegiatanID:        kegiatanID,
			InstruksiPengguna: instruksi,
			IdempotencyKey:    &idempotencyKey,
			Status:            domain.SesiQueued,
			TahapAktif:        &tahap,
			ProgresTotal:      2,
			StartedBy:         u.UserID,
		})
		if err != nil {
			return nil, domain.ErrInternal("Gagal membuat sesi revisi dokumen.")
		}
		s.orch.LaunchDocGeneration(sesi.ID, kegiatanID, instruksi)
		return sesi, nil

	default:
		return nil, domain.ErrBadRequest("Mode agen tidak dikenal. Gunakan: susun_lpj, periksa_ulang, atau revisi_dokumen.")
	}
}

func (s *Service) GetAgentRun(ctx context.Context, userID, runID string) (map[string]any, *domain.AppError) {
	sesi, err := s.repo.GetSesiAgen(ctx, runID)
	if err != nil || sesi == nil {
		return nil, domain.ErrNotFound("Sesi agen tidak ditemukan.")
	}
	if _, _, appErr := s.AuthorizeKegiatan(ctx, userID, sesi.KegiatanID, false); appErr != nil {
		return nil, appErr
	}
	tools, _ := s.repo.ListEksekusiToolBySesi(ctx, runID)
	return map[string]any{
		"sesi":          sesi,
		"eksekusi_tool": tools,
	}, nil
}

// ============================================================
// TRANSAKSI, SPLIT, MANUAL FALLBACK, GERBANG 1
// ============================================================

func (s *Service) ListTransaksi(ctx context.Context, userID, kegiatanID string) ([]domain.Transaksi, *domain.AppError) {
	if _, _, appErr := s.AuthorizeKegiatan(ctx, userID, kegiatanID, false); appErr != nil {
		return nil, appErr
	}
	list, err := s.repo.ListTransaksi(ctx, kegiatanID)
	if err != nil {
		return nil, domain.ErrInternal("Gagal memuat daftar transaksi.")
	}
	return list, nil
}

func (s *Service) UpdateTransaksi(ctx context.Context, u domain.UserContext, kegiatanID, txID string, patch domain.Transaksi) (*domain.Transaksi, *domain.AppError) {
	keg, _, appErr := s.AuthorizeKegiatan(ctx, u.UserID, kegiatanID, true)
	if appErr != nil {
		return nil, appErr
	}
	if err := ensureNotFinalized(keg); err != nil {
		return nil, err
	}
	existing, err := s.repo.GetTransaksi(ctx, kegiatanID, txID)
	if err != nil || existing == nil {
		return nil, domain.ErrNotFound("Transaksi tidak ditemukan.")
	}

	beforeJSON, _ := json.Marshal(existing)
	next := *existing
	if patch.TanggalTransaksi != nil {
		next.TanggalTransaksi = patch.TanggalTransaksi
	}
	if patch.NamaMerchant != nil {
		next.NamaMerchant = patch.NamaMerchant
	}
	if strings.TrimSpace(patch.Uraian) != "" {
		next.Uraian = patch.Uraian
	}
	if domain.ValidKategori[patch.Kategori] {
		next.Kategori = patch.Kategori
	}
	if domain.ValidMetodePembayaran[patch.MetodePembayaran] {
		next.MetodePembayaran = patch.MetodePembayaran
	}
	if patch.Qty > 0 {
		next.Qty = patch.Qty
	}
	if strings.TrimSpace(patch.Satuan) != "" {
		next.Satuan = patch.Satuan
	}
	if patch.HargaSatuan >= 0 {
		next.HargaSatuan = patch.HargaSatuan
	}
	if patch.TotalNominal > 0 {
		next.TotalNominal = patch.TotalNominal
	}
	if patch.LineItems != nil {
		next.LineItems = patch.LineItems
	}
	if patch.CatatanBendahara != nil {
		next.CatatanBendahara = patch.CatatanBendahara
	}
	if patch.StatusGerbang1 != "" {
		next.StatusGerbang1 = patch.StatusGerbang1
	} else {
		next.StatusGerbang1 = domain.G1Dikoreksi
	}
	// Manual override Pos RAB di Gerbang 2 (DR-MATCH-04)
	if patch.PosRABID != nil {
		next.PosRABID = patch.PosRABID
		if *patch.PosRABID == "" {
			next.PosRABID = nil
			next.StatusCocokRAB = domain.CocokDiLuarPos
		} else {
			one := 1.0
			reason := "Dipetakan manual oleh bendahara"
			next.SkorCocokRAB = &one
			next.AlasanCocokRAB = &reason
			next.StatusCocokRAB = domain.CocokSesuai
		}
	}

	next.SelisihAritmetika, _ = rules.CheckReceiptArithmetic(next.LineItems, next.Pajak, next.BiayaAdmin, next.Diskon, next.TotalNominal)
	updated, err := s.repo.UpdateTransaksi(ctx, next)
	if err != nil {
		return nil, domain.ErrInternal("Gagal menyimpan koreksi transaksi.")
	}
	afterJSON, _ := json.Marshal(updated)
	diffJSON, _ := json.Marshal(map[string]json.RawMessage{"sebelum": beforeJSON, "sesudah": afterJSON})
	_ = s.repo.AppendAuditLog(ctx, domain.JejakAudit{
		KegiatanID:  kegiatanID,
		AktorTipe:   domain.PeranBendahara,
		AktorID:     &u.UserID,
		AktorLabel:  u.Nama,
		Kategori:    "koreksi",
		Aksi:        "update_transaksi",
		Ringkasan:   fmt.Sprintf("Memperbarui transaksi %s (%s: %s).", updated.KodeBukti, updated.Uraian, rules.FormatRupiah(updated.TotalNominal)),
		PayloadDiff: diffJSON,
	})
	return updated, nil
}

func (s *Service) SplitTransaksi(ctx context.Context, u domain.UserContext, kegiatanID, txID string, parts []domain.Transaksi) ([]domain.Transaksi, *domain.AppError) {
	keg, _, appErr := s.AuthorizeKegiatan(ctx, u.UserID, kegiatanID, true)
	if appErr != nil {
		return nil, appErr
	}
	if err := ensureNotFinalized(keg); err != nil {
		return nil, err
	}
	orig, err := s.repo.GetTransaksi(ctx, kegiatanID, txID)
	if err != nil || orig == nil {
		return nil, domain.ErrNotFound("Transaksi tidak ditemukan.")
	}

	totals := make([]int64, 0, len(parts))
	for _, pt := range parts {
		totals = append(totals, pt.TotalNominal)
	}
	if !rules.ValidateSplitInvariant(orig.TotalNominal, totals) {
		return nil, domain.ErrBadRequest("Jumlah nominal pecahan melebihi total nota asli (+Rp100) atau kurang dari 2 pecahan.")
	}

	created := make([]domain.Transaksi, 0, len(parts))
	for _, pt := range parts {
		pt.KegiatanID = kegiatanID
		pt.BuktiID = orig.BuktiID
		if pt.TanggalTransaksi == nil {
			pt.TanggalTransaksi = orig.TanggalTransaksi
		}
		if pt.NamaMerchant == nil {
			pt.NamaMerchant = orig.NamaMerchant
		}
		if pt.MetodePembayaran == "" {
			pt.MetodePembayaran = orig.MetodePembayaran
		}
		pt.AdaStempelAtauTTD = orig.AdaStempelAtauTTD
		pt.KelengkapanRincianItem = orig.KelengkapanRincianItem
		pt.StatusGerbang1 = domain.G1Dikoreksi
		rec, err := s.repo.CreateTransaksi(ctx, pt)
		if err != nil {
			return nil, domain.ErrInternal("Gagal menyimpan pecahan transaksi.")
		}
		created = append(created, *rec)
	}
	_ = s.repo.DeleteTransaksi(ctx, kegiatanID, orig.ID)
	_ = s.repo.AppendAuditLog(ctx, domain.JejakAudit{
		KegiatanID: kegiatanID,
		AktorTipe:  domain.PeranBendahara,
		AktorID:    &u.UserID,
		AktorLabel: u.Nama,
		Kategori:   "koreksi",
		Aksi:       "split_transaksi",
		Ringkasan:  fmt.Sprintf("Memecah bukti %s menjadi %d baris transaksi.", orig.KodeBukti, len(created)),
	})
	return created, nil
}

func (s *Service) CreateManualTransaksi(ctx context.Context, u domain.UserContext, kegiatanID, buktiID string, input domain.Transaksi) (*domain.Transaksi, *domain.AppError) {
	keg, _, appErr := s.AuthorizeKegiatan(ctx, u.UserID, kegiatanID, true)
	if appErr != nil {
		return nil, appErr
	}
	if err := ensureNotFinalized(keg); err != nil {
		return nil, err
	}
	b, err := s.repo.GetBukti(ctx, kegiatanID, buktiID)
	if err != nil || b == nil {
		return nil, domain.ErrNotFound("Bukti tidak ditemukan.")
	}
	if input.TotalNominal <= 0 || strings.TrimSpace(input.Uraian) == "" {
		return nil, domain.ErrBadRequest("Uraian dan nominal total (> 0) wajib diisi pada input manual.")
	}
	input.KegiatanID = kegiatanID
	input.BuktiID = buktiID
	input.StatusGerbang1 = domain.G1Dikoreksi
	input.Confidence = domain.ConfidencePerField{TanggalTransaksi: 1, NamaMerchant: 1, TotalNominal: 1, DaftarItem: 1}
	created, err := s.repo.CreateTransaksi(ctx, input)
	if err != nil {
		return nil, domain.ErrInternal("Gagal menyimpan transaksi manual.")
	}
	_ = s.repo.UpdateBuktiExtraction(ctx, buktiID, domain.EkstraksiExtracted, nil)
	_ = s.repo.AppendAuditLog(ctx, domain.JejakAudit{
		KegiatanID: kegiatanID,
		AktorTipe:  domain.PeranBendahara,
		AktorID:    &u.UserID,
		AktorLabel: u.Nama,
		Kategori:   "koreksi",
		Aksi:       "manual_transaksi",
		Ringkasan:  fmt.Sprintf("Mengisi data manual untuk %s sebesar %s.", b.KodeBukti, rules.FormatRupiah(created.TotalNominal)),
	})
	return created, nil
}

func (s *Service) DecideGate1(ctx context.Context, u domain.UserContext, kegiatanID, idempotencyKey string, approveCleanBatch bool, catatan string) (map[string]any, *domain.AppError) {
	keg, _, appErr := s.AuthorizeKegiatan(ctx, u.UserID, kegiatanID, true)
	if appErr != nil {
		return nil, appErr
	}
	if err := ensureNotFinalized(keg); err != nil {
		return nil, err
	}

	if approveCleanBatch {
		txList, _ := s.repo.ListTransaksi(ctx, kegiatanID)
		for _, tx := range txList {
			if rules.EligibleForBatchCleanApproval(tx) {
				tx.StatusGerbang1 = domain.G1Disetujui
				_, _ = s.repo.UpdateTransaksi(ctx, tx)
			}
		}
	}

	unextracted, pendingTx, err := s.repo.CountGate1Blockers(ctx, kegiatanID)
	if err != nil {
		return nil, domain.ErrInternal("Gagal memeriksa prasyarat Gerbang 1.")
	}
	if unextracted > 0 || pendingTx > 0 {
		return nil, domain.ErrGateLocked(
			fmt.Sprintf("Gerbang 1 belum dapat ditutup: %d bukti belum terekstrak, %d transaksi menunggu keputusan.", unextracted, pendingTx),
			map[string]int{"bukti_menunggu": unextracted, "transaksi_menunggu": pendingTx},
		)
	}

	tahap := domain.StatusAnalyzing
	var idemPtr *string
	if strings.TrimSpace(idempotencyKey) != "" {
		idemPtr = &idempotencyKey
	}
	sesi, err := s.repo.CreateSesiAgen(ctx, domain.SesiAgen{
		KegiatanID:        kegiatanID,
		InstruksiPengguna: "Gerbang 1 disetujui: lanjut pencocokan RAB & pemeriksaan kepatuhan",
		IdempotencyKey:    idemPtr,
		Status:            domain.SesiQueued,
		TahapAktif:        &tahap,
		StartedBy:         u.UserID,
	})
	if err != nil {
		return nil, domain.ErrInternal("Gagal memulai tahap analisis.")
	}
	_ = s.repo.AppendAuditLog(ctx, domain.JejakAudit{
		KegiatanID: kegiatanID,
		AktorTipe:  domain.PeranBendahara,
		AktorID:    &u.UserID,
		AktorLabel: u.Nama,
		Kategori:   "gerbang",
		Aksi:       "gate_1_approved",
		Ringkasan:  "Menyetujui Gerbang 1 dan melanjutkan ke pencocokan RAB serta pemeriksaan kepatuhan. " + catatan,
	})
	s.orch.LaunchAnalysis(sesi.ID, kegiatanID)
	return map[string]any{
		"run_id":     sesi.ID,
		"status":     domain.StatusAnalyzing,
		"events_url": "/api/v1/agent/runs/" + sesi.ID + "/events",
	}, nil
}

// ============================================================
// TEMUAN, KLARIFIKASI, & GERBANG 2
// ============================================================

func (s *Service) ListTemuan(ctx context.Context, userID, kegiatanID string) ([]domain.Temuan, *domain.AppError) {
	if _, _, appErr := s.AuthorizeKegiatan(ctx, userID, kegiatanID, false); appErr != nil {
		return nil, appErr
	}
	list, err := s.repo.ListTemuan(ctx, kegiatanID)
	if err != nil {
		return nil, domain.ErrInternal("Gagal memuat daftar temuan.")
	}
	return list, nil
}

func (s *Service) DecideTemuan(ctx context.Context, u domain.UserContext, kegiatanID, temuanID, keputusan, alasan string) (*domain.Temuan, *domain.AppError) {
	keg, _, appErr := s.AuthorizeKegiatan(ctx, u.UserID, kegiatanID, true)
	if appErr != nil {
		return nil, appErr
	}
	if err := ensureNotFinalized(keg); err != nil {
		return nil, err
	}
	var dbStatus string
	switch keputusan {
	case "terima", "diterima":
		dbStatus = domain.G2Diterima
	case "tolak", "ditolak":
		if len(strings.TrimSpace(alasan)) < 10 {
			return nil, domain.ErrReasonRequired("Menolak temuan wajib menyertakan alasan tertulis minimal 10 karakter.")
		}
		dbStatus = domain.G2Ditolak
	case "koreksi", "dikoreksi":
		dbStatus = domain.G2Dikoreksi
	default:
		return nil, domain.ErrBadRequest("Keputusan temuan harus terima, tolak, atau koreksi.")
	}
	updated, err := s.repo.DecideTemuan(ctx, kegiatanID, temuanID, dbStatus, optStr(alasan), u.UserID)
	if err != nil {
		return nil, domain.ErrInternal("Gagal menyimpan keputusan temuan.")
	}
	if updated == nil {
		return nil, domain.ErrNotFound("Temuan tidak ditemukan.")
	}
	_ = s.repo.AppendAuditLog(ctx, domain.JejakAudit{
		KegiatanID: kegiatanID,
		AktorTipe:  domain.PeranBendahara,
		AktorID:    &u.UserID,
		AktorLabel: u.Nama,
		Kategori:   "gerbang",
		Aksi:       "decide_temuan_" + dbStatus,
		Ringkasan:  fmt.Sprintf("Memutuskan temuan %s (%s): %s.", updated.KodeAturan, updated.Keparahan, dbStatus),
	})
	return updated, nil
}

type Gate2TemuanDecision struct {
	TemuanID  string `json:"temuan_id"`
	Keputusan string `json:"keputusan"`
	Alasan    string `json:"alasan"`
}

func (s *Service) DecideGate2(ctx context.Context, u domain.UserContext, kegiatanID, idempotencyKey string, decisions []Gate2TemuanDecision) (map[string]any, *domain.AppError) {
	keg, _, appErr := s.AuthorizeKegiatan(ctx, u.UserID, kegiatanID, true)
	if appErr != nil {
		return nil, appErr
	}
	if err := ensureNotFinalized(keg); err != nil {
		return nil, err
	}
	if keg.Status != domain.StatusGate2Pending && keg.Status != domain.StatusGate3Pending {
		return nil, domain.ErrGateLocked("Gerbang 2 belum aktif; selesaikan Gerbang 1 dan tahap analisis terlebih dahulu.")
	}

	// Terapkan batch keputusan temuan bila dikirim dalam payload
	for _, d := range decisions {
		if _, err := s.DecideTemuan(ctx, u, kegiatanID, d.TemuanID, d.Keputusan, d.Alasan); err != nil {
			return nil, err
		}
	}

	if aturan, _ := s.repo.GetAturanBukti(ctx, kegiatanID); aturan != nil && aturan.PerluPeriksaUlang {
		return nil, domain.ErrGateLocked("Aturan bukti telah diubah; jalankan pemeriksaan ulang sebelum menutup Gerbang 2.")
	}

	kritisMenunggu, rabAmbigu, err := s.repo.CountGate2Blockers(ctx, kegiatanID)
	if err != nil {
		return nil, domain.ErrInternal("Gagal memeriksa prasyarat Gerbang 2.")
	}
	if kritisMenunggu > 0 {
		return nil, domain.ErrUnresolvedCritical(kritisMenunggu)
	}
	if rabAmbigu > 0 {
		return nil, domain.ErrAmbiguousRAB(rabAmbigu)
	}

	// Buka kunci klarifikasi yang temuan-nya diterima (AUD-04)
	_ = s.repo.UnlockKlarifikasiForKegiatan(ctx, kegiatanID)

	tahap := domain.StatusGeneratingDocs
	var idemPtr *string
	if strings.TrimSpace(idempotencyKey) != "" {
		idemPtr = &idempotencyKey
	}
	sesi, err := s.repo.CreateSesiAgen(ctx, domain.SesiAgen{
		KegiatanID:        kegiatanID,
		InstruksiPengguna: "Gerbang 2 disetujui: susun buku kas XLSX dan draf LPJ DOCX",
		IdempotencyKey:    idemPtr,
		Status:            domain.SesiQueued,
		TahapAktif:        &tahap,
		ProgresTotal:      2,
		StartedBy:         u.UserID,
	})
	if err != nil {
		return nil, domain.ErrInternal("Gagal memulai penyusunan dokumen.")
	}
	_ = s.repo.AppendAuditLog(ctx, domain.JejakAudit{
		KegiatanID: kegiatanID,
		AktorTipe:  domain.PeranBendahara,
		AktorID:    &u.UserID,
		AktorLabel: u.Nama,
		Kategori:   "gerbang",
		Aksi:       "gate_2_approved",
		Ringkasan:  "Menyetujui Gerbang 2, membuka draf klarifikasi, dan memulai penyusunan XLSX serta DOCX.",
	})
	s.orch.LaunchDocGeneration(sesi.ID, kegiatanID, "")
	return map[string]any{
		"run_id":     sesi.ID,
		"status":     domain.StatusGeneratingDocs,
		"events_url": "/api/v1/agent/runs/" + sesi.ID + "/events",
	}, nil
}

func (s *Service) ListKlarifikasi(ctx context.Context, userID, kegiatanID string) ([]domain.Klarifikasi, *domain.AppError) {
	if _, _, appErr := s.AuthorizeKegiatan(ctx, userID, kegiatanID, false); appErr != nil {
		return nil, appErr
	}
	list, err := s.repo.ListKlarifikasi(ctx, kegiatanID)
	if err != nil {
		return nil, domain.ErrInternal("Gagal memuat daftar klarifikasi.")
	}
	return list, nil
}

func (s *Service) UpdateKlarifikasi(ctx context.Context, u domain.UserContext, kegiatanID, klarifikasiID, status, channel, catatan string) (*domain.Klarifikasi, *domain.AppError) {
	keg, _, appErr := s.AuthorizeKegiatan(ctx, u.UserID, kegiatanID, true)
	if appErr != nil {
		return nil, appErr
	}
	if err := ensureNotFinalized(keg); err != nil {
		return nil, err
	}
	// Hard lock SEC-08: klarifikasi tidak boleh ditandai terkirim sebelum Gerbang 2 disetujui!
	if keg.Status == domain.StatusDraft || keg.Status == domain.StatusExtracting || keg.Status == domain.StatusGate1Pending || keg.Status == domain.StatusAnalyzing || keg.Status == domain.StatusGate2Pending {
		return nil, domain.ErrGateLocked("Draf klarifikasi masih terkunci hingga Gerbang 2 disetujui.")
	}
	updated, err := s.repo.UpdateKlarifikasiStatus(ctx, kegiatanID, klarifikasiID, status, optStr(channel), optStr(catatan))
	if err != nil {
		return nil, domain.ErrInternal("Gagal memperbarui status klarifikasi.")
	}
	if updated == nil {
		return nil, domain.ErrNotFound("Klarifikasi tidak ditemukan.")
	}
	_ = s.repo.AppendAuditLog(ctx, domain.JejakAudit{
		KegiatanID: kegiatanID,
		AktorTipe:  domain.PeranBendahara,
		AktorID:    &u.UserID,
		AktorLabel: u.Nama,
		Kategori:   "klarifikasi",
		Aksi:       "klarifikasi_" + status,
		Ringkasan:  fmt.Sprintf("Status klarifikasi diubah menjadi '%s' (kanal: %s).", status, channel),
	})
	return updated, nil
}

// ============================================================
// DOKUMEN, GERBANG 3, & JEJAK AUDIT
// ============================================================

func (s *Service) ListDokumen(ctx context.Context, userID, kegiatanID string) ([]domain.Dokumen, *domain.AppError) {
	_, peran, appErr := s.AuthorizeKegiatan(ctx, userID, kegiatanID, false)
	if appErr != nil {
		return nil, appErr
	}
	list, err := s.repo.ListDokumen(ctx, kegiatanID)
	if err != nil {
		return nil, domain.ErrInternal("Gagal memuat riwayat dokumen.")
	}
	if peran == domain.PeranPeninjau {
		filtered := make([]domain.Dokumen, 0)
		for _, d := range list {
			if d.Status == domain.DokFinal {
				filtered = append(filtered, d)
			}
		}
		return filtered, nil
	}
	return list, nil
}

func (s *Service) PreviewDokumen(ctx context.Context, userID, kegiatanID, docID string) (map[string]any, *domain.AppError) {
	keg, peran, appErr := s.AuthorizeKegiatan(ctx, userID, kegiatanID, false)
	if appErr != nil {
		return nil, appErr
	}
	doc, err := s.repo.GetDokumen(ctx, kegiatanID, docID)
	if err != nil || doc == nil {
		return nil, domain.ErrNotFound("Dokumen tidak ditemukan.")
	}
	if peran == domain.PeranPeninjau && doc.Status != domain.DokFinal {
		return nil, domain.ErrGateLocked("Peninjau hanya dapat melihat dokumen setelah Gerbang 3 difinalisasi.")
	}
	org, _ := s.repo.GetOrganisasi(ctx, keg.OrganisasiID)
	posList, _ := s.repo.ListPosRABWithRealisasi(ctx, kegiatanID)
	txList, _ := s.repo.ListTransaksi(ctx, kegiatanID)
	htmlPreview := docgen.BuildHTMLPreview(docgen.DOCXInput{
		Organisasi: *org,
		Kegiatan:   *keg,
		PosRAB:     posList,
		Transaksi:  txList,
		Versi:      doc.Versi,
	})
	return map[string]any{
		"dokumen": doc,
		"html":    htmlPreview,
		"pos_rab": posList,
	}, nil
}

func (s *Service) DownloadDokumenSignedURL(ctx context.Context, userID, kegiatanID, docID string) (map[string]any, *domain.AppError) {
	_, peran, appErr := s.AuthorizeKegiatan(ctx, userID, kegiatanID, false)
	if appErr != nil {
		return nil, appErr
	}
	doc, err := s.repo.GetDokumen(ctx, kegiatanID, docID)
	if err != nil || doc == nil {
		return nil, domain.ErrNotFound("Dokumen tidak ditemukan.")
	}
	// Hard gate SEC-08: peninjau hanya boleh mengunduh dokumen berstatus final (setelah Gerbang 3)
	if peran == domain.PeranPeninjau && doc.Status != domain.DokFinal {
		return nil, domain.ErrGateLocked("Dokumen belum difinalisasi di Gerbang 3.")
	}
	url, err := s.storage.CreateSignedURL(ctx, repo.BucketDokumenLPJ, doc.StoragePath, repo.SignedURLTTLSeconds)
	if err != nil {
		return nil, domain.ErrInternal("Gagal membuat tautan unduh sementara.")
	}
	return map[string]any{
		"signed_url":     url,
		"expires_in_sec": repo.SignedURLTTLSeconds,
		"jenis":          doc.Jenis,
		"versi":          doc.Versi,
		"status":         doc.Status,
	}, nil
}

func (s *Service) DecideGate3(ctx context.Context, u domain.UserContext, kegiatanID, idempotencyKey, aksi, catatan string) (map[string]any, *domain.AppError) {
	keg, _, appErr := s.AuthorizeKegiatan(ctx, u.UserID, kegiatanID, true)
	if appErr != nil {
		return nil, appErr
	}
	if err := ensureNotFinalized(keg); err != nil {
		return nil, err
	}
	if keg.Status != domain.StatusGate3Pending {
		return nil, domain.ErrGateLocked("Gerbang 3 belum siap. Selesaikan penyusunan draf dokumen terlebih dahulu.")
	}

	switch aksi {
	case "setuju":
		count, err := s.repo.FinalizeDokumen(ctx, kegiatanID, u.UserID)
		if err != nil || count == 0 {
			return nil, domain.ErrGateLocked("Tidak ditemukan pasangan draf dokumen XLSX dan DOCX untuk difinalisasi.")
		}
		_ = s.repo.UpdateKegiatanStatus(ctx, kegiatanID, domain.StatusFinalized)
		_ = s.repo.AppendAuditLog(ctx, domain.JejakAudit{
			KegiatanID: kegiatanID,
			AktorTipe:  domain.PeranBendahara,
			AktorID:    &u.UserID,
			AktorLabel: u.Nama,
			Kategori:   "gerbang",
			Aksi:       "gate_3_finalized",
			Ringkasan:  "Menyetujui Gerbang 3 dan mengunci dokumen LPJ sebagai FINAL. " + catatan,
		})
		return map[string]any{"status": domain.StatusFinalized, "dokumen_final": count}, nil

	case "revisi":
		if len(strings.TrimSpace(catatan)) < 10 {
			return nil, domain.ErrReasonRequired("Permintaan revisi dokumen wajib menyertakan catatan minimal 10 karakter.")
		}
		tahap := domain.StatusGeneratingDocs
		var idemPtr *string
		if strings.TrimSpace(idempotencyKey) != "" {
			idemPtr = &idempotencyKey
		}
		sesi, err := s.repo.CreateSesiAgen(ctx, domain.SesiAgen{
			KegiatanID:        kegiatanID,
			InstruksiPengguna: "Revisi Gerbang 3: " + catatan,
			IdempotencyKey:    idemPtr,
			Status:            domain.SesiQueued,
			TahapAktif:        &tahap,
			ProgresTotal:      2,
			StartedBy:         u.UserID,
		})
		if err != nil {
			return nil, domain.ErrInternal("Gagal memulai revisi dokumen.")
		}
		_ = s.repo.AppendAuditLog(ctx, domain.JejakAudit{
			KegiatanID: kegiatanID,
			AktorTipe:  domain.PeranBendahara,
			AktorID:    &u.UserID,
			AktorLabel: u.Nama,
			Kategori:   "dokumen",
			Aksi:       "gate_3_revision_requested",
			Ringkasan:  "Meminta revisi dokumen LPJ: " + catatan,
		})
		s.orch.LaunchDocGeneration(sesi.ID, kegiatanID, catatan)
		return map[string]any{
			"run_id":     sesi.ID,
			"status":     domain.StatusGeneratingDocs,
			"events_url": "/api/v1/agent/runs/" + sesi.ID + "/events",
		}, nil

	default:
		return nil, domain.ErrBadRequest("Aksi Gerbang 3 harus 'setuju' atau 'revisi'.")
	}
}

func (s *Service) ListAuditLogs(ctx context.Context, userID, kegiatanID, aktorTipe, kategori, search string) ([]domain.JejakAudit, *domain.AppError) {
	if _, _, appErr := s.AuthorizeKegiatan(ctx, userID, kegiatanID, false); appErr != nil {
		return nil, appErr
	}
	list, err := s.repo.ListAuditLogs(ctx, kegiatanID, aktorTipe, kategori, search)
	if err != nil {
		return nil, domain.ErrInternal("Gagal memuat jejak audit.")
	}
	return list, nil
}

func optStr(s string) *string {
	t := strings.TrimSpace(s)
	if t == "" {
		return nil
	}
	return &t
}
