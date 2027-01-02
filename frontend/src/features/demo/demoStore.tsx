import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type {
  AgentTimelineItem,
  AturanBukti,
  Bukti,
  Dokumen,
  JejakAudit,
  Kegiatan,
  Klarifikasi,
  Organisasi,
  Peran,
  PosRAB,
  Temuan,
  Transaksi,
  UserSession,
} from '../../lib/types';
import { api, ApiError } from '../../lib/api';
import { authLogout } from '../../lib/authApi';
import { safeImageUrl } from '../../lib/sanitize';
import { getSupabaseClient, isSupabaseConfigured } from '../../lib/supabase';

const PUBLIC_UNAUTH_PATHS = new Set(['/', '/skenario', '/simulasi-rab']);

const EMPTY_ORG: Organisasi = {
  id: '',
  nama: 'Ruang Kerja LPJin',
  institusi: '',
  peran: 'bendahara',
};

const EMPTY_ATURAN: AturanBukti = {
  kegiatan_id: '',
  toleransi_hari_pra: 7,
  toleransi_hari_pasca: 3,
  ambang_wajib_stempel_ttd: 200000,
  ambang_wajib_rincian_qris: 50000,
  toleransi_selisih_harga_persen: 10,
  maks_biaya_admin: 10000,
  perlu_periksa_ulang: false,
};

function toPeran(raw?: string | null): Peran {
  return raw === 'peninjau' ? 'peninjau' : 'bendahara';
}

const toUserSession = (sbSession: {
  access_token: string;
  user: { id: string; email?: string; user_metadata?: Record<string, unknown> };
}): UserSession => {
  const meta = sbSession.user.user_metadata || {};
  const fullName =
    (typeof meta.full_name === 'string' && meta.full_name.trim()) ||
    (typeof meta.name === 'string' && meta.name.trim()) ||
    sbSession.user.email ||
    'Pengguna';
  return {
    mode: 'live',
    userId: sbSession.user.id,
    email: sbSession.user.email || '',
    nama: fullName,
    peran: 'bendahara',
    accessToken: sbSession.access_token,
  };
};

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError && err.message) return err.message;
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

