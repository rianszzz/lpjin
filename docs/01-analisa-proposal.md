# Analisa Detail Proposal LPJin — Tech League 2026 (SoftDev)

> **Sumber utama:** `SoftDev_Kami Ke Sini Naik Onta_Mochamad Triandra Andantyo_Proposal.pdf` (15 halaman; penomoran isi halaman 1–14)  
> **Tanggal analisa:** 28 Desember 2026  
> **Tujuan dokumen:** Membedah seluruh isi proposal secara faktual, mengaudit inkonsistensi dan celah teknis (*gap*), mengestimasi biaya operasional uji coba, serta memetakan keputusan penyelesaiannya ke dokumen spesifikasi [PRD.md](file:///Users/rian/Documents/lpjin/docs/PRD.md).

---

## 1. Identitas Proposal & Ringkasan Eksekutif

| Atribut | Detail dalam Proposal |
| :--- | :--- |
| **Judul Proposal** | *LPJin: Agen Kecerdasan Buatan Kolaboratif untuk Pemeriksaan Kepatuhan dan Penyusunan Laporan Pertanggungjawaban Dana Kegiatan Mahasiswa* |
| **Kompetisi / Kategori** | **Tech League** — kategori *Software Development* (SoftDev) |
| **Nama Tim** | **Kami Ke Sini Naik Onta** |
| **Institusi** | Universitas Gunadarma, Depok, 2026 |
| **Anggota Tim** | 1. **Mochamad Triandra Andantyo** (`50425637`) — Ketua; Pengembang backend & agen<br>2. **Muhamad Fauzan Al Farikhi** (`50425672`) — *Product manager* & peneliti<br>3. **Muhammad Fawwaz Rayyan Khalish** (`50425767`) — Pengembang frontend PWA<br>4. **Mirza Danisywar Noor Wahyu** (`50425631`) — Validasi & pengujian |
| **Jadwal Proyek** | **7 Desember 2026 – 6 Januari 2027** (5 fase mingguan; pengumpulan *preliminary* 4–6 Januari 2027) |
| **Status Saat Analisa** | Per **28 Desember 2026**, tersisa **9 hari** menuju tenggat akhir berkas *preliminary* (4–6 Januari 2027). Fase uji fungsional, SUS, dan dokumentasi berada tepat pada periode 28 Des 2026 – 3 Jan 2027. |

### Ringkasan Eksekutif

LPJin menawarkan **aplikasi web progresif (*Progressive Web App*/PWA) berbasis agen kecerdasan buatan (*agentic AI*) dengan kendali manusia (*Human-in-the-Loop*/HITL)** untuk membantu bendahara organisasi dan kepanitiaan mahasiswa (ormawa) memeriksa kepatuhan bukti transaksi terhadap Rencana Anggaran Biaya (RAB) per item serta menyusun draf buku kas (`.xlsx`) dan Laporan Pertanggungjawaban/LPJ (`.docx`).

**Kekuatan inti proposal:**
1. **Diferensiasi tajam & nyata:** Layanan komersial (Mekari Expense, Zoho Expense, Expensify) menggunakan plafon anggaran per periode/kategori pada paket berbayar, sedangkan ormawa menggunakan RAB sekali pakai per kegiatan yang dirinci hingga **harga satuan**.
2. **Validasi masalah berbasis data primer:** Meski sampel masih kecil (`n=11`), seluruh angka survei konsisten mengarah pada perlunya pemeriksaan awal (*early verification*) dan persetujuan manusia (*HITL*) — 11 dari 11 responden mengkhawatirkan akurasi pembacaan nota otomatis.
3. **Arsitektur agentic yang disiplin:** Memisahkan orkestrator agen dari antarmuka agar 6 *tool* dapat dicatat (*audit trail*), diuji, dan dihentikan pada **3 gerbang persetujuan**.

**Kelemahan utama yang wajib segera dibereskan sebelum implementasi & submit lomba:**
1. Konflik spesifikasi model AI antara Subbab 3.3 (`Groq API`, masih berstatus *highlight* kuning) dan Tabel 3.2 (`DeepSeek-V4.1-Flash`).
2. Tidak adanya cabang kondisional saat 0 anomali ditemukan pada diagram alur `Gambar 3.2`.
3. Belum adanya entitas autentikasi/RBAC, state sesi agen/gerbang, aturan bukti ormawa, dan pencatatan klarifikasi pada ERD `Gambar B.1`.
4. Enam blok *placeholder* kuning (Subbab 3.3, 5.1, 5.2, 6.1, Lampiran A, dan Lampiran C) yang belum terisi serta belum adanya target KPI kuantitatif pada Subbab 5.1.

---

## 2. Bedah Detail Konten per Bab

### 2.1 Bab 1 — Latar Belakang Masalah (hal. 1–4 PDF isi / hal. 2–5 file PDF)

#### A. Konteks Ekonomi Digital (Subbab 1.1)
- Pada **triwulan III 2026**, volume transaksi QRIS tumbuh **75,80% secara tahunan (YoY)** dengan **70,6 juta pengguna** dan **49,4 juta *merchant*** (rujukan `[1]` Kontan.co.id, 23 Okt 2026).
- Konsekuensi langsung pada kegiatan kemahasiswaan: bukti transaksi menjadi sangat heterogen (nota kertas, foto, struk digital, tangkapan layar transfer/QRIS), sementara LPJ tetap berbentuk dokumen statis yang harus dicocokkan terhadap RAB.

#### B. Identifikasi Masalah & Pengguna Utama (Subbab 1.2)
- **Pengguna utama:** Bendahara organisasi dan kepanitiaan mahasiswa.
- **Akar masalah (*core problem*):** Belum adanya pemeriksaan bukti terhadap RAB sejak awal penyusunan, sehingga ketidaksesuaian baru terdeteksi saat LPJ sudah selesai disusun atau saat pemeriksaan akhir (memicu pengejaran panitia, hitung ulang, dan revisi berulang).

#### C. Bukti & Validasi Permasalahan — Survei Daring (Subbab 1.3)
Survei daring dilaksanakan **11–13 Desember 2026** terhadap **`n = 11`** jawaban unik (bendahara dan mantan bendahara dari **7 perguruan tinggi**).

| Indikator Survei | Temuan Faktual | Proporsi | Implikasi Produk |
| :--- | :---: | :---: | :--- |
| Memakai transfer bank | **11 / 11** | 100% | Wajib mendukung tangkapan layar/PDF bukti transfer |
| Memakai QRIS | **9 / 11** | 81,8% | Wajib menangani struk QRIS (sering tanpa rincian item) |
| Pernah mengalami bukti hilang/tidak lengkap | **10 / 11** | 90,9% | Justifikasi fitur pemeriksaan kelengkapan & draf klarifikasi |
| Harus merevisi LPJ ≥ 1 kali | **10 / 11** | 90,9% | Justifikasi pemeriksaan kepatuhan sejak awal |
| Harus merevisi LPJ ≥ 3 kali | **4 / 11** | 36,4% | Menunjukkan *pain point* iterasi revisi yang berat |
| Butuh waktu penyusunan **> 1 hari** | **6 / 11** | 54,5% | *Baseline* perbandingan metrik waktu penyusunan (Subbab 5.1) |
| Memakai RAB rinci hingga **harga satuan** | **9 / 11** | 81,8% | Validasi pencocokan per item (bukan sekadar total kategori) |
| Khawatir akurasi pembacaan nota otomatis | **11 / 11** | 100% | Validasi mutlak atas desain **3 gerbang HITL** & *confidence score* |
| Memakai Microsoft Excel | **10 / 11** | 90,9% | Justifikasi keluaran `buat_xlsx` |
| Memakai Google Sheets | **9 / 11** | 81,8% | Format `.xlsx` harus bersih & kompatibel impor ke Google Sheets |
| Memakai ChatGPT / AI lain saat ini | **0 / 11** | 0% | Belum ada adopsi AI terstruktur di alur kerja eksisting |
| Menilai bantuan LPJin skor **4 atau 5 dari 5** (Subbab 5.2) | **9 / 11** | 81,8% | Sinyal awal *product-solution fit* di segmen kampus |

> **Catatan metodologis dari proposal:** Tim secara jujur mengakui sampel `n = 11` masih kecil dan belum dapat digeneralisasi. Ini nilai tambah kejujuran ilmiah di depan juri, namun tim tetap perlu menindaklanjuti dengan uji *System Usability Scale* (SUS) nyata pada periode 28 Des 2026 – 3 Jan 2027.

#### D. Analisis Solusi Eksisting & *Market Gap* (Subbab 1.4, Tabel 1.1)
Data layanan komersial & SIMORA dirujuk per **11 Desember 2026** (`[2]`–`[9]`):

| Kriteria | Mekari Expense | Zoho Expense | Expensify | SIMORA (sistem kampus) | Excel + ChatGPT | **LPJin** |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| Pemindaian bukti (OCR) | Ada `[2]` | Ada `[3]` | Ada `[4]` | Tidak dijelaskan `[5]` | Manual | **Ada** |
| Alur persetujuan (*approval*) | Ada `[6]` | Ada `[3]` | Ada `[7]` | Ada (pembina) `[5]` | Tidak ada | **Ada, 3 gerbang** |
| Agen / asisten AI | Ada `[2]` | Ada `[3]` | Ada `[4]` | Tidak dijelaskan `[5]` | Obrolan, tanpa aksi | **Ada, dengan *tool calling*** |
| Anggaran per periode | Ada `[8]` | Ada, Premium `[3]` | Ada, Control `[9]` | Tidak dijelaskan `[5]` | Manual | **Ada** |
| Pencocokan per item RAB kegiatan | Sebagian `[8]` | Sebagian `[3]` | Sebagian `[9]` | Tidak dijelaskan `[5]` | Manual | **Ada** |
| Pemeriksaan syarat bukti ormawa | Sebagian `[2]` | Sebagian `[3]` | Sebagian `[4]` | Manual (pembina) `[5]` | Manual | **Ada** |
| Penalaran anomali & klarifikasi | Sebagian `[2]` | Sebagian `[3]` | Ada `[4]` | Tidak dijelaskan `[5]` | Bergantung *prompt* | **Ada, berbasis RAB** |
| Dokumen format LPJ ormawa | Tidak dijelaskan `[2]` | Tidak dijelaskan `[3]` | Tidak dijelaskan `[4]` | Template unduhan `[5]` | Manual | **Ada (`DOCX` + `XLSX`)** |
| Biaya bagi ormawa | Rp30.000/karyawan/bln, min. 50 `[6]` | Gratis ≤3 pengguna; anggaran berbayar `[3]` | Anggaran hanya paket Control `[9]` | Milik kampus | Gratis (versi dasar) | **Gratis (tahap uji coba)** |

*Intisari celah pasar:* Layanan komersial mahal dan berorientasi plafon periodik perusahaan; SIMORA fokus pada unggah berkas, templat, dan persetujuan pembina tanpa pemeriksaan bukti terhadap anggaran; alur manual Excel/Sheets + ChatGPT tidak memiliki *tool calling*, pencocokan otomatis, maupun kontrol gerbang.

#### E. Batasan Ruang Lingkup (Subbab 1.5)
- **Termasuk:** Pertanggungjawaban dana **satu kegiatan mahasiswa**, dari pengumpulan bukti hingga LPJ siap diajukan; pengguna utama bendahara ormawa; bentuk PWA; orkestrasi agen dari satu instruksi tingkat tinggi (mis. *"susun LPJ kegiatan ini"*); keluaran draf LPJ (`.docx`) dan rekap kas (`.xlsx`); 3 gerbang persetujuan.
- **Pengecualian eksplisit (wajib dipertahankan di PRD):**
  1. Tidak melakukan pembayaran.
  2. Tidak mengakses rekening bank.
  3. Tidak menangani perpajakan.
  4. Tidak menjamin seluruh kecurangan (*fraud*) terdeteksi.
  5. Belum terintegrasi dengan sistem kampus (mis. SIMORA/SIAKAD).

---

### 2.2 Bab 2 — Solusi yang Ditawarkan (hal. 4–5 isi / hal. 5–6 file PDF)

Lima fitur inti LPJin dalam satu alur kerja (`Tabel 2.1`):

| No | Fitur | Fungsi Utama | Peran Agen AI (*Tool*) | Kendali Bendahara |
| :-: | :--- | :--- | :--- | :--- |
| 1 | Ekstraksi & klasifikasi bukti | Membaca nota, struk, dan tangkapan layar menjadi data transaksi | `baca_bukti` → tanggal, item, nominal, kategori | Menyetujui atau mengoreksi hasil ekstraksi (**Gerbang 1**) |
| 2 | Pencocokan per item RAB | Memetakan tiap transaksi ke pos dan harga satuan RAB | `cocokkan_rab` → status *sesuai*, *selisih*, atau *di luar pos* | Menentukan pos untuk transaksi yang ambigu |
| 3 | Pemeriksaan kepatuhan & anomali | Mengecek syarat bukti ormawa serta periode dan nominal | `periksa_bukti` → daftar temuan + alasan; `minta_klarifikasi` → draf pesan ke panitia | Menerima atau menolak tiap temuan, dan mengirim klarifikasi ke panitia (**Gerbang 2**) |
| 4 | Penyusunan buku kas | Menyusun rekap kas dari transaksi yang sudah disetujui | `buat_xlsx` → berkas rekap kas | Meninjau rekap sebelum dikunci |
| 5 | Penyusunan dokumen LPJ | Menyusun draf LPJ sesuai format organisasi | `buat_docx` → draf LPJ | Menyetujui dokumen akhir sebelum diunduh (**Gerbang 3**) |

**Prinsip pembagian peran AI vs manusia (Subbab 2.4):**
- Agen bekerja otonom **hanya pada aksi yang dapat dibatalkan (*reversible*)**.
- Agen wajib berhenti menunggu persetujuan sebelum mengirim klarifikasi ke pihak luar atau memfinalisasi LPJ.
- Semantik 3 aksi gerbang: **Setuju** → melanjutkan alur; **Koreksi** → diperiksa ulang oleh agen; **Tolak** → mengembalikan item ke tahap sebelumnya.

---

### 2.3 Bab 3 — Rancangan Teknis (hal. 6–9 isi / hal. 7–10 file PDF)

- **Arsitektur Sistem (`Gambar 3.1`):** 6 komponen — Antarmuka PWA ↔ (HTTPS) ↔ API Server ↔ Basis Data & Penyimpanan Berkas; API Server ↔ Orkestrator Agen ↔ Model AI Multimodal (*tool calling*), Daftar 6 Tool, dan Gerbang Persetujuan 1–3 ↔ Antarmuka PWA.
- **Alur Kerja (`Gambar 3.2`):** 5 langkah proses + 3 gerbang berbentuk segi enam (*hexagon*):
  1. Unggah RAB & bukti → 2. `baca_bukti` → **[Gerbang 1]** (*koreksi* → koreksi manual → kembali ke langkah 2; *setuju* → lanjut) → 3. `cocokkan_rab` & `periksa_bukti` → 4. `minta_klarifikasi` (draf pesan) → **[Gerbang 2]** (*tolak/koreksi* → kembali ke langkah 3; *setuju* → lanjut) → 5. `buat_xlsx` & `buat_docx` → **[Gerbang 3]** (*revisi* → kembali ke langkah 5; *setuju* → LPJ siap diunduh).
- **Daftar 6 Tool & Gerbang (`Tabel 3.1`):**

| Tool | Fungsi | Jenis Aksi | Gerbang Persetujuan |
| :--- | :--- | :--- | :--- |
| `baca_bukti` | Mengubah foto nota menjadi data transaksi | baca | ya (**Gerbang 1**) |
| `cocokkan_rab` | Mencocokkan transaksi dengan pos & harga satuan RAB | baca | **tidak** |
| `periksa_bukti` | Memeriksa syarat bukti, periode, dan nominal | baca | ya (**Gerbang 2**) |
| `minta_klarifikasi` | Menyusun draf pesan klarifikasi untuk panitia | pihak luar | ya (**Gerbang 2**) |
| `buat_xlsx` | Menyusun buku kas dari transaksi yang disetujui | ubah data | ya (**Gerbang 3**) |
| `buat_docx` | Menyusun draf LPJ sesuai format organisasi | ubah data | ya (**Gerbang 3**) |

- **Tech Stack (`Tabel 3.2`):**

| Lapisan | Teknologi | Versi | Library / Dependensi Utama |
| :--- | :--- | :--- | :--- |
| Frontend | ReactJS, Tailwind CSS, Vite | React `19.3.1`; Tailwind CSS `4.3.5`; Vite `8.4.5` | `react-router 8.5.5`; `@tailwindcss/vite 4.3.5`; `@vitejs/plugin-react 6.3.1`; `vite-plugin-pwa 2.0.0`; `@supabase/supabase-js 2.121.0` |
| Backend | Go | `1.27.5` | `chi v5.5.0`; `golang-jwt v5.4.0` |
| Database | Supabase (PostgreSQL) | Layanan terkelola | `pgx v5.13.0` |
| Agen AI | DeepSeek-V4.1-Flash | `4.1` | `net/http` (pustaka standar Go), *tool calling* |
| Dokumen & berkas | Supabase Storage | Layanan terkelola | `excelize v2.11.1` (XLSX); `godocx v0.1.5` (DOCX) |
| Deployment | Cloudflare Workers dan Containers | Wrangler `4.176.2` | `@cloudflare/containers 0.3.7` |

- **Keamanan data (Subbab 3.5):** Autentikasi, pembatasan akses menurut peran (*RBAC*), penyimpanan berkas bukti secara privat, dan penggunaan data sintetis khusus untuk demo.

---

### 2.4 Bab 4–6 & Lampiran (hal. 9–14 isi / hal. 10–15 file PDF)

- **Jadwal (`Tabel 4.2`):**
  - *7–13 Des 2026:* Survei pengguna, analisis kompetitor, kontrak API, rancangan alur (Fauzan, semua)
  - *14–20 Des 2026:* Alur *end-to-end* pertama: unggah nota, ekstraksi, Gerbang 1, cocokkan RAB, draf buku kas (Triandra, Fawwaz)
  - *21–27 Des 2026:* Pemeriksaan anomali, Gerbang 2, klarifikasi, LPJ DOCX, Gerbang 3, data sintetis (Triandra, Fawwaz)
  - *28 Des 2026 – 3 Jan 2027:* Uji fungsional & uji pengguna (SUS), perbaikan, README (Mirza, semua)
  - *4–6 Jan 2027:* Video demo, poster, finalisasi proposal & pernyataan orisinalitas (Fauzan, semua)
- **Rencana Evaluasi (`Subbab 5.1`):**
  - 4 metrik: akurasi ekstraksi nominal & tanggal, persentase anomali terdeteksi, waktu penyusunan LPJ (dibanding *baseline* 6/11 responden >1 hari), dan skor *System Usability Scale* (SUS).
  - Rencana dataset: `[usulan: 50 bukti sintetis, 10 di antaranya beranomali]` dengan variasi foto **jelas, buram, miring, dan tulisan tangan**.
- **Implementasi & Biaya (`Subbab 5.2`):** Target awal adalah himpunan, UKM, dan kepanitiaan di Universitas Gunadarma; penekanan biaya melalui paket gratis dan pembatasan jumlah bukti per kegiatan.
- **Roadmap (`Subbab 5.3`):**
  - *Jangka pendek:* Uji pada beberapa kepanitiaan untuk meningkatkan akurasi & kesesuaian format LPJ.
  - *Jangka menengah:* Templat per organisasi, deteksi bukti ganda (*roadmap* — versi dasar berbasis hash file sudah direkomendasikan di MVP), integrasi sistem kampus.
  - *Jangka panjang:* Perluasan ke organisasi kepemudaan & komunitas.
- **Keterbatasan & Saran (`Subbab 6.1–6.2`):**
  1. Akurasi OCR menurun pada foto buram/miring/tulisan tangan → diatasi dengan pemeriksaan kualitas foto saat unggah, penandaan *confidence* per kolom, dan pengujian variasi nota.
  2. Ketergantungan ketersediaan & kuota layanan AI eksternal. Proposal awal mengusulkan antrean, model cadangan, dan jalur input manual. Rancangan final memakai antrean, percobaan ulang ke DeepSeek, dan pengisian manual jika ekstraksi gagal.
- **Daftar Pustaka (`[1]`–`[9]`):** Seluruhnya relevan dan memiliki tanggal akses 10–11 Desember 2026 (Kontan.co.id, Mekari Expense, Zoho Expense, Expensify, dan jurnal SIMORA UNESA vol. 13 no. 2 tahun 2024).
- **Status Lampiran:**
  - **Lampiran A (hal. 13–14 isi):** **Kosong** — 4 kotak *placeholder* `[TANGKAPAN LAYAR A.1]` s.d. `A.4` (target 3–6 screenshot, keterangan satu baris).
  - **Lampiran B (hal. 14 isi):** **Ada** — `Gambar B.1 Rancangan Entitas Basis Data LPJin` memuat **8 entitas**:
    1. `ORGANISASI` (1) — *memiliki* — (0..N) `KEGIATAN`
    2. `KEGIATAN` (1) — *menampung* — (0..N) `BUKTI`
    3. `KEGIATAN` (1) — *merinci* — (0..N) `POS_RAB`
    4. `KEGIATAN` (1) — *menerbitkan* — (0..N) `DOKUMEN`
    5. `KEGIATAN` (1) — *mencatat* — (0..N) `JEJAK_AUDIT`
    6. `BUKTI` (1) — *menghasilkan* — (0..N) `TRANSAKSI`
    7. `POS_RAB` (1) — *dicocokkan* — (0..N) `TRANSAKSI`
    8. `TRANSAKSI` (1) — *memicu* — (0..N) `TEMUAN`
  - **Lampiran C (hal. 14 isi):** **Kosong** — *placeholder* `[Kode 1: maksimal 10 baris]` (Courier New 10 pt, tanpa narasi, judul satu baris per blok).

---

## 3. Audit Kritis: Inkonsistensi, *Placeholder* Kuning, & Celah Teknis

| ID | Lokasi (hal. isi) | Kategori | Keparahan | Detail Temuan | Dampak ke Produk / Lomba | Solusi Konkret (Diadopsi ke PRD) |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| **AUD-01** | Subbab 3.3 (hal. 7) vs Tabel 3.2 (hal. 9) | Konflik arsitektur & *placeholder* | **Kritis** | Subbab 3.3 masih ber-*highlight* kuning: `[usulan: model multimodal melalui Groq API, konfirmasi nama dan versi model]` dan `[konfirmasi kerangka kerja agen]`, bertentangan dengan Tabel 3.2 yang mencantumkan `DeepSeek-V4.1-Flash 4.1` via Go `net/http`. | Juri teknis akan mempertanyakan kesiapan sistem jika dua model berbeda bertabrakan di dokumen yang sama. | Tetapkan **DeepSeek-V4.1-Flash** (`deepseek-flash`) sebagai satu-satunya model AI lewat `AIProvider` di Go (`net/http`). Pertahankan state machine Go dan sediakan **Isi Manual** ketika ekstraksi gagal. |
| **AUD-02** | Tabel 2.1 (hal. 5) vs Tabel 3.1 (hal. 8) | Inkonsistensi kontrol gerbang | **Tinggi** | Tabel 3.1 menandai `cocokkan_rab` tanpa gerbang (`tidak`), tetapi Tabel 2.1 menyebut kendali Bendahara untuk *"menentukan pos untuk transaksi yang ambigu"*. | Ambiguitas di UI: pengguna tidak tahu di mana harus memperbaiki pemetaan pos RAB yang salah atau ambigu. | `cocokkan_rab` tetap **berjalan otomatis tanpa gerbang terpisah**, namun seluruh transaksi berstatus `ambigu` / `di_luar_pos` / `selisih` wajib diteruskan ke **Gerbang 2** lengkap dengan *inline selector* Pos RAB untuk override manual & re-check. |
| **AUD-03** | `Gambar 3.2` (hal. 7) | *Logic flaw* / *dead-end* diagram | **Tinggi** | Alur diagram memaksa Tahap 3 (`cocokkan_rab` & `periksa_bukti`) selalu masuk ke Tahap 4 (`minta_klarifikasi`). Tidak ada cabang kondisional jika 0 anomali ditemukan. | Bila semua bukti patuh, agen tetap dipaksa menyusun draf klarifikasi kosong atau gagal memvalidasi alur. | Tambahkan percabangan eksplisit sebelum Tahap 4: **`Ada temuan perlu klarifikasi?` → Ya:** jalankan `minta_klarifikasi`; **Tidak:** langsung ke ringkasan Gerbang 2 dengan status *"Semua bukti patuh — siap susun dokumen"*. |
| **AUD-04** | Tabel 2.1 (hal. 5) vs Tabel 3.1 (hal. 8) | Ambiguitas aksi pihak luar | **Tinggi** | Tabel 2.1 menulis *"mengirim klarifikasi ke panitia"*, sedangkan Tabel 3.1 menulis *"Menyusun draf pesan klarifikasi untuk panitia"*. | Berisiko *scope creep* (integrasi WhatsApp Business API / SMTP) atau klaim berlebihan saat demo. | MVP mengunci aksi klarifikasi di belakang **Gerbang 2**; setelah disetujui, UI membuka tombol **Salin Pesan**, *deep-link* **`https://wa.me/...`**, dan **`mailto:`** serta mencatat status pengiriman & balasan di tabel `klarifikasi`. |
| **AUD-05** | Lampiran B `Gambar B.1` (hal. 14) | Skema basis data tidak lengkap | **Tinggi** | 8 entitas ERD belum memiliki entitas untuk autentikasi/RBAC, state mesin agen/gerbang, konfigurasi aturan bukti ormawa, dan pelacakan klarifikasi. Relasi `POS_RAB`–`TRANSAKSI` pada `Gambar B.1` juga perlu memperjelas apakah transaksi `di_luar_pos` boleh `pos_rab_id = NULL`. | Backend tidak bisa menerapkan RBAC (Subbab 3.5), *auditability* tool call, aturan bukti dinamis, maupun *resume* gerbang setelah reload. | Perluas menjadi **13 tabel** di PRD: 8 entitas inti + 5 tabel pendukung (`anggota_organisasi`, `aturan_bukti`, `sesi_agen`, `eksekusi_tool`, `klarifikasi`). Pastikan `pos_rab_id` nullable pada `transaksi` untuk item `di_luar_pos`. |
| **AUD-06** | Tabel 3.2 (hal. 9) & Subbab 3.1 (hal. 6) | Risiko *statelessness* & *timeout* | **Tinggi** | Cloudflare Containers memiliki batas *idle sleep* (`sleepAfter`). Pemrosesan sinkron 20–50 foto nota sekaligus berisiko memutus koneksi HTTP dan menghilangkan progres. | Kegagalan demo saat mengunggah banyak bukti sekaligus atau ketika container *cold-start*. | Gunakan **pola eksekusi asinkron**: `POST /agent/runs` mengembalikan `202 Accepted` + `run_id`, progres disimpan per bukti di PostgreSQL, dan frontend memantau via **SSE** (`text/event-stream`) dengan *fallback polling*. |
| **AUD-07** | Tabel 3.2 (hal. 9) (`godocx v0.1.5`) | Keterbatasan pustaka teknis | **Sedang** | Pustaka `gomutex/godocx` kuat untuk membuat dokumen `.docx` baru dengan tabel/gambar sederhana, namun lemah pada *round-tripping* templat kompleks, *cell merge* (`colspan`/`rowspan`), header/footer multi-seksi, dan penomoran halaman dinamis. Aspect ratio gambar harus dihitung manual. | Risiko file `.docx` rusak atau gagal dibuka di Microsoft Word/Google Docs saat demo. | Gunakan strategi **builder dari nol (*programmatic generation*)** dengan 1 templat standar ormawa berstruktur bersih: tanpa *nested/merged table* kompleks, header/footer tunggal, dan helper resize gambar proporsional sebelum `AddPicture`. |
| **AUD-08** | Hal. 7, 10, 11, 13, 14 isi | 6 *placeholder* kuning belum terisi | **Sedang** | Terdapat 6 catatan editor berwarna kuning yang wajib diganti sebelum pengumpulan berkas *preliminary* 4–6 Jan 2027 (rincian daftar di Subbab 3.1 di bawah). | Penurunan skor profesionalitas & kelengkapan dokumen pada tahap seleksi *preliminary*. | Selesaikan seluruh 6 blok berdasarkan hasil implementasi, estimasi biaya (Bab 4 dokumen ini), dan hasil uji 50 bukti + SUS. |
| **AUD-09** | Subbab 5.1 (hal. 10) | Tidak ada ambang target KPI | **Sedang** | Proposal menyebut 4 metrik tetapi tidak menetapkan target kelulusan kuantitatif (*threshold* lulus/gagal). | Sulit membuktikan secara objektif apakah prototipe "berhasil" atau "perlu perbaikan". | Tetapkan ambang target di PRD: akurasi nominal **≥ 95%**, akurasi tanggal **≥ 92%**, *recall* anomali **≥ 90%**, waktu susun **< 15 menit**, dan skor SUS **≥ 75**. |
| **AUD-10** | Subbab 3.3–3.4 (hal. 7–8) | Keamanan *indirect prompt injection* & halusinasi angka | **Sedang** | Teks yang diekstrak dari gambar bukti (mis. catatan penjual) berpotensi menyisipkan instruksi berbahaya ke panggilan LLM berikutnya; selain itu, LLM tidak akurat menghitung penjumlahan puluhan item untuk buku kas. | Risiko manipulasi hasil pemeriksaan kepatuhan atau selisih angka pada XLSX/DOCX final. | Terapkan *strict JSON Schema validation*, pemisahan tag data tak tepercaya (`<untrusted_receipt_data>`), serta prinsip **aritmetika 100% deterministik di Go** (total, selisih, pagu sisa, dan ringkasan angka dihitung di kode Go, bukan oleh LLM). |
| **AUD-11** | Subbab 1.1 & 2.2 (hal. 1, 4–5) | *Edge cases* transaksi ormawa belum diatur | **Sedang** | Belum didefinisikan aturan untuk struk QRIS tanpa rincian item, biaya admin transfer/ongkir/PB1/diskon, DP pra-kegiatan (H-7), nota tulisan tangan, 1 struk lintas beberapa Pos RAB, serta unggahan nota duplikat. | Perilaku agen tidak konsisten saat menerima kasus transaksi nyata Indonesia. | Definisikan aturan kepatuhan deterministik (`R-01` s.d. `R-09`) dan **12 skenario *edge case*** lengkap di PRD ([PRD.md](file:///Users/rian/Documents/lpjin/docs/PRD.md) Bab 4 & Bab 10). |

### 3.1 Inventaris Lengkap 6 *Placeholder* Kuning dalam Proposal

1. **Hal. 7 isi (Subbab 3.3):** `[usulan: model multimodal melalui Groq API, konfirmasi nama dan versi model]` dan `[konfirmasi kerangka kerja agen]` → tetapkan `DeepSeek-V4.1-Flash` sebagai model tunggal dan Go sebagai orkestrator.
2. **Hal. 10 isi (Subbab 5.1):** `[usulan: 50 bukti sintetis, 10 di antaranya beranomali]` dan `[ganti dengan hasil nyata sebelum pengumpulan]`.
3. **Hal. 11 isi (Subbab 5.2):** `[konfirmasi nama organisasi dan jadwal uji coba]` dan `[konfirmasi estimasi biaya]` (gunakan angka estimasi di Bab 4 di bawah).
4. **Hal. 11 isi (Subbab 6.1):** `[konfirmasi: sebutkan hanya bagian yang sudah berjalan]`.
5. **Hal. 13–14 isi (Lampiran A):** 4 slot gambar `[TANGKAPAN LAYAR A.1]` s.d. `A.4` beserta keterangan satu barisnya.
6. **Hal. 14 isi (Lampiran C):** `[Kode 1: maksimal 10 baris]` (format Courier New 10 pt, judul satu baris, tanpa narasi).

*(Catatan minor tata bahasa di PDF: terdapat beberapa typo spasi rapat seperti `tetapisetiap` hal. 4, `menjadisub` hal. 8, `disepakatisebelum` hal. 9, `buktisintetis` hal. 10, serta pemotongan kata `pengguna / a:` dan `berbaya / r` di Tabel 1.1 hal. 3 yang layak dirapikan saat finalisasi PDF.)*

---

## 4. Estimasi Biaya Operasional Uji Coba (Menutup Placeholder Subbab 5.2)

Asumsi perhitungan untuk **1 kegiatan dengan 50 bukti transaksi** (termasuk ~20% pengulangan/koreksi & 1 siklus penuh *tool calling* + draf klarifikasi):
- **Kurs referensi:** `1 USD ≈ Rp16.500`.
- **Penggunaan token `DeepSeek-V4.1-Flash` (`deepseek-flash`) per 50 bukti:**
  - *Prompt caching* aktif untuk *system prompt* dan definisi 6 *tool* (`~2.000` token statis).
  - Estimasi ~50 panggilan `baca_bukti` + ~10 panggilan batch `cocokkan_rab`/`periksa_bukti`/`minta_klarifikasi`/narasi ringkasan LPJ.
  - Total *cache miss input*: `~120.000` token (termasuk token visual gambar terkompresi) | *cache hit input*: `~120.000` token | *output*: `~40.000` token.

| Komponen | Tarif / Paket | Estimasi / 1 Kegiatan (50 Bukti) | Estimasi Uji Coba (10 Kegiatan/Bulan) |
| :--- | :--- | :---: | :---: |
| **DeepSeek-V4.1-Flash** (`deepseek-flash`) — *Off-Peak* | Hit `$0,003`/1M · Miss `$0,15`/1M · Out `$0,60`/1M | `~$0,042` (`~Rp700`) | `~$0,42` (`~Rp7.000`) |
| **DeepSeek-V4.1-Flash** (`deepseek-flash`) — *Peak* | Hit `$0,006`/1M · Miss `$0,30`/1M · Out `$1,20`/1M | `~$0,085` (`~Rp1.400`) | `~$0,85` (`~Rp14.000`) |
| **Supabase** (Auth, PostgreSQL, Storage) | Free Tier: 500 MB DB, 1 GB Storage (50 bukti × ~500 KB ≈ 25 MB/kegiatan), 50K MAU | `Rp0` | `Rp0` |
| **Cloudflare Workers & Containers** | Workers Assets gratis; Containers memerlukan paket **Workers Paid** `$5/bulan` (sudah termasuk kuota eksekusi dasar) | *Shared* | **`$5,00` (`~Rp82.500/bln`)** |
| **Total Estimasi Operasional Uji Coba** | — | **`~Rp700–Rp1.400`/kegiatan** (variabel AI) | **`~Rp90.000–Rp97.000/bulan`** (termasuk *fixed* Workers Paid) |

> **Pembatasan biaya yang disarankan untuk Subbab 5.2:** Kuota maksimum **50 bukti per kegiatan**, ukuran file **≤ 5 MB/bukti** (diperkecil otomatis di browser sebelum unggah), *rate limit* panggilan AI per kegiatan, dan penggunaan *prompt caching*.

---

## 5. Rekomendasi Strategis Tech League & Traceability ke PRD

### 5.1 Prioritas 9 Hari Menuju Submit *Preliminary* (28 Des 2026 – 6 Jan 2027)
1. **Amankan jalur *end-to-end* P0 lebih dulu:** Pastikan satu skenario demo utuh (upload RAB `.xlsx` → upload 8–10 bukti sintetis dengan 2–3 anomali nyata → Gerbang 1 → `cocokkan_rab` & `periksa_bukti` → Gerbang 2 + salin/WA klarifikasi → `buat_xlsx` & `buat_docx` → Gerbang 3 + jejak audit) berjalan stabil di URL produksi sebelum memoles fitur P1.
2. **Siapkan bukti terukur untuk Subbab 5.1:** Jalankan skrip evaluasi pada **50 bukti sintetis** (`ground_truth.json`) dan uji SUS minimal kepada **5–8 bendahara/mantan bendahara** agar seluruh teks kuning Subbab 5.1 terisi data nyata.
3. **Isi Lampiran A (4 tangkapan layar utama):**
   - `A.1`: Halaman unggah RAB & bukti (tampak indikator kualitas foto & batas kuota).
   - `A.2`: Gerbang 1 *split-pane* (foto nota di kiri, hasil ekstraksi + *confidence score* di kanan).
   - `A.3`: Gerbang 2 panel temuan anomali + tombol keputusan + draf pesan klarifikasi.
   - `A.4`: Gerbang 3 pratinjau ringkasan buku kas XLSX, draf LPJ DOCX, dan riwayat jejak audit.
4. **Isi Lampiran C (kandidat 2–3 blok kode ≤ 10 baris):**
   - *Blok 1:* Penegakan gerbang HITL pada backend Go (menolak `buat_xlsx`/`buat_docx` jika Gerbang 2 belum `disetujui`).
   - *Blok 2:* Verifikasi aritmetika deterministik `sum(items) == total` setelah `baca_bukti`.
   - *Blok 3:* Penanganan gagal ekstraksi DeepSeek yang membuka jalur **Isi Manual**.
5. **Tunjukkan di video demo:** Sengaja masukkan **1 nota buram/bermasalah** dan **1 nota di luar periode/POS RAB**, perlihatkan agen **berhenti menunggu keputusan manusia** dan menolak mengunduh LPJ sebelum Gerbang 3 disetujui — ini momen pembeda terkuat dibanding demo "chatbot AI biasa".

### 5.2 Matriks *Traceability* Temuan Audit → PRD

| ID Audit | Diselesaikan pada Bagian PRD ([PRD.md](file:///Users/rian/Documents/lpjin/docs/PRD.md)) |
| :--- | :--- |
| **AUD-01** (Konflik AI model) | Bab 5.1 (DeepSeek-V4.1-Flash sebagai model tunggal melalui `AIProvider`) & Bab 6.2 |
| **AUD-02** (Gerbang `cocokkan_rab`) | Bab 3.1–3.2 (alur & state machine) dan Bab 4 (`FR-05` & `FR-07`) |
| **AUD-03** (Cabang 0 anomali) | Bab 3.1 (*flowchart* kondisional) dan Bab 4 (`FR-07`) |
| **AUD-04** (Mekanisme `minta_klarifikasi`) | Bab 1.3 (lingkup MVP), Bab 4 (`FR-07`), dan Bab 8 (API klarifikasi) |
| **AUD-05** (Kelengkapan ERD) | Bab 7 (ERD 13 entitas + PostgreSQL DDL + RLS) |
| **AUD-06** (Async & Cloudflare Container) | Bab 6.3 (Job Queue DB + SSE/polling) dan Bab 9.1 (SLO) |
| **AUD-07** (Keterbatasan `godocx v0.1.5`) | Bab 4 (`FR-09`), Bab 6.2 (catatan implementasi), dan Bab 5.3 |
| **AUD-08** (*Placeholder* kuning) | Bab 11 (evaluasi 50 bukti & SUS) & Bab 12 (kesiapan Lampiran A/C) |
| **AUD-09** (Target KPI Subbab 5.1) | Bab 11.2 (tabel KPI & ambang kelulusan kuantitatif) |
| **AUD-10** (Prompt injection & math LLM) | Bab 5.2 (pemisahan AI vs Go) & Bab 5.4 (protokol keamanan agen) |
| **AUD-11** (*Edge cases* transaksi Indonesia) | Bab 4 (`FR-06` daftar 9 aturan `R-01..R-09`) & Bab 10 (12 *edge cases*) |
