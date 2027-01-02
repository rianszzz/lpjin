import React from 'react';
import { Link } from 'react-router';
import { usePageMeta } from '../lib/meta';
import { openCookiePreferences } from '../lib/analytics';
import { Breadcrumbs, PublicFooter, PublicHeader } from '../components/PublicLayout';
import { IconInstagram, IconMail } from '../components/Icons';

export type LegalKind = 'privacy' | 'terms' | 'cookies' | 'refund';

interface LegalMeta {
  title: string;
  pageTitle: string;
  description: string;
  lead: string;
  path: string;
}

const LEGAL_META: Record<LegalKind, LegalMeta> = {
  privacy: {
    title: 'Kebijakan Privasi',
    pageTitle: 'Kebijakan Privasi | LPJin',
    description:
      'Penjelasan pengumpulan data minimal, tujuan pemrosesan, keamanan penyimpanan, dan hak subjek data LPJin sesuai UU PDP.',
    lead: 'LPJin hanya mengumpulkan data yang dibutuhkan untuk autentikasi akun, verifikasi nota, dan penyusunan buku kas serta LPJ organisasi kampus.',
    path: '/privasi',
  },
  terms: {
    title: 'Syarat & Ketentuan',
    pageTitle: 'Syarat & Ketentuan | LPJin',
    description:
      'Ketentuan penggunaan layanan LPJin untuk organisasi mahasiswa dan panitia kegiatan kampus di Republik Indonesia.',
    lead: 'Ketentuan ini mengatur penggunaan aplikasi LPJin beserta batas tanggung jawab antara sistem pemeriksa dan pengurus organisasi.',
    path: '/syarat-ketentuan',
  },
  cookies: {
    title: 'Kebijakan Cookie',
    pageTitle: 'Kebijakan Cookie | LPJin',
    description:
      'Daftar penyimpanan esensial dan analitik opsional (opt-in) yang digunakan LPJin serta cara mengubah preferensi cookie.',
    lead: 'LPJin memisahkan penyimpanan esensial agar aplikasi berjalan dan analitik opsional yang hanya aktif atas persetujuan Anda.',
    path: '/cookie',
  },
  refund: {
    title: 'Kebijakan Pengembalian Dana',
    pageTitle: 'Kebijakan Pengembalian Dana | LPJin',
    description:
      'Informasi status gratis LPJin saat ini dan ketentuan pembatalan serta pengembalian dana apabila paket berbayar tersedia di masa depan.',
    lead: 'LPJin saat ini gratis sepenuhnya untuk organisasi kampus tanpa biaya langganan maupun penagihan.',
    path: '/pengembalian-dana',
  },
};

const LEGAL_LINKS: { kind: LegalKind; label: string; to: string }[] = [
  { kind: 'privacy', label: 'Kebijakan Privasi', to: '/privasi' },
  { kind: 'terms', label: 'Syarat & Ketentuan', to: '/syarat-ketentuan' },
  { kind: 'cookies', label: 'Kebijakan Cookie', to: '/cookie' },
  { kind: 'refund', label: 'Pengembalian Dana', to: '/pengembalian-dana' },
];