interface AppStoreValue {
  session: UserSession | null;
  authReady: boolean;
  ensureAuthReady: () => void;
  workspaceLoading: boolean;
  workspaceError: string | null;
  detailLoading: boolean;
  detailError: string | null;
  loadedKegiatanId: string | null;
  drawerOpen: boolean;
  setDrawerOpen: (v: boolean) => void;
  sseFallbackPolling: boolean;
  organisasi: Organisasi[];
  activeOrg: Organisasi;
  kegiatanList: Kegiatan[];
  aturan: AturanBukti;
  posRAB: PosRAB[];
  buktiList: Bukti[];
  transaksiList: Transaksi[];
  temuanList: Temuan[];
  klarifikasiList: Klarifikasi[];
  dokumenList: Dokumen[];
  auditLogs: JejakAudit[];
  timeline: AgentTimelineItem[];
  reloadWorkspace: () => Promise<void>;
  loadKegiatanDetail: (kegiatanId: string, force?: boolean) => Promise<void>;
  logout: () => void;
  createKegiatan: (k: Omit<Kegiatan, 'id' | 'organisasi_id' | 'status'>) => Promise<Kegiatan>;
  addPosRAB: (
    p: Omit<PosRAB, 'id' | 'kegiatan_id' | 'total_anggaran' | 'total_realisasi' | 'sisa_pagu_pos'>,
    kegiatanId?: string,
  ) => Promise<PosRAB>;
  updatePosRAB: (posId: string, patch: Partial<PosRAB>, kegiatanId?: string) => Promise<PosRAB>;
  importRab: (file: File, kegiatanId?: string) => Promise<{ count: number; warnings: string[] }>;
  deletePosRAB: (id: string, kegiatanId?: string) => Promise<void>;
  updateAturan: (a: AturanBukti, kegiatanId?: string) => Promise<AturanBukti>;
  uploadBukti: (
    file: File,
    meta?: {
      nama_panitia?: string;
      kontak_wa?: string;
      email_panitia?: string;
      catatan_pengunggah?: string;
      kualitas_peringatan?: string;
      previewUrl?: string;
    },
    kegiatanId?: string,
  ) => Promise<Bukti[]>;
  deleteBukti: (id: string, kegiatanId?: string) => Promise<void>;
  getBuktiSignedUrl: (buktiId: string, kegiatanId?: string) => Promise<string | undefined>;
  runAgentExtraction: (instruksi: string, kegiatanId?: string) => Promise<number>;
  updateTransaksi: (id: string, patch: Partial<Transaksi>, kegiatanId?: string) => Promise<Transaksi>;
  splitTransaksi: (
    id: string,
    parts: { uraian: string; total_nominal: number; kategori: Transaksi['kategori'] }[],
    kegiatanId?: string,
  ) => Promise<{ error: string | null; firstNewId?: string }>;
  createManualTransaksi: (
    buktiId: string,
    data: {
      tanggal_transaksi: string;
      nama_merchant: string;
      uraian: string;
      total_nominal: number;
      kategori: Transaksi['kategori'];
    },
    kegiatanId?: string,
  ) => Promise<string | null>;
  approveCleanBatchGate1: (kegiatanId?: string) => Promise<number>;
  approveGate1AndAnalyze: (kegiatanId?: string) => Promise<string | null>;
  overridePosRAB: (txId: string, posId: string | null, kegiatanId?: string) => Promise<void>;
  decideTemuan: (
    temuanId: string,
    keputusan: 'diterima' | 'ditolak' | 'dikoreksi',
    alasan?: string,
    kegiatanId?: string,
  ) => Promise<string | null>;
  approveGate2AndBuildDocs: (kegiatanId?: string) => Promise<string | null>;
  updateKlarifikasiStatus: (
    id: string,
    status: Klarifikasi['status'],
    channel?: 'copy' | 'whatsapp' | 'email',
    catatan?: string,
    kegiatanId?: string,
  ) => Promise<string | null>;
  getDokumenDownloadUrl: (docId: string, kegiatanId?: string) => Promise<string | undefined>;
  decideGate3: (
    aksi: 'setuju' | 'revisi',
    catatan?: string,
    kegiatanId?: string,
  ) => Promise<string | null>;
}

const AppStoreContext = createContext<AppStoreValue | null>(null);

