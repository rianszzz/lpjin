package domain

import (
	"encoding/json"
	"time"
)

// Enum peran RBAC
const (
	PeranBendahara = "bendahara"
	PeranPeninjau  = "peninjau"
)

// Enum status kegiatan (8-state machine)
const (
	StatusDraft          = "draft"
	StatusExtracting     = "extracting"
	StatusGate1Pending   = "gate_1_pending"
	StatusAnalyzing      = "analyzing"
	StatusGate2Pending   = "gate_2_pending"
	StatusGeneratingDocs = "generating_docs"
	StatusGate3Pending   = "gate_3_pending"
	StatusFinalized      = "finalized"
)

// Enum kategori belanja
var ValidKategori = map[string]bool{
	"konsumsi":     true,
	"perlengkapan": true,
	"transportasi": true,
	"publikasi":    true,
	"operasional":  true,
	"lainnya":      true,
}

// Enum metode pembayaran
var ValidMetodePembayaran = map[string]bool{
	"transfer": true,
	"qris":     true,
	"tunai":    true,
	"lainnya":  true,
}

// Status ekstraksi bukti
const (
	EkstraksiUploaded   = "uploaded"
	EkstraksiProcessing = "processing"
	EkstraksiExtracted  = "extracted"
	EkstraksiFailed     = "failed"
	EkstraksiRejected   = "rejected"
)

// Status Gerbang 1
const (
	G1Menunggu  = "menunggu"
	G1Disetujui = "disetujui"
	G1Dikoreksi = "dikoreksi"
	G1Ditolak   = "ditolak"
)

// Status cocok RAB
const (
	CocokBelum     = "belum"
	CocokSesuai    = "sesuai"
	CocokSelisih   = "selisih"
	CocokDiLuarPos = "di_luar_pos"
	CocokAmbigu    = "ambigu"
)

// Keparahan & Status Gerbang 2
const (
	KeparahanKritis     = "kritis"
	KeparahanPeringatan = "peringatan"
	KeparahanInfo       = "info"

	G2Menunggu  = "menunggu"
	G2Diterima  = "diterima"
	G2Ditolak   = "ditolak"
	G2Dikoreksi = "dikoreksi"
)

// Status klarifikasi
const (
	KlarifikasiTerkunci  = "draft_terkunci"
	KlarifikasiSiapKirim = "siap_kirim"
	KlarifikasiTerkirim  = "terkirim"
	KlarifikasiSelesai   = "selesai_terklarifikasi"
	KlarifikasiDilewati  = "dilewati"
)

// Status dokumen
const (
	DokDraft      = "draft"
	DokFinal      = "final"
	DokSuperseded = "superseded"
)

// Status sesi agen
const (
	SesiQueued      = "queued"
	SesiRunning     = "running"
	SesiWaitingGate = "waiting_gate"
	SesiCompleted   = "completed"
	SesiFailed      = "failed"
)

type UserContext struct {
	UserID string
	Email  string
	Nama   string
}

type Organisasi struct {
	ID        string    `json:"id"`
	Nama      string    `json:"nama"`
	Singkatan *string   `json:"singkatan,omitempty"`
	Institusi string    `json:"institusi"`
	Peran     string    `json:"peran,omitempty"`
	CreatedAt time.Time `json:"created_at"`
}

type AnggotaOrganisasi struct {
	ID           string    `json:"id"`
	OrganisasiID string    `json:"organisasi_id"`
	UserID       string    `json:"user_id"`
	NamaLengkap  string    `json:"nama_lengkap"`
	Email        string    `json:"email"`
	Peran        string    `json:"peran"`
	CreatedAt    time.Time `json:"created_at"`
}

type Kegiatan struct {
	ID             string    `json:"id"`
	OrganisasiID   string    `json:"organisasi_id"`
	Nama           string    `json:"nama"`
	Deskripsi      *string   `json:"deskripsi,omitempty"`
	TanggalMulai   string    `json:"tanggal_mulai"`
	TanggalSelesai string    `json:"tanggal_selesai"`
	PaguDana       int64     `json:"pagu_dana"`
	NamaKetua      *string   `json:"nama_ketua,omitempty"`
	NamaBendahara  *string   `json:"nama_bendahara,omitempty"`
	NamaPembina    *string   `json:"nama_pembina,omitempty"`
	KuotaBukti     int       `json:"kuota_bukti"`
	Status         string    `json:"status"`
	CreatedBy      string    `json:"created_by"`
	CreatedAt      time.Time `json:"created_at"`
	UpdatedAt      time.Time `json:"updated_at"`
}

