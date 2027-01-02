import { describe, expect, test } from "bun:test";
import { SignJWT } from "jose";
import { loadConfig, type Config } from "../src/config";
import { AppError } from "../src/domain/errors";
import type { Kegiatan, PosRAB, Transaksi, UserContext } from "../src/domain/models";
import type { Orchestrator } from "../src/orchestrator/orchestrator";
import type { PostgresRepo } from "../src/repo/postgres";
import type { StorageClient } from "../src/repo/storage";
import { createApp } from "../src/router";
import { Service } from "../src/service/service";

const testConfig: Config = {
  port: 8080,
  appEnv: "test",
  databaseUrl: "",
  supabaseUrl: "https://example.supabase.co",
  supabaseServiceRoleKey: "dummy",
  supabaseJwtSecret: "super-secret-test-jwt-signing-key-32bytes!",
  deepseekApiKey: "",
  deepseekBaseUrl: "https://api.zrouter.dev/v1",
  deepseekModel: "deepseek-v4.1-flash",
  allowedOrigins: ["https://lpjin-app.pages.dev"],
  ocrWorkerConcurrency: 4,
};

async function signTestJWT(opts?: {
  sub?: string;
  aud?: string | null;
  role?: string | null;
  iss?: string | null;
  expOffsetSec?: number;
}) {
  const payload: Record<string, unknown> = {
    sub: opts?.sub ?? "11111111-1111-4111-8111-111111111111",
    email: "a@b.com",
  };
  if (opts?.role !== null) payload.role = opts?.role ?? "authenticated";

  let builder = new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setExpirationTime(Math.floor(Date.now() / 1000) + (opts?.expOffsetSec ?? 3600));

  if (opts?.aud !== null) builder = builder.setAudience(opts?.aud ?? "authenticated");
  if (opts?.iss !== null) builder = builder.setIssuer(opts?.iss ?? `${testConfig.supabaseUrl}/auth/v1`);
  return builder.sign(new TextEncoder().encode(testConfig.supabaseJwtSecret));
}

