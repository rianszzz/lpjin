import { describe, expect, test } from "bun:test";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import type { Config } from "../src/config";
import { AppError } from "../src/domain/errors";
import type { Dokumen, Kegiatan, Organisasi, UserContext } from "../src/domain/models";
import { verifySupabaseJWT } from "../src/middleware/auth";
import type { Orchestrator } from "../src/orchestrator/orchestrator";
import { getAuthContextUserId, type PostgresRepo } from "../src/repo/postgres";
import type { StorageClient } from "../src/repo/storage";
import { createApp } from "../src/router";
import {
  assertUUID,
  sanitizeOptionalPlainText,
  sanitizePlainText,
} from "../src/rules/sanitize";
import { Service } from "../src/service/service";

const USER_A = "11111111-1111-4111-8111-111111111111";
const USER_B = "22222222-2222-4222-8222-222222222222";
const USER_PENINJAU = "33333333-3333-4333-8333-333333333333";
const ORG_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const KEG_A = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const RUN_A = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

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

async function signHS256(opts?: {
  sub?: string;
  aud?: string | null;
  role?: string | null;
  iss?: string | null;
  expOffsetSec?: number;
  alg?: "HS256" | "HS384";
}) {
  const payload: Record<string, unknown> = {
    sub: opts?.sub ?? USER_A,
    email: "bendahara@lpjin.test",
    user_metadata: { full_name: "Bendahara A" },
  };
  if (opts?.role !== null) payload.role = opts?.role ?? "authenticated";

  let builder = new SignJWT(payload)
    .setProtectedHeader({ alg: opts?.alg ?? "HS256" })
    .setExpirationTime(Math.floor(Date.now() / 1000) + (opts?.expOffsetSec ?? 3600));

  if (opts?.aud !== null) builder = builder.setAudience(opts?.aud ?? "authenticated");
  if (opts?.iss !== null) {
    builder = builder.setIssuer(opts?.iss ?? `${testConfig.supabaseUrl}/auth/v1`);
  }
  return builder.sign(new TextEncoder().encode(testConfig.supabaseJwtSecret));
}

function makeAlgNoneJWT(sub: string): string {
  const b64url = (obj: unknown) =>
    Buffer.from(JSON.stringify(obj)).toString("base64url");
  const header = b64url({ alg: "none", typ: "JWT" });
  const payload = b64url({
    sub,
    aud: "authenticated",
    role: "authenticated",
    iss: `${testConfig.supabaseUrl}/auth/v1`,
    exp: Math.floor(Date.now() / 1000) + 3600,
  });
  return `${header}.${payload}.`;
}

describe("Input Sanitization & UUID Validation", () => {
  test("rejects script, HTML, and event-handler XSS payloads with 400 BAD_REQUEST", () => {
    const payloads = [
      "<script>alert(1)</script>",
      "<SCRIPT >alert(1)</SCRIPT>",
      "javascript:alert(1)",
      "vbscript:msgbox(1)",
      "data:text/html,<script>alert(1)</script>",
      "<img src=x onerror=alert(1)>",
      "onload=alert(1)",
      "onclick = evil()",
      "<b>bold html</b>",
    ];
    for (const p of payloads) {
      let caught: unknown;
      try {
        sanitizePlainText(p, "Uraian", 200);
      } catch (e) {
        caught = e;
      }
      expect(caught).toBeInstanceOf(AppError);
      expect((caught as AppError).httpStatus).toBe(400);
      expect((caught as AppError).code).toBe("BAD_REQUEST");
    }
  });

  test("strips ASCII control/null chars and enforces maxLen", () => {
    expect(sanitizePlainText("  Toko\u0000 Maju\u0007  ", "Nama", 50)).toBe("Toko Maju");
    expect(sanitizeOptionalPlainText("   \u0000  ", "Catatan", 50)).toBeNull();
    expect(sanitizeOptionalPlainText(undefined, "Catatan", 50)).toBeNull();
    expect(() => sanitizePlainText("a".repeat(21), "Singkatan", 20)).toThrow(AppError);
  });

  test("accepts valid Indonesian text with punctuation and currency", () => {
    expect(sanitizePlainText("Rp150.000", "Nominal", 50)).toBe("Rp150.000");
    expect(sanitizePlainText("Toko Maju & Rekan", "Merchant", 100)).toBe("Toko Maju & Rekan");
    expect(sanitizePlainText("Konsumsi (Hari 1)", "Uraian", 100)).toBe("Konsumsi (Hari 1)");
    expect(sanitizePlainText("Total < 500.000 - potongan 10%", "Catatan", 100)).toBe(
      "Total < 500.000 - potongan 10%",
    );
  });

  test("assertUUID accepts RFC 4122 UUID and rejects invalid formats with 400", () => {
    expect(assertUUID(` ${ORG_A} `, "organisasi_id")).toBe(ORG_A);
    for (const bad of ["", "not-a-uuid", "k1", "12345", "11111111-1111-0111-8111-111111111111"]) {
      let caught: unknown;
      try {
        assertUUID(bad, "id");
      } catch (e) {
        caught = e;
      }
      expect(caught).toBeInstanceOf(AppError);
      expect((caught as AppError).httpStatus).toBe(400);
    }
  });
});

