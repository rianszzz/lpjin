import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { WorkspaceShell } from '../app/WorkspaceShell';
import { useAppStore } from '../features/demo/demoStore';
import { formatRupiah } from '../lib/format';
import { safeImageUrl, validateSafeText } from '../lib/sanitize';
import { Modal, StatePanel, StatusBadge } from '../components/Primitives';
import { IconAlert, IconRotate } from '../components/Icons';
import { useToast } from '../components/Toast';
import type { KategoriBelanja, Transaksi } from '../lib/types';

function formatConfidencePercent(value: number): string {
  return `${Math.round(value * 100)}%`;
}

function gate1StatusLabel(tx: Transaksi): string {
  if (tx.status_gerbang_1 === 'disetujui') return 'Disetujui';
  if (tx.status_gerbang_1 === 'dikoreksi') return 'Dikoreksi';
  if (tx.status_gerbang_1 === 'ditolak') return 'Ditolak';
  if (tx.confidence.total_nominal < 0.8) {
    return `Perlu dicek (${formatConfidencePercent(tx.confidence.total_nominal)})`;
  }
  return 'Menunggu';
}

export const Gerbang1Page: React.FC = () => {
  const { id } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const {
    session,
    kegiatanList,
    buktiList,
    transaksiList,
    detailLoading,
    detailError,
    loadKegiatanDetail,
    getBuktiSignedUrl,
    updateTransaksi,
    splitTransaksi,
    createManualTransaksi,
    approveCleanBatchGate1,
    approveGate1AndAnalyze,
  } = useAppStore();

  useEffect(() => {
    if (id) {
      void loadKegiatanDetail(id);
    }
  }, [id, loadKegiatanDetail]);

  const activeKegiatan = kegiatanList.find((k) => k.id === id) || kegiatanList[0];
  const isBendahara = session?.peran === 'bendahara';
  const isFinal = activeKegiatan?.status === 'finalized';

  const failedBukti = useMemo(
    () => buktiList.filter((b) => b.status_ekstraksi === 'failed' && !transaksiList.some((t) => t.bukti_id === b.id)),
    [buktiList, transaksiList],
  );

  const requestedBukti = params.get('bukti');
  const requestedManual = params.get('manual');
  const defaultSelectedId = useMemo(() => {
    if (requestedManual) {
      const fb = failedBukti.find((b) => b.kode_bukti === requestedManual);
      if (fb) return `manual:${fb.id}`;
    }
    if (requestedBukti) {
      const match = transaksiList.find((t) => t.kode_bukti === requestedBukti);
      if (match) return match.id;
    }
    if (transaksiList.length > 0) {
      return transaksiList.find((t) => t.selisih_aritmetika)?.id || transaksiList[0].id;
    }
    if (failedBukti.length > 0) {
      return `manual:${failedBukti[0].id}`;
    }
    return '';
  }, [requestedBukti, requestedManual, transaksiList, failedBukti]);

  const [selectedId, setSelectedId] = useState<string>(defaultSelectedId);
  const [mobilePane, setMobilePane] = useState<'foto' | 'form'>('form');
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [gateError, setGateError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Sync default selection once live data finishes loading
  useEffect(() => {
    if (!selectedId && defaultSelectedId) {
      setSelectedId(defaultSelectedId);
    }
  }, [selectedId, defaultSelectedId]);

  // Split modal state
  const [openSplit, setOpenSplit] = useState(false);
  const [splitA, setSplitA] = useState({ uraian: '', nominal: '', kategori: 'perlengkapan' as KategoriBelanja });
  const [splitB, setSplitB] = useState({ uraian: '', nominal: '', kategori: 'operasional' as KategoriBelanja });
  const [splitErr, setSplitErr] = useState<string | null>(null);

  // Manual entry form state
  const [manualForm, setManualForm] = useState({
    tanggal_transaksi: activeKegiatan?.tanggal_mulai || '',
    nama_merchant: '',
    uraian: '',
    total_nominal: '',
    kategori: 'transportasi' as KategoriBelanja,
  });
  const [manualErr, setManualErr] = useState<string | null>(null);

  const isManualSelection = selectedId.startsWith('manual:');
  const activeFailedBukti = isManualSelection
    ? failedBukti.find((b) => `manual:${b.id}` === selectedId)
    : undefined;
  const activeTx = !isManualSelection
    ? transaksiList.find((t) => t.id === selectedId) || transaksiList[0]
    : undefined;
  const activeBukti = activeFailedBukti || buktiList.find((b) => b.id === activeTx?.bukti_id);

  // Ambil signed URL dari backend untuk pratinjau foto nota jika belum ada preview_url
  useEffect(() => {
    if (!activeBukti || activeBukti.preview_url || !activeKegiatan?.id) return;
    if (activeBukti.mime_type === 'application/pdf') return;
    void getBuktiSignedUrl(activeBukti.id, activeKegiatan.id).catch(() => {});
  }, [activeBukti?.id, activeBukti?.preview_url, activeBukti?.mime_type, activeKegiatan?.id, getBuktiSignedUrl]);

  const safePreviewSrc = safeImageUrl(activeBukti?.preview_url);

  const [draftTanggal, setDraftTanggal] = useState<string>('');
  const [draftMerchant, setDraftMerchant] = useState<string>('');
  const [draftUraian, setDraftUraian] = useState<string>('');
  const [draftNominal, setDraftNominal] = useState<string>('');

  useEffect(() => {
    if (activeTx) {
      setDraftTanggal(activeTx.tanggal_transaksi || '');
      setDraftMerchant(activeTx.nama_merchant || '');
      setDraftUraian(activeTx.uraian || '');
      setDraftNominal(String(activeTx.total_nominal));
    } else {
      setDraftTanggal('');
      setDraftMerchant('');
      setDraftUraian('');
      setDraftNominal('');
    }
    setFormError(null);
  }, [activeTx?.id]);

  useEffect(() => {
    if (activeFailedBukti) {
      setManualForm({
        tanggal_transaksi: activeKegiatan?.tanggal_mulai || '',
        nama_merchant: '',
        uraian: '',
        total_nominal: '',
        kategori: 'transportasi',
      });
      setManualErr(null);
    }
  }, [activeFailedBukti?.id, activeKegiatan?.tanggal_mulai]);

  const selectItem = (nextId: string) => {
    setSelectedId(nextId);
    setZoom(1);
    setRotation(0);
    setGateError(null);
    setFormError(null);
    setManualErr(null);
  };

  const openSplitModal = () => {
    setSplitErr(null);
    if (activeTx && activeTx.line_items.length >= 2) {
      const first = activeTx.line_items[0];
      const rest = activeTx.line_items.slice(1);
      const restLabel = rest.map((it) => it.nama).join(', ');
      const restTotal = rest.reduce((acc, it) => acc + it.subtotal, 0);
      setSplitA({
        uraian: first.nama,
        nominal: String(first.subtotal),
        kategori: activeTx.kategori,
      });
      setSplitB({
        uraian: restLabel,
        nominal: String(restTotal),
        kategori: activeTx.kategori,
      });
    } else {
      setSplitA({ uraian: '', nominal: '', kategori: activeTx?.kategori || 'perlengkapan' });
      setSplitB({ uraian: '', nominal: '', kategori: 'operasional' });
    }
    setOpenSplit(true);
  };

  const pendingCount =
    transaksiList.filter((t) => t.status_gerbang_1 === 'menunggu').length + failedBukti.length;
  const cleanEligibleCount = transaksiList.filter((t) => {
    const minC = Math.min(
      t.confidence.tanggal_transaksi,
      t.confidence.nama_merchant,
      t.confidence.total_nominal,
      t.confidence.daftar_item,
    );
    return t.status_gerbang_1 === 'menunggu' && minC >= 0.9 && !t.selisih_aritmetika && !t.is_duplikat_hash;
  }).length;

  const expectedItemSum = activeTx
    ? activeTx.line_items.reduce((acc, it) => acc + it.subtotal, 0) + activeTx.pajak + activeTx.biaya_admin - activeTx.diskon
    : 0;

  const hasAnyItem = Boolean(activeTx || activeFailedBukti);

  if (detailLoading && !hasAnyItem) {
    return (
      <WorkspaceShell pageTitle="Gerbang 1: Ekstraksi Nota">
        <StatePanel
          kind="loading"
          title="Memuat hasil ekstraksi"
          description="Mengambil daftar bukti dan transaksi hasil pembacaan nota."
        />
      </WorkspaceShell>
    );
  }

  if (detailError && !hasAnyItem) {
    return (
      <WorkspaceShell pageTitle="Gerbang 1: Ekstraksi Nota">
        <StatePanel
          kind="error"
          title="Gagal memuat data Gerbang 1"
          description={detailError}
          actionLabel="Coba lagi"
          onAction={() => id && void loadKegiatanDetail(id, true)}
        />
      </WorkspaceShell>
    );
  }

  return (
    <WorkspaceShell pageTitle="Gerbang 1: Ekstraksi Nota">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-ink">Gerbang 1: Ekstraksi Nota</h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Bandingkan hasil bacaan dengan foto nota asli. Kolom dengan keyakinan di bawah 80% atau selisih hitung disorot kuning.
          </p>
        </div>
        {hasAnyItem && (
          <div className="flex flex-wrap gap-2">
            {transaksiList.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => selectItem(t.id)}
                className={`min-h-[44px] rounded-[6px] border px-3 text-xs font-bold tabular-nums transition-colors ${
                  activeTx?.id === t.id
                    ? 'border-teal bg-teal text-white'
                    : t.selisih_aritmetika
                      ? 'border-amber bg-amber-tint text-amber-text'
                      : t.status_gerbang_1 === 'menunggu'
                        ? 'border-border-subtle bg-surface text-ink hover:bg-surface-subtle'
                        : t.status_gerbang_1 === 'ditolak'
                          ? 'border-danger/30 bg-danger-bg text-danger-text'
                          : 'border-ok-text/20 bg-ok-bg text-ok-text'
                }`}
              >
                {t.kode_bukti}
              </button>
            ))}
            {failedBukti.map((fb) => (
              <button
                key={fb.id}
                type="button"
                onClick={() => selectItem(`manual:${fb.id}`)}
                className={`min-h-[44px] rounded-[6px] border px-3 text-xs font-bold tabular-nums transition-colors ${
                  selectedId === `manual:${fb.id}`
                    ? 'border-danger bg-danger text-white'
                    : 'border-danger/30 bg-danger-bg text-danger-text hover:bg-danger/10'
                }`}
              >
                {fb.kode_bukti} (Manual)
              </button>
            ))}
          </div>
        )}
      </div>

      {!hasAnyItem ? (
        <div className="mt-6">
          <StatePanel
            kind="empty"
            title="Belum ada bukti untuk ditinjau"
            description="Unggah foto nota dan jalankan pembacaan di tahap Persiapan & Bukti terlebih dahulu."
            actionLabel="Buka Persiapan & Bukti"
            onAction={() => activeKegiatan && navigate(`/kegiatan/${activeKegiatan.id}/persiapan`)}
          />
        </div>
      ) : (
        <>
          {/* Tab mobile (< 1024px) */}
          <div className="mt-4 flex gap-2 lg:hidden">
            <button
              type="button"
              onClick={() => setMobilePane('foto')}
              className={`min-h-[44px] flex-1 rounded-[6px] text-sm font-bold ${
                mobilePane === 'foto' ? 'bg-teal text-white' : 'border border-border-subtle bg-surface text-ink'
              }`}
            >
              Foto Nota
            </button>
            <button
              type="button"
              onClick={() => setMobilePane('form')}
              className={`min-h-[44px] flex-1 rounded-[6px] text-sm font-bold ${
                mobilePane === 'form' ? 'bg-teal text-white' : 'border border-border-subtle bg-surface text-ink'
              }`}
            >
              Form Data
            </button>
          </div>

          {/* Panel terbelah desktop */}
          <div className="mt-5 grid gap-5 lg:grid-cols-12">
            {/* PANEL KIRI: VIEWER FOTO NOTA */}
            <section
              className={`rounded-[8px] border border-border-subtle bg-surface p-4 lg:col-span-5 ${
                mobilePane === 'foto' ? 'block' : 'hidden lg:block'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle pb-3">
                <div className="min-w-0">
                  <span className="text-sm font-bold text-ink tabular-nums">{activeBukti?.kode_bukti || '-'}</span>
                  <p className="truncate text-xs text-ink-muted">{activeBukti?.nama_file_asli}</p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.max(0.75, Number((z - 0.25).toFixed(2))))}
                    className="min-h-[44px] rounded-[6px] border border-border-subtle px-2.5 text-xs font-bold text-ink hover:bg-surface-subtle"
                  >
                    Perkecil
                  </button>
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.min(2, Number((z + 0.25).toFixed(2))))}
                    className="min-h-[44px] rounded-[6px] border border-border-subtle px-2.5 text-xs font-bold text-ink hover:bg-surface-subtle"
                  >
                    Perbesar
                  </button>
                  <button
                    type="button"
                    onClick={() => setRotation((r) => (r + 90) % 360)}
                    className="inline-flex min-h-[44px] items-center gap-1 rounded-[6px] border border-border-subtle px-2.5 text-xs font-bold text-ink hover:bg-surface-subtle"
                  >
                    <IconRotate className="h-3.5 w-3.5" />
                    <span>Putar 90°</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setZoom(1);
                      setRotation(0);
                    }}
                    className="min-h-[44px] rounded-[6px] border border-border-subtle px-2.5 text-xs font-semibold text-ink-secondary hover:bg-surface-subtle"
                  >
                    Reset
                  </button>
                </div>
              </div>

              {activeBukti?.kualitas_peringatan && (
                <div className="mt-3 rounded-[6px] border border-amber/25 bg-amber-tint px-3 py-2 text-xs font-semibold text-amber-text">
                  Peringatan kualitas: {activeBukti.kualitas_peringatan}
                </div>
              )}

              <div className="mt-3 h-[min(380px,55dvh)] overflow-auto rounded-[8px] border border-border-subtle bg-surface-subtle p-6">
                <div
                  className={`min-h-full min-w-fit ${
                    zoom > 1 ? 'inline-block' : 'flex items-center justify-center'
                  }`}
                >
                  {safePreviewSrc ? (
                    <img
                      src={safePreviewSrc}
                      alt={`Foto bukti ${activeBukti?.kode_bukti || ''}`}
                      loading="lazy"
                      decoding="async"
                      style={{
                        transform: `scale(${zoom}) rotate(${rotation}deg)`,
                        transformOrigin: zoom > 1 ? 'top left' : 'center center',
                      }}
                      className="max-h-[340px] rounded-[6px] object-contain transition-transform"
                    />
                  ) : (
                    <div
                      style={{
                        transform: `scale(${zoom}) rotate(${rotation}deg)`,
                        transformOrigin: zoom > 1 ? 'top left' : 'center center',
                      }}
                      className="w-[280px] rounded-[8px] border border-border-control/40 bg-white p-5 text-xs text-ink transition-transform"
                    >
                      <div className="border-b border-dashed border-border-subtle pb-2 text-center">
                        <div className="text-sm font-bold text-ink">{activeTx?.nama_merchant || 'Kwitansi Panitia'}</div>
                        <div className="mt-0.5 text-xs text-ink-muted tabular-nums">No. Bukti: {activeBukti?.kode_bukti}</div>
                        <div className="text-xs text-ink-muted tabular-nums">Tanggal: {activeTx?.tanggal_transaksi || 'Tidak terbaca'}</div>
                      </div>
                      <div className="my-3 space-y-1.5 border-b border-dashed border-border-subtle pb-3">
                        {activeTx ? (
                          activeTx.line_items.map((it, idx) => (
                            <div key={idx} className="flex justify-between gap-2">
                              <span>
                                {it.nama} ({it.qty} {it.satuan})
                              </span>
                              <span className="shrink-0 tabular-nums">{formatRupiah(it.subtotal)}</span>
                            </div>
                          ))
                        ) : (
                          <p className="text-center text-danger-text">Pratinjau gambar tidak tersedia. Silakan isi data secara manual.</p>
                        )}
                      </div>
                      {activeTx && (
                        <div className="flex justify-between text-sm font-bold">
                          <span>Total Nota</span>
                          <span className="tabular-nums">{formatRupiah(expectedItemSum)}</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </section>

            {/* PANEL KANAN: FORM EKSTRAKSI ATAU ISI MANUAL */}
            <section
              className={`rounded-[8px] border border-border-subtle bg-surface p-5 lg:col-span-7 ${
                mobilePane === 'form' ? 'block' : 'hidden lg:block'
              }`}
            >
              {activeFailedBukti ? (
                <div>
                  <StatusBadge tone="danger" label="Pembacaan otomatis gagal" icon="alert" />
                  <h2 className="mt-3 text-xl font-bold text-ink">Isi Manual: {activeFailedBukti.kode_bukti}</h2>
                  <p className="mt-1 text-sm text-ink-secondary">
                    Angka pada {activeFailedBukti.nama_file_asli} tidak terbaca otomatis. Anda tetap dapat mengisi data transaksi secara manual.
                  </p>

                  {manualErr && (
                    <p role="alert" className="mt-3 rounded-[6px] border border-danger/25 bg-danger-bg px-3 py-2 text-xs font-semibold text-danger-text">
                      {manualErr}
                    </p>
                  )}

                  <form
                    noValidate
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (busy || !activeKegiatan) return;
                      const nominalVal = Number(manualForm.total_nominal);
                      if (!manualForm.tanggal_transaksi) {
                        const msg = 'Tanggal transaksi wajib diisi.';
                        setManualErr(msg);
                        toast.error(msg);
                        return;
                      }
                      const vMerchant = validateSafeText(manualForm.nama_merchant, 'Nama toko / penerima', {
                        required: true,
                        maxLen: 200,
                      });
                      if (!vMerchant.ok) {
                        setManualErr(vMerchant.error);
                        toast.error(vMerchant.error);
                        return;
                      }
                      const vUraian = validateSafeText(manualForm.uraian, 'Uraian belanja', {
                        required: true,
                        maxLen: 500,
                      });
                      if (!vUraian.ok) {
                        setManualErr(vUraian.error);
                        toast.error(vUraian.error);
                        return;
                      }
                      if (!Number.isFinite(nominalVal) || nominalVal <= 0) {
                        const msg = 'Total nominal harus lebih dari Rp0.';
                        setManualErr(msg);
                        toast.error(msg);
                        return;
                      }

                      setBusy(true);
                      try {
                        const newTxId = await createManualTransaksi(
                          activeFailedBukti.id,
                          {
                            tanggal_transaksi: manualForm.tanggal_transaksi,
                            nama_merchant: vMerchant.value,
                            uraian: vUraian.value,
                            total_nominal: Math.round(nominalVal),
                            kategori: manualForm.kategori,
                          },
                          activeKegiatan.id,
                        );
                        if (!newTxId) {
                          const msg = 'Gagal menyimpan transaksi manual. Silakan coba lagi.';
                          setManualErr(msg);
                          toast.error(msg);
                          return;
                        }
                        setManualErr(null);
                        selectItem(newTxId);
                        toast.success('Data nota manual disimpan.');
                      } catch (err) {
                        const msg = err instanceof Error && err.message ? err.message : 'Gagal menyimpan transaksi manual.';
                        setManualErr(msg);
                        toast.error(msg);
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="mt-5 space-y-4"
                  >
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label htmlFor="manual-tanggal" className="block text-xs font-bold text-ink">
                          Tanggal transaksi
                        </label>
                        <input
                          id="manual-tanggal"
                          type="date"
                          required
                          disabled={!isBendahara || isFinal}
                          value={manualForm.tanggal_transaksi}
                          onChange={(e) => setManualForm({ ...manualForm, tanggal_transaksi: e.target.value })}
                          className="mt-1 min-h-[44px] w-full rounded-[6px] border border-border-control bg-surface px-3 text-sm tabular-nums"
                        />
                      </div>
                      <div>
                        <label htmlFor="manual-merchant" className="block text-xs font-bold text-ink">
                          Nama toko / penerima
                        </label>
                        <input
                          id="manual-merchant"
                          required
                          maxLength={200}
                          disabled={!isBendahara || isFinal}
                          value={manualForm.nama_merchant}
                          onChange={(e) => setManualForm({ ...manualForm, nama_merchant: e.target.value })}
                          placeholder="Contoh: Ojek Logistik Kampus"
                          className="mt-1 min-h-[44px] w-full rounded-[6px] border border-border-control bg-surface px-3 text-sm"
                        />
                      </div>
                    </div>
                    <div>
                      <label htmlFor="manual-uraian" className="block text-xs font-bold text-ink">
                        Uraian belanja
                      </label>
                      <input
                        id="manual-uraian"
                        required
                        maxLength={500}
                        disabled={!isBendahara || isFinal}
                        value={manualForm.uraian}
                        onChange={(e) => setManualForm({ ...manualForm, uraian: e.target.value })}
                        placeholder="Contoh: Transportasi pengantaran konsumsi"
                        className="mt-1 min-h-[44px] w-full rounded-[6px] border border-border-control bg-surface px-3 text-sm"
                      />
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label htmlFor="manual-nominal" className="block text-xs font-bold text-ink">
                          Total nominal (Rupiah)
                        </label>
                        <input
                          id="manual-nominal"
                          type="number"
                          min={1}
                          required
                          disabled={!isBendahara || isFinal}
                          value={manualForm.total_nominal}
                          onChange={(e) => setManualForm({ ...manualForm, total_nominal: e.target.value })}
                          placeholder="Nominal (Rp)"
                          className="mt-1 min-h-[44px] w-full rounded-[6px] border border-border-control bg-surface px-3 text-sm tabular-nums"
                        />
                      </div>
                      <div>
                        <label htmlFor="manual-kategori" className="block text-xs font-bold text-ink">
                          Kategori belanja
                        </label>
                        <select
                          id="manual-kategori"
                          disabled={!isBendahara || isFinal}
                          value={manualForm.kategori}
                          onChange={(e) => setManualForm({ ...manualForm, kategori: e.target.value as KategoriBelanja })}
                          className="mt-1 min-h-[44px] w-full rounded-[6px] border border-border-control bg-surface px-3 text-sm"
                        >
                          <option value="transportasi">Transportasi</option>
                          <option value="konsumsi">Konsumsi</option>
                          <option value="perlengkapan">Perlengkapan</option>
                          <option value="publikasi">Publikasi</option>
                          <option value="operasional">Operasional</option>
                          <option value="lainnya">Lainnya</option>
                        </select>
                      </div>
                    </div>
                    <button
                      type="submit"
                      disabled={!isBendahara || isFinal || busy}
                      className="min-h-[44px] rounded-[6px] bg-teal px-5 text-sm font-bold text-white hover:bg-teal-deep disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {busy ? 'Menyimpan...' : 'Simpan Transaksi Manual'}
                    </button>
                  </form>
                </div>
              ) : activeTx ? (
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-xl font-bold text-ink">Hasil Ekstraksi: {activeTx.kode_bukti}</h2>
                    <StatusBadge
                      tone={
                        activeTx.status_gerbang_1 === 'disetujui' || activeTx.status_gerbang_1 === 'dikoreksi'
                          ? 'ok'
                          : activeTx.status_gerbang_1 === 'ditolak'
                            ? 'danger'
                            : activeTx.selisih_aritmetika || activeTx.confidence.total_nominal < 0.8
                              ? 'amber'
                              : 'info'
                      }
                      label={gate1StatusLabel(activeTx)}
                      icon={
                        activeTx.selisih_aritmetika || activeTx.status_gerbang_1 === 'ditolak'
                          ? 'alert'
                          : activeTx.status_gerbang_1 === 'menunggu'
                            ? 'none'
                            : 'ok'
                      }
                    />
                  </div>

                  {activeTx.selisih_aritmetika && (
                    <div className="mt-4 flex flex-col justify-between gap-3 rounded-[8px] border border-amber/30 bg-amber-tint p-4 text-sm text-amber-text sm:flex-row sm:items-center">
                      <div className="flex items-start gap-2.5">
                        <IconAlert className="mt-0.5 h-4 w-4 shrink-0" />
                        <div>
                          <p className="font-bold">
                            Selisih hitung terdeteksi ({formatRupiah(Math.abs(activeTx.total_nominal - expectedItemSum))})
                          </p>
                          <p className="text-xs">
                            Nominal terbaca {formatRupiah(activeTx.total_nominal)}, sedangkan jumlah rincian barang {formatRupiah(expectedItemSum)}.
                          </p>
                        </div>
                      </div>
                      {isBendahara && !isFinal && (
                        <button
                          type="button"
                          onClick={() => {
                            setDraftNominal(String(expectedItemSum));
                            toast.success(`Nominal disesuaikan menjadi ${formatRupiah(expectedItemSum)}.`);
                          }}
                          className="min-h-[44px] shrink-0 rounded-[6px] bg-amber px-3.5 text-xs font-bold text-white hover:bg-amber-text"
                        >
                          Gunakan {formatRupiah(expectedItemSum)}
                        </button>
                      )}
                    </div>
                  )}

                  {formError && (
                    <p role="alert" className="mt-4 rounded-[6px] border border-danger/25 bg-danger-bg px-3 py-2 text-xs font-semibold text-danger-text">
                      {formError}
                    </p>
                  )}

                  <div className="mt-5 grid gap-4 sm:grid-cols-2">
                    <div>
                      <div className="flex items-center justify-between text-xs">
                        <label htmlFor="tx-tanggal" className="font-bold text-ink">
                          Tanggal transaksi
                        </label>
                        <span className="text-ink-muted tabular-nums">
                          Keyakinan {formatConfidencePercent(activeTx.confidence.tanggal_transaksi)}
                        </span>
                      </div>
                      <input
                        id="tx-tanggal"
                        type="date"
                        disabled={!isBendahara || isFinal}
                        value={draftTanggal}
                        onChange={(e) => setDraftTanggal(e.target.value)}
                        className="mt-1 min-h-[44px] w-full rounded-[6px] border border-border-control bg-surface px-3 text-sm tabular-nums"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-xs">
                        <label htmlFor="tx-merchant" className="font-bold text-ink">
                          Nama toko / penerima
                        </label>
                        <span className="text-ink-muted tabular-nums">
                          Keyakinan {formatConfidencePercent(activeTx.confidence.nama_merchant)}
                        </span>
                      </div>
                      <input
                        id="tx-merchant"
                        maxLength={200}
                        disabled={!isBendahara || isFinal}
                        value={draftMerchant}
                        onChange={(e) => setDraftMerchant(e.target.value)}
                        className="mt-1 min-h-[44px] w-full rounded-[6px] border border-border-control bg-surface px-3 text-sm"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <div className="flex items-center justify-between text-xs">
                        <label htmlFor="tx-nominal" className="font-bold text-ink">
                          Total nominal (Rupiah)
                        </label>
                        <span
                          className={`font-semibold tabular-nums ${
                            activeTx.confidence.total_nominal < 0.8 ? 'text-amber-text' : 'text-ink-muted'
                          }`}
                        >
                          {activeTx.confidence.total_nominal < 0.8
                            ? `Perlu dicek (${formatConfidencePercent(activeTx.confidence.total_nominal)})`
                            : `Keyakinan ${formatConfidencePercent(activeTx.confidence.total_nominal)}`}
                        </span>
                      </div>
                      <input
                        id="tx-nominal"
                        type="number"
                        min={0}
                        disabled={!isBendahara || isFinal}
                        value={draftNominal}
                        onChange={(e) => setDraftNominal(e.target.value)}
                        className={`mt-1 min-h-[44px] w-full rounded-[6px] border px-3 text-base font-bold tabular-nums ${
                          activeTx.confidence.total_nominal < 0.8
                            ? 'border-amber bg-amber-tint/60 text-amber-text'
                            : 'border-border-control bg-surface text-ink'
                        }`}
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label htmlFor="tx-uraian" className="block text-xs font-bold text-ink">
                        Uraian transaksi
                      </label>
                      <input
                        id="tx-uraian"
                        maxLength={500}
                        disabled={!isBendahara || isFinal}
                        value={draftUraian}
                        onChange={(e) => setDraftUraian(e.target.value)}
                        className="mt-1 min-h-[44px] w-full rounded-[6px] border border-border-control bg-surface px-3 text-sm"
                      />
                    </div>
                  </div>

                  {/* Tabel rincian barang */}
                  <div className="mt-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-ink">Rincian barang pada nota</h3>
                      {isBendahara && !isFinal && (
                        <button
                          type="button"
                          onClick={openSplitModal}
                          className="inline-flex min-h-[44px] items-center rounded-[6px] border border-teal/30 px-3 text-xs font-bold text-teal hover:bg-teal-tint"
                        >
                          Pisah transaksi
                        </button>
                      )}
                    </div>
                    <div className="mt-2 overflow-x-auto rounded-[8px] border border-border-subtle">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-surface-subtle text-ink-secondary">
                          <tr>
                            <th className="px-3 py-2.5 font-semibold">Barang</th>
                            <th className="px-3 py-2.5 text-right font-semibold">Jumlah</th>
                            <th className="px-3 py-2.5 text-right font-semibold">Harga</th>
                            <th className="px-3 py-2.5 text-right font-semibold">Subtotal</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border-subtle/70">
                          {activeTx.line_items.map((it, idx) => (
                            <tr key={idx}>
                              <td className="px-3 py-2.5 font-medium text-ink">{it.nama}</td>
                              <td className="px-3 py-2.5 text-right tabular-nums">
                                {it.qty} {it.satuan}
                              </td>
                              <td className="px-3 py-2.5 text-right tabular-nums">{formatRupiah(it.harga_satuan)}</td>
                              <td className="px-3 py-2.5 text-right font-bold tabular-nums">{formatRupiah(it.subtotal)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {isBendahara && !isFinal && (
                    <div className="mt-6 flex flex-wrap items-center justify-end gap-2.5 border-t border-border-subtle pt-4">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          if (!activeKegiatan) return;
                          setBusy(true);
                          try {
                            await updateTransaksi(activeTx.id, { status_gerbang_1: 'ditolak' }, activeKegiatan.id);
                            toast.success(`${activeTx.kode_bukti} ditandai ditolak.`);
                          } catch (err) {
                            toast.error(err instanceof Error && err.message ? err.message : 'Gagal memperbarui transaksi.');
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="min-h-[44px] rounded-[6px] border border-danger/40 px-4 text-sm font-bold text-danger-text hover:bg-danger-bg disabled:opacity-60"
                      >
                        Tolak Bukti
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          if (!activeKegiatan) return;
                          const vMerchant = validateSafeText(draftMerchant, 'Nama toko / penerima', { maxLen: 200 });
                          if (!vMerchant.ok) {
                            setFormError(vMerchant.error);
                            toast.error(vMerchant.error);
                            return;
                          }
                          const vUraian = validateSafeText(draftUraian, 'Uraian transaksi', {
                            required: true,
                            maxLen: 500,
                          });
                          if (!vUraian.ok) {
                            setFormError(vUraian.error);
                            toast.error(vUraian.error);
                            return;
                          }
                          const parsedNom = Number(draftNominal);
                          if (!Number.isFinite(parsedNom) || parsedNom <= 0) {
                            const msg = 'Total nominal harus lebih dari Rp0.';
                            setFormError(msg);
                            toast.error(msg);
                            return;
                          }
                          const nextNom = Math.round(parsedNom);
                          const isEdited =
                            nextNom !== activeTx.total_nominal ||
                            vMerchant.value !== (activeTx.nama_merchant || '') ||
                            draftTanggal !== (activeTx.tanggal_transaksi || '') ||
                            vUraian.value !== activeTx.uraian;

                          setBusy(true);
                          try {
                            await updateTransaksi(
                              activeTx.id,
                              {
                                tanggal_transaksi: draftTanggal,
                                nama_merchant: vMerchant.value,
                                uraian: vUraian.value,
                                total_nominal: nextNom,
                                status_gerbang_1: isEdited ? 'dikoreksi' : 'disetujui',
                              },
                              activeKegiatan.id,
                            );
                            setFormError(null);
                            setDraftNominal(String(nextNom));
                            toast.success(
                              isEdited
                                ? `Koreksi ${activeTx.kode_bukti} berhasil disimpan.`
                                : `${activeTx.kode_bukti} berhasil disetujui.`,
                            );
                          } catch (err) {
                            const msg = err instanceof Error && err.message ? err.message : 'Gagal menyimpan koreksi.';
                            setFormError(msg);
                            toast.error(msg);
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="min-h-[44px] rounded-[6px] bg-teal px-5 text-sm font-bold text-white hover:bg-teal-deep disabled:opacity-60"
                      >
                        {busy ? 'Menyimpan...' : 'Simpan Koreksi & Setujui'}
                      </button>
                    </div>
                  )}
                </div>
              ) : null}
            </section>
          </div>

          {gateError && (
            <p role="alert" className="mt-4 rounded-[6px] border border-danger/25 bg-danger-bg px-4 py-2.5 text-sm font-semibold text-danger-text">
              {gateError}
            </p>
          )}

          {/* Bilah Aksi Gerbang 1 */}
          <div className="lpj-sticky-bar mt-6 flex flex-col justify-between gap-3 rounded-[8px] border border-border-subtle bg-surface p-4 sm:flex-row sm:items-center md:sticky md:bottom-3 md:z-20">
            <div className="text-sm font-semibold text-ink">
              {pendingCount > 0 ? (
                <span>
                  <span className="font-bold text-amber-text tabular-nums">{pendingCount} bukti</span> masih menunggu tinjauan Gerbang 1.
                </span>
              ) : (
                <span className="text-ok-text">Semua bukti Gerbang 1 sudah diputuskan. Siap lanjut ke analisis RAB.</span>
              )}
            </div>
            <div className="flex flex-wrap gap-2.5">
              {isBendahara && !isFinal && cleanEligibleCount > 0 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    if (!activeKegiatan) return;
                    setBusy(true);
                    try {
                      const n = await approveCleanBatchGate1(activeKegiatan.id);
                      toast.success(`${n} transaksi bersih (keyakinan minimal 90%) disetujui sekaligus.`);
                    } catch (err) {
                      toast.error(err instanceof Error && err.message ? err.message : 'Gagal menyetujui transaksi massal.');
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="min-h-[44px] rounded-[6px] border border-teal bg-teal-tint px-4 text-sm font-bold text-teal-deep hover:bg-teal hover:text-white disabled:opacity-60"
                >
                  Setujui Transaksi Bersih ({cleanEligibleCount})
                </button>
              )}
              <button
                type="button"
                disabled={!isBendahara || isFinal || busy || !activeKegiatan}
                onClick={async () => {
                  if (!activeKegiatan) return;
                  setBusy(true);
                  try {
                    const err = await approveGate1AndAnalyze(activeKegiatan.id);
                    if (err) {
                      setGateError(err);
                      toast.error(err);
                    } else {
                      setGateError(null);
                      toast.success('Gerbang 1 disetujui. Analisis RAB dan kepatuhan selesai dijalankan.');
                      navigate(`/kegiatan/${activeKegiatan.id}/gerbang-2`);
                    }
                  } finally {
                    setBusy(false);
                  }
                }}
                className="min-h-[44px] rounded-[6px] bg-teal px-5 text-sm font-bold text-white hover:bg-teal-deep disabled:cursor-not-allowed disabled:opacity-50"
              >
                {busy ? 'Memproses...' : 'Setujui Gerbang 1 & Analisis RAB'}
              </button>
            </div>
          </div>
        </>
      )}

      {/* Modal Pisah Transaksi */}
      <Modal open={openSplit} title={`Pisah Transaksi ${activeTx?.kode_bukti || ''}`} onClose={() => !busy && setOpenSplit(false)}>
        <p className="text-sm text-ink-secondary">
          Pecah 1 nota dengan beberapa barang ke beberapa Pos RAB. Total gabungan pecahan tidak boleh melebihi{' '}
          <span className="font-semibold text-ink tabular-nums">{formatRupiah(activeTx?.total_nominal || 0)}</span>.
        </p>
        {splitErr && (
          <p role="alert" className="mt-3 rounded-[6px] border border-danger/25 bg-danger-bg p-2.5 text-xs font-semibold text-danger-text">
            {splitErr}
          </p>
        )}
        <div className="mt-4 space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="split-a-uraian" className="block text-xs font-bold text-ink">
                Uraian pecahan 1
              </label>
              <input
                id="split-a-uraian"
                maxLength={500}
                value={splitA.uraian}
                onChange={(e) => setSplitA({ ...splitA, uraian: e.target.value })}
                placeholder="Contoh: Kertas HVS dan map"
                className="mt-1 min-h-[44px] w-full rounded-[6px] border border-border-control bg-surface px-3 text-sm"
              />
            </div>
            <div>
              <label htmlFor="split-a-nominal" className="block text-xs font-bold text-ink">
                Nominal pecahan 1
              </label>
              <input
                id="split-a-nominal"
                type="number"
                min={1}
                value={splitA.nominal}
                onChange={(e) => setSplitA({ ...splitA, nominal: e.target.value })}
                placeholder="Nominal (Rp)"
                className="mt-1 min-h-[44px] w-full rounded-[6px] border border-border-control bg-surface px-3 text-sm tabular-nums"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="split-b-uraian" className="block text-xs font-bold text-ink">
                Uraian pecahan 2
              </label>
              <input
                id="split-b-uraian"
                maxLength={500}
                value={splitB.uraian}
                onChange={(e) => setSplitB({ ...splitB, uraian: e.target.value })}
                placeholder="Contoh: Spidol dan perlengkapan acara"
                className="mt-1 min-h-[44px] w-full rounded-[6px] border border-border-control bg-surface px-3 text-sm"
              />
            </div>
            <div>
              <label htmlFor="split-b-nominal" className="block text-xs font-bold text-ink">
                Nominal pecahan 2
              </label>
              <input
                id="split-b-nominal"
                type="number"
                min={1}
                value={splitB.nominal}
                onChange={(e) => setSplitB({ ...splitB, nominal: e.target.value })}
                placeholder="Nominal (Rp)"
                className="mt-1 min-h-[44px] w-full rounded-[6px] border border-border-control bg-surface px-3 text-sm tabular-nums"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => setOpenSplit(false)}
              className="min-h-[44px] rounded-[6px] border border-border-subtle px-4 text-sm font-semibold text-ink hover:bg-surface-subtle disabled:opacity-60"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                if (!activeTx || !activeKegiatan) return;
                const vA = validateSafeText(splitA.uraian, 'Uraian pecahan 1', { required: true, maxLen: 500 });
                if (!vA.ok) {
                  setSplitErr(vA.error);
                  toast.error(vA.error);
                  return;
                }
                const vB = validateSafeText(splitB.uraian, 'Uraian pecahan 2', { required: true, maxLen: 500 });
                if (!vB.ok) {
                  setSplitErr(vB.error);
                  toast.error(vB.error);
                  return;
                }
                setBusy(true);
                try {
                  const result = await splitTransaksi(
                    activeTx.id,
                    [
                      { uraian: vA.value, total_nominal: parseInt(splitA.nominal, 10) || 0, kategori: splitA.kategori },
                      { uraian: vB.value, total_nominal: parseInt(splitB.nominal, 10) || 0, kategori: splitB.kategori },
                    ],
                    activeKegiatan.id,
                  );
                  if (result.error) {
                    setSplitErr(result.error);
                    toast.error(result.error);
                  } else {
                    setOpenSplit(false);
                    if (result.firstNewId) {
                      selectItem(result.firstNewId);
                    }
                    toast.success('Transaksi berhasil dipecah.');
                  }
                } finally {
                  setBusy(false);
                }
              }}
              className="min-h-[44px] rounded-[6px] bg-teal px-4 text-sm font-bold text-white hover:bg-teal-deep disabled:opacity-60"
            >
              {busy ? 'Menyimpan...' : 'Simpan Pemisahan'}
            </button>
          </div>
        </div>
      </Modal>
    </WorkspaceShell>
  );
};
