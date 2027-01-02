-- Seed data 100% sintetis untuk demo LPJin (SEC-18: nol data pribadi/keuangan asli)
-- Jalankan setelah 001_schema.sql, 002_indexes.sql, 003_rls_and_storage.sql.
-- Ganti UUID demo_user_id di bawah dengan auth.users.id akun demo Supabase Anda jika ingin langsung login.

DO $$
DECLARE
    v_org_id UUID := '10000000-0000-4000-8000-000000000001';
    v_keg_id UUID := '20000000-0000-4000-8000-000000000001';
    v_demo_user UUID := '30000000-0000-4000-8000-000000000001';
BEGIN
    INSERT INTO organisasi (id, nama, singkatan, institusi)
    VALUES (v_org_id, 'Himpunan Mahasiswa Informatika (HMIF) — Demo', 'HMIF', 'Universitas Gunadarma')
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO anggota_organisasi (organisasi_id, user_id, nama_lengkap, email, peran)
    VALUES (v_org_id, v_demo_user, 'Rania Putri (Demo)', 'bendahara.demo@lpjin.local', 'bendahara')
    ON CONFLICT (organisasi_id, user_id) DO NOTHING;

    INSERT INTO kegiatan (
        id, organisasi_id, nama, deskripsi, tanggal_mulai, tanggal_selesai,
        pagu_dana, nama_ketua, nama_bendahara, nama_pembina, kuota_bukti, status, created_by
    )
    VALUES (
        v_keg_id, v_org_id, 'Workshop Web & AI 2026 (Data Sintetis)',
        'Pelatihan teknis pengembangan aplikasi web dan AI untuk mahasiswa informatika dengan 100% data uji sintetis.',
        '2026-12-15', '2026-12-17', 5000000,
        'Bagas Pratama (Demo)', 'Rania Putri (Demo)', 'Dr. Hendra Wijaya (Demo)',
        50, 'draft', v_demo_user
    )
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO aturan_bukti (
        kegiatan_id, toleransi_hari_pra, toleransi_hari_pasca,
        ambang_wajib_stempel_ttd, ambang_wajib_rincian_qris,
        toleransi_selisih_harga_persen, maks_biaya_admin
    )
    VALUES (v_keg_id, 7, 3, 100000, 50000, 0.00, 10000)
    ON CONFLICT (kegiatan_id) DO NOTHING;

    INSERT INTO pos_rab (kegiatan_id, kode_pos, nama_pos, kategori, qty, satuan, harga_satuan, catatan)
    VALUES
        (v_keg_id, 'POS-01', 'Konsumsi Snack Peserta', 'konsumsi', 40, 'box', 15000, 'Snack pagi hari 1 & 2'),
        (v_keg_id, 'POS-02', 'Konsumsi Makan Siang', 'konsumsi', 40, 'box', 25000, 'Makan siang peserta & panitia'),
        (v_keg_id, 'POS-03', 'Spanduk & Poster Acara', 'publikasi', 4, 'lembar', 125000, 'Banner backdrop & poster aula'),
        (v_keg_id, 'POS-04', 'ATK & Seminar Kit', 'perlengkapan', 40, 'paket', 20000, 'Map, pulpen, stiker, nametag'),
        (v_keg_id, 'POS-05', 'Honor Pembicara Tamu', 'operasional', 2, 'sesi', 500000, 'Dua pemateri praktisi'),
        (v_keg_id, 'POS-06', 'Sewa Proyektor & Sound', 'perlengkapan', 2, 'hari', 250000, 'Tambahan aula gedung'),
        (v_keg_id, 'POS-07', 'Transportasi Panitia', 'transportasi', 4, 'trip', 75000, 'Pengambilan logistik & pemateri'),
        (v_keg_id, 'POS-08', 'Dokumentasi & Memori', 'publikasi', 2, 'paket', 150000, 'Kartu memori & cetak sertifikat')
    ON CONFLICT (kegiatan_id, kode_pos) DO NOTHING;
END $$;
