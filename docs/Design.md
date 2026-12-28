# UI/UX Design System & Spesifikasi Layar: LPJin v1.0 (MVP)

> **Rujukan:** [PRD.md](file:///Users/rian/Documents/lpjin/docs/PRD.md) · [Requirements.md](file:///Users/rian/Documents/lpjin/docs/Requirements.md)  
> **Konsep visual:** *Buku Kas Akademik Modern* (light-first, bersih, tenang, kredibel untuk pemeriksaan dokumen keuangan mahasiswa)

---

## 1. Arah Desain & Keputusan Visual (*Intentionality*)

| Aspek | Keputusan | Alasan |
| :--- | :--- | :--- |
| **Tema** | **Light-first** (kertas hangat `#FAF9F6` + permukaan `#FFFFFF`) | Bendahara memeriksa foto nota kertas dan tabel angka panjang; layar terang hangat mengurangi silau dan terasa selaras dengan konteks buku kas akademik. |
| **Palette** | 1 warna utama (**Ledger Teal** `#0F5C4D`) + 1 aksen tunggal (**Amber Stamp** `#9A4407`) + netral | Menjaga fokus: teal untuk navigasi dan aksi persetujuan final; amber hanya muncul untuk hal yang membutuhkan perhatian manusia (Gerbang HITL dan skor keyakinan rendah). |
| **Tipografi** | **Plus Jakarta Sans** (UI & judul) + **IBM Plex Mono** (`tabular-nums` untuk Rupiah, kode bukti/pos, dan waktu audit) | Plus Jakarta Sans sangat mudah dibaca pada kalimat Bahasa Indonesia; `tabular-nums` menjaga kolom angka Rupiah sejajar vertikal agar mudah dibandingkan secara visual. |
| **Tata Letak** | *Guided 5-Step Workspace* + *Collapsible Agent Drawer* | Pengguna langsung tahu tahap saat ini dan satu keputusan yang perlu diambil di setiap layar, tanpa dipenuhi kartu statistik dekoratif. |
| **Radius & Elevasi** | Radius terbatas (`4px` input/badge, `8px` tombol/kartu, `12px` modal); kartu datar berborder, bayangan hanya pada modal/drawer/sticky bar | Menghindari tampilan serba pill dan kartu melayang; garis border tipis memberi struktur rapi mirip tabel akuntansi. |
| **Gerak (*Motion*)** | *Subtle & Purposeful* (`150–200ms` transisi tab, drawer, dan perubahan status) | Hanya memberi umpan balik saat state berubah atau panel dibuka. Tanpa animasi mengambang atau *pulse* berulang tanpa henti. |

### Batasan Anti-Slop pada UI LPJin
- Tanpa gradien ungu-biru, latar grid, efek *glassmorphism* menyeluruh, atau *glow*.
- Tanpa kartu statistik palsu, daftar aktivitas fiktif, emoji hias di judul/tombol, atau lencana "AI Powered".
- Label tombol selalu spesifik sesuai aksi nyata (misal: *"Simpan Koreksi dan Setujui"*, *"Setujui Gerbang 2 dan Susun Dokumen"*), bukan label umum seperti *"Mulai"* atau *"Jelajahi"*.
- Tidak menggunakan karakter *em dash* pada teks antarmuka; gunakan koma, titik dua, atau tanda kurung.
- Status kepatuhan tidak boleh mengandalkan warna saja: selalu padukan **warna + ikon fungsional + label teks**.

---

## 2. Design Tokens (Tailwind CSS v4) & Verifikasi Kontras WCAG 2.x

### 2.1 `@theme` CSS (`frontend/src/index.css`)

```css
@import "tailwindcss";

@theme {
  /* Surface & Canvas */
  --color-canvas: #FAF9F6;
  --color-surface: #FFFFFF;
  --color-surface-subtle: #F4F3EE;

  /* Ink / Text */
  --color-ink: #18181B;
  --color-ink-secondary: #4B5563;
  --color-ink-muted: #52525B;

  /* Primary: Ledger Teal */
  --color-teal: #0F5C4D;
  --color-teal-deep: #0B463B;
  --color-teal-tint: #E6F4F1;

  /* Single Accent: Amber Stamp (khusus HITL & low-confidence) */
  --color-amber: #9A4407;
  --color-amber-text: #7C3605;
  --color-amber-tint: #FEF3C7;

  /* Semantic Status */
  --color-ok-text: #14532D;
  --color-ok-bg: #DCFCE7;
  --color-danger: #B91C1C;
  --color-danger-text: #991B1B;
  --color-danger-bg: #FEE2E2;
  --color-info-text: #1E3A8A;
  --color-info-bg: #DBEAFE;

  /* Borders */
  --color-border-subtle: #D4D4D8;
  --color-border-control: #71717A;

  /* Typography */
  --font-sans: "Plus Jakarta Sans", system-ui, -apple-system, sans-serif;
  --font-mono: "IBM Plex Mono", ui-monospace, SFMono-Regular, monospace;

  /* Radii */
  --radius-control: 4px;
  --radius-card: 8px;
  --radius-modal: 12px;
}
```

### 2.2 Tabel Rasio Kontras WCAG 2.x (Terverifikasi Matematis)

| Pasangan Warna | Hex Teks / Elemen | Hex Latar | Rasio | Batas Minimum | Status |
| :--- | :---: | :---: | :---: | :---: | :---: |
| Teks utama di kanvas | `#18181B` | `#FAF9F6` | **16.83:1** | 4.5:1 | LULUS |
| Teks utama di kartu putih | `#18181B` | `#FFFFFF` | **17.72:1** | 4.5:1 | LULUS |
| Teks sekunder di kanvas | `#4B5563` | `#FAF9F6` | **7.18:1** | 4.5:1 | LULUS |
| Teks sekunder di putih | `#4B5563` | `#FFFFFF` | **7.56:1** | 4.5:1 | LULUS |
| Teks keterangan (*muted*) | `#52525B` | `#FFFFFF` | **7.73:1** | 4.5:1 | LULUS |
| Tombol utama Ledger Teal | `#FFFFFF` | `#0F5C4D` | **7.90:1** | 4.5:1 | LULUS |
| Tautan / judul aksen Teal | `#0F5C4D` | `#FFFFFF` | **7.90:1** | 4.5:1 | LULUS |
| Badge Teal lembut | `#0B463B` | `#E6F4F1` | **9.51:1** | 4.5:1 | LULUS |
| Tombol aksi Amber Stamp | `#FFFFFF` | `#9A4407` | **6.55:1** | 4.5:1 | LULUS |
| Sorotan low-confidence / HITL | `#7C3605` | `#FEF3C7` | **7.90:1** | 4.5:1 | LULUS |
| Status Patuh / Setuju | `#14532D` | `#DCFCE7` | **8.30:1** | 4.5:1 | LULUS |
| Status Kritis / Tolak | `#991B1B` | `#FEE2E2` | **6.80:1** | 4.5:1 | LULUS |
| Tombol Bahaya (*destructive*) | `#FFFFFF` | `#B91C1C` | **6.47:1** | 4.5:1 | LULUS |
| Status Info / Proses | `#1E3A8A` | `#DBEAFE` | **8.49:1** | 4.5:1 | LULUS |
| Border input & kontrol (non-teks) | `#71717A` | `#FFFFFF` | **4.83:1** | 3.0:1 | LULUS |
| Focus ring keyboard (non-teks) | `#0F5C4D` | `#FAF9F6` | **7.50:1** | 3.0:1 | LULUS |

---

## 3. Peta Navigasi & Spesifikasi 7 Layar Utama

### Peta Rute Frontend (`react-router 8.5.5`)

| Layar | Rute | Peran | Keputusan Utama Pengguna |
| :--- | :--- | :---: | :--- |
| 1. Login & Organisasi | `/login`, `/organisasi` | Semua | Masuk akun dan pilih ormawa aktif |
| 2. Daftar Kegiatan | `/kegiatan` | Semua | Pilih kegiatan untuk dilanjutkan atau buat kegiatan baru |
| 3. Tahap 1: Persiapan & Bukti | `/kegiatan/:id/persiapan` | `bendahara` (write) | Lengkapi RAB, aturan bukti, unggah nota, dan picu agen |
| 4. Tahap 2: Gerbang 1 (Ekstraksi) | `/kegiatan/:id/gerbang-1` | `bendahara` (write) | Verifikasi angka OCR vs foto nota sebelum pencocokan RAB |
| 5. Tahap 3: Gerbang 2 (Kepatuhan) | `/kegiatan/:id/gerbang-2` | `bendahara` (write) | Putuskan temuan anomali, petakan pos ambigu, buka draf klarifikasi |
| 6. Tahap 4: Gerbang 3 (Dokumen) | `/kegiatan/:id/gerbang-3` | Semua (final) | Tinjau draf buku kas XLSX dan LPJ DOCX, lalu finalisasi atau revisi |
| 7. Tahap 5: Jejak Audit | `/kegiatan/:id/audit` | Semua | Telusuri kronologi pemanggilan tool dan keputusan Bendahara |

### 3.1 Wireframe Konseptual: Kerangka Kerja 5 Tahap (Desktop `≥ 1024px`)

```text
+-----------------------------------------------------------------------------+
| [LPJin]  HMIF Gunadarma v  |  Workshop Web & AI 2026      [Panel Agen] [User]|
+-----------------------------------------------------------------------------+
| (1) Persiapan & Bukti > (2) Gerbang 1 > (3) Gerbang 2 > (4) Gerbang 3 > (5) |
+-----------------------------------------------------------------------------+
|                                                                             |
|  [ Konten utama layar aktif sesuai tahap ]                                  |
|                                                                             |
+-----------------------------------------------------------------------------+
| Sticky Action Bar (khusus gerbang): ringkasan sisa item + tombol keputusan  |
+-----------------------------------------------------------------------------+
```

### 3.2 Spesifikasi Detail Layar 3 (Tahap 1: Persiapan & Bukti + Command Bar)
- **Tiga tab datar:** `Rincian RAB` | `Bukti Transaksi (N/50)` | `Aturan Bukti`.
- **Tab RAB:** Tombol *Unduh Templat XLSX*, *Impor File RAB*, dan *Tambah Pos RAB*; tabel menampilkan `Kode Pos`, `Nama Pos`, `Qty & Satuan`, `Harga Satuan` (`mono tabular-nums`), `Total Anggaran`, dan aksi ubah/hapus.
- **Tab Bukti:** Desktop *drag-and-drop* + mobile tombol **Ambil Foto Nota** (`min-height: 44px`); daftar kartu tipis memuat thumbnail, kode `BKT-001`, status ekstraksi, badge peringatan kualitas (`Resolusi rendah` / `Berpotensi buram` / `Duplikat file`), serta metadata opsional panitia.
- **Agent Command Bar (bawah tab):** Input perintah `"Susun LPJ kegiatan ini"` dengan tombol utama **Jalankan Pemeriksaan** (disabled sampai minimal 1 Pos RAB dan 1 bukti tersedia, disertai alasan teks jelas).

### 3.3 Spesifikasi Detail Layar 4 (Tahap 2: Gerbang 1 Split-Pane)

```text
+-------------------------------+---------------------------------------------+
|  BKT-004 (4 dari 12)          |  Hasil Ekstraksi: BKT-004                   |
|  [Zoom -] [Zoom +] [Putar 90] |  Status: Perlu dicek (keyakinan 0.62)       |
|  +-------------------------+  |                                             |
|  |                         |  |  Tanggal:       [2026-12-16]   [Yakin 0.96] |
|  |   Viewer Foto Nota      |  |  Merchant:      [Toko Maju]    [Yakin 0.89] |
|  |   (scroll / pinch)      |  |  Total Nominal: [175000] <-- AMBER (0.62)   |
|  |                         |  |  [!] Selisih aritmetika: item Rp165.000     |
|  +-------------------------+  |  Tabel Item (editable) + [Pisah Transaksi]  |
|  < Prev   Daftar Bukti  Next> |  [Tolak Bukti]  [Simpan Koreksi & Setujui]  |
+-------------------------------+---------------------------------------------+
| Sticky Bar: 4 menunggu  | [Setujui Semua Transaksi Bersih (6)] [Lanjut G2]  |
+-----------------------------------------------------------------------------+
```

- Pada viewport mobile (`< 1024px`), panel berubah menjadi tab *Foto Nota* dan *Form Data* agar tetap nyaman di layar 360px tanpa overflow horizontal.
- Bukti berstatus `failed` menampilkan kotak error informatif dan tombol **Isi Data Manual**.

### 3.4 Spesifikasi Detail Layar 5 (Tahap 3: Gerbang 2 Kepatuhan & Klarifikasi)
- Filter ringkas: `Semua` | `Kritis (N)` | `Peringatan (N)` | `Pos Ambigu (N)` | `Draf Klarifikasi (N)`.
- Jika `0 temuan` (cabang `AUD-03`): tampilkan banner hijau tenang *"Semua bukti patuh terhadap RAB dan aturan ormawa. Anda dapat langsung menyusun buku kas dan draf LPJ."*
- Untuk transaksi `ambigu`/`di_luar_pos`: sediakan *dropdown* **Pilih Pos RAB** inline langsung pada baris.
- Untuk tiap temuan: tampilkan kode aturan (`R-01..R-09`), keparahan (ikon + badge), penjelasan, saran tindak lanjut, serta 3 tombol: **Terima Temuan**, **Tolak (Wajib Alasan)**, **Koreksi Data**.
- Panel **Draf Klarifikasi**: menampilkan ikon gembok dan keterangan *"Terkunci hingga Gerbang 2 disetujui"* selama status `draft_terkunci`; setelah disetujui, otomatis membuka tombol **Salin Pesan**, **Buka WhatsApp**, dan **Buka Email**.

### 3.5 Spesifikasi Detail Layar 6 (Tahap 4: Gerbang 3 Pratinjau & Finalisasi)
- Dua panel pratinjau: **Ringkasan Buku Kas (`.xlsx`)** (tabel Pagu vs Realisasi + Saldo Akhir) dan **Pratinjau Draf LPJ (`.docx` `DRAF vN`)** (tampilan HTML terstruktur BAB I sampai IV).
- Tombol keputusan: **Minta Revisi** (membuka modal catatan revisi wajib ≥ 10 karakter) dan **Setujui dan Finalisasi** (warna Ledger Teal; mengunci dokumen menjadi `FINAL`).
- Bagi peran `peninjau`, tombol revisi/finalisasi disembunyikan dan hanya tampil tombol unduh jika status sudah `finalized`.

### 3.6 Spesifikasi Detail Layar 7 (Jejak Audit) & *Agent Execution Drawer*
- **Jejak Audit:** Tabel kronologis (`Waktu WIB`, `Aktor`, `Kategori`, `Ringkasan`, tombol `Lihat Detail Diff` untuk perubahan manual) dengan filter aktor (`semua`/`agen`/`bendahara`) dan pencarian teks.
- **Agent Execution Drawer (global, dapat dilipat):** Menampilkan *timeline* eksekusi SSE *real-time* (nama *tool*, model `deepseek-flash` untuk panggilan AI, durasi ms, status, dan titik henti gerbang). Saat koneksi SSE terputus, tampilkan indikator *"Menyambung ulang (mode pemantauan berkala aktif)"*.

---

## 4. Matriks 3 State Wajib (Empty / Loading / Error)

| Layar | Empty State (sebab + 1 aksi) | Loading State (konteks jelas) | Error State (sebab + pemulihan) |
| :--- | :--- | :--- | :--- |
| Daftar Kegiatan | *"Belum ada kegiatan di organisasi ini. Buat kegiatan pertama untuk mulai menyusun LPJ."* + tombol **Buat Kegiatan** | Skeleton baris daftar + teks *"Memuat daftar kegiatan..."* | *"Gagal memuat kegiatan. Periksa koneksi Anda lalu coba lagi."* + tombol **Muat Ulang** |
| Tab RAB | *"RAB belum diisi. Unduh templat XLSX atau tambahkan pos anggaran pertama."* | *"Memvalidasi baris RAB..."* | Tampilkan tabel error per nomor baris (`Baris 7: harga satuan harus lebih dari 0`) + tombol **Unggah Ulang** |
| Tab Bukti | *"Belum ada bukti transaksi. Unggah foto nota, struk QRIS, atau PDF (maks 50 bukti)."* | Progress bar per file (`Mengunggah 3 dari 8 bukti...`) | *"File nota.jpg ditolak: format tidak valid. Gunakan JPEG, PNG, WebP, atau PDF."* |
| Gerbang 1 | *"Tidak ada bukti menunggu tinjauan."* + tombol **Lanjut ke Analisis** | *"Agen sedang membaca bukti (4/12 selesai)..."* | *"Layanan pembacaan otomatis sedang sibuk. Anda tetap dapat mengisi transaksi ini secara manual."* + **Isi Manual** |
| Gerbang 2 | *"Semua bukti patuh tanpa temuan anomali."* + tombol **Susun Dokumen LPJ** | *"Mencocokkan RAB dan memeriksa aturan kepatuhan..."* | *"Pemeriksaan ulang gagal tersimpan. Data terakhir tetap aman, silakan ulangi."* |
| Gerbang 3 | *"Dokumen belum dibuat. Selesaikan Gerbang 2 terlebih dahulu."* | *"Menyusun buku kas XLSX dan draf LPJ DOCX..."* | *"Gagal membuat dokumen vN. Coba buat ulang atau periksa koneksi."* |
| Jejak Audit | *"Belum ada aktivitas tercatat pada kegiatan ini."* | *"Memuat riwayat audit..."* | *"Gagal memuat log audit. Coba muat ulang."* |

---

## 5. Aksesibilitas, Navigasi Keyboard, & Copywriting UI

- **Keyboard:** Seluruh tombol, tab, form, dan baris tabel dapat dijangkau via `Tab`/`Shift+Tab`, diaktifkan dengan `Enter`/`Space`. Semua modal/drawer dapat ditutup dengan `Escape` dan mengembalikan fokus ke tombol pemicu.
- **Focus Ring:** Dilarang `outline: none` tanpa pengganti; gunakan `:focus-visible { outline: 2px solid #0F5C4D; outline-offset: 2px; }` (kontras `7.50:1`).
- **Mobile & Zoom:** Seluruh tombol/tap target `≥ 44×44px`; input berada di area aman sehingga saat keyboard mobile muncul, elemen terfokus otomatis `scrollIntoView`; layout tidak terpotong pada zoom browser **200%**.
- **Aturan Copywriting UI (Bahasa Indonesia):** Singkat, faktual, dan transparan. Contoh yang benar: *"Skor keyakinan 0.62: periksa nominal nota ini sebelum menyetujui."* Hindari klaim berlebihan seperti *"AI canggih mendeteksi 100% kecurangan secara otomatis"*.
