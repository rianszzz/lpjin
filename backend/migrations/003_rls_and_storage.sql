-- Fungsi helper RBAC (SECURITY DEFINER agar bebas rekursi policy)
CREATE OR REPLACE FUNCTION is_org_member(target_org_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT EXISTS (
        SELECT 1 FROM anggota_organisasi
        WHERE organisasi_id = target_org_id
          AND user_id = auth.uid()
    );
$$;

CREATE OR REPLACE FUNCTION is_org_bendahara(target_org_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT EXISTS (
        SELECT 1 FROM anggota_organisasi
        WHERE organisasi_id = target_org_id
          AND user_id = auth.uid()
          AND peran = 'bendahara'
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

-- Aktifkan RLS di seluruh 13 tabel
ALTER TABLE organisasi ENABLE ROW LEVEL SECURITY;
ALTER TABLE anggota_organisasi ENABLE ROW LEVEL SECURITY;
ALTER TABLE kegiatan ENABLE ROW LEVEL SECURITY;
ALTER TABLE aturan_bukti ENABLE ROW LEVEL SECURITY;
ALTER TABLE pos_rab ENABLE ROW LEVEL SECURITY;
ALTER TABLE bukti ENABLE ROW LEVEL SECURITY;
ALTER TABLE transaksi ENABLE ROW LEVEL SECURITY;
ALTER TABLE temuan ENABLE ROW LEVEL SECURITY;
ALTER TABLE klarifikasi ENABLE ROW LEVEL SECURITY;
ALTER TABLE sesi_agen ENABLE ROW LEVEL SECURITY;
ALTER TABLE eksekusi_tool ENABLE ROW LEVEL SECURITY;
ALTER TABLE dokumen ENABLE ROW LEVEL SECURITY;
ALTER TABLE jejak_audit ENABLE ROW LEVEL SECURITY;

-- Kebijakan per tabel (idempoten)
DROP POLICY IF EXISTS org_select ON organisasi;
CREATE POLICY org_select ON organisasi FOR SELECT USING (is_org_member(id));
DROP POLICY IF EXISTS org_insert ON organisasi;
CREATE POLICY org_insert ON organisasi FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
DROP POLICY IF EXISTS org_update ON organisasi;
CREATE POLICY org_update ON organisasi FOR UPDATE USING (is_org_bendahara(id));

DROP POLICY IF EXISTS anggota_select ON anggota_organisasi;
CREATE POLICY anggota_select ON anggota_organisasi FOR SELECT USING (is_org_member(organisasi_id));
DROP POLICY IF EXISTS anggota_write ON anggota_organisasi;
CREATE POLICY anggota_write ON anggota_organisasi FOR ALL USING (is_org_bendahara(organisasi_id));

DROP POLICY IF EXISTS kegiatan_select ON kegiatan;
CREATE POLICY kegiatan_select ON kegiatan FOR SELECT USING (is_org_member(organisasi_id));
DROP POLICY IF EXISTS kegiatan_write ON kegiatan;
CREATE POLICY kegiatan_write ON kegiatan FOR ALL USING (is_org_bendahara(organisasi_id));

DROP POLICY IF EXISTS aturan_select ON aturan_bukti;
CREATE POLICY aturan_select ON aturan_bukti FOR SELECT USING (is_kegiatan_member(kegiatan_id));
DROP POLICY IF EXISTS aturan_write ON aturan_bukti;
CREATE POLICY aturan_write ON aturan_bukti FOR ALL USING (is_kegiatan_bendahara(kegiatan_id));

DROP POLICY IF EXISTS rab_select ON pos_rab;
CREATE POLICY rab_select ON pos_rab FOR SELECT USING (is_kegiatan_member(kegiatan_id));
DROP POLICY IF EXISTS rab_write ON pos_rab;
CREATE POLICY rab_write ON pos_rab FOR ALL USING (is_kegiatan_bendahara(kegiatan_id));

DROP POLICY IF EXISTS bukti_select ON bukti;
CREATE POLICY bukti_select ON bukti FOR SELECT USING (is_kegiatan_member(kegiatan_id));
DROP POLICY IF EXISTS bukti_write ON bukti;
CREATE POLICY bukti_write ON bukti FOR ALL USING (is_kegiatan_bendahara(kegiatan_id));

DROP POLICY IF EXISTS tx_select ON transaksi;
CREATE POLICY tx_select ON transaksi FOR SELECT USING (is_kegiatan_member(kegiatan_id));
DROP POLICY IF EXISTS tx_write ON transaksi;
CREATE POLICY tx_write ON transaksi FOR ALL USING (is_kegiatan_bendahara(kegiatan_id));

DROP POLICY IF EXISTS temuan_select ON temuan;
CREATE POLICY temuan_select ON temuan FOR SELECT USING (is_kegiatan_member(kegiatan_id));
DROP POLICY IF EXISTS temuan_write ON temuan;
CREATE POLICY temuan_write ON temuan FOR ALL USING (is_kegiatan_bendahara(kegiatan_id));

DROP POLICY IF EXISTS klarifikasi_select ON klarifikasi;
CREATE POLICY klarifikasi_select ON klarifikasi FOR SELECT USING (is_kegiatan_member(kegiatan_id));
DROP POLICY IF EXISTS klarifikasi_write ON klarifikasi;
CREATE POLICY klarifikasi_write ON klarifikasi FOR ALL USING (is_kegiatan_bendahara(kegiatan_id));

DROP POLICY IF EXISTS sesi_select ON sesi_agen;
CREATE POLICY sesi_select ON sesi_agen FOR SELECT USING (is_kegiatan_member(kegiatan_id));
DROP POLICY IF EXISTS sesi_write ON sesi_agen;
CREATE POLICY sesi_write ON sesi_agen FOR ALL USING (is_kegiatan_bendahara(kegiatan_id));

DROP POLICY IF EXISTS tool_select ON eksekusi_tool;
CREATE POLICY tool_select ON eksekusi_tool FOR SELECT USING (is_kegiatan_member(kegiatan_id));
DROP POLICY IF EXISTS tool_insert ON eksekusi_tool;
CREATE POLICY tool_insert ON eksekusi_tool FOR INSERT WITH CHECK (is_kegiatan_bendahara(kegiatan_id));

-- Peninjau hanya boleh membaca dokumen berstatus 'final'
DROP POLICY IF EXISTS dok_select ON dokumen;
CREATE POLICY dok_select ON dokumen FOR SELECT USING (
    is_kegiatan_bendahara(kegiatan_id)
    OR (is_kegiatan_member(kegiatan_id) AND status = 'final')
);
DROP POLICY IF EXISTS dok_write ON dokumen;
CREATE POLICY dok_write ON dokumen FOR ALL USING (is_kegiatan_bendahara(kegiatan_id));

-- Jejak audit append-only: hanya SELECT & INSERT (UPDATE/DELETE juga ditolak trigger)
DROP POLICY IF EXISTS audit_select ON jejak_audit;
CREATE POLICY audit_select ON jejak_audit FOR SELECT USING (is_kegiatan_member(kegiatan_id));
DROP POLICY IF EXISTS audit_insert ON jejak_audit;
CREATE POLICY audit_insert ON jejak_audit FOR INSERT WITH CHECK (is_kegiatan_member(kegiatan_id));

-- Bucket Storage privat (idempoten)
INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES
    ('bukti-transaksi', 'bukti-transaksi', false, 5242880),
    ('dokumen-lpj', 'dokumen-lpj', false, 20971520)
ON CONFLICT (id) DO NOTHING;
