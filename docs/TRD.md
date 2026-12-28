# Technical Requirements Document (TRD) — LPJin v1.0 (MVP)

> **Rujukan:** [PRD.md](file:///Users/rian/Documents/lpjin/docs/PRD.md) · [Architecture.md](file:///Users/rian/Documents/lpjin/docs/Architecture.md) · [ERD.md](file:///Users/rian/Documents/lpjin/docs/ERD.md) · [Data-Rules.md](file:///Users/rian/Documents/lpjin/docs/Data-Rules.md)  
> **Cakupan:** Toolchain, environment variables, konfigurasi `Dockerfile`/`wrangler.jsonc`/Worker, middleware Go, wire protocol `AIProvider`, builder `excelize` & `godocx`, SSE events, kode error standar, dan perintah verifikasi.

---

## 1. Toolchain & Dependensi Terkunci (Selaras Tabel 3.2 Proposal)

| Lapisan | Paket / Tool | Versi Target | Catatan Implementasi |
| :--- | :--- | :--- | :--- |
| Frontend | `react` / `react-dom` | `19.3.1` | TypeScript strict mode |
| Frontend | `tailwindcss` / `@tailwindcss/vite` | `4.3.5` | Token tema didefinisikan di `@theme` CSS |
| Frontend | `vite` / `@vitejs/plugin-react` | `8.4.5` / `6.3.1` | Build statis ke `frontend/dist` |
| Frontend | `react-router` | `8.5.5` | Client routing + SPA fallback Worker |
| Frontend | `vite-plugin-pwa` | `2.0.0` | Precaching *app shell* & manifest installable |
| Frontend | `@supabase/supabase-js` | `2.121.0` | Hanya untuk Auth login/logout/refresh JWT |
| Backend | `Go` | `1.27.5` | `CGO_ENABLED=0 GOOS=linux` untuk container |
| Backend | `github.com/go-chi/chi/v5` | `v5.5.0` | Router HTTP & middleware chain |
| Backend | `github.com/golang-jwt/jwt/v5` | `v5.4.0` | Validasi signature & claims JWT Supabase |
| Backend | `github.com/jackc/pgx/v5` | `v5.13.0` | `pgxpool` ke Supabase Session Pooler |
| Backend | `github.com/xuri/excelize/v2` | `v2.11.1` | Generator buku kas `.xlsx` & parser import RAB |
| Backend | `github.com/gomutex/godocx` | `v0.1.5` | Programmatic builder LPJ `.docx` |
| Deployment | `wrangler` / `@cloudflare/containers` | `4.176.2` / `0.3.7` | Workers Static Assets + Go Container DO |

---

## 2. Konfigurasi Lingkungan & Variabel Env

### `.env.example` (Tidak Berisi Nilai Rahasia Asli)

| Variabel | Lokasi | Wajib | Sensitif | Deskripsi |
| :--- | :--- | :---: | :---: | :--- |
| `VITE_SUPABASE_URL` | Frontend | Ya | Tidak | URL proyek Supabase (publik) |
| `VITE_SUPABASE_ANON_KEY` | Frontend | Ya | Tidak | Anon key publik (aman karena RLS aktif) |
| `VITE_API_BASE_URL` | Frontend | Ya | Tidak | Default `/api/v1` (same-origin via Worker) |
| `PORT` | Container Go | Ya | Tidak | Default `8080` |
| `APP_ENV` | Container Go | Ya | Tidak | `development` / `production` |
| `ALLOWED_ORIGINS` | Container Go | Ya | Tidak | Daftar CORS comma-separated |
| `DATABASE_URL` | Container Go | Ya | **Secret** | Connection string Supabase Session Pooler |
| `SUPABASE_URL` | Container Go | Ya | Tidak | URL proyek untuk Storage API |
| `SUPABASE_SERVICE_ROLE_KEY` | Container Go | Ya | **Secret** | Hanya di backend (Upload/Signed URL/sistem) |
| `SUPABASE_JWT_SECRET` | Container Go | Ya | **Secret** | Verifikasi HMAC HS256 JWT (atau `SUPABASE_JWKS_URL`) |
| `DEEPSEEK_API_KEY` | Container Go | Ya | **Secret** | Kunci DeepSeek API (`deepseek-flash`) |
| `DEEPSEEK_BASE_URL` | Container Go | Tidak | Tidak | Default `https://api.deepseek.com` |
| `OCR_WORKER_CONCURRENCY` | Container Go | Tidak | Tidak | Default `4` |

> **Aturan keras (`SEC-11`):** Variabel berawalan `VITE_` **dilarang** menampung API key AI maupun `SUPABASE_SERVICE_ROLE_KEY`. Semua secret produksi dipasang melalui `npx wrangler secret put <KEY>`.

---

## 3. Spesifikasi Build, Container, & Deployment Cloudflare

### 3.1 `backend/Dockerfile` (Multi-Stage Non-Root)

```dockerfile
FROM golang:1.27-alpine AS builder
WORKDIR /src
RUN apk add --no-cache ca-certificates
COPY go.mod go.sum ./
RUN go mod download
COPY . .
RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /out/lpjin-api ./cmd/api

FROM alpine:3.21
RUN apk add --no-cache ca-certificates tzdata && \
    adduser -D -u 10001 appuser
WORKDIR /app
COPY --from=builder /out/lpjin-api /app/lpjin-api
USER appuser
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s \
  CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1
ENTRYPOINT ["/app/lpjin-api"]
```

### 3.2 `worker/wrangler.jsonc`

```jsonc
{
  "$schema": "node_modules/wrangler/config-schema.json",
  "name": "lpjin-app",
  "main": "src/index.ts",
  "compatibility_date": "2026-12-01",
  "compatibility_flags": ["containers"],
  "assets": {
    "directory": "../frontend/dist",
    "binding": "ASSETS",
    "not_found_handling": "single-page-application"
  },
  "containers": [
    {
      "class_name": "GoContainer",
      "image": "../backend/Dockerfile",
      "max_instances": 2
    }
  ],
  "durable_objects": {
    "bindings": [
      { "name": "GO_CONTAINER", "class_name": "GoContainer" }
    ]
  },
  "migrations": [
    { "tag": "v1", "new_sqlite_classes": ["GoContainer"] }
  ]
}
```

### 3.3 `worker/src/index.ts` (Routing & Streaming Proxy)
- `GoContainer extends Container`: `defaultPort = 8080`, `sleepAfter = "120s"`, meneruskan `envVars` rahasia dari `env` Worker ke container saat start.
- Request ke `/api/v1/*`, `/healthz`, atau `/readyz` diteruskan langsung via `env.GO_CONTAINER.get(env.GO_CONTAINER.idFromName("lpjin-primary")).fetch(request)` agar streaming SSE tidak terbuffer.
- Request non-API dilayani oleh `env.ASSETS.fetch(request)`.

---

## 4. Spesifikasi Server Go (`chi v5.5.0`) & Middleware

### 4.1 Urutan Middleware Wajib
1. `middleware.RequestID` — sematkan `X-Request-Id` UUID pada context & response.
2. `middleware.RealIP` — ambil IP klien dari header proxy Cloudflare (`CF-Connecting-IP`).
3. `StructuredLogger` (`log/slog` JSON) — log `request_id`, `method`, `path`, `status`, `durasi_ms`, `user_id` (tanpa token/header `Authorization` atau payload gambar).
4. `middleware.Recoverer` — tangkap panic, kembalikan `HTTP 500 INTERNAL_ERROR`.
5. `SecurityHeaders` — `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`, `Content-Security-Policy` dasar.
6. `CORSMiddleware` — whitelist `ALLOWED_ORIGINS` (izinkan `Authorization`, `Content-Type`, `Idempotency-Key`).
7. `RateLimiter` — token bucket per user: `60 req/menit` umum; `5 req/jam/kegiatan` untuk `POST /agent/runs`.
8. `SupabaseJWTAuth` (rute terproteksi `/api/v1/*`) — validasi signature, `exp`, dan ekstrak `sub` sebagai `user_id`.
9. `OrgRoleRBAC` — cek membership `anggota_organisasi` & peran (`bendahara` untuk write; `bendahara`/`peninjau` untuk read).

### 4.2 Health Endpoints & Graceful Shutdown
- `GET /healthz`: mengembalikan `200 {"status":"ok"}` tanpa ketergantungan DB (dipakai Docker healthcheck).
- `GET /readyz`: melakukan `pgxpool.Ping` (timeout `2s`); mengembalikan `503` jika DB gagal dijangkau.
- Graceful shutdown: menangkap `SIGINT`/`SIGTERM`, memberi waktu `15s` bagi request aktif dan *worker pool* menyelesaikan transaksi DB berjalan sebelum menutup `pgxpool`.

---

## 5. Spesifikasi Teknis `AIProvider` & Worker Pool

### 5.1 Wire Protocol & Retry Policy

| Parameter | DeepSeek |
| :--- | :--- |
| Endpoint | `POST https://api.deepseek.com/chat/completions` |
| Model ID | `deepseek-flash` (DeepSeek-V4.1-Flash) |
| Format Gambar | `{ "type": "image_url", "image_url": { "url": "data:<mime>;base64,<b64>" } }` |
| Structured Output | `response_format: { "type": "json_schema", "json_schema": { "name": "...", "strict": true, "schema": ... } }` |
| Temperature | `0.0` (ekstraksi/matching/periksa), `0.3` (draf klarifikasi/narasi LPJ) |
| Timeout / Retry | `30s` / max `2` retry ke DeepSeek (*backoff* `1s`, `3s` + jitter) untuk HTTP `429`/`5xx`/network timeout |

- **Circuit Breaker:** Setelah **3 kegagalan beruntun dalam 60 detik**, status berubah dari `Closed` ke `Open` dan panggilan DeepSeek dihentikan selama **120 detik**. Pada `Half-Open`, satu permintaan ke DeepSeek menguji apakah layanan sudah pulih.
- **Prompt Caching:** Prefix `messages[0]` (`system` prompt) dan definisi skema *tool* wajib 100% statis (tanpa tanggal/UUID/nama kegiatan) agar *prompt cache hit rate* optimal.
- **Worker Pool (`baca_bukti`):** Bounded channel dengan `OCR_WORKER_CONCURRENCY` (default `4` goroutine). Bukti yang gagal diekstrak atau tidak dapat diproses karena *circuit breaker* terbuka ditandai `failed`, dicatat ke `eksekusi_tool`, dan dapat diisi lewat **Isi Manual**. Pemrosesan bukti lain dalam batch tetap berjalan.
- **Validasi JSON Schema:** Seluruh 6 output tool (`baca_bukti`, `cocokkan_rab`, `periksa_bukti`, `minta_klarifikasi`, `buat_xlsx`, `buat_docx`) mengikuti kontrak di [PRD.md](file:///Users/rian/Documents/lpjin/docs/PRD.md) Bab 5.3. Decode memakai `json.NewDecoder` dengan `DisallowUnknownFields()`. Jika output AI gagal validasi, ulangi panggilan DeepSeek maksimal 1× dengan pesan error skema. Jika tetap gagal, catat kegagalan tool.

---

## 6. Spesifikasi Teknis Generator Dokumen (`excelize` & `godocx`)

### 6.1 `buat_xlsx` (`excelize v2.11.1`)

Semua teks dari user/OCR wajib melewati `rules.SanitizeExcelCell()` (`SEC-09`, anti-*Excel Formula Injection*) sebelum `SetCellValue`.

| Sheet | Kolom Utama (`A..N`) | Rumus Excel Aktual (contoh baris `2`) | Format & Tata Letak |
| :--- | :--- | :--- | :--- |
| **1. `Ringkasan RAB vs Realisasi`** | `A` Kode Pos, `B` Nama Pos, `C` Kategori, `D` Qty RAB, `E` Satuan, `F` Harga Satuan, `G` Total Anggaran, `H` Total Realisasi, `I` Sisa/Defisit, `J` Serapan %, `K` Status | `G2`: `=D2*F2`<br>`H2`: `=SUMIF('Buku Kas Umum'!$D$2:$D$500,A2,'Buku Kas Umum'!$J$2:$J$500)`<br>`I2`: `=G2-H2`<br>`J2`: `=IF(G2>0,H2/G2,0)` | Header `#0F5C4D` teks putih tebal, *freeze pane* `A2`, format uang `"Rp" #,##0`, persen `0.0%`, baris `TOTAL` (`=SUM(...)`), blok ringkasan `Pagu Dana` vs `Realisasi` vs `Saldo Akhir`. |
| **2. `Buku Kas Umum`** | `A` No, `B` Tanggal, `C` Kode Bukti, `D` Kode Pos, `E` Kategori, `F` Uraian, `G` Merchant, `H` Metode, `I` Penerimaan, `J` Pengeluaran, `K` Saldo Berjalan, `L` Status Kepatuhan, `M` Panitia, `N` Catatan | Baris 2 (Pagu Masuk): `K2`: `=I2-J2`<br>Baris 3+: `K3`: `=K2+I3-J3` | *Freeze pane* `A2`, tanggal `yyyy-mm-dd`, lebar kolom dihitung otomatis (`min 12`, `max 45`). |
| **3. `Temuan & Klarifikasi`** | `A` Kode Bukti, `B` Kode Aturan, `C` Keparahan, `D` Penjelasan, `E` Keputusan, `F` Alasan Keputusan, `G` Status Klarifikasi, `H` Draf Pesan | — (teks tersanitasi) | `wrap_text: true` untuk kolom `D`, `F`, `H`. |
| **4. `Jejak Audit`** | `A` Waktu (WIB), `B` Aktor, `C` Tipe Aksi, `D` Kategori, `E` Ringkasan | — (teks tersanitasi) | Urut kronologis naik untuk pembacaan audit. |

- **Checksum internal wajib:** Sebelum diunggah ke Supabase Storage, Go membandingkan `SUM(transaksi disetujui)` terhadap jumlah realisasi teragregasi per pos; bila tidak identik, batalkan pembuatan dokumen dan kembalikan error internal (cegah berkas tidak seimbang).

### 6.2 `buat_docx` (`godocx v0.1.5`) — Menutup `AUD-07`
- Bangun dokumen `.docx` **dari nol** (*programmatic generation*), hindari *round-tripping* templat Word kompleks, *cell merge* (`colspan`/`rowspan`), *nested table*, atau multi-section header/footer.
- Struktur: Halaman Sampul → **BAB I** Pendahuluan & Ringkasan (narasi AI *grounded*, dicek ulang agar tidak memuat angka baru di luar data fakta) → **BAB II** Ringkasan Realisasi Anggaran (tabel datar dari Go) → **BAB III** Rincian Pengeluaran & Catatan Kepatuhan → **BAB IV** Penutup & Lembar Pengesahan (`nama_ketua`, `nama_bendahara`, `nama_pembina`) → **Lampiran** Bukti Transaksi.
- **Helper Resize Gambar Proporsional:**
  ```text
  cfg, _, err := image.DecodeConfig(rawBytes)
  maxW := 5.5 // inci (lebar konten A4 dengan margin 1 inci ≈ 6.27 inci)
  wInch := maxW
  hInch := maxW * (float64(cfg.Height) / float64(cfg.Width))
  if hInch > 6.5 { scale := 6.5 / hInch; wInch *= scale; hInch = 6.5 }
  ```
- PDF halaman lampiran yang tidak berformat gambar dirender sebagai baris referensi kode bukti & metadata (tanpa merusak XML Word).

---

## 7. Event Streaming SSE & Katalog Kode Error Standar

### 7.1 Spesifikasi Event SSE (`GET /api/v1/agent/runs/{runId}/events`)
Header wajib: `Content-Type: text/event-stream`, `Cache-Control: no-cache`, `Connection: keep-alive`, `X-Accel-Buffering: no`.

| Nama Event | Contoh Payload `data` (JSON) |
| :--- | :--- |
| `run.started` | `{"run_id":"...","tahap":"extracting","total":12}` |
| `tool.started` | `{"tool":"baca_bukti","bukti_kode":"BKT-003","provider":"deepseek-flash"}` |
| `tool.completed` | `{"tool":"baca_bukti","bukti_kode":"BKT-003","durasi_ms":2410,"progres":"3/12"}` |
| `tool.failed` | `{"tool":"baca_bukti","bukti_kode":"BKT-007","error":"AI_TIMEOUT","fallback":"manual"}` |
| `gate.waiting` | `{"gerbang":1,"status_kegiatan":"gate_1_pending","ringkasan":"12 bukti siap ditinjau"}` |
| `run.completed` | `{"run_id":"...","status":"completed"}` |
| `heartbeat` | `{"ts":"2026-12-28T05:00:00Z"}` (dikirim tiap **15 detik**) |

### 7.2 Katalog Kode Error Aplikasi

| Kode Error (`error.code`) | HTTP Status | Kapan Terjadi |
| :--- | :---: | :--- |
| `UNAUTHORIZED` | `401` | JWT tidak ada, kedaluwarsa, atau signature invalid |
| `FORBIDDEN_ROLE` | `403` | Peran `peninjau` mencoba aksi write / non-anggota akses organisasi |
| `NOT_FOUND` | `404` | Resource tidak ada (atau milik organisasi lain — anti enumeration) |
| `IDEMPOTENCY_CONFLICT` | `409` | `Idempotency-Key` sama dipakai untuk payload berbeda |
| `GATE_LOCKED` | `409` | Mencoba `buat_xlsx`/`buat_docx`, download final, atau kirim klarifikasi sebelum gerbang disetujui |
| `ACTIVITY_FINALIZED` | `409` | Mutasi data pada kegiatan berstatus `finalized` |
| `UNRESOLVED_CRITICAL_FINDING` | `409` | Menutup Gerbang 2 saat masih ada temuan `kritis` berstatus `menunggu` |
| `AMBIGUOUS_RAB_MAPPING` | `409` | Menutup Gerbang 2 saat masih ada transaksi berstatus `ambigu` |
| `INVALID_FILE_TYPE` | `415` | *Magic bytes* bukan JPEG/PNG/WebP/PDF |
| `FILE_TOO_LARGE` | `413` | File melebihi 5 MB |
| `QUOTA_EXCEEDED` | `422` | Jumlah bukti aktif melebihi `kegiatan.kuota_bukti` |
| `RAB_VALIDATION_ERROR` | `422` | Satu atau lebih baris import RAB tidak valid |
| `REASON_REQUIRED` | `422` | Menolak temuan atau meminta revisi tanpa alasan ≥ 10 karakter |
| `RATE_LIMITED` | `429` | Melebihi batas `60 req/mnt` atau `5 agent runs/jam/kegiatan` |
| `AI_PROVIDER_UNAVAILABLE` | `503` | DeepSeek tidak tersedia untuk request yang memerlukan AI. Untuk bukti yang gagal diekstrak, klien menyediakan **Isi Manual**. |
| `INTERNAL_ERROR` | `500` | Error tak terduga (detail stack hanya di log server, bukan response) |

---

## 8. Observabilitas & Perintah Verifikasi Teknis

- **Format Log `slog` JSON:** wajib menyertakan `time`, `level`, `msg`, `request_id`, dan untuk *tool call*: `kegiatan_id`, `run_id`, `nama_tool`, `provider_model`, `durasi_ms`, `status`.
- **Perintah Verifikasi Wajib Sebelum Merge PR:**
  - Backend: `cd backend && go vet ./... && go test -race ./... && go build ./cmd/api ./cmd/eval`
  - Frontend: `cd frontend && npm run typecheck && npm run build`
  - Infra Lokal: `cd worker && npx wrangler dev` (cek `/healthz`, `/readyz`, dan proxy SSE)
