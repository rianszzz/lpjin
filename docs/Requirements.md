# Register Kebutuhan & Matriks Traceability — LPJin v1.0 (MVP)

> **Rujukan:** [PRD.md](file:///Users/rian/Documents/lpjin/docs/PRD.md) · [01-analisa-proposal.md](file:///Users/rian/Documents/lpjin/docs/01-analisa-proposal.md) · [Data-Rules.md](file:///Users/rian/Documents/lpjin/docs/Data-Rules.md) · [Tasks.md](file:///Users/rian/Documents/lpjin/docs/Tasks.md)  
> **Tujuan:** Memecah seluruh kebutuhan produk, agen AI, non-fungsional, dan lomba menjadi ID atomik yang dapat diuji dan dilacak langsung ke `Tasks.md` serta test suite.

---

## 1. Kebutuhan Fungsional Atomik (`REQ-F-001` s.d. `REQ-F-036`)

| ID | Modul | Prio | Deskripsi Kebutuhan | Kriteria Penerimaan Ringkas |
| :--- | :---: | :---: | :--- | :--- |
| `REQ-F-001` | `FR-01` | P0 | Autentikasi pengguna via Supabase Auth (email & kata sandi). | Login menghasilkan JWT valid; akses API tanpa JWT ditolak `401`. |
| `REQ-F-002` | `FR-01` | P0 | Pembuatan & pemilihan `organisasi`; pembuat otomatis berperan `bendahara`. | Baris `anggota_organisasi` terbentuk dalam transaksi DB yang sama. |
| `REQ-F-003` | `FR-01` | P0 | Isolasi RBAC `bendahara` vs `peninjau` lintas organisasi. | `peninjau` ditolak `403` untuk aksi write; lintas org ditolak RLS/`404`. |
| `REQ-F-004` | `FR-01` | P0 | CRUD `kegiatan` (nama, deskripsi, periode, pagu, nama pengesahan, kuota bukti). | `tanggal_selesai >= tanggal_mulai` & default `kuota_bukti = 50`. |
| `REQ-F-005` | `FR-01` | P0 | Konfigurasi `aturan_bukti` per kegiatan (`pra`, `pasca`, stempel, QRIS, toleransi %). | Perubahan aturan pasca-analisis mengeset `perlu_periksa_ulang = true`. |
| `REQ-F-006` | `FR-02` | P0 | Unduh templat RAB `.xlsx` resmi. | Berkas terbuka bersih dengan 7 header baku sesuai `DR-RAB-01`. |
| `REQ-F-007` | `FR-02` | P0 | Import RAB `.xlsx`/`.csv` dengan validasi fail-atomic per baris. | 1 baris invalid menolak seluruh batch (`422`) beserta nomor baris. |
| `REQ-F-008` | `FR-02` | P0 | Perhitungan otomatis `total_anggaran = ROUND(qty * harga_satuan)` di server. | Kolom total Excel yang salah diabaikan & memunculkan warning. |
| `REQ-F-009` | `FR-02` | P0 | CRUD form manual `pos_rab` (tambah, ubah, hapus sebelum final). | Total RAB kegiatan langsung terhitung ulang di layar. |
| `REQ-F-010` | `FR-03` | P0 | Unggah batch bukti (maks 20 file/request, maks 5 MB/file, JPEG/PNG/WebP/PDF). | Validasi *magic bytes* menolak file palsu (`415`) & >5 MB (`413`). |
| `REQ-F-011` | `FR-03` | P0 | Penegakan kuota maksimum `kegiatan.kuota_bukti` (default 50 bukti aktif). | File ke-51 ditolak `422 QUOTA_EXCEEDED`. |
| `REQ-F-012` | `FR-03` | P0 | Peringatan kualitas foto pra-unggah di browser (resolusi `<600px`, buram). | Menampilkan badge peringatan tanpa memblokir unggahan. |
| `REQ-F-013` | `FR-03` | P0 | Komputasi `file_sha256` & penandaan `is_duplikat_hash` per kegiatan. | Upload file identik memberi peringatan duplikat (`R-07`). |
| `REQ-F-014` | `FR-03` | P0 | Penyimpanan metadata opsional panitia (nama, WA ternormalisasi `628..`, email). | Nomor `08xx`/`+628xx` otomatis jadi `628xx` (`DR-FILE-05`). |
| `REQ-F-015` | `FR-03` | P0 | Penyimpanan bukti privat di Supabase Storage dengan signed URL 15 menit. | Tidak ada URL publik permanen; akses non-anggota ditolak. |
| `REQ-F-016` | `FR-04` | P0 | Trigger `baca_bukti` async dan penyimpanan hasil + `confidence_per_field`. | Status awal tiap transaksi hasil ekstraksi adalah `menunggu`. |
| `REQ-F-017` | `FR-04` | P0 | Cek aritmetika deterministik Go (`sum(items)+pajak+admin-diskon vs total`). | Selisih `> Rp100` mengeset `selisih_aritmetika = true`. |
| `REQ-F-018` | `FR-04` | P0 | UI Gerbang 1 *split-pane* (zoom/rotate gambar kiri + form kanan). | Field `confidence < 0.80` disorot amber disertai label teks. |
| `REQ-F-019` | `FR-04` | P0 | Aksi Gerbang 1: Setujui, Koreksi, Tolak Bukti, dan *Isi Manual* fallback. | Koreksi mencatat `payload_diff` ke `jejak_audit`. |
| `REQ-F-020` | `FR-04` | P1 | *Split* 1 bukti multi-item menjadi `N` baris `transaksi` lintas Pos RAB. | Validasi `SUM(split.total_nominal) <= total_asli + 100`. |
| `REQ-F-021` | `FR-04` | P1 | Tombol massal *Setujui Semua Transaksi Bersih*. | Hanya menyetujui item `confidence >= 0.90`, lulus aritmetika, & non-duplikat. |
| `REQ-F-022` | `FR-05` | P0 | Pencocokan `transaksi` ke `pos_rab` (`sesuai`/`selisih`/`di_luar_pos`/`ambigu`). | Skor & selisih harga satuan tersimpan per baris transaksi. |
| `REQ-F-023` | `FR-05` | P0 | *Override* manual Pos RAB di Gerbang 2 bagi item `ambigu`/`di_luar_pos`. | Mengubah pemetaan otomatis memicu *re-check* `periksa_bukti`. |
| `REQ-F-024` | `FR-06` | P0 | Evaluasi 9 aturan kepatuhan (`R-01..R-09`) dengan tingkat keparahan & alasan. | Setiap `temuan` merujuk `transaksi_id`, `kode_aturan`, & saran aksi. |
| `REQ-F-025` | `FR-06` | P0 | Deduplikasi temuan saat *re-check* tanpa menghapus keputusan valid lama. | Temuan terselesaikan berubah `dikoreksi`, bukan duplikat baris baru. |
| `REQ-F-026` | `FR-07` | P0 | Pembuatan draf pesan klarifikasi Bahasa Indonesia (status `draft_terkunci`). | Pesan menyebut kegiatan, item, nominal Rupiah, & alasan spesifik. |
| `REQ-F-027` | `FR-07` | P0 | Keputusan Gerbang 2 per temuan (`terima`/`tolak`/`koreksi`). | Aksi `tolak` tanpa alasan ≥ 10 karakter ditolak `422 REASON_REQUIRED`. |
| `REQ-F-028` | `FR-07` | P0 | Hard lock tombol *Salin*, `wa.me`, `mailto:` hingga Gerbang 2 disetujui. | Sebelum G2 disetujui, status `draft_terkunci` & API mutasi `409`. |
| `REQ-F-029` | `FR-07` | P0 | Pelacakan status klarifikasi (`siap_kirim`/`terkirim`/`selesai`/`dilewati`). | Mencatat `sent_channel`, `sent_at`, dan `catatan_balasan`. |
| `REQ-F-030` | `FR-08` | P0 | Generasi buku kas `.xlsx` 4 sheet berumus lewat `excelize v2.11.1`. | Terbuka bersih di Excel & Google Sheets; checksum Sheet 1 == Sheet 2. |
| `REQ-F-031` | `FR-08` | P0 | Sanitasi anti-*Excel Formula Injection* pada seluruh sel teks user/OCR. | String diawali `=`, `+`, `-`, `@` di-escape prefix `'` (`SEC-09`). |
| `REQ-F-032` | `FR-09` | P0 | Generasi draf LPJ `.docx` standar ormawa lewat `godocx v0.1.5`. | Tanpa *cell merge*/nested table; foto lampiran di-*resize* proporsional. |
| `REQ-F-033` | `FR-09` | P0 | Pratinjau HTML terstruktur isi LPJ & ringkasan XLSX di Gerbang 3. | Menampilkan badge `DRAF vN` sebelum finalisasi. |
| `REQ-F-034` | `FR-09` | P0 | Finalisasi (`FINAL` terkunci) atau *Minta Revisi* (`vN+1`, lama `superseded`). | Setelah `finalized`, mutasi transaksi/RAB ditolak `409 ACTIVITY_FINALIZED`. |
| `REQ-F-035` | `FR-10` | P0 | Pencatatan kronologis *append-only* ke `jejak_audit`. | Trigger DB menolak `UPDATE`/`DELETE` pada `jejak_audit`. |
| `REQ-F-036` | `FR-10` | P0 | Halaman/tab filter `jejak_audit` (aktor, kategori, pencarian kata kunci). | Terbaca oleh `bendahara` dan `peninjau` & ikut diekspor ke Sheet 4 XLSX. |

---

## 2. Kebutuhan Agen AI & HITL (`REQ-AI-001` s.d. `REQ-AI-010`)

| ID | Prio | Deskripsi Kebutuhan |
| :--- | :---: | :--- |
| `REQ-AI-001` | P0 | Menerima instruksi tingkat tinggi (mis. `"Susun LPJ kegiatan ini"`) dan memecahnya menjadi pemanggilan 6 *tool* berurutan (`baca_bukti`, `cocokkan_rab`, `periksa_bukti`, `minta_klarifikasi`, `buat_xlsx`, `buat_docx`). |
| `REQ-AI-002` | P0 | Semua panggilan AI melalui `AIProvider` memakai DeepSeek-V4.1-Flash (`deepseek-flash`) sebagai model tunggal. |
| `REQ-AI-003` | P0 | Seluruh output AI wajib mematuhi JSON Schema [PRD.md](file:///Users/rian/Documents/lpjin/docs/PRD.md) Bab 5.3 dan lolos validasi `DisallowUnknownFields()`. |
| `REQ-AI-004` | P0 | Pemisahan tegas *AI Reasoning* vs *Deterministic Go Execution* (LLM dilarang menghitung total buku kas / menyuntikkan angka bebas di narasi LPJ). |
| `REQ-AI-005` | P0 | Penegakan *hard gate* di backend (`HTTP 409 GATE_LOCKED`) pada Gerbang 1, 2, dan 3. |
| `REQ-AI-006` | P0 | Percabangan kondisional `0 anomali`: melompati `minta_klarifikasi` bila tidak ada temuan perlu klarifikasi (`AUD-03`). |
| `REQ-AI-007` | P0 | *Circuit breaker* DeepSeek terbuka selama 120 detik setelah 3 kegagalan beruntun dalam 60 detik. Sediakan **Isi Manual** untuk bukti yang gagal diekstrak. |
| `REQ-AI-008` | P0 | Teks hasil OCR wajib dibungkus `<untrusted_receipt_data>` saat masuk ke prompt tahap lanjut (*anti-indirect prompt injection*). |
| `REQ-AI-009` | P1 | *Prompt caching*: *system prompt* dan definisi 6 tool bersifat statis di prefix array `messages`. |
| `REQ-AI-010` | P1 | Streaming progres *tool calling* ke UI melalui SSE (`text/event-stream`) dengan fallback polling 3 detik. |

---

## 3. Kebutuhan Non-Fungsional (`REQ-NF-001` s.d. `REQ-NF-014`)

| ID | Kategori | Target Terukur |
| :--- | :--- | :--- |
| `REQ-NF-001` | Performa API | TTFB endpoint non-AI `p95 ≤ 300 ms`. |
| `REQ-NF-002` | Performa AI | Ekstraksi `baca_bukti` 1 nota `p95 ≤ 8 detik` (`deepseek-flash`). |
| `REQ-NF-003` | Performa Batch | Pemrosesan batch 50 bukti (*worker pool* concurrency 4) `≤ 90 detik`. |
| `REQ-NF-004` | Performa Docgen | Generasi `.xlsx` + `.docx` (termasuk foto *resized*) `p95 ≤ 8 detik`. |
| `REQ-NF-005` | Resiliensi | Ketersediaan input manual **100%** saat DeepSeek tidak tersedia. |
| `REQ-NF-006` | Resiliensi | Tidak ada kehilangan progres `sesi_agen` saat container *sleep*/restart. |
| `REQ-NF-007` | Keamanan | `100%` endpoint terproteksi JWT + RBAC + RLS pada seluruh 13 tabel. |
| `REQ-NF-008` | Keamanan | `0` API key AI / `service_role` pada bundle frontend atau log `slog`. |
| `REQ-NF-009` | Keamanan | Rate limit aktif (`60 req/mnt` umum; `5 agent runs/jam/kegiatan`). |
| `REQ-NF-010` | PWA | Installable manifest + service worker *app shell* precache. |
| `REQ-NF-011` | Responsivitas | Bebas overflow horizontal dari `360px` s.d. `1440px`; tap target `≥ 44×44px`. |
| `REQ-NF-012` | Aksesibilitas | WCAG AA (`≥ 4.5:1` teks normal, `≥ 3.0:1` border/fokus); *keyboard navigable*. |
| `REQ-NF-013` | Aksesibilitas | Status kepatuhan tidak boleh mengandalkan warna saja (wajib ikon + label teks). |
| `REQ-NF-014` | Portabilitas | `.xlsx` & `.docx` terbuka tanpa peringatan *repair* di Excel, Sheets, Word, & LibreOffice. |

---

## 4. Kebutuhan Evaluasi & Kepatuhan Lomba (`REQ-C-001` s.d. `REQ-C-006`)

| ID | Kebutuhan | Ambang / Bukti |
| :--- | :--- | :--- |
| `REQ-C-001` | Dataset uji **50 bukti sintetis** (`40` normal + `10` beranomali) + `ground_truth.json`. | Variasi jelas, miring, buram, tulisan tangan. |
| `REQ-C-002` | Akurasi ekstraksi **nominal total** & **tanggal transaksi**. | Nominal `≥ 95%` (`≥ 47/50`); tanggal `≥ 92%` (`≥ 46/50`). |
| `REQ-C-003` | Kinerja deteksi anomali. | *Recall* `≥ 90%` (`≥ 9/10`); *Precision* `≥ 85%`. |
| `REQ-C-004` | Efisiensi waktu penyusunan 1 LPJ (50 bukti). | **`< 15 menit`** (vs *baseline* > 1 hari pada 6/11 responden). |
| `REQ-C-005` | Skor *System Usability Scale* (SUS). | **`≥ 75`** dari minimal 5–8 responden bendahara/mantan bendahara. |
| `REQ-C-006` | Kelengkapan artefak *preliminary* (4–6 Jan 2027). | 0 data pribadi asli; 4 screenshot Lampiran A; blok kode ≤10 baris Lampiran C; 6 placeholder kuning tertutup. |

---

## 5. Skenario Acceptance Criteria (*Gherkin*)

```gherkin
Feature: Import RAB valid dan fail-atomic
  Scenario: File RAB memiliki 1 baris harga negatif
    Given Bendahara berada di Tahap 1 kegiatan "Workshop Web & AI"
    When Bendahara mengunggah RAB berisi 10 baris dengan baris 7 harga_satuan = -5000
    Then API mengembalikan HTTP 422 "RAB_VALIDATION_ERROR" dengan detail baris 7
    And jumlah baris pos_rab di database tetap 0

Feature: Tolak file upload berbahaya
  Scenario: File skrip disamarkan berekstensi .jpg
    When Bendahara mengunggah file "nota.jpg" yang magic bytes-nya bukan gambar/PDF
    Then API mengembalikan HTTP 415 "INVALID_FILE_TYPE"
    And file tidak disimpan ke Supabase Storage

Feature: Gerbang 1 low-confidence dan koreksi manual
  Scenario: Nota buram diekstrak dengan confidence total_nominal 0.62
    Given transaksi hasil baca_bukti memiliki confidence.total_nominal = 0.62
    When Bendahara membuka Gerbang 1
    Then kolom total_nominal disorot amber dengan label "Perlu dicek"
    And transaksi tidak ikut diproses oleh tombol "Setujui Semua Transaksi Bersih"
    When Bendahara mengoreksi total_nominal menjadi 150000 dan menyetujui
    Then diff nilai lama dan baru tercatat di jejak_audit

Feature: Split 1 nota ke 2 Pos RAB berbeda
  Scenario: Struk minimarket berisi snack (POS-01) dan lakban (POS-04)
    Given Bendahara berada di Gerbang 1 untuk bukti BKT-005 senilai Rp120.000
    When Bendahara memisah transaksi menjadi Rp75.000 (konsumsi) dan Rp45.000 (perlengkapan)
    Then total kedua pecahan sama dengan Rp120.000 dan keduanya merujuk ke BKT-005

Feature: Cabang kondisional 0 anomali pada Gerbang 2 (AUD-03)
  Scenario: Semua bukti patuh tanpa temuan
    Given seluruh transaksi telah disetujui di Gerbang 1 dan lulus aturan R-01..R-09
    When orkestrator menjalankan tahap analyzing
    Then tool minta_klarifikasi TIDAK dipanggil
    And kegiatan berpindah ke gate_2_pending dengan pesan "Semua bukti patuh"

Feature: Hard gate mencegah bypass Gerbang 2 dan Gerbang 3
  Scenario: Pengguna mencoba mengunduh dokumen final sebelum Gerbang 3 disetujui
    Given kegiatan masih berstatus "gate_2_pending"
    When klien memanggil endpoint download final atau buat_xlsx langsung
    Then API mengembalikan HTTP 409 "GATE_LOCKED"
  Scenario: Menutup Gerbang 2 saat ada temuan kritis belum diputuskan
    Given terdapat 1 temuan keparahan "kritis" berstatus "menunggu"
    When Bendahara memanggil POST /gates/2/decide
    Then API mengembalikan HTTP 409 "UNRESOLVED_CRITICAL_FINDING"

Feature: Penguncian dan pembukaan aksi klarifikasi
  Scenario: Aksi WA/Email terkunci sebelum Gerbang 2 disetujui
    Given klarifikasi berstatus "draft_terkunci"
    When Bendahara melihat panel klarifikasi di Gerbang 2
    Then tombol Salin, WhatsApp, dan Email nonaktif berlabel terkunci
    When Bendahara menerima temuan dan menyetujui Gerbang 2
    Then klarifikasi berubah menjadi "siap_kirim" dan ketiga tombol aktif

Feature: Pemulihan dari kegagalan ekstraksi DeepSeek
  Scenario: Circuit breaker terbuka setelah 3 kegagalan DeepSeek beruntun dalam 60 detik
    Given circuit breaker DeepSeek terbuka
    When orkestrator memproses bukti berikutnya selama jeda 120 detik
    Then bukti berstatus "failed" dan kegagalan dicatat atas nama deepseek-flash
    And Bendahara dapat memilih "Isi Manual" di Gerbang 1
    And setelah jeda berakhir, circuit breaker mengizinkan satu panggilan uji ke DeepSeek

Feature: Revisi dokumen pada Gerbang 3 menghasilkan versi baru
  Scenario: Bendahara meminta revisi pada draf v1
    Given dokumen XLSX dan DOCX v1 berstatus "draft"
    When Bendahara menekan "Minta Revisi" dengan catatan "Lengkapi rincian konsumsi hari ke-2"
    Then versi v1 berubah status menjadi "superseded"
    And dokumen baru versi v2 dibuat berstatus "draft"

Feature: Isolasi data lintas organisasi (RLS)
  Scenario: Bendahara organisasi A mencoba mengakses kegiatan organisasi B
    Given user hanya terdaftar di organisasi A
    When user memanggil GET /kegiatan/{id_org_B}
    Then API mengembalikan HTTP 404 dan query langsung di DB terblokir oleh RLS
```

---

## 6. Matriks *Traceability* End-to-End

| Sumber Proposal | Audit ID | PRD Modul | Requirements | Tasks (`Tasks.md`) | Test Suite |
| :--- | :---: | :---: | :--- | :--- | :--- |
| Bab 1.3, Subbab 3.5 | `AUD-05` | `FR-01` | `REQ-F-001..005`, `REQ-NF-007` | `T-007..T-015`, `T-045..T-046` | Integration RBAC & RLS |
| Bab 1.3 (RAB satuan) | — | `FR-02` | `REQ-F-006..009` | `T-016..T-018`, `T-047` | Unit parser RAB & math |
| Bab 1.1, Subbab 6.2 | `AUD-11` | `FR-03` | `REQ-F-010..015`, `REQ-NF-010..011` | `T-019..T-021`, `T-048` | Upload magic bytes & quota |
| Tabel 2.1, `Gambar 3.2` | `AUD-01`, `AUD-06`, `AUD-10` | `FR-04` | `REQ-F-016..021`, `REQ-AI-001..003`, `007..010` | `T-022..T-025`, `T-031..T-034`, `T-049` | Eval 50 bukti & uji gagal ekstraksi DeepSeek |
| Tabel 2.1 vs 3.1 | `AUD-02` | `FR-05` | `REQ-F-022..023` | `T-026`, `T-050` | Unit matcher & override |
| Subbab 2.2, `Gambar 3.2` | `AUD-03`, `AUD-11` | `FR-06` | `REQ-F-024..025`, `REQ-AI-006` | `T-027..T-029`, `T-035`, `T-050` | Unit rules `R-01..R-09` |
| Tabel 2.1 vs 3.1 | `AUD-04` | `FR-07` | `REQ-F-026..029`, `REQ-AI-005` | `T-030`, `T-036`, `T-051` | Integration hard gate G2 |
| Tabel 2.1, Tabel 3.2 | `AUD-10` | `FR-08` | `REQ-F-030..031`, `REQ-NF-004`, `014` | `T-038..T-039`, `T-052` | Checksum & formula guard |
| Tabel 2.1, Tabel 3.2 | `AUD-07` | `FR-09` | `REQ-F-032..034`, `REQ-NF-004`, `014` | `T-040..T-042`, `T-052` | DOCX open check & G3 |
| Subbab 2.3, 3.1, 3.4 | `AUD-05` | `FR-10` | `REQ-F-035..036` | `T-011`, `T-053` | Append-only DB trigger |
| Subbab 5.1, 5.2, Lampiran A/C | `AUD-08`, `AUD-09` | Bab 11–12 | `REQ-C-001..006` | `T-055..T-068` | `cmd/eval` & SUS |
