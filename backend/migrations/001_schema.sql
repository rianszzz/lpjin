CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Helper trigger updated_at
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$;

-- Helper trigger append-only untuk jejak_audit (SEC-14)
CREATE OR REPLACE FUNCTION prevent_audit_mutation()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'Tabel jejak_audit bersifat append-only: operasi % ditolak', TG_OP;
END;
$$;

CREATE TABLE IF NOT EXISTS organisasi (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nama TEXT NOT NULL,
    singkatan TEXT,
    institusi TEXT NOT NULL DEFAULT 'Universitas Gunadarma',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS anggota_organisasi (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organisasi_id UUID NOT NULL REFERENCES organisasi(id) ON DELETE CASCADE,
    user_id UUID NOT NULL,
    nama_lengkap TEXT NOT NULL,
    email TEXT NOT NULL,
    peran TEXT NOT NULL CHECK (peran IN ('bendahara', 'peninjau')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (organisasi_id, user_id)
);

CREATE TABLE IF NOT EXISTS kegiatan (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organisasi_id UUID NOT NULL REFERENCES organisasi(id) ON DELETE CASCADE,
    nama TEXT NOT NULL,
    deskripsi TEXT,
    tanggal_mulai DATE NOT NULL,
    tanggal_selesai DATE NOT NULL CHECK (tanggal_selesai >= tanggal_mulai),
    pagu_dana BIGINT NOT NULL DEFAULT 0 CHECK (pagu_dana >= 0),
    nama_ketua TEXT,
    nama_bendahara TEXT,
    nama_pembina TEXT,
    kuota_bukti INT NOT NULL DEFAULT 50 CHECK (kuota_bukti BETWEEN 1 AND 200),
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN (
        'draft', 'extracting', 'gate_1_pending', 'analyzing',
        'gate_2_pending', 'generating_docs', 'gate_3_pending', 'finalized'
    )),
    created_by UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS aturan_bukti (
    kegiatan_id UUID PRIMARY KEY REFERENCES kegiatan(id) ON DELETE CASCADE,
    toleransi_hari_pra INT NOT NULL DEFAULT 7 CHECK (toleransi_hari_pra >= 0),
    toleransi_hari_pasca INT NOT NULL DEFAULT 3 CHECK (toleransi_hari_pasca >= 0),
    ambang_wajib_stempel_ttd BIGINT NOT NULL DEFAULT 100000 CHECK (ambang_wajib_stempel_ttd >= 0),
    ambang_wajib_rincian_qris BIGINT NOT NULL DEFAULT 50000 CHECK (ambang_wajib_rincian_qris >= 0),
    toleransi_selisih_harga_persen NUMERIC(5,2) NOT NULL DEFAULT 0.00 CHECK (toleransi_selisih_harga_persen >= 0),
    maks_biaya_admin BIGINT NOT NULL DEFAULT 10000 CHECK (maks_biaya_admin >= 0),
    perlu_periksa_ulang BOOLEAN NOT NULL DEFAULT false,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS pos_rab (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    kegiatan_id UUID NOT NULL REFERENCES kegiatan(id) ON DELETE CASCADE,
    kode_pos TEXT NOT NULL,
    nama_pos TEXT NOT NULL,
    kategori TEXT NOT NULL CHECK (kategori IN ('konsumsi', 'perlengkapan', 'transportasi', 'publikasi', 'operasional', 'lainnya')),
    qty NUMERIC(12,2) NOT NULL CHECK (qty > 0),
    satuan TEXT NOT NULL DEFAULT 'pcs',
    harga_satuan BIGINT NOT NULL CHECK (harga_satuan > 0),
    total_anggaran BIGINT GENERATED ALWAYS AS (ROUND(qty * harga_satuan)::BIGINT) STORED,
    catatan TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (kegiatan_id, kode_pos)
);

CREATE TABLE IF NOT EXISTS bukti (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    kegiatan_id UUID NOT NULL REFERENCES kegiatan(id) ON DELETE CASCADE,
    kode_bukti TEXT NOT NULL,
    storage_path TEXT NOT NULL,
    nama_file_asli TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    ukuran_byte INT NOT NULL CHECK (ukuran_byte > 0 AND ukuran_byte <= 5242880),
    file_sha256 TEXT NOT NULL,
    nama_panitia TEXT,
    kontak_wa TEXT,
    email_panitia TEXT,
    catatan_pengunggah TEXT,
    status_ekstraksi TEXT NOT NULL DEFAULT 'uploaded' CHECK (status_ekstraksi IN (
        'uploaded', 'processing', 'extracted', 'failed', 'rejected'
    )),
    raw_ocr_json JSONB,
    kualitas_peringatan TEXT,
    is_duplikat_hash BOOLEAN NOT NULL DEFAULT false,
    uploaded_by UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (kegiatan_id, kode_bukti)
);

CREATE TABLE IF NOT EXISTS transaksi (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    kegiatan_id UUID NOT NULL REFERENCES kegiatan(id) ON DELETE CASCADE,
    bukti_id UUID NOT NULL REFERENCES bukti(id) ON DELETE CASCADE,
    pos_rab_id UUID REFERENCES pos_rab(id) ON DELETE SET NULL,
    tanggal_transaksi DATE,
    nama_merchant TEXT,
    uraian TEXT NOT NULL,
    kategori TEXT NOT NULL CHECK (kategori IN ('konsumsi', 'perlengkapan', 'transportasi', 'publikasi', 'operasional', 'lainnya')),
    metode_pembayaran TEXT NOT NULL DEFAULT 'lainnya' CHECK (metode_pembayaran IN ('transfer', 'qris', 'tunai', 'lainnya')),
    qty NUMERIC(12,2) NOT NULL DEFAULT 1 CHECK (qty > 0),
    satuan TEXT NOT NULL DEFAULT 'paket',
    harga_satuan BIGINT NOT NULL DEFAULT 0 CHECK (harga_satuan >= 0),
    pajak BIGINT NOT NULL DEFAULT 0 CHECK (pajak >= 0),
    biaya_admin BIGINT NOT NULL DEFAULT 0 CHECK (biaya_admin >= 0),
    diskon BIGINT NOT NULL DEFAULT 0 CHECK (diskon >= 0),
    total_nominal BIGINT NOT NULL DEFAULT 0 CHECK (total_nominal >= 0),
    line_items_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    ada_stempel_atau_ttd TEXT NOT NULL DEFAULT 'tidak_terlihat' CHECK (ada_stempel_atau_ttd IN ('ya', 'tidak', 'tidak_terlihat')),
    kelengkapan_rincian_item TEXT NOT NULL DEFAULT 'tidak_ada' CHECK (kelengkapan_rincian_item IN ('lengkap', 'ringkas', 'tidak_ada')),
    confidence_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    selisih_aritmetika BOOLEAN NOT NULL DEFAULT false,
    status_gerbang_1 TEXT NOT NULL DEFAULT 'menunggu' CHECK (status_gerbang_1 IN ('menunggu', 'disetujui', 'dikoreksi', 'ditolak')),
    status_cocok_rab TEXT NOT NULL DEFAULT 'belum' CHECK (status_cocok_rab IN ('belum', 'sesuai', 'selisih', 'di_luar_pos', 'ambigu')),
    selisih_harga_satuan BIGINT NOT NULL DEFAULT 0,
    skor_cocok_rab NUMERIC(4,3),
    alasan_cocok_rab TEXT,
    catatan_bendahara TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS temuan (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    kegiatan_id UUID NOT NULL REFERENCES kegiatan(id) ON DELETE CASCADE,
    transaksi_id UUID NOT NULL REFERENCES transaksi(id) ON DELETE CASCADE,
    kode_aturan TEXT NOT NULL CHECK (kode_aturan IN ('R-01','R-02','R-03','R-04','R-05','R-06','R-07','R-08','R-09')),
    keparahan TEXT NOT NULL CHECK (keparahan IN ('kritis', 'peringatan', 'info')),
    penjelasan TEXT NOT NULL,
    saran_tindak_lanjut TEXT NOT NULL,
    perlu_klarifikasi BOOLEAN NOT NULL DEFAULT false,
    status_gerbang_2 TEXT NOT NULL DEFAULT 'menunggu' CHECK (status_gerbang_2 IN ('menunggu', 'diterima', 'ditolak', 'dikoreksi')),
    alasan_keputusan TEXT,
    decided_by UUID,
    decided_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS klarifikasi (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    kegiatan_id UUID NOT NULL REFERENCES kegiatan(id) ON DELETE CASCADE,
    temuan_id UUID NOT NULL REFERENCES temuan(id) ON DELETE CASCADE,
    subjek_email TEXT NOT NULL,
    draf_pesan TEXT NOT NULL,
    bukti_tambahan_diminta JSONB NOT NULL DEFAULT '[]'::jsonb,
    status TEXT NOT NULL DEFAULT 'draft_terkunci' CHECK (status IN (
        'draft_terkunci', 'siap_kirim', 'terkirim', 'selesai_terklarifikasi', 'dilewati'
    )),
    sent_channel TEXT CHECK (sent_channel IN ('copy', 'whatsapp', 'email')),
    sent_at TIMESTAMPTZ,
    catatan_balasan TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sesi_agen (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    kegiatan_id UUID NOT NULL REFERENCES kegiatan(id) ON DELETE CASCADE,
    instruksi_pengguna TEXT NOT NULL,
    idempotency_key TEXT UNIQUE,
    status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN (
        'queued', 'running', 'waiting_gate', 'completed', 'failed'
    )),
    tahap_aktif TEXT,
    progres_selesai INT NOT NULL DEFAULT 0,
    progres_total INT NOT NULL DEFAULT 0,
    error_message TEXT,
    started_by UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS eksekusi_tool (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sesi_agen_id UUID NOT NULL REFERENCES sesi_agen(id) ON DELETE CASCADE,
    kegiatan_id UUID NOT NULL REFERENCES kegiatan(id) ON DELETE CASCADE,
    nama_tool TEXT NOT NULL CHECK (nama_tool IN (
        'baca_bukti', 'cocokkan_rab', 'periksa_bukti', 'minta_klarifikasi', 'buat_xlsx', 'buat_docx'
    )),
    provider_model TEXT,
    status TEXT NOT NULL CHECK (status IN ('running', 'waiting_gate', 'done', 'failed')),
    durasi_ms INT,
    input_ringkas JSONB,
    output_ringkas JSONB,
    error_detail TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS dokumen (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    kegiatan_id UUID NOT NULL REFERENCES kegiatan(id) ON DELETE CASCADE,
    jenis TEXT NOT NULL CHECK (jenis IN ('xlsx', 'docx')),
    versi INT NOT NULL CHECK (versi >= 1),
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'final', 'superseded')),
    storage_path TEXT NOT NULL,
    ukuran_byte INT NOT NULL,
    catatan_revisi TEXT,
    checksum_sha256 TEXT NOT NULL,
    approved_by UUID,
    approved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (kegiatan_id, jenis, versi)
);

CREATE TABLE IF NOT EXISTS jejak_audit (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    kegiatan_id UUID NOT NULL REFERENCES kegiatan(id) ON DELETE CASCADE,
    aktor_tipe TEXT NOT NULL CHECK (aktor_tipe IN ('agen', 'bendahara', 'peninjau', 'sistem')),
    aktor_id UUID,
    aktor_label TEXT NOT NULL,
    kategori TEXT NOT NULL CHECK (kategori IN ('tool_call', 'gerbang', 'koreksi', 'klarifikasi', 'dokumen', 'aturan')),
    aksi TEXT NOT NULL,
    ringkasan TEXT NOT NULL,
    payload_diff JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Pasang triggers idempoten
DROP TRIGGER IF EXISTS trg_kegiatan_updated_at ON kegiatan;
CREATE TRIGGER trg_kegiatan_updated_at BEFORE UPDATE ON kegiatan FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_aturan_bukti_updated_at ON aturan_bukti;
CREATE TRIGGER trg_aturan_bukti_updated_at BEFORE UPDATE ON aturan_bukti FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_transaksi_updated_at ON transaksi;
CREATE TRIGGER trg_transaksi_updated_at BEFORE UPDATE ON transaksi FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_klarifikasi_updated_at ON klarifikasi;
CREATE TRIGGER trg_klarifikasi_updated_at BEFORE UPDATE ON klarifikasi FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_sesi_agen_updated_at ON sesi_agen;
CREATE TRIGGER trg_sesi_agen_updated_at BEFORE UPDATE ON sesi_agen FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_jejak_audit_immutable ON jejak_audit;
CREATE TRIGGER trg_jejak_audit_immutable BEFORE UPDATE OR DELETE ON jejak_audit FOR EACH ROW EXECUTE FUNCTION prevent_audit_mutation();
