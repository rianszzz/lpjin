import { describe, expect, test } from "bun:test";
import { SignJWT } from "jose";
import type { Config } from "../src/config";
import type { UserContext } from "../src/domain/models";
import { extractAccessToken, verifySupabaseUserViaAPI } from "../src/middleware/auth";
import { createApp } from "../src/router";
import type { Service } from "../src/service/service";

const USER_ID = "11111111-1111-4111-8111-111111111111";

const baseConfig: Config = {
  port: 8080,
  appEnv: "test",
  databaseUrl: "",
  supabaseUrl: "https://auth-test.supabase.co",
  supabaseAnonKey: "anon-public-key-test",
  supabaseServiceRoleKey: "service-role-secret-test",
  supabaseJwtSecret: "super-secret-test-jwt-signing-key-32bytes!",
  deepseekApiKey: "",
  deepseekBaseUrl: "https://api.zrouter.dev/v1",
  deepseekModel: "deepseek-v4.1-flash",
  allowedOrigins: ["https://lpjin.web.id", "http://localhost:5173"],
  ocrWorkerConcurrency: 4,
};

interface CapturedCall {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: Record<string, unknown> | null;
}

function createMockFetch(
  handler: (call: CapturedCall) => Response | Promise<Response>,
) {
  const calls: CapturedCall[] = [];
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const method = (init?.method ?? "GET").toUpperCase();
    const hdrs: Record<string, string> = {};
    if (init?.headers) {
      const h = new Headers(init.headers);
      h.forEach((v, k) => {
        hdrs[k.toLowerCase()] = v;
      });
    }
    let parsedBody: Record<string, unknown> | null = null;
    if (typeof init?.body === "string" && init.body) {
      parsedBody = JSON.parse(init.body) as Record<string, unknown>;
    }
    const call: CapturedCall = { url, method, headers: hdrs, body: parsedBody };
    calls.push(call);
    return handler(call);
  }) as unknown as typeof fetch;

  return { fetchImpl, calls };
}

function makeTestApp(
  fetchImpl: typeof fetch,
  overrides?: Partial<Config>,
  serviceOverride?: Service,
) {
  const stubService =
    serviceOverride ??
    ({
      getMe: async (u: UserContext) => ({ user: u, organisasi: [] }),
    } as unknown as Service);
  return createApp({ ...baseConfig, ...overrides }, stubService, fetchImpl);
}

async function signHS256(sub = USER_ID) {
  return new SignJWT({
    sub,
    email: "bendahara@lpjin.test",
    role: "authenticated",
    user_metadata: { full_name: "Bendahara Kampus" },
  })
    .setProtectedHeader({ alg: "HS256" })
    .setAudience("authenticated")
    .setIssuer(`${baseConfig.supabaseUrl}/auth/v1`)
    .setExpirationTime(Math.floor(Date.now() / 1000) + 3600)
    .sign(new TextEncoder().encode(baseConfig.supabaseJwtSecret));
}