describe("AuthN Hardening (verifySupabaseJWT)", () => {
  test("rejects alg: none, unsupported alg, non-UUID sub, wrong aud/role/iss, and expired JWT", async () => {
    const cases = [
      makeAlgNoneJWT(USER_A),
      await signHS256({ alg: "HS384" }),
      await signHS256({ sub: "user-not-uuid" }),
      await signHS256({ aud: "anon" }),
      await signHS256({ role: "service_role" }),
      await signHS256({ iss: "https://evil.example.com/auth/v1" }),
      await signHS256({ expOffsetSec: -10 }),
    ];
    for (const tok of cases) {
      const req = new Request("http://localhost/api/v1/me", {
        headers: { Authorization: `Bearer ${tok}` },
      });
      let caught: unknown;
      try {
        await verifySupabaseJWT(req, testConfig.supabaseJwtSecret, testConfig.supabaseUrl);
      } catch (e) {
        caught = e;
      }
      expect(caught).toBeInstanceOf(AppError);
      expect((caught as AppError).httpStatus).toBe(401);
    }
  });

  test("accepts valid HS256 JWT with UUID sub", async () => {
    const tok = await signHS256();
    const req = new Request("http://localhost/api/v1/me", {
      headers: { Authorization: `Bearer ${tok}` },
    });
    const ctx = await verifySupabaseJWT(req, testConfig.supabaseJwtSecret, testConfig.supabaseUrl);
    expect(ctx).toEqual({
      userId: USER_A,
      email: "bendahara@lpjin.test",
      nama: "Bendahara A",
    });
  });

  test("accepts valid ES256 asymmetric JWT verified via Supabase JWKS endpoint", async () => {
    const { publicKey, privateKey } = await generateKeyPair("ES256");
    const jwk = await exportJWK(publicKey);
    jwk.kid = "test-es256-key-1";
    jwk.alg = "ES256";
    jwk.use = "sig";

    const server = Bun.serve({
      port: 0,
      fetch(req) {
        if (new URL(req.url).pathname === "/auth/v1/.well-known/jwks.json") {
          return Response.json({ keys: [jwk] });
        }
        return new Response("Not Found", { status: 404 });
      },
    });

    try {
      const baseUrl = `http://127.0.0.1:${server.port}`;
      const esToken = await new SignJWT({
        sub: USER_A,
        email: "oauth@lpjin.test",
        role: "authenticated",
        user_metadata: { full_name: "OAuth User" },
      })
        .setProtectedHeader({ alg: "ES256", kid: "test-es256-key-1" })
        .setAudience("authenticated")
        .setIssuer(`${baseUrl}/auth/v1`)
        .setExpirationTime(Math.floor(Date.now() / 1000) + 3600)
        .sign(privateKey);

      const req = new Request("http://localhost/api/v1/me", {
        headers: { Authorization: `Bearer ${esToken}` },
      });
      const ctx = await verifySupabaseJWT(req, "", baseUrl);
      expect(ctx).toEqual({
        userId: USER_A,
        email: "oauth@lpjin.test",
        nama: "OAuth User",
      });
    } finally {
      server.stop(true);
    }
  });
});