describe("Elysia HTTP Router, Auth JWT, Security Headers & CORS", () => {
  const app = createApp(testConfig);

  test("GET /healthz returns 200 ok with security headers", async () => {
    const res = await app.handle(new Request("http://localhost/healthz"));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("x-frame-options")).toBe("DENY");
    expect(res.headers.get("permissions-policy")).toBe(
      "camera=(), microphone=(), geolocation=(), payment=()",
    );
    expect(res.headers.get("x-permitted-cross-domain-policies")).toBe("none");
  });

  test("CORS allows configured origin, blocks unauthorized origin, and never reflects wildcard '*'", async () => {
    const okRes = await app.handle(
      new Request("http://localhost/healthz", {
        headers: { Origin: "https://lpjin-app.pages.dev" },
      }),
    );
    expect(okRes.headers.get("access-control-allow-origin")).toBe("https://lpjin-app.pages.dev");

    const badRes = await app.handle(
      new Request("http://localhost/healthz", {
        headers: { Origin: "https://evil.example.com" },
      }),
    );
    expect(badRes.headers.get("access-control-allow-origin")).toBeNull();

    const wildcardApp = createApp({ ...testConfig, allowedOrigins: ["*"] });
    const wildRes = await wildcardApp.handle(
      new Request("http://localhost/healthz", {
        headers: { Origin: "https://evil.example.com" },
      }),
    );
    expect(wildRes.headers.get("access-control-allow-origin")).toBeNull();
  });

  test("loadConfig production strips localhost and wildcard from allowedOrigins", () => {
    const prodCfg = loadConfig({
      VERCEL_ENV: "production",
      ALLOWED_ORIGINS: "https://lpjin-app.pages.dev,http://localhost:5173,http://127.0.0.1:3000,*",
    });
    expect(prodCfg.appEnv).toBe("production");
    expect(prodCfg.allowedOrigins).toEqual(["https://lpjin-app.pages.dev"]);

    const prodDefault = loadConfig({ NODE_ENV: "production" });
    expect(prodDefault.appEnv).toBe("production");
    expect(prodDefault.allowedOrigins).toEqual(["https://lpjin-app.pages.dev"]);
  });

  test("Protected routes reject missing/invalid/expired/missing-aud JWT and query access_token (SEC-01)", async () => {
    const res1 = await app.handle(new Request("http://localhost/api/v1/me"));
    expect(res1.status).toBe(401);
    expect(res1.headers.get("cache-control")).toBe("no-store, private");
    const body1 = (await res1.json()) as { error: { code: string } };
    expect(body1.error.code).toBe("UNAUTHORIZED");

    const expired = await signTestJWT({ expOffsetSec: -60 });
    const res2 = await app.handle(
      new Request("http://localhost/api/v1/me", {
        headers: { Authorization: `Bearer ${expired}` },
      }),
    );
    expect(res2.status).toBe(401);

    const missingAud = await signTestJWT({ aud: null });
    const res3 = await app.handle(
      new Request("http://localhost/api/v1/me", {
        headers: { Authorization: `Bearer ${missingAud}` },
      }),
    );
    expect(res3.status).toBe(401);

    const validTok = await signTestJWT();
    const res4 = await app.handle(
      new Request(`http://localhost/api/v1/agent/runs/r1/events?access_token=${validTok}`),
    );
    expect(res4.status).toBe(401);

    const badRole = await signTestJWT({ role: "anon" });
    const res5 = await app.handle(
      new Request("http://localhost/api/v1/me", {
        headers: { Authorization: `Bearer ${badRole}` },
      }),
    );
    expect(res5.status).toBe(401);

    const stubApp = createApp(testConfig, {
      getMe: async (u: UserContext) => ({ user: u, organisasi: [] }),
    } as unknown as Service);
    const okRes = await stubApp.handle(
      new Request("http://localhost/api/v1/me", {
        headers: { Authorization: `Bearer ${validTok}` },
      }),
    );
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get("cache-control")).toBe("no-store, private");
  });

  test("Production mode adds Strict-Transport-Security header", async () => {
    const prodApp = createApp({ ...testConfig, appEnv: "production" });
    const res = await prodApp.handle(new Request("http://localhost/healthz"));
    expect(res.headers.get("strict-transport-security")).toBe(
      "max-age=31536000; includeSubDomains",
    );
  });

  test("Audit logs endpoint is strictly read-only (SEC-14)", async () => {
    const res = await app.handle(
      new Request("http://localhost/api/v1/kegiatan/k1/audit-logs", { method: "DELETE" }),
    );
    expect([404, 405]).toContain(res.status);
  });

  test("Service rejects cross-tenant pos_rab_id on updateTransaksi, splitTransaksi, and createManualTransaksi", async () => {
    const keg: Kegiatan = {
      id: "k1",
      organisasi_id: "o1",
      nama: "Workshop",
      tanggal_mulai: "2026-10-10",
      tanggal_selesai: "2026-10-12",
      pagu_dana: 1_000_000,
      kuota_bukti: 50,
      status: "gate_1_pending",
      created_by: "u1",
      created_at: "",
      updated_at: "",
    };
    const tx: Transaksi = {
      id: "tx1",
      kegiatan_id: "k1",
      bukti_id: "b1",
      pos_rab_id: null,
      uraian: "Snack",
      kategori: "konsumsi",
      metode_pembayaran: "tunai",
      qty: 1,
      satuan: "paket",
      harga_satuan: 100_000,
      pajak: 0,
      biaya_admin: 0,
      diskon: 0,
      total_nominal: 100_000,
      line_items: [],
      ada_stempel_atau_ttd: "ya",
      kelengkapan_rincian_item: "lengkap",
      confidence: { tanggal_transaksi: 1, nama_merchant: 1, total_nominal: 1, daftar_item: 1 },
      selisih_aritmetika: false,
      status_gerbang_1: "menunggu",
      status_cocok_rab: "belum",
      selisih_harga_satuan: 0,
      created_at: "",
      updated_at: "",
    };
    const ownPos: PosRAB = {
      id: "pos-own",
      kegiatan_id: "k1",
      kode_pos: "POS-01",
      nama_pos: "Konsumsi",
      kategori: "konsumsi",
      qty: 10,
      satuan: "box",
      harga_satuan: 25_000,
      total_anggaran: 250_000,
      created_at: "",
    };
    const stubRepo = {
      getUserRoleForKegiatan: async () => ({ peran: "bendahara", orgId: "o1" }),
      getKegiatan: async () => keg,
      getTransaksi: async () => tx,
      getBukti: async () => ({ id: "b1", kode_bukti: "BKT-001" }),
      listPosRABWithRealisasi: async () => [ownPos],
    } as unknown as PostgresRepo;

    const svc = new Service(stubRepo, {} as StorageClient, {} as Orchestrator);
    const user: UserContext = { userId: "u1", email: "a@b.com", nama: "Bendahara" };

    await expect(
      svc.updateTransaksi(user, "k1", "tx1", { pos_rab_id: "pos-other-tenant" }),
    ).rejects.toThrow(AppError);

    await expect(
      svc.splitTransaksi(user, "k1", "tx1", [
        { uraian: "Part A", total_nominal: 50_000, pos_rab_id: "pos-own" },
        { uraian: "Part B", total_nominal: 50_000, pos_rab_id: "pos-other-tenant" },
      ]),
    ).rejects.toThrow(AppError);

    await expect(
      svc.createManualTransaksi(user, "k1", "b1", {
        uraian: "Manual",
        total_nominal: 50_000,
        pos_rab_id: "pos-other-tenant",
      }),
    ).rejects.toThrow(AppError);
  });
});
