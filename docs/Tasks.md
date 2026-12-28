# Backlog & Rencana Eksekusi Tugas (`Tasks.md`) — LPJin v1.0 (MVP)

> **Rujukan:** [PRD.md](file:///Users/rian/Documents/lpjin/docs/PRD.md) · [Requirements.md](file:///Users/rian/Documents/lpjin/docs/Requirements.md) · [Architecture.md](file:///Users/rian/Documents/lpjin/docs/Architecture.md) · [TRD.md](file:///Users/rian/Documents/lpjin/docs/TRD.md)  
> **Periode sprint:** **28 Desember 2026 – 6 Januari 2027** (9 hari menuju berkas *preliminary* Tech League 2026)

---

## 1. Jalur Kritis (*Critical Path*) & Jadwal Sprint

```mermaid
flowchart LR
    E1["E1: Setup & Infra (H1)"] --> E2["E2: DB 13 Tabel & RLS (H1)"]
    E2 --> E3["E3: Backend Core API (H2-H3)"]
    E3 --> E4["E4: AIProvider, 6 Tool & Rules (H3-H4)"]
    E4 --> E5["E5: Orkestrator Async & 3 Gerbang (H4-H5)"]
    E5 --> E6["E6: excelize & godocx (H5)"]
    E3 --> E7["E7: Frontend PWA 7 Layar (H2-H6)"]
    E6 --> E8["E8: 50 Bukti & cmd/eval (H6-H7)"]
    E7 --> E9["E9: QA, Security & SUS (H7-H8)"]
    E8 --> E10["E10: Lampiran, Video & Submit (H8-H9)"]
    E9 --> E10
```

**Distribusi pemilik (selaras Tabel 4.1 Proposal):**
- **Triandra** (Ketua / Backend & Agen): `E1`, `E2`, `E3`, `E4`, `E5`, `E6`, `cmd/eval` integration.
- **Fawwaz** (Frontend PWA & Deployment): `E1` (frontend/worker), `E7`, deployment Cloudflare produksi.
- **Mirza** (Validasi & Pengujian): `E8`, `E9`, laporan uji Subbab 5.1.
- **Fauzan** (PM & Peneliti): koordinasi responden SUS ormawa Gunadarma, `E10` (proposal final, poster, video demo, README).

---

## 2. Daftar Tugas Terstruktur (`T-001` s.d. `T-068`)

### Epic 1 — Setup Monorepo, Tooling, Supabase, & Cloudflare Infra
- [ ] **T-001** `[P0]` Inisialisasi struktur monorepo (`backend/`, `frontend/`, `worker/`, `tests/dataset/`), `.gitignore`, dan `.env.example` | **Owner:** Triandra | **Files:** `.gitignore`, `.env.example` | **DoD:** Semua folder terbentuk & `.env` terabaikan Git.
- [ ] **T-002** `[P0]` Inisialisasi `backend/go.mod` (`Go 1.27.5`, `chi`, `golang-jwt`, `pgx`, `excelize`, `godocx`) & `config` loader fail-fast | **Owner:** Triandra | **Depends:** `T-001` | **Files:** `backend/go.mod`, `backend/internal/config/` | **DoD:** `go mod tidy` & `go build ./...` bersih.
- [ ] **T-003** `[P0]` Inisialisasi `frontend/` (React 19.3.1, Vite 8.4.5, Tailwind v4.3.5, `react-router 8.5.5`, `vite-plugin-pwa 2.0.0`, `@supabase/supabase-js`) | **Owner:** Fawwaz | **Depends:** `T-001` | **Files:** `frontend/package.json`, `frontend/vite.config.ts` | **Req:** `REQ-NF-010` | **DoD:** `npm run build` sukses & manifest PWA valid.
- [ ] **T-004** `[P0]` Setup proyek Supabase (Auth, PostgreSQL, Session Pooler) & ambil creds dev/demo | **Owner:** Triandra | **Depends:** `T-001` | **DoD:** Koneksi `pgxpool.Ping` berhasil.
- [ ] **T-005** `[P0]` Buat `backend/Dockerfile` multi-stage Alpine non-root (`appuser`) | **Owner:** Triandra | **Depends:** `T-002` | **Files:** `backend/Dockerfile` | **Req:** `SEC-17` | **DoD:** `docker build` sukses & user bukan root.
- [ ] **T-006** `[P0]` Setup `worker/wrangler.jsonc` & `worker/src/index.ts` (proxy `/api/v1/*` + SSE + SPA assets) | **Owner:** Fawwaz | **Depends:** `T-003`, `T-005` | **Files:** `worker/` | **DoD:** `npx wrangler dev` meneruskan `/healthz` ke container Go.

### Epic 2 — Migrasi Database 13 Tabel, Indeks, Trigger Audit, RLS, & Storage
- [ ] **T-007** `[P0]` Tulis & jalankan `001_schema.sql` (13 tabel, `BIGINT` Rupiah, triggers `set_updated_at`) | **Owner:** Triandra | **Depends:** `T-004` | **Files:** `backend/migrations/001_schema.sql` | **Req:** `REQ-F-002`, `REQ-F-004` | **DoD:** 13 tabel terbentuk idempoten tanpa error.
- [ ] **T-008** `[P0]` Tulis & jalankan `002_indexes.sql` (termasuk partial index temuan kritis & dedup SHA-256) | **Owner:** Triandra | **Depends:** `T-007` | **Files:** `backend/migrations/002_indexes.sql` | **DoD:** Seluruh indeks tampil di `\di`.
- [ ] **T-009** `[P0]` Tulis & jalankan `003_rls_and_storage.sql` (RLS seluruh 13 tabel + helper `SECURITY DEFINER` + 2 private bucket) | **Owner:** Triandra | **Depends:** `T-007` | **Files:** `backend/migrations/003_rls_and_storage.sql` | **Req:** `REQ-F-003`, `REQ-NF-007` | **DoD:** Akses lintas org ditolak & bucket `public=false`.
- [ ] **T-010** `[P0]` Uji trigger `prevent_audit_mutation()` pada `jejak_audit` | **Owner:** Mirza | **Depends:** `T-007` | **Req:** `REQ-F-035` | **DoD:** `UPDATE` & `DELETE` ke `jejak_audit` gagal dengan exception.
- [ ] **T-011** `[P0]` Buat `backend/internal/repo/` untuk `organisasi`, `kegiatan`, `aturan_bukti`, `pos_rab`, `bukti`, `transaksi`, `temuan`, `klarifikasi`, `sesi_agen`, `eksekusi_tool`, `dokumen`, `jejak_audit` | **Owner:** Triandra | **Depends:** `T-007` | **Files:** `backend/internal/repo/` | **DoD:** 100% query memakai placeholder `$1..$N` (`SEC-10`).
- [ ] **T-012** `[P1]` Buat `backend/migrations/seed_demo.sql` (1 ormawa, 1 kegiatan, 8 pos RAB sintetis) | **Owner:** Mirza | **Depends:** `T-009` | **Files:** `backend/migrations/seed_demo.sql` | **DoD:** Tidak ada PII/data asli ormawa.

### Epic 3 — Backend Core Go (`chi`), Auth JWT, RBAC, CRUD RAB & Bukti
- [ ] **T-013** `[P0]` Definisikan `backend/internal/domain/` (struct, enum state, error sentinel) | **Owner:** Triandra | **Depends:** `T-002` | **Files:** `backend/internal/domain/` | **DoD:** Nol import paket eksternal.
- [ ] **T-014** `[P0]` Bangun HTTP server `chi`, `/healthz`, `/readyz`, graceful shutdown `15s`, dan middleware chain (`RequestID`, `slog`, `Recoverer`, `SecurityHeaders`, `CORS`, `RateLimit`) | **Owner:** Triandra | **Depends:** `T-013` | **Files:** `backend/cmd/api/main.go`, `backend/internal/middleware/` | **Req:** `REQ-NF-001`, `REQ-NF-009` | **DoD:** Header keamanan aktif & log bersih tanpa secret.
- [ ] **T-015** `[P0]` Middleware `SupabaseJWTAuth` (`golang-jwt v5.4.0`) + `OrgRoleRBAC` (`bendahara`/`peninjau`) | **Owner:** Triandra | **Depends:** `T-014` | **Files:** `backend/internal/middleware/auth.go` | **Req:** `REQ-F-001`, `REQ-F-003` | **DoD:** Tanpa JWT `401`; `peninjau` write `403`.
- [ ] **T-016** `[P0]` Handler & service `GET /me`, `/organisasi`, `/kegiatan`, dan `/aturan-bukti` | **Owner:** Triandra | **Depends:** `T-011`, `T-015` | **Req:** `REQ-F-002`, `REQ-F-004`, `REQ-F-005` | **DoD:** Ubah aturan pasca-analisis mengeset `perlu_periksa_ulang=true`.
- [ ] **T-017** `[P0]` Parser import RAB `.xlsx`/`.csv` fail-atomic + generator templat RAB `.xlsx` (`DR-RAB-01..05`) | **Owner:** Triandra | **Depends:** `T-016` | **Files:** `backend/internal/rules/rab_parser.go` | **Req:** `REQ-F-006`, `REQ-F-007`, `REQ-F-008` | **DoD:** 1 baris error menolak seluruh batch (`422`).
- [ ] **T-018** `[P0]` Handler & service CRUD manual `pos_rab` | **Owner:** Triandra | **Depends:** `T-017` | **Req:** `REQ-F-009` | **DoD:** Total RAB terhitung otomatis di DB.
- [ ] **T-019** `[P0]` Klien Supabase Private Storage di `repo/storage.go` (upload UUID + *signed URL* 15 menit) | **Owner:** Triandra | **Depends:** `T-009` | **Files:** `backend/internal/repo/storage.go` | **Req:** `REQ-F-015` | **DoD:** Tidak ada URL publik permanen.
- [ ] **T-020** `[P0]` Validator upload bukti (*magic bytes*, 5 MB, dimensi `≤ 8000×8000`, SHA-256 dedup, normalisasi WA `628..`) | **Owner:** Triandra | **Depends:** `T-013` | **Files:** `backend/internal/rules/file_validator.go` | **Req:** `REQ-F-010`, `REQ-F-013`, `REQ-F-014` | **DoD:** Polyglot `.jpg` ditolak `415`.
- [ ] **T-021** `[P0]` Handler & service batch upload/list/signed-url/delete `bukti` (penegakan kuota default 50) | **Owner:** Triandra | **Depends:** `T-019`, `T-020` | **Req:** `REQ-F-010`, `REQ-F-011` | **DoD:** File ke-51 ditolak `422 QUOTA_EXCEEDED`.

### Epic 4 — Lapisan `AIProvider`, 6 Tool, & Rule Engine `R-01..R-09`
- [ ] **T-022** `[P0]` Interface `AIProvider` + client DeepSeek-V4.1-Flash (`deepseek-flash`) via `net/http` | **Owner:** Triandra | **Depends:** `T-013` | **Files:** `backend/internal/ai/` | **Req:** `REQ-AI-002`, `REQ-AI-009` | **DoD:** Semua panggilan AI memakai `deepseek-flash` dengan system prompt statis untuk *prompt caching*.
- [ ] **T-023** `[P0]` Retry DeepSeek dengan exponential backoff (`1s`, `3s`), *circuit breaker* (3/60s → open 120s), & sanitasi `<untrusted_receipt_data>` | **Owner:** Triandra | **Depends:** `T-022` | **Files:** `backend/internal/ai/resilience.go` | **Req:** `REQ-AI-007`, `REQ-AI-008` | **DoD:** Uji mock timeout memverifikasi jeda panggilan DeepSeek dan satu panggilan uji setelah jeda.
- [ ] **T-024** `[P0]` Implementasi tool `baca_bukti` + validator strict JSON Schema (`DisallowUnknownFields`) | **Owner:** Triandra | **Depends:** `T-023` | **Req:** `REQ-F-016`, `REQ-AI-003` | **DoD:** Output invalid memicu satu panggilan ulang ke DeepSeek. Jika validasi kembali gagal, tandai bukti `failed` untuk pengisian manual di Gerbang 1.
- [ ] **T-025** `[P0]` Fungsi cek aritmetika nota Go (`diff > 100`) & klasifikasi `confidence_per_field` (`DR-CONF`) | **Owner:** Triandra | **Depends:** `T-013` | **Files:** `backend/internal/rules/arithmetic.go` | **Req:** `REQ-F-017`, `REQ-AI-004` | **DoD:** Selisih `> Rp100` mengeset `selisih_aritmetika=true`.
- [ ] **T-026** `[P0]` Implementasi tool `cocokkan_rab` (semantic AI + threshold `0.80`/`0.50`/tie `0.15` + selisih harga Go) | **Owner:** Triandra | **Depends:** `T-024` | **Req:** `REQ-F-022` | **DoD:** Item ambigu mengembalikan maks 3 kandidat alternatif.
- [ ] **T-027** `[P0]` Rule engine deterministik `R-01` s.d. `R-08` di `backend/internal/rules/engine.go` | **Owner:** Triandra | **Depends:** `T-025` | **Req:** `REQ-F-024` | **DoD:** 100% aturan `Data-Rules.md` Bab 6 lolos unit test.
- [ ] **T-028** `[P0]` Implementasi tool `periksa_bukti` (gabung hasil Go `R-01..R-08` + penalaran AI `R-05`/`R-06`/`R-09`) | **Owner:** Triandra | **Depends:** `T-026`, `T-027` | **Req:** `REQ-F-024` | **DoD:** Temuan selalu menyertakan `kode_aturan`, keparahan, & saran.
- [ ] **T-029** `[P0]` Logika deduplikasi & merge temuan saat *re-check* (pertahankan keputusan lama yang masih relevan) | **Owner:** Triandra | **Depends:** `T-028` | **Req:** `REQ-F-025` | **DoD:** Re-check tidak menggandakan baris `temuan`.
- [ ] **T-030** `[P0]` Implementasi tool `minta_klarifikasi` (draf pesan Bahasa Indonesia + `subjek_email`, status `draft_terkunci`) | **Owner:** Triandra | **Depends:** `T-028` | **Req:** `REQ-F-026` | **DoD:** Menyertakan nominal Rupiah & alasan spesifik.

### Epic 5 — Orkestrator Async, SSE Stream, & Hard Gate Enforcement
- [ ] **T-031** `[P0]` Bangun `sesi_agen` async job runner + `resumeStuckJobs()` saat container cold-start | **Owner:** Triandra | **Depends:** `T-011`, `T-024` | **Files:** `backend/internal/orchestrator/` | **Req:** `REQ-NF-006` | **DoD:** Job `queued` lanjut otomatis tanpa kehilangan bukti selesai.
- [ ] **T-032** `[P0]` Bounded worker pool `concurrency=4` untuk batch `baca_bukti` | **Owner:** Triandra | **Depends:** `T-031` | **Req:** `REQ-NF-003` | **DoD:** 1 bukti gagal tidak menghentikan bukti lainnya.
- [ ] **T-033** `[P1]` Broker SSE (`GET /agent/runs/{runId}/events`) dengan `heartbeat` tiap 15 detik | **Owner:** Triandra | **Depends:** `T-031` | **Req:** `REQ-AI-010` | **DoD:** Klien menerima `tool.started`, `tool.completed`, `gate.waiting`.
- [ ] **T-034** `[P0]` Endpoint Gerbang 1 (`POST /gates/1/decide`), edit transaksi, `split` multi-pos (`P1`), & input manual fallback | **Owner:** Triandra | **Depends:** `T-032` | **Req:** `REQ-F-019`, `REQ-F-020`, `REQ-F-021` | **DoD:** Koreksi mencatat `payload_diff` ke `jejak_audit`.
- [ ] **T-035** `[P0]` Alur tahap `analyzing` dengan percabangan kondisional `0 anomali` (lompati `minta_klarifikasi`) | **Owner:** Triandra | **Depends:** `T-028`, `T-030`, `T-034` | **Req:** `REQ-AI-006` | **DoD:** 0 anomali langsung masuk `gate_2_pending`.
- [ ] **T-036** `[P0]` Endpoint Gerbang 2 (`POST /gates/2/decide`), override Pos RAB, keputusan temuan (`tolak` wajib ≥10 karakter), & unlock klarifikasi | **Owner:** Triandra | **Depends:** `T-035` | **Req:** `REQ-F-023`, `REQ-F-027`, `REQ-F-028`, `REQ-F-029` | **DoD:** Menolak tutup G2 bila ada temuan kritis menunggu / ambigu (`409`).
- [ ] **T-037** `[P0]` Endpoint Gerbang 3 (`POST /gates/3/decide`), `GET /audit-logs`, & penegakan hard gate `409 GATE_LOCKED` / `ACTIVITY_FINALIZED` | **Owner:** Triandra | **Depends:** `T-036` | **Req:** `REQ-AI-005`, `REQ-F-034`, `REQ-F-036` | **DoD:** 0 celah bypass gerbang pada API.

### Epic 6 — Generator Dokumen Deterministik (`excelize` & `godocx`)
- [ ] **T-038** `[P0]` Helper `SanitizeExcelCell()` anti-*formula injection* (`SEC-09`) + unit test | **Owner:** Triandra | **Depends:** `T-013` | **Files:** `backend/internal/docgen/sanitize.go` | **Req:** `REQ-F-031` | **DoD:** String `=CMD` ter-escape `'=CMD`.
- [ ] **T-039** `[P0]` Implementasi `buat_xlsx` (`excelize v2.11.1`) 4 sheet berumus + cek silang Sheet 1 == Sheet 2 | **Owner:** Triandra | **Depends:** `T-038`, `T-011` | **Files:** `backend/internal/docgen/xlsx.go` | **Req:** `REQ-F-030`, `REQ-NF-014` | **DoD:** Terbuka bersih di Excel & Google Sheets.
- [ ] **T-040** `[P0]` Helper `resizeImageProportional()` untuk lampiran DOCX (`maxW=5.5"`, `maxH=6.5"`) | **Owner:** Triandra | **Depends:** `T-013` | **Files:** `backend/internal/docgen/image.go` | **Req:** `REQ-F-032` | **DoD:** Gambar portrait & landscape tidak terdistorsi.
- [ ] **T-041** `[P0]` Implementasi `buat_docx` (`godocx v0.1.5`) builder dari nol (Cover, BAB I–IV, pengesahan, lampiran) + narasi AI grounded | **Owner:** Triandra | **Depends:** `T-040`, `T-022` | **Files:** `backend/internal/docgen/docx.go` | **Req:** `REQ-F-032`, `REQ-AI-004`, `REQ-NF-014` | **DoD:** Terbuka bersih di Word & LibreOffice tanpa repair.
- [ ] **T-042** `[P0]` Versioning dokumen (`v1`→`superseded`, `v2`→`draft`/`final`) + endpoint `preview` HTML & `download` signed URL | **Owner:** Triandra | **Depends:** `T-039`, `T-041`, `T-019` | **Req:** `REQ-F-033`, `REQ-F-034` | **DoD:** `peninjau` hanya bisa unduh `status='final'`.

### Epic 7 — Frontend PWA React + Tailwind v4 (7 Layar)
- [ ] **T-043** `[P0]` Setup token `@theme` Tailwind v4 (`Design.md` Bab 2.1), font Plus Jakarta Sans & IBM Plex Mono, dan komponen dasar (`Button`, `Badge`, `Modal`, `Empty/Loading/Error`) | **Owner:** Fawwaz | **Depends:** `T-003` | **Files:** `frontend/src/index.css`, `frontend/src/components/` | **Req:** `REQ-NF-012`, `REQ-NF-013` | **DoD:** Fokus keyboard `#0F5C4D` terlihat jelas.
- [ ] **T-044** `[P0]` Setup API fetch wrapper (attach JWT, `Idempotency-Key`, error mapper) & auth guard `react-router` | **Owner:** Fawwaz | **Depends:** `T-043` | **Files:** `frontend/src/lib/api.ts`, `frontend/src/app/` | **DoD:** Redirect ke `/login` saat `401`.
- [ ] **T-045** `[P0]` Layar 1: Login & Pemilih/Pembuat Organisasi | **Owner:** Fawwaz | **Depends:** `T-044` | **Req:** `REQ-F-001`, `REQ-F-002` | **DoD:** Login & tampil peran (`bendahara`/`peninjau`).
- [ ] **T-046** `[P0]` Layar 2: Daftar Kegiatan (indikator 5 tahap) & Form Buat Kegiatan | **Owner:** Fawwaz | **Depends:** `T-045` | **Req:** `REQ-F-004` | **DoD:** 3 state (empty/loading/error) aktif.
- [ ] **T-047** `[P0]` Layar 3 (Tab RAB & Tab Aturan Bukti): download templat, import dengan error per baris, CRUD manual | **Owner:** Fawwaz | **Depends:** `T-046`, `T-017` | **Req:** `REQ-F-005..009` | **DoD:** Total anggaran terupdate real-time.
- [ ] **T-048** `[P0]` Layar 3 (Tab Bukti): kompresi gambar klien (`max 1600px`, q=`0.82`), deteksi *Laplacian blur* & resolusi rendah, drag-and-drop & kamera mobile `≥ 44px`, kuota `N/50` | **Owner:** Fawwaz | **Depends:** `T-046`, `T-021` | **Files:** `frontend/src/lib/imageCheck.ts` | **Req:** `REQ-F-010..014`, `REQ-NF-011` | **DoD:** Warning buram muncul tanpa blokir unggah.
- [ ] **T-049** `[P0]` Layar 4 (Gerbang 1 *Split-Pane*): zoom/rotate gambar kiri, form kanan dengan sorotan amber `confidence < 0.80`, *Isi Manual*, *Split* (`P1`), & batch bersih (`P1`) | **Owner:** Fawwaz | **Depends:** `T-048`, `T-034` | **Req:** `REQ-F-018..021` | **DoD:** Responsif mobile (tab) & desktop (split-pane).
- [ ] **T-050** `[P0]` Layar 5 (Gerbang 2): filter temuan, banner `0 anomali`, dropdown override Pos RAB, keputusan `terima`/`tolak` (modal alasan ≥10 karakter)/`koreksi` | **Owner:** Fawwaz | **Depends:** `T-049`, `T-036` | **Req:** `REQ-F-023`, `REQ-F-027` | **DoD:** Tombol lanjut nonaktif saat ada kritis menunggu.
- [ ] **T-051** `[P0]` Panel Draf Klarifikasi terkunci di G2 → buka *Salin*, `wa.me`, `mailto:` (full URL-encode) setelah G2 + update status terkirim/balasan | **Owner:** Fawwaz | **Depends:** `T-050` | **Req:** `REQ-F-028`, `REQ-F-029` | **DoD:** `encodeURIComponent` aktif & anti-XSS.
- [ ] **T-052** `[P0]` Layar 6 (Gerbang 3): pratinjau tabel XLSX & HTML DOCX `DRAF vN`, tombol *Finalisasi* vs *Minta Revisi* (modal catatan) | **Owner:** Fawwaz | **Depends:** `T-050`, `T-042` | **Req:** `REQ-F-033`, `REQ-F-034` | **DoD:** Role `peninjau` hanya melihat download bila `final`.
- [ ] **T-053** `[P0]` Layar 7: Timeline Jejak Audit (filter aktor/kategori/cari & detail diff) | **Owner:** Fawwaz | **Depends:** `T-046`, `T-037` | **Req:** `REQ-F-036` | **DoD:** Perubahan koreksi tampil jelas sebelum vs sesudah.
- [ ] **T-054** `[P1]` *Agent Command Bar* + *Collapsible SSE Execution Drawer* (fallback polling 3 detik) | **Owner:** Fawwaz | **Depends:** `T-033`, `T-048` | **Req:** `REQ-AI-001`, `REQ-AI-010` | **DoD:** Event `tool.completed` & `gate.waiting` tampil live.

### Epic 8 — Dataset 50 Bukti Sintetis & Evaluation Runner (`cmd/eval`)
- [ ] **T-055** `[P0]` Produksi 40 bukti sintetis normal (nota jelas/miring/buram ringan, transfer bank, QRIS, kwitansi tulisan tangan) | **Owner:** Mirza | **Depends:** `T-001` | **Files:** `tests/dataset/` | **Req:** `REQ-C-001` | **DoD:** 100% sintetis, nol data pribadi asli.
- [ ] **T-056** `[P0]` Produksi 10 bukti sintetis beranomali mencakup `R-01` s.d. `R-08` (termasuk 1 duplikat & 1 nota *prompt injection* uji) | **Owner:** Mirza | **Depends:** `T-055` | **Files:** `tests/dataset/` | **Req:** `REQ-C-001` | **DoD:** Total tepat 50 file bukti.
- [ ] **T-057** `[P0]` Tulis `tests/dataset/ground_truth.json` tervalidasi untuk 50 bukti | **Owner:** Mirza | **Depends:** `T-056` | **Files:** `tests/dataset/ground_truth.json` | **DoD:** JSON valid, 50 entri unik.
- [ ] **T-058** `[P0]` Bangun `backend/cmd/eval/main.go` untuk menghitung akurasi nominal, tanggal, recall, & precision otomatis | **Owner:** Triandra | **Depends:** `T-028`, `T-057` | **Files:** `backend/cmd/eval/main.go` | **Req:** `REQ-C-002`, `REQ-C-003` | **DoD:** Cetak laporan JSON/Markdown siap pakai.
- [ ] **T-059** `[P0]` Jalankan `cmd/eval`, ukur waktu penyusunan vs manual, catat temuan & perbaikan | **Owner:** Mirza | **Depends:** `T-058` | **Req:** `REQ-C-002..004` | **DoD:** Hasil nyata siap tempel ke Subbab 5.1.

### Epic 9 — Pengujian Unit, Integrasi Keamanan/HITL, A11y, & Sesi SUS
- [ ] **T-060** `[P0]` Unit test Go (`go test -race ./...`): RAB parser, magic bytes, aritmetika, `R-01..R-08`, `SanitizeExcelCell`, resize gambar | **Owner:** Triandra | **Depends:** `T-029`, `T-040` | **DoD:** 100% lulus tanpa data race.
- [ ] **T-061** `[P0]` Integration test HITL & Security (`SEC-01..18`): `409 GATE_LOCKED`, `403`/`404` lintas org, `415` polyglot, `429` rate limit, prompt injection, formula injection | **Owner:** Mirza | **Depends:** `T-037`, `T-042` | **Req:** `REQ-NF-007..009` | **DoD:** 0 celah bypass.
- [ ] **T-062** `[P0]` Verifikasi kompatibilitas dokumen hasil `.xlsx` (Excel + Sheets) & `.docx` (Word + LibreOffice) | **Owner:** Mirza | **Depends:** `T-042` | **Req:** `REQ-NF-014` | **DoD:** Terbuka tanpa peringatan *repair*.
- [ ] **T-063** `[P0]` Audit manual responsivitas mobile (`360px`), zoom `200%`, keyboard `Tab`/`Escape`, dan scan `frontend/dist` bebas secret (`SEC-11`) | **Owner:** Fawwaz | **Depends:** `T-053` | **Req:** `REQ-NF-011..013` | **DoD:** Nol overflow horizontal & nol kebocoran env.
- [ ] **T-064** `[P0]` Pelaksanaan uji *System Usability Scale* (SUS) kepada min. 5–8 bendahara/mantan bendahara ormawa | **Owner:** Fauzan & Mirza | **Depends:** `T-053`, `T-059` | **Req:** `REQ-C-005` | **DoD:** Rekap skor SUS (target `≥ 75`) & catatan umpan balik.

### Epic 10 — Finalisasi Demo, Artefak *Preliminary*, & Penutupan Proposal (4–6 Jan 2027)
- [ ] **T-065** `[P0]` Deploy produksi ke Cloudflare Workers & Containers + pasang seluruh secrets via `wrangler secret put` | **Owner:** Fawwaz & Triandra | **Depends:** `T-061`, `T-063` | **DoD:** URL produksi live stabil & lolos uji *end-to-end*.
- [ ] **T-066** `[P0]` Ambil 4 tangkapan layar aplikasi berjalan untuk **Lampiran A** (`A.1` s.d. `A.4`) + pilih 2–3 blok kode ≤10 baris untuk **Lampiran C** | **Owner:** Fawwaz & Triandra | **Depends:** `T-065` | **Req:** `REQ-C-006` | **DoD:** Gambar tajam 100% data sintetis, kode Courier New 10 pt.
- [ ] **T-067** `[P0]` Finalisasi proposal PDF: tutup seluruh **6 blok *placeholder* kuning** (Subbab 3.3, 5.1, 5.2, 6.1, Lampiran A, C) & rapikan typo spasi | **Owner:** Fauzan | **Depends:** `T-059`, `T-064`, `T-066` | **Req:** `REQ-C-006` | **DoD:** 0 teks highlight kuning tersisa.
- [ ] **T-068** `[P0]` Produksi `README.md`, poster, video demo (tampilkan nota buram + anomali + 3 gerbang berhenti + lock/unlock klarifikasi), & pernyataan orisinalitas | **Owner:** Fauzan & semua | **Depends:** `T-065`, `T-067` | **DoD:** Berkas *preliminary* siap unggah sebelum 6 Jan 2027.

---

## 3. Checklist Penutupan 6 *Placeholder* Kuning Proposal (`AUD-08`)

- [ ] **Hal. 7 (Subbab 3.3):** Perbarui spesifikasi proposal menjadi DeepSeek-V4.1-Flash (`deepseek-flash`) sebagai satu-satunya model AI, dengan orkestrator Go dan opsi **Isi Manual** saat ekstraksi gagal.
- [ ] **Hal. 10 (Subbab 5.1):** Masukkan hasil aktual `cmd/eval` (50 bukti sintetis), perbandingan waktu susun, skor SUS nyata, serta keterbatasan & perbaikan.
- [ ] **Hal. 11 (Subbab 5.2):** Isi nama organisasi uji coba (atau jadwal) + angka estimasi biaya operasional uji coba dari [01-analisa-proposal.md](file:///Users/rian/Documents/lpjin/docs/01-analisa-proposal.md) Bab 4 (`~Rp700–Rp1.400`/50 bukti; `~Rp90–97rb/bln`).
- [ ] **Hal. 11 (Subbab 6.1):** Sebutkan secara jujur hanya komponen yang benar-benar sudah berjalan & teruji.
- [ ] **Hal. 13–14 (Lampiran A):** Isi `A.1` s.d. `A.4` dengan keterangan satu baris masing-masing.
- [ ] **Hal. 14 (Lampiran C):** Isi 1–3 blok kode ≤10 baris (`Courier New 10 pt`, tanpa narasi).
