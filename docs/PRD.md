# Product Requirement Document (PRD) — LPJin v1.0 (MVP)

> **Rujukan analisa:** [01-analisa-proposal.md](file:///Users/rian/Documents/lpjin/docs/01-analisa-proposal.md)  
> **Proposal sumber:** `SoftDev_Kami Ke Sini Naik Onta_Mochamad Triandra Andantyo_Proposal.pdf`

---

## 1. Metadata Dokumen, Ringkasan Produk, & Ruang Lingkup

### 1.1 Metadata

| Atribut | Nilai |
| :--- | :--- |
| **Nama Produk** | **LPJin** (*Agen Kecerdasan Buatan Kolaboratif untuk Pemeriksaan Kepatuhan dan Penyusunan LPJ Dana Kegiatan Mahasiswa*) |
| **Versi Dokumen** | `1.0.0` (MVP Pragmatis Kompetisi Tech League 2026 — SoftDev) |
| **Tanggal** | 28 Desember 2026 |
| **Tim Pengembang** | Kami Ke Sini Naik Onta — Universitas Gunadarma |
| **Status** | *Siap Bangun* (rujukan tunggal untuk backend Go, frontend PWA, QA, & AI coding agent) |
| **Lingkungan Demo** | Data sintetis (tanpa data pribadi/keuangan asli ormawa, sesuai Subbab 3.5) |

### 1.2 *Problem Statement* & *Value Proposition*

Berdasarkan survei tim (11–13 Des 2026, `n = 11` bendahara/mantan bendahara dari 7 perguruan tinggi):
- **10/11 responden** pernah mengalami bukti transaksi hilang atau tidak lengkap.
- **10/11 responden** harus merevisi LPJ ≥ 1 kali (**4/11** merevisi ≥ 3 kali).
- **6/11 responden** memerlukan waktu **> 1 hari** untuk menyusun satu LPJ.
- **9/11 responden** menyusun RAB rinci hingga **harga satuan**, namun alat komersial hanya memantau plafon periodik.
- **11/11 responden** mengkhawatirkan akurasi pembacaan nota otomatis, sehingga *Human-in-the-Loop* (HITL) bukan fitur tambahan, melainkan syarat adopsi.

**Value Proposition LPJin:** Mengubah alur pemeriksaan bukti yang reaktif (baru ketahuan salah di akhir) menjadi alur kolaboratif proaktif: agen AI membaca bukti, mencocokkannya per item/harga satuan RAB, menandai anomali sesuai aturan ormawa, dan menyusun draf buku kas (`.xlsx`) serta LPJ (`.docx`), sementara **setiap hasil baru menjadi final setelah disetujui Bendahara melalui 3 gerbang persetujuan dengan jejak audit lengkap**.

### 1.3 Matriks Ruang Lingkup

| Kategori | Fitur / Batasan |
| :--- | :--- |
| **In-Scope MVP — P0 (Wajib Demo)** | 1. Autentikasi Supabase Auth + RBAC dasar (`bendahara` & `peninjau`) per `ORGANISASI`.<br>2. Manajemen 1+ `KEGIATAN` & konfigurasi aturan syarat bukti ormawa.<br>3. Input RAB via upload templat `.xlsx`/`.csv` **dan** form manual CRUD.<br>4. Unggah bukti (foto/scan nota, struk, screenshot transfer/QRIS, PDF halaman-1) + cek kualitas foto dasar + hash SHA-256.<br>5. Eksekusi agen async (`baca_bukti` → **Gerbang 1** → `cocokkan_rab` + `periksa_bukti` → cabang kondisional `minta_klarifikasi` → **Gerbang 2** → `buat_xlsx` + `buat_docx` → **Gerbang 3**).<br>6. *Split-pane review* Gerbang 1 dengan *confidence score* per kolom + koreksi/input manual.<br>7. Gerbang 2 dengan keputusan per temuan, *override* Pos RAB, dan draf pesan klarifikasi terkunci hingga disetujui (buka *Salin*, `wa.me`, `mailto:`).<br>8. Ekspor `.xlsx` (4 sheet berumus) & `.docx` (1 templat standar ormawa kompatibel `godocx v0.1.5`) berversi.<br>9. Jejak audit (`JEJAK_AUDIT`) kronologis atas semua *tool call* dan keputusan manusia.<br>10. PWA installable & responsif (mobile-first upload, desktop split-pane review). |
| **In-Scope MVP — P1 (Penguat Nilai Lomba)** | 1. *Command bar* instruksi tingkat tinggi (`"Susun LPJ kegiatan ini"`) dengan timeline eksekusi agen *real-time* (SSE).<br>2. Dukungan *split* 1 nota multi-item ke beberapa `TRANSAKSI` lintas Pos RAB.<br>3. Tombol batch *"Setujui Semua yang Keyakinan ≥ 0.90 & Lulus Cek Aritmetika"* di Gerbang 1.<br>4. Deteksi peringatan awal duplikat berbasis SHA-256 dan kemiripan `(tanggal, nominal, merchant)`. |
| **Explicitly Out-of-Scope (Subbab 1.5)** | 1. Melakukan pembayaran / transfer dana.<br>2. Mengakses rekening bank / *open banking*.<br>3. Perhitungan & pelaporan pajak.<br>4. Jaminan deteksi 100% seluruh bentuk kecurangan (*fraud*).<br>5. Integrasi langsung dengan sistem kampus (SIMORA/SIAKAD).<br>6. Otomasi kirim pesan WhatsApp Business API / SMTP server-side. |
| **Post-MVP Roadmap (Subbab 5.3)** | Multi-templat LPJ kustom per organisasi (*v1.5*), peran panitia pengunggah bukti mandiri (*v1.5*), deteksi bukti ganda visual/perceptual hash (*v1.5*), integrasi API sistem kampus (*v2.0*), dan perluasan ke organisasi kepemudaan/komunitas (*v2.0*). |

---

## 2. Persona, Peran Pengguna, & Matriks RBAC

### 2.1 Persona

1. **Rania — Bendahara Kepanitiaan/Ormawa (Pengguna Utama, `bendahara`)**
   - *Konteks:* Mahasiswa aktif yang mengelola dana kegiatan Rp5–50 juta, menerima puluhan foto nota lewat grup WhatsApp panitia, bekerja dari laptop untuk menyusun LPJ dan sesekali ponsel untuk memotret nota kertas.
   - *Tujuan:* Memastikan semua bukti sah terhadap RAB dan aturan kampus tanpa begadang merevisi LPJ berulang kali.
   - *Kekhawatiran:* AI salah baca angka nol pada nota buram, atau mengirim pesan yang salah nada ke panitia.
2. **Bagas — Ketua Pelaksana / Pembina / Auditor Internal (`peninjau`, *Read-Only*)**
   - *Konteks:* Membutuhkan visibilitas progres realisasi anggaran, daftar anomali, jejak audit, serta dokumen final tanpa mengubah data transaksi atau memotong gerbang persetujuan Bendahara.

### 2.2 Matriks Izin (*Permission Matrix*)

| Aksi Sistem | `bendahara` | `peninjau` | Non-Anggota Organisasi |
| :--- | :---: | :---: | :---: |
| Buat/ubah `ORGANISASI` & undang anggota | Ya | Tidak | Tidak |
| Buat/ubah `KEGIATAN` & `aturan_bukti` | Ya | Tidak | Tidak |
| Import/CRUD `POS_RAB` | Ya | Lihat saja | Tidak |
| Unggah/hapus `BUKTI` | Ya | Lihat saja | Tidak |
| Jalankan orkestrator agen (`POST /agent/runs`) | Ya | Tidak | Tidak |
| Lihat status agen & hasil ekstraksi/temuan | Ya | Ya | Tidak |
| Putuskan **Gerbang 1, 2, dan 3** | **Ya** | Tidak | Tidak |
| *Override* pemetaan Pos RAB / input manual | Ya | Tidak | Tidak |
| Salin / buka deep-link `wa.me` / `mailto:` klarifikasi (setelah Gerbang 2) | Ya | Lihat draf saja | Tidak |
| Unduh `XLSX` & `DOCX` draf/final | Ya | Hanya status `finalized` | Tidak |
| Baca `JEJAK_AUDIT` | Ya | Ya | Tidak |

---

## 3. Alur Kerja End-to-End, Interaksi Agentic, & State Machine 3 Gerbang HITL

### 3.1 Diagram Alur Kerja Lengkap (Menutup *AUD-02* & *AUD-03*)

```mermaid
flowchart TD
    A["1. Setup Kegiatan, Aturan Bukti, Upload RAB & Bukti"] --> B["Instruksi Bendahara: Susun LPJ kegiatan ini"]
    B --> C["2. Ekstraksi Async: baca_bukti per bukti"]
    C --> D["Cek Aritmetika & Confidence Score di Go"]
    D --> G1{"Gerbang 1: Setujui hasil ekstraksi?"}
    G1 -- "Koreksi / Input Manual" --> M1["Koreksi data transaksi (verifikasi ulang Go)"]
    M1 --> G1
    G1 -- "Tolak bukti" --> R1["Tandai bukti ditolak / unggah ulang"]
    R1 --> C
    G1 -- "Setujui" --> E["3. Analisis Otomatis: cocokkan_rab & periksa_bukti"]
    E --> Q{"Ada temuan perlu klarifikasi?"}
    Q -- "Ya" --> F["4. minta_klarifikasi: susun draf pesan terkunci"]
    Q -- "Tidak (0 anomali)" --> G2{"Gerbang 2: Terima temuan & pemetaan RAB?"}
    F --> G2
    G2 -- "Override Pos RAB / Koreksi data" --> M2["Periksa ulang: cocokkan_rab & periksa_bukti"]
    M2 --> E
    G2 -- "Tolak temuan (wajib alasan)" --> G2
    G2 -- "Setujui Gerbang 2" --> K["Buka aksi Salin / WA / Email klarifikasi (jika ada)"]
    K --> H["5. Susun Dokumen: buat_xlsx & buat_docx (Go deterministik + narasi AI)"]
    H --> G3{"Gerbang 3: Setujui dokumen akhir?"}
    G3 -- "Minta revisi + catatan" --> H
    G3 -- "Setujui & Finalisasi" --> Z["Dokumen FINAL terkunci & siap diunduh"]
```

### 3.2 *State Machine* `KEGIATAN` / Sesi Agen

```mermaid
stateDiagram-v2
    [*] --> draft
    draft --> extracting: trigger "Susun LPJ" (RAB + >=1 bukti)
    extracting --> gate_1_pending: semua baca_bukti selesai/fallback manual
    gate_1_pending --> gate_1_pending: koreksi item / tolak bukti
    gate_1_pending --> extracting: unggah bukti baru & ekstraksi ulang
    gate_1_pending --> analyzing: Bendahara setujui Gerbang 1
    analyzing --> gate_2_pending: cocokkan_rab + periksa_bukti (+ minta_klarifikasi jika perlu)
    gate_2_pending --> analyzing: koreksi data / override Pos RAB (re-check)
    gate_2_pending --> gate_2_pending: terima/tolak temuan (wajib alasan)
    gate_2_pending --> generating_docs: Bendahara setujui Gerbang 2 (0 temuan kritis menunggu)
    generating_docs --> gate_3_pending: buat_xlsx + buat_docx selesai (versi vN)
    gate_3_pending --> generating_docs: minta revisi (versi vN+1)
    gate_3_pending --> finalized: Bendahara setujui Gerbang 3
    finalized --> [*]
```

### 3.3 Pola UX Hibrida: *Agent Command Bar* + *Guided Workspace*

Agar terasa benar-benar *agentic* sekaligus mudah dioperasikan mahasiswa tanpa membingungkan:
- **Sisi kiri / atas (Guided Stepper):** 5 tahap jelas (`1. Persiapan & Bukti` → `2. Gerbang 1: Ekstraksi` → `3. Gerbang 2: Kepatuhan` → `4. Gerbang 3: Dokumen` → `5. Selesai & Audit`).
- **Panel agen (Command & Execution Timeline):** Input perintah tunggal (mis. *"Susun LPJ kegiatan ini"*, *"Periksa ulang transaksi yang baru saya ubah"*, atau *"Buat ulang draf LPJ dengan catatan perbaikan narasi"*). Saat berjalan, panel menampilkan *step card* transparan: nama *tool*, status (`queued`/`running`/`waiting_gate`/`done`/`failed`), durasi, model `deepseek-flash` untuk panggilan AI atau penanda input manual, dan ringkasan hasil.

**Hard Gate Rule (ditegakkan di backend, bukan hanya UI):**
- Endpoint `buat_xlsx` / `buat_docx` **WAJIB** mengembalikan `HTTP 409 Conflict` bila Gerbang 2 belum berstatus `disetujui`.
- Endpoint unduh final (`.xlsx`/`.docx` untuk peran `peninjau` atau tautan paket final) **WAJIB** mengembalikan `HTTP 409 Conflict` bila Gerbang 3 belum `disetujui`.
- Tombol *Salin*, `wa.me`, dan `mailto:` pada klarifikasi **WAJIB** terkunci (serta endpoint `mark-sent` menolak `HTTP 409`) sebelum Bendahara menyetujui item klarifikasi tersebut di Gerbang 2.

---

## 4. Kebutuhan Fungsional Detail (`FR-01` s.d. `FR-10`)

### `FR-01` — Autentikasi, Organisasi, Kegiatan, & Aturan Syarat Bukti Ormawa (`P0`)
- **Deskripsi:** Pengguna masuk menggunakan Supabase Auth (email & kata sandi), membuat/memilih `ORGANISASI`, membuat `KEGIATAN` beserta profil pengesahan LPJ dan aturan bukti ormawa yang dapat disesuaikan.
- **Aturan Bisnis:**
  - Setiap `KEGIATAN` memiliki: `nama`, `deskripsi`, `tanggal_mulai`, `tanggal_selesai`, `pagu_dana` (`BIGINT` Rupiah), `nama_ketua`, `nama_bendahara`, `nama_pembina`, `kuota_bukti` (default `50`), dan relasi ke 1 konfigurasi `aturan_bukti`.
  - Default `aturan_bukti` (dapat diubah Bendahara sebelum/saat Gerbang 2):
    - `toleransi_hari_pra_kegiatan`: `7` hari (untuk DP/pembelian H-7).
    - `toleransi_hari_pasca_kegiatan`: `3` hari.
    - `ambang_wajib_stempel_atau_ttd`: `Rp100.000`.
    - `wajib_rincian_item_qris_di_atas`: `Rp50.000`.
    - `toleransi_selisih_harga_persen`: `0` (bisa diubah mis. `5%`).
    - `izinkan_biaya_admin_maks`: `Rp10.000`.
    - `kategori_wajib_bukti`: `["konsumsi","perlengkapan","transportasi","publikasi","lainnya"]`.
- **Acceptance Criteria:**
  1. Pengguna baru dapat registrasi, membuat organisasi, dan otomatis memperoleh peran `bendahara`.
  2. Pengguna dari organisasi A tidak dapat membaca/mengubah kegiatan organisasi B (`HTTP 403`/`404` & terblokir RLS PostgreSQL).
  3. Perubahan `aturan_bukti` setelah analisis memicu status `perlu_periksa_ulang` dan dicatat di `JEJAK_AUDIT`.

### `FR-02` — Input & Manajemen RAB (`P0`)
- **Deskripsi:** Bendahara dapat mengunduh templat `.xlsx`/`.csv`, mengunggah berkas RAB, memvalidasi pratinjau per baris, serta menambah/mengubah/menghapus Pos RAB secara manual melalui form UI.
- **Kolom Templat RAB:** `kode_pos` (opsional, auto-generate mis. `POS-01`), `nama_pos` (wajib), `kategori` (wajib), `qty` (angka > 0), `satuan` (mis. `box`, `pcs`, `paket`), `harga_satuan` (bilangan bulat Rupiah > 0), `catatan` (opsional).
- **Aturan Bisnis:**
  - `total_anggaran = ROUND(qty * harga_satuan)` dihitung otomatis di server Go (nilai kolom total dari file Excel diabaikan jika tidak konsisten dan ditampilkan sebagai peringatan).
  - Format header tidak peka huruf besar/kecil; baris kosong diabaikan.
- **Acceptance Criteria:**
  1. Upload RAB 15 baris valid berhasil disimpan dalam < 2 detik dan menampilkan total RAB kegiatan yang cocok dengan jumlah per baris.
  2. Jika ada baris invalid (mis. `harga_satuan = -5000` atau `nama_pos` kosong), backend mengembalikan daftar error spesifik per nomor baris tanpa menyimpan parsial.
  3. CRUD manual pada form Pos RAB langsung memperbarui `total_anggaran` dan `pagu_dana` vs `total_rab` indicator.

### `FR-03` — Unggah & Manajemen Bukti Transaksi (`P0`)
- **Deskripsi:** Bendahara mengunggah foto/scan nota kertas, struk digital, tangkapan layar transfer/QRIS, atau PDF halaman pertama melalui *drag-and-drop* desktop maupun kamera/galeri mobile PWA.
- **Aturan Bisnis:**
  - Format diizinkan: `image/jpeg`, `image/png`, `image/webp`, `application/pdf` (konversi halaman 1 atau ekstraksi teks/image untuk PDF).
  - Batas: **maks 20 file per batch upload**, **maks 5 MB per file**, **maks 50 bukti aktif per kegiatan** (menyesuaikan `kuota_bukti`).
  - Validasi *magic bytes* di backend Go (tidak mempercayai ekstensi file semata).
  - Hitung `file_sha256` di backend: bila identik dengan bukti aktif lain di kegiatan yang sama, beri status peringatan `duplikat_file` (tidak otomatis diblokir agar pengguna bisa memutuskan di Gerbang 1/2).
  - **Cek kualitas gambar di browser (client-side canvas):** deteksi resolusi rendah (`< 600px` sisi terpanjang) atau skor ketajaman (*Laplacian variance*) rendah → tampilkan *warning badge* `"Foto berpotensi buram — pertimbangkan foto ulang"`, tetapi tetap izinkan unggah.
  - Metadata opsional per bukti: `nama_panitia`, `kontak_wa` (normalisasi ke format `628...`), `email_panitia`, `metode_pembayaran` (`transfer`/`qris`/`tunai`/`lainnya`), `catatan_pengunggah`.
- **Acceptance Criteria:**
  1. File non-gambar/bukan PDF (mis. `.exe` yang diubah menjadi `.jpg`) ditolak `HTTP 415`.
  2. Upload ke-51 pada kegiatan berkuota 50 ditolak `HTTP 422` dengan pesan kuota jelas.
  3. Seluruh file disimpan di *private bucket* Supabase Storage; akses tampilan hanya via *signed URL* berumur 15 menit.

### `FR-04` — Ekstraksi & Klasifikasi Bukti (`baca_bukti`) + Gerbang Persetujuan 1 (`P0`)
- **Deskripsi:** Orkestrator memanggil `baca_bukti` secara asinkron untuk setiap bukti berstatus `uploaded`, mengekstrak kolom terstruktur beserta *confidence score*, lalu berhenti di **Gerbang 1** agar Bendahara menyetujui/mengoreksi.
- **Data Ekstraksi Minimum:** `tanggal_transaksi`, `nama_merchant`, `metode_pembayaran`, `daftar_item` (`nama`, `qty`, `satuan`, `harga_satuan`, `subtotal`), `pajak`, `biaya_admin`, `diskon`, `total_nominal`, `kategori_saran`, `indikator_stempel_atau_ttd` (`ya`/`tidak`/`tidak_terlihat`), `indikator_rincian_item` (`lengkap`/`ringkas`/`tidak_ada`), `confidence_per_field`, dan `catatan_kualitas`.
- **Aturan Bisnis:**
  - Setiap field dengan `confidence < 0.80` **wajib** diberi sorotan warna kuning/merah di UI agar diperiksa Bendahara.
  - Backend Go menjalankan cek aritmetika: `abs((sum(item.subtotal) + pajak + biaya_admin - diskon) - total_nominal) > 100`. Jika meleset, tandai `selisih_aritmetika = true` dan wajibkan pemeriksaan manual.
  - **Mode Split (`P1`):** Bila 1 nota berisi item untuk 2+ Pos RAB berbeda, Bendahara dapat menekan **"Pisah Transaksi"** sehingga 1 `BUKTI` menghasilkan 2+ baris `TRANSAKSI` (validasi total gabungan ≤ total nota).
  - **Mode Input Manual (`P0`):** Jika ekstraksi dengan DeepSeek-V4.1-Flash gagal setelah percobaan ulang yang berlaku atau *circuit breaker* sedang terbuka, status bukti menjadi `failed` dan tombol **Isi Manual** tersedia.
- **UI Gerbang 1 (Desktop *Split-Pane*):**
  - Panel kiri: viewer gambar/PDF dengan *zoom*, *rotate 90°*, dan indikator kualitas foto.
  - Panel kanan: form terstruktur dengan *badge confidence* per field, tabel *line items* yang dapat diedit, serta tombol: `Setujui`, `Simpan Koreksi & Setujui`, `Tolak Bukti` (wajib alasan).
  - Aksi massal (`P1`): *"Setujui Semua Transaksi Bersih"* (hanya berlaku bagi item dengan `confidence_min >= 0.90`, `selisih_aritmetika == false`, dan bukan duplikat).
- **Acceptance Criteria:**
  1. Seluruh transaksi hasil `baca_bukti` tersimpan dengan status awal `menunggu_gerbang_1`.
  2. Bendahara tidak dapat melanjutkan ke Gerbang 2 selama masih ada bukti aktif berstatus `menunggu_gerbang_1` (tombol lanjut menampilkan jumlah item yang belum diputuskan).
  3. Koreksi angka oleh Bendahara menyimpan nilai sebelum & sesudah (`diff`) ke `JEJAK_AUDIT`.

### `FR-05` — Pencocokan per Item RAB (`cocokkan_rab`) (`P0`)
- **Deskripsi:** Setelah Gerbang 1 disetujui, agen mencocokkan setiap `TRANSAKSI` (`disetujui_g1`) dengan `POS_RAB` menggunakan penalaran semantik AI yang diverifikasi ulang secara matematis oleh Go.
- **Status Pencocokan:**
  - `sesuai`: Pos RAB cocok, harga satuan dan akumulasi serapan pos dalam batas toleransi.
  - `selisih`: Pos RAB cocok, namun harga satuan atau total serapan melebihi batas toleransi (`selisih_nominal` dihitung eksak di Go).
  - `di_luar_pos`: Item tidak tercantum di Pos RAB mana pun (`pos_rab_id = NULL`).
  - `ambigu`: Ada ≥ 2 kandidat Pos RAB dengan skor kemiripan berdekatan atau deskripsi item terlalu umum (mis. `"pembelian toko ABC"`).
- **Kendali Bendahara (menutup *AUD-02*):** Meskipun `cocokkan_rab` berjalan otomatis tanpa gerbang terpisah, seluruh hasil `ambigu` dan `di_luar_pos` ditampilkan di tab **Pemetaan RAB pada Gerbang 2** lengkap dengan *dropdown* pemetaan manual. Perubahan pemetaan otomatis memicu *re-check* `periksa_bukti`.
- **Acceptance Criteria:**
  1. Total serapan per Pos RAB (`SUM(nominal)` dari transaksi yang dipetakan) selalu dihitung ulang secara deterministik di Go.
  2. Transaksi berstatus `ambigu` tidak boleh lolos ke `buat_xlsx` sebelum dipetakan ke sebuah Pos RAB atau ditandai eksplisit sebagai `di_luar_pos` yang disetujui Bendahara.

### `FR-06` — Pemeriksaan Kepatuhan & Anomali (`periksa_bukti`) (`P0`)
- **Deskripsi:** Memeriksa setiap transaksi terhadap 9 aturan kepatuhan (kombinasi aturan deterministik Go dan penalaran kontekstual AI), lalu menghasilkan entitas `TEMUAN` beserta bukti, Pos RAB, aturan yang dilanggar, alasan jelas, tingkat keparahan, dan saran tindak lanjut.

| Kode | Jenis Pemeriksaan | Eksekusi | Tingkat Keparahan Default | Contoh Pemicu |
| :--- | :--- | :---: | :---: | :--- |
| `R-01` | Tanggal di luar periode kegiatan (di luar toleransi pra/pasca) | **Go** | `kritis` | Nota bertanggal 30 hari sebelum acara |
| `R-02` | Harga satuan melebihi RAB di atas toleransi persen | **Go** | `peringatan` | RAB Rp25.000/box, nota Rp30.000/box |
| `R-03` | Total realisasi Pos RAB melebihi pagu pos | **Go** | `kritis` | Pagu Konsumsi Rp1.000.000, realisasi Rp1.250.000 |
| `R-04` | Item di luar Pos RAB (`di_luar_pos`) | **Go + AI** | `kritis` | Pembelian barang pribadi/tidak relevan dengan RAB |
| `R-05` | Syarat stempel/tanda tangan tidak terpenuhi (nominal ≥ ambang) | **AI (cek visual) + Go** | `peringatan` | Kwitansi Rp250.000 tanpa tanda tangan/stempel |
| `R-06` | Struk QRIS/transfer tanpa rincian item (nominal ≥ ambang) | **Go + AI** | `peringatan` | Screenshot QRIS Rp180.000 tanpa nota belanja |
| `R-07` | Duplikasi bukti (SHA-256 identik atau tanggal+nominal+merchant sama) | **Go** | `kritis` | File yang sama diunggah 2 kali |
| `R-08` | Selisih aritmetika nota atau kolom wajib kosong | **Go** | `kritis` | `qty × harga ≠ subtotal` atau tanggal tidak terbaca |
| `R-09` | Deskripsi transaksi ambigu / tidak sesuai konteks kegiatan | **AI** | `info` / `peringatan` | Keterangan `"jasa lain-lain"` tanpa rincian |

- **Acceptance Criteria:**
  1. Setiap `TEMUAN` memuat rujukan `transaksi_id`, `bukti_id`, `pos_rab_id` (jika ada), `kode_aturan`, `keparahan`, `penjelasan`, dan `saran_tindak_lanjut`.
  2. Jika 0 temuan dihasilkan, alur **melompati `minta_klarifikasi`** dan langsung masuk ke ringkasan Gerbang 2 dengan status *"Semua bukti patuh"* (menutup *AUD-03*).

### `FR-07` — Draf Klarifikasi (`minta_klarifikasi`) + Gerbang Persetujuan 2 (`P0`)
- **Deskripsi:** Untuk setiap temuan berstatus `perlu_klarifikasi` (atau yang dipilih Bendahara), agen menyusun draf pesan klarifikasi dalam Bahasa Indonesia yang sopan, singkat, menyebut nama kegiatan, item, nominal, tanggal, masalah spesifik, dan bukti susulan yang diminta.
- **Aturan Bisnis Gerbang 2:**
  - Keputusan per `TEMUAN`:
    - `terima`: menyetujui temuan (jika butuh tindak lanjut ke panitia, draf klarifikasi menjadi siap dikirim setelah Gerbang 2 disetujui).
    - `tolak`: menolak temuan (*false positive* atau kebijakan khusus) — **wajib isi alasan tertulis** (min. 10 karakter) yang dicatat ke `JEJAK_AUDIT`.
    - `koreksi`: membuka form edit transaksi / *override* Pos RAB lalu otomatis memicu `re-check` Tahap 3.
  - **Hard Lock Pengiriman Klarifikasi (menutup *AUD-04*):** Sebelum Bendahara menyetujui Gerbang 2, tombol *Salin Pesan*, *Kirim via WhatsApp* (`https://wa.me/{kontak_wa}?text={url_encoded}`), dan *Kirim via Email* (`mailto:{email}?subject=...&body=...`) berstatus **terkunci**.
  - Pelacakan status klarifikasi: `draft_terkunci` → `siap_kirim` → `terkirim` (ditandai manual oleh Bendahara setelah kirim) → `selesai_terklarifikasi` / `dilewati`.
  - **Syarat lolos Gerbang 2:** Tidak ada `TEMUAN` berkeparahan `kritis` yang masih berstatus `menunggu`, dan tidak ada `TRANSAKSI` berstatus `ambigu` yang belum ditentukan status pos-nya.
- **Acceptance Criteria:**
  1. Draf pesan klarifikasi menyertakan nama panitia (jika tersedia), nilai nominal berformat Rupiah, dan alasan spesifik temuan.
  2. Aksi `tolak` tanpa catatan alasan ≥ 10 karakter ditolak `HTTP 422`.
  3. Menutup Gerbang 2 berhasil memindahkan state kegiatan ke `generating_docs` saat Bendahara menekan *"Setujui Gerbang 2 & Susun Dokumen"*.

### `FR-08` — Penyusunan Buku Kas XLSX (`buat_xlsx`) (`P0`)
- **Deskripsi:** Backend Go menggunakan `excelize v2.11.1` untuk membangun berkas `.xlsx` yang kompatibel dibuka di Microsoft Excel maupun Google Sheets, **hanya** dari transaksi yang disetujui pada Gerbang 1–2.
- **Spesifikasi 4 Sheet Wajib:**
  1. **`Ringkasan RAB vs Realisasi`:** Kode Pos, Nama Pos, Kategori, Qty RAB, Satuan, Harga Satuan RAB, Total Anggaran (`=D*F`), Total Realisasi (`=SUMIF(...)`), Sisa/Defisit (`=G-H`), Serapan % (`=IF(G>0,H/G,0)`), Status. Dilengkapi baris `TOTAL` dan ringkasan `Pagu Dana Diterima`, `Total Realisasi`, `Saldo Akhir`.
  2. **`Buku Kas Umum`:** No, Tanggal, No. Bukti (`BKT-001`), Kode Pos RAB, Kategori, Uraian Transaksi, Merchant, Metode Bayar, Penerimaan (Rp), Pengeluaran (Rp), Saldo Berjalan (rumus Excel), Status Kepatuhan, Nama Panitia, Catatan Bendahara.
  3. **`Temuan & Klarifikasi`:** ID Temuan, No. Bukti, Kode Aturan, Keparahan, Penjelasan, Keputusan Bendahara, Alasan/Catatan, Status Klarifikasi, Draf Pesan.
  4. **`Jejak Audit`:** Waktu (WIB), Aktor (`agen` / `nama bendahara`), Jenis Aksi, Tool/Gerbang, Ringkasan, Status.
- **Aturan Format:** Format mata uang `Rp #,##0`, header tebal berwarna kontras, *freeze pane* baris header, *auto-width* kolom terhitung, tanpa *macro*.
- **Acceptance Criteria:**
  1. Berkas `.xlsx` terbuka tanpa peringatan *corrupt/repair* di Excel dan Google Sheets.
  2. Jumlah `SUM(Pengeluaran)` pada Sheet 2 identik 100% dengan jumlah `SUM(Total Realisasi)` pada Sheet 1 (validasi internal Go sebelum upload ke Storage).

### `FR-09` — Penyusunan Dokumen LPJ DOCX (`buat_docx`) + Gerbang Persetujuan 3 (`P0`)
- **Deskripsi:** Backend Go menggunakan `godocx v0.1.5` untuk membangun draf dokumen LPJ dalam 1 templat standar ormawa/Universitas Gunadarma.
- **Struktur Bab LPJ Standar:**
  1. Halaman Sampul / Judul (nama organisasi, nama kegiatan, periode, tahun).
  2. **BAB I — Pendahuluan & Ringkasan Pelaksanaan** (narasi ringkas 1–2 paragraf yang dihasilkan AI **hanya** dari fakta terverifikasi — *guardrail* melarang AI mengarang angka).
  3. **BAB II — Ringkasan Realisasi Anggaran** (tabel Pagu vs Realisasi per Pos RAB + saldo akhir; seluruh angka disuntikkan langsung oleh kode Go).
  4. **BAB III — Rincian Pengeluaran & Catatan Kepatuhan** (tabel daftar transaksi disetujui + ringkasan temuan/keputusan Bendahara).
  5. **BAB IV — Penutup & Lembar Pengesahan** (tempat tanggal, blok tanda tangan Ketua Pelaksana, Bendahara, dan Pembina).
  6. **Lampiran — Bukti Transaksi** (kode bukti, uraian, nominal, tanggal, dan gambar bukti yang telah di-*resize* proporsional secara manual oleh helper Go agar tidak terdistorsi).
- **Kesesuaian `godocx v0.1.5` (menutup *AUD-07*):** Gunakan tabel datar tanpa *nested table* / *cell merge* kompleks, satu header/footer sederhana, dan buat dokumen baru dari nol (*programmatic builder*) — bukan *round-trip* file `.docx` berdesain kompleks.
- **Gerbang 3 (Finalisasi):**
  - PWA menampilkan pratinjau terstruktur HTML dari isi LPJ + ringkasan XLSX + tombol unduh pratinjau berlabel `DRAF vN`.
  - Bendahara memilih: **`Setujui & Finalisasi`** (dokumen dikunci `FINAL`, tombol unduh paket `.xlsx` + `.docx` aktif) atau **`Minta Revisi`** (wajib catatan revisi → menghasilkan versi `vN+1`).
- **Acceptance Criteria:**
  1. File `.docx` terbuka bersih di Microsoft Word/LibreOffice/Google Docs lengkap dengan gambar lampiran tidak terdistorsi.
  2. Setiap permintaan revisi mempertahankan riwayat versi sebelumnya (`v1`, `v2`, ...) di tabel `dokumen`.

### `FR-10` — Jejak Audit (`JEJAK_AUDIT`) & Transparansi Agen (`P0`)
- **Deskripsi:** Mencatat setiap pemanggilan *tool* agen, kegagalan panggilan DeepSeek, hasil validasi skema, dan seluruh keputusan manusia (setuju/koreksi/tolak/override) secara *append-only*.
- **Acceptance Criteria:**
  1. Tidak ada endpoint `PUT`/`DELETE` untuk tabel `jejak_audit`.
  2. UI menampilkan filter berdasarkan aktor (`semua`/`agen`/`bendahara`), tipe (`tool_call`/`gerbang`/`klarifikasi`/`dokumen`), dan pencarian kata kunci.

---

## 5. Arsitektur Agen AI, Integrasi DeepSeek, & Kontrak 6 Tool

### 5.1 Integrasi DeepSeek melalui `AIProvider` (Menutup *AUD-01*)

LPJin menggunakan **DeepSeek-V4.1-Flash** (`deepseek-flash`) sebagai satu-satunya model AI. Seluruh komunikasi AI melewati interface `AIProvider` di Go menggunakan `net/http` (format OpenAI-compatible Chat Completions).

```go
type AIProvider interface {
    Name() string
    ChatJSON(ctx context.Context, req ChatRequest, schema json.RawMessage) (ChatResponse, error)
    ChatWithTools(ctx context.Context, req ChatRequest, tools []ToolDef) (ChatResponse, error)
}
```

| Endpoint | Model ID | Kemampuan Kunci | Timeout & Retry |
| :--- | :--- | :--- | :--- |
| `https://api.deepseek.com/chat/completions` | **`deepseek-flash`** (DeepSeek-V4.1-Flash) | *Native multimodal vision* (`DeepSeek-ViT`), *tool calling*, `response_format: json_schema`, 1M context, *prompt caching* | Timeout 30s, max 2 retry (*exponential backoff* 1s, 3s) |

- **Circuit Breaker:** Setelah 3 kegagalan DeepSeek berturut-turut dalam 60 detik, hentikan sementara panggilan selama 120 detik, lalu uji kembali layanan DeepSeek dengan satu permintaan. Jika ekstraksi gagal, Bendahara dapat memilih **Isi Manual** di Gerbang 1.
- **Optimasi Prompt Caching:** Letakkan *system prompt* dan definisi 6 *tool* secara statis tanpa timestamp dinamis di awal array `messages` agar *cache hit rate* tinggi.

### 5.2 Pemisahan *AI Reasoning* vs *Deterministic Go Execution* (Menutup *AUD-10*)

| Tool | Tugas AI (LLM Multimodal) | Tugas Deterministik Go (Sumber Kebenaran) |
| :--- | :--- | :--- |
| `baca_bukti` | Ekstraksi OCR visual, pengelompokan item, klasifikasi kategori awal, deteksi visual stempel/TTD, *confidence score* | Validasi JSON Schema, konversi integer Rupiah, cek aritmetika `sum(items) + pajak + biaya - diskon == total`, cek hash SHA-256 |
| `cocokkan_rab` | Pencocokan semantik nama item nota ke kandidat `POS_RAB` (terutama sinonim/singkatan Indonesia) | Hitung `selisih_harga_satuan`, `selisih_persen`, total serapan pos, deteksi `ambigu`/`di_luar_pos` berdasarkan skor |
| `periksa_bukti` | Penalaran kontekstual `R-05` (kecukupan visual bukti), `R-06`, dan `R-09` (relevansi terhadap kegiatan) | Evaluasi eksak aturan `R-01`, `R-02`, `R-03`, `R-04`, `R-07`, `R-08` serta penetapan tingkat keparahan final |
| `minta_klarifikasi` | Menyusun kalimat pesan klarifikasi yang sopan, ringkas, dan kontekstual dalam Bahasa Indonesia | Validasi keberadaan angka/nama item asli, sanitasi URL `wa.me`/`mailto:`, penguncian status `draft_terkunci` hingga Gerbang 2 |
| `buat_xlsx` | *Tidak dipanggil* (murni deterministik) | Membangun 4 sheet berumus lewat `excelize v2.11.1`, cek silang total Sheet 1 vs Sheet 2 |
| `buat_docx` | Menyusun paragraf narasi ringkas Bab I Pendahuluan & Bab IV Penutup (tanpa wewenang membuat angka baru) | Verifikasi tidak ada angka liar di narasi AI, menyuntikkan seluruh tabel angka eksak & foto ter-*resize* lewat `godocx v0.1.5` |

### 5.3 Kontrak JSON Schema 6 Tool

#### 1. `baca_bukti` — Output Schema
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "title": "BacaBuktiOutput",
  "type": "object",
  "required": [
    "tanggal_transaksi",
    "nama_merchant",
    "metode_pembayaran",
    "daftar_item",
    "pajak",
    "biaya_admin",
    "diskon",
    "total_nominal",
    "kategori_saran",
    "ada_stempel_atau_ttd",
    "kelengkapan_rincian_item",
    "confidence_per_field"
  ],
  "additionalProperties": false,
  "properties": {
    "tanggal_transaksi": { "type": ["string", "null"], "description": "Format YYYY-MM-DD" },
    "nama_merchant": { "type": ["string", "null"] },
    "metode_pembayaran": { "type": "string", "enum": ["transfer", "qris", "tunai", "lainnya"] },
    "daftar_item": {
      "type": "array",
      "items": {
        "type": "object",
        "required": ["nama", "qty", "satuan", "harga_satuan", "subtotal"],
        "additionalProperties": false,
        "properties": {
          "nama": { "type": "string" },
          "qty": { "type": "number", "minimum": 0 },
          "satuan": { "type": "string" },
          "harga_satuan": { "type": "integer", "minimum": 0 },
          "subtotal": { "type": "integer", "minimum": 0 }
        }
      }
    },
    "pajak": { "type": "integer", "minimum": 0 },
    "biaya_admin": { "type": "integer", "minimum": 0 },
    "diskon": { "type": "integer", "minimum": 0 },
    "total_nominal": { "type": "integer", "minimum": 0 },
    "kategori_saran": {
      "type": "string",
      "enum": ["konsumsi", "perlengkapan", "transportasi", "publikasi", "operasional", "lainnya"]
    },
    "ada_stempel_atau_ttd": { "type": "string", "enum": ["ya", "tidak", "tidak_terlihat"] },
    "kelengkapan_rincian_item": { "type": "string", "enum": ["lengkap", "ringkas", "tidak_ada"] },
    "confidence_per_field": {
      "type": "object",
      "required": ["tanggal_transaksi", "nama_merchant", "total_nominal", "daftar_item"],
      "properties": {
        "tanggal_transaksi": { "type": "number", "minimum": 0, "maximum": 1 },
        "nama_merchant": { "type": "number", "minimum": 0, "maximum": 1 },
        "total_nominal": { "type": "number", "minimum": 0, "maximum": 1 },
        "daftar_item": { "type": "number", "minimum": 0, "maximum": 1 }
      }
    },
    "catatan_kualitas": { "type": "string" }
  }
}
```

#### 2. `cocokkan_rab` — Input & Output Schema
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "title": "CocokkanRabContract",
  "type": "object",
  "required": ["input", "output"],
  "properties": {
    "input": {
      "type": "object",
      "required": ["kegiatan_id", "transaksi_id", "uraian", "qty", "harga_satuan", "total_nominal", "kandidat_pos_rab"],
      "properties": {
        "kegiatan_id": { "type": "string", "format": "uuid" },
        "transaksi_id": { "type": "string", "format": "uuid" },
        "uraian": { "type": "string" },
        "qty": { "type": "number" },
        "harga_satuan": { "type": "integer" },
        "total_nominal": { "type": "integer" },
        "kandidat_pos_rab": {
          "type": "array",
          "items": {
            "type": "object",
            "required": ["pos_rab_id", "kode_pos", "nama_pos", "harga_satuan_rab", "sisa_pagu_pos"],
            "properties": {
              "pos_rab_id": { "type": "string", "format": "uuid" },
              "kode_pos": { "type": "string" },
              "nama_pos": { "type": "string" },
              "harga_satuan_rab": { "type": "integer" },
              "sisa_pagu_pos": { "type": "integer" }
            }
          }
        }
      }
    },
    "output": {
      "type": "object",
      "required": ["pos_rab_id", "status_cocok", "skor_keyakinan", "selisih_harga_satuan", "alasan"],
      "additionalProperties": false,
      "properties": {
        "pos_rab_id": { "type": ["string", "null"] },
        "status_cocok": { "type": "string", "enum": ["sesuai", "selisih", "di_luar_pos", "ambigu"] },
        "skor_keyakinan": { "type": "number", "minimum": 0, "maximum": 1 },
        "selisih_harga_satuan": { "type": "integer" },
        "kandidat_alternatif": { "type": "array", "items": { "type": "string" } },
        "alasan": { "type": "string" }
      }
    }
  }
}
```