export const LegalPage: React.FC<{ kind: LegalKind }> = ({ kind }) => {
  const meta = LEGAL_META[kind];
  usePageMeta(meta.pageTitle, meta.description);

  return (
    <div className="flex min-h-dvh flex-col bg-canvas text-ink">
      <PublicHeader />

      <main
        id="konten-utama"
        className="mx-auto w-full max-w-[1200px] flex-1 px-5 py-10 sm:px-8 sm:py-14"
      >
        <Breadcrumbs
          items={[
            { label: 'Beranda', to: '/' },
            { label: meta.title },
          ]}
        />

        <div className="grid gap-8 lg:grid-cols-12">
          <article className="rounded-[8px] border border-border-subtle bg-surface p-6 sm:p-10 lg:col-span-8">
            <p className="text-xs font-semibold tracking-wide text-teal uppercase">
              Dokumen Legal LPJin
            </p>
            <h1 className="mt-2 text-[28px] leading-[1.15] font-extrabold tracking-[-0.02em] text-ink sm:text-[34px]">
              {meta.title}
            </h1>
            <p className="mt-3 text-base leading-relaxed text-ink-secondary">{meta.lead}</p>
            <p className="mt-2 text-xs text-ink-secondary">
              Pengelola: Tim Kami Ke Sini Naik Onta, Universitas Gunadarma, Depok. Berlaku berdasarkan hukum Republik Indonesia.
            </p>

            <div className="mt-8 space-y-8 border-t border-border-subtle pt-8 text-base leading-relaxed text-ink-secondary">
              {kind === 'privacy' && (
                <>
                  <section>
                    <h2 className="text-lg font-bold text-ink">1. Data minimal yang dikumpulkan</h2>
                    <p className="mt-2">
                      Kami menerapkan prinsip pengumpulan data minimal. Data yang diproses LPJin terbatas pada:
                    </p>
                    <ul className="mt-3 list-disc space-y-1.5 pl-5">
                      <li>Nama lengkap dan alamat email akun untuk keperluan masuk dan identifikasi bendahara atau panitia.</li>
                      <li>Rincian Rencana Anggaran Biaya (RAB), pos pengeluaran, dan catatan kegiatan yang Anda masukkan.</li>
                      <li>Foto atau dokumen bukti transaksi (nota, struk, kuitansi) yang Anda unggah sendiri untuk pemeriksaan.</li>
                    </ul>
                    <p className="mt-3">
                      LPJin tidak mengumpulkan Nomor Induk Kependudukan (NIK), tanggal lahir, kata sandi rekening bank, maupun data kartu pembayaran.
                    </p>
                  </section>

                  <section>
                    <h2 className="text-lg font-bold text-ink">2. Tujuan pemrosesan data</h2>
                    <ul className="mt-2 list-disc space-y-1.5 pl-5">
                      <li>Autentikasi sesi dan pengelolaan akses ruang kerja menggunakan Supabase Auth.</li>
                      <li>Pembacaan dan pencocokan rincian nota terhadap pos dan harga satuan RAB kegiatan.</li>
                      <li>Penyusunan buku kas, rekapitulasi realisasi, serta draf LPJ yang siap ditinjau bendahara.</li>
                    </ul>
                  </section>

                  <section>
                    <h2 className="text-lg font-bold text-ink">3. Hak subjek data sesuai UU PDP</h2>
                    <p className="mt-2">
                      Sesuai Undang-Undang Nomor 27 Tahun 2022 tentang Pelindungan Data Pribadi (UU PDP) dan UU ITE, Anda berhak untuk:
                    </p>
                    <ul className="mt-3 list-disc space-y-1.5 pl-5">
                      <li>Meminta akses dan salinan data akun maupun dokumen kegiatan yang tersimpan di LPJin.</li>
                      <li>Memperbaiki data profil atau rincian catatan yang tidak akurat.</li>
                      <li>Meminta penghapusan akun beserta seluruh data kegiatan dan bukti transaksi terkait.</li>
                    </ul>
                    <p className="mt-3">
                      Kirimkan permintaan melalui email ke{' '}
                      <a href="mailto:ryandraa27@gmail.com" className="font-semibold text-teal underline">
                        ryandraa27@gmail.com
                      </a>
                      . Tim kami memberikan respons maksimal 1x24 jam pada hari kerja.
                    </p>
                  </section>

                  <section>
                    <h2 className="text-lg font-bold text-ink">4. Keamanan dan penyimpanan data</h2>
                    <p className="mt-2">
                      Seluruh pengiriman data dilindungi enkripsi TLS. Berkas bukti belanja disimpan pada private storage bucket dengan tautan akses terbatas, dan basis data menerapkan kebijakan Row-Level Security (RLS) PostgreSQL agar data setiap organisasi hanya dapat diakses oleh akun yang berwenang.
                    </p>
                  </section>
                </>
              )}

              {kind === 'terms' && (
                <>
                  <section>
                    <h2 className="text-lg font-bold text-ink">1. Ruang lingkup layanan</h2>
                    <p className="mt-2">
                      LPJin dikelola oleh Tim Kami Ke Sini Naik Onta (Universitas Gunadarma, Depok) sebagai aplikasi bantu pemeriksaan nota belanja, kepatuhan RAB, serta penyusunan buku kas dan LPJ bagi organisasi mahasiswa dan panitia kegiatan kampus.
                    </p>
                  </section>

                  <section>
                    <h2 className="text-lg font-bold text-ink">2. Tanggung jawab pengguna dan persetujuan akhir</h2>
                    <p className="mt-2">
                      Pengguna bertanggung jawab penuh atas keaslian, kelengkapan, dan kebenaran setiap bukti belanja maupun rincian RAB yang diunggah ke LPJin.
                    </p>
                    <p className="mt-3">
                      LPJin berfungsi sebagai alat bantu pemeriksaan. Keputusan persetujuan akhir pada Gerbang 1 (verifikasi bukti transaksi), Gerbang 2 (kecocokan pos dan plafon RAB), serta Gerbang 3 (pengesahan buku kas dan LPJ) sepenuhnya tetap berada di tangan bendahara dan pengurus organisasi yang bersangkutan.
                    </p>
                  </section>

                  <section>
                    <h2 className="text-lg font-bold text-ink">3. Larangan penyalahgunaan</h2>
                    <ul className="mt-2 list-disc space-y-1.5 pl-5">
                      <li>Dilarang mengunggah nota palsu, dokumen rekayasa, atau materi yang melanggar hukum.</li>
                      <li>Dilarang mencoba mengakses data milik organisasi lain, membypass mekanisme autentikasi, atau mengganggu ketersediaan layanan.</li>
                      <li>Dilarang menggunakan LPJin untuk aktivitas penipuan atau penyalahgunaan dana kegiatan.</li>
                    </ul>
                  </section>

                  <section>
                    <h2 className="text-lg font-bold text-ink">4. Hukum yang berlaku</h2>
                    <p className="mt-2">
                      Syarat dan ketentuan ini diatur serta ditafsirkan berdasarkan hukum Republik Indonesia, termasuk UU No. 27 Tahun 2022 tentang Pelindungan Data Pribadi (UU PDP) dan Undang-Undang Informasi dan Transaksi Elektronik (UU ITE).
                    </p>
                  </section>
                </>
              )}

              {kind === 'cookies' && (
                <>
                  <section>
                    <h2 className="text-lg font-bold text-ink">1. Jenis penyimpanan yang digunakan</h2>
                    <p className="mt-2">
                      LPJin hanya memakai penyimpanan lokal dan cookie seperlunya. Anda dapat mengatur persetujuan analitik kapan saja tanpa mengganggu fungsi utama aplikasi.
                    </p>

                    <div className="mt-4 overflow-x-auto rounded-[6px] border border-border-subtle">
                      <table className="w-full min-w-[520px] border-collapse text-left text-sm">
                        <thead className="bg-surface-subtle text-ink">
                          <tr>
                            <th className="border-b border-border-subtle px-4 py-3 font-bold">Kategori</th>
                            <th className="border-b border-border-subtle px-4 py-3 font-bold">Contoh penyimpanan</th>
                            <th className="border-b border-border-subtle px-4 py-3 font-bold">Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr className="border-b border-border-subtle">
                            <td className="px-4 py-3 font-semibold text-ink">Esensial</td>
                            <td className="px-4 py-3">
                              Sesi autentikasi Supabase Auth dan penyimpanan preferensi cookie lokal agar akun tetap masuk dan pengaturan privasi Anda diingat.
                            </td>
                            <td className="px-4 py-3 font-semibold text-teal">Selalu aktif</td>
                          </tr>
                          <tr>
                            <td className="px-4 py-3 font-semibold text-ink">Analitik opsional</td>
                            <td className="px-4 py-3">
                              Google Analytics 4 (GA4) dengan anonimisasi IP untuk statistik kunjungan agregat. Tidak memuat data nota atau isi LPJ.
                            </td>
                            <td className="px-4 py-3">
                              Hanya aktif jika konfigurasi analitik terpasang dan Anda menekan tombol Terima semua.
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </section>

                  <section>
                    <h2 className="text-lg font-bold text-ink">2. Mengubah preferensi cookie</h2>
                    <p className="mt-2">
                      Anda dapat memilih hanya esensial atau mengubah pilihan persetujuan cookie Anda sewaktu-waktu melalui tombol di bawah ini atau tautan Preferensi cookie di bagian footer.
                    </p>
                    <div className="mt-4">
                      <button
                        type="button"
                        onClick={() => openCookiePreferences()}
                        className="inline-flex min-h-[44px] items-center justify-center rounded-[6px] bg-teal px-5 text-sm font-bold text-white transition-colors hover:bg-teal-deep"
                      >
                        Ubah preferensi cookie
                      </button>
                    </div>
                  </section>
                </>
              )}

              {kind === 'refund' && (
                <>
                  <section>
                    <h2 className="text-lg font-bold text-ink">1. Status layanan saat ini (100% gratis)</h2>
                    <p className="mt-2">
                      Saat ini LPJin disediakan 100% gratis untuk organisasi mahasiswa dan panitia kegiatan kampus tanpa biaya langganan, tanpa biaya aktivasi, dan tanpa pemrosesan pembayaran. Karena tidak ada penagihan yang berjalan, pengguna tidak dikenakan biaya apa pun saat memakai fitur LPJin.
                    </p>
                  </section>

                  <section>
                    <h2 className="text-lg font-bold text-ink">2. Ketentuan jika paket berbayar tersedia di masa depan</h2>
                    <p className="mt-2">
                      Apabila di kemudian hari LPJin menghadirkan paket berbayar atau layanan tambahan berbayar untuk institusi, ketentuan standar berikut akan berlaku:
                    </p>
                    <ul className="mt-3 list-disc space-y-1.5 pl-5">
                      <li>Pengguna dapat membatalkan langganan kapan saja sebelum periode penagihan berikutnya.</li>
                      <li>Permohonan pengembalian dana dapat diajukan dalam jangka waktu 14 hari kalender sejak tanggal pembayaran pertama.</li>
                      <li>Pengajuan dikirim melalui email ke{' '}
                        <a href="mailto:ryandraa27@gmail.com" className="font-semibold text-teal underline">
                          ryandraa27@gmail.com
                        </a>{' '}
                        dengan mencantumkan email akun dan bukti pembayaran, dengan respons tim dukungan maksimal 1x24 jam pada hari kerja.
                      </li>
                    </ul>
                  </section>
                </>
              )}
            </div>
          </article>

          <aside className="space-y-6 lg:col-span-4">
            <div className="rounded-[8px] border border-border-subtle bg-surface p-6">
              <h2 className="text-base font-bold text-ink">Dokumen terkait</h2>
              <ul className="mt-3 space-y-1">
                {LEGAL_LINKS.map((item) => {
                  const active = item.kind === kind;
                  return (
                    <li key={item.to}>
                      <Link
                        to={item.to}
                        aria-current={active ? 'page' : undefined}
                        className={`flex min-h-[44px] items-center rounded-[6px] px-3 text-sm font-semibold transition-colors ${
                          active
                            ? 'bg-teal/10 text-teal'
                            : 'text-ink-secondary hover:bg-surface-subtle hover:text-ink'
                        }`}
                      >
                        {item.label}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div className="rounded-[8px] border border-border-subtle bg-surface p-6">
              <h2 className="text-base font-bold text-ink">Kontak pengelola</h2>
              <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
                Tim Kami Ke Sini Naik Onta, Universitas Gunadarma, Jl. Margonda Raya No. 100, Depok, Jawa Barat.
              </p>
              <div className="mt-3 flex flex-col gap-1 text-sm">
                <a
                  href="mailto:ryandraa27@gmail.com"
                  className="inline-flex min-h-[44px] items-center gap-2 font-semibold text-teal underline"
                >
                  <IconMail className="h-4 w-4 shrink-0" />
                  <span>ryandraa27@gmail.com</span>
                </a>
                <a
                  href="https://www.instagram.com/lpj1in"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] items-center gap-2 font-semibold text-ink hover:text-teal"
                >
                  <IconInstagram className="h-4 w-4 shrink-0 text-teal" />
                  <span>@lpj1in</span>
                </a>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-ink-secondary">
                Respons tim dukungan maksimal 1x24 jam pada hari kerja.
              </p>
            </div>
          </aside>
        </div>
      </main>

      <PublicFooter />
    </div>
  );
};
