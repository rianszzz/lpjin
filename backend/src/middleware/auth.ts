import { jwtVerify } from "jose";
import { errUnauthorized } from "../domain/errors";
import type { UserContext } from "../domain/models";

/**
 * Memverifikasi signature, algoritma HMAC (HS256), aud, role, iss, dan exp JWT Supabase (SEC-01).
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
  if (!tokenStr || !jwtSecret) {
    throw errUnauthorized("Token tidak valid atau autentikasi server belum dikonfigurasi.");
  }

  try {
    const secretBytes = new TextEncoder().encode(jwtSecret);
    const cleanUrl = (supabaseUrl ?? "").trim().replace(/\/+$/, "");
    const { payload } = await jwtVerify(tokenStr, secretBytes, {
      algorithms: ["HS256"],
      audience: "authenticated",
      ...(cleanUrl ? { issuer: `${cleanUrl}/auth/v1` } : {}),
    });

    if (typeof payload.exp !== "number") {
      throw errUnauthorized("Token tidak memiliki waktu kedaluwarsa (exp).");
    }
    if (payload.role !== "authenticated") {
      throw errUnauthorized("Peran token tidak valid.");
    }
    const sub = typeof payload.sub === "string" ? payload.sub.trim() : "";
    if (!sub) {
      throw errUnauthorized("Token tidak memuat identitas pengguna (sub).");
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
