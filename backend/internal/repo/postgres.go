package repo

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"lpjin/backend/internal/domain"
)

type PostgresRepo struct {
	pool *pgxpool.Pool
}

func NewPostgresRepo(pool *pgxpool.Pool) *PostgresRepo {
	return &PostgresRepo{pool: pool}
}

func (r *PostgresRepo) Ping(ctx context.Context) error {
	if r.pool == nil {
		return errors.New("database belum dikonfigurasi")
	}
	return r.pool.Ping(ctx)
}

// ============================================================
// ORGANISASI & RBAC
// ============================================================

func (r *PostgresRepo) ListOrganisasiByUser(ctx context.Context, userID string) ([]domain.Organisasi, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT o.id, o.nama, o.singkatan, o.institusi, ao.peran, o.created_at
		FROM organisasi o
		JOIN anggota_organisasi ao ON ao.organisasi_id = o.id
		WHERE ao.user_id = $1
		ORDER BY o.created_at DESC
	`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]domain.Organisasi, 0)
	for rows.Next() {
		var o domain.Organisasi
		if err := rows.Scan(&o.ID, &o.Nama, &o.Singkatan, &o.Institusi, &o.Peran, &o.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, o)
	}
	return out, rows.Err()
}

func (r *PostgresRepo) CreateOrganisasi(ctx context.Context, u domain.UserContext, nama string, singkatan *string, institusi string) (*domain.Organisasi, error) {
	if institusi == "" {
		institusi = "Universitas Gunadarma"
	}
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	var o domain.Organisasi
	err = tx.QueryRow(ctx, `
		INSERT INTO organisasi (nama, singkatan, institusi)
		VALUES ($1, $2, $3)
		RETURNING id, nama, singkatan, institusi, created_at
	`, nama, singkatan, institusi).Scan(&o.ID, &o.Nama, &o.Singkatan, &o.Institusi, &o.CreatedAt)
	if err != nil {
		return nil, err
	}

	_, err = tx.Exec(ctx, `
		INSERT INTO anggota_organisasi (organisasi_id, user_id, nama_lengkap, email, peran)
		VALUES ($1, $2, $3, $4, 'bendahara')
	`, o.ID, u.UserID, u.Nama, u.Email)
	if err != nil {
		return nil, err
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	o.Peran = domain.PeranBendahara
	return &o, nil
}

func (r *PostgresRepo) GetOrganisasi(ctx context.Context, orgID string) (*domain.Organisasi, error) {
	var o domain.Organisasi
	err := r.pool.QueryRow(ctx, `
		SELECT id, nama, singkatan, institusi, created_at
		FROM organisasi WHERE id = $1
	`, orgID).Scan(&o.ID, &o.Nama, &o.Singkatan, &o.Institusi, &o.CreatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	return &o, err
}

func (r *PostgresRepo) GetUserRoleInOrg(ctx context.Context, orgID, userID string) (string, error) {
	var peran string
	err := r.pool.QueryRow(ctx, `
		SELECT peran FROM anggota_organisasi
		WHERE organisasi_id = $1 AND user_id = $2
	`, orgID, userID).Scan(&peran)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", nil
	}
	return peran, err
}

func (r *PostgresRepo) GetUserRoleForKegiatan(ctx context.Context, kegiatanID, userID string) (string, string, error) {
	var peran, orgID string
	err := r.pool.QueryRow(ctx, `
		SELECT ao.peran, k.organisasi_id
		FROM kegiatan k
		JOIN anggota_organisasi ao ON ao.organisasi_id = k.organisasi_id
		WHERE k.id = $1 AND ao.user_id = $2
	`, kegiatanID, userID).Scan(&peran, &orgID)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", "", nil
	}
	return peran, orgID, err
}

// ============================================================
// KEGIATAN & ATURAN BUKTI
// ============================================================

func (r *PostgresRepo) CreateKegiatan(ctx context.Context, k domain.Kegiatan) (*domain.Kegiatan, error) {
	if k.KuotaBukti <= 0 {
		k.KuotaBukti = 50
	}
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	var out domain.Kegiatan
	err = tx.QueryRow(ctx, `
		INSERT INTO kegiatan (
			organisasi_id, nama, deskripsi, tanggal_mulai, tanggal_selesai,
			pagu_dana, nama_ketua, nama_bendahara, nama_pembina, kuota_bukti, status, created_by
		)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'draft',$11)
		RETURNING id, organisasi_id, nama, deskripsi, tanggal_mulai::text, tanggal_selesai::text,
		          pagu_dana, nama_ketua, nama_bendahara, nama_pembina, kuota_bukti, status, created_by, created_at, updated_at
	`, k.OrganisasiID, k.Nama, k.Deskripsi, k.TanggalMulai, k.TanggalSelesai,
		k.PaguDana, k.NamaKetua, k.NamaBendahara, k.NamaPembina, k.KuotaBukti, k.CreatedBy).Scan(
		&out.ID, &out.OrganisasiID, &out.Nama, &out.Deskripsi, &out.TanggalMulai, &out.TanggalSelesai,
		&out.PaguDana, &out.NamaKetua, &out.NamaBendahara, &out.NamaPembina, &out.KuotaBukti, &out.Status,
		&out.CreatedBy, &out.CreatedAt, &out.UpdatedAt,
	)
	if err != nil {
		return nil, err
	}

	_, err = tx.Exec(ctx, `INSERT INTO aturan_bukti (kegiatan_id) VALUES ($1) ON CONFLICT DO NOTHING`, out.ID)
	if err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return &out, nil
}

func (r *PostgresRepo) ListKegiatanByUser(ctx context.Context, userID, orgID string) ([]domain.Kegiatan, error) {
	var rows pgx.Rows
	var err error
	if orgID != "" {
		rows, err = r.pool.Query(ctx, `
			SELECT k.id, k.organisasi_id, k.nama, k.deskripsi, k.tanggal_mulai::text, k.tanggal_selesai::text,
			       k.pagu_dana, k.nama_ketua, k.nama_bendahara, k.nama_pembina, k.kuota_bukti, k.status, k.created_by, k.created_at, k.updated_at
			FROM kegiatan k
			JOIN anggota_organisasi ao ON ao.organisasi_id = k.organisasi_id
			WHERE ao.user_id = $1 AND k.organisasi_id = $2
			ORDER BY k.created_at DESC
		`, userID, orgID)
	} else {
		rows, err = r.pool.Query(ctx, `
			SELECT k.id, k.organisasi_id, k.nama, k.deskripsi, k.tanggal_mulai::text, k.tanggal_selesai::text,
			       k.pagu_dana, k.nama_ketua, k.nama_bendahara, k.nama_pembina, k.kuota_bukti, k.status, k.created_by, k.created_at, k.updated_at
			FROM kegiatan k
			JOIN anggota_organisasi ao ON ao.organisasi_id = k.organisasi_id
			WHERE ao.user_id = $1
			ORDER BY k.created_at DESC
		`, userID)
	}
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]domain.Kegiatan, 0)
	for rows.Next() {
		var k domain.Kegiatan
		if err := rows.Scan(
			&k.ID, &k.OrganisasiID, &k.Nama, &k.Deskripsi, &k.TanggalMulai, &k.TanggalSelesai,
			&k.PaguDana, &k.NamaKetua, &k.NamaBendahara, &k.NamaPembina, &k.KuotaBukti, &k.Status,
			&k.CreatedBy, &k.CreatedAt, &k.UpdatedAt,
		); err != nil {
			return nil, err
		}
		out = append(out, k)
	}
	return out, rows.Err()
}

func (r *PostgresRepo) GetKegiatan(ctx context.Context, kegiatanID string) (*domain.Kegiatan, error) {
	var k domain.Kegiatan
	err := r.pool.QueryRow(ctx, `
		SELECT id, organisasi_id, nama, deskripsi, tanggal_mulai::text, tanggal_selesai::text,
		       pagu_dana, nama_ketua, nama_bendahara, nama_pembina, kuota_bukti, status, created_by, created_at, updated_at
		FROM kegiatan WHERE id = $1
	`, kegiatanID).Scan(
		&k.ID, &k.OrganisasiID, &k.Nama, &k.Deskripsi, &k.TanggalMulai, &k.TanggalSelesai,
		&k.PaguDana, &k.NamaKetua, &k.NamaBendahara, &k.NamaPembina, &k.KuotaBukti, &k.Status,
		&k.CreatedBy, &k.CreatedAt, &k.UpdatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	return &k, err
}

func (r *PostgresRepo) UpdateKegiatanStatus(ctx context.Context, kegiatanID, status string) error {
	_, err := r.pool.Exec(ctx, `UPDATE kegiatan SET status = $2 WHERE id = $1`, kegiatanID, status)
	return err
}

func (r *PostgresRepo) UpdateKegiatan(ctx context.Context, k domain.Kegiatan) (*domain.Kegiatan, error) {
	var out domain.Kegiatan
	err := r.pool.QueryRow(ctx, `
		UPDATE kegiatan
		SET nama = $2, deskripsi = $3, tanggal_mulai = $4, tanggal_selesai = $5,
		    pagu_dana = $6, nama_ketua = $7, nama_bendahara = $8, nama_pembina = $9, kuota_bukti = $10
		WHERE id = $1
		RETURNING id, organisasi_id, nama, deskripsi, tanggal_mulai::text, tanggal_selesai::text,
		          pagu_dana, nama_ketua, nama_bendahara, nama_pembina, kuota_bukti, status, created_by, created_at, updated_at
	`, k.ID, k.Nama, k.Deskripsi, k.TanggalMulai, k.TanggalSelesai,
		k.PaguDana, k.NamaKetua, k.NamaBendahara, k.NamaPembina, k.KuotaBukti).Scan(
		&out.ID, &out.OrganisasiID, &out.Nama, &out.Deskripsi, &out.TanggalMulai, &out.TanggalSelesai,
		&out.PaguDana, &out.NamaKetua, &out.NamaBendahara, &out.NamaPembina, &out.KuotaBukti, &out.Status,
		&out.CreatedBy, &out.CreatedAt, &out.UpdatedAt,
	)
	return &out, err
}

func (r *PostgresRepo) GetAturanBukti(ctx context.Context, kegiatanID string) (*domain.AturanBukti, error) {
	var a domain.AturanBukti
	err := r.pool.QueryRow(ctx, `
		SELECT kegiatan_id, toleransi_hari_pra, toleransi_hari_pasca,
		       ambang_wajib_stempel_ttd, ambang_wajib_rincian_qris,
		       toleransi_selisih_harga_persen::float8, maks_biaya_admin, perlu_periksa_ulang, updated_at
		FROM aturan_bukti WHERE kegiatan_id = $1
	`, kegiatanID).Scan(
		&a.KegiatanID, &a.ToleransiHariPra, &a.ToleransiHariPasca,
		&a.AmbangWajibStempelTTD, &a.AmbangWajibRincianQRIS,
		&a.ToleransiSelisihHargaPersen, &a.MaksBiayaAdmin, &a.PerluPeriksaUlang, &a.UpdatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	return &a, err
}

func (r *PostgresRepo) UpsertAturanBukti(ctx context.Context, a domain.AturanBukti) (*domain.AturanBukti, error) {
	var out domain.AturanBukti
	err := r.pool.QueryRow(ctx, `
		INSERT INTO aturan_bukti (
			kegiatan_id, toleransi_hari_pra, toleransi_hari_pasca,
			ambang_wajib_stempel_ttd, ambang_wajib_rincian_qris,
			toleransi_selisih_harga_persen, maks_biaya_admin, perlu_periksa_ulang
		)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
		ON CONFLICT (kegiatan_id) DO UPDATE SET
			toleransi_hari_pra = EXCLUDED.toleransi_hari_pra,
			toleransi_hari_pasca = EXCLUDED.toleransi_hari_pasca,
			ambang_wajib_stempel_ttd = EXCLUDED.ambang_wajib_stempel_ttd,
			ambang_wajib_rincian_qris = EXCLUDED.ambang_wajib_rincian_qris,
			toleransi_selisih_harga_persen = EXCLUDED.toleransi_selisih_harga_persen,
			maks_biaya_admin = EXCLUDED.maks_biaya_admin,
			perlu_periksa_ulang = EXCLUDED.perlu_periksa_ulang
		RETURNING kegiatan_id, toleransi_hari_pra, toleransi_hari_pasca,
		          ambang_wajib_stempel_ttd, ambang_wajib_rincian_qris,
		          toleransi_selisih_harga_persen::float8, maks_biaya_admin, perlu_periksa_ulang, updated_at
	`, a.KegiatanID, a.ToleransiHariPra, a.ToleransiHariPasca,
		a.AmbangWajibStempelTTD, a.AmbangWajibRincianQRIS,
		a.ToleransiSelisihHargaPersen, a.MaksBiayaAdmin, a.PerluPeriksaUlang).Scan(
		&out.KegiatanID, &out.ToleransiHariPra, &out.ToleransiHariPasca,
		&out.AmbangWajibStempelTTD, &out.AmbangWajibRincianQRIS,
		&out.ToleransiSelisihHargaPersen, &out.MaksBiayaAdmin, &out.PerluPeriksaUlang, &out.UpdatedAt,
	)
	return &out, err
}

func (r *PostgresRepo) ClearPerluPeriksaUlang(ctx context.Context, kegiatanID string) error {
	_, err := r.pool.Exec(ctx, `UPDATE aturan_bukti SET perlu_periksa_ulang = false WHERE kegiatan_id = $1`, kegiatanID)
	return err
}

// ============================================================
// POS RAB
// ============================================================

func (r *PostgresRepo) ListPosRABWithRealisasi(ctx context.Context, kegiatanID string) ([]domain.PosRAB, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT
			r.id, r.kegiatan_id, r.kode_pos, r.nama_pos, r.kategori,
			r.qty::float8, r.satuan, r.harga_satuan, r.total_anggaran,
			COALESCE(SUM(t.total_nominal) FILTER (WHERE t.status_gerbang_1 IN ('disetujui', 'dikoreksi')), 0)::BIGINT AS total_realisasi,
			(r.total_anggaran - COALESCE(SUM(t.total_nominal) FILTER (WHERE t.status_gerbang_1 IN ('disetujui', 'dikoreksi')), 0))::BIGINT AS sisa_pagu_pos,
			r.catatan, r.created_at
		FROM pos_rab r
		LEFT JOIN transaksi t ON t.pos_rab_id = r.id
		WHERE r.kegiatan_id = $1
		GROUP BY r.id
		ORDER BY r.kode_pos
	`, kegiatanID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]domain.PosRAB, 0)
	for rows.Next() {
		var p domain.PosRAB
		if err := rows.Scan(
			&p.ID, &p.KegiatanID, &p.KodePos, &p.NamaPos, &p.Kategori,
			&p.Qty, &p.Satuan, &p.HargaSatuan, &p.TotalAnggaran,
			&p.TotalRealisasi, &p.SisaPaguPos, &p.Catatan, &p.CreatedAt,
		); err != nil {
			return nil, err
		}
		out = append(out, p)
	}
	return out, rows.Err()
}

