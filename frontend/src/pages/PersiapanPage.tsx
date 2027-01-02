import React, { useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { WorkspaceShell } from '../app/WorkspaceShell';
import { useAppStore } from '../features/demo/demoStore';
import { formatRupiah } from '../lib/format';
import { processReceiptFile } from '../lib/imageCheck';
import { Modal, StatePanel, StatusBadge } from '../components/Primitives';
import { IconCamera, IconDownload, IconSpinner, IconUpload } from '../components/Icons';
import { useToast } from '../components/Toast';
import type { Bukti, KategoriBelanja, PosRAB } from '../lib/types';

const VALID_KATEGORI: KategoriBelanja[] = [
  'konsumsi',
  'perlengkapan',
  'transportasi',
  'publikasi',
  'operasional',
  'lainnya',
];

function parseCSVLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export const PersiapanPage: React.FC = () => {
  const { id } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const csvInputRef = useRef<HTMLInputElement>(null);

  const {
    session,
    kegiatanList,
    posRAB,
    buktiList,
    aturan,
    addPosRAB,
    addPosRABBatch,
    deletePosRAB,
    addBukti,
    deleteBukti,
    updateAturan,
    runAgentExtraction,
  } = useAppStore();

  const initialTab = params.get('tab') === 'bukti' ? 'bukti' : params.get('tab') === 'aturan' ? 'aturan' : 'rab';
  const [tab, setTab] = useState<'rab' | 'bukti' | 'aturan'>(initialTab);
  const [instruksi, setInstruksi] = useState('Susun LPJ kegiatan ini');
  const [runningAgent, setRunningAgent] = useState(false);

  // Status unggah bukti
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);
  const [uploadSummary, setUploadSummary] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Form Pos RAB manual
  const [namaPos, setNamaPos] = useState('');
  const [kategori, setKategori] = useState<KategoriBelanja>('konsumsi');
  const [qty, setQty] = useState('10');
  const [satuan, setSatuan] = useState('kotak');
  const [harga, setHarga] = useState('25000');
  const [rabError, setRabError] = useState<string | null>(null);

  // Konfirmasi hapus
  const [pendingDeleteRAB, setPendingDeleteRAB] = useState<PosRAB | null>(null);
  const [pendingDeleteBukti, setPendingDeleteBukti] = useState<Bukti | null>(null);

  // Form Aturan Bukti
  const [draftAturan, setDraftAturan] = useState(aturan);
  const [aturanSaved, setAturanSaved] = useState(false);

  const activeKegiatan = kegiatanList.find((k) => k.id === id) || kegiatanList[0];
  const isBendahara = session?.peran === 'bendahara';
  const isFinal = activeKegiatan?.status === 'finalized';
  const totalRAB = posRAB.reduce((s, r) => s + r.total_anggaran, 0);

  const handleAddRAB = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedNama = namaPos.trim();
    const q = parseFloat(qty);
    const h = parseInt(harga, 10);

    if (!trimmedNama) {
      setRabError('Nama pos RAB wajib diisi.');
      return;
    }
    if (isNaN(q) || q <= 0) {
      setRabError('Jumlah harus lebih besar dari 0.');
      return;
    }
    if (isNaN(h) || h <= 0) {
      setRabError('Harga satuan harus lebih besar dari Rp0.');
      return;
    }

    setRabError(null);
    addPosRAB(
      {
        kode_pos: '',
        nama_pos: trimmedNama,
        kategori,
        qty: q,
        satuan: satuan.trim() || 'buah',
        harga_satuan: h,
      },
      activeKegiatan?.id,
    );
    setNamaPos('');
    toast.success(`Pos RAB "${trimmedNama}" ditambahkan.`);
  };

  const handleDownloadCSVTemplate = () => {
    const csv = [
      'kode_pos,nama_pos,kategori,qty,satuan,harga_satuan,catatan',
      'POS-01,Konsumsi Snack Peserta,konsumsi,40,kotak,15000,Snack pagi',
      'POS-02,Konsumsi Makan Siang,konsumsi,40,kotak,25000,Makan siang',
    ].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'templat-rab-lpjin.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportCSV = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const lines = text
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l.length > 0);

      if (lines.length < 2) {
        toast.error('File CSV kosong atau tidak memiliki baris data RAB.');
        return;
      }

      const headers = parseCSVLine(lines[0]).map((h) => h.toLowerCase().replace(/^\ufeff/, ''));
      const idxKode = headers.indexOf('kode_pos');
      const idxNama = headers.indexOf('nama_pos');
      const idxKategori = headers.indexOf('kategori');
      const idxQty = headers.indexOf('qty');
      const idxSatuan = headers.indexOf('satuan');
      const idxHarga = headers.indexOf('harga_satuan');
      const idxCatatan = headers.indexOf('catatan');

      if (idxNama === -1 || idxQty === -1 || idxHarga === -1) {
        toast.error('Header CSV harus memuat minimal kolom nama_pos, qty, dan harga_satuan.');
        return;
      }

      const parsed: Omit<PosRAB, 'id' | 'kegiatan_id' | 'total_anggaran' | 'total_realisasi' | 'sisa_pagu_pos'>[] = [];
      let skipped = 0;

      for (let i = 1; i < lines.length; i++) {
        const cols = parseCSVLine(lines[i]);
        const namaVal = (cols[idxNama] || '').trim();
        const qtyVal = parseFloat((cols[idxQty] || '').replace(',', '.'));
        const hargaVal = parseInt((cols[idxHarga] || '').replace(/[^\d]/g, ''), 10);

        if (!namaVal || isNaN(qtyVal) || qtyVal <= 0 || isNaN(hargaVal) || hargaVal <= 0) {
          skipped++;
          continue;
        }

        const rawKat = idxKategori >= 0 ? (cols[idxKategori] || '').trim().toLowerCase() : 'lainnya';
        const katVal = VALID_KATEGORI.includes(rawKat as KategoriBelanja)
          ? (rawKat as KategoriBelanja)
          : 'lainnya';

        parsed.push({
          kode_pos: idxKode >= 0 ? (cols[idxKode] || '').trim() : '',
          nama_pos: namaVal,
          kategori: katVal,
          qty: qtyVal,
          satuan: idxSatuan >= 0 && cols[idxSatuan]?.trim() ? cols[idxSatuan].trim() : 'buah',
          harga_satuan: hargaVal,
          catatan: idxCatatan >= 0 && cols[idxCatatan]?.trim() ? cols[idxCatatan].trim() : undefined,
        });
      }

      if (parsed.length === 0) {
        toast.error('Tidak ada baris RAB valid pada file CSV. Pastikan qty dan harga_satuan berupa angka lebih dari 0.');
        return;
      }

      const added = addPosRABBatch(parsed, activeKegiatan?.id);
      if (skipped > 0) {
        toast.success(`Berhasil mengimpor ${added} pos RAB (${skipped} baris tidak valid dilewati).`);
      } else {
        toast.success(`Berhasil mengimpor ${added} pos RAB dari CSV.`);
      }
    } catch {
      toast.error('Gagal membaca file CSV. Pastikan format file benar.');
    }
  };

  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const fileList = Array.from(files);
    e.target.value = '';

    setUploadError(null);
    setUploadSummary(null);

    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
    let addedCount = 0;
    let warningCount = 0;
    const rejectedErrors: string[] = [];

    for (let i = 0; i < fileList.length; i++) {
      const f = fileList[i];
      if (!allowed.includes(f.type)) {
        rejectedErrors.push(`${f.name}: format tidak didukung (gunakan JPEG, PNG, WebP, atau PDF).`);
        continue;
      }
      if (f.size > 5 * 1024 * 1024) {
        rejectedErrors.push(`${f.name}: ukuran melebihi batas 5 MB.`);
        continue;
      }
      setUploadStatus(`Memeriksa ketajaman dan mengompresi ${i + 1} dari ${fileList.length} bukti...`);
      try {
        const processed = await processReceiptFile(f);
        if (processed.warning) warningCount++;
        addBukti(
          {
            nama_file_asli: processed.file.name,
            mime_type: processed.file.type,
            ukuran_byte: processed.file.size,
            kualitas_peringatan: processed.warning || undefined,
            preview_url: processed.previewUrl,
          },
          activeKegiatan?.id,
        );
        addedCount++;
      } catch {
        rejectedErrors.push(`${f.name}: gagal diproses.`);
      }
    }

    setUploadStatus(null);

    if (addedCount > 0) {
      const summaryText =
        warningCount > 0
          ? `${addedCount} bukti berhasil diunggah (${warningCount} perlu dicek ketajamannya).`
          : `${addedCount} bukti berhasil diunggah dan siap dibaca agen.`;
      setUploadSummary(summaryText);
      toast.success(summaryText);
    }

    if (rejectedErrors.length > 0) {
      const errMsg = rejectedErrors.join(' ');
      setUploadError(errMsg);
      toast.error(`${rejectedErrors.length} file gagal diunggah. Periksa format dan ukuran file.`);
    }
  };

  const handleAturanChange = (patch: Partial<typeof draftAturan>) => {
    setDraftAturan((prev) => ({ ...prev, ...patch }));
    if (aturanSaved) setAturanSaved(false);
  };

  const handleRunAgent = () => {
    if (!canRunAgent || runningAgent || !activeKegiatan) return;
    setRunningAgent(true);
    const trimmedInstruksi = instruksi.trim() || 'Susun LPJ kegiatan ini';

    window.setTimeout(() => {
      const processedCount = runAgentExtraction(trimmedInstruksi, activeKegiatan.id);
      if (processedCount > 0) {
        toast.success(`${processedCount} bukti baru berhasil dibaca. Lanjutkan peninjauan di Gerbang 1.`);
      } else {
        toast.info('Seluruh bukti sudah dibaca sebelumnya. Membuka Gerbang 1.');
      }
      setRunningAgent(false);
      navigate(`/kegiatan/${activeKegiatan.id}/gerbang-1`);
    }, 350);
  };

  const canRunAgent = isBendahara && !isFinal && posRAB.length > 0 && buktiList.length > 0;

  return (
    <WorkspaceShell pageTitle="Persiapan dan Bukti">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-ink">Persiapan & Bukti Transaksi</h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Lengkapi rincian RAB hingga harga satuan, atur syarat bukti ormawa, dan unggah foto nota sebelum menjalankan agen.
          </p>
        </div>
        <div className="rounded-[8px] border border-border-subtle bg-surface px-4 py-2.5 text-left sm:text-right">
          <div className="text-xs text-ink-muted">Total RAB / Pagu Dana</div>
          <div className="text-sm font-bold tabular-nums text-ink">
            {formatRupiah(totalRAB)}{' '}
            <span className="text-ink-muted">/ {formatRupiah(activeKegiatan?.pagu_dana || 0)}</span>
          </div>
        </div>
      </div>

      {/* 3 Tab Datar */}
      <div
        className="mt-6 flex flex-wrap gap-1.5 rounded-[8px] bg-surface-subtle p-1 sm:inline-flex"
        role="tablist"
        aria-label="Bagian persiapan kegiatan"
      >
        {[
          { id: 'rab', label: `RAB (${posRAB.length})` },
          { id: 'bukti', label: `Bukti (${buktiList.length}/${activeKegiatan?.kuota_bukti || 50})` },
          { id: 'aturan', label: 'Aturan Bukti' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id as typeof tab)}
            className={`min-h-[44px] flex-1 rounded-[6px] px-3.5 text-sm font-bold transition-colors sm:flex-none ${
              tab === t.id
                ? 'bg-surface text-teal'
                : 'text-ink-secondary hover:text-ink'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: RINCIAN RAB */}
      {tab === 'rab' && (
        <div className="mt-6 space-y-5">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <p className="text-sm text-ink-secondary">
              Total anggaran dihitung otomatis dari jumlah dikali harga satuan.
            </p>
            <div className="flex flex-wrap gap-2">
              {isBendahara && !isFinal && (
                <>
                  <input
                    ref={csvInputRef}
                    type="file"
                    accept=".csv,text/csv"
                    className="sr-only"
                    onChange={(e) => void handleImportCSV(e)}
                  />
                  <button
                    type="button"
                    onClick={() => csvInputRef.current?.click()}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-[6px] border border-teal/30 bg-teal-tint px-4 text-sm font-semibold text-teal-deep hover:bg-teal hover:text-white"
                  >
                    <IconUpload className="h-4 w-4" />
                    <span>Impor RAB (CSV)</span>
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={handleDownloadCSVTemplate}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-[6px] border border-border-subtle bg-surface px-4 text-sm font-semibold text-ink hover:bg-surface-subtle"
              >
                <IconDownload className="h-4 w-4" />
                <span>Unduh Templat RAB (CSV)</span>
              </button>
            </div>
          </div>

          {posRAB.length === 0 ? (
            <StatePanel
              kind="empty"
              title="Belum ada pos RAB"
              description="Tambahkan pos anggaran satu per satu di bawah atau impor daftar pos dari file CSV."
            />
          ) : (
            <>
              {/* Mobile card list (zero horizontal scroll) */}
              <div className="space-y-3 md:hidden">
                {posRAB.map((r) => (
                  <div key={r.id} className="rounded-[8px] border border-border-subtle bg-surface p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span className="text-xs font-bold tabular-nums text-teal">{r.kode_pos}</span>
                        <h3 className="mt-0.5 text-sm font-bold text-ink">{r.nama_pos}</h3>
                        <p className="text-xs capitalize text-ink-secondary">{r.kategori}</p>
                      </div>
                      {isBendahara && !isFinal && (
                        <button
                          type="button"
                          onClick={() => setPendingDeleteRAB(r)}
                          className="inline-flex min-h-[44px] shrink-0 items-center rounded-[6px] px-3 text-xs font-semibold text-danger hover:bg-danger-bg"
                        >
                          Hapus
                        </button>
                      )}
                    </div>
                    <div className="mt-3 grid grid-cols-3 gap-2 rounded-[6px] bg-surface-subtle p-2.5 text-xs tabular-nums">
                      <div>
                        <div className="text-ink-muted">Jumlah</div>
                        <div className="font-semibold text-ink">
                          {r.qty} {r.satuan}
                        </div>
                      </div>
                      <div>
                        <div className="text-ink-muted">Harga Satuan</div>
                        <div className="font-semibold text-ink">{formatRupiah(r.harga_satuan)}</div>
                      </div>
                      <div className="text-right">
                        <div className="text-ink-muted">Total</div>
                        <div className="font-bold text-ink">{formatRupiah(r.total_anggaran)}</div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop table */}
              <div className="hidden overflow-x-auto rounded-[8px] border border-border-subtle bg-surface md:block">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border-subtle bg-surface-subtle text-xs font-bold text-ink-secondary">
                    <tr>
                      <th className="px-4 py-3">Kode</th>
                      <th className="px-4 py-3">Nama Pos</th>
                      <th className="px-4 py-3">Kategori</th>
                      <th className="px-4 py-3 text-right">Jumlah</th>
                      <th className="px-4 py-3 text-right">Harga Satuan</th>
                      <th className="px-4 py-3 text-right">Total Anggaran</th>
                      {isBendahara && !isFinal && <th className="px-4 py-3 text-right">Aksi</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle/70">
                    {posRAB.map((r) => (
                      <tr key={r.id}>
                        <td className="px-4 py-3 text-xs font-semibold tabular-nums text-teal">{r.kode_pos}</td>
                        <td className="px-4 py-3 font-semibold text-ink">{r.nama_pos}</td>
                        <td className="px-4 py-3 capitalize text-ink-secondary">{r.kategori}</td>
                        <td className="px-4 py-3 text-right tabular-nums">
                          {r.qty} {r.satuan}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">{formatRupiah(r.harga_satuan)}</td>
                        <td className="px-4 py-3 text-right font-bold tabular-nums">{formatRupiah(r.total_anggaran)}</td>
                        {isBendahara && !isFinal && (
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => setPendingDeleteRAB(r)}
                              className="inline-flex min-h-[44px] items-center rounded-[6px] px-3 text-xs font-semibold text-danger hover:bg-danger-bg"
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
            </>
          )}

          {isBendahara && !isFinal && (
            <form
              onSubmit={handleAddRAB}
              noValidate
              className="space-y-3 rounded-[8px] border border-border-subtle bg-surface p-4"
            >
              {rabError && (
                <div role="alert" className="rounded-[6px] border border-danger/25 bg-danger-bg px-3 py-2 text-sm font-medium text-danger-text">
                  {rabError}
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
                <div className="sm:col-span-2">
                  <label htmlFor="rab-nama-pos" className="block text-xs font-semibold text-ink">
                    Nama Pos RAB
                  </label>
                  <input
                    id="rab-nama-pos"
                    value={namaPos}
                    onChange={(e) => {
                      setNamaPos(e.target.value);
                      if (rabError) setRabError(null);
                    }}
                    placeholder="Contoh: Konsumsi Makan Siang"
                    required
                    className="mt-1 min-h-[44px] w-full rounded-[6px] border border-border-control px-3 text-sm text-ink"
                  />
                </div>

                <div>
                  <label htmlFor="rab-kategori" className="block text-xs font-semibold text-ink">
                    Kategori
                  </label>
                  <select
                    id="rab-kategori"
                    value={kategori}
                    onChange={(e) => setKategori(e.target.value as KategoriBelanja)}
                    className="mt-1 min-h-[44px] w-full rounded-[6px] border border-border-control bg-surface px-2.5 text-sm text-ink"
                  >
                    <option value="konsumsi">Konsumsi</option>
                    <option value="perlengkapan">Perlengkapan</option>
                    <option value="transportasi">Transportasi</option>
                    <option value="publikasi">Publikasi</option>
                    <option value="operasional">Operasional</option>
                    <option value="lainnya">Lainnya</option>
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label htmlFor="rab-qty" className="block text-xs font-semibold text-ink">
                      Jumlah
                    </label>
                    <input
                      id="rab-qty"
                      type="number"
                      step="0.1"
                      min="0.1"
                      value={qty}
                      onChange={(e) => {
                        setQty(e.target.value);
                        if (rabError) setRabError(null);
                      }}
                      placeholder="Jumlah"
                      className="mt-1 min-h-[44px] w-full rounded-[6px] border border-border-control px-2.5 text-sm tabular-nums text-ink"
                    />
                  </div>
                  <div>
                    <label htmlFor="rab-satuan" className="block text-xs font-semibold text-ink">
                      Satuan
                    </label>
                    <input
                      id="rab-satuan"
                      value={satuan}
                      onChange={(e) => setSatuan(e.target.value)}
                      placeholder="Satuan (kotak, rim)"
                      className="mt-1 min-h-[44px] w-full rounded-[6px] border border-border-control px-2.5 text-sm text-ink"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="rab-harga" className="block text-xs font-semibold text-ink">
                    Harga Satuan (Rp)
                  </label>
                  <input
                    id="rab-harga"
                    type="number"
                    min="1"
                    value={harga}
                    onChange={(e) => {
                      setHarga(e.target.value);
                      if (rabError) setRabError(null);
                    }}
                    placeholder="Harga satuan (Rp)"
                    className="mt-1 min-h-[44px] w-full rounded-[6px] border border-border-control px-3 text-sm tabular-nums text-ink"
                  />
                </div>

                <div className="flex items-end">
                  <button
                    type="submit"
                    className="min-h-[44px] w-full rounded-[6px] bg-teal px-4 text-sm font-bold text-white hover:bg-teal-deep"
                  >
                    Tambah Pos
                  </button>
                </div>
              </div>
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
                Unggah foto nota kertas, struk QRIS, bukti transfer, atau PDF (maks 5 MB per file)
              </p>
              <p className="mt-1 text-xs text-ink-secondary">
                Foto diperkecil otomatis agar ringan dan diperiksa ketajamannya tanpa menghambat unggahan.
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-3">
                <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-[6px] bg-teal px-5 text-sm font-bold text-white hover:bg-teal-deep">
                  <IconCamera className="h-4 w-4" />
                  <span>Ambil Foto Nota / Pilih File</span>
                  <input
                    type="file"
                    multiple
                    accept="image/jpeg,image/png,image/webp,application/pdf"
                    className="sr-only"
                    onChange={(e) => void handleFilesSelected(e)}
                  />
                </label>
              </div>
              {uploadStatus && (
                <p role="status" className="mt-3 text-xs font-semibold text-teal">
                  {uploadStatus}
                </p>
              )}
              {uploadSummary && (
                <p
                  role="status"
                  className="mx-auto mt-3 max-w-xl rounded-[6px] border border-ok-text/20 bg-ok-bg px-3 py-2 text-xs font-semibold text-ok-text"
                >
                  {uploadSummary}
                </p>
              )}
              {uploadError && (
                <p
                  role="alert"
                  className="mx-auto mt-3 max-w-xl rounded-[6px] border border-danger/25 bg-danger-bg px-3 py-2 text-xs font-semibold text-danger-text"
                >
                  {uploadError}
                </p>
              )}
            </div>
          )}

          {buktiList.length === 0 ? (
            <StatePanel
              kind="empty"
              title="Belum ada bukti belanja diunggah"
              description="Unggah foto nota, struk QRIS, bukti transfer, atau PDF agar agen dapat membaca transaksi kegiatan ini."
            />
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {buktiList.map((b) => (
                <div
                  key={b.id}
                  className="flex items-start justify-between gap-3 rounded-[8px] border border-border-subtle bg-surface p-4"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold tabular-nums text-teal">{b.kode_bukti}</span>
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
                    <p className="text-xs tabular-nums text-ink-muted">
                      {Math.round(b.ukuran_byte / 1024)} KB {b.nama_panitia ? `• Panitia: ${b.nama_panitia}` : ''}
                    </p>
                    {b.kualitas_peringatan && (
                      <p className="mt-1.5 rounded-[6px] bg-amber-tint px-2.5 py-1 text-xs font-medium text-amber-text">
                        {b.kualitas_peringatan}
                      </p>
                    )}
                  </div>
                  {isBendahara && !isFinal && (
                    <button
                      type="button"
                      onClick={() => setPendingDeleteBukti(b)}
                      className="inline-flex min-h-[44px] shrink-0 items-center rounded-[6px] px-3 text-xs font-semibold text-danger hover:bg-danger-bg"
                    >
                      Hapus
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: ATURAN BUKTI */}
      {tab === 'aturan' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            updateAturan(draftAturan, activeKegiatan?.id);
            setAturanSaved(true);
            toast.success('Aturan syarat bukti disimpan.');
          }}
          className="mt-6 max-w-2xl space-y-4 rounded-[8px] border border-border-subtle bg-surface p-6"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="aturan-pra" className="block text-sm font-semibold text-ink">
                Toleransi pra-kegiatan (hari)
              </label>
              <input
                id="aturan-pra"
                type="number"
                min={0}
                disabled={!isBendahara || isFinal}
                value={draftAturan.toleransi_hari_pra}
                onChange={(e) => handleAturanChange({ toleransi_hari_pra: +e.target.value })}
                className="mt-1 min-h-[44px] w-full rounded-[6px] border border-border-control px-3 text-sm tabular-nums text-ink disabled:bg-surface-subtle"
              />
            </div>
            <div>
              <label htmlFor="aturan-pasca" className="block text-sm font-semibold text-ink">
                Toleransi pasca-kegiatan (hari)
              </label>
              <input
                id="aturan-pasca"
                type="number"
                min={0}
                disabled={!isBendahara || isFinal}
                value={draftAturan.toleransi_hari_pasca}
                onChange={(e) => handleAturanChange({ toleransi_hari_pasca: +e.target.value })}
                className="mt-1 min-h-[44px] w-full rounded-[6px] border border-border-control px-3 text-sm tabular-nums text-ink disabled:bg-surface-subtle"
              />
            </div>
            <div>
              <label htmlFor="aturan-stempel" className="block text-sm font-semibold text-ink">
                Ambang wajib stempel/TTD (Rp)
              </label>
              <input
                id="aturan-stempel"
                type="number"
                min={0}
                disabled={!isBendahara || isFinal}
                value={draftAturan.ambang_wajib_stempel_ttd}
                onChange={(e) => handleAturanChange({ ambang_wajib_stempel_ttd: +e.target.value })}
                className="mt-1 min-h-[44px] w-full rounded-[6px] border border-border-control px-3 text-sm tabular-nums text-ink disabled:bg-surface-subtle"
              />
            </div>
            <div>
              <label htmlFor="aturan-qris" className="block text-sm font-semibold text-ink">
                Ambang rincian QRIS/Transfer (Rp)
              </label>
              <input
                id="aturan-qris"
                type="number"
                min={0}
                disabled={!isBendahara || isFinal}
                value={draftAturan.ambang_wajib_rincian_qris}
                onChange={(e) => handleAturanChange({ ambang_wajib_rincian_qris: +e.target.value })}
                className="mt-1 min-h-[44px] w-full rounded-[6px] border border-border-control px-3 text-sm tabular-nums text-ink disabled:bg-surface-subtle"
              />
            </div>
            <div>
              <label htmlFor="aturan-selisih" className="block text-sm font-semibold text-ink">
                Toleransi selisih harga satuan (%)
              </label>
              <input
                id="aturan-selisih"
                type="number"
                min={0}
                step="0.5"
                disabled={!isBendahara || isFinal}
                value={draftAturan.toleransi_selisih_harga_persen}
                onChange={(e) => handleAturanChange({ toleransi_selisih_harga_persen: +e.target.value })}
                className="mt-1 min-h-[44px] w-full rounded-[6px] border border-border-control px-3 text-sm tabular-nums text-ink disabled:bg-surface-subtle"
              />
            </div>
            <div>
              <label htmlFor="aturan-admin" className="block text-sm font-semibold text-ink">
                Batas biaya admin (Rp)
              </label>
              <input
                id="aturan-admin"
                type="number"
                min={0}
                disabled={!isBendahara || isFinal}
                value={draftAturan.maks_biaya_admin}
                onChange={(e) => handleAturanChange({ maks_biaya_admin: +e.target.value })}
                className="mt-1 min-h-[44px] w-full rounded-[6px] border border-border-control px-3 text-sm tabular-nums text-ink disabled:bg-surface-subtle"
              />
            </div>
          </div>

          {aturanSaved && (
            <p role="status" className="text-sm font-semibold text-ok-text">
              Aturan bukti disimpan ke konfigurasi kegiatan.
            </p>
          )}
          {isBendahara && !isFinal && (
            <button
              type="submit"
              className="min-h-[44px] rounded-[6px] bg-teal px-5 text-sm font-bold text-white hover:bg-teal-deep"
            >
              Simpan Aturan Bukti
            </button>
          )}
        </form>
      )}

      {/* Agent Command Bar */}
      <section className="mt-8 rounded-[8px] border border-teal/30 bg-surface p-5">
        <label htmlFor="agent-cmd" className="block text-sm font-bold text-ink">
          Instruksi Agen LPJin
        </label>
        <p className="mt-0.5 text-xs text-ink-secondary">
          Agen akan membaca seluruh bukti baru di latar belakang, lalu berhenti di Gerbang 1 menunggu persetujuan Anda.
        </p>
        <div className="mt-3 flex flex-col gap-2.5 sm:flex-row">
          <input
            id="agent-cmd"
            value={instruksi}
            onChange={(e) => setInstruksi(e.target.value)}
            placeholder="Contoh: Susun LPJ kegiatan ini dan periksa bukti baru"
            className="min-h-[44px] flex-1 rounded-[6px] border border-border-control px-3.5 text-sm text-ink"
          />
          <button
            type="button"
            disabled={!canRunAgent || runningAgent}
            onClick={handleRunAgent}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[6px] bg-teal px-6 text-sm font-bold text-white hover:bg-teal-deep disabled:cursor-not-allowed disabled:opacity-50"
          >
            {runningAgent && <IconSpinner className="h-4 w-4" />}
            <span>{runningAgent ? 'Memulai Pemeriksaan...' : 'Jalankan Pemeriksaan'}</span>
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

      {/* Modal konfirmasi hapus Pos RAB */}
      <Modal
        open={pendingDeleteRAB !== null}
        title="Hapus Pos RAB?"
        onClose={() => setPendingDeleteRAB(null)}
      >
        <p className="text-sm text-ink-secondary">
          Pos <span className="font-semibold text-ink">{pendingDeleteRAB?.kode_pos}</span> (
          {pendingDeleteRAB?.nama_pos}) akan dihapus dari rincian RAB kegiatan ini.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setPendingDeleteRAB(null)}
            className="min-h-[44px] rounded-[6px] border border-border-subtle px-4 text-sm font-semibold text-ink hover:bg-surface-subtle"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={() => {
              if (pendingDeleteRAB) {
                deletePosRAB(pendingDeleteRAB.id);
                toast.info(`Pos RAB ${pendingDeleteRAB.kode_pos} dihapus.`);
              }
              setPendingDeleteRAB(null);
            }}
            className="min-h-[44px] rounded-[6px] bg-danger px-4 text-sm font-bold text-white hover:opacity-90"
          >
            Hapus Pos
          </button>
        </div>
      </Modal>

      {/* Modal konfirmasi hapus Bukti */}
      <Modal
        open={pendingDeleteBukti !== null}
        title="Hapus Bukti Belanja?"
        onClose={() => setPendingDeleteBukti(null)}
      >
        <p className="text-sm text-ink-secondary">
          Bukti <span className="font-semibold text-ink">{pendingDeleteBukti?.kode_bukti}</span> (
          {pendingDeleteBukti?.nama_file_asli}) beserta transaksi terkait akan dihapus dari kegiatan ini.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setPendingDeleteBukti(null)}
            className="min-h-[44px] rounded-[6px] border border-border-subtle px-4 text-sm font-semibold text-ink hover:bg-surface-subtle"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={() => {
              if (pendingDeleteBukti) {
                deleteBukti(pendingDeleteBukti.id);
                toast.info(`Bukti ${pendingDeleteBukti.kode_bukti} dihapus.`);
              }
              setPendingDeleteBukti(null);
            }}
            className="min-h-[44px] rounded-[6px] bg-danger px-4 text-sm font-bold text-white hover:opacity-90"
          >
            Hapus Bukti
          </button>
        </div>
      </Modal>
    </WorkspaceShell>
  );
};