#### 3. `periksa_bukti` — Output Schema
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "title": "PeriksaBuktiOutput",
  "type": "object",
  "required": ["transaksi_id", "status_kepatuhan", "temuan"],
  "additionalProperties": false,
  "properties": {
    "transaksi_id": { "type": "string", "format": "uuid" },
    "status_kepatuhan": { "type": "string", "enum": ["patuh", "perlu_tinjauan", "tidak_patuh"] },
    "temuan": {
      "type": "array",
      "items": {
        "type": "object",
        "required": ["kode_aturan", "keparahan", "penjelasan", "saran_tindak_lanjut", "perlu_klarifikasi"],
        "additionalProperties": false,
        "properties": {
          "kode_aturan": {
            "type": "string",
            "enum": ["R-01", "R-02", "R-03", "R-04", "R-05", "R-06", "R-07", "R-08", "R-09"]
          },
          "keparahan": { "type": "string", "enum": ["kritis", "peringatan", "info"] },
          "penjelasan": { "type": "string" },
          "saran_tindak_lanjut": { "type": "string" },
          "perlu_klarifikasi": { "type": "boolean" }
        }
      }
    }
  }
}
```

#### 4. `minta_klarifikasi` — Output Schema
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "title": "MintaKlarifikasiOutput",
  "type": "object",
  "required": ["temuan_id", "subjek_email", "draf_pesan", "bukti_tambahan_diminta"],
  "additionalProperties": false,
  "properties": {
    "temuan_id": { "type": "string", "format": "uuid" },
    "subjek_email": { "type": "string", "maxLength": 140 },
    "draf_pesan": { "type": "string", "maxLength": 1200 },
    "bukti_tambahan_diminta": {
      "type": "array",
      "items": { "type": "string" }
    }
  }
}
```

