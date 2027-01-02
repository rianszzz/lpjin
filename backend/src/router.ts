import { randomUUID } from "node:crypto";
import { Elysia } from "elysia";
import { DeepSeekClient } from "./ai/deepseek";
import { loadConfig, type Config } from "./config";
import { AppError, errBadRequest, errFileTooLarge, errRateLimited } from "./domain/errors";
import type {
  AturanBukti,
  Kegiatan,
  PosRAB,
  Transaksi,
  UserContext,
} from "./domain/models";
import { verifySupabaseJWT } from "./middleware/auth";
import { Orchestrator } from "./orchestrator/orchestrator";
import { createSqlClient, PostgresRepo } from "./repo/postgres";
import { SupabaseStorage } from "./repo/storage";
import { createAuthRoutes } from "./routes/auth";
import { MAX_BATCH_UPLOAD_FILES, MAX_UPLOAD_FILE_BYTES } from "./rules/fileValidator";
import { generateRABTemplateXLSX } from "./rules/rabParser";
import { assertUUID } from "./rules/sanitize";
import { Service, type Gate2TemuanDecision } from "./service/service";

interface RateBucket {
  count: number;
  resetAt: number;
}

class MemoryRateLimiter {
  private readonly buckets = new Map<string, RateBucket>();
  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
  ) {}

  allow(key: string): boolean {
    const now = Date.now();
    if (this.buckets.size >= 2000) {
      for (const [k, v] of this.buckets) {
        if (now > v.resetAt) this.buckets.delete(k);
      }
      while (this.buckets.size >= 5000) {
        const oldest = this.buckets.keys().next().value;
        if (oldest === undefined) break;
        this.buckets.delete(oldest);
      }
    }
    const b = this.buckets.get(key);
    if (!b || now > b.resetAt) {
      if (b) this.buckets.delete(key);
      this.buckets.set(key, { count: 1, resetAt: now + this.windowMs });
      return true;
    }
    if (b.count >= this.limit) return false;
    b.count++;
    return true;
  }
}

function getClientIp(req: Request): string {
  const xff = req.headers.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = req.headers.get("x-real-ip")?.trim();
  return realIp || "unknown";
}