type AturanBukti struct {
	KegiatanID                  string    `json:"kegiatan_id"`
	ToleransiHariPra            int       `json:"toleransi_hari_pra"`
	ToleransiHariPasca          int       `json:"toleransi_hari_pasca"`
	AmbangWajibStempelTTD       int64     `json:"ambang_wajib_stempel_ttd"`
	AmbangWajibRincianQRIS      int64     `json:"ambang_wajib_rincian_qris"`
	ToleransiSelisihHargaPersen float64   `json:"toleransi_selisih_harga_persen"`
	MaksBiayaAdmin              int64     `json:"maks_biaya_admin"`
	PerluPeriksaUlang           bool      `json:"perlu_periksa_ulang"`
	UpdatedAt                   time.Time `json:"updated_at"`
}

type PosRAB struct {
	ID             string    `json:"id"`
	KegiatanID     string    `json:"kegiatan_id"`
	KodePos        string    `json:"kode_pos"`
	NamaPos        string    `json:"nama_pos"`
	Kategori       string    `json:"kategori"`
	Qty            float64   `json:"qty"`
	Satuan         string    `json:"satuan"`
	HargaSatuan    int64     `json:"harga_satuan"`
	TotalAnggaran  int64     `json:"total_anggaran"`
	TotalRealisasi int64     `json:"total_realisasi,omitempty"`
	SisaPaguPos    int64     `json:"sisa_pagu_pos,omitempty"`
	Catatan        *string   `json:"catatan,omitempty"`
	CreatedAt      time.Time `json:"created_at"`
}

type Bukti struct {
	ID                 string          `json:"id"`
	KegiatanID         string          `json:"kegiatan_id"`
	KodeBukti          string          `json:"kode_bukti"`
	StoragePath        string          `json:"storage_path"`
	NamaFileAsli       string          `json:"nama_file_asli"`
	MimeType           string          `json:"mime_type"`
	UkuranByte         int             `json:"ukuran_byte"`
	FileSHA256         string          `json:"file_sha256"`
	NamaPanitia        *string         `json:"nama_panitia,omitempty"`
	KontakWA           *string         `json:"kontak_wa,omitempty"`
	EmailPanitia       *string         `json:"email_panitia,omitempty"`
	CatatanPengunggah  *string         `json:"catatan_pengunggah,omitempty"`
	StatusEkstraksi    string          `json:"status_ekstraksi"`
	RawOCRJSON         json.RawMessage `json:"raw_ocr_json,omitempty"`
	KualitasPeringatan *string         `json:"kualitas_peringatan,omitempty"`
	IsDuplikatHash     bool            `json:"is_duplikat_hash"`
	UploadedBy         string          `json:"uploaded_by"`
	CreatedAt          time.Time       `json:"created_at"`
}

type LineItem struct {
	Nama        string  `json:"nama"`
	Qty         float64 `json:"qty"`
	Satuan      string  `json:"satuan"`
	HargaSatuan int64   `json:"harga_satuan"`
	Subtotal    int64   `json:"subtotal"`
}

type ConfidencePerField struct {
	TanggalTransaksi float64 `json:"tanggal_transaksi"`
	NamaMerchant     float64 `json:"nama_merchant"`
	TotalNominal     float64 `json:"total_nominal"`
	DaftarItem       float64 `json:"daftar_item"`
}

type Transaksi struct {
	ID                     string             `json:"id"`
	KegiatanID             string             `json:"kegiatan_id"`
	BuktiID                string             `json:"bukti_id"`
	KodeBukti              string             `json:"kode_bukti,omitempty"`
	PosRABID               *string            `json:"pos_rab_id,omitempty"`
	KodePos                *string            `json:"kode_pos,omitempty"`
	TanggalTransaksi       *string            `json:"tanggal_transaksi,omitempty"`
	NamaMerchant           *string            `json:"nama_merchant,omitempty"`
	Uraian                 string             `json:"uraian"`
	Kategori               string             `json:"kategori"`
	MetodePembayaran       string             `json:"metode_pembayaran"`
	Qty                    float64            `json:"qty"`
	Satuan                 string             `json:"satuan"`
	HargaSatuan            int64              `json:"harga_satuan"`
	Pajak                  int64              `json:"pajak"`
	BiayaAdmin             int64              `json:"biaya_admin"`
	Diskon                 int64              `json:"diskon"`
	TotalNominal           int64              `json:"total_nominal"`
	LineItems              []LineItem         `json:"line_items"`
	AdaStempelAtauTTD      string             `json:"ada_stempel_atau_ttd"`
	KelengkapanRincianItem string             `json:"kelengkapan_rincian_item"`
	Confidence             ConfidencePerField `json:"confidence"`
	SelisihAritmetika      bool               `json:"selisih_aritmetika"`
	IsDuplikatHash         bool               `json:"is_duplikat_hash,omitempty"`
	StatusGerbang1         string             `json:"status_gerbang_1"`
	StatusCocokRAB         string             `json:"status_cocok_rab"`
	SelisihHargaSatuan     int64              `json:"selisih_harga_satuan"`
	SkorCocokRAB           *float64           `json:"skor_cocok_rab,omitempty"`
	AlasanCocokRAB         *string            `json:"alasan_cocok_rab,omitempty"`
	CatatanBendahara       *string            `json:"catatan_bendahara,omitempty"`
	CreatedAt              time.Time          `json:"created_at"`
	UpdatedAt              time.Time          `json:"updated_at"`
}

