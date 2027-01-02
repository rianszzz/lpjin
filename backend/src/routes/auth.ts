import { randomUUID } from "node:crypto";
import { Elysia, t } from "elysia";
import type { Config } from "../config";
import {
  errBadRequest,
  errInternal,
  errRateLimited,
  errUnauthorized,
} from "../domain/errors";
import {
  ACCESS_TOKEN_COOKIE,
  extractAccessToken,
  REFRESH_TOKEN_COOKIE,
  verifySupabaseUserViaAPI,
} from "../middleware/auth";
import { sanitizePlainText } from "../rules/sanitize";

const DEFAULT_NEXT_PATH = "/kegiatan";
const DEFAULT_ACCESS_MAX_AGE_SEC = 3600;
const REFRESH_MAX_AGE_SEC = 60 * 60 * 24 * 30;
const EMAIL_RE =
  /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;
const CONTROL_CHARS_RE = /[\u0000-\u001F\u007F]/;

interface RateBucket {
  count: number;
  resetAt: number;
}

class AuthRateLimiter {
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
    const bucket = this.buckets.get(key);
    if (!bucket || now > bucket.resetAt) {
      if (bucket) this.buckets.delete(key);
      this.buckets.set(key, { count: 1, resetAt: now + this.windowMs });
      return true;
    }
    if (bucket.count >= this.limit) return false;
    bucket.count++;
    return true;
  }
}

function getClientIp(req: Request): string {
  const xff = req.headers.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0]?.trim();
    if (first) return first;
  }
  return req.headers.get("x-real-ip")?.trim() || "unknown";
}

function envelope(data: unknown, reqId: string) {
  return { data, meta: { request_id: reqId } };
}

export function validateEmail(raw: string): string {
  const email = String(raw ?? "").trim().toLowerCase();
  if (!email || email.length > 254 || !EMAIL_RE.test(email)) {
    throw errBadRequest("Format email tidak valid.");
  }
  const [local] = email.split("@");
  if (!local || local.startsWith(".") || local.endsWith(".") || local.includes("..")) {
    throw errBadRequest("Format email tidak valid.");
  }
  return email;
}

export function validatePassword(raw: string): string {
  const password = String(raw ?? "");
  if (password.length < 8) {
    throw errBadRequest("Password minimal 8 karakter.");
  }
  if (password.length > 72) {
    throw errBadRequest("Password maksimal 72 karakter.");
  }
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    throw errBadRequest("Password harus mengandung minimal 1 huruf dan 1 angka.");
  }
  return password;
}

export function validateFullName(raw: string): string {
  const cleaned = sanitizePlainText(raw, "Nama lengkap", 100);
  if (cleaned.length < 2) {
    throw errBadRequest("Nama lengkap minimal 2 karakter.");
  }
  return cleaned;
}

export function validateNextPath(raw?: string): string {
  if (raw === undefined || raw === "") return DEFAULT_NEXT_PATH;
  if (typeof raw !== "string" || CONTROL_CHARS_RE.test(raw)) {
    throw errBadRequest("Path redirect tidak valid.");
  }
  if (
    !raw.startsWith("/") ||
    raw.startsWith("//") ||
    raw.startsWith("/\\") ||
    raw.includes("://") ||
    raw.includes("\\")
  ) {
    throw errBadRequest("Path redirect harus berupa path internal yang valid.");
  }
  try {
    const parsed = new URL(raw, "http://lpjin.internal");
    if (parsed.origin !== "http://lpjin.internal") {
      throw errBadRequest("Path redirect harus berupa path internal yang valid.");
    }
  } catch (err) {
    if (err instanceof Error && err.name === "AppError") throw err;
    throw errBadRequest("Path redirect tidak valid.");
  }
  return raw;
}

