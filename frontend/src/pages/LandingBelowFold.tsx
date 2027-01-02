import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { formatRupiah } from '../lib/format';
import { IconAlert, IconArrowRight, IconCheck, IconLock } from '../components/Icons';

type WorkbenchReceiptId = 'bkt-004' | 'bkt-003' | 'bkt-005';

const WORKBENCH_RECEIPTS: {
  id: WorkbenchReceiptId;
  kode: string;
  merchant: string;
  ringkas: string;
  route: string;
  ctaLabel: string;
}[] = [
  {
    id: 'bkt-003',
    kode: 'BKT-003',
    merchant: 'Dapur Rasa Catering',
    ringkas: 'Uji harga satuan dan batas pagu POS-02',
    route: '/simulasi-rab',
    ctaLabel: 'Lanjutkan di simulasi RAB',
  },
  {
    id: 'bkt-004',
    kode: 'BKT-004',
    merchant: 'Toko Maju',
    ringkas: 'Selisih hitung Rp10.000 pada rincian nota',
    route: '/login',
    ctaLabel: 'Masuk untuk memeriksa',
  },
  {
    id: 'bkt-005',
    kode: 'BKT-005',
    merchant: 'Percetakan Bintang',
    ringkas: 'Dua kandidat pos RAB perlu dipilih bendahara',
    route: '/login',
    ctaLabel: 'Masuk untuk memeriksa',
  },
];

const HARGA_RAB_NASI_KOTAK = 25000;
const QTY_NASI_KOTAK = 10;
const SISA_PAGU_POS_02 = 300000;

