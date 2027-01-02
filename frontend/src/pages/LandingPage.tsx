import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useAppStore } from '../features/demo/demoStore';
import { usePageMeta } from '../lib/meta';
import { formatRupiah } from '../lib/format';
import { PublicFooter, PublicHeader } from '../components/PublicLayout';
import {
  IconAlert,
  IconArrowRight,
  IconCheck,
  IconLock,
} from '../components/Icons';

type WorkbenchReceiptId = 'bkt-004' | 'bkt-003' | 'bkt-005';

const WORKBENCH_RECEIPTS: {
  id: WorkbenchReceiptId;
  kode: string;
  merchant: string;
  ringkas: string;
  route: string;
}[] = [
  {
    id: 'bkt-003',
    kode: 'BKT-003',
    merchant: 'Dapur Rasa Catering',
    ringkas: 'Uji harga satuan dan batas pagu POS-02',
    route: '/kegiatan/keg-workshop-2026/gerbang-2',
  },
  {
    id: 'bkt-004',
    kode: 'BKT-004',
    merchant: 'Toko Maju',
    ringkas: 'Selisih hitung Rp10.000 pada rincian nota',
    route: '/kegiatan/keg-workshop-2026/gerbang-1?bukti=BKT-004',
  },
  {
    id: 'bkt-005',
    kode: 'BKT-005',
    merchant: 'Percetakan Bintang',
    ringkas: 'Dua kandidat pos RAB perlu dipilih bendahara',
    route: '/kegiatan/keg-workshop-2026/gerbang-2',
  },
];

const HARGA_RAB_NASI_KOTAK = 25000;
const QTY_NASI_KOTAK = 10;
const SISA_PAGU_POS_02 = 300000;