function resolveSafeOrigin(
  req: Request,
  allowedOrigins: Set<string>,
  fallbackOrigin: string,
): string {
  const origin = (req.headers.get("origin") ?? "").trim().replace(/\/+$/, "");
  if (origin && allowedOrigins.has(origin)) {
    return origin;
  }
  return fallbackOrigin;
}

function withCaptcha(
  payload: Record<string, unknown>,
  captchaToken?: string,
): Record<string, unknown> {
  const trimmed = captchaToken?.trim();
  if (trimmed) {
    payload.gotrue_meta_security = { captcha_token: trimmed };
  }
  return payload;
}

type CookieHeaderMap = Record<string, string | number | string[] | undefined>;

function appendSetCookies(headers: CookieHeaderMap, cookies: string[]) {
  const existing = headers["set-cookie"];
  if (Array.isArray(existing)) {
    headers["set-cookie"] = [...existing, ...cookies];
  } else if (typeof existing === "string" && existing) {
    headers["set-cookie"] = [existing, ...cookies];
  } else {
    headers["set-cookie"] = cookies;
  }
}

export function setAuthCookies(
  set: { headers: CookieHeaderMap },
  accessToken: string,
  refreshToken: string | undefined,
  isProd: boolean,
  maxAgeSec = DEFAULT_ACCESS_MAX_AGE_SEC,
) {
  const accessMaxAge =
    Number.isFinite(maxAgeSec) && maxAgeSec > 0
      ? Math.trunc(maxAgeSec)
      : DEFAULT_ACCESS_MAX_AGE_SEC;
  const secure = isProd ? "; Secure" : "";
  const cookies = [
    `${ACCESS_TOKEN_COOKIE}=${encodeURIComponent(accessToken)}; HttpOnly; Path=/; SameSite=Lax${secure}; Max-Age=${accessMaxAge}`,
  ];
  const cleanRefresh = refreshToken?.trim();
  if (cleanRefresh) {
    cookies.push(
      `${REFRESH_TOKEN_COOKIE}=${encodeURIComponent(cleanRefresh)}; HttpOnly; Path=/; SameSite=Lax${secure}; Max-Age=${REFRESH_MAX_AGE_SEC}`,
    );
  }
  appendSetCookies(set.headers, cookies);
}

export function clearAuthCookies(set: { headers: CookieHeaderMap }, isProd: boolean) {
  const secure = isProd ? "; Secure" : "";
  appendSetCookies(set.headers, [
    `${ACCESS_TOKEN_COOKIE}=; HttpOnly; Path=/; SameSite=Lax${secure}; Max-Age=0`,
    `${REFRESH_TOKEN_COOKIE}=; HttpOnly; Path=/; SameSite=Lax${secure}; Max-Age=0`,
  ]);
}

interface GoTrueUser {
  id?: string;
  email?: string;
  user_metadata?: Record<string, unknown>;
}

interface GoTrueSessionPayload {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  user?: GoTrueUser;
}

function extractFullName(user: GoTrueUser | undefined, fallback: string): string {
  const meta = user?.user_metadata;
  if (meta && typeof meta === "object") {
    if (typeof meta.full_name === "string" && meta.full_name.trim()) {
      return meta.full_name.trim();
    }
    if (typeof meta.name === "string" && meta.name.trim()) {
      return meta.name.trim();
    }
  }
  return fallback;
}

export interface AuthRoutesOptions {
  fetchImpl?: typeof fetch;
}

