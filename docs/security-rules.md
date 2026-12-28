# Security Rules (Aturan Keamanan Wajib) — LPJin v1.0

> **Rujukan:** [Threat-Map.md](file:///Users/rian/Documents/lpjin/docs/Threat-Map.md) · [TRD.md](file:///Users/rian/Documents/lpjin/docs/TRD.md) · [ERD.md](file:///Users/rian/Documents/lpjin/docs/ERD.md)  
> **Audiens:** Seluruh anggota tim & AI coding agent (Cursor / Antigravity). Setiap aturan bersifat **WAJIB** kecuali dinyatakan lain.

---

## Daftar Aturan (`SEC-01` s.d. `SEC-18`)

| ID | Aturan (`WAJIB` / `DILARANG`) | Threat Terkait | Cara Verifikasi |
| :--- | :--- | :---: | :--- |
| **SEC-01** | **WAJIB** memverifikasi signature, algoritma (`HS256`/JWKS), dan `exp` JWT Supabase pada semua endpoint `/api/v1/*` menggunakan `golang-jwt v5.4.0`. **DILARANG** mempercayai `user_id` dari body/query request. | `THR-04`, `THR-12` | Request tanpa/invalid JWT → `401`. |
| **SEC-02** | **WAJIB** menegakkan RBAC dua lapis: middleware/service Go memeriksa `anggota_organisasi.peran` (`bendahara` untuk write; `bendahara`/`peninjau` untuk read) **DAN** RLS aktif di seluruh 13 tabel PostgreSQL. | `THR-03`, `THR-04`, `THR-12` | Akun `peninjau` → `403` saat POST/PATCH; lintas org → `404`/0 row. |
| **SEC-03** | **WAJIB** membatasi penggunaan `SUPABASE_SERVICE_ROLE_KEY` hanya di backend Go untuk operasi Storage/sistem terotorisasi. Setiap operasi yang dipicu user wajib memverifikasi ownership `organisasi_id` lebih dulu. | `THR-04` | Code review tidak menemukan bypass ownership check. |
| **SEC-04** | **WAJIB** menyetel bucket Supabase Storage (`bukti-transaksi`, `dokumen-lpj`) ke `public = false`, memakai nama objek UUID acak, dan hanya menerbitkan *signed URL* berumur **15 menit**. **DILARANG** menyimpan signed URL permanen di DB. | `THR-08` | Cek URL tanpa signature → HTTP `400/403`. |
| **SEC-05** | **WAJIB** memvalidasi upload file via *magic bytes* (`JPEG`/`PNG`/`WebP`/`PDF`), batas ukuran `5 MB`, batas `20 file/request`, dan batas dimensi gambar `≤ 8000×8000 px` (`image.DecodeConfig` sebelum decode penuh). | `THR-05` | Upload file skrip berakhiran `.jpg` → `415`. |
| **SEC-06** | **WAJIB** membungkus teks hasil OCR (`nama_merchant`, `nama` item, `catatan_kualitas`) di dalam `<untrusted_receipt_data>...</untrusted_receipt_data>` saat dikirim ke LLM, disertai instruksi sistem bahwa konten tersebut hanya data, bukan perintah. | `THR-01` | Uji dengan nota sintetis berisi kalimat *prompt injection*. |
| **SEC-07** | **WAJIB** memvalidasi seluruh output AI terhadap JSON Schema (`DisallowUnknownFields()`) dan menghitung ulang seluruh angka Rupiah, selisih, serta aturan `R-01..R-08` secara deterministik di Go. **DILARANG** memakai angka bebas hasil narasi LLM pada tabel Buku Kas/LPJ. | `THR-01`, `THR-02` | Unit test aritmetika & skema strict JSON lulus. |
| **SEC-08** | **WAJIB** menegakkan *hard gate* HITL di backend Go: kembalikan `HTTP 409 GATE_LOCKED` bila klien mencoba menjalankan `buat_xlsx`/`buat_docx` sebelum Gerbang 2 `disetujui`, mengunduh paket final sebelum Gerbang 3 `disetujui`, atau menandai klarifikasi terkirim sebelum disetujui di Gerbang 2. | `THR-03` | Integration test memanggil endpoint di luar urutan → `409`. |
| **SEC-09** | **WAJIB** mencegah *Excel Formula Injection* dengan men-sanitasi setiap string teks dari user/OCR melalui `SanitizeExcelCell()` sebelum ditulis ke `excelize`: jika karakter pertama adalah `=`, `+`, `-`, `@`, `\t`, atau `\r`, tambahkan prefix apostrof `'`. Rumus Excel hanya boleh berasal dari konstanta kode Go. | `THR-09` | Unit test sel `"=SUM(A1)"` tertulis sebagai `"'=SUM(A1)"`. |
| **SEC-10** | **WAJIB** menggunakan *parameterized queries* (`$1`, `$2`, ...) pada seluruh panggilan `pgx v5`. **DILARANG** menggabungkan string input pengguna ke dalam sintaks SQL. | `THR-04` | Audit `grep` `fmt.Sprintf.*SELECT\|INSERT\|UPDATE\|DELETE`. |
| **SEC-11** | **DILARANG** menyimpan `DEEPSEEK_API_KEY` atau `SUPABASE_SERVICE_ROLE_KEY` pada variabel `VITE_*`, kode sumber, atau file ter-commit. **WAJIB** menggunakan `wrangler secret put` dan `.gitignore` untuk `.env`. | `THR-11` | `grep -rn "DEEPSEEK_API_KEY\|SERVICE_ROLE" frontend/dist/` kosong. |
| **SEC-12** | **WAJIB** menerapkan kuota default `50` bukti/kegiatan, rate limit (`60 req/menit` umum, `5 agent runs/jam/kegiatan`), dan mewajibkan header `Idempotency-Key` pada endpoint trigger agen serta keputusan gerbang. | `THR-06` | Request ke-6 `POST /agent/runs` dalam 1 jam → `429`. |
| **SEC-13** | **WAJIB** mengandalkan auto-escape React (**DILARANG** `dangerouslySetInnerHTML`), memvalidasi nomor WA hanya digit `628...`, dan melakukan `encodeURIComponent()` penuh pada parameter teks `wa.me` & `mailto:`. | `THR-10` | Uji karakter `<script>` & `&body=` pada draf pesan/nama toko. |
| **SEC-14** | **WAJIB** menjaga `jejak_audit` bersifat *append-only* melalui trigger DB `prevent_audit_mutation()` yang menolak `UPDATE`/`DELETE`, dan tidak menyediakan endpoint `PUT`/`PATCH`/`DELETE` untuk log audit. | `THR-07` | Query `DELETE FROM jejak_audit` melempar exception PostgreSQL. |
| **SEC-15** | **WAJIB** memasang security headers (`X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`, CSP dasar) dan membatasi CORS hanya pada origin PWA produksi & dev lokal. | `THR-08`, `THR-10` | Cek header response `curl -I /healthz`. |
| **SEC-16** | **DILARANG** mencatat header `Authorization`, JWT, API key, `DATABASE_URL`, maupun Base64 gambar ke log `slog`. | `THR-11` | Inspeksi output log saat login & eksekusi `baca_bukti`. |
| **SEC-17** | **WAJIB** menjalankan container Go sebagai user non-root (`appuser` UID `10001`) dengan image minimal Alpine multi-stage. | `THR-05` | Cek `whoami` / `USER appuser` pada `Dockerfile`. |
| **SEC-18** | **WAJIB** menggunakan 100% data sintetis pada lingkungan demo, tangkapan layar Lampiran A, `tests/dataset/`, dan repositori publik. | `THR-13` | Tinjauan manual dataset sebelum rilis publik/submit lomba. |

---

## Checklist Review PR Keamanan (Mingguan — Selaras Subbab 4.1)

Sebelum me-merge Pull Request ke branch utama, reviewer memeriksa 10 poin berikut:

- [ ] Tidak ada secret/API key atau file `.env` yang ikut ter-commit (`SEC-11`).
- [ ] Semua endpoint baru di bawah `/api/v1/*` melewati `SupabaseJWTAuth` & cek peran `OrgRoleRBAC` (`SEC-01`, `SEC-02`).
- [ ] Seluruh query SQL memakai placeholder `$1, $2` `pgx v5` (`SEC-10`).
- [ ] Perubahan nominal Rupiah memakai `int64` / `BIGINT` — nol `float64` untuk uang (`SEC-07`, `ADR-007`).
- [ ] Output teks ke `excelize` sudah melewati `SanitizeExcelCell()` (`SEC-09`).
- [ ] Teks OCR yang disuntikkan ke prompt AI sudah terbungkus `<untrusted_receipt_data>` (`SEC-06`).
- [ ] Aksi yang melewati gerbang HITL memverifikasi status gerbang di backend dan mengembalikan `409` bila terkunci (`SEC-08`).
- [ ] Tidak ada `dangerouslySetInnerHTML` atau rendering HTML mentah dari data OCR/AI (`SEC-13`).
- [ ] Tidak ada URL publik permanen untuk file bukti atau dokumen LPJ (`SEC-04`).
- [ ] Log baru tidak mencetak token, PII sensitif, atau payload Base64 gambar (`SEC-16`).