const LandingBelowFold: React.FC = () => {
  const mainRef = useRef<HTMLElement>(null);
  const [selectedReceipt, setSelectedReceipt] = useState<WorkbenchReceiptId>('bkt-003');
  const [hargaSatuan, setHargaSatuan] = useState(30000);

  useEffect(() => {
    const root = mainRef.current;
    if (!root) return;

    const scrollReveals = Array.from(root.querySelectorAll<HTMLElement>('.lpj-reveal'));
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (reducedMotion || typeof IntersectionObserver === 'undefined') {
      scrollReveals.forEach((el) => el.classList.add('lpj-visible'));
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('lpj-visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.08, rootMargin: '0px 0px -24px 0px' },
    );

    scrollReveals.forEach((el) => observer.observe(el));

    return () => {
      observer.disconnect();
    };
  }, []);

  const totalNasiKotak = hargaSatuan * QTY_NASI_KOTAK;
  const selisihSatuan = hargaSatuan - HARGA_RAB_NASI_KOTAK;
  const melebihiPagu = totalNasiKotak > SISA_PAGU_POS_02;
  const melebihiSatuan = selisihSatuan > 0;

  const activeReceiptMeta = WORKBENCH_RECEIPTS.find((item) => item.id === selectedReceipt) ?? WORKBENCH_RECEIPTS[0];

  const liveRuleAnnouncement =
    selectedReceipt === 'bkt-003'
      ? melebihiPagu
        ? `Aturan R-03 aktif: total ${formatRupiah(totalNasiKotak)} melampaui sisa pagu ${formatRupiah(SISA_PAGU_POS_02)}. Gerbang 2 terkunci.`
        : melebihiSatuan
          ? `Aturan R-02 aktif: harga satuan ${formatRupiah(hargaSatuan)} melebihi RAB ${formatRupiah(HARGA_RAB_NASI_KOTAK)}.`
          : `Harga satuan ${formatRupiah(hargaSatuan)} sesuai dengan batas RAB POS-02.`
      : selectedReceipt === 'bkt-004'
        ? 'Aturan R-01 aktif: nominal terbaca Rp175.000 berbeda Rp10.000 dari total rincian Rp165.000.'
        : 'Pencocokan pos ambigu: bendahara perlu memilih antara POS-03 atau POS-08.';

  return (
    <main ref={mainRef} id="konten-utama" className="flex-1">
      {/* Section 2: Bukti Masalah (Asymmetric 12-col Split) */}
      <section className="bg-canvas py-16 sm:py-24">
        <div className="mx-auto grid w-full max-w-[1200px] grid-cols-1 gap-8 px-5 sm:px-8 lg:grid-cols-12 lg:items-start lg:gap-10">
          <div data-reveal="scroll" className="lpj-reveal lg:col-span-5">
            <p className="text-[32px] leading-none font-extrabold tracking-[-0.03em] text-teal tabular-nums sm:text-[44px] lg:text-[56px]">
              10 dari 11
            </p>
            <h2 className="mt-4 text-[28px] leading-[1.15] font-bold tracking-[-0.02em] text-ink sm:text-[32px]">
              Bendahara kampus pernah merevisi LPJ.
            </h2>
          </div>

          <div
            data-reveal="scroll"
            style={{ transitionDelay: '80ms' }}
            className="lpj-reveal lg:col-span-7 lg:pt-2"
          >
            <p className="text-base leading-relaxed text-ink sm:text-xl sm:leading-relaxed">
              LPJin menandai selisih hitung, bukti yang belum lengkap, dan belanja di luar RAB sebelum buku kas disusun.
            </p>
            <p className="mt-4 text-sm leading-relaxed text-ink-secondary">
              Survei tim LPJin terhadap 11 bendahara dan mantan bendahara dari 7 kampus, Desember 2026.
            </p>
          </div>
        </div>
      </section>

      {/* Section 3: Uji Langsung & Tiga Gerbang Pemeriksaan */}
      <section id="cara-kerja" className="bg-surface py-16 sm:py-24">
        <div className="mx-auto w-full max-w-[1200px] px-5 sm:px-8">
          <div data-reveal="scroll" className="lpj-reveal max-w-2xl">
            <h2 className="text-[28px] leading-[1.15] font-extrabold tracking-[-0.02em] text-ink sm:text-[32px]">
              Tiga gerbang sebelum LPJ dikunci
            </h2>
            <p className="mt-3 text-base leading-relaxed text-ink-secondary">
              Bendahara memeriksa dan menyetujui setiap tahap. Laporan tidak pernah dikunci tanpa persetujuan manusia.
            </p>
          </div>

          {/* Interactive Live Workbench */}
          <div
            data-reveal="scroll"
            style={{ transitionDelay: '80ms' }}
            data-ui="true"
            className="lpj-reveal mt-10 rounded-[8px] border border-border-subtle bg-canvas p-5 sm:p-8"
          >
            <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
              <div className="lg:col-span-5">
                <h3 className="text-xl leading-snug font-bold text-ink">
                  Uji pemeriksaan nota terhadap RAB
                </h3>
                <p className="mt-2 text-base leading-relaxed text-ink-secondary">
                  Pilih bukti contoh atau ubah harga satuan nasi kotak untuk melihat bagaimana aturan LPJin bereaksi langsung.
                </p>

                <div className="mt-5 space-y-2" role="radiogroup" aria-label="Pilih nota contoh">
                  {WORKBENCH_RECEIPTS.map((item) => {
                    const active = selectedReceipt === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => setSelectedReceipt(item.id)}
                        className={`flex min-h-[48px] w-full flex-col items-start rounded-[6px] border px-4 py-3 text-left transition-colors ${
                          active
                            ? 'border-teal bg-teal-tint text-teal-deep'
                            : 'border-border-subtle bg-surface text-ink hover:bg-surface-subtle'
                        }`}
                      >
                        <span className="flex w-full items-center justify-between gap-2 text-base font-bold">
                          <span>{item.merchant}</span>
                          <span className="text-sm font-semibold tabular-nums">{item.kode}</span>
                        </span>
                        <span className="mt-0.5 text-sm text-ink-secondary">{item.ringkas}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="lg:col-span-7">
                <div className="flex h-full flex-col justify-between rounded-[8px] border border-border-subtle bg-surface p-5 sm:p-6">
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xl font-bold text-ink">
                        {activeReceiptMeta.merchant}
                      </p>
                      <span className="text-sm font-semibold text-ink-muted tabular-nums">
                        {activeReceiptMeta.kode}
                      </span>
                    </div>

                    {selectedReceipt === 'bkt-003' && (
                      <div className="mt-5 space-y-5">
                        <div className="rounded-[8px] bg-canvas p-4">
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <label htmlFor="workbench-harga" className="text-base font-semibold text-ink">
                              Harga satuan nasi kotak (10 kotak)
                            </label>
                            <span className="text-xl font-extrabold text-teal tabular-nums">
                              {formatRupiah(hargaSatuan)}
                            </span>
                          </div>

                          <div className="mt-4 flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() => setHargaSatuan((prev) => Math.max(20000, prev - 1000))}
                              aria-label="Kurangi harga satuan Rp1.000"
                              className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-[6px] border border-border-control bg-surface text-base font-bold text-ink hover:bg-surface-subtle"
                            >
                              -
                            </button>
                            <input
                              id="workbench-harga"
                              type="range"
                              min={20000}
                              max={35000}
                              step={1000}
                              value={hargaSatuan}
                              onChange={(e) => setHargaSatuan(Number(e.target.value))}
                              className="h-2 w-full cursor-pointer accent-teal"
                            />
                            <button
                              type="button"
                              onClick={() => setHargaSatuan((prev) => Math.min(35000, prev + 1000))}
                              aria-label="Tambah harga satuan Rp1.000"
                              className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-[6px] border border-border-control bg-surface text-base font-bold text-ink hover:bg-surface-subtle"
                            >
                              +
                            </button>
                          </div>

                          <div className="mt-3 flex flex-wrap justify-between gap-2 text-sm text-ink-secondary tabular-nums">
                            <span>Batas RAB POS-02: Rp25.000/kotak</span>
                            <span>Sisa pagu pos: Rp300.000</span>
                          </div>
                        </div>

                        <div className="space-y-2.5 text-base">
                          <div className="flex items-center justify-between gap-3">
                            <span className="text-ink-secondary">Total nota (10 kotak)</span>
                            <span className="font-bold text-ink tabular-nums">
                              {formatRupiah(totalNasiKotak)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-3">
                            <span className="text-ink-secondary">Selisih per kotak dari RAB</span>
                            <span className="font-bold text-ink tabular-nums">
                              {selisihSatuan > 0
                                ? `+${formatRupiah(selisihSatuan)}`
                                : selisihSatuan < 0
                                  ? formatRupiah(selisihSatuan)
                                  : 'Rp0'}
                            </span>
                          </div>
                        </div>

                        <div
                          className={`rounded-[6px] p-4 text-sm leading-relaxed font-semibold ${
                            melebihiPagu
                              ? 'bg-danger-bg text-danger-text'
                              : melebihiSatuan
                                ? 'bg-amber-tint text-amber-text'
                                : 'bg-ok-bg text-ok-text'
                          }`}
                        >
                          <div className="flex items-start gap-2.5">
                            {melebihiPagu ? (
                              <IconLock className="mt-0.5 h-4 w-4 shrink-0" />
                            ) : melebihiSatuan ? (
                              <IconAlert className="mt-0.5 h-4 w-4 shrink-0" />
                            ) : (
                              <IconCheck className="mt-0.5 h-4 w-4 shrink-0" />
                            )}
                            <div>
                              <p className="text-base font-bold">
                                {melebihiPagu
                                  ? 'R-03 Pagu pos terlampaui (Gerbang 2 terkunci)'
                                  : melebihiSatuan
                                    ? 'R-02 Peringatan harga satuan di atas RAB'
                                    : 'Sesuai batas harga dan pagu POS-02'}
                              </p>
                              <p className="mt-1 font-normal">
                                {melebihiPagu
                                  ? `Total ${formatRupiah(totalNasiKotak)} melebihi sisa pagu Rp300.000. Bendahara wajib memindahkan pos atau merevisi transaksi sebelum menyetujui Gerbang 2.`
                                  : melebihiSatuan
                                    ? `Harga satuan lebih tinggi ${formatRupiah(selisihSatuan)} per kotak. Bendahara dapat mengoreksi nominal atau menyiapkan draf klarifikasi ke panitia.`
                                    : 'Tidak ada selisih harga atau pelampauan pagu. Transaksi siap masuk ke buku kas.'}
                              </p>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    {selectedReceipt === 'bkt-004' && (
                      <div className="mt-5 space-y-4">
                        <div className="space-y-2.5 rounded-[8px] bg-canvas p-4 text-base">
                          <div className="flex items-center justify-between gap-3">
                            <span className="text-ink-secondary">Kertas HVS A4 (2 rim x Rp55.000)</span>
                            <span className="font-bold text-ink tabular-nums">Rp110.000</span>
                          </div>
                          <div className="flex items-center justify-between gap-3">
                            <span className="text-ink-secondary">Map dan spidol (1 paket)</span>
                            <span className="font-bold text-ink tabular-nums">Rp55.000</span>
                          </div>
                          <div className="flex items-center justify-between gap-3 rounded-[6px] bg-surface px-3 py-2">
                            <span className="font-semibold text-ink">Total rincian dibanding angka terbaca</span>
                            <span className="font-bold text-ink tabular-nums">Rp165.000 vs Rp175.000</span>
                          </div>
                        </div>
                        <div className="flex items-start gap-2.5 rounded-[6px] bg-amber-tint p-4 text-sm text-amber-text">
                          <IconAlert className="mt-0.5 h-4 w-4 shrink-0" />
                          <div>
                            <p className="text-base font-bold">R-01 Selisih hitung Rp10.000 (Keyakinan baca 62%)</p>
                            <p className="mt-1">
                              LPJin menghentikan proses di Gerbang 1 agar bendahara membandingkan angka langsung dengan foto nota asli.
                            </p>
                          </div>
                        </div>
                      </div>
                    )}

                    {selectedReceipt === 'bkt-005' && (
                      <div className="mt-5 space-y-4">
                        <div className="space-y-2.5 rounded-[8px] bg-canvas p-4 text-base">
                          <div className="flex items-center justify-between gap-3">
                            <span className="text-ink-secondary">Belanja: Cetak spanduk aula (4 lembar)</span>
                            <span className="font-bold text-ink tabular-nums">Rp480.000</span>
                          </div>
                          <div className="flex items-center justify-between gap-3">
                            <span className="text-ink-secondary">Kandidat 1</span>
                            <span className="font-semibold text-ink">POS-03 Spanduk dan Poster</span>
                          </div>
                          <div className="flex items-center justify-between gap-3">
                            <span className="text-ink-secondary">Kandidat 2</span>
                            <span className="font-semibold text-ink">POS-08 Dokumentasi dan Sertifikat</span>
                          </div>
                        </div>
                        <div className="flex items-start gap-2.5 rounded-[6px] bg-info-bg p-4 text-sm text-info-text">
                          <IconAlert className="mt-0.5 h-4 w-4 shrink-0" />
                          <div>
                            <p className="text-base font-bold">Pos RAB ambigu (Skor cocok 72%)</p>
                            <p className="mt-1">
                              LPJin tidak menebak pos anggaran secara sepihak. Bendahara memilih pos yang tepat di Gerbang 2.
                            </p>
                          </div>
                        </div>
                      </div>
                    )}

                    <p className="sr-only" aria-live="polite">
                      {liveRuleAnnouncement}
                    </p>
                  </div>

                  <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
                    <span className="text-sm text-ink-secondary">
                      Data contoh HMIF. Perubahan di sini tidak mengubah sesi kerja.
                    </span>
                    <Link
                      to={activeReceiptMeta.route}
                      className="inline-flex min-h-[44px] items-center rounded-[6px] bg-teal px-4 text-sm font-bold text-white transition-colors hover:bg-teal-deep"
                    >
                      {activeReceiptMeta.ctaLabel}
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* 3 Asymmetric Editorial Stage Rows */}
          <div className="mt-20 space-y-16 lg:space-y-24">
            {/* Stage 1: Gerbang Pertama */}
            <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-10">
              <div data-reveal="scroll" className="lpj-reveal lg:col-span-5">
                <h3 className="text-xl leading-snug font-bold text-ink">
                  Gerbang 1: Periksa pembacaan nota
                </h3>
                <p className="mt-3 text-base leading-relaxed text-ink-secondary">
                  Bandingkan foto nota asli berdampingan dengan angka hasil baca. Kolom dengan keyakinan rendah atau selisih hitung langsung disorot agar cepat dikoreksi.
                </p>
                <div className="mt-5">
                  <Link
                    to="/login"
                    className="inline-flex min-h-[44px] items-center rounded-[6px] border border-border-control bg-surface px-4 text-sm font-bold text-ink transition-colors hover:bg-surface-subtle"
                  >
                    Masuk untuk buka Gerbang 1
                  </Link>
                </div>
              </div>

              <div
                data-reveal="scroll"
                style={{ transitionDelay: '80ms' }}
                data-ui="true"
                className="lpj-reveal lg:col-span-7"
              >
                <div className="rounded-[8px] border border-border-subtle bg-canvas p-5 sm:p-6">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="rounded-[8px] border border-border-subtle bg-surface p-4">
                      <div className="flex items-center justify-between gap-2 text-sm text-ink-secondary">
                        <span className="font-semibold text-ink">Pratinjau nota</span>
                        <span className="tabular-nums">BKT-004</span>
                      </div>
                      <div className="mt-3 space-y-2 rounded-[6px] bg-paper p-3 text-sm">
                        <p className="font-bold text-ink">Toko Maju ATK</p>
                        <div className="flex justify-between text-ink-secondary tabular-nums">
                          <span>HVS A4 x 2</span>
                          <span>110.000</span>
                        </div>
                        <div className="flex justify-between text-ink-secondary tabular-nums">
                          <span>Map & spidol</span>
                          <span>55.000</span>
                        </div>
                        <div className="flex justify-between rounded-[4px] bg-amber-tint px-2 py-1 font-bold text-amber-text tabular-nums">
                          <span>Total tertulis</span>
                          <span>165.000</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-col justify-between rounded-[8px] border border-border-subtle bg-surface p-4">
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-ink">Nominal terbaca</span>
                          <span className="rounded-[4px] bg-amber-tint px-2 py-0.5 text-sm font-semibold text-amber-text tabular-nums">
                            Keyakinan 62%
                          </span>
                        </div>
                        <div className="rounded-[6px] border border-amber bg-amber-tint/50 px-3 py-2 text-base font-bold text-ink tabular-nums">
                          Rp175.000
                        </div>
                        <p className="text-sm text-ink-secondary">
                          Saran sistem: cocokkan ke total rincian Rp165.000.
                        </p>
                      </div>
                      <Link
                        to="/login"
                        className="mt-4 inline-flex min-h-[44px] w-full items-center justify-center rounded-[6px] bg-teal px-3 text-sm font-bold text-white transition-colors hover:bg-teal-deep"
                      >
                        Masuk untuk memeriksa
                      </Link>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Stage 2: Gerbang Kedua (alternating on desktop, text-first on mobile) */}
            <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-10">
              <div
                data-reveal="scroll"
                style={{ transitionDelay: '80ms' }}
                data-ui="true"
                className="lpj-reveal order-2 lg:order-1 lg:col-span-7"
              >
                <div className="rounded-[8px] border border-border-subtle bg-canvas p-5 sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-base font-bold text-ink">Perbandingan POS-02 Konsumsi Makan Siang</p>
                    <span className="rounded-[4px] bg-amber-tint px-2.5 py-1 text-sm font-semibold text-amber-text">
                      R-02 Peringatan
                    </span>
                  </div>

                  <div className="mt-4 space-y-2 rounded-[8px] border border-border-subtle bg-surface p-4 text-base">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-ink-secondary">Harga satuan RAB</span>
                      <span className="font-bold text-ink tabular-nums">Rp25.000</span>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-ink-secondary">Harga tercatat BKT-003</span>
                      <span className="font-bold text-amber-text tabular-nums">Rp30.000 (+Rp5.000)</span>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-[6px] bg-surface-subtle px-4 py-3 text-sm">
                    <span className="inline-flex items-center gap-2 font-semibold text-ink">
                      <IconLock className="h-4 w-4 shrink-0 text-ink-secondary" />
                      <span>Draf klarifikasi terkunci hingga Gerbang 2 disetujui</span>
                    </span>
                    <span className="font-semibold text-teal">Siap ditinjau</span>
                  </div>
                </div>
              </div>

              <div data-reveal="scroll" className="lpj-reveal order-1 lg:order-2 lg:col-span-5">
                <h3 className="text-xl leading-snug font-bold text-ink">
                  Gerbang 2: Cocokkan harga dan pagu RAB
                </h3>
                <p className="mt-3 text-base leading-relaxed text-ink-secondary">
                  Setiap transaksi diperiksa terhadap harga satuan, sisa pagu pos, tanggal kegiatan, dan kelengkapan struk. Jika pagu terlampaui, Gerbang 2 otomatis terkunci.
                </p>
                <div className="mt-5 flex flex-wrap gap-3">
                  <Link
                    to="/simulasi-rab"
                    className="inline-flex min-h-[44px] items-center rounded-[6px] border border-border-control bg-surface px-4 text-sm font-bold text-ink transition-colors hover:bg-surface-subtle"
                  >
                    Coba simulasi RAB
                  </Link>
                  <Link
                    to="/login"
                    className="inline-flex min-h-[44px] items-center rounded-[6px] bg-surface-subtle px-4 text-sm font-semibold text-ink transition-colors hover:bg-border-subtle/50"
                  >
                    Masuk ke Gerbang 2
                  </Link>
                </div>
              </div>
            </div>

            {/* Stage 3: Gerbang Ketiga */}
            <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-10">
              <div data-reveal="scroll" className="lpj-reveal lg:col-span-5">
                <h3 className="text-xl leading-snug font-bold text-ink">
                  Gerbang 3: Tinjau buku kas dan draf LPJ
                </h3>
                <p className="mt-3 text-base leading-relaxed text-ink-secondary">
                  Periksa empat lembar buku kas dan struktur bab LPJ beserta lembar pengesahan. Setelah disetujui bendahara, file Excel dan Word siap diunduh.
                </p>
                <div className="mt-5">
                  <Link
                    to="/login"
                    className="inline-flex min-h-[44px] items-center rounded-[6px] border border-border-control bg-surface px-4 text-sm font-bold text-ink transition-colors hover:bg-surface-subtle"
                  >
                    Masuk untuk buka Gerbang 3
                  </Link>
                </div>
              </div>

              <div
                data-reveal="scroll"
                style={{ transitionDelay: '80ms' }}
                data-ui="true"
                className="lpj-reveal lg:col-span-7"
              >
                <div className="rounded-[8px] border border-border-subtle bg-canvas p-5 sm:p-6">
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {['Ringkasan', 'Rincian Kas', 'Realisasi Pos', 'Daftar Bukti'].map((sheet, idx) => (
                      <div
                        key={sheet}
                        className={`rounded-[6px] px-3 py-2 text-center text-sm font-semibold ${
                          idx === 0
                            ? 'bg-teal text-white'
                            : 'border border-border-subtle bg-surface text-ink-secondary'
                        }`}
                      >
                        {sheet}
                      </div>
                    ))}
                  </div>

                  <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="rounded-[8px] border border-border-subtle bg-surface p-4">
                      <p className="text-sm text-ink-secondary">Total realisasi terverifikasi</p>
                      <p className="mt-1 text-xl font-extrabold text-ink tabular-nums">Rp2.532.500</p>
                      <p className="mt-1 text-sm text-ink-secondary tabular-nums">Dari pagu Rp5.000.000</p>
                    </div>
                    <div className="rounded-[8px] border border-border-subtle bg-surface p-4">
                      <p className="text-sm text-ink-secondary">Lembar pengesahan LPJ</p>
                      <p className="mt-1 text-base font-bold text-ink">Ketua, Bendahara, Pembina</p>
                      <p className="mt-1 text-sm font-semibold text-teal">Siap ekspor XLSX dan DOCX</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 4: Dua Studi Kasus Simulasi HMIF */}
      <section className="bg-canvas py-16 sm:py-20">
        <div className="mx-auto w-full max-w-[1200px] px-5 sm:px-8">
          <div data-reveal="scroll" className="lpj-reveal max-w-2xl">
            <p className="text-sm font-bold tracking-wide text-teal uppercase">
              Studi kasus simulasi HMIF
            </p>
            <h2 className="mt-2 text-[28px] leading-[1.15] font-extrabold tracking-[-0.02em] text-ink sm:text-[32px]">
              Dua studi kasus pemeriksaan nota HMIF
            </h2>
            <p className="mt-3 text-base leading-relaxed text-ink-secondary">
              Contoh nyata dari data simulasi Workshop Web &amp; AI HMIF yang dapat Anda uji ulang secara langsung.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-2">
            <article
              data-reveal="scroll"
              className="lpj-reveal flex flex-col justify-between rounded-[8px] border border-border-subtle bg-surface p-6 sm:p-8"
            >
              <div>
                <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border-subtle pb-4">
                  <h3 className="text-xl leading-snug font-bold text-ink">
                    Koreksi selisih hitung nota
                  </h3>
                  <span className="text-sm font-semibold text-ink-muted tabular-nums">
                    BKT-004 Toko Maju
                  </span>
                </div>

                <dl className="mt-5 space-y-4 text-base leading-relaxed">
                  <div>
                    <dt className="text-sm font-bold text-ink">Masalah</dt>
                    <dd className="mt-1 text-ink-secondary">
                      Angka total terbaca Rp175.000, sedangkan jumlah rincian kertas HVS Rp110.000 dan map/spidol Rp55.000 adalah Rp165.000.
                    </dd>
                  </div>
                  <div>
                    <dt className="text-sm font-bold text-ink">Tindakan LPJin</dt>
                    <dd className="mt-1 text-ink-secondary">
                      Menahan proses di Gerbang 1 dengan sorotan selisih Rp10.000 dan tingkat keyakinan baca 62%.
                    </dd>
                  </div>
                  <div>
                    <dt className="text-sm font-bold text-ink">Hasil</dt>
                    <dd className="mt-1 text-ink-secondary">
                      Bendahara mencocokkan nominal langsung dengan foto nota asli sebelum buku kas dibuat.
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="mt-6 pt-2">
                <Link
                  to="/skenario"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-[6px] border border-border-control bg-surface px-4 text-sm font-bold text-ink transition-colors hover:bg-surface-subtle"
                >
                  <span>Lihat skenario verifikasi</span>
                  <IconArrowRight className="h-4 w-4 shrink-0" />
                </Link>
              </div>
            </article>

            <article
              data-reveal="scroll"
              style={{ transitionDelay: '80ms' }}
              className="lpj-reveal flex flex-col justify-between rounded-[8px] border border-border-subtle bg-surface p-6 sm:p-8"
            >
              <div>
                <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border-subtle pb-4">
                  <h3 className="text-xl leading-snug font-bold text-ink">
                    Pengendalian harga satuan dan pagu
                  </h3>
                  <span className="text-sm font-semibold text-ink-muted tabular-nums">
                    BKT-003 Dapur Rasa
                  </span>
                </div>

                <dl className="mt-5 space-y-4 text-base leading-relaxed">
                  <div>
                    <dt className="text-sm font-bold text-ink">Masalah</dt>
                    <dd className="mt-1 text-ink-secondary">
                      Pembelian 10 kotak makan siang tercatat Rp30.000/kotak, lebih tinggi Rp5.000 dari RAB POS-02 Rp25.000/kotak.
                    </dd>
                  </div>
                  <div>
                    <dt className="text-sm font-bold text-ink">Tindakan LPJin</dt>
                    <dd className="mt-1 text-ink-secondary">
                      Memicu peringatan R-02 dan mengunci Gerbang 2 otomatis jika total melampaui sisa pagu R-03, sementara draf klarifikasi terkunci hingga bendahara menyetujui.
                    </dd>
                  </div>
                  <div>
                    <dt className="text-sm font-bold text-ink">Hasil</dt>
                    <dd className="mt-1 text-ink-secondary">
                      Tidak ada pembengkakan pos yang lolos ke LPJ akhir.
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="mt-6 pt-2">
                <Link
                  to="/simulasi-rab"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-[6px] border border-border-control bg-surface px-4 text-sm font-bold text-ink transition-colors hover:bg-surface-subtle"
                >
                  <span>Uji di simulasi RAB</span>
                  <IconArrowRight className="h-4 w-4 shrink-0" />
                </Link>
              </div>
            </article>
          </div>
        </div>
      </section>

      {/* Section 5: Pertanyaan Umum (FAQ) */}
      <section id="faq" className="bg-surface py-16 sm:py-20">
        <div className="mx-auto w-full max-w-[1200px] px-5 sm:px-8">
          <div data-reveal="scroll" className="lpj-reveal max-w-2xl">
            <h2 className="text-[28px] leading-[1.15] font-extrabold tracking-[-0.02em] text-ink sm:text-[32px]">
              Pertanyaan yang sering diajukan
            </h2>
            <p className="mt-3 text-base leading-relaxed text-ink-secondary">
              Ringkasan biaya, kendali persetujuan bendahara, format berkas, keamanan data, dan waktu respons tim LPJin.
            </p>
          </div>

          <div
            data-reveal="scroll"
            style={{ transitionDelay: '80ms' }}
            className="lpj-reveal mt-10 divide-y divide-border-subtle rounded-[8px] border border-border-subtle bg-canvas"
          >
            <details className="group">
              <summary className="flex min-h-[56px] cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 text-base font-bold text-ink hover:bg-surface-subtle sm:px-6 [&::-webkit-details-marker]:hidden">
                <span>Apakah LPJin gratis digunakan organisasi kampus?</span>
                <span aria-hidden="true" className="shrink-0 text-xl leading-none font-semibold text-teal">
                  <span className="group-open:hidden">+</span>
                  <span className="hidden group-open:inline">-</span>
                </span>
              </summary>
              <div className="px-5 pb-5 text-base leading-relaxed text-ink-secondary sm:px-6">
                Ya. LPJin saat ini gratis untuk bendahara himpunan, UKM, dan panitia kegiatan kampus tanpa biaya langganan. Ketentuan lengkap tersedia di halaman{' '}
                <Link
                  to="/pengembalian-dana"
                  className="font-semibold text-teal underline underline-offset-4 hover:text-teal-deep"
                >
                  Kebijakan Pengembalian Dana
                </Link>
                .
              </div>
            </details>

            <details className="group">
              <summary className="flex min-h-[56px] cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 text-base font-bold text-ink hover:bg-surface-subtle sm:px-6 [&::-webkit-details-marker]:hidden">
                <span>Apakah LPJin mengunci laporan atau mengirim pesan tanpa persetujuan bendahara?</span>
                <span aria-hidden="true" className="shrink-0 text-xl leading-none font-semibold text-teal">
                  <span className="group-open:hidden">+</span>
                  <span className="hidden group-open:inline">-</span>
                </span>
              </summary>
              <div className="px-5 pb-5 text-base leading-relaxed text-ink-secondary sm:px-6">
                Tidak pernah. Proses berhenti di tiga gerbang (ekstraksi nota, kepatuhan RAB, dan pratinjau dokumen). Draf klarifikasi panitia dan finalisasi laporan baru terbuka setelah bendahara menyetujuinya.
              </div>
            </details>

            <details className="group">
              <summary className="flex min-h-[56px] cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 text-base font-bold text-ink hover:bg-surface-subtle sm:px-6 [&::-webkit-details-marker]:hidden">
                <span>Format bukti belanja dan file RAB apa saja yang didukung?</span>
                <span aria-hidden="true" className="shrink-0 text-xl leading-none font-semibold text-teal">
                  <span className="group-open:hidden">+</span>
                  <span className="hidden group-open:inline">-</span>
                </span>
              </summary>
              <div className="px-5 pb-5 text-base leading-relaxed text-ink-secondary sm:px-6">
                Bukti belanja mendukung foto JPEG, PNG, WebP, dan PDF hingga 5 MB per berkas. Rincian RAB dapat diinput langsung atau diimpor dari templat CSV/Excel.
              </div>
            </details>

            <details className="group">
              <summary className="flex min-h-[56px] cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 text-base font-bold text-ink hover:bg-surface-subtle sm:px-6 [&::-webkit-details-marker]:hidden">
                <span>Bagaimana keamanan data dan privasi sesuai UU PDP?</span>
                <span aria-hidden="true" className="shrink-0 text-xl leading-none font-semibold text-teal">
                  <span className="group-open:hidden">+</span>
                  <span className="hidden group-open:inline">-</span>
                </span>
              </summary>
              <div className="px-5 pb-5 text-base leading-relaxed text-ink-secondary sm:px-6">
                LPJin hanya mengumpulkan data yang dibutuhkan untuk autentikasi dan penyusunan LPJ. Berkas bukti disimpan di penyimpanan privat terenkripsi, akses dibatasi per organisasi, dan pengguna berhak meminta penghapusan data kapan saja melalui{' '}
                <Link
                  to="/privasi"
                  className="font-semibold text-teal underline underline-offset-4 hover:text-teal-deep"
                >
                  Kebijakan Privasi
                </Link>
                .
              </div>
            </details>

            <details className="group">
              <summary className="flex min-h-[56px] cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 text-base font-bold text-ink hover:bg-surface-subtle sm:px-6 [&::-webkit-details-marker]:hidden">
                <span>Berapa lama respons tim LPJin jika kami butuh bantuan?</span>
                <span aria-hidden="true" className="shrink-0 text-xl leading-none font-semibold text-teal">
                  <span className="group-open:hidden">+</span>
                  <span className="hidden group-open:inline">-</span>
                </span>
              </summary>
              <div className="px-5 pb-5 text-base leading-relaxed text-ink-secondary sm:px-6">
                Tim kami membalas pertanyaan atau kendala teknis maksimal dalam 1x24 jam pada hari kerja melalui email{' '}
                <a
                  href="mailto:ryandraa27@gmail.com"
                  className="font-semibold text-teal underline underline-offset-4 hover:text-teal-deep"
                >
                  ryandraa27@gmail.com
                </a>{' '}
                atau Instagram{' '}
                <a
                  href="https://www.instagram.com/lpj1in"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-teal underline underline-offset-4 hover:text-teal-deep"
                >
                  @lpj1in
                </a>
                .
              </div>
            </details>
          </div>
        </div>
      </section>

      {/* Section 6: Closing CTA Band */}
      <section className="bg-paper py-16 sm:py-20">
        <div
          data-reveal="scroll"
          className="lpj-reveal mx-auto grid w-full max-w-[1200px] grid-cols-1 items-center gap-8 px-5 sm:px-8 lg:grid-cols-12"
        >
          <div className="lg:col-span-7">
            <h2 className="text-[28px] leading-[1.15] font-extrabold tracking-[-0.02em] text-ink sm:text-[32px]">
              Mulai susun LPJ kegiatan lebih tenang.
            </h2>
            <p className="mt-3 text-base leading-relaxed text-ink-secondary">
              Buat akun gratis untuk ruang kerja organisasi Anda atau uji dulu aturan kepatuhan di simulasi RAB terbuka.
            </p>
            <p className="mt-4 text-base leading-relaxed text-ink-secondary">
              Butuh bantuan onboarding organisasi? Tim LPJin membalas maksimal 1x24 jam hari kerja di{' '}
              <a
                href="mailto:ryandraa27@gmail.com"
                className="font-semibold text-teal underline underline-offset-4 hover:text-teal-deep"
              >
                ryandraa27@gmail.com
              </a>
              .
            </p>
          </div>
          <div className="flex flex-wrap gap-3 lg:col-span-5 lg:justify-end">
            <Link
              to="/register"
              className="inline-flex min-h-[48px] items-center justify-center rounded-[6px] bg-teal px-5 text-base font-bold text-white transition-colors hover:bg-teal-deep"
            >
              Buat akun gratis
            </Link>
            <Link
              to="/simulasi-rab"
              className="inline-flex min-h-[48px] items-center justify-center rounded-[6px] border border-border-control bg-surface px-5 text-base font-semibold text-ink transition-colors hover:bg-surface-subtle"
            >
              Coba simulasi RAB
            </Link>
          </div>
        </div>
      </section>
    </main>
  );
};

export default LandingBelowFold;
