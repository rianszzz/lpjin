import React, { useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { WorkspaceShell } from '../app/WorkspaceShell';
import { useAppStore } from '../features/demo/demoStore';
import { formatRupiah } from '../lib/format';
import { Modal, StatusBadge } from '../components/Primitives';
import { IconAlert, IconRotate } from '../components/Icons';
import type { KategoriBelanja } from '../lib/types';

export const Gerbang1Page: React.FC = () => {
  const { id } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const {
    session,
    kegiatanList,
    buktiList,
    transaksiList,
    updateTransaksi,
    splitTransaksi,
    createManualTransaksi,
    approveCleanBatchGate1,
    approveGate1AndAnalyze,
  } = useAppStore();

  const keg = kegiatanList.find((k) => k.id === id) || kegiatanList[0];
  const isBendahara = session?.peran === 'bendahara';
  const isFinal = keg?.status === 'finalized';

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
    return transaksiList.find((t) => t.selisih_aritmetika)?.id || transaksiList[0]?.id || '';
  }, [requestedBukti, requestedManual, transaksiList, failedBukti]);

  const [selectedId, setSelectedId] = useState<string>(defaultSelectedId);
  const [mobilePane, setMobilePane] = useState<'foto' | 'form'>('form');
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [gateError, setGateError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Split modal state
  const [openSplit, setOpenSplit] = useState(false);
  const [splitA, setSplitA] = useState({ uraian: 'Kertas HVS & Map', nominal: '110000', kategori: 'perlengkapan' as KategoriBelanja });
  const [splitB, setSplitB] = useState({ uraian: 'Spidol & ATK', nominal: '55000', kategori: 'operasional' as KategoriBelanja });
  const [splitErr, setSplitErr] = useState<string | null>(null);

  // Manual entry form state
  const [manualForm, setManualForm] = useState({
    tanggal_transaksi: '2026-12-16',
    nama_merchant: 'Ojek Logistik Kampus',
    uraian: 'Transportasi pengantaran konsumsi & proyektor',
    total_nominal: '75000',
    kategori: 'transportasi' as KategoriBelanja,
  });

  const isManualSelection = selectedId.startsWith('manual:');
  const activeFailedBukti = isManualSelection
    ? failedBukti.find((b) => `manual:${b.id}` === selectedId)
    : undefined;
  const activeTx = !isManualSelection
    ? transaksiList.find((t) => t.id === selectedId) || transaksiList[0]
    : undefined;
  const activeBukti = activeFailedBukti || buktiList.find((b) => b.id === activeTx?.bukti_id);

  // Controlled edit fields synced per activeTx
  const [draftNominal, setDraftNominal] = useState<string>('');
  const [draftMerchant, setDraftMerchant] = useState<string>('');
  const [draftTanggal, setDraftTanggal] = useState<string>('');
  const [draftUraian, setDraftUraian] = useState<string>('');

  const selectItem = (nextId: string) => {
    setSelectedId(nextId);
    setZoom(1);
    setRotation(0);
    setGateError(null);
    setNotice(null);
    const tx = transaksiList.find((t) => t.id === nextId);
    if (tx) {
      setDraftNominal(String(tx.total_nominal));
      setDraftMerchant(tx.nama_merchant || '');
      setDraftTanggal(tx.tanggal_transaksi || '');
      setDraftUraian(tx.uraian);
    }
  };

  // Sync draft values when activeTx exists and draft is empty
  const effectiveNominal = draftNominal !== '' ? draftNominal : String(activeTx?.total_nominal ?? '');
  const effectiveMerchant = draftMerchant !== '' ? draftMerchant : activeTx?.nama_merchant ?? '';
  const effectiveTanggal = draftTanggal !== '' ? draftTanggal : activeTx?.tanggal_transaksi ?? '';
  const effectiveUraian = draftUraian !== '' ? draftUraian : activeTx?.uraian ?? '';

  const pendingCount =
    transaksiList.filter((t) => t.status_gerbang_1 === 'menunggu').length + failedBukti.length;
  const cleanEligibleCount = transaksiList.filter((t) => {
    const minC = Math.min(t.confidence.tanggal_transaksi, t.confidence.nama_merchant, t.confidence.total_nominal, t.confidence.daftar_item);
    return t.status_gerbang_1 === 'menunggu' && minC >= 0.9 && !t.selisih_aritmetika && !t.is_duplikat_hash;
  }).length;

  const expectedItemSum = activeTx
    ? activeTx.line_items.reduce((acc, it) => acc + it.subtotal, 0) + activeTx.pajak + activeTx.biaya_admin - activeTx.diskon
    : 0;

  return (
    <WorkspaceShell>
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-ink">Gerbang 1: Tinjau Hasil Ekstraksi</h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Bandingkan hasil bacaan AI dengan foto nota asli. Kolom dengan keyakinan &lt; 0.80 atau selisih aritmetika ditandai amber.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {transaksiList.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => selectItem(t.id)}
              className={`min-h-[40px] rounded-[8px] border px-3 font-mono text-xs font-bold transition-colors ${
                selectedId === t.id
                  ? 'border-teal bg-teal text-white'
                  : t.selisih_aritmetika
                    ? 'border-amber bg-amber-tint text-amber-text'
                    : t.status_gerbang_1 === 'menunggu'
                      ? 'border-border-subtle bg-surface text-ink'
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
              className={`min-h-[40px] rounded-[8px] border px-3 font-mono text-xs font-bold ${
                selectedId === `manual:${fb.id}`
                  ? 'border-danger bg-danger text-white'
                  : 'border-danger/30 bg-danger-bg text-danger-text'
              }`}
            >
              {fb.kode_bukti} (Manual)
            </button>
          ))}
        </div>
      </div>

      {/* Mobile tab switcher (< 1024px) */}
      <div className="mt-4 flex gap-2 lg:hidden">
        <button
          type="button"
          onClick={() => setMobilePane('foto')}
          className={`min-h-[44px] flex-1 rounded-[8px] text-sm font-bold ${
            mobilePane === 'foto' ? 'bg-teal text-white' : 'border border-border-subtle bg-surface text-ink'
          }`}
        >
          Foto Nota
        </button>
        <button
          type="button"
          onClick={() => setMobilePane('form')}
          className={`min-h-[44px] flex-1 rounded-[8px] text-sm font-bold ${
            mobilePane === 'form' ? 'bg-teal text-white' : 'border border-border-subtle bg-surface text-ink'
          }`}
        >
          Form Data
        </button>
      </div>

      {/* Split-Pane Desktop (Design.md Bab 3.3) */}
      <div className="mt-5 grid gap-5 lg:grid-cols-12">
        {/* PANEL KIRI: VIEWER FOTO NOTA */}
        <section
          className={`rounded-[8px] border border-border-subtle bg-surface p-4 lg:col-span-5 ${
            mobilePane === 'foto' ? 'block' : 'hidden lg:block'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle pb-3">
            <div>
              <span className="font-mono text-sm font-bold text-ink">{activeBukti?.kode_bukti || '-'}</span>
              <p className="text-xs text-ink-muted">{activeBukti?.nama_file_asli}</p>
            </div>
            <div className="flex items-center gap-1.5">
              <button type="button" onClick={() => setZoom((z) => Math.max(0.75, z - 0.25))} className="min-h-[36px] rounded-[4px] border border-border-subtle px-2.5 text-xs font-bold hover:bg-surface-subtle">
                Zoom -
              </button>
              <button type="button" onClick={() => setZoom((z) => Math.min(2, z + 0.25))} className="min-h-[36px] rounded-[4px] border border-border-subtle px-2.5 text-xs font-bold hover:bg-surface-subtle">
                Zoom +
              </button>
              <button type="button" onClick={() => setRotation((r) => (r + 90) % 360)} className="inline-flex min-h-[36px] items-center gap-1 rounded-[4px] border border-border-subtle px-2.5 text-xs font-bold hover:bg-surface-subtle">
                <IconRotate className="h-3.5 w-3.5" />
                <span>90°</span>
              </button>
            </div>
          </div>

          {activeBukti?.kualitas_peringatan && (
            <div className="mt-3 rounded-[6px] bg-amber-tint px-3 py-2 text-xs font-semibold text-amber-text">
              Peringatan kualitas: {activeBukti.kualitas_peringatan}
            </div>
          )}

          <div className="mt-3 flex min-h-[360px] items-center justify-center overflow-auto rounded-[8px] border border-border-subtle bg-surface-subtle p-6">
            {activeBukti?.preview_url ? (
              <img
                src={activeBukti.preview_url}
                alt={`Foto bukti ${activeBukti.kode_bukti}`}
                style={{ transform: `scale(${zoom}) rotate(${rotation}deg)` }}
                className="max-h-[420px] rounded-[4px] object-contain transition-transform"
              />
            ) : (
              /* Representasi nota sintetis yang bersih untuk data demo */
              <div
                style={{ transform: `scale(${zoom}) rotate(${rotation}deg)` }}
                className="w-full max-w-[290px] rounded-[4px] border border-border-control/40 bg-white p-5 font-mono text-xs text-ink shadow-sm transition-transform"
              >
                <div className="border-b border-dashed border-border-subtle pb-2 text-center">
                  <div className="text-sm font-bold uppercase">{activeTx?.nama_merchant || 'KWITANSI PANITIA'}</div>
                  <div className="text-[11px] text-ink-muted">No. Bukti: {activeBukti?.kode_bukti}</div>
                  <div className="text-[11px] text-ink-muted">Tanggal: {activeTx?.tanggal_transaksi || 'Tidak terbaca'}</div>
                </div>
                <div className="my-3 space-y-1.5 border-b border-dashed border-border-subtle pb-3">
                  {activeTx ? (
                    activeTx.line_items.map((it, idx) => (
                      <div key={idx} className="flex justify-between gap-2">
                        <span>
                          {it.nama} ({it.qty} {it.satuan})
                        </span>
                        <span className="tabular-nums">{formatRupiah(it.subtotal)}</span>
                      </div>
                    ))
                  ) : (
                    <p className="text-center text-danger">Foto terlalu buram / resolusi rendah. Silakan isi data secara manual.</p>
                  )}
                </div>
                {activeTx && (
                  <div className="flex justify-between text-sm font-bold">
                    <span>TOTAL NOTA</span>
                    <span className="tabular-nums">{formatRupiah(expectedItemSum)}</span>
                  </div>
                )}
              </div>
            )}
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
                Angka pada {activeFailedBukti.nama_file_asli} tidak terbaca oleh DeepSeek-V4.1-Flash. Anda tetap dapat memasukkan data transaksi secara manual.
              </p>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  createManualTransaksi(activeFailedBukti.id, {
                    tanggal_transaksi: manualForm.tanggal_transaksi,
                    nama_merchant: manualForm.nama_merchant,
                    uraian: manualForm.uraian,
                    total_nominal: parseInt(manualForm.total_nominal, 10) || 0,
                    kategori: manualForm.kategori,
                  });
                  setNotice(`Data manual untuk ${activeFailedBukti.kode_bukti} berhasil disimpan.`);
                  if (transaksiList[0]) selectItem(transaksiList[0].id);
                }}
                className="mt-5 space-y-4"
              >
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-bold text-ink">Tanggal transaksi</label>
                    <input type="date" required value={manualForm.tanggal_transaksi} onChange={(e) => setManualForm({ ...manualForm, tanggal_transaksi: e.target.value })} className="mt-1 min-h-[44px] w-full rounded-[4px] border border-border-control px-3 text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-ink">Nama merchant / penerima</label>
                    <input required value={manualForm.nama_merchant} onChange={(e) => setManualForm({ ...manualForm, nama_merchant: e.target.value })} className="mt-1 min-h-[44px] w-full rounded-[4px] border border-border-control px-3 text-sm" />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-bold text-ink">Uraian belanja</label>
                  <input required value={manualForm.uraian} onChange={(e) => setManualForm({ ...manualForm, uraian: e.target.value })} className="mt-1 min-h-[44px] w-full rounded-[4px] border border-border-control px-3 text-sm" />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-bold text-ink">Total nominal (Rupiah)</label>
                    <input type="number" min={1} required value={manualForm.total_nominal} onChange={(e) => setManualForm({ ...manualForm, total_nominal: e.target.value })} className="mt-1 min-h-[44px] w-full rounded-[4px] border border-border-control px-3 font-mono text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-ink">Kategori</label>
                    <select value={manualForm.kategori} onChange={(e) => setManualForm({ ...manualForm, kategori: e.target.value as KategoriBelanja })} className="mt-1 min-h-[44px] w-full rounded-[4px] border border-border-control bg-surface px-3 text-sm">
                      <option value="transportasi">Transportasi</option>
                      <option value="konsumsi">Konsumsi</option>
                      <option value="perlengkapan">Perlengkapan</option>
                      <option value="publikasi">Publikasi</option>
                      <option value="operasional">Operasional</option>
                      <option value="lainnya">Lainnya</option>
                    </select>
                  </div>
                </div>
                <button type="submit" disabled={!isBendahara || isFinal} className="min-h-[46px] rounded-[8px] bg-teal px-5 text-sm font-bold text-white hover:bg-teal-deep disabled:opacity-50">
                  Simpan Transaksi Manual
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
                      : activeTx.selisih_aritmetika || activeTx.confidence.total_nominal < 0.8
                        ? 'amber'
                        : 'info'
                  }
                  label={
                    activeTx.status_gerbang_1 === 'menunggu'
                      ? activeTx.confidence.total_nominal < 0.8
                        ? `Perlu dicek (keyakinan ${activeTx.confidence.total_nominal.toFixed(2)})`
                        : 'Menunggu persetujuan'
                      : `Status: ${activeTx.status_gerbang_1}`
                  }
                  icon={activeTx.selisih_aritmetika ? 'alert' : activeTx.status_gerbang_1 === 'menunggu' ? 'none' : 'ok'}
                />
              </div>

              {activeTx.selisih_aritmetika && (
                <div className="mt-4 flex flex-col justify-between gap-3 rounded-[8px] border border-amber/30 bg-amber-tint p-4 text-sm text-amber-text sm:flex-row sm:items-center">
                  <div className="flex items-start gap-2.5">
                    <IconAlert className="mt-0.5 h-4 w-4 shrink-0" />
                    <div>
                      <p className="font-bold">
                        Selisih aritmetika terdeteksi ({formatRupiah(Math.abs(activeTx.total_nominal - expectedItemSum))})
                      </p>
                      <p className="text-xs">
                        Nominal terbaca {formatRupiah(activeTx.total_nominal)}, sedangkan jumlah rincian item {formatRupiah(expectedItemSum)}.
                      </p>
                    </div>
                  </div>
                  {isBendahara && !isFinal && (
                    <button
                      type="button"
                      onClick={() => setDraftNominal(String(expectedItemSum))}
                      className="min-h-[38px] shrink-0 rounded-[6px] bg-amber px-3 text-xs font-bold text-white hover:bg-amber-text"
                    >
                      Gunakan {formatRupiah(expectedItemSum)}
                    </button>
                  )}
                </div>
              )}

              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <div>
                  <div className="flex items-center justify-between text-xs">
                    <label className="font-bold text-ink">Tanggal transaksi</label>
                    <span className="font-mono text-ink-muted">Yakin {activeTx.confidence.tanggal_transaksi.toFixed(2)}</span>
                  </div>
                  <input
                    type="date"
                    disabled={!isBendahara || isFinal}
                    value={effectiveTanggal}
                    onChange={(e) => setDraftTanggal(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-[4px] border border-border-control px-3 font-mono text-sm"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs">
                    <label className="font-bold text-ink">Nama merchant</label>
                    <span className="font-mono text-ink-muted">Yakin {activeTx.confidence.nama_merchant.toFixed(2)}</span>
                  </div>
                  <input
                    disabled={!isBendahara || isFinal}
                    value={effectiveMerchant}
                    onChange={(e) => setDraftMerchant(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-[4px] border border-border-control px-3 text-sm"
                  />
                </div>

                <div className="sm:col-span-2">
                  <div className="flex items-center justify-between text-xs">
                    <label className="font-bold text-ink">Total nominal (Rupiah)</label>
                    <span className={`font-mono font-semibold ${activeTx.confidence.total_nominal < 0.8 ? 'text-amber-text' : 'text-ink-muted'}`}>
                      {activeTx.confidence.total_nominal < 0.8 ? 'Perlu dicek • ' : ''}Yakin {activeTx.confidence.total_nominal.toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="number"
                    min={0}
                    disabled={!isBendahara || isFinal}
                    value={effectiveNominal}
                    onChange={(e) => setDraftNominal(e.target.value)}
                    className={`mt-1 min-h-[44px] w-full rounded-[4px] border px-3 font-mono text-base font-bold tabular-nums ${
                      activeTx.confidence.total_nominal < 0.8
                        ? 'border-amber bg-amber-tint/60 text-amber-text'
                        : 'border-border-control bg-surface text-ink'
                    }`}
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-ink">Uraian transaksi</label>
                  <input
                    disabled={!isBendahara || isFinal}
                    value={effectiveUraian}
                    onChange={(e) => setDraftUraian(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-[4px] border border-border-control px-3 text-sm"
                  />
                </div>
              </div>

              {/* Tabel Line Items */}
              <div className="mt-5">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wide text-ink-muted">Rincian Item Nota</h3>
                  {isBendahara && !isFinal && (
                    <button
                      type="button"
                      onClick={() => {
                        setSplitErr(null);
                        setOpenSplit(true);
                      }}
                      className="text-xs font-bold text-teal underline"
                    >
                      Pisah Transaksi (Multi-Pos)
                    </button>
                  )}
                </div>
                <div className="mt-2 overflow-x-auto rounded-[6px] border border-border-subtle">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-surface-subtle text-ink-secondary">
                      <tr>
                        <th className="px-3 py-2">Item</th>
                        <th className="px-3 py-2 text-right">Qty</th>
                        <th className="px-3 py-2 text-right">Harga</th>
                        <th className="px-3 py-2 text-right">Subtotal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-subtle/70">
                      {activeTx.line_items.map((it, idx) => (
                        <tr key={idx}>
                          <td className="px-3 py-2 font-medium text-ink">{it.nama}</td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums">{it.qty} {it.satuan}</td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums">{formatRupiah(it.harga_satuan)}</td>
                          <td className="px-3 py-2 text-right font-mono font-bold tabular-nums">{formatRupiah(it.subtotal)}</td>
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
                    onClick={() => {
                      updateTransaksi(activeTx.id, { status_gerbang_1: 'ditolak' });
                      setNotice(`${activeTx.kode_bukti} ditandai ditolak.`);
                    }}
                    className="min-h-[44px] rounded-[8px] border border-danger/40 px-4 text-sm font-bold text-danger-text hover:bg-danger-bg"
                  >
                    Tolak Bukti
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const nextNom = parseInt(effectiveNominal, 10) || activeTx.total_nominal;
                      updateTransaksi(activeTx.id, {
                        tanggal_transaksi: effectiveTanggal,
                        nama_merchant: effectiveMerchant,
                        uraian: effectiveUraian,
                        total_nominal: nextNom,
                        status_gerbang_1: nextNom !== activeTx.total_nominal ? 'dikoreksi' : 'disetujui',
                      });
                      setDraftNominal('');
                      setDraftMerchant('');
                      setDraftTanggal('');
                      setDraftUraian('');
                      setNotice(`${activeTx.kode_bukti} disimpan dan disetujui.`);
                    }}
                    className="min-h-[44px] rounded-[8px] bg-teal px-5 text-sm font-bold text-white hover:bg-teal-deep"
                  >
                    Simpan Koreksi & Setujui
                  </button>
                </div>
              )}
            </div>
          ) : null}
        </section>
      </div>

      {notice && <p className="mt-4 rounded-[8px] bg-ok-bg px-4 py-2.5 text-sm font-semibold text-ok-text">{notice}</p>}
      {gateError && <p role="alert" className="mt-4 rounded-[8px] bg-danger-bg px-4 py-2.5 text-sm font-semibold text-danger-text">{gateError}</p>}

      {/* Sticky Action Bar Gerbang 1 */}
      <div className="sticky bottom-3 mt-6 flex flex-col justify-between gap-3 rounded-[10px] border border-border-subtle bg-surface p-4 shadow-md sm:flex-row sm:items-center">
        <div className="text-sm font-semibold text-ink">
          {pendingCount > 0 ? (
            <span>
              <span className="font-mono text-amber-text">{pendingCount} item</span> masih menunggu tinjauan Gerbang 1.
            </span>
          ) : (
            <span className="text-ok-text">Semua bukti Gerbang 1 sudah diputuskan. Siap lanjut ke analisis RAB.</span>
          )}
        </div>
        <div className="flex flex-wrap gap-2.5">
          {isBendahara && !isFinal && cleanEligibleCount > 0 && (
            <button
              type="button"
              onClick={() => {
                const n = approveCleanBatchGate1();
                setNotice(`${n} transaksi bersih (keyakinan >= 0.90) disetujui sekaligus.`);
              }}
              className="min-h-[44px] rounded-[8px] border border-teal bg-teal-tint px-4 text-sm font-bold text-teal-deep hover:bg-teal hover:text-white"
            >
              Setujui Semua Transaksi Bersih ({cleanEligibleCount})
            </button>
          )}
          <button
            type="button"
            disabled={!isBendahara || isFinal}
            onClick={() => {
              const err = approveGate1AndAnalyze();
              if (err) {
                setGateError(err);
              } else {
                navigate(`/kegiatan/${keg.id}/gerbang-2`);
              }
            }}
            className="min-h-[44px] rounded-[8px] bg-teal px-5 text-sm font-bold text-white hover:bg-teal-deep disabled:cursor-not-allowed disabled:opacity-50"
          >
            Setujui Gerbang 1 & Analisis RAB
          </button>
        </div>
      </div>

      {/* Modal Pisah Transaksi */}
      <Modal open={openSplit} title={`Pisah Transaksi ${activeTx?.kode_bukti || ''}`} onClose={() => setOpenSplit(false)}>
        <p className="text-sm text-ink-secondary">
          Pecah 1 nota multi-item ke beberapa Pos RAB. Total gabungan pecahan tidak boleh melebihi {formatRupiah(activeTx?.total_nominal || 0)}.
        </p>
        {splitErr && <p className="mt-2 rounded-[6px] bg-danger-bg p-2.5 text-xs font-semibold text-danger-text">{splitErr}</p>}
        <div className="mt-4 space-y-3">
          <div className="grid gap-2 sm:grid-cols-2">
            <input value={splitA.uraian} onChange={(e) => setSplitA({ ...splitA, uraian: e.target.value })} placeholder="Uraian pecahan 1" className="min-h-[42px] rounded-[4px] border border-border-control px-3 text-sm" />
            <input type="number" value={splitA.nominal} onChange={(e) => setSplitA({ ...splitA, nominal: e.target.value })} placeholder="Nominal 1" className="min-h-[42px] rounded-[4px] border border-border-control px-3 font-mono text-sm" />
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <input value={splitB.uraian} onChange={(e) => setSplitB({ ...splitB, uraian: e.target.value })} placeholder="Uraian pecahan 2" className="min-h-[42px] rounded-[4px] border border-border-control px-3 text-sm" />
            <input type="number" value={splitB.nominal} onChange={(e) => setSplitB({ ...splitB, nominal: e.target.value })} placeholder="Nominal 2" className="min-h-[42px] rounded-[4px] border border-border-control px-3 font-mono text-sm" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setOpenSplit(false)} className="min-h-[42px] rounded-[8px] border border-border-subtle px-4 text-sm font-semibold">Batal</button>
            <button
              type="button"
              onClick={() => {
                if (!activeTx) return;
                const err = splitTransaksi(activeTx.id, [
                  { uraian: splitA.uraian, total_nominal: parseInt(splitA.nominal, 10) || 0, kategori: splitA.kategori },
                  { uraian: splitB.uraian, total_nominal: parseInt(splitB.nominal, 10) || 0, kategori: splitB.kategori },
                ]);
                if (err) {
                  setSplitErr(err);
                } else {
                  setOpenSplit(false);
                  setNotice(`${activeTx.kode_bukti} berhasil dipecah menjadi 2 transaksi.`);
                }
              }}
              className="min-h-[42px] rounded-[8px] bg-teal px-4 text-sm font-bold text-white hover:bg-teal-deep"
            >
              Simpan Pemisahan
            </button>
          </div>
        </div>
      </Modal>
    </WorkspaceShell>
  );
};