#### 5. `buat_xlsx` — Input & Output Schema
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "title": "BuatXlsxContract",
  "type": "object",
  "required": ["input", "output"],
  "properties": {
    "input": {
      "type": "object",
      "required": ["kegiatan_id", "versi"],
      "properties": {
        "kegiatan_id": { "type": "string", "format": "uuid" },
        "versi": { "type": "integer", "minimum": 1 }
      }
    },
    "output": {
      "type": "object",
      "required": ["dokumen_id", "storage_path", "total_pengeluaran", "total_baris_transaksi", "checksum_seimbang"],
      "additionalProperties": false,
      "properties": {
        "dokumen_id": { "type": "string", "format": "uuid" },
        "storage_path": { "type": "string" },
        "total_pengeluaran": { "type": "integer", "minimum": 0 },
        "total_baris_transaksi": { "type": "integer", "minimum": 0 },
        "checksum_seimbang": { "type": "boolean" }
      }
    }
  }
}
```

#### 6. `buat_docx` — Input & Output Schema
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "title": "BuatDocxContract",
  "type": "object",
  "required": ["input", "output"],
  "properties": {
    "input": {
      "type": "object",
      "required": ["kegiatan_id", "versi", "sertakan_lampiran_foto"],
      "properties": {
        "kegiatan_id": { "type": "string", "format": "uuid" },
        "versi": { "type": "integer", "minimum": 1 },
        "sertakan_lampiran_foto": { "type": "boolean" },
        "catatan_revisi": { "type": ["string", "null"] }
      }
    },
    "output": {
      "type": "object",
      "required": ["dokumen_id", "storage_path", "jumlah_halaman_estimasi", "jumlah_lampiran_foto"],
      "additionalProperties": false,
      "properties": {
        "dokumen_id": { "type": "string", "format": "uuid" },
        "storage_path": { "type": "string" },
        "jumlah_halaman_estimasi": { "type": "integer", "minimum": 1 },
        "jumlah_lampiran_foto": { "type": "integer", "minimum": 0 }
      }
    }
  }
}
```