export const AppStoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<UserSession | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(!isSupabaseConfigured);
  const [shouldHydrateAuth, setShouldHydrateAuth] = useState<boolean>(
    () =>
      isSupabaseConfigured &&
      typeof window !== 'undefined' &&
      !PUBLIC_UNAUTH_PATHS.has(window.location.pathname),
  );
  const [workspaceLoading, setWorkspaceLoading] = useState(false);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [loadedKegiatanId, setLoadedKegiatanId] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [sseFallbackPolling] = useState(false);

  const [organisasi, setOrganisasi] = useState<Organisasi[]>([]);
  const [activeOrg, setActiveOrg] = useState<Organisasi>(EMPTY_ORG);
  const [kegiatanList, setKegiatanList] = useState<Kegiatan[]>([]);
  const [aturan, setAturan] = useState<AturanBukti>(EMPTY_ATURAN);
  const [posRAB, setPosRAB] = useState<PosRAB[]>([]);
  const [buktiList, setBuktiList] = useState<Bukti[]>([]);
  const [transaksiList, setTransaksiList] = useState<Transaksi[]>([]);
  const [temuanList, setTemuanList] = useState<Temuan[]>([]);
  const [klarifikasiList, setKlarifikasiList] = useState<Klarifikasi[]>([]);
  const [dokumenList, setDokumenList] = useState<Dokumen[]>([]);
  const [auditLogs, setAuditLogs] = useState<JejakAudit[]>([]);
  const [timeline, setTimeline] = useState<AgentTimelineItem[]>([]);

  const userGenRef = useRef(0);
  const detailReqRef = useRef(0);
  const activeUserIdRef = useRef<string | null>(null);
  const activeSessionRef = useRef<UserSession | null>(null);

  useEffect(() => {
    activeSessionRef.current = session;
  }, [session]);

  const clearDetailState = useCallback(() => {
    setAturan(EMPTY_ATURAN);
    setPosRAB([]);
    setBuktiList([]);
    setTransaksiList([]);
    setTemuanList([]);
    setKlarifikasiList([]);
    setDokumenList([]);
    setAuditLogs([]);
    setTimeline([]);
    setLoadedKegiatanId(null);
    setDetailError(null);
  }, []);

  const clearWorkspaceState = useCallback(() => {
    setOrganisasi([]);
    setActiveOrg(EMPTY_ORG);
    setKegiatanList([]);
    setWorkspaceError(null);
    setDrawerOpen(false);
    clearDetailState();
  }, [clearDetailState]);

  const resolveKegId = useCallback(
    (kegiatanId?: string): string => {
      const target = kegiatanId || loadedKegiatanId || kegiatanList[0]?.id || '';
      if (!target) {
        throw new Error('Kegiatan belum dipilih.');
      }
      return target;
    },
    [loadedKegiatanId, kegiatanList],
  );

  const ensureAuthReady = useCallback(() => {
    if (isSupabaseConfigured) {
      setShouldHydrateAuth(true);
    }
  }, []);

  useEffect(() => {
    if (!shouldHydrateAuth || !isSupabaseConfigured) return;

    let active = true;
    let unsubscribe: (() => void) | null = null;

    void (async () => {
      try {
        const supabase = await getSupabaseClient();
        if (!active || !supabase) return;

        const { data } = await supabase.auth.getSession();
        if (!active) return;
        setSession(data.session ? toUserSession(data.session) : null);

        const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
          if (!active) return;
          setSession((prev) => {
            if (!nextSession) return null;
            const next = toUserSession(nextSession);
            // Pertahankan peran aktif jika userId sama
            if (prev && prev.userId === next.userId) {
              return { ...next, peran: prev.peran };
            }
            return next;
          });
        });
        unsubscribe = () => listener.subscription.unsubscribe();
      } finally {
        if (active) setAuthReady(true);
      }
    })();

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [shouldHydrateAuth]);

  const bootstrapUserWorkspace = useCallback(async (userId: string, userName: string) => {
    const gen = ++userGenRef.current;
    activeUserIdRef.current = userId;
    clearWorkspaceState();
    setWorkspaceLoading(true);
    setWorkspaceError(null);

    try {
      const me = await api.getMe();
      if (userGenRef.current !== gen) return;

      let orgs = Array.isArray(me?.organisasi) ? me.organisasi : [];
      if (orgs.length === 0) {
        const safeName = userName.trim();
        const orgName = safeName ? `Organisasi ${safeName}`.slice(0, 120) : 'Organisasi Saya';
        const createdOrg = await api.createOrganisasi({
          nama: orgName,
          institusi: 'Organisasi Mahasiswa',
        });
        if (userGenRef.current !== gen) return;
        orgs = [{ ...createdOrg, peran: toPeran(createdOrg.peran) }];
      }

      const normalizedOrgs: Organisasi[] = orgs.map((o) => ({
        ...o,
        peran: toPeran(o.peran),
      }));
      const primaryOrg = normalizedOrgs[0] || EMPTY_ORG;
      const kegs = primaryOrg.id ? await api.listKegiatan(primaryOrg.id) : [];
      if (userGenRef.current !== gen) return;

      setOrganisasi(normalizedOrgs);
      setActiveOrg(primaryOrg);
      setKegiatanList(Array.isArray(kegs) ? kegs : []);
      setSession((prev) =>
        prev && prev.userId === userId ? { ...prev, peran: primaryOrg.peran } : prev,
      );
    } catch (err) {
      if (userGenRef.current !== gen) return;
      setWorkspaceError(
        getErrorMessage(err, 'Gagal memuat ruang kerja Anda. Periksa koneksi lalu coba lagi.'),
      );
    } finally {
      if (userGenRef.current === gen) {
        setWorkspaceLoading(false);
      }
    }
  }, [clearWorkspaceState]);

  // Isolasi ketat: reset penuh & muat ulang setiap userId berubah (login / ganti akun / logout)
  const currentUserId = session?.userId ?? null;
  useEffect(() => {
    if (!currentUserId) {
      userGenRef.current += 1;
      activeUserIdRef.current = null;
      clearWorkspaceState();
      setWorkspaceLoading(false);
      return;
    }
    const nameForOrg = activeSessionRef.current?.nama || '';
    void bootstrapUserWorkspace(currentUserId, nameForOrg);
  }, [currentUserId, bootstrapUserWorkspace, clearWorkspaceState]);

  const reloadWorkspace = useCallback(async () => {
    const s = activeSessionRef.current;
    if (!s?.userId) return;
    await bootstrapUserWorkspace(s.userId, s.nama);
  }, [bootstrapUserWorkspace]);

  const loadKegiatanDetail = useCallback(
    async (kegiatanId: string, force = false) => {
      if (!kegiatanId || !activeUserIdRef.current) return;
      if (!force && loadedKegiatanId === kegiatanId && !detailError) return;

      const reqId = ++detailReqRef.current;
      const expectedGen = userGenRef.current;
      if (loadedKegiatanId !== kegiatanId) {
        clearDetailState();
      }
      setDetailLoading(true);
      setDetailError(null);

      try {
        const [detail, rabs, buktis, txs, temuans, klarifikasis, dokumens, audits] =
          await Promise.all([
            api.getKegiatan(kegiatanId),
            api.listPosRAB(kegiatanId),
            api.listBukti(kegiatanId),
            api.listTransaksi(kegiatanId),
            api.listTemuan(kegiatanId),
            api.listKlarifikasi(kegiatanId),
            api.listDokumen(kegiatanId),
            api.listAuditLogs(kegiatanId),
          ]);

        if (detailReqRef.current !== reqId || userGenRef.current !== expectedGen) return;

        if (detail?.kegiatan) {
          setKegiatanList((prev) => {
            const exists = prev.some((k) => k.id === detail.kegiatan.id);
            return exists
              ? prev.map((k) => (k.id === detail.kegiatan.id ? detail.kegiatan : k))
              : [detail.kegiatan, ...prev];
          });
        }
        if (detail?.peran) {
          const peran = toPeran(detail.peran);
          setSession((prev) => (prev ? { ...prev, peran } : prev));
        }

        setAturan(detail?.aturan_bukti ?? { ...EMPTY_ATURAN, kegiatan_id: kegiatanId });
        setPosRAB(Array.isArray(rabs) ? rabs : []);
        setBuktiList(Array.isArray(buktis) ? buktis : []);
        setTransaksiList(Array.isArray(txs) ? txs : []);
        setTemuanList(Array.isArray(temuans) ? temuans : []);
        setKlarifikasiList(Array.isArray(klarifikasis) ? klarifikasis : []);
        setDokumenList(Array.isArray(dokumens) ? dokumens : []);
        setAuditLogs(Array.isArray(audits) ? audits : []);
        setLoadedKegiatanId(kegiatanId);
      } catch (err) {
        if (detailReqRef.current !== reqId || userGenRef.current !== expectedGen) return;
        setDetailError(getErrorMessage(err, 'Gagal memuat rincian kegiatan.'));
      } finally {
        if (detailReqRef.current === reqId && userGenRef.current === expectedGen) {
          setDetailLoading(false);
        }
      }
    },
    [loadedKegiatanId, detailError, clearDetailState],
  );

  const syncTimelineFromRun = useCallback(async (runId: string) => {
    try {
      const detail = await api.getAgentRun(runId);
      const items: AgentTimelineItem[] = (detail.eksekusi_tool || []).map((t) => ({
        id: t.id,
        tool: t.nama_tool,
        provider: t.provider_model || 'aturan-lpjin',
        status:
          t.status === 'failed'
            ? 'failed'
            : t.status === 'running'
              ? 'running'
              : 'done',
        summary: t.error_detail
          ? `${t.nama_tool}: ${t.error_detail}`
          : `Langkah ${t.nama_tool} selesai dijalankan.`,
        durasi_ms: t.durasi_ms ?? undefined,
        timestamp: t.created_at || new Date().toISOString(),
      }));
      if (detail.sesi?.status === 'waiting_gate') {
        items.push({
          id: `gate-${detail.sesi.id}`,
          tool: detail.sesi.tahap_aktif || 'gerbang_1',
          provider: 'aturan-lpjin',
          status: 'waiting_gate',
          summary: `Agen berhenti menunggu persetujuan bendahara (${detail.sesi.progres_selesai}/${detail.sesi.progres_total}).`,
          timestamp: detail.sesi.updated_at || new Date().toISOString(),
        });
      }
      if (items.length > 0) {
        setTimeline(items);
      }
    } catch {
      // Abaikan jika gagal memuat rincian sesi agen; data utama tetap dimuat ulang
    }
  }, []);

  const refreshAuditsQuiet = useCallback(async (kegiatanId: string) => {
    try {
      const audits = await api.listAuditLogs(kegiatanId);
      if (Array.isArray(audits)) setAuditLogs(audits);
    } catch {
      // Abaikan galat sekunder saat memperbarui audit
    }
  }, []);

  const logout = useCallback(() => {
    const token = activeSessionRef.current?.accessToken;
    userGenRef.current += 1;
    detailReqRef.current += 1;
    activeUserIdRef.current = null;
    clearWorkspaceState();
    setSession(null);
    void authLogout(token).catch(() => {});
    void getSupabaseClient().then((sb) => sb?.auth.signOut());
  }, [clearWorkspaceState]);

  const createKegiatan: AppStoreValue['createKegiatan'] = async (input) => {
    let orgId = activeOrg.id;
    if (!orgId) {
      const me = await api.getMe();
      let orgs = me.organisasi || [];
      if (orgs.length === 0) {
        const userName = activeSessionRef.current?.nama?.trim() || '';
        const createdOrg = await api.createOrganisasi({
          nama: userName ? `Organisasi ${userName}`.slice(0, 120) : 'Organisasi Saya',
          institusi: 'Organisasi Mahasiswa',
        });
        orgs = [{ ...createdOrg, peran: toPeran(createdOrg.peran) }];
      }
      const primary = { ...orgs[0], peran: toPeran(orgs[0].peran) };
      setOrganisasi(orgs.map((o) => ({ ...o, peran: toPeran(o.peran) })));
      setActiveOrg(primary);
      orgId = primary.id;
    }

    const created = await api.createKegiatan({
      ...input,
      organisasi_id: orgId,
    });
    setKegiatanList((prev) => [created, ...prev]);
    return created;
  };

  const addPosRAB: AppStoreValue['addPosRAB'] = async (p, kegiatanId) => {
    const targetId = resolveKegId(kegiatanId);
    const created = await api.createPosRAB(targetId, p);
    setPosRAB((prev) => [...prev, created]);
    void refreshAuditsQuiet(targetId);
    return created;
  };

  const updatePosRAB: AppStoreValue['updatePosRAB'] = async (posId, patch, kegiatanId) => {
    const targetId = resolveKegId(kegiatanId);
    const updated = await api.updatePosRAB(targetId, posId, patch);
    setPosRAB((prev) => prev.map((r) => (r.id === posId ? updated : r)));
    return updated;
  };

  const importRab: AppStoreValue['importRab'] = async (file, kegiatanId) => {
    const targetId = resolveKegId(kegiatanId);
    const res = await api.importRAB(targetId, file);
    const rows = Array.isArray(res?.pos_rab) ? res.pos_rab : [];
    setPosRAB(rows);
    void refreshAuditsQuiet(targetId);
    return { count: rows.length, warnings: Array.isArray(res?.warnings) ? res.warnings : [] };
  };

  const deletePosRAB: AppStoreValue['deletePosRAB'] = async (id, kegiatanId) => {
    const targetId = resolveKegId(kegiatanId);
    await api.deletePosRAB(targetId, id);
    setPosRAB((prev) => prev.filter((r) => r.id !== id));
    void refreshAuditsQuiet(targetId);
  };

  const updateAturan: AppStoreValue['updateAturan'] = async (next, kegiatanId) => {
    const targetId = resolveKegId(kegiatanId);
    const updated = await api.updateAturanBukti(targetId, next);
    setAturan(updated);
    void refreshAuditsQuiet(targetId);
    return updated;
  };

  const uploadBukti: AppStoreValue['uploadBukti'] = async (file, meta, kegiatanId) => {
    const targetId = resolveKegId(kegiatanId);
    const uploaded = await api.uploadBukti(targetId, file, meta);
    const safePreview = safeImageUrl(meta?.previewUrl);
    const withPreview = uploaded.map((b) => (safePreview ? { ...b, preview_url: safePreview } : b));
    setBuktiList((prev) => [...prev, ...withPreview]);
    return withPreview;
  };

  const deleteBukti: AppStoreValue['deleteBukti'] = async (id, kegiatanId) => {
    const targetId = resolveKegId(kegiatanId);
    await api.deleteBukti(targetId, id);
    setBuktiList((prev) => prev.filter((b) => b.id !== id));
    setTransaksiList((prev) => prev.filter((t) => t.bukti_id !== id));
  };

  const getBuktiSignedUrl: AppStoreValue['getBuktiSignedUrl'] = async (buktiId, kegiatanId) => {
    const targetId = resolveKegId(kegiatanId);
    const res = await api.getBuktiSignedUrl(targetId, buktiId);
    const safe = safeImageUrl(res?.signed_url);
    if (safe) {
      setBuktiList((prev) => prev.map((b) => (b.id === buktiId ? { ...b, preview_url: safe } : b)));
    }
    return safe;
  };

  const runAgentExtraction: AppStoreValue['runAgentExtraction'] = async (instruksi, kegiatanId) => {
    const targetId = resolveKegId(kegiatanId);
    const uploadedCount = buktiList.filter((b) => b.status_ekstraksi === 'uploaded').length;
    setDrawerOpen(true);

    const started = await api.startAgentRun(targetId, instruksi, 'susun_lpj');
    await Promise.all([
      started?.run_id ? syncTimelineFromRun(started.run_id) : Promise.resolve(),
      loadKegiatanDetail(targetId, true),
    ]);
    return uploadedCount;
  };

  const updateTransaksi: AppStoreValue['updateTransaksi'] = async (id, patch, kegiatanId) => {
    const targetId = resolveKegId(kegiatanId);
    const updated = await api.updateTransaksi(targetId, id, patch);
    setTransaksiList((prev) => prev.map((t) => (t.id === id ? updated : t)));
    void refreshAuditsQuiet(targetId);
    return updated;
  };

  const splitTransaksi: AppStoreValue['splitTransaksi'] = async (id, parts, kegiatanId) => {
    const targetId = resolveKegId(kegiatanId);
    try {
      const created = await api.splitTransaksi(targetId, id, parts);
      setTransaksiList((prev) => [...prev.filter((t) => t.id !== id), ...created]);
      void refreshAuditsQuiet(targetId);
      return { error: null, firstNewId: created[0]?.id };
    } catch (err) {
      return { error: getErrorMessage(err, 'Gagal memecah transaksi.') };
    }
  };

  const createManualTransaksi: AppStoreValue['createManualTransaksi'] = async (
    buktiId,
    data,
    kegiatanId,
  ) => {
    const targetId = resolveKegId(kegiatanId);
    const created = await api.createManualTransaksi(targetId, buktiId, data);
    setBuktiList((prev) =>
      prev.map((x) => (x.id === buktiId ? { ...x, status_ekstraksi: 'extracted' } : x)),
    );
    setTransaksiList((prev) => [...prev, created]);
    void refreshAuditsQuiet(targetId);
    return created.id;
  };

  const approveCleanBatchGate1: AppStoreValue['approveCleanBatchGate1'] = async (kegiatanId) => {
    const targetId = resolveKegId(kegiatanId);
    const eligible = transaksiList.filter((t) => {
      const minC = Math.min(
        t.confidence.tanggal_transaksi,
        t.confidence.nama_merchant,
        t.confidence.total_nominal,
        t.confidence.daftar_item,
      );
      return (
        t.status_gerbang_1 === 'menunggu' &&
        minC >= 0.9 &&
        !t.selisih_aritmetika &&
        !t.is_duplikat_hash &&
        t.total_nominal > 0 &&
        Boolean(t.tanggal_transaksi)
      );
    });
    if (eligible.length === 0) return 0;

    const updated = await Promise.all(
      eligible.map((tx) => api.updateTransaksi(targetId, tx.id, { status_gerbang_1: 'disetujui' })),
    );
    const byId = new Map(updated.map((u) => [u.id, u]));
    setTransaksiList((prev) => prev.map((t) => byId.get(t.id) ?? t));
    void refreshAuditsQuiet(targetId);
    return updated.length;
  };

  const approveGate1AndAnalyze: AppStoreValue['approveGate1AndAnalyze'] = async (kegiatanId) => {
    const targetId = resolveKegId(kegiatanId);
    try {
      const res = await api.decideGate1(targetId, { setujui_otomatis_keyakinan_tinggi: false });
      await Promise.all([
        res?.run_id ? syncTimelineFromRun(res.run_id) : Promise.resolve(),
        loadKegiatanDetail(targetId, true),
      ]);
      return null;
    } catch (err) {
      return getErrorMessage(err, 'Gagal menyetujui Gerbang 1.');
    }
  };

  const overridePosRAB: AppStoreValue['overridePosRAB'] = async (txId, posId, kegiatanId) => {
    const targetId = resolveKegId(kegiatanId);
    const updated = await api.updateTransaksi(targetId, txId, { pos_rab_id: posId });
    setTransaksiList((prev) => prev.map((t) => (t.id === txId ? updated : t)));
    const [rabs] = await Promise.all([api.listPosRAB(targetId), refreshAuditsQuiet(targetId)]);
    if (Array.isArray(rabs)) setPosRAB(rabs);
  };

  const decideTemuan: AppStoreValue['decideTemuan'] = async (
    temuanId,
    keputusan,
    alasan,
    kegiatanId,
  ) => {
    if (keputusan === 'ditolak' && (!alasan || alasan.trim().length < 10)) {
      return 'Menolak temuan wajib menyertakan alasan minimal 10 karakter.';
    }
    const targetId = resolveKegId(kegiatanId);
    try {
      const updated = await api.decideTemuan(targetId, temuanId, keputusan, alasan);
      setTemuanList((prev) => prev.map((tm) => (tm.id === temuanId ? updated : tm)));
      void refreshAuditsQuiet(targetId);
      return null;
    } catch (err) {
      return getErrorMessage(err, 'Gagal menyimpan keputusan temuan.');
    }
  };

  const approveGate2AndBuildDocs: AppStoreValue['approveGate2AndBuildDocs'] = async (kegiatanId) => {
    const targetId = resolveKegId(kegiatanId);
    try {
      const res = await api.decideGate2(targetId, []);
      await Promise.all([
        res?.run_id ? syncTimelineFromRun(res.run_id) : Promise.resolve(),
        loadKegiatanDetail(targetId, true),
      ]);
      return null;
    } catch (err) {
      return getErrorMessage(err, 'Gagal menyetujui Gerbang 2.');
    }
  };

  const updateKlarifikasiStatus: AppStoreValue['updateKlarifikasiStatus'] = async (
    id,
    status,
    channel,
    catatan,
    kegiatanId,
  ) => {
    const targetId = resolveKegId(kegiatanId);
    try {
      const updated = await api.updateKlarifikasi(targetId, id, {
        status,
        sent_channel: channel,
        catatan_balasan: catatan,
      });
      setKlarifikasiList((prev) => prev.map((kl) => (kl.id === id ? updated : kl)));
      void refreshAuditsQuiet(targetId);
      return null;
    } catch (err) {
      return getErrorMessage(err, 'Gagal memperbarui status klarifikasi.');
    }
  };

  const getDokumenDownloadUrl: AppStoreValue['getDokumenDownloadUrl'] = async (
    docId,
    kegiatanId,
  ) => {
    const targetId = resolveKegId(kegiatanId);
    const res = await api.downloadDokumenSignedUrl(targetId, docId);
    return safeImageUrl(res?.signed_url);
  };

  const decideGate3: AppStoreValue['decideGate3'] = async (aksi, catatan, kegiatanId) => {
    const targetId = resolveKegId(kegiatanId);
    if (aksi === 'revisi' && (!catatan || catatan.trim().length < 10)) {
      return 'Catatan revisi minimal 10 karakter.';
    }
    try {
      const res = await api.decideGate3(targetId, aksi, catatan);
      await Promise.all([
        res?.run_id ? syncTimelineFromRun(res.run_id) : Promise.resolve(),
        loadKegiatanDetail(targetId, true),
      ]);
      return null;
    } catch (err) {
      return getErrorMessage(err, 'Gagal memproses keputusan Gerbang 3.');
    }
  };

  return (
    <AppStoreContext.Provider
      value={{
        session,
        authReady,
        ensureAuthReady,
        workspaceLoading,
        workspaceError,
        detailLoading,
        detailError,
        loadedKegiatanId,
        drawerOpen,
        setDrawerOpen,
        sseFallbackPolling,
        organisasi,
        activeOrg,
        kegiatanList,
        aturan,
        posRAB,
        buktiList,
        transaksiList,
        temuanList,
        klarifikasiList,
        dokumenList,
        auditLogs,
        timeline,
        reloadWorkspace,
        loadKegiatanDetail,
        logout,
        createKegiatan,
        addPosRAB,
        updatePosRAB,
        importRab,
        deletePosRAB,
        updateAturan,
        uploadBukti,
        deleteBukti,
        getBuktiSignedUrl,
        runAgentExtraction,
        updateTransaksi,
        splitTransaksi,
        createManualTransaksi,
        approveCleanBatchGate1,
        approveGate1AndAnalyze,
        overridePosRAB,
        decideTemuan,
        approveGate2AndBuildDocs,
        updateKlarifikasiStatus,
        getDokumenDownloadUrl,
        decideGate3,
      }}
    >
      {children}
    </AppStoreContext.Provider>
  );
};

export function useAppStore(): AppStoreValue {
  const ctx = useContext(AppStoreContext);
  if (!ctx) throw new Error('useAppStore harus dipakai di dalam AppStoreProvider');
  return ctx;
}
