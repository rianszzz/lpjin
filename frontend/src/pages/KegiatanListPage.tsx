import React, { useState } from 'react';
import { Link } from 'react-router';
import { WorkspaceShell } from '../app/WorkspaceShell';
import { useAppStore } from '../features/demo/demoStore';
import { formatRupiah, statusKegiatanLabel } from '../lib/format';
import { validateSafeText } from '../lib/sanitize';
import { Modal, StatePanel } from '../components/Primitives';
import { useToast } from '../components/Toast';
import type { KegiatanStatus } from '../lib/types';

function getPrimaryAction(status: KegiatanStatus, id: string): { label: string; to: string } {
  switch (status) {
    case 'draft':
      return { label: 'Buka Persiapan', to: `/kegiatan/${id}/persiapan` };
    case 'extracting':
    case 'gate_1_pending':
      return { label: 'Tinjau Gerbang 1', to: `/kegiatan/${id}/gerbang-1` };
    case 'analyzing':
    case 'gate_2_pending':
      return { label: 'Tinjau Gerbang 2', to: `/kegiatan/${id}/gerbang-2` };
    case 'generating_docs':
    case 'gate_3_pending':
      return { label: 'Tinjau Gerbang 3', to: `/kegiatan/${id}/gerbang-3` };
    case 'finalized':
      return { label: 'Lihat Dokumen Final', to: `/kegiatan/${id}/gerbang-3` };
  }
}