func (r *PostgresRepo) ReplacePosRABAtomic(ctx context.Context, kegiatanID string, items []domain.PosRAB) ([]domain.PosRAB, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	if _, err := tx.Exec(ctx, `DELETE FROM pos_rab WHERE kegiatan_id = $1`, kegiatanID); err != nil {
		return nil, err
	}
	out := make([]domain.PosRAB, 0, len(items))
	for _, it := range items {
		var p domain.PosRAB
		err := tx.QueryRow(ctx, `
			INSERT INTO pos_rab (kegiatan_id, kode_pos, nama_pos, kategori, qty, satuan, harga_satuan, catatan)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
			RETURNING id, kegiatan_id, kode_pos, nama_pos, kategori, qty::float8, satuan, harga_satuan, total_anggaran, catatan, created_at
		`, kegiatanID, it.KodePos, it.NamaPos, it.Kategori, it.Qty, it.Satuan, it.HargaSatuan, it.Catatan).Scan(
			&p.ID, &p.KegiatanID, &p.KodePos, &p.NamaPos, &p.Kategori,
			&p.Qty, &p.Satuan, &p.HargaSatuan, &p.TotalAnggaran, &p.Catatan, &p.CreatedAt,
		)
		if err != nil {
			return nil, err
		}
		p.SisaPaguPos = p.TotalAnggaran
		out = append(out, p)
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return out, nil
}

func (r *PostgresRepo) CreatePosRAB(ctx context.Context, it domain.PosRAB) (*domain.PosRAB, error) {
	var p domain.PosRAB
	err := r.pool.QueryRow(ctx, `
		INSERT INTO pos_rab (kegiatan_id, kode_pos, nama_pos, kategori, qty, satuan, harga_satuan, catatan)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
		RETURNING id, kegiatan_id, kode_pos, nama_pos, kategori, qty::float8, satuan, harga_satuan, total_anggaran, catatan, created_at
	`, it.KegiatanID, it.KodePos, it.NamaPos, it.Kategori, it.Qty, it.Satuan, it.HargaSatuan, it.Catatan).Scan(
		&p.ID, &p.KegiatanID, &p.KodePos, &p.NamaPos, &p.Kategori,
		&p.Qty, &p.Satuan, &p.HargaSatuan, &p.TotalAnggaran, &p.Catatan, &p.CreatedAt,
	)
	p.SisaPaguPos = p.TotalAnggaran
	return &p, err
}

func (r *PostgresRepo) UpdatePosRAB(ctx context.Context, it domain.PosRAB) (*domain.PosRAB, error) {
	var p domain.PosRAB
	err := r.pool.QueryRow(ctx, `
		UPDATE pos_rab
		SET kode_pos = $3, nama_pos = $4, kategori = $5, qty = $6, satuan = $7, harga_satuan = $8, catatan = $9
		WHERE id = $1 AND kegiatan_id = $2
		RETURNING id, kegiatan_id, kode_pos, nama_pos, kategori, qty::float8, satuan, harga_satuan, total_anggaran, catatan, created_at
	`, it.ID, it.KegiatanID, it.KodePos, it.NamaPos, it.Kategori, it.Qty, it.Satuan, it.HargaSatuan, it.Catatan).Scan(
		&p.ID, &p.KegiatanID, &p.KodePos, &p.NamaPos, &p.Kategori,
		&p.Qty, &p.Satuan, &p.HargaSatuan, &p.TotalAnggaran, &p.Catatan, &p.CreatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	return &p, err
}

func (r *PostgresRepo) DeletePosRAB(ctx context.Context, kegiatanID, posID string) (bool, error) {
	tag, err := r.pool.Exec(ctx, `DELETE FROM pos_rab WHERE id = $1 AND kegiatan_id = $2`, posID, kegiatanID)
	return tag.RowsAffected() > 0, err
}

// ============================================================
// BUKTI
// ============================================================

func (r *PostgresRepo) CountActiveBukti(ctx context.Context, kegiatanID string) (int, error) {
	var n int
	err := r.pool.QueryRow(ctx, `
		SELECT COUNT(*) FROM bukti
		WHERE kegiatan_id = $1 AND status_ekstraksi != 'rejected'
	`, kegiatanID).Scan(&n)
	return n, err
}

func (r *PostgresRepo) HasBuktiHash(ctx context.Context, kegiatanID, sha256Hex string) (bool, error) {
	var exists bool
	err := r.pool.QueryRow(ctx, `
		SELECT EXISTS(
			SELECT 1 FROM bukti
			WHERE kegiatan_id = $1 AND file_sha256 = $2 AND status_ekstraksi != 'rejected'
		)
	`, kegiatanID, sha256Hex).Scan(&exists)
	return exists, err
}

func (r *PostgresRepo) NextKodeBukti(ctx context.Context, kegiatanID string) (string, error) {
	var n int
	err := r.pool.QueryRow(ctx, `SELECT COUNT(*) FROM bukti WHERE kegiatan_id = $1`, kegiatanID).Scan(&n)
	if err != nil {
		return "", err
	}
	return fmt.Sprintf("BKT-%03d", n+1), nil
}

func (r *PostgresRepo) CreateBukti(ctx context.Context, b domain.Bukti) (*domain.Bukti, error) {
	var out domain.Bukti
	err := r.pool.QueryRow(ctx, `
		INSERT INTO bukti (
			kegiatan_id, kode_bukti, storage_path, nama_file_asli, mime_type, ukuran_byte,
			file_sha256, nama_panitia, kontak_wa, email_panitia, catatan_pengunggah,
			status_ekstraksi, kualitas_peringatan, is_duplikat_hash, uploaded_by
		)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'uploaded',$12,$13,$14)
		RETURNING id, kegiatan_id, kode_bukti, storage_path, nama_file_asli, mime_type, ukuran_byte,
		          file_sha256, nama_panitia, kontak_wa, email_panitia, catatan_pengunggah,
		          status_ekstraksi, raw_ocr_json, kualitas_peringatan, is_duplikat_hash, uploaded_by, created_at
	`, b.KegiatanID, b.KodeBukti, b.StoragePath, b.NamaFileAsli, b.MimeType, b.UkuranByte,
		b.FileSHA256, b.NamaPanitia, b.KontakWA, b.EmailPanitia, b.CatatanPengunggah,
		b.KualitasPeringatan, b.IsDuplikatHash, b.UploadedBy).Scan(
		&out.ID, &out.KegiatanID, &out.KodeBukti, &out.StoragePath, &out.NamaFileAsli, &out.MimeType, &out.UkuranByte,
		&out.FileSHA256, &out.NamaPanitia, &out.KontakWA, &out.EmailPanitia, &out.CatatanPengunggah,
		&out.StatusEkstraksi, &out.RawOCRJSON, &out.KualitasPeringatan, &out.IsDuplikatHash, &out.UploadedBy, &out.CreatedAt,
	)
	return &out, err
}

func (r *PostgresRepo) ListBukti(ctx context.Context, kegiatanID string) ([]domain.Bukti, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT id, kegiatan_id, kode_bukti, storage_path, nama_file_asli, mime_type, ukuran_byte,
		       file_sha256, nama_panitia, kontak_wa, email_panitia, catatan_pengunggah,
		       status_ekstraksi, raw_ocr_json, kualitas_peringatan, is_duplikat_hash, uploaded_by, created_at
		FROM bukti WHERE kegiatan_id = $1 ORDER BY kode_bukti ASC
	`, kegiatanID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]domain.Bukti, 0)
	for rows.Next() {
		var b domain.Bukti
		if err := rows.Scan(
			&b.ID, &b.KegiatanID, &b.KodeBukti, &b.StoragePath, &b.NamaFileAsli, &b.MimeType, &b.UkuranByte,
			&b.FileSHA256, &b.NamaPanitia, &b.KontakWA, &b.EmailPanitia, &b.CatatanPengunggah,
			&b.StatusEkstraksi, &b.RawOCRJSON, &b.KualitasPeringatan, &b.IsDuplikatHash, &b.UploadedBy, &b.CreatedAt,
		); err != nil {
			return nil, err
		}
		out = append(out, b)
	}
	return out, rows.Err()
}

func (r *PostgresRepo) GetBukti(ctx context.Context, kegiatanID, buktiID string) (*domain.Bukti, error) {
	var b domain.Bukti
	err := r.pool.QueryRow(ctx, `
		SELECT id, kegiatan_id, kode_bukti, storage_path, nama_file_asli, mime_type, ukuran_byte,
		       file_sha256, nama_panitia, kontak_wa, email_panitia, catatan_pengunggah,
		       status_ekstraksi, raw_ocr_json, kualitas_peringatan, is_duplikat_hash, uploaded_by, created_at
		FROM bukti WHERE id = $1 AND kegiatan_id = $2
	`, buktiID, kegiatanID).Scan(
		&b.ID, &b.KegiatanID, &b.KodeBukti, &b.StoragePath, &b.NamaFileAsli, &b.MimeType, &b.UkuranByte,
		&b.FileSHA256, &b.NamaPanitia, &b.KontakWA, &b.EmailPanitia, &b.CatatanPengunggah,
		&b.StatusEkstraksi, &b.RawOCRJSON, &b.KualitasPeringatan, &b.IsDuplikatHash, &b.UploadedBy, &b.CreatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	return &b, err
}

func (r *PostgresRepo) UpdateBuktiExtraction(ctx context.Context, buktiID, status string, rawOCR json.RawMessage) error {
	_, err := r.pool.Exec(ctx, `
		UPDATE bukti SET status_ekstraksi = $2, raw_ocr_json = COALESCE($3, raw_ocr_json)
		WHERE id = $1
	`, buktiID, status, rawOCR)
	return err
}

func (r *PostgresRepo) DeleteBukti(ctx context.Context, kegiatanID, buktiID string) (*domain.Bukti, error) {
	b, err := r.GetBukti(ctx, kegiatanID, buktiID)
	if err != nil || b == nil {
		return b, err
	}
	_, err = r.pool.Exec(ctx, `DELETE FROM bukti WHERE id = $1 AND kegiatan_id = $2`, buktiID, kegiatanID)
	return b, err
}

// ============================================================
// TRANSAKSI
// ============================================================

func (r *PostgresRepo) CreateTransaksi(ctx context.Context, t domain.Transaksi) (*domain.Transaksi, error) {
	itemsJSON, _ := json.Marshal(t.LineItems)
	if len(t.LineItems) == 0 {
		itemsJSON = []byte("[]")
	}
	confJSON, _ := json.Marshal(t.Confidence)
	if t.StatusGerbang1 == "" {
		t.StatusGerbang1 = domain.G1Menunggu
	}
	if t.StatusCocokRAB == "" {
		t.StatusCocokRAB = domain.CocokBelum
	}
	if t.Qty <= 0 {
		t.Qty = 1
	}
	if t.Satuan == "" {
		t.Satuan = "paket"
	}
	if !domain.ValidKategori[t.Kategori] {
		t.Kategori = "lainnya"
	}
	if !domain.ValidMetodePembayaran[t.MetodePembayaran] {
		t.MetodePembayaran = "lainnya"
	}

	var out domain.Transaksi
	var rawItems, rawConf []byte
	err := r.pool.QueryRow(ctx, `
		INSERT INTO transaksi (
			kegiatan_id, bukti_id, pos_rab_id, tanggal_transaksi, nama_merchant, uraian,
			kategori, metode_pembayaran, qty, satuan, harga_satuan, pajak, biaya_admin, diskon,
			total_nominal, line_items_json, ada_stempel_atau_ttd, kelengkapan_rincian_item,
			confidence_json, selisih_aritmetika, status_gerbang_1, status_cocok_rab,
			selisih_harga_satuan, skor_cocok_rab, alasan_cocok_rab, catatan_bendahara
		)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26)
		RETURNING id, kegiatan_id, bukti_id, pos_rab_id, tanggal_transaksi::text, nama_merchant, uraian,
		          kategori, metode_pembayaran, qty::float8, satuan, harga_satuan, pajak, biaya_admin, diskon,
		          total_nominal, line_items_json, ada_stempel_atau_ttd, kelengkapan_rincian_item,
		          confidence_json, selisih_aritmetika, status_gerbang_1, status_cocok_rab,
		          selisih_harga_satuan, skor_cocok_rab::float8, alasan_cocok_rab, catatan_bendahara, created_at, updated_at
	`, t.KegiatanID, t.BuktiID, t.PosRABID, t.TanggalTransaksi, t.NamaMerchant, t.Uraian,
		t.Kategori, t.MetodePembayaran, t.Qty, t.Satuan, t.HargaSatuan, t.Pajak, t.BiayaAdmin, t.Diskon,
		t.TotalNominal, itemsJSON, t.AdaStempelAtauTTD, t.KelengkapanRincianItem,
		confJSON, t.SelisihAritmetika, t.StatusGerbang1, t.StatusCocokRAB,
		t.SelisihHargaSatuan, t.SkorCocokRAB, t.AlasanCocokRAB, t.CatatanBendahara).Scan(
		&out.ID, &out.KegiatanID, &out.BuktiID, &out.PosRABID, &out.TanggalTransaksi, &out.NamaMerchant, &out.Uraian,
		&out.Kategori, &out.MetodePembayaran, &out.Qty, &out.Satuan, &out.HargaSatuan, &out.Pajak, &out.BiayaAdmin, &out.Diskon,
		&out.TotalNominal, &rawItems, &out.AdaStempelAtauTTD, &out.KelengkapanRincianItem,
		&rawConf, &out.SelisihAritmetika, &out.StatusGerbang1, &out.StatusCocokRAB,
		&out.SelisihHargaSatuan, &out.SkorCocokRAB, &out.AlasanCocokRAB, &out.CatatanBendahara, &out.CreatedAt, &out.UpdatedAt,
	)
	if err != nil {
		return nil, err
	}
	_ = json.Unmarshal(rawItems, &out.LineItems)
	_ = json.Unmarshal(rawConf, &out.Confidence)
	return &out, nil
}

func (r *PostgresRepo) ListTransaksi(ctx context.Context, kegiatanID string) ([]domain.Transaksi, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT t.id, t.kegiatan_id, t.bukti_id, b.kode_bukti, t.pos_rab_id, pr.kode_pos,
		       t.tanggal_transaksi::text, t.nama_merchant, t.uraian,
		       t.kategori, t.metode_pembayaran, t.qty::float8, t.satuan, t.harga_satuan,
		       t.pajak, t.biaya_admin, t.diskon, t.total_nominal, t.line_items_json,
		       t.ada_stempel_atau_ttd, t.kelengkapan_rincian_item, t.confidence_json,
		       t.selisih_aritmetika, b.is_duplikat_hash, t.status_gerbang_1, t.status_cocok_rab,
		       t.selisih_harga_satuan, t.skor_cocok_rab::float8, t.alasan_cocok_rab, t.catatan_bendahara,
		       t.created_at, t.updated_at
		FROM transaksi t
		JOIN bukti b ON b.id = t.bukti_id
		LEFT JOIN pos_rab pr ON pr.id = t.pos_rab_id
		WHERE t.kegiatan_id = $1
		ORDER BY b.kode_bukti ASC, t.created_at ASC
	`, kegiatanID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]domain.Transaksi, 0)
	for rows.Next() {
		var t domain.Transaksi
		var rawItems, rawConf []byte
		if err := rows.Scan(
			&t.ID, &t.KegiatanID, &t.BuktiID, &t.KodeBukti, &t.PosRABID, &t.KodePos,
			&t.TanggalTransaksi, &t.NamaMerchant, &t.Uraian,
			&t.Kategori, &t.MetodePembayaran, &t.Qty, &t.Satuan, &t.HargaSatuan,
			&t.Pajak, &t.BiayaAdmin, &t.Diskon, &t.TotalNominal, &rawItems,
			&t.AdaStempelAtauTTD, &t.KelengkapanRincianItem, &rawConf,
			&t.SelisihAritmetika, &t.IsDuplikatHash, &t.StatusGerbang1, &t.StatusCocokRAB,
			&t.SelisihHargaSatuan, &t.SkorCocokRAB, &t.AlasanCocokRAB, &t.CatatanBendahara,
			&t.CreatedAt, &t.UpdatedAt,
		); err != nil {
			return nil, err
		}
		_ = json.Unmarshal(rawItems, &t.LineItems)
		_ = json.Unmarshal(rawConf, &t.Confidence)
		out = append(out, t)
	}
	return out, rows.Err()
}