type Temuan struct {
	ID                string     `json:"id"`
	KegiatanID        string     `json:"kegiatan_id"`
	TransaksiID       string     `json:"transaksi_id"`
	KodeBukti         string     `json:"kode_bukti,omitempty"`
	KodeAturan        string     `json:"kode_aturan"`
	Keparahan         string     `json:"keparahan"`
	Penjelasan        string     `json:"penjelasan"`
	SaranTindakLanjut string     `json:"saran_tindak_lanjut"`
	PerluKlarifikasi  bool       `json:"perlu_klarifikasi"`
	StatusGerbang2    string     `json:"status_gerbang_2"`
	AlasanKeputusan   *string    `json:"alasan_keputusan,omitempty"`
	DecidedBy         *string    `json:"decided_by,omitempty"`
	DecidedAt         *time.Time `json:"decided_at,omitempty"`
	CreatedAt         time.Time  `json:"created_at"`
}

type Klarifikasi struct {
	ID                   string     `json:"id"`
	KegiatanID           string     `json:"kegiatan_id"`
	TemuanID             string     `json:"temuan_id"`
	SubjekEmail          string     `json:"subjek_email"`
	DrafPesan            string     `json:"draf_pesan"`
	BuktiTambahanDiminta []string   `json:"bukti_tambahan_diminta"`
	Status               string     `json:"status"`
	SentChannel          *string    `json:"sent_channel,omitempty"`
	SentAt               *time.Time `json:"sent_at,omitempty"`
	CatatanBalasan       *string    `json:"catatan_balasan,omitempty"`
	KontakWA             *string    `json:"kontak_wa,omitempty"`
	EmailPanitia         *string    `json:"email_panitia,omitempty"`
	NamaPanitia          *string    `json:"nama_panitia,omitempty"`
	CreatedAt            time.Time  `json:"created_at"`
	UpdatedAt            time.Time  `json:"updated_at"`
}

type SesiAgen struct {
	ID                string    `json:"id"`
	KegiatanID        string    `json:"kegiatan_id"`
	InstruksiPengguna string    `json:"instruksi_pengguna"`
	IdempotencyKey    *string   `json:"idempotency_key,omitempty"`
	Status            string    `json:"status"`
	TahapAktif        *string   `json:"tahap_aktif,omitempty"`
	ProgresSelesai    int       `json:"progres_selesai"`
	ProgresTotal      int       `json:"progres_total"`
	ErrorMessage      *string   `json:"error_message,omitempty"`
	StartedBy         string    `json:"started_by"`
	CreatedAt         time.Time `json:"created_at"`
	UpdatedAt         time.Time `json:"updated_at"`
}

type EksekusiTool struct {
	ID            string          `json:"id"`
	SesiAgenID    string          `json:"sesi_agen_id"`
	KegiatanID    string          `json:"kegiatan_id"`
	NamaTool      string          `json:"nama_tool"`
	ProviderModel *string         `json:"provider_model,omitempty"`
	Status        string          `json:"status"`
	DurasiMs      *int            `json:"durasi_ms,omitempty"`
	InputRingkas  json.RawMessage `json:"input_ringkas,omitempty"`
	OutputRingkas json.RawMessage `json:"output_ringkas,omitempty"`
	ErrorDetail   *string         `json:"error_detail,omitempty"`
	CreatedAt     time.Time       `json:"created_at"`
}

type Dokumen struct {
	ID             string     `json:"id"`
	KegiatanID     string     `json:"kegiatan_id"`
	Jenis          string     `json:"jenis"`
	Versi          int        `json:"versi"`
	Status         string     `json:"status"`
	StoragePath    string     `json:"storage_path"`
	UkuranByte     int        `json:"ukuran_byte"`
	CatatanRevisi  *string    `json:"catatan_revisi,omitempty"`
	ChecksumSHA256 string     `json:"checksum_sha256"`
	ApprovedBy     *string    `json:"approved_by,omitempty"`
	ApprovedAt     *time.Time `json:"approved_at,omitempty"`
	CreatedAt      time.Time  `json:"created_at"`
}

type JejakAudit struct {
	ID          string          `json:"id"`
	KegiatanID  string          `json:"kegiatan_id"`
	AktorTipe   string          `json:"aktor_tipe"`
	AktorID     *string         `json:"aktor_id,omitempty"`
	AktorLabel  string          `json:"aktor_label"`
	Kategori    string          `json:"kategori"`
	Aksi        string          `json:"aksi"`
	Ringkasan   string          `json:"ringkasan"`
	PayloadDiff json.RawMessage `json:"payload_diff,omitempty"`
	CreatedAt   time.Time       `json:"created_at"`
}
