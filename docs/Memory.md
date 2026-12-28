# Memory (Project Context & Runtime Agent Memory) — LPJin v1.0

> **Rujukan:** [PRD.md](file:///Users/rian/Documents/lpjin/docs/PRD.md) · [Architecture.md](file:///Users/rian/Documents/lpjin/docs/Architecture.md) · [TRD.md](file:///Users/rian/Documents/lpjin/docs/TRD.md) · [security-rules.md](file:///Users/rian/Documents/lpjin/docs/security-rules.md)  
> **Format Dua Bagian:**  
> - **Bagian 1:** *Project Memory & Engineering Context* (panduan hidup untuk AI coding agent Cursor/Antigravity & tim developer 4 orang).  
> - **Bagian 2:** *LPJin Runtime Agent Context & Memory Architecture* (arsitektur memori agen AI saat memproses LPJ di produksi).

---

## BAGIAN 1 — Project Memory & Engineering Context

### 1.1 Ringkasan Produk dalam 5 Kalimat
LPJin adalah Progressive Web App (PWA) berbasis agen kecerdasan buatan kolaboratif (*Human-in-the-Loop*) yang membantu bendahara organisasi/kepanitiaan mahasiswa memeriksa kepatuhan bukti transaksi terhadap RAB hingga tingkat **harga satuan** serta menyusun draf buku kas (`.xlsx`) dan LPJ (`.docx`). Berdasarkan satu instruksi tingkat tinggi (mis. *"Susun LPJ kegiatan ini"*), orkestrator backend Go menjalankan 6 *tool* (`baca_bukti`, `cocokkan_rab`, `periksa_bukti`, `minta_klarifikasi`, `buat_xlsx`, `buat_docx`) secara berurutan. Setiap aksi krusial berhenti pada **3 gerbang persetujuan** (Gerbang 1: ekstraksi, Gerbang 2: temuan & klarifikasi, Gerbang 3: dokumen final) dengan jejak audit *append-only*. Target kompetisi adalah **Tech League 2026 (SoftDev)** oleh tim **Kami Ke Sini Naik Onta** (Universitas Gunadarma) dengan tenggat berkas *preliminary* **4–6 Januari 2027**. Demo dan dataset evaluasi wajib 100% menggunakan data sintetis.

### 1.2 *Non-Negotiable Invariants* (10 Hukum Besi LPJin)
Setiap developer maupun AI coding agent **dilarang keras** melanggar aturan berikut:
1. **Uang = `BIGINT` Rupiah (`int64`):** Nol `FLOAT`/`DOUBLE`/`REAL`/`float64` untuk penyimpanan atau penjumlahan uang (`ADR-007`).
2. **Aritmetika & Aturan Eksak = Go Only:** LLM tidak pernah diberi wewenang menjumlahkan buku kas atau mengarang angka di narasi LPJ (`ADR-003`, `SEC-07`).
3. **3 Gerbang HITL Ditegakkan di Backend:** `buat_xlsx`, `buat_docx`, unduh final, dan aksi kirim klarifikasi wajib mengembalikan `HTTP 409 GATE_LOCKED` jika gerbang terkait belum disetujui (`SEC-08`).
4. **RLS Aktif di Seluruh 13 Tabel:** Plus pengecekan peran `bendahara`/`peninjau` di middleware/service Go (`SEC-02`).
5. **Private Storage + Signed URL 15 Menit:** Bucket `bukti-transaksi` & `dokumen-lpj` selalu `public = false` (`SEC-04`).
6. **Pertahanan *Indirect Prompt Injection*:** Teks OCR wajib dibungkus `<untrusted_receipt_data>` sebelum masuk prompt LLM tahap lanjut (`SEC-06`).
7. **Anti-*Excel Formula Injection*:** Sel teks user/OCR di `excelize` wajib melewati `SanitizeExcelCell()` (`SEC-09`).
8. **Programmatic DOCX Builder:** Bangun `.docx` dari nol memakai `godocx v0.1.5` tanpa *cell merge*/nested table kompleks; selalu *resize* gambar secara proporsional (`ADR-006`).
9. **Stateless Container / Stateful DB:** Tidak ada state *job* di RAM saja; seluruh progres `sesi_agen` disimpan di PostgreSQL dengan streaming SSE + fallback polling (`ADR-004`).
10. **Synthetic-Only Demo:** Nol data keuangan/pribadi mahasiswa asli di repo, tangkapan layar, maupun dataset (`SEC-18`).

### 1.3 Tech Stack Terkunci & Resolusi Konflik Proposal
- **Frontend:** `React 19.3.1`, `Tailwind CSS 4.3.5`, `Vite 8.4.5`, `react-router 8.5.5`, `vite-plugin-pwa 2.0.0`, `@supabase/supabase-js 2.121.0`.
- **Backend:** `Go 1.27.5`, `chi v5.5.0`, `golang-jwt v5.4.0`, `pgx v5.13.0`, `excelize v2.11.1`, `godocx v0.1.5`.
- **AI Layer (`AUD-01`, `ADR-002`):** Model tunggal **DeepSeek-V4.1-Flash** (`deepseek-flash`). Panggilan ulang memakai model yang sama. Bila ekstraksi tetap gagal atau layanan tidak tersedia, Bendahara dapat memilih **Isi Manual** di Gerbang 1.
- **Infra:** Supabase (Auth, PostgreSQL, Private Storage) + Cloudflare Workers & Containers (`Wrangler 4.176.2`, `@cloudflare/containers 0.3.7`).
- **Resolusi Penting Lainnya:** `cocokkan_rab` tanpa gerbang sendiri tetapi item `ambigu`/`di_luar_pos` diselesaikan di Gerbang 2 (`AUD-02`); cabang `0 anomali` melompati `minta_klarifikasi` (`AUD-03`); klarifikasi MVP via draf terkunci + *Salin* / `wa.me` / `mailto:` (`AUD-04`); ERD diperluas dari 8 menjadi 13 tabel (`AUD-05`).

### 1.4 *Known Pitfalls & Traps*
| Trap | Realita Teknis yang Harus Diingat |
| :--- | :--- |
| Model ID DeepSeek | Gunakan **`deepseek-flash`** (nama eksperimental lama seperti `deepseek-v4-flash-vision-exp` sudah dipensiunkan). |
| `gomutex/godocx v0.1.5` | Lemah pada *round-tripping* templat kompleks, `colspan`/`rowspan`, dan multi-section header/footer; wajib hitung aspek rasio gambar manual agar tidak gepeng. |
| Cloudflare Container | Bisa masuk mode *sleep* (`sleepAfter = "120s"`). Wajib pakai `pgxpool` ke Supabase Session Pooler dan simpan state job di DB agar bisa *resume*. |
| *Excel Formula Injection* | Nama merchant seperti `=CMD\|...` dapat menjadi rumus berbahaya di Excel jika tidak di-escape prefix apostrof `'`. |
| Jumlah Entitas ERD | Proposal `Gambar B.1` memiliki **8** entitas (bukan 7); implementasi MVP memakai **13** tabel. |
| Data Survei Proposal | `n = 11` (7 PT, 11–13 Des 2026); `11/11` transfer bank, `9/11` QRIS, `10/11` bukti hilang/tidak lengkap, `10/11` revisi ≥1× (`4/11` ≥3×), `6/11` >1 hari, `9/11` RAB harga satuan, `11/11` khawatir akurasi baca nota. |

### 1.5 Peta Dokumen & Status Proyek (per 28 Desember 2026)

| File | Status | Peran |
| :--- | :---: | :--- |
| [01-analisa-proposal.md](file:///Users/rian/Documents/lpjin/docs/01-analisa-proposal.md) | Selesai | Analisa PDF proposal, audit `AUD-01..11`, estimasi biaya |
| [PRD.md](file:///Users/rian/Documents/lpjin/docs/PRD.md) | Selesai | Kontrak produk, `FR-01..10`, JSON Schema 6 tool |
| [Architecture.md](file:///Users/rian/Documents/lpjin/docs/Architecture.md) | Selesai | C4, Clean Architecture, diagram sekuens, `ADR-001..008` |
| [TRD.md](file:///Users/rian/Documents/lpjin/docs/TRD.md) | Selesai | Dockerfile, Wrangler, middleware, wire AI, `excelize`/`godocx`, SSE |
| [ERD.md](file:///Users/rian/Documents/lpjin/docs/ERD.md) | Selesai | ERD 13 entitas, kamus data, 3 file migrasi SQL + RLS |
| [Data-Rules.md](file:///Users/rian/Documents/lpjin/docs/Data-Rules.md) | Selesai | Presisi Rupiah, validasi file/RAB, rule engine `R-01..09`, sanitasi |
| [Requirements.md](file:///Users/rian/Documents/lpjin/docs/Requirements.md) | Selesai | ID atomik `REQ-*`, Gherkin, matriks *traceability* |
| [Design.md](file:///Users/rian/Documents/lpjin/docs/Design.md) | Selesai | Token Tailwind v4, kontras WCAG AA, wireframe 7 layar, 3 states |
| [Threat-Map.md](file:///Users/rian/Documents/lpjin/docs/Threat-Map.md) | Selesai | STRIDE + OWASP LLM (`THR-01..14`) & *trust boundaries* |
| [security-rules.md](file:///Users/rian/Documents/lpjin/docs/security-rules.md) | Selesai | 18 aturan keamanan `SEC-01..18` & checklist PR |
| [Memory.md](file:///Users/rian/Documents/lpjin/docs/Memory.md) | Selesai | File ini (Project Memory + Runtime Agent Memory) |
| [Tasks.md](file:///Users/rian/Documents/lpjin/docs/Tasks.md) | Selesai | Backlog 68 tugas (`T-001..T-068`) 28 Des 2026 – 6 Jan 2027 |

**Tahap berikutnya:** Eksekusi backlog `T-001` s.d. `T-068` di [Tasks.md](file:///Users/rian/Documents/lpjin/docs/Tasks.md) (setup monorepo → migrasi SQL → backend Go → AIProvider & 6 tool → frontend PWA → eval 50 bukti & SUS → submit preliminary 4–6 Jan 2027).

---

## BAGIAN 2 — LPJin Runtime Agent Context & Memory Architecture

### 2.1 Model 3 Lapis Memori Runtime Agen

```text
+-------------------------------------------------------------------------+
| Lapis 1: Static Prompt Memory (Immutable / Prompt-Cached Prefix)        |
| • System prompt + instruksi anti-prompt-injection + definisi 6 tool     |
| • ~2.000 token statis di messages[0] -> maksimalkan DeepSeek cache hit  |
+-------------------------------------------------------------------------+
| Lapis 2: Working / Episodic Session Memory (PostgreSQL-Backed)          |
| • Tabel sesi_agen + eksekusi_tool + status_gerbang_1/2/3                |
| • Dihidrasi ulang setiap kali API lanjut/re-check/container restart     |
+-------------------------------------------------------------------------+
| Lapis 3: Activity Reference Context (Scoped Read-Only Grounding)        |
| • Daftar POS_RAB kegiatan aktif + aturan_bukti + serapan deterministik  |
| • Dibatasi ketat pada 1 kegiatan_id (cegah context rot & bocor lintas)  |
+-------------------------------------------------------------------------+
```

| Lapis | Lokasi Penyimpanan | Umur (*TTL*) | Konten yang Boleh Masuk | Konten yang Dilarang |
| :--- | :--- | :--- | :--- | :--- |
| **Lapis 1 (Static)** | Konstanta kode Go (`internal/ai/prompts.go`) | Permanen per rilis | Instruksi peran, aturan format JSON, instruksi keamanan `<untrusted_receipt_data>`, skema 6 tool | Tanggal hari ini, nama kegiatan, UUID, data nota |
| **Lapis 2 (Working)** | PostgreSQL (`sesi_agen`, `eksekusi_tool`, `transaksi`, `temuan`) | Sepanjang siklus kegiatan | Status eksekusi, hasil ekstraksi tervalidasi, keputusan/koreksi Bendahara | Token JWT, Base64 gambar mentah di prompt tahap lanjut |
| **Lapis 3 (Grounding)** | Query SQL read-only per panggilan tool | Sekali panggilan (ephemeral) | `pos_rab` kegiatan aktif (`kode_pos`, `nama_pos`, `harga_satuan`, `sisa_pagu_pos`), parameter `aturan_bukti`, deskripsi kegiatan | Data kegiatan lain atau organisasi lain |

### 2.2 Strategi *Token Budget*, *Windowing*, & *Context Hygiene*
- **Satu bukti per panggilan `baca_bukti`:** Gambar dikompresi sisi klien (`max 1600px`, JPEG q=`0.82`) dan diproses terpisah per nota sehingga tidak pernah mencampur item antar nota (*cross-receipt hallucination*).
- **Tanpa meneruskan gambar di tahap `cocokkan_rab` / `periksa_bukti` / `minta_klarifikasi`:** Tahap 3–4 hanya menerima JSON terstruktur hasil Gerbang 1 yang sudah dibersihkan dan divalidasi (hemat token visual & kebal *prompt injection* gambar ulang).
- **Pemangkasan `kandidat_pos_rab`:** Kirim hanya kolom relevan (`pos_rab_id`, `kode_pos`, `nama_pos`, `harga_satuan_rab`, `sisa_pagu_pos`) tanpa kolom audit/timestamp.
- **Narasi `buat_docx` berbasis ringkasan fakta terverifikasi:** Kirim JSON agregat deterministik (nama kegiatan, tanggal, total pagu, total realisasi, saldo, jumlah bukti, jumlah temuan selesai/ditolak) agar LLM menyusun paragraf Bab I dan IV secara ringkas tanpa mengarang angka.

### 2.3 Isolasi Memori & Privasi
- Tidak ada memori global atau *shared vector store* lintas `organisasi_id` maupun lintas `kegiatan_id` pada MVP.
- Data hasil pemrosesan disimpan hanya di PostgreSQL & Private Storage proyek Supabase milik aplikasi (dengan kebijakan tanpa pelatihan model pihak ketiga pada penggunaan API komersial bila didukung provider).

### 2.4 Roadmap Memori Jangka Panjang (`v1.5` / `v2.0`)
- ***Organization Mapping Memory* (`v1.5`):** Menyimpan kamus preferensi `organisasi_id` (`(pola_nama_merchant_atau_item) → kode_pos_rab`) yang telah disetujui Bendahara pada kegiatan sebelumnya sebagai *few-shot hint* deterministik untuk meningkatkan akurasi `cocokkan_rab` di kegiatan berikutnya dalam organisasi yang sama — tetap tunduk pada isolasi `organisasi_id` dan review Gerbang 2.