func (r *PostgresRepo) GetTransaksi(ctx context.Context, kegiatanID, txID string) (*domain.Transaksi, error) {
	list, err := r.ListTransaksi(ctx, kegiatanID)
	if err != nil {
		return nil, err
	}
	for i := range list {
		if list[i].ID == txID {
			return &list[i], nil
		}
	}
	return nil, nil
}

func (r *PostgresRepo) UpdateTransaksi(ctx context.Context, t domain.Transaksi) (*domain.Transaksi, error) {
	itemsJSON, _ := json.Marshal(t.LineItems)
	if len(t.LineItems) == 0 {
		itemsJSON = []byte("[]")
	}
	_, err := r.pool.Exec(ctx, `
		UPDATE transaksi
		SET pos_rab_id = $3, tanggal_transaksi = $4, nama_merchant = $5, uraian = $6,
		    kategori = $7, metode_pembayaran = $8, qty = $9, satuan = $10, harga_satuan = $11,
		    pajak = $12, biaya_admin = $13, diskon = $14, total_nominal = $15, line_items_json = $16,
		    ada_stempel_atau_ttd = $17, kelengkapan_rincian_item = $18, selisih_aritmetika = $19,
		    status_gerbang_1 = $20, status_cocok_rab = $21, selisih_harga_satuan = $22,
		    skor_cocok_rab = $23, alasan_cocok_rab = $24, catatan_bendahara = $25
		WHERE id = $1 AND kegiatan_id = $2
	`, t.ID, t.KegiatanID, t.PosRABID, t.TanggalTransaksi, t.NamaMerchant, t.Uraian,
		t.Kategori, t.MetodePembayaran, t.Qty, t.Satuan, t.HargaSatuan,
		t.Pajak, t.BiayaAdmin, t.Diskon, t.TotalNominal, itemsJSON,
		t.AdaStempelAtauTTD, t.KelengkapanRincianItem, t.SelisihAritmetika,
		t.StatusGerbang1, t.StatusCocokRAB, t.SelisihHargaSatuan,
		t.SkorCocokRAB, t.AlasanCocokRAB, t.CatatanBendahara)
	if err != nil {
		return nil, err
	}
	return r.GetTransaksi(ctx, t.KegiatanID, t.ID)
}

