# LPJin — Pemeriksaan Kepatuhan & Penyusunan LPJ Kegiatan Mahasiswa

LPJin adalah Progressive Web App (PWA) berbasis agen kecerdasan buatan kolaboratif (*Human-in-the-Loop*) yang membantu bendahara organisasi mahasiswa mencocokkan bukti belanja terhadap RAB hingga tingkat **harga satuan**, memeriksa 9 aturan kepatuhan (`R-01` s.d. `R-09`), dan menyusun Buku Kas Umum (`.xlsx`) serta draf LPJ (`.docx`) melalui **3 gerbang persetujuan** dengan jejak audit *append-only*.

## Struktur Monorepo

- `backend/`: REST API & Orkestrator Agen Go (`chi v5`, `golang-jwt v5`, `pgx v5`, `excelize v2`, `godocx v0.1.5`, DeepSeek-V4.1-Flash `deepseek-flash`), migrasi SQL 13 tabel + RLS (`backend/migrations/`), dan `cmd/eval`.
- `frontend/`: React 19 + TypeScript + Tailwind CSS v4 + Vite PWA (`frontend/src/`), dibangun mengikuti desain final `LPJin.figcraft` dan `docs/Design.md`.
- `worker/`: Cloudflare Workers Static Assets + Durable Object Container proxy (`@cloudflare/containers`) untuk meneruskan `/api/v1/*` dan streaming SSE ke container Go.
- `docs/`: Spesifikasi lengkap (PRD, Architecture, TRD, ERD, Data-Rules, Design, Threat-Map, Security Rules, Tasks).

## Menjalankan Secara Lokal

### 1. Migrasi Database (Supabase PostgreSQL)
Jalankan berurutan pada SQL Editor Supabase:
1. `backend/migrations/001_schema.sql`
2. `backend/migrations/002_indexes.sql`
3. `backend/migrations/003_rls_and_storage.sql`
4. (Opsional untuk demo sintetis) `backend/migrations/seed_demo.sql`

### 2. Backend Go
```bash
cp .env.example .env
# Isi variabel DATABASE_URL, SUPABASE_*, dan DEEPSEEK_API_KEY di .env
cd backend
go test -race ./...
go run ./cmd/api
```

### 3. Frontend PWA
```bash
cd frontend
npm install
npm run dev
```

### 4. Deploy Produksi (Cloudflare Workers & Containers)
```bash
cd frontend && npm run build
cd ../worker
npx wrangler secret put DATABASE_URL
npx wrangler secret put SUPABASE_URL
npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
npx wrangler secret put SUPABASE_JWT_SECRET
npx wrangler secret put DEEPSEEK_API_KEY
npx wrangler deploy
```

> Seluruh data demo dan dataset evaluasi bersifat 100% sintetis (`SEC-18`).