function applySecurityHeaders(
  headers: Record<string, string | number> | Headers,
  req: Request,
  allowedOrigins: Set<string>,
  isProd: boolean,
) {
  const setHdr = (k: string, v: string) => {
    if (headers instanceof Headers) {
      headers.set(k, v);
    } else {
      headers[k] = v;
    }
  };

  setHdr("x-content-type-options", "nosniff");
  setHdr("referrer-policy", "no-referrer");
  setHdr("x-frame-options", "DENY");
  setHdr("permissions-policy", "camera=(), microphone=(), geolocation=(), payment=()");
  setHdr("x-permitted-cross-domain-policies", "none");
  setHdr(
    "content-security-policy",
    "default-src 'self'; img-src 'self' data: blob: https:; style-src 'self' 'unsafe-inline'; connect-src 'self' https:;",
  );
  if (isProd) {
    setHdr("strict-transport-security", "max-age=31536000; includeSubDomains");
  }
  const pathname = new URL(req.url).pathname;
  if (pathname.startsWith("/api/v1") || pathname.startsWith("/api/auth")) {
    setHdr("cache-control", "no-store, private");
  }

  const origin = (req.headers.get("origin") ?? "").replace(/\/+$/, "");
  if (origin && allowedOrigins.has(origin)) {
    setHdr("access-control-allow-origin", origin);
    setHdr("vary", "Origin");
    setHdr("access-control-allow-credentials", "true");
    setHdr("access-control-allow-headers", "Authorization, Content-Type, Idempotency-Key");
    setHdr("access-control-allow-methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
  }
}

function envelope(data: unknown, reqId: string) {
  return { data, meta: { request_id: reqId } };
}

export function createApp(
  customConfig?: Config,
  customService?: Service,
  authFetchImpl?: typeof fetch,
) {
  const cfg = customConfig ?? loadConfig();
  const isProd = cfg.appEnv === "production";
  const allowedOrigins = new Set(cfg.allowedOrigins.filter((o) => o && o !== "*"));
  const readyzRL = new MemoryRateLimiter(30, 60_000);
  const preAuthIpRL = new MemoryRateLimiter(120, 60_000);
  const generalRL = new MemoryRateLimiter(60, 60_000);
  const expensiveRL = new MemoryRateLimiter(15, 60_000);
  const enforceExpensiveLimit = (userId: string) => {
    if (!expensiveRL.allow(`exp:${userId}`)) throw errRateLimited();
  };

  let svc = customService;
  if (!svc) {
    const sql = createSqlClient(cfg.databaseUrl);
    const repo = new PostgresRepo(sql);
    const storage = new SupabaseStorage(cfg.supabaseUrl, cfg.supabaseServiceRoleKey);
    const aiProvider = new DeepSeekClient(
      cfg.deepseekApiKey,
      cfg.deepseekBaseUrl,
      cfg.deepseekModel,
    );
    const orch = new Orchestrator(repo, storage, aiProvider, cfg.ocrWorkerConcurrency);
    svc = new Service(repo, storage, orch);
  }
  const service = svc;

  const api = new Elysia({ prefix: "/api/v1" })
    .resolve(async ({ request }): Promise<{ user: UserContext; requestId: string }> => {
      const requestId = request.headers.get("x-request-id") || randomUUID();
      if (!preAuthIpRL.allow(`ip:${getClientIp(request)}`)) {
        throw errRateLimited();
      }
      const user = await verifySupabaseJWT(request, cfg.supabaseJwtSecret, cfg.supabaseUrl);
      if (!generalRL.allow(`u:${user.userId}`)) {
        throw errRateLimited();
      }
      return { user, requestId };
    })
    .get("/me", async ({ user, requestId }) => envelope(await service.getMe(user), requestId))

    .post("/organisasi", async ({ user, body, requestId, set }) => {
      const b = (body ?? {}) as { nama?: string; singkatan?: string | null; institusi?: string };
      const org = await service.createOrganisasi(
        user,
        b.nama ?? "",
        b.singkatan ?? null,
        b.institusi ?? "",
      );
      set.status = 201;
      return envelope(org, requestId);
    })
    .get("/organisasi/:orgId", async ({ user, params, requestId }) =>
      envelope(
        await service.getOrganisasi(user.userId, assertUUID(params.orgId, "organisasi_id")),
        requestId,
      ),
    )

    .post("/kegiatan", async ({ user, body, requestId, set }) => {
      const b = (body ?? {}) as Partial<Kegiatan>;
      const res = await service.createKegiatan(user, {
        ...b,
        organisasi_id: assertUUID(b.organisasi_id ?? "", "organisasi_id"),
      });
      set.status = 201;
      return envelope(res, requestId);
    })
    .get("/kegiatan", async ({ user, query, requestId }) => {
      const rawOrgId = (query.organisasi_id as string) || "";
      const orgId = rawOrgId ? assertUUID(rawOrgId, "organisasi_id") : undefined;
      return envelope(await service.listKegiatan(user.userId, orgId), requestId);
    })
    .get("/kegiatan/:id", async ({ user, params, requestId }) =>
      envelope(
        await service.getKegiatan(user.userId, assertUUID(params.id, "kegiatan_id")),
        requestId,
      ),
    )
    .patch("/kegiatan/:id", async ({ user, params, body, requestId }) =>
      envelope(
        await service.updateKegiatan(
          user,
          assertUUID(params.id, "kegiatan_id"),
          (body ?? {}) as Partial<Kegiatan>,
        ),
        requestId,
      ),
    )

    .get("/kegiatan/:id/aturan-bukti", async ({ user, params, requestId }) =>
      envelope(
        await service.getAturanBukti(user.userId, assertUUID(params.id, "kegiatan_id")),
        requestId,
      ),
    )
    .put("/kegiatan/:id/aturan-bukti", async ({ user, params, body, requestId }) =>
      envelope(
        await service.updateAturanBukti(
          user,
          assertUUID(params.id, "kegiatan_id"),
          (body ?? {}) as Partial<AturanBukti>,
        ),
        requestId,
      ),
    )

    .get("/kegiatan/:id/rab/template", async ({ user, params, request }) => {
      await service.authorizeKegiatan(user.userId, assertUUID(params.id, "kegiatan_id"), false);
      const raw = await generateRABTemplateXLSX();
      const headers = new Headers({
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": 'attachment; filename="templat-rab-lpjin.xlsx"',
      });
      applySecurityHeaders(headers, request, allowedOrigins, isProd);
      return new Response(Buffer.from(raw), { status: 200, headers });
    })
    .post("/kegiatan/:id/rab/import", async ({ user, params, request, requestId }) => {
      const kegId = assertUUID(params.id, "kegiatan_id");
      enforceExpensiveLimit(user.userId);
      const form = await request.formData().catch(() => null);
      if (!form) {
        throw errBadRequest("Unggah file RAB menggunakan multipart/form-data (field: file).");
      }
      const file = form.get("file");
      if (!(file instanceof File)) {
        throw errBadRequest("Field 'file' wajib disertakan.");
      }
      if (file.size > MAX_UPLOAD_FILE_BYTES) {
        throw errFileTooLarge("File RAB melebihi batas 5 MB.");
      }
      const raw = new Uint8Array(await file.arrayBuffer());
      const res = await service.importRAB(user, kegId, file.name, raw);
      return envelope(res, requestId);
    })
    .get("/kegiatan/:id/rab", async ({ user, params, requestId }) =>
      envelope(
        await service.listPosRAB(user.userId, assertUUID(params.id, "kegiatan_id")),
        requestId,
      ),
    )
    .post("/kegiatan/:id/rab", async ({ user, params, body, requestId, set }) => {
      const res = await service.createPosRAB(
        user,
        assertUUID(params.id, "kegiatan_id"),
        (body ?? {}) as Partial<PosRAB>,
      );
      set.status = 201;
      return envelope(res, requestId);
    })
    .patch("/kegiatan/:id/rab/:posId", async ({ user, params, body, requestId }) =>
      envelope(
        await service.updatePosRAB(
          user,
          assertUUID(params.id, "kegiatan_id"),
          assertUUID(params.posId, "pos_rab_id"),
          (body ?? {}) as Partial<PosRAB>,
        ),
        requestId,
      ),
    )
    .delete("/kegiatan/:id/rab/:posId", async ({ user, params, requestId }) => {
      await service.deletePosRAB(
        user,
        assertUUID(params.id, "kegiatan_id"),
        assertUUID(params.posId, "pos_rab_id"),
      );
      return envelope({ deleted: true }, requestId);
    })

    .post("/kegiatan/:id/bukti", async ({ user, params, request, requestId, set }) => {
      const kegId = assertUUID(params.id, "kegiatan_id");
      enforceExpensiveLimit(user.userId);
      const form = await request.formData().catch(() => null);
      if (!form) {
        throw errBadRequest("Format unggah bukti harus multipart/form-data.");
      }
      const files = [
        ...form.getAll("files"),
        ...form.getAll("file"),
      ].filter((f): f is File => f instanceof File);
      if (files.length === 0) {
        throw errBadRequest("Minimal 1 file bukti wajib disertakan.");
      }
      if (files.length > MAX_BATCH_UPLOAD_FILES) {
        throw errBadRequest(`Maksimum ${MAX_BATCH_UPLOAD_FILES} file per permintaan unggah.`);
      }
      const meta = {
        namaPanitia: String(form.get("nama_panitia") ?? ""),
        kontakWA: String(form.get("kontak_wa") ?? ""),
        emailPanitia: String(form.get("email_panitia") ?? ""),
        catatanPengunggah: String(form.get("catatan_pengunggah") ?? ""),
        kualitasPeringatan: String(form.get("kualitas_peringatan") ?? ""),
      };
      const uploaded = [];
      for (const f of files) {
        if (f.size > MAX_UPLOAD_FILE_BYTES) {
          throw errFileTooLarge("Ukuran file melebihi batas maksimum 5 MB.");
        }
        const raw = new Uint8Array(await f.arrayBuffer());
        uploaded.push(await service.uploadBukti(user, kegId, f.name, raw, meta));
      }
      set.status = 201;
      return envelope(uploaded, requestId);
    })
    .get("/kegiatan/:id/bukti", async ({ user, params, requestId }) =>
      envelope(
        await service.listBukti(user.userId, assertUUID(params.id, "kegiatan_id")),
        requestId,
      ),
    )
    .get("/kegiatan/:id/bukti/:buktiId/signed-url", async ({ user, params, requestId }) => {
      const signed_url = await service.getBuktiSignedUrl(
        user.userId,
        assertUUID(params.id, "kegiatan_id"),
        assertUUID(params.buktiId, "bukti_id"),
      );
      return envelope({ signed_url, expires_in_sec: 900 }, requestId);
    })
    .delete("/kegiatan/:id/bukti/:buktiId", async ({ user, params, requestId }) => {
      await service.deleteBukti(
        user,
        assertUUID(params.id, "kegiatan_id"),
        assertUUID(params.buktiId, "bukti_id"),
      );
      return envelope({ deleted: true }, requestId);
    })
    .post(
      "/kegiatan/:id/bukti/:buktiId/manual-transaksi",
      async ({ user, params, body, requestId, set }) => {
        const b = (body ?? {}) as Partial<Transaksi>;
        if (b.pos_rab_id) assertUUID(b.pos_rab_id, "pos_rab_id");
        const res = await service.createManualTransaksi(
          user,
          assertUUID(params.id, "kegiatan_id"),
          assertUUID(params.buktiId, "bukti_id"),
          b,
        );
        set.status = 201;
        return envelope(res, requestId);
      },
    )

    .post("/kegiatan/:id/agent/runs", async ({ user, params, body, request, requestId, set }) => {
      const kegId = assertUUID(params.id, "kegiatan_id");
      enforceExpensiveLimit(user.userId);
      const b = (body ?? {}) as { instruksi?: string; mode?: string };
      const sesi = await service.startAgentRun(
        user,
        kegId,
        b.instruksi ?? "",
        b.mode ?? "",
        request.headers.get("idempotency-key") ?? "",
      );
      set.status = 202;
      return envelope(
        {
          run_id: sesi.id,
          status: sesi.status,
          events_url: `/api/v1/agent/runs/${sesi.id}/events`,
        },
        requestId,
      );
    })
    .get("/agent/runs/:runId", async ({ user, params, requestId }) =>
      envelope(
        await service.getAgentRun(user.userId, assertUUID(params.runId, "run_id")),
        requestId,
      ),
    )
    .get("/agent/runs/:runId/events", async ({ user, params, request }) => {
      const { sesi, eksekusi_tool } = await service.getAgentRun(
        user.userId,
        assertUUID(params.runId, "run_id"),
      );
      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        start(controller) {
          const send = (ev: string, data: unknown) => {
            controller.enqueue(
              encoder.encode(`event: ${ev}\ndata: ${JSON.stringify(data)}\n\n`),
            );
          };
          send("heartbeat", { ts: new Date().toISOString() });
          send("run.started", {
            run_id: sesi.id,
            tahap: sesi.tahap_aktif,
            total: sesi.progres_total,
          });
          for (const t of eksekusi_tool) {
            send(t.status === "failed" ? "tool.failed" : "tool.completed", {
              tool: t.nama_tool,
              durasi_ms: t.durasi_ms,
              status: t.status,
            });
          }
          if (sesi.status === "waiting_gate") {
            send("gate.waiting", {
              status_kegiatan: sesi.tahap_aktif,
              progres: `${sesi.progres_selesai}/${sesi.progres_total}`,
            });
          } else if (sesi.status === "failed") {
            send("run.failed", { error: sesi.error_message });
          }
          controller.close();
        },
      });

      const headers = new Headers({
        "Content-Type": "text/event-stream",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      });
      applySecurityHeaders(headers, request, allowedOrigins, isProd);
      headers.set("Cache-Control", "no-store, private");
      return new Response(stream, { status: 200, headers });
    })

    .get("/kegiatan/:id/transaksi", async ({ user, params, requestId }) =>
      envelope(
        await service.listTransaksi(user.userId, assertUUID(params.id, "kegiatan_id")),
        requestId,
      ),
    )
    .patch("/kegiatan/:id/transaksi/:txId", async ({ user, params, body, requestId }) => {
      const b = (body ?? {}) as Partial<Transaksi>;
      if (b.pos_rab_id) assertUUID(b.pos_rab_id, "pos_rab_id");
      return envelope(
        await service.updateTransaksi(
          user,
          assertUUID(params.id, "kegiatan_id"),
          assertUUID(params.txId, "transaksi_id"),
          b,
        ),
        requestId,
      );
    })
    .post("/kegiatan/:id/transaksi/:txId/split", async ({ user, params, body, requestId }) => {
      const b = (body ?? {}) as { parts?: Array<Partial<Transaksi>> };
      const parts = b.parts ?? [];
      for (const pt of parts) {
        if (pt.pos_rab_id) assertUUID(pt.pos_rab_id, "pos_rab_id");
      }
      return envelope(
        await service.splitTransaksi(
          user,
          assertUUID(params.id, "kegiatan_id"),
          assertUUID(params.txId, "transaksi_id"),
          parts,
        ),
        requestId,
      );
    })

    .post("/kegiatan/:id/gates/1/decide", async ({ user, params, body, request, requestId, set }) => {
      const kegId = assertUUID(params.id, "kegiatan_id");
      enforceExpensiveLimit(user.userId);
      const b = (body ?? {}) as {
        setujui_otomatis_keyakinan_tinggi?: boolean;
        catatan?: string;
      };
      const res = await service.decideGate1(
        user,
        kegId,
        request.headers.get("idempotency-key") ?? "",
        Boolean(b.setujui_otomatis_keyakinan_tinggi),
        b.catatan ?? "",
      );
      set.status = 202;
      return envelope(res, requestId);
    })

    .get("/kegiatan/:id/temuan", async ({ user, params, requestId }) =>
      envelope(
        await service.listTemuan(user.userId, assertUUID(params.id, "kegiatan_id")),
        requestId,
      ),
    )
    .patch("/kegiatan/:id/temuan/:temuanId", async ({ user, params, body, requestId }) => {
      const b = (body ?? {}) as { keputusan?: string; alasan?: string };
      return envelope(
        await service.decideTemuan(
          user,
          assertUUID(params.id, "kegiatan_id"),
          assertUUID(params.temuanId, "temuan_id"),
          b.keputusan ?? "",
          b.alasan ?? "",
        ),
        requestId,
      );
    })
    .post("/kegiatan/:id/gates/2/decide", async ({ user, params, body, request, requestId, set }) => {
      const kegId = assertUUID(params.id, "kegiatan_id");
      enforceExpensiveLimit(user.userId);
      const b = (body ?? {}) as { keputusan_temuan?: Gate2TemuanDecision[] };
      const decisions = (b.keputusan_temuan ?? []).map((d) => ({
        ...d,
        temuan_id: assertUUID(d.temuan_id, "temuan_id"),
      }));
      const res = await service.decideGate2(
        user,
        kegId,
        request.headers.get("idempotency-key") ?? "",
        decisions,
      );
      set.status = 202;
      return envelope(res, requestId);
    })

    .get("/kegiatan/:id/klarifikasi", async ({ user, params, requestId }) =>
      envelope(
        await service.listKlarifikasi(user.userId, assertUUID(params.id, "kegiatan_id")),
        requestId,
      ),
    )
    .patch("/kegiatan/:id/klarifikasi/:kId", async ({ user, params, body, requestId }) => {
      const b = (body ?? {}) as {
        status?: string;
        sent_channel?: string;
        catatan_balasan?: string;
      };
      return envelope(
        await service.updateKlarifikasi(
          user,
          assertUUID(params.id, "kegiatan_id"),
          assertUUID(params.kId, "klarifikasi_id"),
          b.status ?? "",
          b.sent_channel ?? "",
          b.catatan_balasan ?? "",
        ),
        requestId,
      );
    })

    .get("/kegiatan/:id/dokumen", async ({ user, params, requestId }) =>
      envelope(
        await service.listDokumen(user.userId, assertUUID(params.id, "kegiatan_id")),
        requestId,
      ),
    )
    .get("/kegiatan/:id/dokumen/:docId/preview", async ({ user, params, requestId }) =>
      envelope(
        await service.previewDokumen(
          user.userId,
          assertUUID(params.id, "kegiatan_id"),
          assertUUID(params.docId, "dokumen_id"),
        ),
        requestId,
      ),
    )
    .get("/kegiatan/:id/dokumen/:docId/download", async ({ user, params, requestId }) =>
      envelope(
        await service.downloadDokumenSignedUrl(
          user.userId,
          assertUUID(params.id, "kegiatan_id"),
          assertUUID(params.docId, "dokumen_id"),
        ),
        requestId,
      ),
    )
    .post("/kegiatan/:id/gates/3/decide", async ({ user, params, body, request, requestId, set }) => {
      const kegId = assertUUID(params.id, "kegiatan_id");
      enforceExpensiveLimit(user.userId);
      const b = (body ?? {}) as { aksi?: string; catatan?: string };
      const res = await service.decideGate3(
        user,
        kegId,
        request.headers.get("idempotency-key") ?? "",
        b.aksi ?? "",
        b.catatan ?? "",
      );
      set.status = b.aksi === "revisi" ? 202 : 200;
      return envelope(res, requestId);
    })

    // Append-only audit logs: hanya GET (SEC-14)
    .get("/kegiatan/:id/audit-logs", async ({ user, params, query, requestId }) =>
      envelope(
        await service.listAuditLogs(
          user.userId,
          assertUUID(params.id, "kegiatan_id"),
          (query.aktor_tipe as string) || "",
          (query.kategori as string) || "",
          (query.q as string) || "",
        ),
        requestId,
      ),
    );

  const app = new Elysia({ name: "lpjin-api" })
    .derive({ as: "global" }, ({ request, set }) => {
      const requestId = request.headers.get("x-request-id") || randomUUID();
      applySecurityHeaders(set.headers, request, allowedOrigins, isProd);
      return { requestId, startedAt: Date.now() };
    })
    .options("/*", ({ request, set }) => {
      applySecurityHeaders(set.headers, request, allowedOrigins, isProd);
      set.status = 204;
      return "";
    })
    .onError({ as: "global" }, ({ code, error, request, set }) => {
      applySecurityHeaders(set.headers, request, allowedOrigins, isProd);
      if (error instanceof AppError) {
        set.status = error.httpStatus;
        return { error: error.toJSON() };
      }
      if (code === "VALIDATION" || code === "PARSE") {
        set.status = 400;
        return {
          error: {
            code: "BAD_REQUEST",
            message: "Input tidak valid. Periksa kembali data yang Anda masukkan.",
          },
        };
      }
      const errObj = error as { status?: number; code?: string; cause?: { code?: string } };
      if (errObj.code === "22P02" || errObj.cause?.code === "22P02") {
        set.status = 400;
        return { error: { code: "BAD_REQUEST", message: "Format parameter ID tidak valid." } };
      }
      const status = typeof errObj.status === "number" ? errObj.status : 500;
      set.status = status;
      if (status === 404) {
        return { error: { code: "NOT_FOUND", message: "Endpoint tidak ditemukan." } };
      }
      return {
        error: {
          code: status >= 500 ? "INTERNAL_ERROR" : "BAD_REQUEST",
          message:
            status >= 500
              ? "Terjadi kesalahan internal pada server."
              : "Permintaan tidak valid.",
        },
      };
    })
    .onAfterResponse({ as: "global" }, ({ request, set, requestId, startedAt }) => {
      const url = new URL(request.url);
      if (cfg.appEnv !== "test") {
        console.log(
          JSON.stringify({
            msg: "http_request",
            request_id: requestId,
            method: request.method,
            path: url.pathname,
            status: set.status ?? 200,
            durasi_ms: Date.now() - startedAt,
          }),
        );
      }
    })
    .get("/", () => ({
      service: "lpjin-api",
      runtime: "bun-elysia",
      health: "/healthz",
      readiness: "/readyz",
    }))
    .get("/healthz", () => ({ status: "ok" }))
    .get("/readyz", async ({ request, set }) => {
      if (!readyzRL.allow(`ip:${getClientIp(request)}`)) {
        throw errRateLimited();
      }
      try {
        await service.ping();
        return { status: "ready" };
      } catch {
        set.status = 503;
        return {
          error: {
            code: "DB_UNAVAILABLE",
            message: "Basis data tidak dapat dijangkau.",
          },
        };
      }
    })
    .use(createAuthRoutes(cfg, { fetchImpl: authFetchImpl }))
    .use(api);

  return app;
}