func (r *PostgresRepo) DeleteTransaksi(ctx context.Context, kegiatanID, txID string) error {
	_, err := r.pool.Exec(ctx, `DELETE FROM transaksi WHERE id = $1 AND kegiatan_id = $2`, txID, kegiatanID)
	return err
}

func (r *PostgresRepo) CountGate1Blockers(ctx context.Context, kegiatanID string) (int, int, error) {
	var unextractedBukti, pendingTx int
	err := r.pool.QueryRow(ctx, `
		SELECT
			(SELECT COUNT(*) FROM bukti b
			 WHERE b.kegiatan_id = $1
			   AND b.status_ekstraksi IN ('uploaded', 'processing', 'failed')
			   AND NOT EXISTS (SELECT 1 FROM transaksi t WHERE t.bukti_id = b.id)),
			(SELECT COUNT(*) FROM transaksi t
			 WHERE t.kegiatan_id = $1 AND t.status_gerbang_1 = 'menunggu')
	`, kegiatanID).Scan(&unextractedBukti, &pendingTx)
	return unextractedBukti, pendingTx, err
}

func (r *PostgresRepo) CountGate2Blockers(ctx context.Context, kegiatanID string) (int, int, error) {
	var kritisMenunggu, rabAmbigu int
	err := r.pool.QueryRow(ctx, `
		SELECT
			(SELECT COUNT(*) FROM temuan
			 WHERE kegiatan_id = $1 AND keparahan = 'kritis' AND status_gerbang_2 = 'menunggu'),
			(SELECT COUNT(*) FROM transaksi
			 WHERE kegiatan_id = $1 AND status_gerbang_1 IN ('disetujui','dikoreksi') AND status_cocok_rab = 'ambigu')
	`, kegiatanID).Scan(&kritisMenunggu, &rabAmbigu)
	return kritisMenunggu, rabAmbigu, err
}