export const LandingPage: React.FC = () => {
  usePageMeta(
    'LPJin: Dari nota panitia ke laporan akhir',
    'Cocokkan bukti belanja dengan RAB hingga harga satuan. Periksa buku kas dan LPJ sebelum diserahkan.',
  );

  const navigate = useNavigate();
  const { loginDemo } = useAppStore();
  const pageRef = useRef<HTMLDivElement>(null);

  const [heroCorrected, setHeroCorrected] = useState(false);
  const [selectedReceipt, setSelectedReceipt] = useState<WorkbenchReceiptId>('bkt-003');
  const [hargaSatuan, setHargaSatuan] = useState(30000);

  useEffect(() => {
    const root = pageRef.current;
    if (!root) return;

    const revealEls = Array.from(root.querySelectorAll<HTMLElement>('.lpj-reveal'));
    const heroMediaEls = Array.from(root.querySelectorAll<HTMLElement>('.lpj-hero-media'));
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (reducedMotion || typeof IntersectionObserver === 'undefined') {
      revealEls.forEach((el) => el.classList.add('lpj-visible'));
      heroMediaEls.forEach((el) => el.classList.add('lpj-visible'));
      return;
    }

    const heroReveals = revealEls.filter((el) => el.dataset.reveal === 'hero');
    const scrollReveals = revealEls.filter((el) => el.dataset.reveal !== 'hero');

    let raf2 = 0;
    const raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        heroMediaEls.forEach((el) => el.classList.add('lpj-visible'));
        heroReveals.forEach((el) => el.classList.add('lpj-visible'));
      });
    });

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
      window.cancelAnimationFrame(raf1);
      window.cancelAnimationFrame(raf2);
      observer.disconnect();
    };
  }, []);

  const openDemoPath = (path: string) => {
    loginDemo('bendahara');
    navigate(path);
  };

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
    <div ref={pageRef} className="flex min-h-dvh flex-col bg-canvas text-ink">
      {/* Section 1: Hero dengan foto kampus dan fragmen produk BKT-004 */}
      <section className="relative flex min-h-[600px] flex-col overflow-hidden bg-[#101413] text-white lg:min-h-[660px]">
        <picture className="pointer-events-none absolute inset-0 block h-full w-full">
          <source srcSet="/hero-campus.webp" type="image/webp" />
          <img
            src="/hero-campus.jpg"
            alt="Mahasiswa panitia kegiatan kampus memeriksa nota belanja dan anggaran kegiatan"
            width={1600}
            height={728}
            fetchPriority="high"
            className="lpj-hero-media h-full w-full object-cover object-center md:object-[64%_center]"
          />
        </picture>

        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'linear-gradient(90deg, rgba(16,20,19,0.88) 0%, rgba(16,20,19,0.68) 54%, rgba(16,20,19,0.34) 100%)',
          }}
          aria-hidden="true"
        />

        <PublicHeader overlay />

        <div className="relative z-10 mx-auto flex w-full max-w-[1200px] flex-1 items-center px-5 pt-8 pb-12 sm:px-8 sm:pt-12 sm:pb-16">
          <div className="grid w-full grid-cols-1 items-end gap-8 lg:grid-cols-12 lg:gap-10">
            <div className="lg:col-span-7">
              <h1 className="max-w-[16ch] text-[32px] leading-[1.08] font-extrabold tracking-[-0.025em] text-white sm:text-[44px] lg:text-[56px]">
                Dari nota panitia ke laporan akhir.
              </h1>
              <p className="mt-5 max-w-[46ch] text-base leading-relaxed text-white/90 sm:text-xl sm:leading-relaxed">
                Cocokkan bukti belanja dengan RAB hingga harga satuan. Periksa buku kas dan LPJ sebelum diserahkan.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => openDemoPath('/kegiatan/keg-workshop-2026/gerbang-1')}
                  className="focus-on-dark inline-flex min-h-[48px] items-center justify-center gap-2 rounded-[6px] bg-white px-5 text-base font-bold text-ink transition-colors hover:bg-surface-subtle"
                >
                  <span>Coba demo LPJin</span>
                  <IconArrowRight className="h-4 w-4 shrink-0" />
                </button>
                <Link
                  to="/register"
                  className="focus-on-dark inline-flex min-h-[48px] items-center justify-center rounded-[6px] border border-white/60 bg-[#101413]/70 px-5 text-base font-semibold text-white transition-colors hover:bg-[#101413]/90"
                >
                  Buat akun
                </Link>
              </div>
            </div>

            <div
              data-reveal="hero"
              style={{ transitionDelay: '220ms' }}
              className="lpj-reveal lg:col-span-5"
            >
              <div
                data-ui="true"
                className="w-full overflow-hidden rounded-[8px] border border-border-subtle bg-surface text-ink"
              >
                <div className="p-5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-xl font-bold text-ink">Toko Maju</p>
                    <span className="text-sm font-semibold text-ink-muted tabular-nums">
                      BKT-004 (Contoh demo)
                    </span>
                  </div>

                  <div className="mt-4 space-y-2.5 text-base">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-ink-secondary">Nominal terbaca</span>
                      <span className="font-bold text-ink tabular-nums">
                        {heroCorrected ? 'Rp165.000' : 'Rp175.000'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-ink-secondary">Total rincian nota</span>
                      <span className="font-bold text-ink tabular-nums">Rp165.000</span>
                    </div>
                  </div>
                </div>

                <div
                  aria-live="polite"
                  className={`flex items-center justify-between gap-3 px-5 py-3 text-sm font-bold ${
                    heroCorrected ? 'bg-ok-bg text-ok-text' : 'bg-amber-tint text-amber-text'
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    {heroCorrected ? (
                      <IconCheck className="h-4 w-4 shrink-0" />
                    ) : (
                      <IconAlert className="h-4 w-4 shrink-0" />
                    )}
                    <span>
                      {heroCorrected ? 'Cocok dengan rincian nota' : 'Selisih hitung Rp10.000'}
                    </span>
                  </span>
                  <span className="tabular-nums">{heroCorrected ? 'Rp0' : '+Rp10.000'}</span>
                </div>

                <div className="grid grid-cols-1 gap-2 bg-surface-subtle p-3 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setHeroCorrected((prev) => !prev)}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-[6px] bg-teal px-3 text-sm font-bold text-white transition-colors hover:bg-teal-deep"
                  >
                    {heroCorrected ? 'Kembalikan Rp175.000' : 'Koreksi ke Rp165.000'}
                  </button>
                  <button
                    type="button"
                    onClick={() => openDemoPath('/kegiatan/keg-workshop-2026/gerbang-1?bukti=BKT-004')}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-[6px] border border-border-control bg-surface px-3 text-sm font-semibold text-ink transition-colors hover:bg-canvas"
                  >
                    Periksa di Gerbang 1
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <main id="konten-utama" className="flex-1">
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
                      <button
                        type="button"
                        onClick={() => openDemoPath(activeReceiptMeta.route)}
                        className="inline-flex min-h-[44px] items-center rounded-[6px] bg-teal px-4 text-sm font-bold text-white transition-colors hover:bg-teal-deep"
                      >
                        Buka di ruang kerja demo
                      </button>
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
                    <button
                      type="button"
                      onClick={() => openDemoPath('/kegiatan/keg-workshop-2026/gerbang-1?bukti=BKT-004')}
                      className="inline-flex min-h-[44px] items-center rounded-[6px] border border-border-control bg-surface px-4 text-sm font-bold text-ink transition-colors hover:bg-surface-subtle"
                    >
                      Buka Gerbang 1
                    </button>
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
                        <button
                          type="button"
                          onClick={() => openDemoPath('/kegiatan/keg-workshop-2026/gerbang-1?bukti=BKT-004')}
                          className="mt-4 inline-flex min-h-[44px] w-full items-center justify-center rounded-[6px] bg-teal px-3 text-sm font-bold text-white transition-colors hover:bg-teal-deep"
                        >
                          Koreksi nominal di Gerbang 1
                        </button>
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
                    <button
                      type="button"
                      onClick={() => openDemoPath('/kegiatan/keg-workshop-2026/gerbang-2')}
                      className="inline-flex min-h-[44px] items-center rounded-[6px] border border-border-control bg-surface px-4 text-sm font-bold text-ink transition-colors hover:bg-surface-subtle"
                    >
                      Buka Gerbang 2
                    </button>
                    <Link
                      to="/simulasi-rab"
                      className="inline-flex min-h-[44px] items-center rounded-[6px] bg-surface-subtle px-4 text-sm font-semibold text-ink transition-colors hover:bg-border-subtle/50"
                    >
                      Coba simulasi RAB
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
                    <button
                      type="button"
                      onClick={() => openDemoPath('/kegiatan/keg-workshop-2026/gerbang-3')}
                      className="inline-flex min-h-[44px] items-center rounded-[6px] border border-border-control bg-surface px-4 text-sm font-bold text-ink transition-colors hover:bg-surface-subtle"
                    >
                      Buka Gerbang 3
                    </button>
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

        {/* Section 4: Closing CTA Band */}
        <section className="bg-paper py-16 sm:py-20">
          <div
            data-reveal="scroll"
            className="lpj-reveal mx-auto grid w-full max-w-[1200px] grid-cols-1 items-center gap-8 px-5 sm:px-8 lg:grid-cols-12"
          >
            <div className="lg:col-span-7">
              <h2 className="text-[28px] leading-[1.15] font-extrabold tracking-[-0.02em] text-ink sm:text-[32px]">
                Coba alur lengkap dengan data HMIF.
              </h2>
              <p className="mt-3 text-base leading-relaxed text-ink-secondary">
                Masuk langsung tanpa pendaftaran untuk menguji koreksi nota, pemeriksaan RAB, dan penyusunan buku kas.
              </p>
            </div>
            <div className="flex flex-wrap gap-3 lg:col-span-5 lg:justify-end">
              <button
                type="button"
                onClick={() => openDemoPath('/kegiatan/keg-workshop-2026/gerbang-1')}
                className="inline-flex min-h-[48px] items-center justify-center rounded-[6px] bg-teal px-5 text-base font-bold text-white transition-colors hover:bg-teal-deep"
              >
                Mulai demo bendahara
              </button>
              <Link
                to="/skenario"
                className="inline-flex min-h-[48px] items-center justify-center rounded-[6px] border border-border-control bg-surface px-5 text-base font-semibold text-ink transition-colors hover:bg-surface-subtle"
              >
                Lihat semua skenario
              </Link>
            </div>
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
};
