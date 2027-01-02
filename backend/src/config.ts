export interface Config {
  port: number;
  appEnv: string;
  databaseUrl: string;
  supabaseUrl: string;
  supabaseAnonKey?: string;
  supabaseServiceRoleKey: string;
  supabaseJwtSecret: string;
  deepseekApiKey: string;
  deepseekBaseUrl: string;
  deepseekModel: string;
  allowedOrigins: string[];
  ocrWorkerConcurrency: number;
}

function isLocalOrigin(origin: string): boolean {
  try {
    const h = new URL(origin).hostname.toLowerCase();
    return h === "localhost" || h === "127.0.0.1" || h === "[::1]";
  } catch {
    const lower = origin.toLowerCase();
    return lower.includes("localhost") || lower.includes("127.0.0.1");
  }
}

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const port = Number.parseInt(env.PORT || "8080", 10);
  const concurrency = Number.parseInt(env.OCR_WORKER_CONCURRENCY || "4", 10);
  const appEnv =
    env.APP_ENV ||
    (env.VERCEL_ENV === "production" || env.NODE_ENV === "production"
      ? "production"
      : "development");
  const defaultOrigins =
    appEnv === "production"
      ? "https://lpjin-app.pages.dev"
      : "https://lpjin-app.pages.dev,http://localhost:5173";
  const originsRaw = env.ALLOWED_ORIGINS || defaultOrigins;
  const allowedOrigins = originsRaw
    .split(",")
    .map((o) => o.trim().replace(/\/+$/, ""))
    .filter((o) => {
      if (!o || o === "*") return false;
      if (appEnv === "production" && isLocalOrigin(o)) return false;
      return true;
    });

  return {
    port: Number.isFinite(port) && port > 0 ? port : 8080,
    appEnv,
    databaseUrl: (env.DATABASE_URL || "").trim(),
    supabaseUrl: (env.SUPABASE_URL || "").trim().replace(/\/+$/, ""),
    supabaseAnonKey: (env.SUPABASE_ANON_KEY || "").trim(),
    supabaseServiceRoleKey: (env.SUPABASE_SERVICE_ROLE_KEY || "").trim(),
    supabaseJwtSecret: (env.SUPABASE_JWT_SECRET || "").trim(),
    deepseekApiKey: (env.DEEPSEEK_API_KEY || "").trim(),
    deepseekBaseUrl: (env.DEEPSEEK_BASE_URL || "https://api.zrouter.dev/v1")
      .trim()
      .replace(/\/+$/, ""),
    deepseekModel: (env.DEEPSEEK_MODEL || "deepseek-v4.1-flash").trim(),
    allowedOrigins,
    ocrWorkerConcurrency:
      Number.isFinite(concurrency) && concurrency >= 1 && concurrency <= 16
        ? concurrency
        : 4,
  };
}