export const KegiatanListPage: React.FC = () => {
  const {
    activeOrg,
    kegiatanList,
    session,
    workspaceLoading,
    workspaceError,
    reloadWorkspace,
    createKegiatan,
  } = useAppStore();
  const toast = useToast();
  const [openCreate, setOpenCreate] = useState(false);
  const [nama, setNama] = useState('');
  const [mulai, setMulai] = useState('2027-01-10');
  const [selesai, setSelesai] = useState('2027-01-12');
  const [pagu, setPagu] = useState('3500000');
  const [ketua, setKetua] = useState('');
  const [bendahara, setBendahara] = useState(session?.nama || '');
  const [pembina, setPembina] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const isBendahara = session?.peran === 'bendahara';

  const resetForm = () => {
    setNama('');
    setMulai('2027-01-10');
    setSelesai('2027-01-12');
    setPagu('3500000');
    setKetua('');
    setBendahara(session?.nama || '');
    setPembina('');
    setFormError(null);
  };

  const handleOpenCreate = () => {
    resetForm();
    setOpenCreate(true);
  };

  const handleCloseCreate = () => {
    if (submitting) return;
    resetForm();
    setOpenCreate(false);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const vNama = validateSafeText(nama, 'Nama kegiatan', { required: true, maxLen: 200 });
    if (!vNama.ok) {
      setFormError(vNama.error);
      return;
    }
    const vKetua = validateSafeText(ketua, 'Nama Ketua', { maxLen: 200 });
    if (!vKetua.ok) {
      setFormError(vKetua.error);
      return;
    }
    const vBendahara = validateSafeText(bendahara, 'Nama Bendahara', { maxLen: 200 });
    if (!vBendahara.ok) {
      setFormError(vBendahara.error);
      return;
    }
    const vPembina = validateSafeText(pembina, 'Nama Pembina', { maxLen: 200 });
    if (!vPembina.ok) {
      setFormError(vPembina.error);
      return;
    }

    if (!mulai || !selesai) {
      setFormError('Tanggal mulai dan tanggal selesai wajib diisi.');
      return;
    }
    if (selesai < mulai) {
      setFormError('Tanggal selesai tidak boleh lebih awal dari tanggal mulai.');
      return;
    }
    const parsedPagu = parseInt(pagu.replace(/\D/g, ''), 10);
    if (isNaN(parsedPagu) || parsedPagu <= 0) {
      setFormError('Pagu dana harus lebih besar dari Rp0.');
      return;
    }

    setFormError(null);
    setSubmitting(true);
    try {
      await createKegiatan({
        nama: vNama.value,
        tanggal_mulai: mulai,
        tanggal_selesai: selesai,
        pagu_dana: parsedPagu,
        nama_ketua: vKetua.value || undefined,
        nama_bendahara: vBendahara.value || undefined,
        nama_pembina: vPembina.value || undefined,
        kuota_bukti: 50,
      });
      toast.success('Kegiatan baru berhasil dibuat.');
      resetForm();
      setOpenCreate(false);
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : 'Gagal membuat kegiatan.';
      setFormError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <WorkspaceShell showStepper={false} pageTitle="Daftar Kegiatan">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="min-w-0">
          <h1 className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
            Daftar Kegiatan
          </h1>
          <p className="mt-1 break-words text-sm text-ink-secondary">
            {activeOrg.nama}
            {activeOrg.institusi ? `, ${activeOrg.institusi}` : ''}
          </p>
        </div>

        {isBendahara && kegiatanList.length > 0 && (
          <button
            type="button"
            disabled={workspaceLoading}
            onClick={handleOpenCreate}
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-[6px] bg-teal px-5 text-sm font-bold text-white hover:bg-teal-deep disabled:opacity-60"
          >
            Buat Kegiatan
          </button>
        )}
      </div>

      <div className="mt-6 space-y-3">
        {workspaceLoading ? (
          <StatePanel
            kind="loading"
            title="Memuat ruang kerja Anda"
            description="Mengambil daftar kegiatan pribadi organisasi Anda dari server LPJin."
          />
        ) : workspaceError ? (
          <StatePanel
            kind="error"
            title="Gagal memuat daftar kegiatan"
            description={workspaceError}
            actionLabel="Coba lagi"
            onAction={() => void reloadWorkspace()}
          />
        ) : kegiatanList.length === 0 ? (
          <StatePanel
            kind="empty"
            title="Belum ada kegiatan di organisasi ini"
            description="Buat kegiatan pertama untuk mulai mengisi RAB, mengunggah bukti transaksi, dan menyusun LPJ."
            actionLabel={isBendahara ? 'Buat Kegiatan' : undefined}
            onAction={isBendahara ? handleOpenCreate : undefined}
          />
        ) : (
          kegiatanList.map((k) => {
            const primaryAction = getPrimaryAction(k.status, k.id);

            return (
              <div
                key={k.id}
                className="flex flex-col justify-between gap-4 rounded-[8px] border border-border-subtle bg-surface p-5 sm:flex-row sm:items-center"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <h2 className="break-words text-lg font-bold text-ink">{k.nama}</h2>
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-secondary">
                      <span
                        className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                          k.status === 'finalized'
                            ? 'bg-ok-text'
                            : k.status.includes('gate')
                              ? 'bg-danger'
                              : 'bg-teal'
                        }`}
                        aria-hidden="true"
                      />
                      <span>{statusKegiatanLabel(k.status)}</span>
                    </span>
                  </div>
                  <p className="mt-1 text-xs tabular-nums text-ink-muted">
                    Periode: {k.tanggal_mulai} s.d. {k.tanggal_selesai} • Pagu: {formatRupiah(k.pagu_dana)} • Kuota: {k.kuota_bukti} bukti
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <Link
                    to={primaryAction.to}
                    className="inline-flex min-h-[44px] items-center rounded-[6px] bg-teal px-4 text-sm font-bold text-white hover:bg-teal-deep"
                  >
                    {primaryAction.label}
                  </Link>
                  <Link
                    to={`/kegiatan/${k.id}/persiapan`}
                    className="inline-flex min-h-[44px] items-center rounded-[6px] border border-border-subtle px-3.5 text-sm font-semibold text-ink hover:bg-surface-subtle"
                  >
                    RAB &amp; Bukti
                  </Link>
                  <Link
                    to={`/kegiatan/${k.id}/audit`}
                    className="inline-flex min-h-[44px] items-center rounded-[6px] border border-border-subtle px-3.5 text-sm font-semibold text-ink hover:bg-surface-subtle"
                  >
                    Jejak Audit
                  </Link>
                </div>
              </div>
            );
          })
        )}
      </div>

      <Modal open={openCreate} title="Buat Kegiatan Baru" onClose={handleCloseCreate}>
        <form onSubmit={(e) => void handleCreate(e)} noValidate className="space-y-4">
          {formError && (
            <div role="alert" className="rounded-[6px] border border-danger/25 bg-danger-bg px-3.5 py-2.5 text-sm font-medium text-danger-text">
              {formError}
            </div>
          )}

          <div>
            <label htmlFor="keg-nama" className="block text-sm font-semibold text-ink">
              Nama kegiatan
            </label>
            <input
              id="keg-nama"
              required
              maxLength={200}
              value={nama}
              onChange={(e) => {
                setNama(e.target.value);
                if (formError) setFormError(null);
              }}
              placeholder="Contoh: Seminar Nasional Informatika 2027"
              className="mt-1 min-h-[44px] w-full rounded-[6px] border border-border-control px-3 text-sm text-ink"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="keg-mulai" className="block text-sm font-semibold text-ink">
                Tanggal mulai
              </label>
              <input
                id="keg-mulai"
                type="date"
                required
                value={mulai}
                onChange={(e) => {
                  setMulai(e.target.value);
                  if (formError) setFormError(null);
                }}
                className="mt-1 min-h-[44px] w-full rounded-[6px] border border-border-control px-3 text-sm tabular-nums text-ink"
              />
            </div>
            <div>
              <label htmlFor="keg-selesai" className="block text-sm font-semibold text-ink">
                Tanggal selesai
              </label>
              <input
                id="keg-selesai"
                type="date"
                required
                value={selesai}
                onChange={(e) => {
                  setSelesai(e.target.value);
                  if (formError) setFormError(null);
                }}
                className="mt-1 min-h-[44px] w-full rounded-[6px] border border-border-control px-3 text-sm tabular-nums text-ink"
              />
            </div>
          </div>

          <div>
            <label htmlFor="keg-pagu" className="block text-sm font-semibold text-ink">
              Pagu dana diterima (Rupiah)
            </label>
            <input
              id="keg-pagu"
              type="number"
              min={1}
              required
              value={pagu}
              onChange={(e) => {
                setPagu(e.target.value);
                if (formError) setFormError(null);
              }}
              placeholder="Contoh: 3500000"
              className="mt-1 min-h-[44px] w-full rounded-[6px] border border-border-control px-3 text-sm tabular-nums text-ink"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="keg-ketua" className="block text-xs font-semibold text-ink">
                Nama Ketua
              </label>
              <input
                id="keg-ketua"
                maxLength={200}
                value={ketua}
                onChange={(e) => setKetua(e.target.value)}
                placeholder="Opsional, nama ketua pelaksana"
                className="mt-1 min-h-[44px] w-full rounded-[6px] border border-border-control px-2.5 text-sm text-ink"
              />
            </div>
            <div>
              <label htmlFor="keg-bendahara" className="block text-xs font-semibold text-ink">
                Nama Bendahara
              </label>
              <input
                id="keg-bendahara"
                maxLength={200}
                value={bendahara}
                onChange={(e) => setBendahara(e.target.value)}
                placeholder="Nama bendahara kegiatan"
                className="mt-1 min-h-[44px] w-full rounded-[6px] border border-border-control px-2.5 text-sm text-ink"
              />
            </div>
            <div>
              <label htmlFor="keg-pembina" className="block text-xs font-semibold text-ink">
                Nama Pembina
              </label>
              <input
                id="keg-pembina"
                maxLength={200}
                value={pembina}
                onChange={(e) => setPembina(e.target.value)}
                placeholder="Opsional, nama pembina"
                className="mt-1 min-h-[44px] w-full rounded-[6px] border border-border-control px-2.5 text-sm text-ink"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={submitting}
              onClick={handleCloseCreate}
              className="min-h-[44px] rounded-[6px] border border-border-subtle px-4 text-sm font-semibold text-ink hover:bg-surface-subtle disabled:opacity-60"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[44px] rounded-[6px] bg-teal px-5 text-sm font-bold text-white hover:bg-teal-deep disabled:opacity-60"
            >
              {submitting ? 'Menyimpan...' : 'Simpan Kegiatan'}
            </button>
          </div>
        </form>
      </Modal>
    </WorkspaceShell>
  );
};
