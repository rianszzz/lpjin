import { createRemoteJWKSet, decodeProtectedHeader, jwtVerify } from "jose";
import { errUnauthorized } from "../domain/errors";
import type { UserContext } from "../domain/models";
import { assertUUID } from "../rules/sanitize";

export const ACCESS_TOKEN_COOKIE = "lpjin_access_token";
export const REFRESH_TOKEN_COOKIE = "lpjin_refresh_token";

const SUPPORTED_ALGS = new Set(["HS256", "ES256", "RS256"]);
const jwksCache = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

function getSupabaseJWKS(cleanUrl: string) {
  const jwksUrl = `${cleanUrl}/auth/v1/.well-known/jwks.json`;
  let jwks = jwksCache.get(jwksUrl);
  if (!jwks) {
    jwks = createRemoteJWKSet(new URL(jwksUrl));
    jwksCache.set(jwksUrl, jwks);
  }
  return jwks;
}

function getCookieValue(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const eqIdx = part.indexOf("=");
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    if (key !== name) continue;
    let rawVal = part.slice(eqIdx + 1).trim();
    if (rawVal.length >= 2 && rawVal.startsWith('"') && rawVal.endsWith('"')) {
      rawVal = rawVal.slice(1, -1);
    }
    try {
      rawVal = decodeURIComponent(rawVal);
    } catch {
      // Keep raw value if percent-encoding is malformed
    }
    return rawVal.trim() || null;
  }
  return null;
}

/**
 * Mengekstrak access token dari Authorization: Bearer atau fallback HttpOnly cookie lpjin_access_token.
 * Tidak pernah membaca token dari query string (?access_token=) atau body (SEC-01).
 */
export function extractAccessToken(req: Request): string | null {
  const authHeader = (req.headers.get("authorization") ?? "").trim();
  if (authHeader.startsWith("Bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }
  return getCookieValue(req.headers.get("cookie"), ACCESS_TOKEN_COOKIE);
}

/**
 * Memverifikasi signature (HS256 atau ES256/RS256 via JWKS Supabase), alg, aud, role, iss, exp,
 * dan format UUID sub JWT Supabase (SEC-01).
 * Menerima JWT dari Authorization: Bearer atau HttpOnly cookie lpjin_access_token.
 */
export async function verifySupabaseJWT(
  req: Request,
  jwtSecret: string,
  supabaseUrl?: string,
): Promise<UserContext> {
  const tokenStr = extractAccessToken(req);
  if (!tokenStr) {
    throw errUnauthorized("Token autentikasi wajib disertakan.");
  }

  try {
    const header = decodeProtectedHeader(tokenStr);
    const alg = typeof header.alg === "string" ? header.alg : "";
    if (!alg || alg.toLowerCase() === "none" || !SUPPORTED_ALGS.has(alg)) {
      throw errUnauthorized("Algoritma token tidak didukung.");
    }

    const cleanUrl = (supabaseUrl ?? "").trim().replace(/\/+$/, "");
    const verifyOpts = {
      algorithms: [alg],
      audience: "authenticated",
      ...(cleanUrl ? { issuer: `${cleanUrl}/auth/v1` } : {}),
    };

    let payload: Awaited<ReturnType<typeof jwtVerify>>["payload"];
    if (alg === "HS256") {
      if (!jwtSecret) {
        throw errUnauthorized("Autentikasi server belum dikonfigurasi.");
      }
      const secretBytes = new TextEncoder().encode(jwtSecret);
      ({ payload } = await jwtVerify(tokenStr, secretBytes, verifyOpts));
    } else {
      if (!cleanUrl) {
        throw errUnauthorized("URL Supabase JWKS belum dikonfigurasi.");
      }
      ({ payload } = await jwtVerify(tokenStr, getSupabaseJWKS(cleanUrl), verifyOpts));
    }

    if (typeof payload.exp !== "number") {
      throw errUnauthorized("Token tidak memiliki waktu kedaluwarsa (exp).");
    }
    if (payload.aud !== "authenticated") {
      throw errUnauthorized("Audience token tidak valid.");
    }
    if (payload.role !== "authenticated") {
      throw errUnauthorized("Peran token tidak valid.");
    }
    if (cleanUrl && payload.iss !== `${cleanUrl}/auth/v1`) {
      throw errUnauthorized("Issuer token tidak valid.");
    }

    const rawSub = typeof payload.sub === "string" ? payload.sub.trim() : "";
    let sub: string;
    try {
      sub = assertUUID(rawSub, "sub");
    } catch {
      throw errUnauthorized("Token tidak memuat identitas pengguna (sub) yang valid.");
    }

    const email = typeof payload.email === "string" ? payload.email : "";
    let nama = email;
    const meta = payload.user_metadata as Record<string, unknown> | undefined;
    if (meta && typeof meta.full_name === "string" && meta.full_name.trim()) {
      nama = meta.full_name.trim();
    }

    return { userId: sub, email, nama };
  } catch (err) {
    if (err instanceof Error && err.name === "AppError") throw err;
    throw errUnauthorized("Sesi masuk tidak valid atau telah kedaluwarsa.");
  }
}

/**
 * Memverifikasi token langsung ke Supabase Auth API (GET /auth/v1/user),
 * setara dengan supabase.auth.getUser(token) untuk mendeteksi sesi yang telah dicabut.
 */
export async function verifySupabaseUserViaAPI(
  token: string,
  supabaseUrl: string,
  apiKey: string,
  fetchImpl: typeof fetch = fetch,
): Promise<UserContext> {
  const cleanToken = String(token ?? "").trim();
  if (!cleanToken) {
    throw errUnauthorized("Sesi masuk tidak valid atau telah kedaluwarsa.");
  }

  const cleanUrl = String(supabaseUrl ?? "").trim().replace(/\/+$/, "");
  const cleanApiKey = String(apiKey ?? "").trim();
  if (!cleanUrl || !cleanApiKey) {
    throw errUnauthorized("Autentikasi server belum dikonfigurasi.");
  }

  let res: Response;
  try {
    res = await fetchImpl(`${cleanUrl}/auth/v1/user`, {
      method: "GET",
      headers: {
        apikey: cleanApiKey,
        Authorization: `Bearer ${cleanToken}`,
      },
    });
  } catch {
    throw errUnauthorized("Gagal memverifikasi sesi pengguna.");
  }

  if (!res.ok) {
    throw errUnauthorized("Sesi masuk tidak valid atau telah kedaluwarsa.");
  }

  const data = (await res.json().catch(() => null)) as {
    id?: unknown;
    email?: unknown;
    user_metadata?: Record<string, unknown>;
  } | null;

  if (!data || typeof data !== "object") {
    throw errUnauthorized("Sesi masuk tidak valid atau telah kedaluwarsa.");
  }

  const rawId = typeof data.id === "string" ? data.id.trim() : "";
  let userId: string;
  try {
    userId = assertUUID(rawId, "sub");
  } catch {
    throw errUnauthorized("Token tidak memuat identitas pengguna (sub) yang valid.");
  }

  const email = typeof data.email === "string" ? data.email.trim() : "";
  let nama = email;
  const meta = data.user_metadata;
  if (meta && typeof meta === "object") {
    if (typeof meta.full_name === "string" && meta.full_name.trim()) {
      nama = meta.full_name.trim();
    } else if (typeof meta.name === "string" && meta.name.trim()) {
      nama = meta.name.trim();
    }
  }

  return { userId, email, nama };
}
