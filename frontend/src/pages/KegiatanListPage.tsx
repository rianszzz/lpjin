import React, { useState } from 'react';
import { Link } from 'react-router';
import { WorkspaceShell } from '../app/WorkspaceShell';
import { useAppStore } from '../features/demo/demoStore';
import { formatRupiah, statusKegiatanLabel } from '../lib/format';
import { Modal, StatePanel, StatusBadge } from '../components/Primitives';

export const KegiatanListPage: React.FC = () => {
  const { activeOrg, kegiatanList, session, createKegiatan } = useAppStore();
  const [openCreate, setOpenCreate] = useState(false);
  const [nama, setNama] = useState('');
  const [mulai, setMulai] = useState('2027-01-10');
  const [selesai, setSelesai] = useState('2027-01-12');
  const [pagu, setPagu] = useState('3500000');
  const [ketua, setKetua] = useState('');
  const [bendahara, setBendahara] = useState(session?.nama || 'Rania Putri');
  const [pembina, setPembina] = useState('');
  const isBendahara = session?.peran === 'bendahara';

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!nama.trim()) return;
    createKegiatan({
      nama: nama.trim(),
      tanggal_mulai: mulai,
      tanggal_selesai: selesai,
      pagu_dana: Math.max(0, parseInt(pagu.replace(/\D/g, ''), 10) || 0),
      nama_ketua: ketua.trim() || undefined,
      nama_bendahara: bendahara.trim() || undefined,
      nama_pembina: pembina.trim() || undefined,
      kuota_bukti: 50,
    });
    setNama('');
    setOpenCreate(false);
  };

  return (
    <WorkspaceShell showStepper={false}>
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="font-mono text-xs font-semibold uppercase tracking-wide text-teal">
            {activeOrg.nama} • {activeOrg.institusi}
          </p>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
            Daftar Kegiatan
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Pilih kegiatan untuk melanjutkan pemeriksaan bukti atau buat kegiatan baru.
          </p>
        </div>

        {isBendahara && (
          <button
            type="button"
            onClick={() => setOpenCreate(true)}
            className="min-h-[44px] rounded-[8px] bg-teal px-5 text-sm font-bold text-white hover:bg-teal-deep"
          >
            Buat Kegiatan
          </button>
        )}
      </div>

      <div className="mt-6 space-y-3">
        {kegiatanList.length === 0 ? (
          <StatePanel
            kind="empty"
            title="Belum ada kegiatan di organisasi ini"
            description="Buat kegiatan pertama untuk mulai mengisi RAB, mengunggah bukti transaksi, dan menyusun LPJ."
            actionLabel={isBendahara ? 'Buat Kegiatan' : undefined}
            onAction={isBendahara ? () => setOpenCreate(true) : undefined}
          />
        ) : (
          kegiatanList.map((k) => {
            const targetPath =
              k.status === 'draft'
                ? `/kegiatan/${k.id}/persiapan`
                : k.status === 'gate_1_pending' || k.status === 'extracting'
                  ? `/kegiatan/${k.id}/gerbang-1`
                  : k.status === 'gate_2_pending' || k.status === 'analyzing'
                    ? `/kegiatan/${k.id}/gerbang-2`
                    : `/kegiatan/${k.id}/gerbang-3`;

            return (
              <div
                key={k.id}
                className="flex flex-col justify-between gap-4 rounded-[8px] border border-border-subtle bg-surface p-5 sm:flex-row sm:items-center"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-lg font-bold text-ink">{k.nama}</h2>
                    <StatusBadge
                      tone={k.status === 'finalized' ? 'ok' : k.status.includes('gate') ? 'amber' : 'teal'}
                      label={statusKegiatanLabel(k.status)}
                    />
                  </div>
                  <p className="mt-1 font-mono text-xs text-ink-muted">
                    Periode: {k.tanggal_mulai} s.d. {k.tanggal_selesai} • Pagu: {formatRupiah(k.pagu_dana)} • Kuota: {k.kuota_bukti} bukti
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <Link
                    to={targetPath}
                    className="inline-flex min-h-[44px] items-center rounded-[8px] bg-teal px-4 text-sm font-bold text-white hover:bg-teal-deep"
                  >
                    Lanjutkan
                  </Link>
                  <Link
                    to={`/kegiatan/${k.id}/persiapan`}
                    className="inline-flex min-h-[44px] items-center rounded-[8px] border border-border-subtle px-3.5 text-sm font-semibold text-ink hover:bg-surface-subtle"
                  >
                    RAB & Bukti
                  </Link>
                  <Link
                    to={`/kegiatan/${k.id}/audit`}
                    className="inline-flex min-h-[44px] items-center rounded-[8px] border border-border-subtle px-3.5 text-sm font-semibold text-ink hover:bg-surface-subtle"
                  >
                    Jejak Audit
                  </Link>
                </div>
              </div>
            );
          })
        )}
      </div>

      <Modal open={openCreate} title="Buat Kegiatan Baru" onClose={() => setOpenCreate(false)}>
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label htmlFor="keg-nama" className="block text-sm font-semibold text-ink">
              Nama kegiatan
            </label>
            <input
              id="keg-nama"
              required
              value={nama}
              onChange={(e) => setNama(e.target.value)}
              placeholder="Seminar Nasional Informatika 2027"
              className="mt-1 min-h-[44px] w-full rounded-[4px] border border-border-control px-3 text-sm"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="keg-mulai" className="block text-sm font-semibold text-ink">
                Tanggal mulai
              </label>
              <input id="keg-mulai" type="date" required value={mulai} onChange={(e) => setMulai(e.target.value)} className="mt-1 min-h-[44px] w-full rounded-[4px] border border-border-control px-3 text-sm" />
            </div>
            <div>
              <label htmlFor="keg-selesai" className="block text-sm font-semibold text-ink">
                Tanggal selesai
              </label>
              <input id="keg-selesai" type="date" required value={selesai} onChange={(e) => setSelesai(e.target.value)} className="mt-1 min-h-[44px] w-full rounded-[4px] border border-border-control px-3 text-sm" />
            </div>
          </div>

          <div>
            <label htmlFor="keg-pagu" className="block text-sm font-semibold text-ink">
              Pagu dana diterima (Rupiah)
            </label>
            <input id="keg-pagu" type="number" min={0} required value={pagu} onChange={(e) => setPagu(e.target.value)} className="mt-1 min-h-[44px] w-full rounded-[4px] border border-border-control px-3 font-mono text-sm" />
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="keg-ketua" className="block text-xs font-semibold text-ink">Nama Ketua</label>
              <input id="keg-ketua" value={ketua} onChange={(e) => setKetua(e.target.value)} className="mt-1 min-h-[40px] w-full rounded-[4px] border border-border-control px-2.5 text-sm" />
            </div>
            <div>
              <label htmlFor="keg-bendahara" className="block text-xs font-semibold text-ink">Nama Bendahara</label>
              <input id="keg-bendahara" value={bendahara} onChange={(e) => setBendahara(e.target.value)} className="mt-1 min-h-[40px] w-full rounded-[4px] border border-border-control px-2.5 text-sm" />
            </div>
            <div>
              <label htmlFor="keg-pembina" className="block text-xs font-semibold text-ink">Nama Pembina</label>
              <input id="keg-pembina" value={pembina} onChange={(e) => setPembina(e.target.value)} className="mt-1 min-h-[40px] w-full rounded-[4px] border border-border-control px-2.5 text-sm" />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setOpenCreate(false)} className="min-h-[44px] rounded-[8px] border border-border-subtle px-4 text-sm font-semibold">
              Batal
            </button>
            <button type="submit" className="min-h-[44px] rounded-[8px] bg-teal px-5 text-sm font-bold text-white hover:bg-teal-deep">
              Simpan Kegiatan
            </button>
          </div>
        </form>
      </Modal>
    </WorkspaceShell>
  );
};
