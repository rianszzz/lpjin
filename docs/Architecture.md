# Arsitektur Sistem — LPJin v1.0 (MVP)

> **Rujukan:** [PRD.md](file:///Users/rian/Documents/lpjin/docs/PRD.md) · [01-analisa-proposal.md](file:///Users/rian/Documents/lpjin/docs/01-analisa-proposal.md)  
> **Cakupan:** Arsitektur konteks & kontainer (C4), struktur monorepo, Clean Architecture backend Go, alur orkestrasi agen & pemulihan saat DeepSeek gagal, topologi Cloudflare + Supabase, serta *Architectural Decision Records* (`ADR-001` s.d. `ADR-008`).

---

## 1. Ringkasan & Prinsip Arsitektur

LPJin dirancang dengan **lima prinsip arsitektur inti** yang tidak boleh dilanggar selama implementasi:

1. **Pemisahan Orkestrator dari Antarmuka:** Frontend PWA tidak pernah memanggil API AI secara langsung. Seluruh orkestrasi *tool calling* (`baca_bukti`, `cocokkan_rab`, `periksa_bukti`, `minta_klarifikasi`, `buat_xlsx`, `buat_docx`) dijalankan oleh server Go agar setiap langkah dapat dicatat ke `jejak_audit`, diuji, dan dihentikan secara paksa di gerbang persetujuan.
2. **Stateless Container, Stateful Database:** Cloudflare Container dapat masuk mode *sleep* (`sleepAfter = "120s"`) kapan saja. Nol state pekerjaan boleh hidup hanya di RAM; seluruh state `sesi_agen`, `eksekusi_tool`, `bukti`, dan keputusan gerbang disimpan persisten di PostgreSQL Supabase.
3. **Pemisahan *AI Reasoning* vs *Deterministic Go Execution*:** Model multimodal menangani OCR visual, pemetaan semantik, penilaian visual stempel/TTD, serta penyusunan narasi/draf pesan. Seluruh aritmetika Rupiah (`BIGINT`), cek aturan kepatuhan eksak (`R-01..R-08`), pembuatan rumus XLSX (`excelize`), dan injeksi tabel DOCX (`godocx`) dieksekusi deterministik oleh kode Go.
4. ***Defense-in-Depth* 3 Gerbang HITL:** Kunci gerbang ditegakkan di backend (`HTTP 409 GATE_LOCKED`) dan diperkuat oleh status kolom di basis data. UI hanya mencerminkan state server.
5. **Integrasi DeepSeek:** Seluruh panggilan AI memakai `DeepSeek-V4.1-Flash` (`deepseek-flash`) melalui interface `AIProvider` dan `net/http`. Jika ekstraksi gagal, Bendahara dapat memasukkan transaksi secara manual di Gerbang 1.

---

## 2. Arsitektur Konteks & Kontainer (C4)

```mermaid
flowchart LR
    B["Bendahara (Browser / Mobile PWA)"] --> CFW["Cloudflare Worker (Static Assets PWA + API Proxy)"]
    P["Peninjau (Read-Only PWA)"] --> CFW
    CFW -- "SPA Static Assets" --> PWA["React 19 + Tailwind v4 + Vite PWA"]
    CFW -- "HTTPS /api/v1/* + SSE" --> DO["Durable Object (@cloudflare/containers)"]
    DO --> GO["Cloudflare Container: Go 1.27.5 (chi + Agent Orchestrator + docgen)"]
    B -- "Email/Password Login (JWT)" --> AUTH["Supabase Auth"]
    P -- "Email/Password Login (JWT)" --> AUTH
    GO -- "Verify JWT (golang-jwt)" --> AUTH
    GO -- "pgx v5 Pooled SQL" --> PG["Supabase PostgreSQL (13 Tabel + RLS)"]
    GO -- "Private Upload / Signed URL 15m" --> ST["Supabase Storage (bukti-transaksi & dokumen-lpj)"]
    GO -- "AI (net/http, tool calling)" --> DS["DeepSeek API (deepseek-flash)"]
```

### Tanggung Jawab Lapisan Kontainer

| Komponen | Peran | Statefulness |
| :--- | :--- | :--- |
| **Cloudflare Worker (`worker/`)** | Melayani aset statis PWA (dengan fallback SPA ke `index.html`) dan mem-proxy `/api/v1/*` serta SSE ke Durable Object Container. | *Stateless* |
| **Durable Object (`GoContainer`)** | Mengatur siklus hidup container Go (*start*, *health check*, *sleepAfter = 120s*), menyuntikkan *env secrets* ke runtime container. | Koordinator siklus hidup |
| **Go Container (`backend/`)** | REST API (`chi v5.5.0`), RBAC, orkestrator agen async + worker pool (`concurrency = 4`), rule engine `R-01..R-09`, `AIProvider`, generator XLSX (`excelize`) & DOCX (`godocx`). | *Stateless* (semua state di PG) |
| **Supabase Auth** | Penerbit & validator identitas pengguna (email/password → JWT). | Terkelola |
| **Supabase PostgreSQL** | Sumber kebenaran tunggal untuk 13 tabel domain, antrian/state `sesi_agen`, dan `jejak_audit` *append-only*. | Persisten (RLS aktif) |
| **Supabase Private Storage** | Penyimpanan privat file bukti transaksi & artefak `.xlsx`/`.docx` berversi; akses hanya via *signed URL* 15 menit. | Persisten (*private*) |
| **DeepSeek API** | Layanan inferensi multimodal eksternal (OCR visual, pencocokan semantik, draf klarifikasi, narasi ringkas Bab I/IV). | Eksternal *stateless* |

---

## 3. Struktur Monorepo & Clean Architecture

### 3.1 Tata Letak Direktori Target

```text
lpjin/
├── docs/                          # 12 dokumen spesifikasi (sumber kebenaran)
├── backend/
│   ├── Dockerfile                 # Multi-stage alpine build (non-root appuser)
│   ├── go.mod
│   ├── go.sum
│   ├── cmd/
│   │   ├── api/main.go            # Entrypoint HTTP server chi + graceful shutdown
│   │   └── eval/main.go           # Runner evaluasi otomatis 50 bukti sintetis
│   ├── migrations/
│   │   ├── 001_schema.sql         # 13 tabel + triggers
│   │   ├── 002_indexes.sql        # Indeks performa & dedup
│   │   └── 003_rls_and_storage.sql
│   └── internal/
│       ├── config/                # Loader env vars & validasi fail-fast
│       ├── domain/                # Struct murni, enum status, error sentinel (nol deps eksternal)
│       ├── middleware/            # RequestID, slog, Recoverer, SecurityHeaders, CORS, RateLimit, JWT, RBAC
│       ├── repo/                  # Query parameterized pgx v5 per agregat + Supabase Storage client
│       ├── ai/                    # Interface AIProvider, DeepSeek client, circuit breaker, sanitizer
│       ├── rules/                 # Rule engine deterministik R-01..R-08, cek aritmetika, dedup, normalisasi WA
│       ├── docgen/                # excelize builder (4 sheet + formula guard) & godocx builder + image resizer
│       ├── orchestrator/          # State machine 3 gerbang, worker pool async, SSE broker, tool dispatcher
│       ├── service/               # Use-case bisnis (organisasi, kegiatan, rab, bukti, transaksi, klarifikasi, dokumen)
│       └── handler/               # HTTP chi handlers, request validation, JSON envelope, SSE handler
├── frontend/
│   ├── index.html
│   ├── package.json
│   ├── vite.config.ts             # React + Tailwind v4 + vite-plugin-pwa
│   └── src/
│       ├── app/                   # Router, auth guard, query provider, layout shell
│       ├── pages/                 # 7 layar utama sesuai Design.md
│       ├── features/
│       │   ├── auth/
│       │   ├── kegiatan/
│       │   ├── rab/
│       │   ├── bukti/
│       │   ├── gate1/
│       │   ├── gate2/
│       │   ├── gate3/
│       │   ├── audit/
│       │   └── agent/             # Command bar & collapsible SSE timeline drawer
│       ├── components/            # Design system primitives (button, badge, modal, split-pane)
│       └── lib/                   # Supabase client, API fetch wrapper, image compressor, Laplacian blur check
├── worker/
│   ├── wrangler.jsonc             # Binding @cloudflare/containers + static assets
│   └── src/index.ts               # Proxy /api/v1/* ke Durable Object + SPA asset fallback
└── tests/
    └── dataset/                   # 50 bukti sintetis + ground_truth.json
```

### 3.2 Aturan Ketergantungan Paket Backend (*Dependency Direction*)

| Paket | Boleh Mengimpor | Dilarang Mengimpor |
| :--- | :--- | :--- |
| `domain` | Stdlib Go saja | `pgx`, `chi`, `ai`, `repo`, `handler` |
| `rules` | `domain`, stdlib | `pgx`, `chi`, `ai`, `handler` |
| `ai` | `domain`, `net/http`, stdlib | `repo`, `handler`, `orchestrator` |
| `docgen` | `domain`, `excelize`, `godocx`, `image/*` | `chi`, `ai`, `handler` |
| `repo` | `domain`, `pgx/v5`, stdlib | `handler`, `orchestrator`, `ai` |
| `service` | `domain`, `repo`, `rules`, `docgen` | `handler`, `chi` |
| `orchestrator` | `domain`, `repo`, `ai`, `rules`, `docgen`, `service` | `handler`, `chi` |
| `handler` | `domain`, `service`, `orchestrator`, `middleware` | `repo` langsung (wajib lewat `service`/`orchestrator`) |

---

## 4. Arsitektur Orkestrator Agen & Diagram Sekuens

### 4.1 Alur End-to-End 3 Gerbang HITL (Menutup `AUD-02`, `AUD-03`, `AUD-06`)

```mermaid
sequenceDiagram
    actor U as Bendahara (PWA)
    participant API as Go API (chi)
    participant ORC as Orkestrator & Worker Pool
    participant AI as AIProvider (DeepSeek)
    participant DB as PostgreSQL (Supabase)

    U->>API: POST /kegiatan/{id}/agent/runs (Idempotency-Key)
    API->>DB: Insert sesi_agen (queued) & lock status=extracting
    API-->>U: 202 Accepted (run_id, events_url)
    U->>API: GET /agent/runs/{runId}/events (SSE)
    ORC->>DB: Ambil daftar bukti status=uploaded
    loop Worker pool concurrency=4
        ORC->>AI: baca_bukti (image base64 + JSON Schema)
        AI-->>ORC: JSON ekstraksi + confidence_per_field
        ORC->>ORC: Validasi schema + cek aritmetika Go
        ORC->>DB: Simpan transaksi (menunggu_g1) + eksekusi_tool + jejak_audit
        ORC-->>U: SSE tool.completed (baca_bukti)
    end
    ORC->>DB: Update kegiatan=gate_1_pending, sesi_agen=waiting_gate
    ORC-->>U: SSE gate.waiting (Gerbang 1)

    U->>API: POST /kegiatan/{id}/gates/1/decide (setujui_dan_lanjut)
    API->>DB: Validasi 0 bukti menunggu, update kegiatan=analyzing
    ORC->>AI: cocokkan_rab + periksa_bukti (R-09 & visual R-05/R-06)
    ORC->>ORC: Rule engine deterministik R-01..R-08
    alt Ada temuan perlu_klarifikasi
        ORC->>AI: minta_klarifikasi (draf pesan terkunci)
        ORC->>DB: Simpan klarifikasi (status=draft_terkunci)
    else 0 temuan perlu klarifikasi
        ORC->>DB: Lewati minta_klarifikasi (AUD-03)
    end
    ORC->>DB: Update kegiatan=gate_2_pending
    ORC-->>U: SSE gate.waiting (Gerbang 2)

    U->>API: POST /kegiatan/{id}/gates/2/decide
    API->>DB: Validasi 0 temuan kritis menunggu & 0 ambigu
    API->>DB: Buka klarifikasi (siap_kirim), status=generating_docs
    ORC->>ORC: buat_xlsx (excelize) + buat_docx (godocx)
    ORC->>DB: Simpan dokumen v1 (draft) & status=gate_3_pending
    ORC-->>U: SSE gate.waiting (Gerbang 3)

    U->>API: POST /kegiatan/{id}/gates/3/decide (setuju)
    API->>DB: Lock dokumen=final, kegiatan=finalized, audit log
    API-->>U: 200 OK (LPJ siap diunduh)
```

### 4.2 Kegagalan Ekstraksi DeepSeek

```mermaid
sequenceDiagram
    participant ORC as Orkestrator Go
    participant CB as Circuit Breaker
    participant DS as DeepSeek (deepseek-flash)
    participant DB as PostgreSQL

    ORC->>CB: Call baca_bukti(bukti_id)
    alt Circuit tertutup atau probe Half-Open
        CB->>DS: HTTP POST /chat/completions (retry sesuai jenis kegagalan)
        DS-->>CB: Respons atau error
        CB-->>ORC: Hasil panggilan
    else Circuit terbuka
        CB-->>ORC: DeepSeek sementara tidak tersedia
    end
    alt JSON ekstraksi valid
        ORC->>DB: Simpan hasil dengan provider_model='deepseek-flash'
    else Panggilan gagal atau JSON tetap invalid
        ORC->>DB: Tandai bukti failed, catat ke audit, dan sediakan Isi Manual
        ORC-->>ORC: Lanjut ke bukti berikutnya
    end
```

*Circuit breaker* terbuka selama 120 detik setelah 3 kegagalan beruntun dalam 60 detik. Setelah jeda tersebut, satu panggilan ke DeepSeek menguji apakah layanan sudah pulih.

---

## 5. Arsitektur Integrasi Cloudflare & Supabase

1. **Routing Edge (`worker/src/index.ts`):**
   - Path berawalan `/api/v1/*`, `/healthz`, atau `/readyz` diteruskan langsung ke instance Durable Object Container (`env.GO_CONTAINER.idFromName("lpjin-primary")`).
   - Path lainnya dilayani dari binding `env.ASSETS` (React PWA). Permintaan navigasi HTML tanpa file statis diarahkan kembali ke `/index.html` (SPA routing).
   - SSE response harus meneruskan `request.body` dan header `Content-Type: text/event-stream`, `Cache-Control: no-cache` tanpa buffering tambahan di Worker.
2. **Siklus Hidup Container:**
   - `sleepAfter = "120s"` mencegah biaya idle panjang sekaligus menjaga container tetap hangat selama sesi demo interaktif.
   - Saat container baru menyala (`cold-start`), fungsi `resumeStuckJobs()` pada `main.go` mengecek baris `sesi_agen` berstatus `running` yang `updated_at`-nya lebih lama dari 3 menit dan menandainya siap dilanjutkan (*safe retry*), tanpa menghapus hasil bukti yang sudah berstatus `extracted`.
3. **Koneksi Database:**
   - Gunakan `pgxpool` dengan batas konservatif (`MaxConns = 10`, `MinConns = 2`, `MaxConnLifetime = 30m`) ke **Supabase Session Pooler** agar kompatibel dengan prepared statements `pgx v5`.
4. **Akses Berkas Privat:**
   - Upload bukti dilakukan melalui Go API (validasi *magic bytes* + SHA-256 + batas ukuran sebelum dikirim ke Supabase Storage).
   - Pembacaan gambar & unduhan `.xlsx`/`.docx` memakai *signed URL* berumur **15 menit** yang diterbitkan dinamis oleh Go setelah cek membership `organisasi_id`.

---

## 6. Architectural Decision Records (`ADR-001` s.d. `ADR-008`)

| ID | Keputusan | Konteks / Temuan | Konsekuensi & Trade-off |
| :--- | :--- | :--- | :--- |
| **ADR-001** | **Orkestrator agen ditulis dalam Go murni (`net/http`)**, tanpa framework agen pihak ketiga. | Subbab 3.3 masih bertanda `[konfirmasi kerangka kerja agen]` (`AUD-01`). Kebutuhan hanya 6 *tool* berurutan dengan 3 gerbang deterministik. | Lebih mudah diuji, *binary* Docker kecil, nol *hidden prompt*, kontrol penuh atas *hard gate* dan `jejak_audit`. Trade-off: menulis loop retry/SSE sendiri (~250 baris). |
| **ADR-002** | **DeepSeek-V4.1-Flash** (`deepseek-flash`) adalah satu-satunya model AI, diakses melalui interface `AIProvider` OpenAI-compatible. | Menyelaraskan spesifikasi model AI di proposal (`AUD-01`). | Panggilan ulang dan *circuit breaker* menggunakan DeepSeek. Jika ekstraksi gagal, Bendahara dapat memilih **Isi Manual**. |
| **ADR-003** | **Pemisahan *AI Reasoning* vs *Deterministic Go Execution***. | Risiko halusinasi angka & *indirect prompt injection* (`AUD-10`). | 100% angka Rupiah, cek aturan `R-01..R-08`, dan rumus buku kas dijamin akurat secara matematis. AI tidak boleh menulis nominal akhir tanpa verifikasi Go. |
| **ADR-004** | **Eksekusi async berbasis DB (`sesi_agen`) + SSE/polling**. | Cloudflare Container bisa *sleep* dan koneksi HTTP proxy rentan timeout pada batch 50 bukti (`AUD-06`). | Progres tidak pernah hilang saat reload/restart; UX transparan menampilkan tiap *tool call*. Trade-off: kompleksitas sinkronisasi SSE + fallback polling. |
| **ADR-005** | **`cocokkan_rab` tanpa gerbang terpisah + cabang kondisional `0 anomali` sebelum `minta_klarifikasi`**. | Ketidakselarasan Tabel 2.1 vs 3.1 (`AUD-02`) dan jalan buntu `Gambar 3.2` saat 0 anomali (`AUD-03`). | Transaksi `ambigu`/`di_luar_pos` diselesaikan di Gerbang 2 dengan *inline override*. Bila 0 anomali, agen langsung menuju ringkasan Gerbang 2. |
| **ADR-006** | **Programmatic DOCX Builder (`godocx v0.1.5`) dari nol**. | `godocx` lemah pada *round-tripping* templat Word kompleks, *cell merge*, dan multi-seksi (`AUD-07`). | File `.docx` bersih dan konsisten dibuka di Word/Google Docs/LibreOffice. Trade-off: MVP terbatas 1 templat standar ormawa (multi-templat di roadmap v1.5). |
| **ADR-007** | **Nominal Rupiah wajib disimpan sebagai `BIGINT` (`int64`)**. | Mencegah kesalahan pembulatan *floating-point* pada penjumlahan puluhan item & selisih harga. | Seluruh kolom uang bebas drift `0.0000001`. `qty` tetap `NUMERIC(12,2)` untuk mendukung pecahan (mis. `1.5 kg`). |
| **ADR-008** | **Klarifikasi MVP via draf terkunci + tombol *Salin*, `wa.me`, dan `mailto:`**. | Ambiguitas kata "mengirim" vs "menyusun draf" di Tabel 2.1 vs 3.1 (`AUD-04`) dan keterbatasan waktu lomba 9 hari. | Nol risiko spam/biaya WhatsApp Business API atau SMTP; Bendahara tetap memegang kendali penuh atas pesan keluar dengan jejak audit tercatat. |