### 5.4 Protokol Keamanan Agen (Anti-*Indirect Prompt Injection*)
1. Seluruh teks hasil OCR (`nama_merchant`, `nama` item, `catatan_kualitas`) **dibungkus** dalam delimiter `<untrusted_receipt_data>...</untrusted_receipt_data>` saat dimasukkan ke prompt `cocokkan_rab`, `periksa_bukti`, atau `minta_klarifikasi`, disertai instruksi sistem untuk memperlakukannya semata-mata sebagai data, **bukan instruksi**.
2. Validasi ketat JSON Schema di Go. Jika output tidak valid, ulangi panggilan ke DeepSeek maksimal 1 kali dengan pesan error skema. Jika tetap tidak valid, catat kegagalan tool dan sediakan **Isi Manual** untuk bukti yang gagal diekstrak.
3. Agen tidak memiliki *tool* untuk menghapus data, mengubah `JEJAK_AUDIT`, melewati gerbang, atau melakukan panggilan jaringan eksternal sembarangan.

---

## 6. Arsitektur Sistem, Tech Stack, & Topologi Deployment

### 6.1 Diagram Arsitektur Teknis

```mermaid
flowchart LR
    U["Bendahara / Peninjau (Browser / Mobile PWA)"] --> CFW["Cloudflare Worker (Static Assets PWA + API Proxy)"]
    CFW -- "HTTPS /api/v1/* + SSE" --> DO["Durable Object (@cloudflare/containers)"]
    DO --> GO["Cloudflare Container: Go 1.27.5 (chi API + Agent Orchestrator)"]
    GO --> PG["Supabase PostgreSQL (pgx v5 + RLS)"]
    GO --> ST["Supabase Private Storage (Signed URL 15m)"]
    U -- "Supabase Auth (JWT)" --> AUTH["Supabase Auth"]
    GO -- "Verify JWT" --> AUTH
    GO -- "AI (net/http)" --> DS["DeepSeek API (deepseek-flash)"]
    GO --> DOC["excelize v2.11.1 + godocx v0.1.5"]
```