// ============================================================
// TEMUAN & KLARIFIKASI
// ============================================================

func (r *PostgresRepo) ListTemuan(ctx context.Context, kegiatanID string) ([]domain.Temuan, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT tm.id, tm.kegiatan_id, tm.transaksi_id, b.kode_bukti, tm.kode_aturan, tm.keparahan,
		       tm.penjelasan, tm.saran_tindak_lanjut, tm.perlu_klarifikasi, tm.status_gerbang_2,
		       tm.alasan_keputusan, tm.decided_by, tm.decided_at, tm.created_at
		FROM temuan tm
		JOIN transaksi tx ON tx.id = tm.transaksi_id
		JOIN bukti b ON b.id = tx.bukti_id
		WHERE tm.kegiatan_id = $1
		ORDER BY CASE tm.keparahan WHEN 'kritis' THEN 1 WHEN 'peringatan' THEN 2 ELSE 3 END, tm.created_at ASC
	`, kegiatanID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]domain.Temuan, 0)
	for rows.Next() {
		var tm domain.Temuan
		if err := rows.Scan(
			&tm.ID, &tm.KegiatanID, &tm.TransaksiID, &tm.KodeBukti, &tm.KodeAturan, &tm.Keparahan,
			&tm.Penjelasan, &tm.SaranTindakLanjut, &tm.PerluKlarifikasi, &tm.StatusGerbang2,
			&tm.AlasanKeputusan, &tm.DecidedBy, &tm.DecidedAt, &tm.CreatedAt,
		); err != nil {
			return nil, err
		}
		out = append(out, tm)
	}
	return out, rows.Err()
}

func (r *PostgresRepo) CreateTemuan(ctx context.Context, tm domain.Temuan) (*domain.Temuan, error) {
	var out domain.Temuan
	err := r.pool.QueryRow(ctx, `
		INSERT INTO temuan (kegiatan_id, transaksi_id, kode_aturan, keparahan, penjelasan, saran_tindak_lanjut, perlu_klarifikasi, status_gerbang_2)
		VALUES ($1,$2,$3,$4,$5,$6,$7,'menunggu')
		RETURNING id, kegiatan_id, transaksi_id, kode_aturan, keparahan, penjelasan, saran_tindak_lanjut,
		          perlu_klarifikasi, status_gerbang_2, alasan_keputusan, decided_by, decided_at, created_at
	`, tm.KegiatanID, tm.TransaksiID, tm.KodeAturan, tm.Keparahan, tm.Penjelasan, tm.SaranTindakLanjut, tm.PerluKlarifikasi).Scan(
		&out.ID, &out.KegiatanID, &out.TransaksiID, &out.KodeAturan, &out.Keparahan,
		&out.Penjelasan, &out.SaranTindakLanjut, &out.PerluKlarifikasi, &out.StatusGerbang2,
		&out.AlasanKeputusan, &out.DecidedBy, &out.DecidedAt, &out.CreatedAt,
	)
	return &out, err
}

func (r *PostgresRepo) DecideTemuan(ctx context.Context, kegiatanID, temuanID, status string, alasan *string, userID string) (*domain.Temuan, error) {
	var out domain.Temuan
	err := r.pool.QueryRow(ctx, `
		UPDATE temuan
		SET status_gerbang_2 = $3, alasan_keputusan = $4, decided_by = $5, decided_at = now()
		WHERE id = $1 AND kegiatan_id = $2
		RETURNING id, kegiatan_id, transaksi_id, kode_aturan, keparahan, penjelasan, saran_tindak_lanjut,
		          perlu_klarifikasi, status_gerbang_2, alasan_keputusan, decided_by, decided_at, created_at
	`, temuanID, kegiatanID, status, alasan, userID).Scan(
		&out.ID, &out.KegiatanID, &out.TransaksiID, &out.KodeAturan, &out.Keparahan,
		&out.Penjelasan, &out.SaranTindakLanjut, &out.PerluKlarifikasi, &out.StatusGerbang2,
		&out.AlasanKeputusan, &out.DecidedBy, &out.DecidedAt, &out.CreatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	return &out, err
}

func (r *PostgresRepo) MarkTemuanResolved(ctx context.Context, temuanIDs []string) error {
	for _, id := range temuanIDs {
		if _, err := r.pool.Exec(ctx, `UPDATE temuan SET status_gerbang_2 = 'dikoreksi' WHERE id = $1`, id); err != nil {
			return err
		}
	}
	return nil
}

func (r *PostgresRepo) UpsertKlarifikasi(ctx context.Context, kl domain.Klarifikasi) (*domain.Klarifikasi, error) {
	buktiJSON, _ := json.Marshal(kl.BuktiTambahanDiminta)
	if len(kl.BuktiTambahanDiminta) == 0 {
		buktiJSON = []byte("[]")
	}
	var out domain.Klarifikasi
	var rawBukti []byte
	err := r.pool.QueryRow(ctx, `
		INSERT INTO klarifikasi (kegiatan_id, temuan_id, subjek_email, draf_pesan, bukti_tambahan_diminta, status)
		VALUES ($1,$2,$3,$4,$5,'draft_terkunci')
		RETURNING id, kegiatan_id, temuan_id, subjek_email, draf_pesan, bukti_tambahan_diminta,
		          status, sent_channel, sent_at, catatan_balasan, created_at, updated_at
	`, kl.KegiatanID, kl.TemuanID, kl.SubjekEmail, kl.DrafPesan, buktiJSON).Scan(
		&out.ID, &out.KegiatanID, &out.TemuanID, &out.SubjekEmail, &out.DrafPesan, &rawBukti,
		&out.Status, &out.SentChannel, &out.SentAt, &out.CatatanBalasan, &out.CreatedAt, &out.UpdatedAt,
	)
	_ = json.Unmarshal(rawBukti, &out.BuktiTambahanDiminta)
	return &out, err
}

func (r *PostgresRepo) ListKlarifikasi(ctx context.Context, kegiatanID string) ([]domain.Klarifikasi, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT kl.id, kl.kegiatan_id, kl.temuan_id, kl.subjek_email, kl.draf_pesan, kl.bukti_tambahan_diminta,
		       kl.status, kl.sent_channel, kl.sent_at, kl.catatan_balasan,
		       b.kontak_wa, b.email_panitia, b.nama_panitia, kl.created_at, kl.updated_at
		FROM klarifikasi kl
		JOIN temuan tm ON tm.id = kl.temuan_id
		JOIN transaksi tx ON tx.id = tm.transaksi_id
		JOIN bukti b ON b.id = tx.bukti_id
		WHERE kl.kegiatan_id = $1
		ORDER BY kl.created_at ASC
	`, kegiatanID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]domain.Klarifikasi, 0)
	for rows.Next() {
		var kl domain.Klarifikasi
		var rawBukti []byte
		if err := rows.Scan(
			&kl.ID, &kl.KegiatanID, &kl.TemuanID, &kl.SubjekEmail, &kl.DrafPesan, &rawBukti,
			&kl.Status, &kl.SentChannel, &kl.SentAt, &kl.CatatanBalasan,
			&kl.KontakWA, &kl.EmailPanitia, &kl.NamaPanitia, &kl.CreatedAt, &kl.UpdatedAt,
		); err != nil {
			return nil, err
		}
		_ = json.Unmarshal(rawBukti, &kl.BuktiTambahanDiminta)
		out = append(out, kl)
	}
	return out, rows.Err()
}