function jsonPost(path: string, body: unknown, extraHeaders?: Record<string, string>) {
  return new Request(`http://localhost${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...extraHeaders,
    },
    body: JSON.stringify(body),
  });
}

describe("Auth Validation (TypeBox & Custom Validators)", () => {
  test("rejects bad email and email > 254 chars with clean 400 BAD_REQUEST", async () => {
    const { fetchImpl, calls } = createMockFetch(() => Response.json({}));
    const app = makeTestApp(fetchImpl);

    const badEmails = [
      "not-an-email",
      "user@",
      "@domain.com",
      "a..b@example.com",
      ".user@example.com",
      "user@localhost",
      `${"a".repeat(245)}@example.com`, // 257 chars > 254
    ];

    for (let i = 0; i < badEmails.length; i++) {
      const res = await app.handle(
        jsonPost(
          "/api/auth/forgot-password",
          { email: badEmails[i] },
          { "x-forwarded-for": `10.0.1.${i + 1}` },
        ),
      );
      expect(res.status).toBe(400);
      const data = (await res.json()) as { error: { code: string; message: string } };
      expect(data.error.code).toBe("BAD_REQUEST");
      expect(data.error.message).not.toContain("TypeBox");
    }
    expect(calls.length).toBe(0);
  });

  test("rejects password < 8 chars, > 72 chars, missing digit, and missing letter on register & reset-password", async () => {
    const { fetchImpl, calls } = createMockFetch(() => Response.json({}));
    const app = makeTestApp(fetchImpl);

    const badPasswords = [
      "Abc1234", // 7 chars
      `${"a".repeat(72)}1`, // 73 chars > 72 bcrypt limit
      "OnlyLettersHere", // no digit
      "1234567890", // no letter
    ];

    for (let i = 0; i < badPasswords.length; i++) {
      const resReg = await app.handle(
        jsonPost(
          "/api/auth/register",
          {
            fullName: "Budi Santoso",
            email: "budi@lpjin.test",
            password: badPasswords[i],
          },
          { "x-forwarded-for": `10.0.2.${i + 1}` },
        ),
      );
      expect(resReg.status).toBe(400);
      const regBody = (await resReg.json()) as { error: { code: string } };
      expect(regBody.error.code).toBe("BAD_REQUEST");

      const resReset = await app.handle(
        jsonPost(
          "/api/auth/reset-password",
          {
            accessToken: "some-token",
            password: badPasswords[i],
          },
          { "x-forwarded-for": `10.0.2.${i + 20}` },
        ),
      );
      expect(resReset.status).toBe(400);
      const resetBody = (await resReset.json()) as { error: { code: string } };
      expect(resetBody.error.code).toBe("BAD_REQUEST");
    }
    expect(calls.length).toBe(0);
  });

  test("rejects XSS and too-short fullName on register", async () => {
    const { fetchImpl, calls } = createMockFetch(() => Response.json({}));
    const app = makeTestApp(fetchImpl);

    const badNames = [
      "<script>alert(1)</script>",
      "<img src=x onerror=alert(1)>",
      "javascript:alert(1)",
      "A",
      "   ",
    ];

    for (let i = 0; i < badNames.length; i++) {
      const res = await app.handle(
        jsonPost(
          "/api/auth/register",
          {
            fullName: badNames[i],
            email: "budi@lpjin.test",
            password: "Password123",
          },
          { "x-forwarded-for": `10.0.3.${i + 1}` },
        ),
      );
      expect(res.status).toBe(400);
      const body = (await res.json()) as { error: { code: string } };
      expect(body.error.code).toBe("BAD_REQUEST");
    }
    expect(calls.length).toBe(0);
  });

  test("blocks Open Redirect payloads in body.next and ?next= query param", async () => {
    const { fetchImpl, calls } = createMockFetch(() => Response.json({}));
    const app = makeTestApp(fetchImpl);

    const evilNexts = [
      "https://evil.com",
      "http://evil.com/steal",
      "//evil.com",
      "/\\evil.com",
      "javascript:alert(1)",
      "/kegiatan\r\nSet-Cookie: a=1",
    ];

    for (let i = 0; i < evilNexts.length; i++) {
      const bad = evilNexts[i];
      const resBody = await app.handle(
        jsonPost(
          "/api/auth/magic-link",
          { email: "budi@lpjin.test", next: bad },
          { "x-forwarded-for": `10.0.4.${i + 1}` },
        ),
      );
      expect(resBody.status).toBe(400);

      const resQuery = await app.handle(
        jsonPost(
          `/api/auth/magic-link?next=${encodeURIComponent(bad)}`,
          { email: "budi@lpjin.test" },
          { "x-forwarded-for": `10.0.4.${i + 20}` },
        ),
      );
      expect(resQuery.status).toBe(400);
    }
    expect(calls.length).toBe(0);
  });

  test("returns clean 400 BAD_REQUEST on TypeBox schema mismatch without leaking internals", async () => {
    const { fetchImpl } = createMockFetch(() => Response.json({}));
    const app = makeTestApp(fetchImpl);

    const res = await app.handle(
      jsonPost("/api/auth/login", { email: 12345, password: true }),
    );
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: { code: string; message: string } };
    expect(body).toEqual({
      error: {
        code: "BAD_REQUEST",
        message: "Input tidak valid. Periksa kembali data yang Anda masukkan.",
      },
    });
  });
});

describe("Anti-Enumeration & Safe Redirect Origin", () => {
  test("POST /api/auth/login returns identical 401 for wrong password, nonexistent user, and unconfirmed email", async () => {
    let scenario = 0;
    const { fetchImpl, calls } = createMockFetch(() => {
      scenario++;
      if (scenario === 1) {
        return Response.json({ error: "invalid_grant", error_description: "Invalid login credentials" }, { status: 400 });
      }
      if (scenario === 2) {
        return Response.json({ error: "user_not_found", msg: "User does not exist" }, { status: 400 });
      }
      return Response.json({ error: "email_not_confirmed", msg: "Email not confirmed" }, { status: 400 });
    });
    const app = makeTestApp(fetchImpl);

    const responses = [];
    for (let i = 0; i < 3; i++) {
      const res = await app.handle(
        jsonPost("/api/auth/login", {
          email: `user${i}@lpjin.test`,
          password: "Password123",
        }),
      );
      expect(res.status).toBe(401);
      expect(res.headers.get("cache-control")).toBe("no-store, private");
      responses.push(await res.json());
    }

    expect(responses[0]).toEqual({
      error: { code: "UNAUTHORIZED", message: "Email atau password salah." },
    });
    expect(responses[1]).toEqual(responses[0]);
    expect(responses[2]).toEqual(responses[0]);

    // Never sends service_role in Authorization header
    for (const call of calls) {
      expect(call.headers.apikey).toBe("anon-public-key-test");
      expect(call.headers.authorization).toBeUndefined();
    }
  });

  test("POST /api/auth/register returns identical 201 anti-enumeration response for pending confirmation vs already registered", async () => {
    let attempt = 0;
    const { fetchImpl, calls } = createMockFetch(() => {
      attempt++;
      if (attempt === 1) {
        // New user needing email verification (no access_token)
        return Response.json({ id: USER_ID, email: "new@lpjin.test" }, { status: 200 });
      }
      // Already registered user error from Supabase
      return Response.json({ msg: "User already registered" }, { status: 422 });
    });
    const app = makeTestApp(fetchImpl);

    const res1 = await app.handle(
      jsonPost(
        "/api/auth/register",
        { fullName: "Siti Aminah", email: "new@lpjin.test", password: "Password123" },
        { Origin: "https://evil.example.com" },
      ),
    );
    const res2 = await app.handle(
      jsonPost(
        "/api/auth/register",
        { fullName: "Siti Aminah", email: "existing@lpjin.test", password: "Password123" },
        { Origin: "http://localhost:5173" },
      ),
    );

    expect(res1.status).toBe(201);
    expect(res2.status).toBe(201);
    const body1 = (await res1.json()) as { data: Record<string, unknown> };
    const body2 = (await res2.json()) as { data: Record<string, unknown> };
    expect(body1.data).toEqual({
      requires_email_verification: true,
      message:
        "Jika email belum terdaftar, tautan verifikasi telah dikirim. Silakan cek kotak masuk atau folder spam Anda.",
      next: "/kegiatan",
    });
    expect(body2.data).toEqual(body1.data);

    // Untrusted Origin fell back to allowedOrigins[0] (https://lpjin.web.id)
    expect(calls[0].url).toContain(
      `redirect_to=${encodeURIComponent("https://lpjin.web.id/auth/callback?next=%2Fkegiatan")}`,
    );
    // Allowed Origin was preserved
    expect(calls[1].url).toContain(
      `redirect_to=${encodeURIComponent("http://localhost:5173/auth/callback?next=%2Fkegiatan")}`,
    );
  });

  test("POST /api/auth/register sets HttpOnly cookies when autoconfirm returns active session", async () => {
    const { fetchImpl } = createMockFetch(() =>
      Response.json({
        access_token: "auto-access-tok",
        refresh_token: "auto-refresh-tok",
        expires_in: 3600,
        user: {
          id: USER_ID,
          email: "auto@lpjin.test",
          user_metadata: { full_name: "Budi Auto" },
        },
      }),
    );
    const app = makeTestApp(fetchImpl);

    const res = await app.handle(
      jsonPost("/api/auth/register", {
        fullName: "Budi Auto",
        email: "auto@lpjin.test",
        password: "Password123",
        next: "/kegiatan/123",
      }),
    );
    expect(res.status).toBe(201);
    const cookies = res.headers.getSetCookie();
    expect(cookies.length).toBe(2);
    expect(cookies[0]).toContain("lpjin_access_token=auto-access-tok");
    expect(cookies[0]).toContain("HttpOnly");
    expect(cookies[1]).toContain("lpjin_refresh_token=auto-refresh-tok");
    const body = (await res.json()) as { data: { requires_email_verification: boolean; next: string } };
    expect(body.data.requires_email_verification).toBe(false);
    expect(body.data.next).toBe("/kegiatan/123");
  });

  test("POST /api/auth/magic-link returns identical 200 anti-enumeration and bubbles 429 rate limit", async () => {
    let idx = 0;
    const { fetchImpl } = createMockFetch(() => {
      idx++;
      if (idx === 1) return Response.json({}, { status: 200 });
      if (idx === 2) return Response.json({ msg: "User not found" }, { status: 400 });
      return Response.json({ msg: "Rate limit exceeded" }, { status: 429 });
    });
    const app = makeTestApp(fetchImpl);

    const r1 = await app.handle(jsonPost("/api/auth/magic-link", { email: "a@lpjin.test" }));
    const r2 = await app.handle(jsonPost("/api/auth/magic-link", { email: "missing@lpjin.test" }));
    const r3 = await app.handle(jsonPost("/api/auth/magic-link", { email: "spam@lpjin.test" }));

    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    const b1 = (await r1.json()) as { data: { message: string } };
    const b2 = (await r2.json()) as { data: { message: string } };
    expect(b1.data).toEqual(b2.data);

    expect(r3.status).toBe(429);
    const b3 = (await r3.json()) as { error: { code: string } };
    expect(b3.error.code).toBe("RATE_LIMITED");
  });

  test("POST /api/auth/forgot-password returns identical 200 and redirects only to safe origin", async () => {
    let idx = 0;
    const { fetchImpl, calls } = createMockFetch(() => {
      idx++;
      return idx === 1
        ? Response.json({}, { status: 200 })
        : Response.json({ msg: "Not found" }, { status: 404 });
    });
    const app = makeTestApp(fetchImpl);

    const r1 = await app.handle(
      jsonPost(
        "/api/auth/forgot-password",
        { email: "exists@lpjin.test" },
        { Origin: "https://evil.com" },
      ),
    );
    const r2 = await app.handle(
      jsonPost("/api/auth/forgot-password", { email: "unknown@lpjin.test" }),
    );

    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    const b1 = (await r1.json()) as { data: { message: string } };
    const b2 = (await r2.json()) as { data: { message: string } };
    expect(b1.data).toEqual(b2.data);
    expect(calls[0].url).toContain(
      `redirect_to=${encodeURIComponent("https://lpjin.web.id/reset-password")}`,
    );
  });
});

describe("HttpOnly Cookies, Session, Logout, Reset Password & /api/auth/me", () => {
  test("POST /api/auth/login sets HttpOnly SameSite=Lax Path=/ cookies (+ Secure in production)", async () => {
    const mockResp = () =>
      Response.json({
        access_token: "jwt-access-123",
        refresh_token: "ref-token-456",
        expires_in: 3600,
        user: {
          id: USER_ID,
          email: "bendahara@lpjin.test",
          user_metadata: { full_name: "Bendahara A" },
        },
      });

    const devApp = makeTestApp(createMockFetch(mockResp).fetchImpl, { appEnv: "development" });
    const devRes = await devApp.handle(
      jsonPost("/api/auth/login", {
        email: "  Bendahara@LPJIN.test ",
        password: "Password123",
      }),
    );
    expect(devRes.status).toBe(200);
    const devCookies = devRes.headers.getSetCookie();
    expect(devCookies.length).toBe(2);
    expect(devCookies[0]).toContain("lpjin_access_token=jwt-access-123");
    expect(devCookies[0]).toContain("HttpOnly");
    expect(devCookies[0]).toContain("SameSite=Lax");
    expect(devCookies[0]).toContain("Path=/");
    expect(devCookies[0]).toContain("Max-Age=3600");
    expect(devCookies[0]).not.toContain("Secure");
    expect(devCookies[1]).toContain("lpjin_refresh_token=ref-token-456");
    expect(devCookies[1]).toContain("Max-Age=2592000");

    const prodApp = makeTestApp(createMockFetch(mockResp).fetchImpl, { appEnv: "production" });
    const prodRes = await prodApp.handle(
      jsonPost("/api/auth/login", {
        email: "bendahara@lpjin.test",
        password: "Password123",
      }),
    );
    expect(prodRes.status).toBe(200);
    const prodCookies = prodRes.headers.getSetCookie();
    expect(prodCookies.length).toBe(2);
    expect(prodCookies[0]).toContain("; Secure");
    expect(prodCookies[1]).toContain("; Secure");
  });

  test("POST /api/auth/session verifies token via /auth/v1/user, sets cookies, and rejects invalid token", async () => {
    const { fetchImpl, calls } = createMockFetch((call) => {
      if (call.headers.authorization === "Bearer valid-oauth-token") {
        return Response.json({
          id: USER_ID,
          email: "oauth@lpjin.test",
          user_metadata: { full_name: "OAuth Bendahara" },
        });
      }
      return Response.json({ message: "Invalid JWT" }, { status: 401 });
    });
    const app = makeTestApp(fetchImpl, { appEnv: "production" });

    const okRes = await app.handle(
      jsonPost("/api/auth/session", {
        accessToken: "valid-oauth-token",
        refreshToken: "valid-refresh-token",
      }),
    );
    expect(okRes.status).toBe(200);
    expect(calls[0].url).toBe(`${baseConfig.supabaseUrl}/auth/v1/user`);
    const okCookies = okRes.headers.getSetCookie();
    expect(okCookies.length).toBe(2);
    expect(okCookies[0]).toContain("lpjin_access_token=valid-oauth-token");
    expect(okCookies[0]).toContain("HttpOnly");
    expect(okCookies[0]).toContain("Secure");
    expect(okCookies[1]).toContain("lpjin_refresh_token=valid-refresh-token");

    const badRes = await app.handle(
      jsonPost("/api/auth/session", { accessToken: "revoked-token" }),
    );
    expect(badRes.status).toBe(401);
    expect(badRes.headers.getSetCookie().length).toBe(0);
  });

  test("POST /api/auth/logout calls upstream logout and clears both HttpOnly cookies", async () => {
    const { fetchImpl, calls } = createMockFetch(() => new Response(null, { status: 204 }));
    const app = makeTestApp(fetchImpl, { appEnv: "production" });

    const res = await app.handle(
      new Request("http://localhost/api/auth/logout", {
        method: "POST",
        headers: {
          Cookie: "lpjin_access_token=cookie-tok; lpjin_refresh_token=ref-tok",
        },
      }),
    );
    expect(res.status).toBe(200);
    expect(calls.length).toBe(1);
    expect(calls[0].url).toBe(`${baseConfig.supabaseUrl}/auth/v1/logout`);
    expect(calls[0].headers.authorization).toBe("Bearer cookie-tok");
    expect(calls[0].headers.apikey).toBe("anon-public-key-test");

    const cookies = res.headers.getSetCookie();
    expect(cookies.length).toBe(2);
    expect(cookies[0]).toContain("lpjin_access_token=;");
    expect(cookies[0]).toContain("Max-Age=0");
    expect(cookies[0]).toContain("HttpOnly");
    expect(cookies[0]).toContain("Secure");
    expect(cookies[1]).toContain("lpjin_refresh_token=;");
    expect(cookies[1]).toContain("Max-Age=0");
  });

  test("GET /api/auth/me verifies via Supabase /auth/v1/user (Bearer & Cookie) and rejects revoked/query tokens", async () => {
    const { fetchImpl, calls } = createMockFetch((call) => {
      if (call.headers.authorization === "Bearer active-session-tok") {
        return Response.json({
          id: USER_ID,
          email: "me@lpjin.test",
          user_metadata: { full_name: "Aktif User" },
        });
      }
      return Response.json({ msg: "Token revoked" }, { status: 401 });
    });
    const app = makeTestApp(fetchImpl);

    const okCookie = await app.handle(
      new Request("http://localhost/api/auth/me", {
        headers: { Cookie: "other=1; lpjin_access_token=active-session-tok" },
      }),
    );
    expect(okCookie.status).toBe(200);
    expect(okCookie.headers.get("cache-control")).toBe("no-store, private");
    const meBody = (await okCookie.json()) as {
      data: { user: { id: string; email: string; full_name: string } };
    };
    expect(meBody.data.user).toEqual({
      id: USER_ID,
      email: "me@lpjin.test",
      full_name: "Aktif User",
    });

    const revoked = await app.handle(
      new Request("http://localhost/api/auth/me", {
        headers: { Authorization: "Bearer revoked-tok" },
      }),
    );
    expect(revoked.status).toBe(401);

    // Query string token MUST be ignored (SEC-01)
    const queryOnly = await app.handle(
      new Request("http://localhost/api/auth/me?access_token=active-session-tok"),
    );
    expect(queryOnly.status).toBe(401);
    expect(calls.length).toBe(2);
  });

  test("POST /api/auth/reset-password verifies recovery token then updates password via PUT /auth/v1/user", async () => {
    const { fetchImpl, calls } = createMockFetch((call) => {
      if (call.method === "GET" && call.url.endsWith("/auth/v1/user")) {
        if (call.headers.authorization === "Bearer recovery-tok") {
          return Response.json({ id: USER_ID, email: "reset@lpjin.test" });
        }
        return Response.json({ msg: "Invalid" }, { status: 401 });
      }
      if (call.method === "PUT" && call.url.endsWith("/auth/v1/user")) {
        return Response.json({ id: USER_ID, email: "reset@lpjin.test" });
      }
      return new Response("Not Found", { status: 404 });
    });
    const app = makeTestApp(fetchImpl);

    const okRes = await app.handle(
      jsonPost("/api/auth/reset-password", {
        accessToken: "recovery-tok",
        password: "NewPassword123",
      }),
    );
    expect(okRes.status).toBe(200);
    expect(calls.length).toBe(2);
    expect(calls[1].method).toBe("PUT");
    expect(calls[1].headers.authorization).toBe("Bearer recovery-tok");
    expect(calls[1].body).toEqual({ password: "NewPassword123" });

    const badRes = await app.handle(
      jsonPost("/api/auth/reset-password", {
        accessToken: "expired-tok",
        password: "NewPassword123",
      }),
    );
    expect(badRes.status).toBe(401);
    // PUT /auth/v1/user was NOT called for invalid recovery token
    expect(calls.length).toBe(3);
  });

  test("verifySupabaseUserViaAPI rejects non-UUID id from upstream", async () => {
    const { fetchImpl } = createMockFetch(() =>
      Response.json({ id: "not-a-uuid", email: "bad@lpjin.test" }),
    );
    await expect(
      verifySupabaseUserViaAPI("tok", baseConfig.supabaseUrl, "key", fetchImpl),
    ).rejects.toThrow();
  });
});

describe("Cookie Auth on /api/v1/*, Rate Limiting & Captcha Forwarding", () => {
  test("/api/v1/me accepts lpjin_access_token HttpOnly cookie as well as Authorization: Bearer", async () => {
    const jwt = await signHS256(USER_ID);
    const { fetchImpl } = createMockFetch(() => Response.json({}));
    const app = makeTestApp(fetchImpl);

    // Bearer header works
    const resBearer = await app.handle(
      new Request("http://localhost/api/v1/me", {
        headers: { Authorization: `Bearer ${jwt}` },
      }),
    );
    expect(resBearer.status).toBe(200);

    // HttpOnly cookie works
    const resCookie = await app.handle(
      new Request("http://localhost/api/v1/me", {
        headers: { Cookie: `foo=bar; lpjin_access_token=${jwt}` },
      }),
    );
    expect(resCookie.status).toBe(200);
    const body = (await resCookie.json()) as { data: { user: UserContext } };
    expect(body.data.user.userId).toBe(USER_ID);

    // Query string token still rejected (SEC-01)
    expect(
      extractAccessToken(new Request(`http://localhost/api/v1/me?access_token=${jwt}`)),
    ).toBeNull();
    const resQuery = await app.handle(
      new Request(`http://localhost/api/v1/me?access_token=${jwt}`),
    );
    expect(resQuery.status).toBe(401);
  });

  test("/api/auth/* enforces 8 req/60s per-IP rate limit and returns 429 RATE_LIMITED on 9th request", async () => {
    const { fetchImpl } = createMockFetch(() => Response.json({}, { status: 200 }));
    const app = makeTestApp(fetchImpl);

    for (let i = 0; i < 8; i++) {
      const res = await app.handle(
        jsonPost(
          "/api/auth/forgot-password",
          { email: "user@lpjin.test" },
          { "x-forwarded-for": "203.0.113.10" },
        ),
      );
      expect(res.status).toBe(200);
    }

    const blocked = await app.handle(
      jsonPost(
        "/api/auth/forgot-password",
        { email: "user@lpjin.test" },
        { "x-forwarded-for": "203.0.113.10" },
      ),
    );
    expect(blocked.status).toBe(429);
    const blockedBody = (await blocked.json()) as { error: { code: string } };
    expect(blockedBody.error.code).toBe("RATE_LIMITED");

    // Different IP is unaffected
    const otherIp = await app.handle(
      jsonPost(
        "/api/auth/forgot-password",
        { email: "user@lpjin.test" },
        { "x-forwarded-for": "203.0.113.11" },
      ),
    );
    expect(otherIp.status).toBe(200);
  });

  test("forwards optional captchaToken in gotrue_meta_security.captcha_token across auth endpoints", async () => {
    const { fetchImpl, calls } = createMockFetch((call) => {
      if (call.url.includes("/auth/v1/token")) {
        return Response.json({
          access_token: "tok",
          refresh_token: "ref",
          expires_in: 3600,
          user: { id: USER_ID, email: "u@lpjin.test" },
        });
      }
      return Response.json({});
    });
    const app = makeTestApp(fetchImpl);

    await app.handle(
      jsonPost("/api/auth/login", {
        email: "u@lpjin.test",
        password: "Password123",
        captchaToken: "turnstile-login-tok",
      }),
    );
    await app.handle(
      jsonPost("/api/auth/register", {
        fullName: "Budi Santoso",
        email: "u@lpjin.test",
        password: "Password123",
        captchaToken: "turnstile-reg-tok",
      }),
    );
    await app.handle(
      jsonPost("/api/auth/magic-link", {
        email: "u@lpjin.test",
        captchaToken: "turnstile-ml-tok",
      }),
    );
    await app.handle(
      jsonPost("/api/auth/forgot-password", {
        email: "u@lpjin.test",
        captchaToken: "turnstile-fp-tok",
      }),
    );
    await app.handle(
      jsonPost("/api/auth/forgot-password", {
        email: "u@lpjin.test",
      }),
    );

    expect(calls.length).toBe(5);
    expect(calls[0].body?.gotrue_meta_security).toEqual({ captcha_token: "turnstile-login-tok" });
    expect(calls[1].body?.gotrue_meta_security).toEqual({ captcha_token: "turnstile-reg-tok" });
    expect(calls[2].body?.gotrue_meta_security).toEqual({ captcha_token: "turnstile-ml-tok" });
    expect(calls[3].body?.gotrue_meta_security).toEqual({ captcha_token: "turnstile-fp-tok" });
    expect(calls[4].body?.gotrue_meta_security).toBeUndefined();
  });
});
