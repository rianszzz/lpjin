-- 005_rls_strict_hardening.sql
-- Hardening RLS ketat & idempoten:
--   1. Helper lpjin_uid() mendukung PostgREST (auth.uid()) dan sesi transaksi backend
--      via SET LOCAL app.current_user_id (PostgresRepo.withAuthContext).
--   2. Hapus policy audit_insert agar klien PostgREST/peninjau tidak bisa menyisipkan jejak audit;
--      jika role least-privilege lpjin_api ada, izinkan INSERT terbatas pada bendahara kegiatan.
--   3. Seluruh 11 write policy menyertakan USING (...) DAN WITH CHECK (...) eksplisit
--      agar penulisan/pemindahan lintas-tenant mustahil di level basis data.
--   4. Aktifkan FORCE ROW LEVEL SECURITY pada seluruh 13 tabel public.
--   5. Policy RLS storage.objects berbasis organisasi untuk bucket bukti-transaksi & dokumen-lpj
--      dengan validasi regex UUID sebelum cast ::uuid.

-- ============================================================
-- 1. Helper identitas pengguna & RBAC
-- ============================================================

CREATE OR REPLACE FUNCTION lpjin_uid()
RETURNS UUID LANGUAGE sql STABLE SET search_path = public, auth AS $$
    SELECT COALESCE(
        auth.uid(),
        CASE
            WHEN NULLIF(current_setting('app.current_user_id', true), '')
                 ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
            THEN current_setting('app.current_user_id', true)::uuid
            ELSE NULL
        END
    );
$$;