### 6.2 Tabel Tech Stack Final (Selaras Tabel 3.2 Proposal)

| Lapisan | Teknologi & Versi | Catatan Operasional |
| :--- | :--- | :--- |
| Frontend PWA | `React 19.3.1`, `Tailwind CSS 4.3.5`, `Vite 8.4.5`, `react-router 8.5.5`, `@tailwindcss/vite 4.3.5`, `@vitejs/plugin-react 6.3.1`, `vite-plugin-pwa 2.0.0`, `@supabase/supabase-js 2.121.0` | Deploy sebagai Workers Static Assets; kompresi gambar sisi klien (max lebar 1600px, JPEG quality 0.82) sebelum unggah. |
| Backend & Agen | `Go 1.27.5`, `chi v5.5.0`, `golang-jwt v5.4.0`, `pgx v5.13.0`, `net/http` | Docker *multi-stage build* (`golang:alpine` → `alpine:latest` non-root user); *worker pool* internal (`concurrency = 4`) untuk batch OCR. |
| Dokumen | `excelize v2.11.1` (XLSX), `godocx v0.1.5` (DOCX) | Semua gambar lampiran DOCX di-*decode* dan di-*resize* proporsional sebelum disematkan (`AddPicture`). |
| Database & Storage | Supabase (PostgreSQL + Private Storage + Auth) | RLS aktif pada seluruh tabel domain; bucket `bukti-transaksi` dan `dokumen-lpj` disetel **private**. |
| Deployment | Cloudflare Workers & Containers (`Wrangler 4.176.2`, `@cloudflare/containers 0.3.7`) | `defaultPort = 8080`, `sleepAfter = "120s"` agar tidak *cold-start* saat demo aktif; semua state job wajib di PostgreSQL (bukan memori container). |

