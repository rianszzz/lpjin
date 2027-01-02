import { describe, expect, test } from "bun:test";
import { SignJWT } from "jose";
import { createApp } from "../src/router";
import type { Config } from "../src/config";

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

describe("Elysia HTTP Router, Auth JWT, Security Headers & CORS", () => {
  const app = createApp(testConfig);

  test("GET /healthz returns 200 ok with security headers", async () => {
    const res = await app.handle(new Request("http://localhost/healthz"));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("x-frame-options")).toBe("DENY");
  });

  test("CORS allows configured origin and blocks unauthorized origin", async () => {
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
  });

  test("Protected routes reject missing/invalid/expired JWT with 401 UNAUTHORIZED (SEC-01)", async () => {
    const res1 = await app.handle(new Request("http://localhost/api/v1/me"));
    expect(res1.status).toBe(401);
    const body1 = (await res1.json()) as { error: { code: string } };
    expect(body1.error.code).toBe("UNAUTHORIZED");

    const expired = await new SignJWT({ sub: "user-1", email: "a@b.com" })
      .setProtectedHeader({ alg: "HS256" })
      .setExpirationTime(Math.floor(Date.now() / 1000) - 60)
      .sign(new TextEncoder().encode(testConfig.supabaseJwtSecret));

    const res2 = await app.handle(
      new Request("http://localhost/api/v1/me", {
        headers: { Authorization: `Bearer ${expired}` },
      }),
    );
    expect(res2.status).toBe(401);
  });

  test("Audit logs endpoint is strictly read-only (SEC-14)", async () => {
    const res = await app.handle(
      new Request("http://localhost/api/v1/kegiatan/k1/audit-logs", { method: "DELETE" }),
    );
    expect([404, 405]).toContain(res.status);
  });
});