describe("HTTP Route Security: UUID Validation, XSS Rejection, Tenant Isolation & RBAC", () => {
  const kegA: Kegiatan = {
    id: KEG_A,
    organisasi_id: ORG_A,
    nama: "Workshop Kampus",
    tanggal_mulai: "2026-10-10",
    tanggal_selesai: "2026-10-12",
    pagu_dana: 1_000_000,
    kuota_bukti: 50,
    status: "draft",
    created_by: USER_A,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  const orgA: Organisasi = {
    id: ORG_A,
    nama: "HMIF",
    singkatan: "HMIF",
    institusi: "Universitas Gunadarma",
    peran: "bendahara",
    created_at: new Date().toISOString(),
  };

  const docsA: Dokumen[] = [
    {
      id: "dddddddd-dddd-4ddd-8ddd-ddddddddddd1",
      kegiatan_id: KEG_A,
      jenis: "xlsx",
      versi: 1,
      status: "draft",
      storage_path: `${ORG_A}/${KEG_A}/draft.xlsx`,
      ukuran_byte: 100,
      checksum_sha256: "abc",
      created_at: new Date().toISOString(),
    },
    {
      id: "dddddddd-dddd-4ddd-8ddd-ddddddddddd2",
      kegiatan_id: KEG_A,
      jenis: "docx",
      versi: 1,
      status: "final",
      storage_path: `${ORG_A}/${KEG_A}/final.docx`,
      ukuran_byte: 100,
      checksum_sha256: "def",
      created_at: new Date().toISOString(),
    },
  ];

  const roles: Record<string, Record<string, string>> = {
    [ORG_A]: {
      [USER_A]: "bendahara",
      [USER_PENINJAU]: "peninjau",
    },
  };

  let lastCapturedAuthContext: string | undefined;
  const stubRepo = {
    listOrganisasiByUser: async (uid: string) => {
      lastCapturedAuthContext = getAuthContextUserId();
      return roles[ORG_A]?.[uid] ? [{ ...orgA, peran: roles[ORG_A][uid] }] : [];
    },
    createOrganisasi: async (
      _u: UserContext,
      nama: string,
      singkatan: string | null,
      institusi: string,
    ) => ({
      id: ORG_A,
      nama,
      singkatan,
      institusi,
      peran: "bendahara",
      created_at: new Date().toISOString(),
    }),
    getUserRoleInOrg: async (orgId: string, uid: string) => roles[orgId]?.[uid] ?? "",
    getOrganisasi: async (orgId: string) => (orgId === ORG_A ? orgA : null),
    getUserRoleForKegiatan: async (kegId: string, uid: string) =>
      kegId === KEG_A && roles[ORG_A]?.[uid]
        ? { peran: roles[ORG_A][uid], orgId: ORG_A }
        : { peran: "", orgId: "" },
    getKegiatan: async (kegId: string) => (kegId === KEG_A ? kegA : null),
    getAturanBukti: async () => null,
    listDokumen: async () => docsA,
    listAuditLogs: async () => [],
    getSesiAgen: async (runId: string) =>
      runId === RUN_A
        ? {
            id: RUN_A,
            kegiatan_id: KEG_A,
            instruksi_pengguna: "Susun LPJ",
            status: "waiting_gate",
            tahap_aktif: "gate_1_pending",
            progres_selesai: 1,
            progres_total: 1,
            started_by: USER_A,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          }
        : null,
    listEksekusiToolBySesi: async () => [],
  } as unknown as PostgresRepo;

  const svc = new Service(stubRepo, {} as StorageClient, {} as Orchestrator);
  const app = createApp(testConfig, svc);

  test("rejects invalid UUID params across HTTP routes with 400 BAD_REQUEST", async () => {
    const tok = await signHS256({ sub: USER_A });
    const headers = { Authorization: `Bearer ${tok}` };

    const requests = [
      new Request("http://localhost/api/v1/organisasi/not-a-uuid", { headers }),
      new Request("http://localhost/api/v1/kegiatan?organisasi_id=bad-uuid", { headers }),
      new Request("http://localhost/api/v1/kegiatan/not-a-uuid", { headers }),
      new Request(`http://localhost/api/v1/kegiatan/${KEG_A}/rab/bad-pos-id`, {
        method: "DELETE",
        headers,
      }),
      new Request(`http://localhost/api/v1/kegiatan/${KEG_A}/bukti/bad-bukti-id/signed-url`, {
        headers,
      }),
      new Request(`http://localhost/api/v1/kegiatan/${KEG_A}/dokumen/bad-doc-id/download`, {
        headers,
      }),
      new Request("http://localhost/api/v1/agent/runs/bad-run-id", { headers }),
    ];
    for (const req of requests) {
      const res = await app.handle(req);
      expect(res.status).toBe(400);
      const body = (await res.json()) as { error: { code: string } };
      expect(body.error.code).toBe("BAD_REQUEST");
    }
  });

  test("rejects XSS payloads in HTTP body and query parameters with 400", async () => {
    const tok = await signHS256({ sub: USER_A });
    const headers = {
      Authorization: `Bearer ${tok}`,
      "Content-Type": "application/json",
    };

    const resOrg = await app.handle(
      new Request("http://localhost/api/v1/organisasi", {
        method: "POST",
        headers,
        body: JSON.stringify({
          nama: "<script>alert(1)</script>",
          institusi: "Universitas Gunadarma",
        }),
      }),
    );
    expect(resOrg.status).toBe(400);

    const resRab = await app.handle(
      new Request(`http://localhost/api/v1/kegiatan/${KEG_A}/rab`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          nama_pos: "<img src=x onerror=alert(1)>",
          kategori: "konsumsi",
          qty: 10,
          satuan: "box",
          harga_satuan: 25000,
        }),
      }),
    );
    expect(resRab.status).toBe(400);

    const resAudit = await app.handle(
      new Request(
        `http://localhost/api/v1/kegiatan/${KEG_A}/audit-logs?q=${encodeURIComponent("javascript:alert(1)")}`,
        { headers: { Authorization: `Bearer ${tok}` } },
      ),
    );
    expect(resAudit.status).toBe(400);
  });

  test("enforces cross-tenant isolation (404 anti-enumeration) and role restrictions (403)", async () => {
    const tokA = await signHS256({ sub: USER_A });
    const tokB = await signHS256({ sub: USER_B });
    const tokPeninjau = await signHS256({ sub: USER_PENINJAU });

    // GET /me returns only user's own orgs and sets auth context for PostgresRepo RLS
    const meA = await app.handle(
      new Request("http://localhost/api/v1/me", { headers: { Authorization: `Bearer ${tokA}` } }),
    );
    expect(meA.status).toBe(200);
    expect(lastCapturedAuthContext).toBe(USER_A);
    const bodyA = (await meA.json()) as { data: { organisasi: Organisasi[] } };
    expect(bodyA.data.organisasi.length).toBe(1);

    const meB = await app.handle(
      new Request("http://localhost/api/v1/me", { headers: { Authorization: `Bearer ${tokB}` } }),
    );
    expect(meB.status).toBe(200);
    expect(lastCapturedAuthContext).toBe(USER_B);
    const bodyB = (await meB.json()) as { data: { organisasi: Organisasi[] } };
    expect(bodyB.data.organisasi.length).toBe(0);

    // Non-member USER_B receives 404 on ORG_A, KEG_A, and RUN_A
    for (const url of [
      `http://localhost/api/v1/organisasi/${ORG_A}`,
      `http://localhost/api/v1/kegiatan/${KEG_A}`,
      `http://localhost/api/v1/agent/runs/${RUN_A}`,
    ]) {
      const res = await app.handle(
        new Request(url, { headers: { Authorization: `Bearer ${tokB}` } }),
      );
      expect(res.status).toBe(404);
    }

    // Peninjau can read kegiatan and only sees final dokumen
    const readPeninjau = await app.handle(
      new Request(`http://localhost/api/v1/kegiatan/${KEG_A}/dokumen`, {
        headers: { Authorization: `Bearer ${tokPeninjau}` },
      }),
    );
    expect(readPeninjau.status).toBe(200);
    const dokBody = (await readPeninjau.json()) as { data: Dokumen[] };
    expect(dokBody.data.length).toBe(1);
    expect(dokBody.data[0].status).toBe("final");

    // Peninjau is blocked with 403 on bendahara-only write endpoints
    const writePeninjau = await app.handle(
      new Request(`http://localhost/api/v1/kegiatan/${KEG_A}`, {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${tokPeninjau}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ nama: "Coba Ubah" }),
      }),
    );
    expect(writePeninjau.status).toBe(403);
    const errBody = (await writePeninjau.json()) as { error: { code: string } };
    expect(errBody.error.code).toBe("FORBIDDEN_ROLE");
  });
});