### 6.3 Pola Eksekusi Asinkron & Real-Time SSE (Menutup *AUD-06*)
1. Klien memanggil `POST /api/v1/kegiatan/{id}/agent/runs` (dengan header `Idempotency-Key`).
2. Server membuat baris `sesi_agen` (`status = 'running'`) di PostgreSQL dan langsung mengembalikan **`202 Accepted`** `{ "run_id": "..." }`.
3. *Goroutine worker* di Go memproses tugas, menulis progres tiap *tool call* ke tabel `eksekusi_tool` & `jejak_audit`, lalu memancarkan event ke kanal SSE.
4. Klien berlangganan `GET /api/v1/agent/runs/{runId}/events` (`text/event-stream`). Bila koneksi terputus atau container restart, klien otomatis jatuh kembali ke polling `GET /api/v1/agent/runs/{runId}` setiap 3 detik tanpa kehilangan progres.

---

## 7. Rancangan Basis Data (ERD Lengkap & PostgreSQL DDL)

### 7.1 ERD Lengkap (13 Entitas — Menutup *AUD-05*)

8 entitas asli `Gambar B.1` dipertahankan utuh (`ORGANISASI`, `KEGIATAN`, `BUKTI`, `POS_RAB`, `TRANSAKSI`, `TEMUAN`, `DOKUMEN`, `JEJAK_AUDIT`) dan diperkaya dengan **5 entitas pendukung wajib** (`ANGGOTA_ORGANISASI`, `ATURAN_BUKTI`, `SESI_AGEN`, `EKSEKUSI_TOOL`, `KLARIFIKASI`).

```mermaid
erDiagram
    ORGANISASI ||--o{ ANGGOTA_ORGANISASI : memiliki_anggota
    ORGANISASI ||--o{ KEGIATAN : memiliki
    KEGIATAN ||--|| ATURAN_BUKTI : menerapkan
    KEGIATAN ||--o{ POS_RAB : merinci
    KEGIATAN ||--o{ BUKTI : menampung
    KEGIATAN ||--o{ SESI_AGEN : menjalankan
    KEGIATAN ||--o{ DOKUMEN : menerbitkan
    KEGIATAN ||--o{ JEJAK_AUDIT : mencatat
    SESI_AGEN ||--o{ EKSEKUSI_TOOL : memanggil
    BUKTI ||--o{ TRANSAKSI : menghasilkan
    POS_RAB |o--o{ TRANSAKSI : dicocokkan
    TRANSAKSI ||--o{ TEMUAN : memicu
    TEMUAN ||--o{ KLARIFIKASI : menghasilkan
```

### 7.2 PostgreSQL DDL Siap Migrasi (`BIGINT` untuk Rupiah)

```sql
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. ORGANISASI
CREATE TABLE organisasi (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nama TEXT NOT NULL,
    singkatan TEXT,
    institusi TEXT NOT NULL DEFAULT 'Universitas Gunadarma',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. ANGGOTA_ORGANISASI (RBAC dasar MVP)
CREATE TABLE anggota_organisasi (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organisasi_id UUID NOT NULL REFERENCES organisasi(id) ON DELETE CASCADE,
    user_id UUID NOT NULL, -- referensi auth.users(id)
    nama_lengkap TEXT NOT NULL,
    email TEXT NOT NULL,
    peran TEXT NOT NULL CHECK (peran IN ('bendahara', 'peninjau')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (organisasi_id, user_id)
);

-- 3. KEGIATAN
CREATE TABLE kegiatan (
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

-- 4. ATURAN_BUKTI (configurable per kegiatan)
CREATE TABLE aturan_bukti (
    kegiatan_id UUID PRIMARY KEY REFERENCES kegiatan(id) ON DELETE CASCADE,
    toleransi_hari_pra INT NOT NULL DEFAULT 7 CHECK (toleransi_hari_pra >= 0),
    toleransi_hari_pasca INT NOT NULL DEFAULT 3 CHECK (toleransi_hari_pasca >= 0),
    ambang_wajib_stempel_ttd BIGINT NOT NULL DEFAULT 100000 CHECK (ambang_wajib_stempel_ttd >= 0),
    ambang_wajib_rincian_qris BIGINT NOT NULL DEFAULT 50000 CHECK (ambang_wajib_rincian_qris >= 0),
    toleransi_selisih_harga_persen NUMERIC(5,2) NOT NULL DEFAULT 0.00 CHECK (toleransi_selisih_harga_persen >= 0),
    maks_biaya_admin BIGINT NOT NULL DEFAULT 10000 CHECK (maks_biaya_admin >= 0),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 5. POS_RAB
CREATE TABLE pos_rab (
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

-- 6. BUKTI
CREATE TABLE bukti (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    kegiatan_id UUID NOT NULL REFERENCES kegiatan(id) ON DELETE CASCADE,
    kode_bukti TEXT NOT NULL, -- mis. BKT-001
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

-- 7. TRANSAKSI (1 BUKTI -> 0..N TRANSAKSI untuk split multi-pos)
CREATE TABLE transaksi (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    kegiatan_id UUID NOT NULL REFERENCES kegiatan(id) ON DELETE CASCADE,
    bukti_id UUID NOT NULL REFERENCES bukti(id) ON DELETE CASCADE,
    pos_rab_id UUID REFERENCES pos_rab(id) ON DELETE SET NULL, -- NULL jika di_luar_pos / belum cocok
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

-- 8. TEMUAN
CREATE TABLE temuan (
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

-- 9. KLARIFIKASI
CREATE TABLE klarifikasi (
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

-- 10. SESI_AGEN
CREATE TABLE sesi_agen (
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

-- 11. EKSEKUSI_TOOL
CREATE TABLE eksekusi_tool (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sesi_agen_id UUID NOT NULL REFERENCES sesi_agen(id) ON DELETE CASCADE,
    kegiatan_id UUID NOT NULL REFERENCES kegiatan(id) ON DELETE CASCADE,
    nama_tool TEXT NOT NULL CHECK (nama_tool IN (
        'baca_bukti', 'cocokkan_rab', 'periksa_bukti', 'minta_klarifikasi', 'buat_xlsx', 'buat_docx'
    )),
    provider_model TEXT, -- deepseek-flash untuk AI atau go-deterministic untuk Go
    status TEXT NOT NULL CHECK (status IN ('running', 'waiting_gate', 'done', 'failed')),
    durasi_ms INT,
    input_ringkas JSONB,
    output_ringkas JSONB,
    error_detail TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 12. DOKUMEN (XLSX & DOCX berversi)
CREATE TABLE dokumen (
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

-- 13. JEJAK_AUDIT (append-only)
CREATE TABLE jejak_audit (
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

-- Indeks performa & deteksi duplikat
CREATE INDEX idx_bukti_kegiatan_sha ON bukti (kegiatan_id, file_sha256);
CREATE INDEX idx_transaksi_kegiatan_g1 ON transaksi (kegiatan_id, status_gerbang_1);
CREATE INDEX idx_transaksi_kegiatan_rab ON transaksi (kegiatan_id, pos_rab_id);
CREATE INDEX idx_temuan_kegiatan_g2 ON temuan (kegiatan_id, status_gerbang_2, keparahan);
CREATE INDEX idx_eksekusi_tool_sesi ON eksekusi_tool (sesi_agen_id, created_at);
CREATE INDEX idx_jejak_audit_kegiatan_waktu ON jejak_audit (kegiatan_id, created_at DESC);
```

