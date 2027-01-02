# LPJin — Asisten Penyusunan LPJ Keuangan Mahasiswa

LPJin memeriksa bukti belanja, mencocokkan transaksi dengan RAB hingga tingkat harga satuan, menandai selisih sebelum laporan akhir disusun, dan menjaga keputusan tetap berada di tangan Bendahara melalui **3 gerbang HITL (Human-in-the-Loop)**.

## Arsitektur Produksi (Hybrid Tier Free)

| Komponen | Stack | Hosting |
|---|---|---|
| **Frontend PWA** | React 19, Vite, Tailwind CSS v4, TypeScript | **Cloudflare Pages (Free)** — `https://lpjin-app.pages.dev` |
| **Backend API** | **Elysia + Bun** (`bunVersion: "1.x"`), `postgres.js`, `jose`, `exceljs`, `docx` | **Vercel Functions / Fluid Compute (Hobby Free)** |
| **Database & Storage** | PostgreSQL 17 + RLS (13 tabel) + Private Buckets (`bukti-transaksi`, `dokumen-lpj`) | **Supabase** |
| **AI OCR & Analisis** | DeepSeek V4.1 Flash (`deepseek-v4.1-flash`) via `https://api.zrouter.dev/v1` (circuit breaker & strict JSON schema) | API eksternal (server-side only) |

## Struktur Monorepo

- `frontend/` — Aplikasi PWA React 19 (Landing Page, Simulasi RAB R-02/R-03, Workspace Persiapan, Gerbang 1–3, dan Jejak Audit).
- `backend/` — API REST & SSE berbasis **Elysia + Bun** (`src/index.ts`, `vercel.json`) beserta migrasi SQL (`backend/migrations/`).
- `.env.example` — Daftar variabel lingkungan tanpa nilai rahasia.

## Keamanan Wajib (`SEC-01` s.d. `SEC-18`)

- **Nol secret di frontend (`SEC-11`):** Frontend hanya memakai `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, dan `VITE_API_BASE_URL`. Seluruh `DATABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`, dan `DEEPSEEK_API_KEY` hanya ada di `.env` backend / Environment Variables Vercel.
- **Presisi finansial:** Nominal Rupiah disimpan sebagai `BIGINT` (integer), tanpa floating-point.
- **3 Gerbang HITL (`409 GATE_LOCKED`):** Penegakan gerbang dilakukan di server backend.
- **Audit append-only (`SEC-14`):** `jejak_audit` hanya memiliki endpoint `GET` dan trigger database yang memblokir `UPDATE`/`DELETE`.

## Pengembangan Lokal

### 1. Backend (Elysia + Bun)
```bash
cd backend
bun install
bun test
bun run typecheck
# Pastikan .env di root repo sudah terisi
set -a && source ../.env && set +a
bun run dev
```

### 2. Frontend (React 19 + Vite)
```bash
cd frontend
npm install
npm run dev
```

## Deploy Produksi

- **Backend ke Vercel (Bun runtime):**
  ```bash
  cd backend
  vercel --prod
  ```
- **Frontend ke Cloudflare Pages:**
  ```bash
  cd frontend
  npm run build
  wrangler pages deploy dist --project-name=lpjin-app
  ```
