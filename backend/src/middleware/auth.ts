import { createRemoteJWKSet, decodeProtectedHeader, jwtVerify } from "jose";
import { errUnauthorized } from "../domain/errors";
import type { UserContext } from "../domain/models";
import { assertUUID } from "../rules/sanitize";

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

/**
 * Memverifikasi signature (HS256 atau ES256/RS256 via JWKS Supabase), alg, aud, role, iss, exp,
 * dan format UUID sub JWT Supabase (SEC-01).
 * Hanya menerima JWT dari header Authorization: Bearer (tidak pernah dari query string / body).
 */
export async function verifySupabaseJWT(
  req: Request,
  jwtSecret: string,
  supabaseUrl?: string,
): Promise<UserContext> {
  const authHeader = (req.headers.get("authorization") ?? "").trim();

  if (!authHeader.startsWith("Bearer ")) {
    throw errUnauthorized("Header Authorization Bearer token wajib disertakan.");
  }

  const tokenStr = authHeader.slice(7).trim();
  if (!tokenStr) {
    throw errUnauthorized("Token tidak valid.");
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