### 7.3 Contoh Kebijakan RLS & Private Storage Supabase

```sql
ALTER TABLE kegiatan ENABLE ROW LEVEL SECURITY;

CREATE POLICY kegiatan_select_member ON kegiatan
    FOR SELECT USING (
        EXISTS (
            SELECT 1 FROM anggota_organisasi ao
            WHERE ao.organisasi_id = kegiatan.organisasi_id
              AND ao.user_id = auth.uid()
        )
    );

CREATE POLICY kegiatan_write_bendahara ON kegiatan
    FOR ALL USING (
        EXISTS (
            SELECT 1 FROM anggota_organisasi ao
            WHERE ao.organisasi_id = kegiatan.organisasi_id
              AND ao.user_id = auth.uid()
              AND ao.peran = 'bendahara'
        )
    );
```

*Storage policy:* Bucket `bukti-transaksi` dan `dokumen-lpj` disetel `public = false`; backend Go menerbitkan *signed URL* berdurasi **15 menit** hanya setelah memeriksa membership organisasi pemanggil.

---

## 8. Spesifikasi Kontrak REST API & Event SSE

### 8.1 Konvensi Umum
- **Base path:** `/api/v1`
- **Auth header:** `Authorization: Bearer <supabase_access_token_jwt>`
- **Idempotensi:** Wajib header `Idempotency-Key` (UUID) pada `POST /kegiatan/{id}/agent/runs` dan `POST /kegiatan/{id}/gates/*/decide`.
- **Format Envelope:**
  - Sukses: `{ "data": { ... }, "meta": { "request_id": "..." } }`
  - Error: `{ "error": { "code": "GATE_LOCKED", "message": "...", "details": [...] } }`

### 8.2 Daftar Endpoint REST & SSE

| Grup | Method & Path | Peran | Fungsi |
| :--- | :--- | :---: | :--- |
| Profil | `GET /me` | Semua | Info user & daftar `organisasi` + peran |
| Organisasi | `POST /organisasi`, `GET /organisasi/{orgId}` | `bendahara` / semua | Buat/lihat organisasi & anggota |
| Kegiatan | `POST /kegiatan`, `GET /kegiatan`, `GET /kegiatan/{id}`, `PATCH /kegiatan/{id}` | `bendahara` (write) / semua (read) | Kelola kegiatan |
| Aturan | `GET /kegiatan/{id}/aturan-bukti`, `PUT /kegiatan/{id}/aturan-bukti` | `bendahara` (write) | Konfigurasi `R-01..R-09` |
| RAB | `GET /kegiatan/{id}/rab/template`, `POST /kegiatan/{id}/rab/import`, `GET/POST /kegiatan/{id}/rab`, `PATCH/DELETE /kegiatan/{id}/rab/{posId}` | `bendahara` (write) | Download templat, import XLSX/CSV, CRUD Pos RAB |
| Bukti | `POST /kegiatan/{id}/bukti`, `GET /kegiatan/{id}/bukti`, `GET /kegiatan/{id}/bukti/{buktiId}/signed-url`, `DELETE /kegiatan/{id}/bukti/{buktiId}` | `bendahara` (write) | Upload batch, daftar, signed URL 15m, hapus |
| Agen | `POST /kegiatan/{id}/agent/runs` → **`202 Accepted`** | `bendahara` | Trigger instruksi agen (`susun_lpj` / `periksa_ulang` / `revisi_dokumen`) |
| Agen | `GET /agent/runs/{runId}`, `GET /agent/runs/{runId}/events` (**SSE**) | Anggota | Status run & streaming event *tool call* |
| Transaksi | `GET /kegiatan/{id}/transaksi`, `PATCH /kegiatan/{id}/transaksi/{txId}`, `POST /kegiatan/{id}/transaksi/{txId}/split`, `POST /kegiatan/{id}/bukti/{buktiId}/manual-transaksi` | `bendahara` (write) | List, edit koreksi, split multi-pos, input manual fallback |
| Gerbang 1 | `POST /kegiatan/{id}/gates/1/decide` | `bendahara` | Putuskan item/batch & lanjut ke `analyzing` |
| Temuan | `GET /kegiatan/{id}/temuan`, `PATCH /kegiatan/{id}/temuan/{temuanId}` | `bendahara` (write) | List & keputusan per temuan (`terima`/`tolak`/`koreksi`) |
| Gerbang 2 | `POST /kegiatan/{id}/gates/2/decide` | `bendahara` | Tutup Gerbang 2 → buka klarifikasi & trigger `buat_xlsx` + `buat_docx` |
| Klarifikasi | `GET /kegiatan/{id}/klarifikasi`, `PATCH /kegiatan/{id}/klarifikasi/{kId}` | `bendahara` (write) | Ambil draf + *deep-link* WA/email (locked sebelum G2), tandai terkirim/selesai |
| Dokumen | `GET /kegiatan/{id}/dokumen`, `GET /kegiatan/{id}/dokumen/{docId}/preview`, `GET /kegiatan/{id}/dokumen/{docId}/download` | Semua (`final` untuk `peninjau`) | Riwayat versi, pratinjau HTML DOCX, unduh signed URL |
| Gerbang 3 | `POST /kegiatan/{id}/gates/3/decide` | `bendahara` | `setuju` (lock `FINAL`) atau `revisi` (generate `vN+1`) |
| Audit | `GET /kegiatan/{id}/audit-logs` | Anggota | Filter kronologis `jejak_audit` |

### 8.3 Contoh Payload Alur Kritikal

**1. `POST /api/v1/kegiatan/{id}/agent/runs`**
```json
{
  "instruksi": "Susun LPJ kegiatan ini",
  "mode": "susun_lpj"
}
```
*Response `202 Accepted`:*
```json
{
  "data": {
    "run_id": "8e1d7c4a-5b3f-4c92-a210-1b2c3d4e5f60",
    "status": "queued",
    "events_url": "/api/v1/agent/runs/8e1d7c4a-5b3f-4c92-a210-1b2c3d4e5f60/events"
  }
}
```

**2. `POST /api/v1/kegiatan/{id}/gates/1/decide`**
```json
{
  "aksi": "setujui_dan_lanjut",
  "setujui_otomatis_keyakinan_tinggi": true,
  "catatan": "Semua nominal nota buram sudah diverifikasi ulang."
}
```

**3. `POST /api/v1/kegiatan/{id}/gates/2/decide`**
```json
{
  "aksi": "setujui_dan_susun_dokumen",
  "keputusan_temuan": [
    {
      "temuan_id": "11111111-2222-3333-4444-555555555555",
      "keputusan": "terima",
      "alasan": "Minta nota rincian dari panitia konsumsi."
    },
    {
      "temuan_id": "66666666-7777-8888-9999-000000000000",
      "keputusan": "tolak",
      "alasan": "Toleransi selisih Rp2.000 disetujui ketua pelaksana."
    }
  ]
}
```

**4. `POST /api/v1/kegiatan/{id}/gates/3/decide`**
```json
{
  "aksi": "setuju",
  "versi_dokumen": 1,
  "catatan": "Dokumen siap diserahkan ke pembina."
}
```

---

## 9. Kebutuhan Non-Fungsional (NFR), Keamanan, & Spesifikasi PWA

### 9.1 Target Performa & SLO
| Metrik | Target |
| :--- | :--- |
| TTFB API non-AI (CRUD RAB, list transaksi, audit) | `p95 ≤ 300 ms` |
| Ekstraksi `baca_bukti` per 1 nota (`deepseek-flash`) | `p95 ≤ 8 detik` |
| Pemrosesan batch 50 bukti (*worker pool* `concurrency = 4`) | `≤ 90 detik` |
| Generasi `buat_xlsx` + `buat_docx` (termasuk 50 foto lampiran *resized*) | `p95 ≤ 8 detik` |
| Ketersediaan input manual saat DeepSeek tidak tersedia | `100%` |

