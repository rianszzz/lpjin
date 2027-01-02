CREATE INDEX IF NOT EXISTS idx_anggota_org_user ON anggota_organisasi (user_id, organisasi_id);
CREATE INDEX IF NOT EXISTS idx_kegiatan_org_status ON kegiatan (organisasi_id, status);
CREATE INDEX IF NOT EXISTS idx_pos_rab_kegiatan ON pos_rab (kegiatan_id);
CREATE INDEX IF NOT EXISTS idx_bukti_kegiatan_sha ON bukti (kegiatan_id, file_sha256);
CREATE INDEX IF NOT EXISTS idx_bukti_kegiatan_status ON bukti (kegiatan_id, status_ekstraksi);
CREATE INDEX IF NOT EXISTS idx_transaksi_kegiatan_g1 ON transaksi (kegiatan_id, status_gerbang_1);
CREATE INDEX IF NOT EXISTS idx_transaksi_kegiatan_rab ON transaksi (kegiatan_id, pos_rab_id);
CREATE INDEX IF NOT EXISTS idx_transaksi_dedup_triplet ON transaksi (kegiatan_id, tanggal_transaksi, total_nominal);
CREATE INDEX IF NOT EXISTS idx_temuan_kegiatan_g2 ON temuan (kegiatan_id, status_gerbang_2, keparahan);
CREATE INDEX IF NOT EXISTS idx_temuan_kritis_menunggu ON temuan (kegiatan_id)
    WHERE keparahan = 'kritis' AND status_gerbang_2 = 'menunggu';
CREATE INDEX IF NOT EXISTS idx_klarifikasi_kegiatan_status ON klarifikasi (kegiatan_id, status);
CREATE INDEX IF NOT EXISTS idx_sesi_agen_kegiatan_active ON sesi_agen (kegiatan_id, status);
CREATE INDEX IF NOT EXISTS idx_eksekusi_tool_sesi ON eksekusi_tool (sesi_agen_id, created_at);
CREATE INDEX IF NOT EXISTS idx_dokumen_kegiatan_jenis ON dokumen (kegiatan_id, jenis, versi DESC);
CREATE INDEX IF NOT EXISTS idx_jejak_audit_kegiatan_waktu ON jejak_audit (kegiatan_id, created_at DESC);