func (r *PostgresRepo) UnlockKlarifikasiForKegiatan(ctx context.Context, kegiatanID string) error {
	_, err := r.pool.Exec(ctx, `
		UPDATE klarifikasi kl
		SET status = 'siap_kirim'
		FROM temuan tm
		WHERE kl.temuan_id = tm.id
		  AND kl.kegiatan_id = $1
		  AND kl.status = 'draft_terkunci'
		  AND tm.status_gerbang_2 = 'diterima'
	`, kegiatanID)
	return err
}

func (r *PostgresRepo) UpdateKlarifikasiStatus(ctx context.Context, kegiatanID, klarifikasiID, status string, channel, catatan *string) (*domain.Klarifikasi, error) {
	var sentAt *time.Time
	if status == domain.KlarifikasiTerkirim {
		now := time.Now()
		sentAt = &now
	}
	var out domain.Klarifikasi
	var rawBukti []byte
	err := r.pool.QueryRow(ctx, `
		UPDATE klarifikasi
		SET status = $3, sent_channel = COALESCE($4, sent_channel), sent_at = COALESCE($5, sent_at), catatan_balasan = COALESCE($6, catatan_balasan)
		WHERE id = $1 AND kegiatan_id = $2
		RETURNING id, kegiatan_id, temuan_id, subjek_email, draf_pesan, bukti_tambahan_diminta,
		          status, sent_channel, sent_at, catatan_balasan, created_at, updated_at
	`, klarifikasiID, kegiatanID, status, channel, sentAt, catatan).Scan(
		&out.ID, &out.KegiatanID, &out.TemuanID, &out.SubjekEmail, &out.DrafPesan, &rawBukti,
		&out.Status, &out.SentChannel, &out.SentAt, &out.CatatanBalasan, &out.CreatedAt, &out.UpdatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	_ = json.Unmarshal(rawBukti, &out.BuktiTambahanDiminta)
	return &out, err
}

// ============================================================
// SESI AGEN, EKSEKUSI TOOL, DOKUMEN, JEJAK AUDIT
// ============================================================

func (r *PostgresRepo) CreateSesiAgen(ctx context.Context, s domain.SesiAgen) (*domain.SesiAgen, error) {
	var out domain.SesiAgen
	err := r.pool.QueryRow(ctx, `
		INSERT INTO sesi_agen (kegiatan_id, instruksi_pengguna, idempotency_key, status, tahap_aktif, progres_selesai, progres_total, started_by)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
		RETURNING id, kegiatan_id, instruksi_pengguna, idempotency_key, status, tahap_aktif,
		          progres_selesai, progres_total, error_message, started_by, created_at, updated_at
	`, s.KegiatanID, s.InstruksiPengguna, s.IdempotencyKey, s.Status, s.TahapAktif, s.ProgresSelesai, s.ProgresTotal, s.StartedBy).Scan(
		&out.ID, &out.KegiatanID, &out.InstruksiPengguna, &out.IdempotencyKey, &out.Status, &out.TahapAktif,
		&out.ProgresSelesai, &out.ProgresTotal, &out.ErrorMessage, &out.StartedBy, &out.CreatedAt, &out.UpdatedAt,
	)
	return &out, err
}

func (r *PostgresRepo) GetSesiAgenByIdempotency(ctx context.Context, key string) (*domain.SesiAgen, error) {
	var out domain.SesiAgen
	err := r.pool.QueryRow(ctx, `
		SELECT id, kegiatan_id, instruksi_pengguna, idempotency_key, status, tahap_aktif,
		       progres_selesai, progres_total, error_message, started_by, created_at, updated_at
		FROM sesi_agen WHERE idempotency_key = $1
	`, key).Scan(
		&out.ID, &out.KegiatanID, &out.InstruksiPengguna, &out.IdempotencyKey, &out.Status, &out.TahapAktif,
		&out.ProgresSelesai, &out.ProgresTotal, &out.ErrorMessage, &out.StartedBy, &out.CreatedAt, &out.UpdatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	return &out, err
}

func (r *PostgresRepo) GetSesiAgen(ctx context.Context, runID string) (*domain.SesiAgen, error) {
	var out domain.SesiAgen
	err := r.pool.QueryRow(ctx, `
		SELECT id, kegiatan_id, instruksi_pengguna, idempotency_key, status, tahap_aktif,
		       progres_selesai, progres_total, error_message, started_by, created_at, updated_at
		FROM sesi_agen WHERE id = $1
	`, runID).Scan(
		&out.ID, &out.KegiatanID, &out.InstruksiPengguna, &out.IdempotencyKey, &out.Status, &out.TahapAktif,
		&out.ProgresSelesai, &out.ProgresTotal, &out.ErrorMessage, &out.StartedBy, &out.CreatedAt, &out.UpdatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	return &out, err
}

func (r *PostgresRepo) UpdateSesiAgenProgress(ctx context.Context, runID, status, tahap string, selesai, total int, errMsg *string) error {
	_, err := r.pool.Exec(ctx, `
		UPDATE sesi_agen
		SET status = $2, tahap_aktif = $3, progres_selesai = $4, progres_total = $5, error_message = $6
		WHERE id = $1
	`, runID, status, tahap, selesai, total, errMsg)
	return err
}

func (r *PostgresRepo) MarkStuckSessionsQueued(ctx context.Context, olderThan time.Duration) ([]domain.SesiAgen, error) {
	cutoff := time.Now().Add(-olderThan)
	rows, err := r.pool.Query(ctx, `
		UPDATE sesi_agen
		SET status = 'queued'
		WHERE status = 'running' AND updated_at < $1
		RETURNING id, kegiatan_id, instruksi_pengguna, idempotency_key, status, tahap_aktif,
		          progres_selesai, progres_total, error_message, started_by, created_at, updated_at
	`, cutoff)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.SesiAgen, 0)
	for rows.Next() {
		var s domain.SesiAgen
		if err := rows.Scan(
			&s.ID, &s.KegiatanID, &s.InstruksiPengguna, &s.IdempotencyKey, &s.Status, &s.TahapAktif,
			&s.ProgresSelesai, &s.ProgresTotal, &s.ErrorMessage, &s.StartedBy, &s.CreatedAt, &s.UpdatedAt,
		); err != nil {
			return nil, err
		}
		out = append(out, s)
	}
	return out, rows.Err()
}

func (r *PostgresRepo) CreateEksekusiTool(ctx context.Context, e domain.EksekusiTool) (*domain.EksekusiTool, error) {
	var out domain.EksekusiTool
	err := r.pool.QueryRow(ctx, `
		INSERT INTO eksekusi_tool (sesi_agen_id, kegiatan_id, nama_tool, provider_model, status, durasi_ms, input_ringkas, output_ringkas, error_detail)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
		RETURNING id, sesi_agen_id, kegiatan_id, nama_tool, provider_model, status, durasi_ms, input_ringkas, output_ringkas, error_detail, created_at
	`, e.SesiAgenID, e.KegiatanID, e.NamaTool, e.ProviderModel, e.Status, e.DurasiMs, e.InputRingkas, e.OutputRingkas, e.ErrorDetail).Scan(
		&out.ID, &out.SesiAgenID, &out.KegiatanID, &out.NamaTool, &out.ProviderModel,
		&out.Status, &out.DurasiMs, &out.InputRingkas, &out.OutputRingkas, &out.ErrorDetail, &out.CreatedAt,
	)
	return &out, err
}

func (r *PostgresRepo) ListEksekusiToolBySesi(ctx context.Context, runID string) ([]domain.EksekusiTool, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT id, sesi_agen_id, kegiatan_id, nama_tool, provider_model, status, durasi_ms, input_ringkas, output_ringkas, error_detail, created_at
		FROM eksekusi_tool WHERE sesi_agen_id = $1 ORDER BY created_at ASC
	`, runID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.EksekusiTool, 0)
	for rows.Next() {
		var e domain.EksekusiTool
		if err := rows.Scan(
			&e.ID, &e.SesiAgenID, &e.KegiatanID, &e.NamaTool, &e.ProviderModel,
			&e.Status, &e.DurasiMs, &e.InputRingkas, &e.OutputRingkas, &e.ErrorDetail, &e.CreatedAt,
		); err != nil {
			return nil, err
		}
		out = append(out, e)
	}
	return out, rows.Err()
}

func (r *PostgresRepo) NextDokumenVersi(ctx context.Context, kegiatanID, jenis string) (int, error) {
	var maxV int
	err := r.pool.QueryRow(ctx, `SELECT COALESCE(MAX(versi), 0) FROM dokumen WHERE kegiatan_id = $1 AND jenis = $2`, kegiatanID, jenis).Scan(&maxV)
	return maxV + 1, err
}

func (r *PostgresRepo) SupersedeDraftDokumen(ctx context.Context, kegiatanID, jenis string) error {
	_, err := r.pool.Exec(ctx, `UPDATE dokumen SET status = 'superseded' WHERE kegiatan_id = $1 AND jenis = $2 AND status = 'draft'`, kegiatanID, jenis)
	return err
}

func (r *PostgresRepo) CreateDokumen(ctx context.Context, d domain.Dokumen) (*domain.Dokumen, error) {
	var out domain.Dokumen
	err := r.pool.QueryRow(ctx, `
		INSERT INTO dokumen (kegiatan_id, jenis, versi, status, storage_path, ukuran_byte, catatan_revisi, checksum_sha256)
		VALUES ($1,$2,$3,'draft',$4,$5,$6,$7)
		RETURNING id, kegiatan_id, jenis, versi, status, storage_path, ukuran_byte, catatan_revisi, checksum_sha256, approved_by, approved_at, created_at
	`, d.KegiatanID, d.Jenis, d.Versi, d.StoragePath, d.UkuranByte, d.CatatanRevisi, d.ChecksumSHA256).Scan(
		&out.ID, &out.KegiatanID, &out.Jenis, &out.Versi, &out.Status, &out.StoragePath,
		&out.UkuranByte, &out.CatatanRevisi, &out.ChecksumSHA256, &out.ApprovedBy, &out.ApprovedAt, &out.CreatedAt,
	)
	return &out, err
}

func (r *PostgresRepo) ListDokumen(ctx context.Context, kegiatanID string) ([]domain.Dokumen, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT id, kegiatan_id, jenis, versi, status, storage_path, ukuran_byte, catatan_revisi, checksum_sha256, approved_by, approved_at, created_at
		FROM dokumen WHERE kegiatan_id = $1 ORDER BY versi DESC, jenis ASC
	`, kegiatanID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.Dokumen, 0)
	for rows.Next() {
		var d domain.Dokumen
		if err := rows.Scan(
			&d.ID, &d.KegiatanID, &d.Jenis, &d.Versi, &d.Status, &d.StoragePath,
			&d.UkuranByte, &d.CatatanRevisi, &d.ChecksumSHA256, &d.ApprovedBy, &d.ApprovedAt, &d.CreatedAt,
		); err != nil {
			return nil, err
		}
		out = append(out, d)
	}
	return out, rows.Err()
}

func (r *PostgresRepo) GetDokumen(ctx context.Context, kegiatanID, docID string) (*domain.Dokumen, error) {
	var d domain.Dokumen
	err := r.pool.QueryRow(ctx, `
		SELECT id, kegiatan_id, jenis, versi, status, storage_path, ukuran_byte, catatan_revisi, checksum_sha256, approved_by, approved_at, created_at
		FROM dokumen WHERE id = $1 AND kegiatan_id = $2
	`, docID, kegiatanID).Scan(
		&d.ID, &d.KegiatanID, &d.Jenis, &d.Versi, &d.Status, &d.StoragePath,
		&d.UkuranByte, &d.CatatanRevisi, &d.ChecksumSHA256, &d.ApprovedBy, &d.ApprovedAt, &d.CreatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	return &d, err
}

func (r *PostgresRepo) FinalizeDokumen(ctx context.Context, kegiatanID, userID string) (int64, error) {
	tag, err := r.pool.Exec(ctx, `
		UPDATE dokumen
		SET status = 'final', approved_by = $2, approved_at = now()
		WHERE kegiatan_id = $1 AND status = 'draft'
	`, kegiatanID, userID)
	return tag.RowsAffected(), err
}

// AppendAuditLog menulis ke jejak_audit secara append-only (SEC-14). Tidak ada fungsi UPDATE/DELETE.
func (r *PostgresRepo) AppendAuditLog(ctx context.Context, a domain.JejakAudit) error {
	_, err := r.pool.Exec(ctx, `
		INSERT INTO jejak_audit (kegiatan_id, aktor_tipe, aktor_id, aktor_label, kategori, aksi, ringkasan, payload_diff)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
	`, a.KegiatanID, a.AktorTipe, a.AktorID, a.AktorLabel, a.Kategori, a.Aksi, a.Ringkasan, a.PayloadDiff)
	return err
}

func (r *PostgresRepo) ListAuditLogs(ctx context.Context, kegiatanID, aktorTipe, kategori, search string) ([]domain.JejakAudit, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT id, kegiatan_id, aktor_tipe, aktor_id, aktor_label, kategori, aksi, ringkasan, payload_diff, created_at
		FROM jejak_audit
		WHERE kegiatan_id = $1
		  AND ($2 = '' OR aktor_tipe = $2)
		  AND ($3 = '' OR kategori = $3)
		  AND ($4 = '' OR ringkasan ILIKE '%' || $4 || '%' OR aksi ILIKE '%' || $4 || '%')
		ORDER BY created_at DESC
	`, kegiatanID, aktorTipe, kategori, search)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.JejakAudit, 0)
	for rows.Next() {
		var a domain.JejakAudit
		if err := rows.Scan(
			&a.ID, &a.KegiatanID, &a.AktorTipe, &a.AktorID, &a.AktorLabel,
			&a.Kategori, &a.Aksi, &a.Ringkasan, &a.PayloadDiff, &a.CreatedAt,
		); err != nil {
			return nil, err
		}
		out = append(out, a)
	}
	return out, rows.Err()
}
