# Entity Relationship Diagram (ERD) & Skema Basis Data — LPJin v1.0

> **Rujukan:** [PRD.md](file:///Users/rian/Documents/lpjin/docs/PRD.md) · [Architecture.md](file:///Users/rian/Documents/lpjin/docs/Architecture.md) · [Data-Rules.md](file:///Users/rian/Documents/lpjin/docs/Data-Rules.md)  
> **Mesin DB:** Supabase PostgreSQL (menggunakan `pgx v5.13.0`, RLS aktif di seluruh 13 tabel)  
> **Menutup temuan audit:** `AUD-05` (perluasan 8 entitas `Gambar B.1` menjadi 13 entitas lengkap)

---

## 1. Evolusi Skema: Proposal `Gambar B.1` (8 Entitas) → MVP (13 Entitas)

| No | Tabel | Asal | Alasan Keberadaan / Perubahan dari `Gambar B.1` |
| :-: | :--- | :--- | :--- |
| 1 | `organisasi` | Asli (`ORGANISASI`) | Wadah isolasi data multi-ormawa (*tenant boundary*). |
| 2 | `anggota_organisasi` | **Baru** | Dibutuhkan untuk autentikasi `auth.users` & RBAC `bendahara`/`peninjau` (Subbab 3.5). |
| 3 | `kegiatan` | Asli (`KEGIATAN`) | Menyimpan periode, pagu, profil pengesahan LPJ, kuota bukti, dan *state machine* alur 3 gerbang. |
| 4 | `aturan_bukti` | **Baru** | Menyimpan parameter syarat bukti ormawa (*configurable*) untuk rule engine `R-01..R-09`. |
| 5 | `pos_rab` | Asli (`POS_RAB`) | Rincian RAB hingga `qty` & `harga_satuan` dengan `total_anggaran` *generated column*. |
| 6 | `bukti` | Asli (`BUKTI`) | Metadata file privat, SHA-256 duplikat, kontak panitia untuk klarifikasi, dan hasil OCR mentah. |
| 7 | `transaksi` | Asli (`TRANSAKSI`) | Hasil ekstraksi/koreksi; `bukti_id` `1:N` mendukung *split* lintas Pos RAB; `pos_rab_id` nullable untuk `di_luar_pos`. |
| 8 | `temuan` | Asli (`TEMUAN`) | Hasil pemeriksaan `R-01..R-09` per transaksi beserta keputusan Bendahara di Gerbang 2. |
| 9 | `klarifikasi` | **Baru** | Menyimpan draf pesan terkunci, status pengiriman (`copy`/`whatsapp`/`email`), dan catatan balasan panitia. |
| 10 | `sesi_agen` | **Baru** | Persistensi *async job* orkestrator agen agar kebal *sleep*/restart Cloudflare Container (`AUD-06`). |
| 11 | `eksekusi_tool` | **Baru** | Log granular tiap *tool call* (provider/model, durasi ms, ringkasan input/output, error) untuk timeline SSE. |
| 12 | `dokumen` | Asli (`DOKUMEN`) | Riwayat berversi berkas `.xlsx` dan `.docx` (`draft`, `final`, `superseded`) + SHA-256. |
| 13 | `jejak_audit` | Asli (`JEJAK_AUDIT`) | Catatan *append-only* tidak dapat diubah/dihapus atas seluruh aksi agen & keputusan manusia. |

---

## 2. Diagram ERD Lengkap (13 Entitas)

```mermaid
erDiagram
    ORGANISASI ||--o{ ANGGOTA_ORGANISASI : "memiliki anggota"
    ORGANISASI ||--o{ KEGIATAN : "memiliki"
    KEGIATAN ||--|| ATURAN_BUKTI : "menerapkan"
    KEGIATAN ||--o{ POS_RAB : "merinci"
    KEGIATAN ||--o{ BUKTI : "menampung"
    KEGIATAN ||--o{ SESI_AGEN : "menjalankan"
    KEGIATAN ||--o{ DOKUMEN : "menerbitkan"
    KEGIATAN ||--o{ JEJAK_AUDIT : "mencatat"
    SESI_AGEN ||--o{ EKSEKUSI_TOOL : "memanggil"
    BUKTI ||--o{ TRANSAKSI : "menghasilkan (split)"
    POS_RAB |o--o{ TRANSAKSI : "dicocokkan (nullable)"
    TRANSAKSI ||--o{ TEMUAN : "memicu"
    TEMUAN ||--o{ KLARIFIKASI : "menghasilkan"
```

---

## 3. Kamus Data Lengkap (*Data Dictionary*)

> **Konvensi tipe:** Seluruh nominal Rupiah menggunakan `BIGINT` (`int64` di Go; nol `FLOAT`/`DOUBLE`/`REAL`). Seluruh timestamp menggunakan `TIMESTAMPTZ` (UTC di DB, ditampilkan WIB di UI/XLSX).

### 3.1 `organisasi`
| Kolom | Tipe | Null | Default | Constraint / Deskripsi |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `UUID` | NOT NULL | `gen_random_uuid()` | Primary Key |
| `nama` | `TEXT` | NOT NULL | — | Nama resmi ormawa / kepanitiaan |
| `singkatan` | `TEXT` | NULL | — | Mis. `HMIF`, `BEM` |
| `institusi` | `TEXT` | NOT NULL | `'Universitas Gunadarma'` | Nama perguruan tinggi |
| `created_at` | `TIMESTAMPTZ` | NOT NULL | `now()` | Waktu pembuatan |

### 3.2 `anggota_organisasi`
| Kolom | Tipe | Null | Default | Constraint / Deskripsi |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `UUID` | NOT NULL | `gen_random_uuid()` | Primary Key |
| `organisasi_id` | `UUID` | NOT NULL | — | FK → `organisasi(id)` `ON DELETE CASCADE` |
| `user_id` | `UUID` | NOT NULL | — | ID pengguna dari `auth.users(id)` |
| `nama_lengkap` | `TEXT` | NOT NULL | — | Nama tampil di jejak audit |
| `email` | `TEXT` | NOT NULL | — | Email pengguna |
| `peran` | `TEXT` | NOT NULL | — | `CHECK IN ('bendahara','peninjau')` |
| `created_at` | `TIMESTAMPTZ` | NOT NULL | `now()` | `UNIQUE (organisasi_id, user_id)` |

### 3.3 `kegiatan`
| Kolom | Tipe | Null | Default | Constraint / Deskripsi |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `UUID` | NOT NULL | `gen_random_uuid()` | Primary Key |
| `organisasi_id` | `UUID` | NOT NULL | — | FK → `organisasi(id)` `ON DELETE CASCADE` |
| `nama` | `TEXT` | NOT NULL | — | Nama kegiatan |
| `deskripsi` | `TEXT` | NULL | — | Deskripsi ringkas (grounding narasi LPJ) |
| `tanggal_mulai` | `DATE` | NOT NULL | — | Awal periode kegiatan |
| `tanggal_selesai` | `DATE` | NOT NULL | — | `CHECK (tanggal_selesai >= tanggal_mulai)` |
| `pagu_dana` | `BIGINT` | NOT NULL | `0` | Dana diterima (`>= 0`) |
| `nama_ketua` | `TEXT` | NULL | — | Nama lembar pengesahan |
| `nama_bendahara` | `TEXT` | NULL | — | Nama lembar pengesahan |
| `nama_pembina` | `TEXT` | NULL | — | Nama lembar pengesahan |
| `kuota_bukti` | `INT` | NOT NULL | `50` | `CHECK (kuota_bukti BETWEEN 1 AND 200)` |
| `status` | `TEXT` | NOT NULL | `'draft'` | State machine 8 status (`draft`..`finalized`) |
| `created_by` | `UUID` | NOT NULL | — | `user_id` pembuat |
| `created_at` / `updated_at` | `TIMESTAMPTZ` | NOT NULL | `now()` | `updated_at` dikelola trigger |

### 3.4 `aturan_bukti`
| Kolom | Tipe | Null | Default | Constraint / Deskripsi |
| :--- | :--- | :---: | :--- | :--- |
| `kegiatan_id` | `UUID` | NOT NULL | — | PK & FK → `kegiatan(id)` `ON DELETE CASCADE` |
| `toleransi_hari_pra` | `INT` | NOT NULL | `7` | Hari sebelum `tanggal_mulai` (`>= 0`) |
| `toleransi_hari_pasca` | `INT` | NOT NULL | `3` | Hari sesudah `tanggal_selesai` (`>= 0`) |
| `ambang_wajib_stempel_ttd` | `BIGINT` | NOT NULL | `100000` | Ambang Rupiah aturan `R-05` |
| `ambang_wajib_rincian_qris` | `BIGINT` | NOT NULL | `50000` | Ambang Rupiah aturan `R-06` |
| `toleransi_selisih_harga_persen` | `NUMERIC(5,2)` | NOT NULL | `0.00` | Ambang persen aturan `R-02` |
| `maks_biaya_admin` | `BIGINT` | NOT NULL | `10000` | Batas wajar biaya admin/transfer |
| `perlu_periksa_ulang` | `BOOLEAN` | NOT NULL | `false` | Diset `true` bila aturan berubah pasca-analisis |
| `updated_at` | `TIMESTAMPTZ` | NOT NULL | `now()` | Dikelola trigger |

### 3.5 `pos_rab`
| Kolom | Tipe | Null | Default | Constraint / Deskripsi |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `UUID` | NOT NULL | `gen_random_uuid()` | Primary Key |
| `kegiatan_id` | `UUID` | NOT NULL | — | FK → `kegiatan(id)` `ON DELETE CASCADE` |
| `kode_pos` | `TEXT` | NOT NULL | — | `UNIQUE (kegiatan_id, kode_pos)` (mis. `POS-01`) |
| `nama_pos` | `TEXT` | NOT NULL | — | Nama item anggaran |
| `kategori` | `TEXT` | NOT NULL | — | `konsumsi`/`perlengkapan`/`transportasi`/`publikasi`/`operasional`/`lainnya` |
| `qty` | `NUMERIC(12,2)` | NOT NULL | — | `CHECK (qty > 0)` |
| `satuan` | `TEXT` | NOT NULL | `'pcs'` | Satuan item |
| `harga_satuan` | `BIGINT` | NOT NULL | — | `CHECK (harga_satuan > 0)` |
| `total_anggaran` | `BIGINT` | NOT NULL | *Generated* | `ROUND(qty * harga_satuan)::BIGINT STORED` |
| `catatan` | `TEXT` | NULL | — | Keterangan tambahan |
| `created_at` | `TIMESTAMPTZ` | NOT NULL | `now()` | Waktu pembuatan |

### 3.6 `bukti`
| Kolom | Tipe | Null | Default | Constraint / Deskripsi |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `UUID` | NOT NULL | `gen_random_uuid()` | Primary Key |
| `kegiatan_id` | `UUID` | NOT NULL | — | FK → `kegiatan(id)` `ON DELETE CASCADE` |
| `kode_bukti` | `TEXT` | NOT NULL | — | `UNIQUE (kegiatan_id, kode_bukti)` (`BKT-001`) |
| `storage_path` | `TEXT` | NOT NULL | — | Path UUID di bucket privat `bukti-transaksi` |
| `nama_file_asli` | `TEXT` | NOT NULL | — | Hanya untuk tampilan UI (bukan path objek) |
| `mime_type` | `TEXT` | NOT NULL | — | Tervalidasi *magic bytes* |
| `ukuran_byte` | `INT` | NOT NULL | — | `CHECK (ukuran_byte BETWEEN 1 AND 5242880)` |
| `file_sha256` | `TEXT` | NOT NULL | — | Hash heksadesimal 64 karakter untuk dedup |
| `nama_panitia` | `TEXT` | NULL | — | Opsional, pengaju nota |
| `kontak_wa` | `TEXT` | NULL | — | Ternormalisasi `628...` |
| `email_panitia` | `TEXT` | NULL | — | Opsional, target `mailto:` |
| `catatan_pengunggah` | `TEXT` | NULL | — | Catatan konteks |
| `status_ekstraksi` | `TEXT` | NOT NULL | `'uploaded'` | `uploaded`/`processing`/`extracted`/`failed`/`rejected` |
| `raw_ocr_json` | `JSONB` | NULL | — | Output mentah `baca_bukti` tervalidasi |
| `kualitas_peringatan` | `TEXT` | NULL | — | Mis. `Resolusi rendah`, `Berpotensi buram` |
| `is_duplikat_hash` | `BOOLEAN` | NOT NULL | `false` | Flag dedup lapis 1 |
| `uploaded_by` | `UUID` | NOT NULL | — | `user_id` pengunggah |
| `created_at` | `TIMESTAMPTZ` | NOT NULL | `now()` | Waktu unggah |

### 3.7 `transaksi`
| Kolom | Tipe | Null | Default | Constraint / Deskripsi |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `UUID` | NOT NULL | `gen_random_uuid()` | Primary Key |
| `kegiatan_id` | `UUID` | NOT NULL | — | FK → `kegiatan(id)` `ON DELETE CASCADE` |
| `bukti_id` | `UUID` | NOT NULL | — | FK → `bukti(id)` `ON DELETE CASCADE` |
| `pos_rab_id` | `UUID` | NULL | — | FK → `pos_rab(id)` `ON DELETE SET NULL` (nullable untuk `di_luar_pos`) |
| `tanggal_transaksi` | `DATE` | NULL | — | NULL jika gagal baca (picu `R-08`) |
| `nama_merchant` | `TEXT` | NULL | — | Toko / penerima |
| `uraian` | `TEXT` | NOT NULL | — | Ringkasan item |
| `kategori` | `TEXT` | NOT NULL | — | Enum sama dengan `pos_rab.kategori` |
| `metode_pembayaran` | `TEXT` | NOT NULL | `'lainnya'` | `transfer`/`qris`/`tunai`/`lainnya` |
| `qty` | `NUMERIC(12,2)` | NOT NULL | `1` | `CHECK (qty > 0)` |
| `satuan` | `TEXT` | NOT NULL | `'paket'` | Satuan |
| `harga_satuan` | `BIGINT` | NOT NULL | `0` | `>= 0` |
| `pajak` | `BIGINT` | NOT NULL | `0` | `>= 0` |
| `biaya_admin` | `BIGINT` | NOT NULL | `0` | `>= 0` |
| `diskon` | `BIGINT` | NOT NULL | `0` | `>= 0` |
| `total_nominal` | `BIGINT` | NOT NULL | `0` | `>= 0` (Rupiah akhir baris transaksi) |
| `line_items_json` | `JSONB` | NOT NULL | `'[]'::jsonb` | Daftar rincian item nota |
| `ada_stempel_atau_ttd` | `TEXT` | NOT NULL | `'tidak_terlihat'` | `ya`/`tidak`/`tidak_terlihat` |
| `kelengkapan_rincian_item` | `TEXT` | NOT NULL | `'tidak_ada'` | `lengkap`/`ringkas`/`tidak_ada` |
| `confidence_json` | `JSONB` | NOT NULL | `'{}'::jsonb` | Skor `0.0–1.0` per field |
| `selisih_aritmetika` | `BOOLEAN` | NOT NULL | `false` | Hasil cek Go (`diff > 100`) |
| `status_gerbang_1` | `TEXT` | NOT NULL | `'menunggu'` | `menunggu`/`disetujui`/`dikoreksi`/`ditolak` |
| `status_cocok_rab` | `TEXT` | NOT NULL | `'belum'` | `belum`/`sesuai`/`selisih`/`di_luar_pos`/`ambigu` |
| `selisih_harga_satuan` | `BIGINT` | NOT NULL | `0` | `transaksi.harga_satuan - pos_rab.harga_satuan` |
| `skor_cocok_rab` | `NUMERIC(4,3)` | NULL | — | Skor kemiripan `0.000–1.000` |
| `alasan_cocok_rab` | `TEXT` | NULL | — | Penjelasan singkat pemetaan |
| `catatan_bendahara` | `TEXT` | NULL | — | Catatan keputusan |
| `created_at` / `updated_at` | `TIMESTAMPTZ` | NOT NULL | `now()` | `updated_at` dikelola trigger |

### 3.8 `temuan`
| Kolom | Tipe | Null | Default | Constraint / Deskripsi |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `UUID` | NOT NULL | `gen_random_uuid()` | Primary Key |
| `kegiatan_id` | `UUID` | NOT NULL | — | FK → `kegiatan(id)` `ON DELETE CASCADE` |
| `transaksi_id` | `UUID` | NOT NULL | — | FK → `transaksi(id)` `ON DELETE CASCADE` |
| `kode_aturan` | `TEXT` | NOT NULL | — | `CHECK IN ('R-01'..'R-09')` |
| `keparahan` | `TEXT` | NOT NULL | — | `kritis`/`peringatan`/`info` |
| `penjelasan` | `TEXT` | NOT NULL | — | Deskripsi temuan spesifik |
| `saran_tindak_lanjut` | `TEXT` | NOT NULL | — | Rekomendasi aksi |
| `perlu_klarifikasi` | `BOOLEAN` | NOT NULL | `false` | Memicu `minta_klarifikasi` |
| `status_gerbang_2` | `TEXT` | NOT NULL | `'menunggu'` | `menunggu`/`diterima`/`ditolak`/`dikoreksi` |
| `alasan_keputusan` | `TEXT` | NULL | — | Wajib `>= 10` karakter bila `ditolak` |
| `decided_by` / `decided_at` | `UUID`/`TIMESTAMPTZ` | NULL | — | Aktor & waktu keputusan |
| `created_at` | `TIMESTAMPTZ` | NOT NULL | `now()` | Waktu dibuat |

### 3.9 `klarifikasi`, `sesi_agen`, `eksekusi_tool`, `dokumen`, `jejak_audit`
- **`klarifikasi`:** `id` (PK), `kegiatan_id` (FK), `temuan_id` (FK), `subjek_email`, `draf_pesan`, `bukti_tambahan_diminta` (`JSONB`), `status` (`draft_terkunci`/`siap_kirim`/`terkirim`/`selesai_terklarifikasi`/`dilewati`), `sent_channel` (`copy`/`whatsapp`/`email`), `sent_at`, `catatan_balasan`, `created_at`, `updated_at`.
- **`sesi_agen`:** `id` (PK), `kegiatan_id` (FK), `instruksi_pengguna`, `idempotency_key` (`UNIQUE`), `status` (`queued`/`running`/`waiting_gate`/`completed`/`failed`), `tahap_aktif`, `progres_selesai`, `progres_total`, `error_message`, `started_by`, `created_at`, `updated_at`.
- **`eksekusi_tool`:** `id` (PK), `sesi_agen_id` (FK), `kegiatan_id` (FK), `nama_tool` (6 tool), `provider_model`, `status` (`running`/`waiting_gate`/`done`/`failed`), `durasi_ms`, `input_ringkas` (`JSONB`), `output_ringkas` (`JSONB`), `error_detail`, `created_at`.
- **`dokumen`:** `id` (PK), `kegiatan_id` (FK), `jenis` (`xlsx`/`docx`), `versi` (`>=1`), `status` (`draft`/`final`/`superseded`), `storage_path`, `ukuran_byte`, `catatan_revisi`, `checksum_sha256`, `approved_by`, `approved_at`, `created_at`. `UNIQUE (kegiatan_id, jenis, versi)`.
- **`jejak_audit`:** `id` (PK), `kegiatan_id` (FK), `aktor_tipe` (`agen`/`bendahara`/`peninjau`/`sistem`), `aktor_id`, `aktor_label`, `kategori` (`tool_call`/`gerbang`/`koreksi`/`klarifikasi`/`dokumen`/`aturan`), `aksi`, `ringkasan`, `payload_diff` (`JSONB`), `created_at`. Dilindungi trigger `prevent_audit_mutation()`.

---

## 4. Skrip Migrasi SQL Terpisah & Idempoten

### 4.1 `backend/migrations/001_schema.sql`

```sql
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
```

### 4.2 `backend/migrations/002_indexes.sql`

```sql
CREATE INDEX IF NOT EXISTS idx_anggota_org_user ON anggota_organisasi (user_id, organisasi_id);
CREATE INDEX IF NOT EXISTS idx_kegiatan_org_status ON kegiatan (organisasi_id, status);
CREATE INDEX IF NOT EXISTS idx_pos_rab_kegiatan ON pos_rab (kegiatan_id);
CREATE INDEX IF NOT EXISTS idx_bukti_kegiatan_sha ON bukti (kegiatan_id, file_sha256);
CREATE INDEX IF NOT EXISTS idx_bukti_kegiatan_status ON bukti (kegiatan_id, status_ekstraksi);
CREATE INDEX IF NOT EXISTS idx_transaksi_kegiatan_g1 ON transaksi (kegiatan_id, status_gerbang_1);
CREATE INDEX IF NOT EXISTS idx_transaksi_kegiatan_rab ON transaksi (kegiatan_id, pos_rab_id);
CREATE INDEX IF NOT EXISTS idx_transaksi_dedup_triplet ON transaksi (kegiatan_id, tanggal_transaksi, total_nominal);
CREATE INDEX IF NOT EXISTS idx_temuan_kegiatan_g2 ON temuan (kegiatan_id, status_gerbang_2, keparahan);
CREATE INDEX IF NOT EXISTS idx_temuan_kritis_menunggu ON temuan (kegiatan_id)
    WHERE keparahan = 'kritis' AND status_gerbang_2 = 'menunggu';
CREATE INDEX IF NOT EXISTS idx_klarifikasi_kegiatan_status ON klarifikasi (kegiatan_id, status);
CREATE INDEX IF NOT EXISTS idx_sesi_agen_kegiatan_active ON sesi_agen (kegiatan_id, status);
CREATE INDEX IF NOT EXISTS idx_eksekusi_tool_sesi ON eksekusi_tool (sesi_agen_id, created_at);
CREATE INDEX IF NOT EXISTS idx_dokumen_kegiatan_jenis ON dokumen (kegiatan_id, jenis, versi DESC);
CREATE INDEX IF NOT EXISTS idx_jejak_audit_kegiatan_waktu ON jejak_audit (kegiatan_id, created_at DESC);
```

### 4.3 `backend/migrations/003_rls_and_storage.sql`

```sql
-- Fungsi helper RBAC (SECURITY DEFINER agar bebas rekursi policy)
CREATE OR REPLACE FUNCTION is_org_member(target_org_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT EXISTS (
        SELECT 1 FROM anggota_organisasi
        WHERE organisasi_id = target_org_id
          AND user_id = auth.uid()
    );
$$;

CREATE OR REPLACE FUNCTION is_org_bendahara(target_org_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT EXISTS (
        SELECT 1 FROM anggota_organisasi
        WHERE organisasi_id = target_org_id
          AND user_id = auth.uid()
          AND peran = 'bendahara'
    );
$$;

CREATE OR REPLACE FUNCTION is_kegiatan_member(target_kegiatan_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT EXISTS (
        SELECT 1 FROM kegiatan k
        WHERE k.id = target_kegiatan_id AND is_org_member(k.organisasi_id)
    );
$$;

CREATE OR REPLACE FUNCTION is_kegiatan_bendahara(target_kegiatan_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT EXISTS (
        SELECT 1 FROM kegiatan k
        WHERE k.id = target_kegiatan_id AND is_org_bendahara(k.organisasi_id)
    );
$$;

-- Aktifkan RLS di seluruh 13 tabel
ALTER TABLE organisasi ENABLE ROW LEVEL SECURITY;
ALTER TABLE anggota_organisasi ENABLE ROW LEVEL SECURITY;
ALTER TABLE kegiatan ENABLE ROW LEVEL SECURITY;
ALTER TABLE aturan_bukti ENABLE ROW LEVEL SECURITY;
ALTER TABLE pos_rab ENABLE ROW LEVEL SECURITY;
ALTER TABLE bukti ENABLE ROW LEVEL SECURITY;
ALTER TABLE transaksi ENABLE ROW LEVEL SECURITY;
ALTER TABLE temuan ENABLE ROW LEVEL SECURITY;
ALTER TABLE klarifikasi ENABLE ROW LEVEL SECURITY;
ALTER TABLE sesi_agen ENABLE ROW LEVEL SECURITY;
ALTER TABLE eksekusi_tool ENABLE ROW LEVEL SECURITY;
ALTER TABLE dokumen ENABLE ROW LEVEL SECURITY;
ALTER TABLE jejak_audit ENABLE ROW LEVEL SECURITY;

-- Kebijakan per tabel
CREATE POLICY org_select ON organisasi FOR SELECT USING (is_org_member(id));
CREATE POLICY org_insert ON organisasi FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY org_update ON organisasi FOR UPDATE USING (is_org_bendahara(id));

CREATE POLICY anggota_select ON anggota_organisasi FOR SELECT USING (is_org_member(organisasi_id));
CREATE POLICY anggota_write ON anggota_organisasi FOR ALL USING (is_org_bendahara(organisasi_id));

CREATE POLICY kegiatan_select ON kegiatan FOR SELECT USING (is_org_member(organisasi_id));
CREATE POLICY kegiatan_write ON kegiatan FOR ALL USING (is_org_bendahara(organisasi_id));

CREATE POLICY aturan_select ON aturan_bukti FOR SELECT USING (is_kegiatan_member(kegiatan_id));
CREATE POLICY aturan_write ON aturan_bukti FOR ALL USING (is_kegiatan_bendahara(kegiatan_id));

CREATE POLICY rab_select ON pos_rab FOR SELECT USING (is_kegiatan_member(kegiatan_id));
CREATE POLICY rab_write ON pos_rab FOR ALL USING (is_kegiatan_bendahara(kegiatan_id));

CREATE POLICY bukti_select ON bukti FOR SELECT USING (is_kegiatan_member(kegiatan_id));
CREATE POLICY bukti_write ON bukti FOR ALL USING (is_kegiatan_bendahara(kegiatan_id));

CREATE POLICY tx_select ON transaksi FOR SELECT USING (is_kegiatan_member(kegiatan_id));
CREATE POLICY tx_write ON transaksi FOR ALL USING (is_kegiatan_bendahara(kegiatan_id));

CREATE POLICY temuan_select ON temuan FOR SELECT USING (is_kegiatan_member(kegiatan_id));
CREATE POLICY temuan_write ON temuan FOR ALL USING (is_kegiatan_bendahara(kegiatan_id));

CREATE POLICY klarifikasi_select ON klarifikasi FOR SELECT USING (is_kegiatan_member(kegiatan_id));
CREATE POLICY klarifikasi_write ON klarifikasi FOR ALL USING (is_kegiatan_bendahara(kegiatan_id));

CREATE POLICY sesi_select ON sesi_agen FOR SELECT USING (is_kegiatan_member(kegiatan_id));
CREATE POLICY sesi_write ON sesi_agen FOR ALL USING (is_kegiatan_bendahara(kegiatan_id));

CREATE POLICY tool_select ON eksekusi_tool FOR SELECT USING (is_kegiatan_member(kegiatan_id));
CREATE POLICY tool_insert ON eksekusi_tool FOR INSERT WITH CHECK (is_kegiatan_bendahara(kegiatan_id));

-- Peninjau hanya boleh membaca dokumen berstatus 'final'
CREATE POLICY dok_select ON dokumen FOR SELECT USING (
    is_kegiatan_bendahara(kegiatan_id)
    OR (is_kegiatan_member(kegiatan_id) AND status = 'final')
);
CREATE POLICY dok_write ON dokumen FOR ALL USING (is_kegiatan_bendahara(kegiatan_id));

-- Jejak audit append-only: hanya SELECT & INSERT (UPDATE/DELETE juga ditolak trigger)
CREATE POLICY audit_select ON jejak_audit FOR SELECT USING (is_kegiatan_member(kegiatan_id));
CREATE POLICY audit_insert ON jejak_audit FOR INSERT WITH CHECK (is_kegiatan_member(kegiatan_id));

-- Bucket Storage privat (idempoten)
INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES
    ('bukti-transaksi', 'bukti-transaksi', false, 5242880),
    ('dokumen-lpj', 'dokumen-lpj', false, 20971520)
ON CONFLICT (id) DO NOTHING;
```

---

## 5. Pola Query Kritikal & Rencana Seed Data Sintetis

### 5.1 Agregasi Realisasi per Pos RAB (Deterministik)
```sql
SELECT
    r.id, r.kode_pos, r.nama_pos, r.kategori,
    r.qty, r.satuan, r.harga_satuan, r.total_anggaran,
    COALESCE(SUM(t.total_nominal) FILTER (
        WHERE t.status_gerbang_1 IN ('disetujui', 'dikoreksi')
    ), 0)::BIGINT AS total_realisasi,
    (r.total_anggaran - COALESCE(SUM(t.total_nominal) FILTER (
        WHERE t.status_gerbang_1 IN ('disetujui', 'dikoreksi')
    ), 0))::BIGINT AS sisa_pagu_pos
FROM pos_rab r
LEFT JOIN transaksi t ON t.pos_rab_id = r.id
WHERE r.kegiatan_id = $1
GROUP BY r.id
ORDER BY r.kode_pos;
```

### 5.2 Syarat Penutupan Gerbang 1 & Gerbang 2
```sql
-- Gerbang 1: harus mengembalikan 0 agar boleh lanjut ke tahap analyzing
SELECT COUNT(*) FROM bukti b
WHERE b.kegiatan_id = $1
  AND b.status_ekstraksi IN ('uploaded', 'processing', 'failed')
  AND NOT EXISTS (SELECT 1 FROM transaksi t WHERE t.bukti_id = b.id)
UNION ALL
SELECT COUNT(*) FROM transaksi t
WHERE t.kegiatan_id = $1 AND t.status_gerbang_1 = 'menunggu';

-- Gerbang 2: kedua angka harus 0 agar boleh lanjut ke generating_docs
SELECT
    (SELECT COUNT(*) FROM temuan
     WHERE kegiatan_id = $1 AND keparahan = 'kritis' AND status_gerbang_2 = 'menunggu') AS kritis_menunggu,
    (SELECT COUNT(*) FROM transaksi
     WHERE kegiatan_id = $1 AND status_gerbang_1 IN ('disetujui','dikoreksi') AND status_cocok_rab = 'ambigu') AS rab_ambigu;
```

### 5.3 Seed Demo Sintetis (`backend/migrations/seed_demo.sql`, Non-Produksi)
- 1 organisasi sintetis: `Himpunan Mahasiswa Informatika (HMIF) — Demo`
- 1 kegiatan sintetis: `Workshop Web & AI 2026 (Data Sintetis)` (`2026-12-15` s.d. `2026-12-17`, pagu `Rp5.000.000`)
- 1 konfigurasi `aturan_bukti` default (`pra=7`, `pasca=3`, `stempel=100000`, `qris=50000`, `toleransi=0%`)
- 8 baris `pos_rab` (`POS-01` Konsumsi Snack, `POS-02` Konsumsi Makan Siang, `POS-03` Spanduk & Poster, `POS-04` ATK & Seminar Kit, `POS-05` Honor Pembicara, `POS-06` Sewa Proyektor, `POS-07` Transportasi Panitia, `POS-08` Dokumentasi) — tanpa data pribadi nyata.