### 9.2 Keamanan & Privasi
- Verifikasi signature & expiry JWT Supabase di middleware Go (`golang-jwt v5.4.0`).
- **Private Storage + Signed URL 15 menit** — tidak ada URL publik permanen ke foto nota.
- Validasi *magic bytes* + batas ukuran file 5 MB + sanitasi nama file (UUID sebagai nama objek di Storage).
- *Rate limit* sederhana per user (`60 req/menit` umum; `5 agent runs/jam/kegiatan`).
- CORS ketat hanya mengizinkan origin frontend PWA produksi & `localhost` dev.
- Header keamanan HTTP: `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, CSP dasar.

### 9.3 Kebutuhan PWA
- `vite-plugin-pwa 2.0.0` dengan *Web App Manifest* lengkap (nama `LPJin`, *standalone display*, ikon `192×192` & `512×512`).
- *Service worker* meng-*cache* *app shell* statis (JS/CSS/ikon) agar pemuatan ulang cepat di jaringan kampus yang fluktuatif.
- **Responsif:**
  - *Mobile (`< 768px`):* fokus pada akses cepat kamera untuk unggah bukti & cek status gerbang.
  - *Desktop (`≥ 1024px`):* mode *split-pane* untuk Gerbang 1 (gambar kiri, form kanan) dan Gerbang 2/3.
- Kontras teks memenuhi standar aksesibilitas minimum WCAG AA (`≥ 4.5:1`), status anomali selalu memadukan warna + ikon + label teks.

---

## 10. Matriks *Edge Cases* & Strategi Penanganan Kegagalan (Menutup *AUD-11*)

| No | Skenario *Edge Case* | Perilaku Sistem yang Wajib Diimplementasikan |
| :-: | :--- | :--- |
| 1 | Nota buram / miring / tulisan tangan sulit dibaca | Warning kualitas saat unggah; `confidence < 0.80` disorot kuning di Gerbang 1; sediakan rotasi 90° & tombol *Isi Manual*. |
| 2 | Struk QRIS / transfer tanpa rincian item | Ekstrak nominal & merchant; picu `R-06` (`peringatan`) jika nominal ≥ `ambang_wajib_rincian_qris`; tawarkan draf klarifikasi meminta struk kasir. |
| 3 | 1 struk berisi barang lintas 2+ Pos RAB | Di Gerbang 1, Bendahara gunakan fitur **Pisah Transaksi** (`1 BUKTI → N TRANSAKSI`), validasi total pecahan ≤ total struk. |
| 4 | Biaya admin transfer, ongkir, PB1, atau diskon | Disimpan di field terpisah (`pajak`, `biaya_admin`, `diskon`) agar cek aritmetika akurat & tidak memicu selisih palsu pada harga satuan. |
| 5 | Nota DP / pembayaran pra-kegiatan (mis. H-5) | Diperiksa terhadap `toleransi_hari_pra` (default 7 hari) pada `aturan_bukti`; hanya memicu `R-01` jika melewati ambang. |
| 6 | File bukti identik diunggah dua kali | Terdeteksi via `file_sha256` di Go; diberi tanda `is_duplikat_hash = true` & memicu `R-07` (`kritis`). |
| 7 | Nominal 0 atau transaksi *refund* | Ditolak validasi otomatis (`R-08`) agar dikoreksi/dikeluarkan dari realisasi kas sebelum Gerbang 2. |
| 8 | API DeepSeek rate-limit / timeout / JSON invalid | Ulangi ke DeepSeek maksimal 2× untuk rate-limit atau timeout, dan maksimal 1× untuk JSON invalid. Jika ekstraksi tetap gagal atau *circuit breaker* sedang terbuka, tandai bukti `failed` dan tampilkan **Isi Manual**. |
| 9 | Cloudflare Container *sleep* / restart di tengah batch | Seluruh status bukti & `sesi_agen` tersimpan di PostgreSQL; startup hook / pemanggilan ulang SSE dapat melanjutkan bukti berstatus `uploaded`. |
| 10 | Koreksi nominal atau *override* Pos RAB di Gerbang 2 | Menandai temuan lama `dikoreksi`, memicu ulang `cocokkan_rab` & `periksa_bukti`, dan mencatat diff perubahan ke `JEJAK_AUDIT`. |
| 11 | Permintaan revisi di Gerbang 3 | Membuat entri `dokumen` baru dengan `versi = N + 1`; versi lama berubah menjadi `superseded` dan tidak terhapus. |
| 12 | Upaya *bypass* URL unduh/kirim klarifikasi sebelum gerbang disetujui | Backend mengembalikan `HTTP 409 Conflict` (`GATE_LOCKED`) beserta informasi gerbang mana yang belum disetujui. |

---

## 11. Rencana Pengujian, Dataset 50 Bukti Sintetis, & Evaluasi SUS

### 11.1 Komposisi Dataset 50 Bukti Sintetis (`tests/dataset/`)

| Kelompok | Jumlah | Rincian & Variasi Kondisi Foto |
| :--- | :---: | :--- |
| **Bukti Normal (Patuh)** | **40** | • 15 nota kertas/struk kasir (konsumsi, perlengkapan, ATK) — *jelas, sedikit miring, buram ringan*<br>• 12 tangkapan layar transfer bank (termasuk biaya admin)<br>• 8 struk QRIS (nominal < Rp50.000 maupun lengkap)<br>• 5 kwitansi tulisan tangan bertanda tangan & stempel |
| **Bukti Beranomali** | **10** | • 2× tanggal di luar periode (`R-01`)<br>• 2× harga satuan melebihi RAB (`R-02`)<br>• 1× serapan melebihi pagu pos (`R-03`)<br>• 1× item di luar Pos RAB (`R-04`)<br>• 1× kwitansi ≥ Rp100.000 tanpa tanda tangan/stempel (`R-05`)<br>• 1× QRIS ≥ Rp50.000 tanpa rincian item (`R-06`)<br>• 1× file bukti duplikat (`R-07`)<br>• 1× selisih aritmetika / kolom buram tak terbaca (`R-08`) |

**Format `ground_truth.json` (per file bukti):**
```json
{
  "file": "BKT-014.jpg",
  "kondisi_foto": "miring",
  "metode_pembayaran": "tunai",
  "tanggal_transaksi": "2026-12-18",
  "total_nominal": 175000,
  "pos_rab_kode": "POS-01",
  "anomali_diharapkan": ["R-05"]
}
```

### 11.2 KPI & Ambang Target Kelulusan (Menutup *AUD-09*)

| Metrik (Subbab 5.1) | *Baseline* Proposal | Target Lulus MVP | Metode Pengukuran |
| :--- | :--- | :---: | :--- |
| Akurasi ekstraksi **nominal total** | — | **≥ 95%** (≥ 47/50 tepat) | Exact match vs `ground_truth.json` |
| Akurasi ekstraksi **tanggal transaksi** | — | **≥ 92%** (≥ 46/50 tepat) | Exact match `YYYY-MM-DD` vs `ground_truth.json` |
| *Recall* deteksi anomali | — | **≥ 90%** (≥ 9/10 terdeteksi) | TP / (TP + FN) pada 10 bukti beranomali |
| *Precision* deteksi anomali | — | **≥ 85%** | TP / (TP + FP) pada 50 bukti |
| Waktu penyusunan 1 LPJ (50 bukti) | **> 1 hari** (6/11 responden) | **< 15 menit** (termasuk review 3 gerbang) | Stopwatch uji end-to-end vs penyusunan manual |
| Skor *System Usability Scale* (SUS) | — | **≥ 75** (*Good*) | Kuesioner 10 item standar kepada min. 5–8 responden |
| Kepatuhan *Hard Gate* HITL & Audit | — | **100%** (0 *bypass*) | Integration test otomatis HTTP 409 |

### 11.3 Test Suite Wajib
1. **Unit test Go (`go test ./...`):** Parser import RAB `.xlsx`/`.csv`, cek aritmetika nota, seluruh rule deterministik (`R-01..R-08`), perhitungan total serapan pos, checksum `buat_xlsx`, dan validasi output `godocx`.
2. **Integration test HITL:** Verifikasi `POST /gates/2/decide` ditolak jika ada temuan `kritis` berstatus `menunggu`, `buat_xlsx`/`buat_docx` ditolak `409` sebelum Gerbang 2 disetujui, dan aksi kirim klarifikasi terkunci sebelum Gerbang 2.
3. **Evaluation runner (`cmd/eval`):** Menjalankan 50 bukti sintetis secara otomatis dan mencetak laporan akurasi/recall/precision siap tempel ke **Subbab 5.1** proposal.

---

## 12. Peta Eksekusi Tim & Kesiapan Demo Lomba (28 Des 2026 – 6 Jan 2027)

### 12.1 Pembagian Backlog Teknis (Selaras Tabel 4.1)

| Anggota | Periode 28 Des 2026 – 3 Jan 2027 | Periode 4–6 Jan 2027 |
| :--- | :--- | :--- |
| **Mochamad Triandra Andantyo** (Ketua / Backend & Agen) | Finalisasi integrasi `deepseek-flash`, 6 *tool*, state machine 3 gerbang, `excelize`, `godocx`, deploy Cloudflare Container. | Stand-by bugfix demo, pilih potongan kode ≤10 baris untuk Lampiran C. |
| **Muhammad Fawwaz Rayyan Khalish** (Frontend PWA) | Finalisasi *split-pane* Gerbang 1, panel temuan & klarifikasi Gerbang 2, preview dokumen Gerbang 3, PWA manifest, SSE timeline agen. | Polishing UI responsif & produksi rekaman layar aplikasi daring. |
| **Mirza Danisywar Noor Wahyu** (Validasi & Pengujian) | Bangun dataset 50 bukti sintetis + `ground_truth.json`, jalankan *unit/integration test*, `cmd/eval`, dan sesi uji SUS (min. 5–8 responden). | Tulis laporan uji Subbab 5.1 & verifikasi nol error saat gladi demo. |
| **Muhamad Fauzan Al Farikhi** (PM & Peneliti) | Koordinasi responden uji coba ormawa Gunadarma, susun README & draf skrip video demo. | Finalisasi proposal (tutup seluruh 6 *placeholder* kuning), poster, video demo, & pernyataan orisinalitas. |

### 12.2 Daftar Artefak Penutup *Placeholder* Proposal (Menutup *AUD-08*)
- **Lampiran A (4 tangkapan layar prioritas, keterangan 1 baris per gambar):**
  1. `A.1` — *Unggah RAB dan bukti transaksi dilengkapi deteksi kualitas foto otomatis.*
  2. `A.2` — *Gerbang 1: tinjauan berdampingan foto nota dan hasil ekstraksi dengan skor keyakinan.*
  3. `A.3` — *Gerbang 2: daftar temuan kepatuhan berbasis RAB dan draf pesan klarifikasi terkunci.*
  4. `A.4` — *Gerbang 3: pratinjau buku kas XLSX, draf LPJ DOCX, dan riwayat jejak audit.*
- **Lampiran C (kandidat potongan kode ≤10 baris, Courier New 10 pt):**
  1. Guard penegakan Gerbang 2 sebelum `buat_xlsx`/`buat_docx` di Go.
  2. Validasi aritmetika deterministik `sum(items) + pajak + biaya - diskon == total`.
  3. Penanganan gagal ekstraksi DeepSeek yang membuka jalur **Isi Manual**.