export function createAuthRoutes(cfg: Config, opts?: AuthRoutesOptions) {
  const supabaseUrl = cfg.supabaseUrl.trim().replace(/\/+$/, "");
  const apiKey = (cfg.supabaseAnonKey || cfg.supabaseServiceRoleKey || "").trim();
  const isProd = cfg.appEnv === "production";
  const allowedOrigins = new Set(cfg.allowedOrigins.filter((o) => o && o !== "*"));
  const fallbackOrigin =
    cfg.allowedOrigins.find((o) => o && o !== "*") || "https://lpjin.web.id";
  const fetchFn = opts?.fetchImpl ?? fetch;
  const authRL = new AuthRateLimiter(8, 60_000);

  const requireConfig = () => {
    if (!supabaseUrl || !apiKey) {
      throw errInternal("Autentikasi server belum dikonfigurasi.");
    }
  };

  return new Elysia({ name: "lpjin-auth", prefix: "/api/auth" })
    .derive(({ request }) => {
      const requestId = request.headers.get("x-request-id") || randomUUID();
      if (request.method !== "OPTIONS" && !authRL.allow(`auth:${getClientIp(request)}`)) {
        throw errRateLimited();
      }
      return { requestId };
    })
    .post(
      "/login",
      async ({ body, query, requestId, set }) => {
        requireConfig();
        const email = validateEmail(body.email);
        if (!body.password || body.password.length > 72) {
          throw errBadRequest("Password tidak valid.");
        }
        const safeNext = validateNextPath(body.next || query.next);

        let res: Response;
        try {
          res = await fetchFn(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
            method: "POST",
            headers: {
              apikey: apiKey,
              "Content-Type": "application/json",
            },
            body: JSON.stringify(withCaptcha({ email, password: body.password }, body.captchaToken)),
          });
        } catch {
          throw errInternal("Layanan autentikasi sedang mengalami gangguan.");
        }

        if (res.status === 429) throw errRateLimited();
        if (!res.ok) {
          throw errUnauthorized("Email atau password salah.");
        }

        const data = (await res.json().catch(() => null)) as GoTrueSessionPayload | null;
        if (!data?.access_token || !data.user?.id) {
          throw errUnauthorized("Email atau password salah.");
        }

        const expiresIn =
          typeof data.expires_in === "number" && data.expires_in > 0
            ? data.expires_in
            : DEFAULT_ACCESS_MAX_AGE_SEC;
        const userEmail = data.user.email || email;
        const user = {
          id: data.user.id,
          email: userEmail,
          full_name: extractFullName(data.user, userEmail),
        };

        setAuthCookies(set, data.access_token, data.refresh_token, isProd, expiresIn);
        return envelope(
          {
            user,
            access_token: data.access_token,
            refresh_token: data.refresh_token ?? "",
            expires_in: expiresIn,
            next: safeNext,
          },
          requestId,
        );
      },
      {
        body: t.Object({
          email: t.String({ minLength: 1, maxLength: 254 }),
          password: t.String({ minLength: 1, maxLength: 72 }),
          captchaToken: t.Optional(t.String({ maxLength: 4096 })),
          next: t.Optional(t.String({ maxLength: 2048 })),
        }),
        query: t.Object({
          next: t.Optional(t.String({ maxLength: 2048 })),
        }),
      },
    )
    .post(
      "/register",
      async ({ body, query, request, requestId, set }) => {
        requireConfig();
        const fullName = validateFullName(body.fullName);
        const email = validateEmail(body.email);
        const password = validatePassword(body.password);
        const safeNext = validateNextPath(body.next || query.next);
        const origin = resolveSafeOrigin(request, allowedOrigins, fallbackOrigin);
        const redirectTo = `${origin}/auth/callback?next=${encodeURIComponent(safeNext)}`;

        let res: Response;
        try {
          res = await fetchFn(
            `${supabaseUrl}/auth/v1/signup?redirect_to=${encodeURIComponent(redirectTo)}`,
            {
              method: "POST",
              headers: {
                apikey: apiKey,
                "Content-Type": "application/json",
              },
              body: JSON.stringify(
                withCaptcha(
                  { email, password, data: { full_name: fullName } },
                  body.captchaToken,
                ),
              ),
            },
          );
        } catch {
          throw errInternal("Layanan autentikasi sedang mengalami gangguan.");
        }

        if (res.status === 429) throw errRateLimited();
        if (res.status >= 500) {
          throw errInternal("Layanan autentikasi sedang mengalami gangguan.");
        }

        set.status = 201;
        if (res.ok) {
          const data = (await res.json().catch(() => null)) as GoTrueSessionPayload | null;
          if (data?.access_token && data.user?.id) {
            const expiresIn =
              typeof data.expires_in === "number" && data.expires_in > 0
                ? data.expires_in
                : DEFAULT_ACCESS_MAX_AGE_SEC;
            const userEmail = data.user.email || email;
            setAuthCookies(set, data.access_token, data.refresh_token, isProd, expiresIn);
            return envelope(
              {
                requires_email_verification: false,
                message: "Akun berhasil dibuat.",
                user: {
                  id: data.user.id,
                  email: userEmail,
                  full_name: extractFullName(data.user, fullName),
                },
                access_token: data.access_token,
                refresh_token: data.refresh_token ?? "",
                next: safeNext,
              },
              requestId,
            );
          }
        }

        return envelope(
          {
            requires_email_verification: true,
            message:
              "Jika email belum terdaftar, tautan verifikasi telah dikirim. Silakan cek kotak masuk atau folder spam Anda.",
            next: safeNext,
          },
          requestId,
        );
      },
      {
        body: t.Object({
          fullName: t.String({ minLength: 1, maxLength: 120 }),
          email: t.String({ minLength: 1, maxLength: 254 }),
          password: t.String({ minLength: 8, maxLength: 72 }),
          captchaToken: t.Optional(t.String({ maxLength: 4096 })),
          next: t.Optional(t.String({ maxLength: 2048 })),
        }),
        query: t.Object({
          next: t.Optional(t.String({ maxLength: 2048 })),
        }),
      },
    )
    .post(
      "/magic-link",
      async ({ body, query, request, requestId }) => {
        requireConfig();
        const email = validateEmail(body.email);
        const safeNext = validateNextPath(body.next || query.next);
        const origin = resolveSafeOrigin(request, allowedOrigins, fallbackOrigin);
        const redirectTo = `${origin}/auth/callback?next=${encodeURIComponent(safeNext)}`;

        let res: Response;
        try {
          res = await fetchFn(
            `${supabaseUrl}/auth/v1/otp?redirect_to=${encodeURIComponent(redirectTo)}`,
            {
              method: "POST",
              headers: {
                apikey: apiKey,
                "Content-Type": "application/json",
              },
              body: JSON.stringify(
                withCaptcha({ email, create_user: true }, body.captchaToken),
              ),
            },
          );
        } catch {
          throw errInternal("Layanan autentikasi sedang mengalami gangguan.");
        }

        if (res.status === 429) throw errRateLimited();

        return envelope(
          {
            message:
              "Tautan masuk (Magic Link) telah dikirim ke email Anda. Silakan cek kotak masuk atau folder spam.",
          },
          requestId,
        );
      },
      {
        body: t.Object({
          email: t.String({ minLength: 1, maxLength: 254 }),
          captchaToken: t.Optional(t.String({ maxLength: 4096 })),
          next: t.Optional(t.String({ maxLength: 2048 })),
        }),
        query: t.Object({
          next: t.Optional(t.String({ maxLength: 2048 })),
        }),
      },
    )
    .post(
      "/forgot-password",
      async ({ body, request, requestId }) => {
        requireConfig();
        const email = validateEmail(body.email);
        const origin = resolveSafeOrigin(request, allowedOrigins, fallbackOrigin);
        const redirectTo = `${origin}/reset-password`;

        let res: Response;
        try {
          res = await fetchFn(
            `${supabaseUrl}/auth/v1/recover?redirect_to=${encodeURIComponent(redirectTo)}`,
            {
              method: "POST",
              headers: {
                apikey: apiKey,
                "Content-Type": "application/json",
              },
              body: JSON.stringify(withCaptcha({ email }, body.captchaToken)),
            },
          );
        } catch {
          throw errInternal("Layanan autentikasi sedang mengalami gangguan.");
        }

        if (res.status === 429) throw errRateLimited();

        return envelope(
          {
            message:
              "Jika email terdaftar, tautan atur ulang password telah dikirim ke kotak masuk Anda.",
          },
          requestId,
        );
      },
      {
        body: t.Object({
          email: t.String({ minLength: 1, maxLength: 254 }),
          captchaToken: t.Optional(t.String({ maxLength: 4096 })),
        }),
      },
    )
    .post(
      "/reset-password",
      async ({ body, requestId }) => {
        requireConfig();
        const password = validatePassword(body.password);
        const accessToken = body.accessToken.trim();
        await verifySupabaseUserViaAPI(accessToken, supabaseUrl, apiKey, fetchFn);

        let res: Response;
        try {
          res = await fetchFn(`${supabaseUrl}/auth/v1/user`, {
            method: "PUT",
            headers: {
              apikey: apiKey,
              Authorization: `Bearer ${accessToken}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ password }),
          });
        } catch {
          throw errInternal("Layanan autentikasi sedang mengalami gangguan.");
        }

        if (res.status === 429) throw errRateLimited();
        if (!res.ok) {
          if (res.status === 401 || res.status === 403) {
            throw errUnauthorized("Tautan atur ulang password tidak valid atau telah kedaluwarsa.");
          }
          throw errBadRequest("Gagal memperbarui password. Silakan coba lagi.");
        }

        return envelope(
          {
            message:
              "Password berhasil diperbarui. Silakan masuk dengan password baru Anda.",
          },
          requestId,
        );
      },
      {
        body: t.Object({
          accessToken: t.String({ minLength: 1, maxLength: 8192 }),
          password: t.String({ minLength: 8, maxLength: 72 }),
        }),
      },
    )
    .post(
      "/session",
      async ({ body, requestId, set }) => {
        requireConfig();
        const accessToken = body.accessToken.trim();
        const user = await verifySupabaseUserViaAPI(accessToken, supabaseUrl, apiKey, fetchFn);
        setAuthCookies(
          set,
          accessToken,
          body.refreshToken,
          isProd,
          DEFAULT_ACCESS_MAX_AGE_SEC,
        );
        return envelope(
          {
            user: {
              id: user.userId,
              email: user.email,
              full_name: user.nama,
            },
          },
          requestId,
        );
      },
      {
        body: t.Object({
          accessToken: t.String({ minLength: 1, maxLength: 8192 }),
          refreshToken: t.Optional(t.String({ maxLength: 8192 })),
        }),
      },
    )
    .post(
      "/logout",
      async ({ body, request, requestId, set }) => {
        const token = body?.accessToken?.trim() || extractAccessToken(request);
        if (token && supabaseUrl && apiKey) {
          try {
            await fetchFn(`${supabaseUrl}/auth/v1/logout`, {
              method: "POST",
              headers: {
                apikey: apiKey,
                Authorization: `Bearer ${token}`,
              },
            });
          } catch {
            // Best-effort upstream logout; always clear cookies locally.
          }
        }
        clearAuthCookies(set, isProd);
        return envelope({ logged_out: true }, requestId);
      },
      {
        body: t.Optional(
          t.Object({
            accessToken: t.Optional(t.String({ maxLength: 8192 })),
          }),
        ),
      },
    )
    .get("/me", async ({ request, requestId }) => {
      requireConfig();
      const token = extractAccessToken(request);
      if (!token) {
        throw errUnauthorized("Sesi masuk tidak valid atau telah kedaluwarsa.");
      }
      const user = await verifySupabaseUserViaAPI(token, supabaseUrl, apiKey, fetchFn);
      return envelope(
        {
          user: {
            id: user.userId,
            email: user.email,
            full_name: user.nama,
          },
        },
        requestId,
      );
    });
}
