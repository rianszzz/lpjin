import React, { useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { WorkspaceShell } from '../app/WorkspaceShell';
import { useAppStore } from '../features/demo/demoStore';
import { formatRupiah } from '../lib/format';
import { processReceiptFile } from '../lib/imageCheck';
import { StatusBadge } from '../components/Primitives';
import { IconCamera } from '../components/Icons';
import type { KategoriBelanja } from '../lib/types';

export const PersiapanPage: React.FC = () => {
  const { id } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const {
    session,
    kegiatanList,
    posRAB,
    buktiList,
    aturan,
    addPosRAB,
    deletePosRAB,
    addBukti,
    deleteBukti,
    updateAturan,
    runAgentExtraction,
  } = useAppStore();

  const initialTab = params.get('tab') === 'bukti' ? 'bukti' : params.get('tab') === 'aturan' ? 'aturan' : 'rab';
  const [tab, setTab] = useState<'rab' | 'bukti' | 'aturan'>(initialTab);
  const [instruksi, setInstruksi] = useState('Susun LPJ kegiatan ini');
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Form Pos RAB manual
  const [namaPos, setNamaPos] = useState('');
  const [kategori, setKategori] = useState<KategoriBelanja>('konsumsi');
  const [qty, setQty] = useState('10');
  const [satuan, setSatuan] = useState('box');
  const [harga, setHarga] = useState('25000');

  // Form Aturan Bukti
  const [draftAturan, setDraftAturan] = useState(aturan);
  const [aturanSaved, setAturanSaved] = useState(false);

  const keg = kegiatanList.find((k) => k.id === id) || kegiatanList[0];
  const isBendahara = session?.peran === 'bendahara';
  const isFinal = keg?.status === 'finalized';
  const totalRAB = posRAB.reduce((s, r) => s + r.total_anggaran, 0);

  const handleAddRAB = (e: React.FormEvent) => {
    e.preventDefault();
    const q = parseFloat(qty);
    const h = parseInt(harga, 10);
    if (!namaPos.trim() || isNaN(q) || q <= 0 || isNaN(h) || h <= 0) return;
    addPosRAB({ kode_pos: '', nama_pos: namaPos.trim(), kategori, qty: q, satuan: satuan.trim() || 'pcs', harga_satuan: h });
    setNamaPos('');
  };

  const handleDownloadCSVTemplate = () => {
    const csv = [
      'kode_pos,nama_pos,kategori,qty,satuan,harga_satuan,catatan',
      'POS-01,Konsumsi Snack Peserta,konsumsi,40,box,15000,Snack pagi',
      'POS-02,Konsumsi Makan Siang,konsumsi,40,box,25000,Makan siang',
    ].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'templat-rab-lpjin.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleFilesSelected = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploadError(null);
    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      if (!allowed.includes(f.type)) {
        setUploadError(`File ${f.name} ditolak: format tidak valid. Gunakan JPEG, PNG, WebP, atau PDF.`);
        continue;
      }
      if (f.size > 5 * 1024 * 1024) {
        setUploadError(`File ${f.name} ditolak: ukuran melebihi batas 5 MB.`);
        continue;
      }
      setUploadStatus(`Memeriksa ketajaman dan mengompresi ${i + 1} dari ${files.length} bukti...`);
      try {
        const processed = await processReceiptFile(f);
        addBukti({
          nama_file_asli: processed.file.name,
          mime_type: processed.file.type,
          ukuran_byte: processed.file.size,
          kualitas_peringatan: processed.warning || undefined,
          preview_url: processed.previewUrl,
        });
      } catch {
        setUploadError(`Gagal memproses gambar ${f.name}.`);
      }
    }
    setUploadStatus(null);
  };

  const canRunAgent = isBendahara && !isFinal && posRAB.length > 0 && buktiList.length > 0;

  return (
    <WorkspaceShell>
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-ink">Persiapan & Bukti Transaksi</h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Lengkapi rincian RAB hingga harga satuan, atur syarat bukti ormawa, dan unggah foto nota sebelum menjalankan agen.
          </p>
        </div>
        <div className="rounded-[8px] border border-border-subtle bg-surface px-4 py-2.5 text-right">
          <div className="text-xs text-ink-muted">Total RAB vs Pagu Dana</div>
          <div className="font-mono text-sm font-bold tabular-nums text-ink">
            {formatRupiah(totalRAB)} <span className="text-ink-muted">/ {formatRupiah(keg?.pagu_dana || 0)}</span>
          </div>
        </div>
      </div>

      {/* 3 Tab Datar (Design.md Bab 3.2) */}
      <div className="mt-6 flex gap-1 border-b border-border-subtle" role="tablist">
        {[
          { id: 'rab', label: `Rincian RAB (${posRAB.length})` },
          { id: 'bukti', label: `Bukti Transaksi (${buktiList.length}/${keg?.kuota_bukti || 50})` },
          { id: 'aturan', label: 'Aturan Bukti' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id as typeof tab)}
            className={`min-h-[44px] border-b-2 px-4 text-sm font-bold transition-colors ${
              tab === t.id
                ? 'border-teal text-teal'
                : 'border-transparent text-ink-secondary hover:text-ink'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: RINCIAN RAB */}
      {tab === 'rab' && (
        <div className="mt-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-ink-secondary">
              Total anggaran dihitung otomatis oleh sistem (<span className="font-mono">ROUND(qty * harga_satuan)</span>).
            </p>
            <button
              type="button"
              onClick={handleDownloadCSVTemplate}
              className="min-h-[44px] rounded-[8px] border border-border-subtle bg-surface px-4 text-sm font-semibold text-ink hover:bg-surface-subtle"
            >
              Unduh Templat RAB (CSV)
            </button>
          </div>

          <div className="overflow-x-auto rounded-[8px] border border-border-subtle bg-surface">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead className="border-b border-border-subtle bg-surface-subtle text-xs font-bold uppercase text-ink-secondary">
                <tr>
                  <th className="px-4 py-3">Kode</th>
                  <th className="px-4 py-3">Nama Pos</th>
                  <th className="px-4 py-3">Kategori</th>
                  <th className="px-4 py-3 text-right">Qty</th>
                  <th className="px-4 py-3 text-right">Harga Satuan</th>
                  <th className="px-4 py-3 text-right">Total Anggaran</th>
                  {isBendahara && !isFinal && <th className="px-4 py-3 text-right">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle/70">
                {posRAB.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-teal">{r.kode_pos}</td>
                    <td className="px-4 py-3 font-semibold text-ink">{r.nama_pos}</td>
                    <td className="px-4 py-3 capitalize text-ink-secondary">{r.kategori}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">
                      {r.qty} {r.satuan}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{formatRupiah(r.harga_satuan)}</td>
                    <td className="px-4 py-3 text-right font-mono font-bold tabular-nums">{formatRupiah(r.total_anggaran)}</td>
                    {isBendahara && !isFinal && (
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => deletePosRAB(r.id)}
                          className="rounded-[4px] px-2 py-1 text-xs font-semibold text-danger hover:bg-danger-bg"
                        >
                          Hapus
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {isBendahara && !isFinal && (
            <form onSubmit={handleAddRAB} className="grid gap-3 rounded-[8px] border border-border-subtle bg-surface p-4 sm:grid-cols-6">
              <input
                value={namaPos}
                onChange={(e) => setNamaPos(e.target.value)}
                placeholder="Nama Pos RAB baru"
                required
                className="min-h-[44px] rounded-[4px] border border-border-control px-3 text-sm sm:col-span-2"
              />
              <select
                value={kategori}
                onChange={(e) => setKategori(e.target.value as KategoriBelanja)}
                className="min-h-[44px] rounded-[4px] border border-border-control bg-surface px-2.5 text-sm"
              >
                <option value="konsumsi">Konsumsi</option>
                <option value="perlengkapan">Perlengkapan</option>
                <option value="transportasi">Transportasi</option>
                <option value="publikasi">Publikasi</option>
                <option value="operasional">Operasional</option>
                <option value="lainnya">Lainnya</option>
              </select>
              <div className="flex gap-1.5">
                <input type="number" step="0.1" min="0.1" value={qty} onChange={(e) => setQty(e.target.value)} placeholder="Qty" className="min-h-[44px] w-1/2 rounded-[4px] border border-border-control px-2 font-mono text-sm" />
                <input value={satuan} onChange={(e) => setSatuan(e.target.value)} placeholder="Satuan" className="min-h-[44px] w-1/2 rounded-[4px] border border-border-control px-2 text-sm" />
              </div>
              <input type="number" min="1" value={harga} onChange={(e) => setHarga(e.target.value)} placeholder="Harga satuan" className="min-h-[44px] rounded-[4px] border border-border-control px-3 font-mono text-sm" />
              <button type="submit" className="min-h-[44px] rounded-[8px] bg-teal px-4 text-sm font-bold text-white hover:bg-teal-deep">
                Tambah Pos
              </button>
            </form>
          )}
        </div>
      )}

      {/* TAB 2: BUKTI TRANSAKSI */}
      {tab === 'bukti' && (
        <div className="mt-6 space-y-5">
          {isBendahara && !isFinal && (
            <div className="rounded-[8px] border-2 border-dashed border-border-control/60 bg-surface p-6 text-center">
              <p className="text-sm font-semibold text-ink">
                Unggah foto nota kertas, struk QRIS, bukti transfer, atau PDF (maks 5 MB/file)
              </p>
              <p className="mt-1 text-xs text-ink-secondary">
                Gambar otomatis dikompresi (maks 1600px) dan diperiksa ketajamannya di browser tanpa memblokir unggahan.
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-3">
                <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-[8px] bg-teal px-5 text-sm font-bold text-white hover:bg-teal-deep">
                  <IconCamera className="h-4 w-4" />
                  <span>Ambil Foto Nota / Pilih File</span>
                  <input
                    type="file"
                    multiple
                    accept="image/jpeg,image/png,image/webp,application/pdf"
                    capture="environment"
                    className="sr-only"
                    onChange={(e) => void handleFilesSelected(e.target.files)}
                  />
                </label>
              </div>
              {uploadStatus && <p className="mt-3 text-xs font-semibold text-teal">{uploadStatus}</p>}
              {uploadError && <p role="alert" className="mt-3 text-xs font-semibold text-danger">{uploadError}</p>}
            </div>
          )}

          <div className="grid gap-3 md:grid-cols-2">
            {buktiList.map((b) => (
              <div key={b.id} className="flex items-start justify-between gap-3 rounded-[8px] border border-border-subtle bg-surface p-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-teal">{b.kode_bukti}</span>
                    <StatusBadge
                      tone={
                        b.status_ekstraksi === 'extracted'
                          ? 'ok'
                          : b.status_ekstraksi === 'failed'
                            ? 'danger'
                            : 'info'
                      }
                      label={
                        b.status_ekstraksi === 'extracted'
                          ? 'Sudah dibaca'
                          : b.status_ekstraksi === 'failed'
                            ? 'Perlu isi manual'
                            : 'Siap dibaca'
                      }
                    />
                    {b.is_duplikat_hash && <StatusBadge tone="danger" label="Duplikat file" icon="alert" />}
                  </div>
                  <p className="mt-1 truncate text-sm font-semibold text-ink">{b.nama_file_asli}</p>
                  <p className="text-xs text-ink-muted">
                    {Math.round(b.ukuran_byte / 1024)} KB {b.nama_panitia ? `• Panitia: ${b.nama_panitia}` : ''}
                  </p>
                  {b.kualitas_peringatan && (
                    <p className="mt-1.5 rounded-[4px] bg-amber-tint px-2 py-1 text-xs font-medium text-amber-text">
                      {b.kualitas_peringatan}
                    </p>
                  )}
                </div>
                {isBendahara && !isFinal && (
                  <button
                    type="button"
                    onClick={() => deleteBukti(b.id)}
                    className="min-h-[36px] shrink-0 rounded-[4px] px-2 text-xs font-semibold text-danger hover:bg-danger-bg"
                  >
                    Hapus
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: ATURAN BUKTI */}
      {tab === 'aturan' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            updateAturan(draftAturan);
            setAturanSaved(true);
          }}
          className="mt-6 max-w-2xl space-y-4 rounded-[8px] border border-border-subtle bg-surface p-6"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-semibold text-ink">Toleransi pra-kegiatan (hari)</label>
              <input type="number" min={0} disabled={!isBendahara || isFinal} value={draftAturan.toleransi_hari_pra} onChange={(e) => setDraftAturan({ ...draftAturan, toleransi_hari_pra: +e.target.value })} className="mt-1 min-h-[44px] w-full rounded-[4px] border border-border-control px-3 font-mono text-sm" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-ink">Toleransi pasca-kegiatan (hari)</label>
              <input type="number" min={0} disabled={!isBendahara || isFinal} value={draftAturan.toleransi_hari_pasca} onChange={(e) => setDraftAturan({ ...draftAturan, toleransi_hari_pasca: +e.target.value })} className="mt-1 min-h-[44px] w-full rounded-[4px] border border-border-control px-3 font-mono text-sm" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-ink">Ambang wajib stempel/TTD (Rp)</label>
              <input type="number" min={0} disabled={!isBendahara || isFinal} value={draftAturan.ambang_wajib_stempel_ttd} onChange={(e) => setDraftAturan({ ...draftAturan, ambang_wajib_stempel_ttd: +e.target.value })} className="mt-1 min-h-[44px] w-full rounded-[4px] border border-border-control px-3 font-mono text-sm" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-ink">Ambang rincian QRIS/Transfer (Rp)</label>
              <input type="number" min={0} disabled={!isBendahara || isFinal} value={draftAturan.ambang_wajib_rincian_qris} onChange={(e) => setDraftAturan({ ...draftAturan, ambang_wajib_rincian_qris: +e.target.value })} className="mt-1 min-h-[44px] w-full rounded-[4px] border border-border-control px-3 font-mono text-sm" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-ink">Toleransi selisih harga satuan (%)</label>
              <input type="number" min={0} step="0.5" disabled={!isBendahara || isFinal} value={draftAturan.toleransi_selisih_harga_persen} onChange={(e) => setDraftAturan({ ...draftAturan, toleransi_selisih_harga_persen: +e.target.value })} className="mt-1 min-h-[44px] w-full rounded-[4px] border border-border-control px-3 font-mono text-sm" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-ink">Batas biaya admin (Rp)</label>
              <input type="number" min={0} disabled={!isBendahara || isFinal} value={draftAturan.maks_biaya_admin} onChange={(e) => setDraftAturan({ ...draftAturan, maks_biaya_admin: +e.target.value })} className="mt-1 min-h-[44px] w-full rounded-[4px] border border-border-control px-3 font-mono text-sm" />
            </div>
          </div>

          {aturanSaved && (
            <p className="text-sm font-semibold text-ok-text">Aturan bukti disimpan ke konfigurasi kegiatan.</p>
          )}
          {isBendahara && !isFinal && (
            <button type="submit" className="min-h-[44px] rounded-[8px] bg-teal px-5 text-sm font-bold text-white hover:bg-teal-deep">
              Simpan Aturan Bukti
            </button>
          )}
        </form>
      )}

      {/* Agent Command Bar (Design.md Bab 3.2) */}
      <section className="mt-8 rounded-[12px] border border-teal/30 bg-surface p-5">
        <label htmlFor="agent-cmd" className="block text-sm font-bold text-ink">
          Instruksi Agen LPJin
        </label>
        <p className="mt-0.5 text-xs text-ink-secondary">
          Agen akan membaca seluruh bukti baru secara asinkron dan berhenti di Gerbang 1 untuk persetujuan Anda.
        </p>
        <div className="mt-3 flex flex-col gap-2.5 sm:flex-row">
          <input
            id="agent-cmd"
            value={instruksi}
            onChange={(e) => setInstruksi(e.target.value)}
            className="min-h-[46px] flex-1 rounded-[8px] border border-border-control px-3.5 text-sm text-ink"
          />
          <button
            type="button"
            disabled={!canRunAgent}
            onClick={() => {
              runAgentExtraction(instruksi);
              navigate(`/kegiatan/${keg.id}/gerbang-1`);
            }}
            className="min-h-[46px] rounded-[8px] bg-teal px-6 text-sm font-bold text-white hover:bg-teal-deep disabled:cursor-not-allowed disabled:opacity-50"
          >
            Jalankan Pemeriksaan
          </button>
        </div>
        {!canRunAgent && (
          <p className="mt-2 text-xs text-ink-muted">
            {!isBendahara
              ? 'Peran Peninjau hanya dapat melihat data tanpa menjalankan agen.'
              : isFinal
                ? 'Kegiatan sudah difinalisasi dan terkunci.'
                : 'Lengkapi minimal 1 Pos RAB dan 1 bukti transaksi untuk menjalankan pemeriksaan.'}
          </p>
        )}
      </section>
    </WorkspaceShell>
  );
};
