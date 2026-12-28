# Aturan Data & Logika Bisnis Deterministik — LPJin v1.0

> **Rujukan:** [PRD.md](file:///Users/rian/Documents/lpjin/docs/PRD.md) · [ERD.md](file:///Users/rian/Documents/lpjin/docs/ERD.md) · [security-rules.md](file:///Users/rian/Documents/lpjin/docs/security-rules.md)  
> **Tujuan:** Menjadi satu-satunya sumber kebenaran matematis untuk validasi data, presisi Rupiah, deduplikasi, pencocokan RAB, dan rule engine `R-01` s.d. `R-09` di `backend/internal/rules/`.

---

## 1. Aturan Presisi Keuangan & Mata Uang (`DR-FIN`)

| ID | Aturan | Spesifikasi Eksak |
| :--- | :--- | :--- |
| **DR-FIN-01** | Tipe uang Rupiah | Seluruh nilai uang disimpan sebagai **`BIGINT`** di PostgreSQL, **`int64`** di Go, dan **integer** di JSON. **Dilarang** memakai `FLOAT`/`DOUBLE`/`REAL`/`float64` untuk penyimpanan atau penjumlahan nominal. |
| **DR-FIN-02** | Tipe kuantitas | `qty` disimpan sebagai `NUMERIC(12,2)` (wajib `> 0`) untuk mendukung satuan pecahan (mis. `1.5 kg`). |
| **DR-FIN-03** | Total anggaran Pos RAB | `total_anggaran = ROUND(qty * harga_satuan)::BIGINT` menggunakan *half-up rounding* (`shopspring/decimal` atau `math.Round` pada perkalian terbatas → konversi `int64`). |
| **DR-FIN-04** | Cek aritmetika nota (`baca_bukti`) | `expected = SUM(item.subtotal) + pajak + biaya_admin - diskon`. Jika `len(daftar_item) > 0` dan `abs(expected - total_nominal) > 100` (toleransi pembulatan kasir Rp100), set `selisih_aritmetika = true`. |
| **DR-FIN-05** | Invarian *split* transaksi | Ketika 1 `BUKTI` dipecah menjadi `N` baris `TRANSAKSI`: `SUM(split.total_nominal) <= bukti_total_asli + 100`. Setiap pecahan mewarisi `bukti_id`, `kegiatan_id`, dan default `tanggal_transaksi`. |
| **DR-FIN-06** | Kelayakan masuk Buku Kas & LPJ | Baris `transaksi` masuk Sheet 1/2 XLSX dan BAB II/III DOCX **hanya jika**: `status_gerbang_1 IN ('disetujui', 'dikoreksi')` AND `bukti.status_ekstraksi != 'rejected'` AND tidak ada temuan `kritis` berstatus `menunggu`. |

---

## 2. Aturan Validasi & Normalisasi Input RAB (`DR-RAB`)

| ID | Aturan | Spesifikasi Eksak |
| :--- | :--- | :--- |
| **DR-RAB-01** | Header fleksibel | Normalisasi header dengan `strings.ToLower(strings.TrimSpace(h))`. Alias diterima: `kode_pos` (`kode`, `no pos`), `nama_pos` (`uraian`, `item`, `pos`), `kategori`, `qty` (`jumlah`, `volume`), `satuan` (`unit`), `harga_satuan` (`harga`), `catatan` (`keterangan`). |
| **DR-RAB-02** | Auto-generate kode | Jika `kode_pos` kosong, buat berurutan `POS-01`, `POS-02`, dst. Jika diisi manual, wajib unik per `kegiatan_id`. |
| **DR-RAB-03** | Batas & fail-atomic | Maksimum **200** baris `pos_rab` per kegiatan. Baris yang seluruh selnya kosong diabaikan. Bila ≥ 1 baris tidak valid (`nama_pos` kosong, `qty <= 0`, `harga_satuan <= 0`, kategori tak dikenal), **tolak seluruh batch** (`HTTP 422 RAB_VALIDATION_ERROR`) beserta array `{ baris, kolom, pesan }`. |
| **DR-RAB-04** | Abaikan total Excel | Kolom `total` pada file unggahan tidak pernah disimpan mentah. Backend selalu menghitung ulang `ROUND(qty * harga_satuan)`. Bila berbeda dari nilai file, kembalikan `warnings[]` untuk diberitahukan ke Bendahara. |
| **DR-RAB-05** | Parsing Rupiah import | Hapus prefix `"Rp"`, titik ribuan (`.`), spasi, dan konversi koma desimal (`,`) sebelum parsing `int64` / `qty`. |

---

## 3. Aturan Unggah, Kualitas Foto, & Deduplikasi Bukti (`DR-FILE`)

| ID | Aturan | Spesifikasi Eksak |
| :--- | :--- | :--- |
| **DR-FILE-01** | Whitelist & *magic bytes* | Wajib cek *magic bytes* header file di server Go:<br>• JPEG: `FF D8 FF`<br>• PNG: `89 50 4E 47 0D 0A 1A 0A`<br>• WebP: `52 49 46 46 .... 57 45 42 50`<br>• PDF: `25 50 44 46` (`%PDF`)<br>Selain keempat ini → tolak `HTTP 415 INVALID_FILE_TYPE`. |
| **DR-FILE-02** | Batas ukuran & kuota | Maks `5.242.880` byte (5 MB) per file; maks dimensi gambar `8000 × 8000 px` (mencegah *decompression bomb*); maks **20 file** per request upload; maks `kegiatan.kuota_bukti` (default **50**) bukti aktif per kegiatan. |
| **DR-FILE-03** | Kompresi sisi klien | Sebelum upload, browser me-resize gambar jika `max(width, height) > 1600px` dan mengompresi ke JPEG `quality = 0.82` (PDF tidak diubah). |
| **DR-FILE-04** | Heuristik kualitas foto | Di browser: jika `max(w, h) < 600px` → peringatan `"Resolusi foto rendah (< 600px)"`. Jika *Laplacian variance* grayscale `< 80.0` → peringatan `"Foto berpotensi buram, periksa ulang angka setelah ekstraksi"`. Tidak memblokir unggahan. |
| **DR-FILE-05** | Normalisasi kontak WA | Hapus karakter non-digit; ubah awalan `08` → `628` dan `+62` → `62`; validasi panjang `10–15` digit. Bila tidak valid, tolak field dengan pesan jelas. |
| **DR-FILE-06** | Deduplikasi 2 lapis | **Lapis 1 (Upload):** Hitung `file_sha256` per `kegiatan_id`; jika sudah ada bukti aktif dengan hash sama → `is_duplikat_hash = true` (tetap disimpan agar Bendahara melihat alasannya di `R-07`).<br>**Lapis 2 (Analisis):** Cocokkan triplet `(tanggal_transaksi, total_nominal, lower(trim(nama_merchant)))` antar transaksi aktif berbeda `bukti_id` → picu `R-07`. |

---

## 4. Aturan *Confidence Score* & Batch Approval Gerbang 1 (`DR-CONF`)

| Rentang Skor | Klasifikasi | Perlakuan UI & Sistem |
| :--- | :--- | :--- |
| `< 0.80` (di field inti mana pun) | **Wajib Tinjau** | Sorot warna amber/kuning (`#FEF3C7` / teks `#7C3605`) + label teks *"Perlu dicek"*; **diblokir** dari tombol batch *Setujui Semua Transaksi Bersih*. |
| `0.80 – 0.89` | **Tinjau Disarankan** | Indikator info netral; tidak ikut batch *auto-approve*. |
| `>= 0.90` (semua field inti) | **Keyakinan Tinggi** | Memenuhi syarat tombol *"Setujui Semua Transaksi Bersih"* **hanya jika** `selisih_aritmetika == false` AND `is_duplikat_hash == false` AND `total_nominal > 0` AND `tanggal_transaksi != NULL`. |

Field inti wajib: `tanggal_transaksi`, `nama_merchant`, `total_nominal`, `daftar_item`.

---

## 5. Aturan Pencocokan RAB (`cocokkan_rab`) (`DR-MATCH`)

| ID | Aturan | Spesifikasi Eksak |
| :--- | :--- | :--- |
| **DR-MATCH-01** | Threshold skor kemiripan | • `skor >= 0.80` **dan** `(skor_1 - skor_2) >= 0.15` → cocok ke kandidat #1 (status lanjut `sesuai` atau `selisih`).<br>• `0.50 <= skor < 0.80` **atau** `(skor_1 - skor_2) < 0.15` → `status_cocok_rab = 'ambigu'` (simpan maks 3 kandidat alternatif di `alasan_cocok_rab`).<br>• `skor < 0.50` → `status_cocok_rab = 'di_luar_pos'` (`pos_rab_id = NULL`). |
| **DR-MATCH-02** | Perhitungan selisih harga | `selisih_harga_satuan = transaksi.harga_satuan - pos_rab.harga_satuan`. Bila `transaksi` merupakan paket gabungan (`qty = 1`), bandingkan juga terhadap `total_anggaran` pos. |
| **DR-MATCH-03** | Penentuan `sesuai` vs `selisih` | `sesuai` bila harga satuan ≤ batas toleransi (`pos_rab.harga_satuan * (1 + toleransi_persen/100)`) **dan** total serapan pos ≤ `pos_rab.total_anggaran`; selain itu `selisih`. |
| **DR-MATCH-04** | Override manual | Saat Bendahara memilih Pos RAB secara manual di Gerbang 2, set `skor_cocok_rab = 1.000`, `alasan_cocok_rab = 'Dipetakan manual oleh bendahara'`, lalu jalankan ulang `periksa_bukti` untuk kegiatan tersebut. |

---

## 6. Spesifikasi Formal 9 Aturan Kepatuhan (`R-01` s.d. `R-09`)

Urutan evaluasi pada `backend/internal/rules/engine.go`: `R-08` → `R-07` → `R-01` → `R-04` → `R-02` → `R-03` → `R-05` → `R-06` → `R-09`.

| Kode | Eksekutor | Keparahan | `perlu_klarifikasi` | Kondisi Pemicu Eksak |
| :--- | :---: | :---: | :---: | :--- |
| **`R-01`** | Go | `kritis` | `true` | `tanggal_transaksi < (tanggal_mulai - toleransi_hari_pra)` OR `tanggal_transaksi > (tanggal_selesai + toleransi_hari_pasca)` |
| **`R-02`** | Go | `peringatan` | `true` | `pos_rab_id != NULL` AND `harga_satuan > ROUND(rab.harga_satuan * (100 + toleransi_persen) / 100)` |
| **`R-03`** | Go | `kritis` | `false` | `SUM(total_nominal semua tx disetujui pada pos_rab_id) > rab.total_anggaran` (catatan: Bendahara yang memutuskan realokasi, bukan panitia) |
| **`R-04`** | Go + AI | `kritis` | `true` | `status_cocok_rab == 'di_luar_pos'` (`pos_rab_id == NULL`) |
| **`R-05`** | AI (visual) + Go | `peringatan` | `true` | `total_nominal >= aturan.ambang_wajib_stempel_ttd` AND `ada_stempel_atau_ttd IN ('tidak', 'tidak_terlihat')` |
| **`R-06`** | Go + AI | `peringatan` | `true` | `metode_pembayaran IN ('qris', 'transfer')` AND `total_nominal >= aturan.ambang_wajib_rincian_qris` AND `kelengkapan_rincian_item != 'lengkap'` |
| **`R-07`** | Go | `kritis` | `true` | `bukti.is_duplikat_hash == true` OR ada transaksi aktif lain pada kegiatan sama dengan `(tanggal_transaksi, total_nominal, lower(trim(nama_merchant)))` identik |
| **`R-08`** | Go | `kritis` | `true` | `selisih_aritmetika == true` OR `total_nominal <= 0` OR `tanggal_transaksi == NULL` OR `trim(nama_merchant) == ""` OR `biaya_admin > aturan.maks_biaya_admin` |
| **`R-09`** | AI | `info`/`peringatan` | Kondisional | Deskripsi terlalu umum (mis. `"pembelian lain-lain"`) atau barang tidak relevan dengan deskripsi kegiatan |

### Pseudocode Evaluasi & Deduplikasi *Re-check*

```text
function EvaluateCompliance(kegiatan, aturan, posRABMap, txList):
    temuanBaru = []
    serapanPerPos = sumBy(txList where approved, key=pos_rab_id, val=total_nominal)
    seenTriplet = map[(date, int64, string)] -> uuid

    for tx in txList:
        // R-08: Validitas data & aritmetika
        if tx.selisih_aritmetika or tx.total_nominal <= 0 or tx.tanggal == null or tx.merchant == "":
            append(temuanBaru, Finding(tx.id, "R-08", "kritis", perlu_klarifikasi=true))
        if tx.biaya_admin > aturan.maks_biaya_admin:
            append(temuanBaru, Finding(tx.id, "R-08", "peringatan", perlu_klarifikasi=true))

        // R-07: Deduplikasi file hash & triplet
        if tx.bukti.is_duplikat_hash:
            append(temuanBaru, Finding(tx.id, "R-07", "kritis", perlu_klarifikasi=true))
        else if tx.tanggal != null and tx.merchant != "":
            key = (tx.tanggal, tx.total_nominal, lower(trim(tx.merchant)))
            if key in seenTriplet and seenTriplet[key] != tx.bukti_id:
                append(temuanBaru, Finding(tx.id, "R-07", "kritis", perlu_klarifikasi=true))
            else:
                seenTriplet[key] = tx.bukti_id

        // R-01: Periode kegiatan
        if tx.tanggal != null:
            minDate = kegiatan.tanggal_mulai - aturan.toleransi_hari_pra
            maxDate = kegiatan.tanggal_selesai + aturan.toleransi_hari_pasca
            if tx.tanggal < minDate or tx.tanggal > maxDate:
                append(temuanBaru, Finding(tx.id, "R-01", "kritis", perlu_klarifikasi=true))

        // R-04 / R-02 / R-03: Kepatuhan RAB
        if tx.status_cocok_rab == "di_luar_pos" or tx.pos_rab_id == null:
            append(temuanBaru, Finding(tx.id, "R-04", "kritis", perlu_klarifikasi=true))
        else:
            rab = posRABMap[tx.pos_rab_id]
            maxUnit = roundHalfUp(rab.harga_satuan * (100 + aturan.toleransi_selisih_harga_persen) / 100)
            if tx.harga_satuan > maxUnit:
                append(temuanBaru, Finding(tx.id, "R-02", "peringatan", perlu_klarifikasi=true))
            if serapanPerPos[rab.id] > rab.total_anggaran:
                append(temuanBaru, Finding(tx.id, "R-03", "kritis", perlu_klarifikasi=false))

        // R-05 / R-06: Syarat bukti ormawa
        if tx.total_nominal >= aturan.ambang_wajib_stempel_ttd and tx.ada_stempel_atau_ttd != "ya":
            append(temuanBaru, Finding(tx.id, "R-05", "peringatan", perlu_klarifikasi=true))
        if tx.metode_pembayaran in ("qris", "transfer")
           and tx.total_nominal >= aturan.ambang_wajib_rincian_qris
           and tx.kelengkapan_rincian_item != "lengkap":
            append(temuanBaru, Finding(tx.id, "R-06", "peringatan", perlu_klarifikasi=true))

    // Deduplikasi saat re-check:
    // Pertahankan keputusan lama bila (transaksi_id, kode_aturan) sama & data pemicu belum berubah;
    // Tandai temuan lama 'dikoreksi' bila tidak lagi terpicu setelah koreksi Bendahara.
    return mergeWithExistingFindings(temuanBaru)
```

---

## 7. Sanitasi Keluaran Spreadsheet & Invarian State (`DR-SAN`, `DR-STATE`, `DR-PRIV`)

### 7.1 Sanitasi *Excel Formula Injection* (`DR-SAN-01` → `SEC-09`, `THR-09`)
Setiap string teks yang berasal dari pengguna atau hasil OCR (nama merchant, uraian, catatan, penjelasan temuan, draf klarifikasi) **wajib** disanitasi sebelum ditulis ke sel `excelize`:
```text
function SanitizeExcelCell(s string) string:
    if s != "" and s[0] in ('=', '+', '-', '@', '\t', '\r'):
        return "'" + s
    return s
```
Sel rumus Excel (`=D2*F2`, `=SUMIF(...)`, saldo berjalan) dibangun **100% dari konstanta kode Go**, bukan dari input teks pengguna.

### 7.2 Invarian Transisi State (`DR-STATE`)
| ID | Transisi | Prasyarat Wajib (Ditegakkan Backend) |
| :--- | :--- | :--- |
| **DR-STATE-01** | `draft → extracting` | Minimal `1` baris `pos_rab` AND minimal `1` baris `bukti` berstatus `uploaded`. |
| **DR-STATE-02** | `gate_1_pending → analyzing` | `0` bukti aktif menunggu ekstraksi/tanpa transaksi DAN `0` transaksi berstatus `status_gerbang_1 = 'menunggu'`. |
| **DR-STATE-03** | `gate_2_pending → generating_docs` | `0` temuan dengan `keparahan = 'kritis' AND status_gerbang_2 = 'menunggu'` AND `0` transaksi aktif dengan `status_cocok_rab = 'ambigu'` AND `aturan_bukti.perlu_periksa_ulang == false`. |
| **DR-STATE-04** | `gate_3_pending → finalized` | Tersedia pasangan `dokumen` (`xlsx` dan `docx`) versi terbaru berstatus `draft`; setelah disetujui, keduanya dikunci menjadi `final`. |
| **DR-STATE-05** | Immutability `finalized` | Saat `kegiatan.status = 'finalized'`, seluruh mutasi pada `pos_rab`, `bukti`, `transaksi`, dan `temuan` ditolak `HTTP 409 ACTIVITY_FINALIZED`. |

### 7.3 Retensi & Privasi Data Demo (`DR-PRIV`)
- **DR-PRIV-01:** Lingkungan demo lomba, tangkapan layar Lampiran A, dan `tests/dataset/` **wajib** menggunakan 100% data sintetis (nama, nomor rekening tersamar/fiktif, nomor WA fiktif, nota buatan).
- **DR-PRIV-02:** Nama objek Storage wajib UUID acak: `{organisasi_id}/{kegiatan_id}/{uuid}.{ext}` (tidak pernah menggunakan `nama_file_asli`).
- **DR-PRIV-03:** `jejak_audit` bersifat *append-only* tanpa masa kedaluwarsa selama kegiatan ada.