CREATE OR REPLACE FUNCTION is_org_member(target_org_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT EXISTS (
        SELECT 1 FROM anggota_organisasi
        WHERE organisasi_id = target_org_id
          AND user_id = lpjin_uid()
    );
$$;

CREATE OR REPLACE FUNCTION is_org_bendahara(target_org_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT EXISTS (
        SELECT 1 FROM anggota_organisasi
        WHERE organisasi_id = target_org_id
          AND user_id = lpjin_uid()
          AND peran = 'bendahara'
    );
$$;

CREATE OR REPLACE FUNCTION is_org_empty(target_org_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT NOT EXISTS (
        SELECT 1 FROM anggota_organisasi
        WHERE organisasi_id = target_org_id
    );
$$;

CREATE OR REPLACE FUNCTION is_kegiatan_member(target_kegiatan_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT EXISTS (
        SELECT 1 FROM kegiatan k
        WHERE k.id = target_kegiatan_id AND is_org_member(k.organisasi_id)
    );
$$;

CREATE OR REPLACE FUNCTION is_kegiatan_bendahara(target_kegiatan_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT EXISTS (
        SELECT 1 FROM kegiatan k
        WHERE k.id = target_kegiatan_id AND is_org_bendahara(k.organisasi_id)
    );
$$;

CREATE OR REPLACE FUNCTION storage_object_org_id(object_name TEXT)
RETURNS UUID LANGUAGE sql IMMUTABLE SET search_path = public AS $$
    SELECT CASE
        WHEN split_part(COALESCE(object_name, ''), '/', 1)
             ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
        THEN split_part(object_name, '/', 1)::uuid
        ELSE NULL
    END;
$$;

-- ============================================================
-- 2. Jejak audit: hapus audit_insert (klien/peninjau tidak bisa INSERT)
-- ============================================================

DROP POLICY IF EXISTS audit_insert ON jejak_audit;
DROP POLICY IF EXISTS audit_insert_backend ON jejak_audit;

-- Jika role backend least-privilege `lpjin_api` ada, izinkan INSERT hanya saat
-- konteks sesi transaksi terverifikasi sebagai bendahara kegiatan terkait.
-- (Jika backend menggunakan role `postgres` yang memiliki BYPASSRLS, policy ini tidak menghalangi.)
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'lpjin_api') THEN
        EXECUTE $pol$
            CREATE POLICY audit_insert_backend ON jejak_audit
                FOR INSERT TO lpjin_api
                WITH CHECK (is_kegiatan_bendahara(kegiatan_id))
        $pol$;
    END IF;
END
$$;

-- ============================================================
-- 3. Bootstrap organisasi & 11 write policies dengan USING + WITH CHECK eksplisit
-- ============================================================

DROP POLICY IF EXISTS org_insert ON organisasi;
CREATE POLICY org_insert ON organisasi
    FOR INSERT
    WITH CHECK (lpjin_uid() IS NOT NULL);

DROP POLICY IF EXISTS org_update ON organisasi;
CREATE POLICY org_update ON organisasi
    FOR UPDATE
    USING (is_org_bendahara(id))
    WITH CHECK (is_org_bendahara(id));

DROP POLICY IF EXISTS anggota_write ON anggota_organisasi;
CREATE POLICY anggota_write ON anggota_organisasi
    FOR ALL
    USING (is_org_bendahara(organisasi_id))
    WITH CHECK (is_org_bendahara(organisasi_id));

-- Izinkan pembuat organisasi mendaftarkan dirinya sebagai bendahara pertama
-- pada organisasi yang masih kosong (mencegah lockout saat createOrganisasi di bawah FORCE RLS).
DROP POLICY IF EXISTS anggota_bootstrap_insert ON anggota_organisasi;
CREATE POLICY anggota_bootstrap_insert ON anggota_organisasi
    FOR INSERT
    WITH CHECK (
        lpjin_uid() IS NOT NULL
        AND user_id = lpjin_uid()
        AND peran = 'bendahara'
        AND is_org_empty(organisasi_id)
    );

DROP POLICY IF EXISTS kegiatan_write ON kegiatan;
CREATE POLICY kegiatan_write ON kegiatan
    FOR ALL
    USING (is_org_bendahara(organisasi_id))
    WITH CHECK (is_org_bendahara(organisasi_id));

DROP POLICY IF EXISTS aturan_write ON aturan_bukti;
CREATE POLICY aturan_write ON aturan_bukti
    FOR ALL
    USING (is_kegiatan_bendahara(kegiatan_id))
    WITH CHECK (is_kegiatan_bendahara(kegiatan_id));

DROP POLICY IF EXISTS rab_write ON pos_rab;
CREATE POLICY rab_write ON pos_rab
    FOR ALL
    USING (is_kegiatan_bendahara(kegiatan_id))
    WITH CHECK (is_kegiatan_bendahara(kegiatan_id));

DROP POLICY IF EXISTS bukti_write ON bukti;
CREATE POLICY bukti_write ON bukti
    FOR ALL
    USING (is_kegiatan_bendahara(kegiatan_id))
    WITH CHECK (is_kegiatan_bendahara(kegiatan_id));

DROP POLICY IF EXISTS sesi_write ON sesi_agen;
CREATE POLICY sesi_write ON sesi_agen
    FOR ALL
    USING (is_kegiatan_bendahara(kegiatan_id))
    WITH CHECK (is_kegiatan_bendahara(kegiatan_id));

DROP POLICY IF EXISTS tx_write ON transaksi;
CREATE POLICY tx_write ON transaksi
    FOR ALL
    USING (is_kegiatan_bendahara(kegiatan_id))
    WITH CHECK (is_kegiatan_bendahara(kegiatan_id));

DROP POLICY IF EXISTS temuan_write ON temuan;
CREATE POLICY temuan_write ON temuan
    FOR ALL
    USING (is_kegiatan_bendahara(kegiatan_id))
    WITH CHECK (is_kegiatan_bendahara(kegiatan_id));

DROP POLICY IF EXISTS klarifikasi_write ON klarifikasi;
CREATE POLICY klarifikasi_write ON klarifikasi
    FOR ALL
    USING (is_kegiatan_bendahara(kegiatan_id))
    WITH CHECK (is_kegiatan_bendahara(kegiatan_id));

DROP POLICY IF EXISTS dok_write ON dokumen;
CREATE POLICY dok_write ON dokumen
    FOR ALL
    USING (is_kegiatan_bendahara(kegiatan_id))
    WITH CHECK (is_kegiatan_bendahara(kegiatan_id));

-- ============================================================
-- 4. FORCE ROW LEVEL SECURITY pada seluruh 13 tabel public
-- ============================================================

ALTER TABLE organisasi ENABLE ROW LEVEL SECURITY;
ALTER TABLE organisasi FORCE ROW LEVEL SECURITY;

ALTER TABLE anggota_organisasi ENABLE ROW LEVEL SECURITY;
ALTER TABLE anggota_organisasi FORCE ROW LEVEL SECURITY;

ALTER TABLE kegiatan ENABLE ROW LEVEL SECURITY;
ALTER TABLE kegiatan FORCE ROW LEVEL SECURITY;

ALTER TABLE aturan_bukti ENABLE ROW LEVEL SECURITY;
ALTER TABLE aturan_bukti FORCE ROW LEVEL SECURITY;

ALTER TABLE pos_rab ENABLE ROW LEVEL SECURITY;
ALTER TABLE pos_rab FORCE ROW LEVEL SECURITY;

ALTER TABLE bukti ENABLE ROW LEVEL SECURITY;
ALTER TABLE bukti FORCE ROW LEVEL SECURITY;

ALTER TABLE transaksi ENABLE ROW LEVEL SECURITY;
ALTER TABLE transaksi FORCE ROW LEVEL SECURITY;

ALTER TABLE temuan ENABLE ROW LEVEL SECURITY;
ALTER TABLE temuan FORCE ROW LEVEL SECURITY;

ALTER TABLE klarifikasi ENABLE ROW LEVEL SECURITY;
ALTER TABLE klarifikasi FORCE ROW LEVEL SECURITY;

ALTER TABLE sesi_agen ENABLE ROW LEVEL SECURITY;
ALTER TABLE sesi_agen FORCE ROW LEVEL SECURITY;

ALTER TABLE eksekusi_tool ENABLE ROW LEVEL SECURITY;
ALTER TABLE eksekusi_tool FORCE ROW LEVEL SECURITY;

ALTER TABLE dokumen ENABLE ROW LEVEL SECURITY;
ALTER TABLE dokumen FORCE ROW LEVEL SECURITY;

ALTER TABLE jejak_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE jejak_audit FORCE ROW LEVEL SECURITY;

-- ============================================================
-- 5. Kebijakan RLS storage.objects untuk bucket privat bukti-transaksi & dokumen-lpj
-- ============================================================

DROP POLICY IF EXISTS lpjin_storage_bukti_select ON storage.objects;
CREATE POLICY lpjin_storage_bukti_select ON storage.objects
    FOR SELECT
    USING (
        bucket_id = 'bukti-transaksi'
        AND public.is_org_member(public.storage_object_org_id(name))
    );

DROP POLICY IF EXISTS lpjin_storage_bukti_insert ON storage.objects;
CREATE POLICY lpjin_storage_bukti_insert ON storage.objects
    FOR INSERT
    WITH CHECK (
        bucket_id = 'bukti-transaksi'
        AND public.is_org_bendahara(public.storage_object_org_id(name))
    );

DROP POLICY IF EXISTS lpjin_storage_bukti_update ON storage.objects;
CREATE POLICY lpjin_storage_bukti_update ON storage.objects
    FOR UPDATE
    USING (
        bucket_id = 'bukti-transaksi'
        AND public.is_org_bendahara(public.storage_object_org_id(name))
    )
    WITH CHECK (
        bucket_id = 'bukti-transaksi'
        AND public.is_org_bendahara(public.storage_object_org_id(name))
    );

DROP POLICY IF EXISTS lpjin_storage_bukti_delete ON storage.objects;
CREATE POLICY lpjin_storage_bukti_delete ON storage.objects
    FOR DELETE
    USING (
        bucket_id = 'bukti-transaksi'
        AND public.is_org_bendahara(public.storage_object_org_id(name))
    );

DROP POLICY IF EXISTS lpjin_storage_dokumen_select ON storage.objects;
CREATE POLICY lpjin_storage_dokumen_select ON storage.objects
    FOR SELECT
    USING (
        bucket_id = 'dokumen-lpj'
        AND (
            public.is_org_bendahara(public.storage_object_org_id(name))
            OR (
                public.is_org_member(public.storage_object_org_id(name))
                AND EXISTS (
                    SELECT 1 FROM public.dokumen d
                    WHERE d.storage_path = name
                      AND d.status = 'final'
                )
            )
        )
    );

DROP POLICY IF EXISTS lpjin_storage_dokumen_insert ON storage.objects;
CREATE POLICY lpjin_storage_dokumen_insert ON storage.objects
    FOR INSERT
    WITH CHECK (
        bucket_id = 'dokumen-lpj'
        AND public.is_org_bendahara(public.storage_object_org_id(name))
    );

DROP POLICY IF EXISTS lpjin_storage_dokumen_update ON storage.objects;
CREATE POLICY lpjin_storage_dokumen_update ON storage.objects
    FOR UPDATE
    USING (
        bucket_id = 'dokumen-lpj'
        AND public.is_org_bendahara(public.storage_object_org_id(name))
    )
    WITH CHECK (
        bucket_id = 'dokumen-lpj'
        AND public.is_org_bendahara(public.storage_object_org_id(name))
    );

DROP POLICY IF EXISTS lpjin_storage_dokumen_delete ON storage.objects;
CREATE POLICY lpjin_storage_dokumen_delete ON storage.objects
    FOR DELETE
    USING (
        bucket_id = 'dokumen-lpj'
        AND public.is_org_bendahara(public.storage_object_org_id(name))
    );
